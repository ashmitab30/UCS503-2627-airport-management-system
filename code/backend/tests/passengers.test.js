import request from 'supertest';
import { app } from '../src/index.js';
import { pool } from '../src/db/pool.js';
import { signToken } from '../src/utils/jwt.js';

describe('GET /passengers & GET /passengers/:id/bookings', () => {
  const createdUserIds = [];
  const createdFlightIds = [];
  const createdBookingIds = [];
  const tokens = {};
  let airports = {};
  let aircraftTypeId;

  let testPrefix;
  let paxAlpha;
  let paxBeta;
  let paxGamma;
  let staffUser;

  async function createFlight({ flightNumber, depHours, arrHours, status = 'scheduled' }) {
    const res = await pool.query(
      `INSERT INTO flight (
         flight_number, aircraft_type_id, origin_id, dest_id,
         scheduled_departure, scheduled_arrival, status, base_price_cents
       )
       VALUES (
         $1, $2, $3, $4,
         now() + ($5 || ' hours')::interval,
         now() + ($6 || ' hours')::interval,
         $7, 500000
       )
       RETURNING *`,
      [flightNumber, aircraftTypeId, airports.DEL.id, airports.BOM.id, depHours, arrHours, status]
    );
    createdFlightIds.push(res.rows[0].id);
    return res.rows[0];
  }

  async function createBooking({ userId, flightId, status, ref }) {
    const res = await pool.query(
      `INSERT INTO booking (user_id, flight_id, status, booking_ref, price_cents)
       VALUES ($1, $2, $3, $4, 500000)
       RETURNING *`,
      [userId, flightId, status, ref]
    );
    createdBookingIds.push(res.rows[0].id);
    return res.rows[0];
  }

  beforeAll(async () => {
    testPrefix = `paxtest_${Date.now()}`;

    const apRes = await pool.query("SELECT id, code FROM airport WHERE code IN ('DEL', 'BOM')");
    for (const row of apRes.rows) airports[row.code] = row;

    const actRes = await pool.query('SELECT id FROM aircraft_type LIMIT 1');
    aircraftTypeId = actRes.rows[0].id;

    for (const role of ['admin', 'ops_manager', 'passenger', 'ground_crew', 'security', 'medical']) {
      const uRes = await pool.query(
        `INSERT INTO "user" (name, email, password_hash, role)
         VALUES ($1, $2, 'hash', $3)
         RETURNING id, name, email, role, created_at`,
        [`Role ${role} ${testPrefix}`, `${testPrefix}_${role}@example.com`, role]
      );
      createdUserIds.push(uRes.rows[0].id);
      tokens[role] = signToken(uRes.rows[0]);
      if (role === 'ground_crew') staffUser = uRes.rows[0];
    }

    // Create 3 passenger accounts with distinct created_at timestamps for deterministic ordering
    const p1 = await pool.query(
      `INSERT INTO "user" (name, email, password_hash, role, created_at)
       VALUES ($1, $2, 'hash', 'passenger', now() - interval '3 minutes')
       RETURNING id, name, email, role, created_at`,
      [`Alice ${testPrefix}`, `alice_${testPrefix}@example.com`]
    );
    paxAlpha = p1.rows[0];
    createdUserIds.push(paxAlpha.id);

    const p2 = await pool.query(
      `INSERT INTO "user" (name, email, password_hash, role, created_at)
       VALUES ($1, $2, 'hash', 'passenger', now() - interval '2 minutes')
       RETURNING id, name, email, role, created_at`,
      [`Bob ${testPrefix}`, `bob_${testPrefix}@example.com`]
    );
    paxBeta = p2.rows[0];
    createdUserIds.push(paxBeta.id);

    const p3 = await pool.query(
      `INSERT INTO "user" (name, email, password_hash, role, created_at)
       VALUES ($1, $2, 'hash', 'passenger', now() - interval '1 minute')
       RETURNING id, name, email, role, created_at`,
      [`Charlie ${testPrefix}`, `charlie_special_${testPrefix}@example.com`]
    );
    paxGamma = p3.rows[0];
    createdUserIds.push(paxGamma.id);

    // Flights for booking count tests
    const futureFlight = await createFlight({ flightNumber: 'PT-101', depHours: 48, arrHours: 50, status: 'scheduled' });
    const pastFlight = await createFlight({ flightNumber: 'PT-102', depHours: -48, arrHours: -46, status: 'landed' });
    const cancelledFlight = await createFlight({ flightNumber: 'PT-103', depHours: 72, arrHours: 74, status: 'cancelled' });

    // paxAlpha: 1 future confirmed, 1 past confirmed, 1 future cancelled booking, 1 confirmed on cancelled flight
    // -> booking_count = 3 (non-cancelled), upcoming_booking_count = 1
    await createBooking({ userId: paxAlpha.id, flightId: futureFlight.id, status: 'confirmed', ref: `PT-${Date.now().toString().slice(-5)}A` });
    await createBooking({ userId: paxAlpha.id, flightId: pastFlight.id, status: 'confirmed', ref: `PT-${Date.now().toString().slice(-5)}B` });
    await createBooking({ userId: paxAlpha.id, flightId: futureFlight.id, status: 'cancelled', ref: `PT-${Date.now().toString().slice(-5)}C` });
    await createBooking({ userId: paxAlpha.id, flightId: cancelledFlight.id, status: 'confirmed', ref: `PT-${Date.now().toString().slice(-5)}D` });
  });

  afterAll(async () => {
    if (createdBookingIds.length) {
      await pool.query('DELETE FROM booking WHERE id = ANY($1::int[])', [createdBookingIds]);
    }
    if (createdFlightIds.length) {
      await pool.query('DELETE FROM flight WHERE id = ANY($1::int[])', [createdFlightIds]);
    }
    if (createdUserIds.length) {
      await pool.query('DELETE FROM "user" WHERE id = ANY($1::int[])', [createdUserIds]);
    }
  });

  describe('Role access control', () => {
    it('returns 401 for anonymous requests', async () => {
      const res1 = await request(app).get('/passengers');
      expect(res1.status).toBe(401);

      const res2 = await request(app).get(`/passengers/${paxAlpha.id}/bookings`);
      expect(res2.status).toBe(401);
    });

    it('returns 403 for passenger and non-admin staff roles', async () => {
      for (const role of ['passenger', 'ground_crew', 'security', 'medical']) {
        const res = await request(app)
          .get('/passengers')
          .set('Authorization', `Bearer ${tokens[role]}`);
        expect(res.status).toBe(403);

        const resBookings = await request(app)
          .get(`/passengers/${paxAlpha.id}/bookings`)
          .set('Authorization', `Bearer ${tokens[role]}`);
        expect(resBookings.status).toBe(403);
      }
    });

    it('allows admin and ops_manager', async () => {
      for (const role of ['admin', 'ops_manager']) {
        const res = await request(app)
          .get('/passengers')
          .set('Authorization', `Bearer ${tokens[role]}`);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body.passengers)).toBe(true);
        expect(typeof res.body.total).toBe('number');
      }
    });
  });

  describe('Search, pagination, ordering, and counts', () => {
    it('returns only role=passenger users, newest first, with accurate booking counts', async () => {
      const res = await request(app)
        .get('/passengers')
        .query({ q: testPrefix })
        .set('Authorization', `Bearer ${tokens.admin}`);

      expect(res.status).toBe(200);
      // 1 passenger role user from role loop + paxAlpha, paxBeta, paxGamma = 4
      expect(res.body.total).toBe(4);
      expect(res.body.passengers.length).toBe(4);

      // Staff user with testPrefix in name/email must NOT appear
      expect(res.body.passengers.some((p) => p.id === staffUser.id)).toBe(false);

      // Check newest-first order among paxGamma -> paxBeta -> paxAlpha
      const ids = res.body.passengers.map((p) => p.id);
      expect(ids.indexOf(paxGamma.id)).toBeLessThan(ids.indexOf(paxBeta.id));
      expect(ids.indexOf(paxBeta.id)).toBeLessThan(ids.indexOf(paxAlpha.id));

      // Check paxAlpha counts
      const alphaRow = res.body.passengers.find((p) => p.id === paxAlpha.id);
      expect(alphaRow).toMatchObject({
        id: paxAlpha.id,
        name: paxAlpha.name,
        email: paxAlpha.email,
        booking_count: 3,
        upcoming_booking_count: 1,
      });
      expect(alphaRow.created_at).toBeDefined();
      expect(alphaRow.password_hash).toBeUndefined();
    });

    it('filters by name or email via q (case-insensitive)', async () => {
      const byName = await request(app)
        .get('/passengers')
        .query({ q: `alice ${testPrefix}` })
        .set('Authorization', `Bearer ${tokens.ops_manager}`);

      expect(byName.status).toBe(200);
      expect(byName.body.total).toBe(1);
      expect(byName.body.passengers[0].id).toBe(paxAlpha.id);

      const byEmail = await request(app)
        .get('/passengers')
        .query({ q: `CHARLIE_SPECIAL_${testPrefix}` })
        .set('Authorization', `Bearer ${tokens.admin}`);

      expect(byEmail.status).toBe(200);
      expect(byEmail.body.total).toBe(1);
      expect(byEmail.body.passengers[0].id).toBe(paxGamma.id);
    });

    it('supports limit, offset, and clamps limit to max 100', async () => {
      const page1 = await request(app)
        .get('/passengers')
        .query({ q: testPrefix, limit: 2, offset: 0 })
        .set('Authorization', `Bearer ${tokens.admin}`);

      expect(page1.status).toBe(200);
      expect(page1.body.total).toBe(4);
      expect(page1.body.limit).toBe(2);
      expect(page1.body.offset).toBe(0);
      expect(page1.body.passengers.length).toBe(2);

      const page2 = await request(app)
        .get('/passengers')
        .query({ q: testPrefix, limit: 2, offset: 2 })
        .set('Authorization', `Bearer ${tokens.admin}`);

      expect(page2.status).toBe(200);
      expect(page2.body.total).toBe(4);
      expect(page2.body.passengers.length).toBe(2);

      const page1Ids = page1.body.passengers.map((p) => p.id);
      const page2Ids = page2.body.passengers.map((p) => p.id);
      expect(page1Ids.some((id) => page2Ids.includes(id))).toBe(false);

      const clamped = await request(app)
        .get('/passengers')
        .query({ limit: 500 })
        .set('Authorization', `Bearer ${tokens.admin}`);

      expect(clamped.status).toBe(200);
      expect(clamped.body.limit).toBe(100);
    });
  });

  describe('GET /passengers/:id/bookings', () => {
    it('returns bookings for a passenger account', async () => {
      const res = await request(app)
        .get(`/passengers/${paxAlpha.id}/bookings`)
        .set('Authorization', `Bearer ${tokens.admin}`);

      expect(res.status).toBe(200);
      expect(res.body.passenger.id).toBe(paxAlpha.id);
      expect(res.body.bookings.length).toBe(4);
      expect(res.body.bookings[0]).toHaveProperty('booking_ref');
      expect(res.body.bookings[0]).toHaveProperty('flight_number');
      expect(res.body.bookings[0]).toHaveProperty('origin_code');
      expect(res.body.bookings[0]).toHaveProperty('dest_code');
      expect(res.body.bookings[0]).toHaveProperty('scheduled_departure');
      expect(res.body.bookings[0]).toHaveProperty('status');
    });

    it('returns 400 for invalid id and 404 for non-passenger or missing user', async () => {
      const badId = await request(app)
        .get('/passengers/notanumber/bookings')
        .set('Authorization', `Bearer ${tokens.admin}`);
      expect(badId.status).toBe(400);

      const staffRes = await request(app)
        .get(`/passengers/${staffUser.id}/bookings`)
        .set('Authorization', `Bearer ${tokens.admin}`);
      expect(staffRes.status).toBe(404);
    });
  });
});
