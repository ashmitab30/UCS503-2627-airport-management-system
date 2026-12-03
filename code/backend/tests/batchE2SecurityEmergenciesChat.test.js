import express from 'express';
import http from 'http';
import { pool } from '../src/db/pool.js';
import { emergenciesRouter } from '../src/routes/emergencies.js';
import { chatRouter } from '../src/routes/chat.js';
import { signToken } from '../src/utils/jwt.js';

describe('Batch E2: Security, Emergencies & Chat Rules', () => {
  let server;
  let baseUrl;

  let staff1;
  let staff2;
  let passenger;
  let staff1Token;
  let staff2Token;

  let delId;
  let bomId;
  let activeFlightId;
  let cancelledFlightId;
  let landedFlightId;

  const createdUserIds = [];
  const createdFlightIds = [];
  const createdEmergencyIds = [];
  const createdSessionIds = [];
  const createdCheckpointIds = [];

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/emergencies', emergenciesRouter);
    app.use('/chat', chatRouter);

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const ts = Date.now();
    const u1 = await pool.query(
      `INSERT INTO "user" (name, email, password_hash, role)
       VALUES ('BatchE2 Ops1', $1, 'hash', 'ops_manager') RETURNING id, email, role`,
      [`batche2_ops1_${ts}@test.com`]
    );
    staff1 = u1.rows[0];
    createdUserIds.push(staff1.id);

    const u2 = await pool.query(
      `INSERT INTO "user" (name, email, password_hash, role)
       VALUES ('BatchE2 Ops2', $1, 'hash', 'ops_manager') RETURNING id, email, role`,
      [`batche2_ops2_${ts}@test.com`]
    );
    staff2 = u2.rows[0];
    createdUserIds.push(staff2.id);

    const uPass = await pool.query(
      `INSERT INTO "user" (name, email, password_hash, role)
       VALUES ('BatchE2 Pass', $1, 'hash', 'passenger') RETURNING id, email, role`,
      [`batche2_pass_${ts}@test.com`]
    );
    passenger = uPass.rows[0];
    createdUserIds.push(passenger.id);

    staff1Token = signToken({ id: staff1.id, role: 'ops_manager', email: staff1.email });
    staff2Token = signToken({ id: staff2.id, role: 'ops_manager', email: staff2.email });

    const airRes = await pool.query("SELECT id, code FROM airport WHERE code IN ('DEL', 'BOM')");
    delId = airRes.rows.find((a) => a.code === 'DEL').id;
    bomId = airRes.rows.find((a) => a.code === 'BOM').id;

    const actRes = await pool.query('SELECT id FROM aircraft_type LIMIT 1');
    const actId = actRes.rows[0].id;

    const fAct = await pool.query(
      `INSERT INTO flight (flight_number, aircraft_type_id, origin_id, dest_id,
                           scheduled_departure, scheduled_arrival, status, base_price_cents)
       VALUES ('BE2-ACT', $1, $2, $3, now() + INTERVAL '2 days', now() + INTERVAL '2 days 2 hours', 'scheduled', 500000)
       RETURNING id`,
      [actId, delId, bomId]
    );
    activeFlightId = fAct.rows[0].id;
    createdFlightIds.push(activeFlightId);

    const fCan = await pool.query(
      `INSERT INTO flight (flight_number, aircraft_type_id, origin_id, dest_id,
                           scheduled_departure, scheduled_arrival, status, base_price_cents)
       VALUES ('BE2-CAN', $1, $2, $3, now() + INTERVAL '2 days', now() + INTERVAL '2 days 2 hours', 'cancelled', 500000)
       RETURNING id`,
      [actId, delId, bomId]
    );
    cancelledFlightId = fCan.rows[0].id;
    createdFlightIds.push(cancelledFlightId);

    const fLand = await pool.query(
      `INSERT INTO flight (flight_number, aircraft_type_id, origin_id, dest_id,
                           scheduled_departure, scheduled_arrival, actual_departure, actual_arrival, status, base_price_cents)
       VALUES ('BE2-LND', $1, $2, $3, now() - INTERVAL '5 hours', now() - INTERVAL '3 hours', now() - INTERVAL '5 hours', now() - INTERVAL '3 hours', 'landed', 500000)
       RETURNING id`,
      [actId, delId, bomId]
    );
    landedFlightId = fLand.rows[0].id;
    createdFlightIds.push(landedFlightId);
  });

  afterAll(async () => {
    if (createdCheckpointIds.length > 0) {
      await pool.query('DELETE FROM security_checkpoint WHERE id = ANY($1::int[])', [createdCheckpointIds]);
    }
    if (createdSessionIds.length > 0) {
      await pool.query('DELETE FROM chat_session WHERE id = ANY($1::int[])', [createdSessionIds]);
    }
    if (createdEmergencyIds.length > 0) {
      await pool.query('DELETE FROM emergency_event WHERE id = ANY($1::int[])', [createdEmergencyIds]);
    }
    if (createdFlightIds.length > 0) {
      await pool.query('DELETE FROM flight WHERE id = ANY($1::int[])', [createdFlightIds]);
    }
    if (createdUserIds.length > 0) {
      await pool.query('DELETE FROM "user" WHERE id = ANY($1::int[])', [createdUserIds]);
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  describe('1. Migration 028 DB Constraints', () => {
    it('enforces uq_security_checkpoint_airport_name (case-insensitive)', async () => {
      const cpName = `BE2 Checkpoint ${Date.now()}`;
      const r1 = await pool.query(
        `INSERT INTO security_checkpoint (airport_id, name, status)
         VALUES ($1, $2, 'open') RETURNING id`,
        [delId, cpName]
      );
      createdCheckpointIds.push(r1.rows[0].id);

      await expect(
        pool.query(
          `INSERT INTO security_checkpoint (airport_id, name, status)
           VALUES ($1, $2, 'open')`,
          [delId, `  ${cpName.toUpperCase()}  `]
        )
      ).rejects.toMatchObject({ code: '23505' });
    });

    it('enforces chk_security_incident_closed_at', async () => {
      await expect(
        pool.query(
          `INSERT INTO security_incident (location, type, reported_by, severity, status, closed_at)
           VALUES ('Gate 1', 'unattended_baggage', $1, 'low', 'closed', NULL)`,
          [staff1.id]
        )
      ).rejects.toMatchObject({ code: '23514' });
    });

    it('enforces chk_chat_session_closed_at and chk_chat_session_assigned_agent', async () => {
      await expect(
        pool.query(
          `INSERT INTO chat_session (user_id, status, closed_at)
           VALUES ($1, 'closed', NULL)`,
          [passenger.id]
        )
      ).rejects.toMatchObject({ code: '23514' });

      await expect(
        pool.query(
          `INSERT INTO chat_session (user_id, status, assigned_agent_id)
           VALUES ($1, 'assigned', NULL)`,
          [passenger.id]
        )
      ).rejects.toMatchObject({ code: '23514' });
    });
  });

  describe('2. Emergencies Flight & Gate Validation', () => {
    it('returns 404 for non-existent flight_id or gate_id', async () => {
      const missingFlight = await fetch(`${baseUrl}/emergencies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staff1Token}` },
        body: JSON.stringify({ type: 'medical', flight_id: 999999 }),
      });
      expect(missingFlight.status).toBe(404);

      const missingGate = await fetch(`${baseUrl}/emergencies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staff1Token}` },
        body: JSON.stringify({ type: 'security', gate_id: 999999 }),
      });
      expect(missingGate.status).toBe(404);
    });

    it('returns 409 for cancelled or landed flights and 201 for active scheduled flight', async () => {
      const canRes = await fetch(`${baseUrl}/emergencies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staff1Token}` },
        body: JSON.stringify({ type: 'medical', flight_id: cancelledFlightId }),
      });
      expect(canRes.status).toBe(409);

      const landRes = await fetch(`${baseUrl}/emergencies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staff1Token}` },
        body: JSON.stringify({ type: 'technical', flight_id: landedFlightId }),
      });
      expect(landRes.status).toBe(409);

      const okRes = await fetch(`${baseUrl}/emergencies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staff1Token}` },
        body: JSON.stringify({ type: 'medical', flight_id: activeFlightId, notes: 'Valid emergency' }),
      });
      expect(okRes.status).toBe(201);
      createdEmergencyIds.push((await okRes.json()).emergency.id);
    });
  });

  describe('3. Atomic Chat Claim & Closed Session Protection', () => {
    it('rejects claiming an active (non-escalated) chat session (409)', async () => {
      const sRes = await pool.query(
        `INSERT INTO chat_session (user_id, status) VALUES ($1, 'active') RETURNING id`,
        [passenger.id]
      );
      const activeSessionId = sRes.rows[0].id;
      createdSessionIds.push(activeSessionId);

      const claimRes = await fetch(`${baseUrl}/chat/sessions/${activeSessionId}/claim`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${staff1Token}` },
      });
      expect(claimRes.status).toBe(409);
      const data = await claimRes.json();
      expect(data.error).toMatch(/escalated/i);
    });

    it('allows only one agent to claim an escalated session under concurrent requests', async () => {
      const sRes = await pool.query(
        `INSERT INTO chat_session (user_id, status) VALUES ($1, 'escalated') RETURNING id`,
        [passenger.id]
      );
      const escSessionId = sRes.rows[0].id;
      createdSessionIds.push(escSessionId);

      const [r1, r2] = await Promise.all([
        fetch(`${baseUrl}/chat/sessions/${escSessionId}/claim`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${staff1Token}` },
        }),
        fetch(`${baseUrl}/chat/sessions/${escSessionId}/claim`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${staff2Token}` },
        }),
      ]);

      expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    });

    it('rejects agent-message on a closed session (400)', async () => {
      const sRes = await pool.query(
        `INSERT INTO chat_session (user_id, status, assigned_agent_id, closed_at)
         VALUES ($1, 'closed', $2, now()) RETURNING id`,
        [passenger.id, staff1.id]
      );
      const closedSessionId = sRes.rows[0].id;
      createdSessionIds.push(closedSessionId);

      const msgRes = await fetch(`${baseUrl}/chat/sessions/${closedSessionId}/agent-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staff1Token}` },
        body: JSON.stringify({ text: 'Hello after close' }),
      });
      expect(msgRes.status).toBe(400);
    });
  });
});
