import { jest } from '@jest/globals';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';
import { app, server, io as realIo } from '../src/index.js';
import { pool } from '../src/db/pool.js';
import { signToken } from '../src/utils/jwt.js';
import { searchFlights, cleanupExpiredHolds } from '../src/services/bookingService.js';

function createMockIo() {
  const roomEmits = [];
  const globalEmits = [];
  return {
    roomEmits,
    globalEmits,
    emit(event, payload) {
      globalEmits.push({ event, payload });
    },
    to(rooms) {
      const list = Array.isArray(rooms) ? rooms : [rooms];
      return {
        emit(event, payload) {
          for (const room of list) {
            roomEmits.push({ room, event, payload });
          }
        },
      };
    },
  };
}

describe('Realtime Socket Audiences, Access Control & Small Fixes', () => {
  let users = {};
  let tokens = {};
  let airports = {};
  let aircraftTypeId;
  let gateId;
  const createdFlightIds = [];
  const createdUserIds = [];

  async function createTestFlight({ flightNumber, depHours = 12, arrHours = 14 }) {
    const fRes = await pool.query(
      `INSERT INTO flight (
         flight_number, aircraft_type_id, origin_id, dest_id, gate_id,
         scheduled_departure, scheduled_arrival, status, base_price_cents
       )
       VALUES (
         $1, $2, $3, $4, $5,
         now() + ($6 || ' hours')::interval,
         now() + ($7 || ' hours')::interval,
         'scheduled', 5500
       )
       RETURNING *`,
      [flightNumber, aircraftTypeId, airports.DEL.id, airports.BOM.id, gateId, depHours, arrHours]
    );
    const flight = fRes.rows[0];
    createdFlightIds.push(flight.id);

    const seats = [];
    for (const num of ['1A', '1B', '1C']) {
      const sRes = await pool.query(
        `INSERT INTO seat (flight_id, seat_number, class, is_booked)
         VALUES ($1, $2, 'economy', false) RETURNING *`,
        [flight.id, num]
      );
      seats.push(sRes.rows[0]);
    }

    await pool.query(
      `INSERT INTO turnaround_checklist (flight_id, step, status, assigned_team, est_duration)
       VALUES ($1, 'clean', 'pending', 'Alpha Crew', INTERVAL '20 minutes')`,
      [flight.id]
    );

    return { flight, seats };
  }

  beforeAll(async () => {
    const apRes = await pool.query("SELECT id, code FROM airport WHERE code IN ('DEL', 'BOM')");
    for (const row of apRes.rows) airports[row.code] = row;

    const actRes = await pool.query("SELECT id FROM aircraft_type WHERE size_class = 'medium' LIMIT 1");
    aircraftTypeId = actRes.rows[0].id;

    const gRes = await pool.query('SELECT id FROM gate WHERE airport_id = $1 LIMIT 1', [airports.DEL.id]);
    gateId = gRes.rows[0].id;

    for (const role of ['passenger', 'other_passenger', 'ground_crew', 'ops_manager', 'admin', 'security', 'medical']) {
      const actualRole = role === 'other_passenger' ? 'passenger' : role;
      const uRes = await pool.query(
        `INSERT INTO "user" (name, email, password_hash, role)
         VALUES ($1, $2 || '_' || gen_random_uuid() || '@example.com', 'hash', $3)
         RETURNING id, name, email, role`,
        [`RT ${role}`, `rt_${role}`, actualRole]
      );
      users[role] = uRes.rows[0];
      createdUserIds.push(uRes.rows[0].id);
      tokens[role] = signToken(uRes.rows[0]);
    }
  });

  afterEach(async () => {
    app.set('io', null);
    if (createdUserIds.length > 0) {
      await pool.query(
        'DELETE FROM assistance_request WHERE booking_id IN (SELECT id FROM booking WHERE user_id = ANY($1::int[]))',
        [createdUserIds]
      );
      await pool.query(
        'DELETE FROM payment WHERE booking_id IN (SELECT id FROM booking WHERE user_id = ANY($1::int[]))',
        [createdUserIds]
      );
      await pool.query('DELETE FROM booking WHERE user_id = ANY($1::int[])', [createdUserIds]);
    }
    if (createdFlightIds.length > 0) {
      await pool.query('UPDATE seat SET is_booked = false WHERE flight_id = ANY($1::int[])', [createdFlightIds]);
    }
  });

  afterAll(async () => {
    if (createdFlightIds.length > 0) {
      await pool.query('DELETE FROM delay_log WHERE flight_id = ANY($1::int[])', [createdFlightIds]);
      await pool.query('DELETE FROM turnaround_checklist WHERE flight_id = ANY($1::int[])', [createdFlightIds]);
      await pool.query('DELETE FROM seat WHERE flight_id = ANY($1::int[])', [createdFlightIds]);
      await pool.query('DELETE FROM flight WHERE id = ANY($1::int[])', [createdFlightIds]);
    }
    if (createdUserIds.length > 0) {
      await pool.query('DELETE FROM "user" WHERE id = ANY($1::int[])', [createdUserIds]);
    }
    await pool.end();
  });

  describe('PART A.3: Socket Room Audiences (No Global io.emit)', () => {
    test('booking lifecycle events target user:<owner>, booking staff roles (not ops_feed/security/medical), and flight:<id> with public seat counts only', async () => {
      const { flight, seats } = await createTestFlight({ flightNumber: 'RT-BK1' });
      const mockIo = createMockIo();
      app.set('io', mockIo);

      const ownerRoom = `user:${users.passenger.id}`;
      const otherRoom = `user:${users.other_passenger.id}`;
      const flightRoom = `flight:${flight.id}`;
      const staffRooms = ['role:admin', 'role:ops_manager', 'role:ground_crew'];

      // 1. Hold seat -> seat:held to flight:<id> only (counts, no bookingId/userId)
      const holdRes = await request(app)
        .post('/bookings/hold')
        .set('Authorization', `Bearer ${tokens.passenger}`)
        .send({ flight_id: flight.id, seat_id: seats[0].id });
      expect(holdRes.status).toBe(201);
      expect(mockIo.globalEmits).toEqual([]);

      const heldEmits = mockIo.roomEmits.filter((e) => e.event === 'seat:held');
      expect(heldEmits.length).toBe(1);
      expect(heldEmits[0].room).toBe(flightRoom);
      expect(heldEmits[0].payload).toEqual({
        flightId: flight.id,
        seatId: seats[0].id,
        status: 'held',
        availableSeats: 2,
        totalSeats: 3,
      });
      expect(heldEmits[0].payload.bookingId).toBeUndefined();
      expect(heldEmits[0].payload.userId).toBeUndefined();

      // 2. Confirm payment -> booking:confirmed to user:<owner> and booking staff roles (NOT ops_feed/security/medical)
      mockIo.roomEmits.length = 0;
      const confirmRes = await request(app)
        .post(`/bookings/${holdRes.body.booking.id}/confirm-payment`)
        .set('Authorization', `Bearer ${tokens.passenger}`)
        .send({ payment_method: 'mock_card' });
      expect(confirmRes.status).toBe(200);
      expect(mockIo.globalEmits).toEqual([]);
      const confirmRooms = mockIo.roomEmits.filter((e) => e.event === 'booking:confirmed').map((e) => e.room);
      expect(confirmRooms.slice().sort()).toEqual([ownerRoom, ...staffRooms].sort());
      expect(confirmRooms).not.toContain('ops_feed');
      expect(confirmRooms).not.toContain('role:security');
      expect(confirmRooms).not.toContain('role:medical');
      expect(mockIo.roomEmits.some((e) => e.room === otherRoom)).toBe(false);

      // 3. Check-in -> booking:checked_in to user:<owner> and booking staff roles (NOT ops_feed/security/medical)
      mockIo.roomEmits.length = 0;
      const checkInRes = await request(app)
        .post(`/bookings/${holdRes.body.booking.id}/check-in`)
        .set('Authorization', `Bearer ${tokens.passenger}`)
        .send({});
      expect(checkInRes.status).toBe(200);
      expect(mockIo.globalEmits).toEqual([]);
      const checkInRooms = mockIo.roomEmits.filter((e) => e.event === 'booking:checked_in').map((e) => e.room);
      expect(checkInRooms.slice().sort()).toEqual([ownerRoom, ...staffRooms].sort());
      expect(checkInRooms).not.toContain('ops_feed');
      expect(checkInRooms).not.toContain('role:security');
      expect(checkInRooms).not.toContain('role:medical');
      expect(mockIo.roomEmits.some((e) => e.room === otherRoom)).toBe(false);

      // 4. Assistance request -> user:<owner>, ops_feed, and staff roles; NOT global or other user
      mockIo.roomEmits.length = 0;
      const assistRes = await request(app)
        .post(`/bookings/${holdRes.body.booking.id}/assistance`)
        .set('Authorization', `Bearer ${tokens.passenger}`)
        .send({ type: 'wheelchair' });
      expect(assistRes.status).toBe(201);
      expect(mockIo.globalEmits).toEqual([]);
      expect(mockIo.roomEmits.some((e) => e.event === 'assistance:created' && e.room === ownerRoom)).toBe(true);
      expect(mockIo.roomEmits.some((e) => e.event === 'assistance:created' && e.room === 'ops_feed')).toBe(true);
      expect(mockIo.roomEmits.some((e) => e.room === otherRoom)).toBe(false);

      // 5. Admin cancels passenger's booking -> booking:cancelled to user:<owner>, booking staff roles, and flight:<id> (counts)
      mockIo.roomEmits.length = 0;
      const cancelRes = await request(app)
        .post(`/bookings/${holdRes.body.booking.id}/cancel`)
        .set('Authorization', `Bearer ${tokens.admin}`)
        .send({});
      expect(cancelRes.status).toBe(200);
      expect(mockIo.globalEmits).toEqual([]);
      const cancelRooms = mockIo.roomEmits.filter((e) => e.event === 'booking:cancelled').map((e) => e.room);
      expect(cancelRooms.slice().sort()).toEqual([ownerRoom, ...staffRooms, flightRoom].sort());
      expect(cancelRooms).not.toContain('ops_feed');
      expect(cancelRooms).not.toContain('role:security');
      expect(cancelRooms).not.toContain('role:medical');
      expect(cancelRooms).not.toContain(otherRoom);
      expect(cancelRooms).not.toContain(`user:${users.admin.id}`);
      const flightCancelEmit = mockIo.roomEmits.find(
        (e) => e.event === 'booking:cancelled' && e.room === flightRoom
      );
      expect(flightCancelEmit.payload).toEqual({
        flightId: flight.id,
        seatId: seats[0].id,
        status: 'cancelled',
        availableSeats: 3,
        totalSeats: 3,
      });

      // 6. Direct create -> booking:created to user:<owner>, booking staff roles, and flight:<id> (counts)
      mockIo.roomEmits.length = 0;
      const directRes = await request(app)
        .post('/bookings')
        .set('Authorization', `Bearer ${tokens.passenger}`)
        .send({ flight_id: flight.id, seat_id: seats[1].id });
      expect(directRes.status).toBe(201);
      expect(mockIo.globalEmits).toEqual([]);
      const createdRooms = mockIo.roomEmits.filter((e) => e.event === 'booking:created').map((e) => e.room);
      expect(createdRooms.slice().sort()).toEqual([ownerRoom, ...staffRooms, flightRoom].sort());
      expect(createdRooms).not.toContain('ops_feed');
      expect(createdRooms).not.toContain('role:security');
      expect(createdRooms).not.toContain('role:medical');
      const createdFlightEmit = mockIo.roomEmits.find(
        (e) => e.event === 'booking:created' && e.room === flightRoom
      );
      expect(createdFlightEmit.payload).toEqual({
        flightId: flight.id,
        seatId: seats[1].id,
        status: 'confirmed',
        availableSeats: 2,
        totalSeats: 3,
      });
      expect(createdFlightEmit.payload.bookingId).toBeUndefined();
      expect(mockIo.roomEmits.some((e) => e.room === otherRoom)).toBe(false);
    });

    test('hold expiry frees seat, emits seat:released to flight:<id> only and booking:hold_expired to owner only', async () => {
      const { flight, seats } = await createTestFlight({ flightNumber: 'RT-EXP1' });
      const mockIo = createMockIo();
      app.set('io', mockIo);

      const ownerRoom = `user:${users.passenger.id}`;
      const otherRoom = `user:${users.other_passenger.id}`;
      const flightRoom = `flight:${flight.id}`;

      const holdRes = await request(app)
        .post('/bookings/hold')
        .set('Authorization', `Bearer ${tokens.passenger}`)
        .send({ flight_id: flight.id, seat_id: seats[0].id });
      expect(holdRes.status).toBe(201);
      const bookingId = holdRes.body.booking.id;

      // Expire the hold in DB
      await pool.query("UPDATE booking SET held_until = now() - interval '1 minute' WHERE id = $1", [bookingId]);
      mockIo.roomEmits.length = 0;

      const cleanedCount = await cleanupExpiredHolds(pool, mockIo);
      expect(cleanedCount).toBe(1);
      expect(mockIo.globalEmits).toEqual([]);

      // Seat is freed and booking is cancelled in DB
      const seatRow = await pool.query('SELECT is_booked FROM seat WHERE id = $1', [seats[0].id]);
      expect(seatRow.rows[0].is_booked).toBe(false);
      const bookingRow = await pool.query('SELECT status FROM booking WHERE id = $1', [bookingId]);
      expect(bookingRow.rows[0].status).toBe('cancelled');

      // seat:released goes ONLY to flight:<id> with public seat counts
      const releasedEmits = mockIo.roomEmits.filter((e) => e.event === 'seat:released');
      expect(releasedEmits.length).toBe(1);
      expect(releasedEmits[0].room).toBe(flightRoom);
      expect(releasedEmits[0].payload).toEqual({
        flightId: flight.id,
        seatId: seats[0].id,
        status: 'available',
        availableSeats: 3,
        totalSeats: 3,
      });
      expect(releasedEmits[0].payload.bookingId).toBeUndefined();
      expect(releasedEmits[0].payload.userId).toBeUndefined();

      // booking:hold_expired goes ONLY to user:<owner>
      const expiredEmits = mockIo.roomEmits.filter((e) => e.event === 'booking:hold_expired');
      expect(expiredEmits.length).toBe(1);
      expect(expiredEmits[0].room).toBe(ownerRoom);
      expect(expiredEmits[0].payload).toEqual({ bookingId, flightId: flight.id });

      // Unrelated users / ops_feed / security / medical receive nothing
      expect(mockIo.roomEmits.some((e) => e.room === otherRoom)).toBe(false);
      expect(mockIo.roomEmits.some((e) => e.room === 'ops_feed')).toBe(false);
      expect(mockIo.roomEmits.some((e) => e.room === 'role:security')).toBe(false);
      expect(mockIo.roomEmits.some((e) => e.room === 'role:medical')).toBe(false);
    });

    test('real Socket.IO: security and medical sockets do NOT receive booking events; admin, ops_manager, ground_crew and owner do', async () => {
      const { flight, seats } = await createTestFlight({ flightNumber: 'RT-SOCK1' });
      app.set('io', realIo);

      await new Promise((resolve) => server.listen(0, resolve));
      const { port } = server.address();

      const connectRole = async (role) => {
        const client = ioClient(`http://localhost:${port}`, {
          auth: { token: tokens[role] },
          transports: ['websocket'],
        });
        const events = [];
        for (const ev of ['booking:created', 'booking:confirmed', 'booking:checked_in', 'booking:cancelled']) {
          client.on(ev, (payload) => events.push({ event: ev, payload }));
        }
        await new Promise((resolve, reject) => {
          client.on('connect', resolve);
          client.on('connect_error', reject);
        });
        return { client, events };
      };

      const sockets = {};
      try {
        for (const role of ['passenger', 'admin', 'ops_manager', 'ground_crew', 'security', 'medical']) {
          sockets[role] = await connectRole(role);
        }

        // Hold + confirm -> booking:confirmed
        const holdRes = await request(app)
          .post('/bookings/hold')
          .set('Authorization', `Bearer ${tokens.passenger}`)
          .send({ flight_id: flight.id, seat_id: seats[0].id });
        expect(holdRes.status).toBe(201);

        const confirmRes = await request(app)
          .post(`/bookings/${holdRes.body.booking.id}/confirm-payment`)
          .set('Authorization', `Bearer ${tokens.passenger}`)
          .send({ payment_method: 'mock_card' });
        expect(confirmRes.status).toBe(200);

        // Check-in -> booking:checked_in
        const checkInRes = await request(app)
          .post(`/bookings/${holdRes.body.booking.id}/check-in`)
          .set('Authorization', `Bearer ${tokens.passenger}`)
          .send({});
        expect(checkInRes.status).toBe(200);

        // Cancel -> booking:cancelled
        const cancelRes = await request(app)
          .post(`/bookings/${holdRes.body.booking.id}/cancel`)
          .set('Authorization', `Bearer ${tokens.passenger}`)
          .send({});
        expect(cancelRes.status).toBe(200);

        // Direct create -> booking:created
        const createRes = await request(app)
          .post('/bookings')
          .set('Authorization', `Bearer ${tokens.passenger}`)
          .send({ flight_id: flight.id, seat_id: seats[1].id });
        expect(createRes.status).toBe(201);

        await new Promise((r) => setTimeout(r, 200));

        const expectedEvents = ['booking:confirmed', 'booking:checked_in', 'booking:cancelled', 'booking:created'];
        for (const role of ['passenger', 'admin', 'ops_manager', 'ground_crew']) {
          const received = sockets[role].events.map((e) => e.event);
          expect(received.slice().sort()).toEqual(expectedEvents.slice().sort());
        }
        expect(sockets.security.events).toEqual([]);
        expect(sockets.medical.events).toEqual([]);
      } finally {
        for (const s of Object.values(sockets)) {
          s.client.disconnect();
        }
        await new Promise((resolve) => server.close(resolve));
      }
    });

    test('flight status/gate/cancel events target flight:<id> with public fields only and ops_feed with full payload', async () => {
      const { flight } = await createTestFlight({ flightNumber: 'RT-FL1', depHours: 36, arrHours: 38 });
      const mockIo = createMockIo();
      app.set('io', mockIo);

      const statusRes = await request(app)
        .patch(`/flights/${flight.id}/status`)
        .set('Authorization', `Bearer ${tokens.ops_manager}`)
        .send({ status: 'boarding' });
      expect(statusRes.status).toBe(200);
      expect(mockIo.globalEmits).toEqual([]);

      const publicEmit = mockIo.roomEmits.find(
        (e) => e.event === 'flight:status_updated' && e.room === `flight:${flight.id}`
      );
      const opsEmit = mockIo.roomEmits.find(
        (e) => e.event === 'flight:status_updated' && e.room === 'ops_feed'
      );
      expect(publicEmit).toBeDefined();
      expect(publicEmit.payload.status).toBe('boarding');
      expect(publicEmit.payload).toHaveProperty('estimated_departure');
      expect(publicEmit.payload).toHaveProperty('estimated_arrival');
      expect(publicEmit.payload).toHaveProperty('gate');
      expect(publicEmit.payload.cascade).toBeUndefined();
      expect(opsEmit).toBeDefined();

      // Cancel flight
      mockIo.roomEmits.length = 0;
      const cancelFlightRes = await request(app)
        .patch(`/flights/${flight.id}/status`)
        .set('Authorization', `Bearer ${tokens.admin}`)
        .send({ status: 'cancelled' });
      expect(cancelFlightRes.status).toBe(200);
      expect(mockIo.globalEmits).toEqual([]);
      const publicCancel = mockIo.roomEmits.find(
        (e) => e.event === 'flight:cancelled' && e.room === `flight:${flight.id}`
      );
      expect(publicCancel.payload).toEqual({ flightId: flight.id, status: 'cancelled' });
      expect(publicCancel.payload.cascade).toBeUndefined();
    });
  });

  describe('PART B.3: Access Control Matrix (anonymous, passenger, staff, ops_manager, admin)', () => {
    let flightId;

    beforeAll(async () => {
      const { flight } = await createTestFlight({ flightNumber: 'ACL-101' });
      flightId = flight.id;
    });

    test('GET /flights/:id hides turnaround_checklist from anonymous & passenger, returns full object to staff/ops/admin', async () => {
      for (const actor of ['anonymous', 'passenger']) {
        const req = request(app).get(`/flights/${flightId}`);
        if (actor !== 'anonymous') req.set('Authorization', `Bearer ${tokens[actor]}`);
        const res = await req;
        expect(res.status).toBe(200);
        expect(res.body.flight).toBeDefined();
        expect(res.body.flight.flight_number).toBe('ACL-101');
        expect(res.body.turnaround_checklist).toBeUndefined();
      }

      for (const actor of ['ground_crew', 'ops_manager', 'admin']) {
        const res = await request(app)
          .get(`/flights/${flightId}`)
          .set('Authorization', `Bearer ${tokens[actor]}`);
        expect(res.status).toBe(200);
        expect(res.body.flight).toBeDefined();
        expect(Array.isArray(res.body.turnaround_checklist)).toBe(true);
      }
    });

    test('GET /flights and GET /airports remain public', async () => {
      const fRes = await request(app).get('/flights');
      expect(fRes.status).toBe(200);
      const aRes = await request(app).get('/airports');
      expect(aRes.status).toBe(200);
    });

    test.each([
      '/flights/{id}/delays',
      '/gates',
      '/resources',
      '/resource-assignments',
      '/turnaround',
    ])('route %s enforces 401 anon, 403 passenger, 200 staff/ops_manager/admin', async (template) => {
      const path = template.replace('{id}', String(flightId));

      const anonRes = await request(app).get(path);
      expect(anonRes.status).toBe(401);

      const passRes = await request(app)
        .get(path)
        .set('Authorization', `Bearer ${tokens.passenger}`);
      expect(passRes.status).toBe(403);

      for (const role of ['ground_crew', 'ops_manager', 'admin']) {
        const res = await request(app)
          .get(path)
          .set('Authorization', `Bearer ${tokens[role]}`);
        expect(res.status).toBe(200);
      }
    });
  });

  describe('PART C: subscribe_flight Validation & searchFlights price_cents', () => {
    test('subscribe_flight rejects non-positive-integer flightId with subscribe_error', async () => {
      const { flight } = await createTestFlight({ flightNumber: 'SUB-101' });

      await new Promise((resolve) => server.listen(0, resolve));
      const { port } = server.address();
      const client = ioClient(`http://localhost:${port}`, {
        auth: { token: tokens.passenger },
        transports: ['websocket'],
      });

      try {
        await new Promise((resolve, reject) => {
          client.on('connect', resolve);
          client.on('connect_error', reject);
        });

        const errors = [];
        client.on('subscribe_error', (err) => errors.push(err));

        client.emit('subscribe_flight', 'abc');
        client.emit('subscribe_flight', -5);
        client.emit('subscribe_flight', 0);
        client.emit('subscribe_flight', 1.5);

        await new Promise((r) => setTimeout(r, 200));
        expect(errors.length).toBe(4);
        expect(errors[0].error).toMatch(/positive integer/i);

        // Valid flightId should not emit subscribe_error
        const countBefore = errors.length;
        client.emit('subscribe_flight', flight.id);
        await new Promise((r) => setTimeout(r, 150));
        expect(errors.length).toBe(countBefore);
      } finally {
        client.disconnect();
        await new Promise((resolve) => server.close(resolve));
      }
    });

    test('searchFlights returns both mock_price_cents and price_cents with the same value', async () => {
      await createTestFlight({ flightNumber: 'PRC-101', depHours: 72, arrHours: 74 });
      const res = await searchFlights({ origin: 'DEL', destination: 'BOM' });
      expect(res.flights.length).toBeGreaterThan(0);
      for (const f of res.flights) {
        expect(f.price_cents).toBe(f.base_price_cents);
        expect(f.mock_price_cents).toBe(f.base_price_cents);
      }
    });
  });
});
