import express from 'express';
import http from 'http';
import { pool } from '../src/db/pool.js';
import { authRouter } from '../src/routes/auth.js';
import { airportsRouter } from '../src/routes/airports.js';
import { aircraftTypesRouter } from '../src/routes/aircraftTypes.js';
import { facilitiesRouter } from '../src/routes/facilities.js';
import { signToken } from '../src/utils/jwt.js';

describe('Batch E1: Users, Auth, Passenger, Airports, Aircraft Types & Facilities', () => {
  let server;
  let baseUrl;
  let adminUser;
  let adminToken;
  let delId;

  const createdUserIds = [];
  const createdAirportIds = [];
  const createdAircraftTypeIds = [];
  const createdFacilityIds = [];

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/auth', authRouter);
    app.use('/airports', airportsRouter);
    app.use('/aircraft-types', aircraftTypesRouter);
    app.use('/facilities', facilitiesRouter);

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const uRes = await pool.query(
      `INSERT INTO "user" (name, email, password_hash, role)
       VALUES ('BatchE1 Admin', $1, 'hash', 'admin') RETURNING id, email, role`,
      [`batche1_admin_${Date.now()}@test.com`]
    );
    adminUser = uRes.rows[0];
    createdUserIds.push(adminUser.id);
    adminToken = signToken({ id: adminUser.id, role: 'admin', email: adminUser.email });

    const apRes = await pool.query("SELECT id FROM airport WHERE code = 'DEL'");
    delId = apRes.rows[0].id;
  });

  afterAll(async () => {
    if (createdFacilityIds.length > 0) {
      await pool.query('DELETE FROM facility WHERE id = ANY($1::int[])', [createdFacilityIds]);
    }
    if (createdAircraftTypeIds.length > 0) {
      await pool.query('DELETE FROM aircraft_type WHERE id = ANY($1::int[])', [createdAircraftTypeIds]);
    }
    if (createdAirportIds.length > 0) {
      await pool.query('DELETE FROM airport WHERE id = ANY($1::int[])', [createdAirportIds]);
    }
    if (createdUserIds.length > 0) {
      await pool.query('DELETE FROM "user" WHERE id = ANY($1::int[])', [createdUserIds]);
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  describe('1. Auth Zod Validation & Case-Insensitive Email', () => {
    it('validates /auth/register (name 2-100, email format, password 8-128)', async () => {
      const shortName = await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'A', email: 'valid@test.com', password: 'Password123' }),
      });
      expect(shortName.status).toBe(400);

      const badEmail = await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Valid Name', email: 'not-an-email', password: 'Password123' }),
      });
      expect(badEmail.status).toBe(400);

      const longPass = await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Valid Name', email: 'valid@test.com', password: 'x'.repeat(129) }),
      });
      expect(longPass.status).toBe(400);
    });

    it('normalizes email on /auth/register, rejects case-insensitive duplicate (409), and logs in case-insensitively', async () => {
      const rawEmail = `BatchE1_User_${Date.now()}@Test.COM`;
      const regRes = await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '  Priya User  ', email: `  ${rawEmail}  `, password: 'Password123!' }),
      });
      expect(regRes.status).toBe(201);
      const regData = await regRes.json();
      createdUserIds.push(regData.user.id);
      expect(regData.user.email).toBe(rawEmail.toLowerCase());
      expect(regData.user.name).toBe('Priya User');

      const dupRes = await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Other User', email: rawEmail.toUpperCase(), password: 'Password123!' }),
      });
      expect(dupRes.status).toBe(409);

      const loginRes = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: rawEmail.toUpperCase(), password: 'Password123!' }),
      });
      expect(loginRes.status).toBe(200);

      await expect(
        pool.query(
          `INSERT INTO "user" (name, email, password_hash, role)
           VALUES ('Dup', $1, 'hash', 'passenger')`,
          [rawEmail.toUpperCase()]
        )
      ).rejects.toMatchObject({ code: '23505' });
    });
  });

  describe('2. Passenger date_of_birth CHECK', () => {
    it('enforces chk_passenger_dob at the database level', async () => {
      await expect(
        pool.query(
          `INSERT INTO passenger (name, email, date_of_birth)
           VALUES ('Future Baby', 'future@test.com', CURRENT_DATE + 1)`
        )
      ).rejects.toMatchObject({ code: '23514' });

      await expect(
        pool.query(
          `INSERT INTO passenger (name, email, date_of_birth)
           VALUES ('Too Old', 'old@test.com', DATE '1899-12-31')`
        )
      ).rejects.toMatchObject({ code: '23514' });
    });
  });

  describe('3. Airports Validation & Constraints', () => {
    it('validates code ^[A-Z]{3}$ and min_connection_minutes 15..240', async () => {
      const badCode = await fetch(`${baseUrl}/airports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: 'Bad Code', code: 'AB12', timezone: 'UTC' }),
      });
      expect(badCode.status).toBe(400);

      const badMct = await fetch(`${baseUrl}/airports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: 'Bad MCT', code: 'ZQY', min_connection_minutes: 10 }),
      });
      expect(badMct.status).toBe(400);

      const okRes = await fetch(`${baseUrl}/airports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: 'Test ZQX', code: 'zqx', timezone: 'UTC', min_connection_minutes: 60 }),
      });
      expect(okRes.status).toBe(201);
      const okData = await okRes.json();
      createdAirportIds.push(okData.airport.id);
      expect(okData.airport.code).toBe('ZQX');
    });
  });

  describe('4. Aircraft Types Validation & Uniqueness', () => {
    it('validates capacity 1..1000 and enforces case-insensitive unique model', async () => {
      const badCap = await fetch(`${baseUrl}/aircraft-types`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ model: 'TestJet-999', capacity: 1200, size_class: 'large' }),
      });
      expect(badCap.status).toBe(400);

      const modelName = `TestJet-${Date.now()}`;
      const okRes = await fetch(`${baseUrl}/aircraft-types`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ model: modelName, capacity: 180, size_class: 'medium' }),
      });
      expect(okRes.status).toBe(201);
      createdAircraftTypeIds.push((await okRes.json()).aircraft_type.id);

      const dupRes = await fetch(`${baseUrl}/aircraft-types`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ model: modelName.toUpperCase(), capacity: 180, size_class: 'medium' }),
      });
      expect(dupRes.status).toBe(409);
    });
  });

  describe('5. Facilities Uniqueness', () => {
    it('returns 409 when creating a duplicate facility at the same airport, name, and terminal', async () => {
      const facName = `E1 Lounge ${Date.now()}`;
      const r1 = await fetch(`${baseUrl}/facilities`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          airport_id: delId,
          name: facName,
          type: 'lounge',
          location_terminal: 'Terminal 3',
        }),
      });
      expect(r1.status).toBe(201);
      createdFacilityIds.push((await r1.json()).facility.id);

      const rDup = await fetch(`${baseUrl}/facilities`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          airport_id: delId,
          name: facName.toLowerCase(),
          type: 'lounge',
          location_terminal: 'terminal 3',
        }),
      });
      expect(rDup.status).toBe(409);
    });
  });
});
