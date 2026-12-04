import request from 'supertest';
import { app } from '../src/index.js';
import { pool } from '../src/db/pool.js';
import { signToken } from '../src/utils/jwt.js';

describe('Live bugs regression (assistance visibility & flight timezone)', () => {
  const passengerUser = { id: 971, role: 'passenger', email: 'livebug_pax@test.com' };
  const medicalUser = { id: 972, role: 'medical', email: 'livebug_med@test.com' };
  const groundUser = { id: 973, role: 'ground_crew', email: 'livebug_gnd@test.com' };
  const adminUser = { id: 974, role: 'admin', email: 'livebug_adm@test.com' };

  let tokPax;
  let tokMed;
  let tokGnd;
  let tokAdm;

  let originId;
  let destId;
  let aircraftTypeId;
  let gateId;
  const createdFlightIds = [];
  const createdBookingIds = [];

  beforeAll(async () => {
    tokPax = signToken(passengerUser);
    tokMed = signToken(medicalUser);
    tokGnd = signToken(groundUser);
    tokAdm = signToken(adminUser);

    await pool.query(
      `INSERT INTO "user" (id, name, email, password_hash, role)
       VALUES
         (971, 'LiveBug Pax', 'livebug_pax@test.com', 'hash', 'passenger'),
         (972, 'LiveBug Med', 'livebug_med@test.com', 'hash', 'medical'),
         (973, 'LiveBug Ground', 'livebug_gnd@test.com', 'hash', 'ground_crew'),
         (974, 'LiveBug Admin', 'livebug_adm@test.com', 'hash', 'admin')
       ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role`
    );

    const oRes = await pool.query(
      `INSERT INTO airport (name, code, timezone) VALUES ('LiveBug Origin', 'LBO', 'Asia/Kolkata')
       ON CONFLICT (code) DO UPDATE SET timezone = 'Asia/Kolkata' RETURNING id`
    );
    originId = oRes.rows[0].id;

    const dRes = await pool.query(
      `INSERT INTO airport (name, code, timezone) VALUES ('LiveBug Dest', 'LBD', 'Asia/Kolkata')
       ON CONFLICT (code) DO UPDATE SET timezone = 'Asia/Kolkata' RETURNING id`
    );
    destId = dRes.rows[0].id;

    const acRes = await pool.query('SELECT id, size_class FROM aircraft_type LIMIT 1');
    aircraftTypeId = acRes.rows[0].id;

    const gRes = await pool.query(
      `INSERT INTO gate (airport_id, code, size_class, status)
       VALUES ($1, 'LB1', 'jumbo', 'available')
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [originId]
    );
    if (gRes.rows.length > 0) {
      gateId = gRes.rows[0].id;
    } else {
      const existingGate = await pool.query(
        `SELECT id FROM gate WHERE airport_id = $1 AND code = 'LB1'`,
        [originId]
      );
      gateId = existingGate.rows[0].id;
    }
  });

  afterAll(async () => {
    if (createdBookingIds.length > 0) {
      await pool.query('DELETE FROM assistance_request WHERE booking_id = ANY($1::int[])', [createdBookingIds]);
      await pool.query('DELETE FROM payment WHERE booking_id = ANY($1::int[])', [createdBookingIds]);
      await pool.query('DELETE FROM booking WHERE id = ANY($1::int[])', [createdBookingIds]);
    }
    if (createdFlightIds.length > 0) {
      await pool.query('DELETE FROM turnaround_checklist WHERE flight_id = ANY($1::int[])', [createdFlightIds]);
      await pool.query('DELETE FROM seat WHERE flight_id = ANY($1::int[])', [createdFlightIds]);
      await pool.query('DELETE FROM flight WHERE id = ANY($1::int[])', [createdFlightIds]);
    }
    if (gateId) await pool.query('DELETE FROM gate WHERE id = $1', [gateId]);
    if (originId) await pool.query('DELETE FROM airport WHERE id = $1', [originId]);
    if (destId) await pool.query('DELETE FROM airport WHERE id = $1', [destId]);
    await pool.query('DELETE FROM "user" WHERE id IN (971, 972, 973, 974)');
  });

  describe('BUG 2: Flight scheduling timezone handling', () => {
    it('rejects POST /flights with offset-less naive datetime strings (no Z or ±HH:MM)', async () => {
      const res = await request(app)
        .post('/flights')
        .set('Authorization', `Bearer ${tokAdm}`)
        .send({
          flight_number: 'LB-901',
          aircraft_type_id: aircraftTypeId,
          origin_id: originId,
          dest_id: destId,
          scheduled_departure: '2027-06-15T05:30',
          scheduled_arrival: '2027-06-15T07:30',
          gate_id: gateId,
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
    });

    it('stores ISO timestamp with +05:30 offset as exact UTC instant and round-trips as 05:30 in Asia/Kolkata', async () => {
      // 05:30 IST (+05:30) == 00:00 UTC
      const depIst = '2027-06-16T05:30:00+05:30';
      const arrIst = '2027-06-16T07:45:00+05:30';

      const res = await request(app)
        .post('/flights')
        .set('Authorization', `Bearer ${tokAdm}`)
        .send({
          flight_number: 'LB-902',
          aircraft_type_id: aircraftTypeId,
          origin_id: originId,
          dest_id: destId,
          scheduled_departure: depIst,
          scheduled_arrival: arrIst,
          gate_id: gateId,
        });

      expect(res.status).toBe(201);
      createdFlightIds.push(res.body.flight.id);

      const savedDep = new Date(res.body.flight.scheduled_departure);
      expect(savedDep.toISOString()).toBe('2027-06-16T00:00:00.000Z');

      const formattedInIst = new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Kolkata',
      }).format(savedDep);
      expect(formattedInIst).toBe('05:30');
    });
  });

  describe('BUG 1: Passenger assistance requests visible on staff (medical/ground) and admin portals', () => {
    it('returns newly created passenger assistance request to medical, ground_crew, and admin', async () => {
      // Create a future flight
      const dep = new Date(Date.now() + 30 * 3600_000).toISOString();
      const arr = new Date(Date.now() + 32 * 3600_000).toISOString();
      const fRes = await request(app)
        .post('/flights')
        .set('Authorization', `Bearer ${tokAdm}`)
        .send({
          flight_number: 'LB-903',
          aircraft_type_id: aircraftTypeId,
          origin_id: originId,
          dest_id: destId,
          scheduled_departure: dep,
          scheduled_arrival: arr,
          gate_id: gateId,
        });
      expect(fRes.status).toBe(201);
      const flightId = fRes.body.flight.id;
      createdFlightIds.push(flightId);

      const seatRes = await pool.query('SELECT id FROM seat WHERE flight_id = $1 AND is_booked = false LIMIT 1', [flightId]);
      const seatId = seatRes.rows[0].id;

      // Passenger holds and confirms booking
      const holdRes = await request(app)
        .post('/bookings/hold')
        .set('Authorization', `Bearer ${tokPax}`)
        .send({
          flight_id: flightId,
          seat_id: seatId,
          passenger: { name: 'LiveBug Pax', email: `lb_pax_${Date.now()}@test.com` },
        });
      expect(holdRes.status).toBe(201);
      const bookingId = holdRes.body.booking.id;
      createdBookingIds.push(bookingId);

      const confRes = await request(app)
        .post(`/bookings/${bookingId}/confirm-payment`)
        .set('Authorization', `Bearer ${tokPax}`)
        .send({ payment_method: 'mock_card' });
      expect(confRes.status).toBe(200);

      // Passenger creates assistance request
      const assistRes = await request(app)
        .post(`/bookings/${bookingId}/assistance`)
        .set('Authorization', `Bearer ${tokPax}`)
        .send({ type: 'medical', notes: 'Need oxygen support' });
      expect(assistRes.status).toBe(201);
      const assistId = assistRes.body.request.id;

      // Medical, ground_crew, and admin all see the new request
      for (const [role, tok] of [
        ['medical', tokMed],
        ['ground_crew', tokGnd],
        ['admin', tokAdm],
      ]) {
        const listRes = await request(app)
          .get('/bookings/assistance/all?flight=LB-903')
          .set('Authorization', `Bearer ${tok}`);
        expect(listRes.status).toBe(200);
        const found = (listRes.body.requests || []).find((r) => r.id === assistId);
        expect(found).toBeDefined();
        expect(found.type).toBe('medical');
        expect(found.status).toBe('requested');
      }
    });

    it('emits assistance:created when assistance_type is supplied on POST /bookings/hold', async () => {
      const emitted = [];
      const origIo = app.get('io');
      const stubIo = {
        to: () => stubIo,
        emit: (eventName, payload) => emitted.push({ eventName, payload }),
      };
      app.set('io', stubIo);

      try {
        const flightId = createdFlightIds[createdFlightIds.length - 1];
        const seatRes = await pool.query('SELECT id FROM seat WHERE flight_id = $1 AND is_booked = false LIMIT 1', [flightId]);
        const seatId = seatRes.rows[0].id;

        const holdRes = await request(app)
          .post('/bookings/hold')
          .set('Authorization', `Bearer ${tokPax}`)
          .send({
            flight_id: flightId,
            seat_id: seatId,
            assistance_type: 'wheelchair',
            assistance_notes: 'Gate escort',
            passenger: { name: 'LiveBug HoldPax', email: `lb_hold_${Date.now()}@test.com` },
          });
        expect(holdRes.status).toBe(201);
        createdBookingIds.push(holdRes.body.booking.id);
        expect(holdRes.body.assistance).toBeTruthy();
        expect(emitted.some((e) => e.eventName === 'assistance:created')).toBe(true);
      } finally {
        app.set('io', origIo);
      }
    });
  });
});
