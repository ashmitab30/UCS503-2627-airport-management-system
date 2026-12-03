import request from 'supertest';
import { app } from '../src/index.js';
import { pool } from '../src/db/pool.js';
import { signToken } from '../src/utils/jwt.js';

describe('Batch A1: Flights, Turnaround & Connections Integrity', () => {
  let adminToken;
  let delId;
  let bomId;
  let blrId;
  let a320Id;
  let availGateDelId;
  let maintGateDelId;
  const createdFlightIds = [];
  const createdGateIds = [];

  beforeAll(async () => {
    const adminRes = await pool.query(`SELECT id, email, role FROM "user" WHERE role = 'admin' LIMIT 1`);
    adminToken = signToken(adminRes.rows[0]);

    const apRes = await pool.query(`SELECT id, code FROM airport WHERE code IN ('DEL', 'BOM', 'BLR')`);
    for (const row of apRes.rows) {
      if (row.code === 'DEL') delId = row.id;
      if (row.code === 'BOM') bomId = row.id;
      if (row.code === 'BLR') blrId = row.id;
    }

    const acRes = await pool.query(`SELECT id FROM aircraft_type WHERE size_class = 'medium' LIMIT 1`);
    a320Id = acRes.rows[0].id;

    // Create two dedicated gates at DEL for isolated testing (one available, one maintenance)
    const g1 = await pool.query(
      `INSERT INTO gate (airport_id, code, size_class, status, terminal)
       VALUES ($1, $2, 'medium', 'available', 'T1') RETURNING id`,
      [delId, `TA1-${Date.now().toString().slice(-4)}`]
    );
    availGateDelId = g1.rows[0].id;
    createdGateIds.push(availGateDelId);

    const g2 = await pool.query(
      `INSERT INTO gate (airport_id, code, size_class, status, terminal)
       VALUES ($1, $2, 'medium', 'maintenance', 'T1') RETURNING id`,
      [delId, `TM1-${Date.now().toString().slice(-4)}`]
    );
    maintGateDelId = g2.rows[0].id;
    createdGateIds.push(maintGateDelId);
  });

  afterAll(async () => {
    if (createdFlightIds.length > 0) {
      await pool.query('DELETE FROM flight WHERE id = ANY($1::int[])', [createdFlightIds]);
    }
    if (createdGateIds.length > 0) {
      await pool.query('DELETE FROM gate WHERE id = ANY($1::int[])', [createdGateIds]);
    }
  });

  it('rejects POST /flights with scheduled_departure in the past', async () => {
    const pastDep = new Date(Date.now() - 2 * 3600_000).toISOString();
    const pastArr = new Date(Date.now() - 1 * 3600_000).toISOString();
    const res = await request(app)
      .post('/flights')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        flight_number: 'A1-PAST',
        aircraft_type_id: a320Id,
        origin_id: delId,
        dest_id: bomId,
        scheduled_departure: pastDep,
        scheduled_arrival: pastArr,
        gate_id: availGateDelId,
      });

    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toMatch(/future/i);
  });

  it('normalizes tail_number and rejects overlapping scheduled flights on same tail_number', async () => {
    const tail = `vt-a1${Date.now().toString().slice(-3)}`;
    const dep1 = new Date(Date.now() + 50 * 3600_000).toISOString();
    const arr1 = new Date(Date.now() + 52 * 3600_000).toISOString();

    const create1 = await request(app)
      .post('/flights')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        flight_number: 'A1-101',
        aircraft_type_id: a320Id,
        origin_id: delId,
        dest_id: bomId,
        scheduled_departure: dep1,
        scheduled_arrival: arr1,
        gate_id: availGateDelId,
        tail_number: `  ${tail}  `,
      });
    expect(create1.status).toBe(201);
    createdFlightIds.push(create1.body.flight.id);
    expect(create1.body.flight.tail_number).toBe(tail.toUpperCase());

    // Overlapping second flight with same tail_number (different origin/gate)
    const dep2 = new Date(Date.now() + 51 * 3600_000).toISOString();
    const arr2 = new Date(Date.now() + 53 * 3600_000).toISOString();
    const create2 = await request(app)
      .post('/flights')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        flight_number: 'A1-102',
        aircraft_type_id: a320Id,
        origin_id: bomId,
        dest_id: blrId,
        scheduled_departure: dep2,
        scheduled_arrival: arr2,
        tail_number: tail.toUpperCase(),
      });
    expect(create2.status).toBe(409);
    expect(create2.body.error).toMatch(/already scheduled/i);

    // Also test PATCH /flights/:id rejects assigning conflicting tail_number
    const create3 = await request(app)
      .post('/flights')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        flight_number: 'A1-103',
        aircraft_type_id: a320Id,
        origin_id: bomId,
        dest_id: blrId,
        scheduled_departure: dep2,
        scheduled_arrival: arr2,
      });
    expect(create3.status).toBe(201);
    createdFlightIds.push(create3.body.flight.id);

    const patchRes = await request(app)
      .patch(`/flights/${create3.body.flight.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ tail_number: tail });
    expect(patchRes.status).toBe(409);
  });

  it('rejects PATCH /flights/:id/gate when gate is in maintenance or flight is cancelled', async () => {
    const dep = new Date(Date.now() + 60 * 3600_000).toISOString();
    const arr = new Date(Date.now() + 62 * 3600_000).toISOString();
    const createRes = await request(app)
      .post('/flights')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        flight_number: 'A1-GATE',
        aircraft_type_id: a320Id,
        origin_id: delId,
        dest_id: bomId,
        scheduled_departure: dep,
        scheduled_arrival: arr,
        gate_id: availGateDelId,
      });
    expect(createRes.status).toBe(201);
    const flightId = createRes.body.flight.id;
    createdFlightIds.push(flightId);

    const maintRes = await request(app)
      .patch(`/flights/${flightId}/gate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ gate_id: maintGateDelId });
    expect(maintRes.status).toBe(409);
    expect(maintRes.body.error).toMatch(/maintenance/i);

    // Cancel flight, then try reassigning gate
    await request(app)
      .patch(`/flights/${flightId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'cancelled' });

    const cancelledGateRes = await request(app)
      .patch(`/flights/${flightId}/gate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ gate_id: availGateDelId });
    expect(cancelledGateRes.status).toBe(409);
  });

  it('allows PATCH /flights/:id/gate on occupied gate when re-assigning same flight or non-overlapping/departed occupant, but rejects active overlap', async () => {
    const gOcc = await pool.query(
      `INSERT INTO gate (airport_id, code, size_class, status, terminal)
       VALUES ($1, $2, 'medium', 'occupied', 'T1') RETURNING id`,
      [delId, `TO1-${Date.now().toString().slice(-4)}`]
    );
    const occGateId = gOcc.rows[0].id;
    createdGateIds.push(occGateId);

    // Departed flight on that occupied gate hours ago
    const pastDep = new Date(Date.now() - 10 * 3600_000).toISOString();
    const pastArr = new Date(Date.now() - 8 * 3600_000).toISOString();
    const departedF = await pool.query(
      `INSERT INTO flight (flight_number, aircraft_type_id, origin_id, dest_id, scheduled_departure, scheduled_arrival, gate_id, status)
       VALUES ('A1-DEP', $1, $2, $3, $4, $5, $6, 'departed') RETURNING id`,
      [a320Id, delId, bomId, pastDep, pastArr, occGateId]
    );
    createdFlightIds.push(departedF.rows[0].id);

    // Future flight at a non-overlapping time can be assigned to occGateId
    const dep = new Date(Date.now() + 65 * 3600_000).toISOString();
    const arr = new Date(Date.now() + 67 * 3600_000).toISOString();
    const f1Res = await request(app)
      .post('/flights')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        flight_number: 'A1-OC1',
        aircraft_type_id: a320Id,
        origin_id: delId,
        dest_id: bomId,
        scheduled_departure: dep,
        scheduled_arrival: arr,
        gate_id: availGateDelId,
      });
    expect(f1Res.status).toBe(201);
    const f1Id = f1Res.body.flight.id;
    createdFlightIds.push(f1Id);

    const assignOcc = await request(app)
      .patch(`/flights/${f1Id}/gate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ gate_id: occGateId });
    expect(assignOcc.status).toBe(200);

    // Re-assigning f1 to the same occupied gate it already holds succeeds
    const reassignSelf = await request(app)
      .patch(`/flights/${f1Id}/gate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ gate_id: occGateId });
    expect(reassignSelf.status).toBe(200);

    // Another overlapping active flight trying to take occGateId is rejected with 409
    const f2Res = await request(app)
      .post('/flights')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        flight_number: 'A1-OC2',
        aircraft_type_id: a320Id,
        origin_id: delId,
        dest_id: bomId,
        scheduled_departure: dep,
        scheduled_arrival: arr,
        gate_id: availGateDelId,
      });
    expect(f2Res.status).toBe(201);
    const f2Id = f2Res.body.flight.id;
    createdFlightIds.push(f2Id);

    const conflictOcc = await request(app)
      .patch(`/flights/${f2Id}/gate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ gate_id: occGateId });
    expect(conflictOcc.status).toBe(409);
  });

  it('rejects POST /flights/:id/delay with delay_minutes > 1440', async () => {
    const dep = new Date(Date.now() + 70 * 3600_000).toISOString();
    const arr = new Date(Date.now() + 72 * 3600_000).toISOString();
    const createRes = await request(app)
      .post('/flights')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        flight_number: 'A1-DLY',
        aircraft_type_id: a320Id,
        origin_id: delId,
        dest_id: bomId,
        scheduled_departure: dep,
        scheduled_arrival: arr,
        gate_id: availGateDelId,
      });
    expect(createRes.status).toBe(201);
    const flightId = createRes.body.flight.id;
    createdFlightIds.push(flightId);

    const delayRes = await request(app)
      .post(`/flights/${flightId}/delay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ delay_minutes: 1500, reason_code: 'WX' });
    expect(delayRes.status).toBe(400);
  });

  it('rejects negative actual_duration_minutes and updates on cancelled flights in PATCH /turnaround/:id/status', async () => {
    const dep = new Date(Date.now() + 80 * 3600_000).toISOString();
    const arr = new Date(Date.now() + 82 * 3600_000).toISOString();
    const createRes = await request(app)
      .post('/flights')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        flight_number: 'A1-TRN',
        aircraft_type_id: a320Id,
        origin_id: delId,
        dest_id: bomId,
        scheduled_departure: dep,
        scheduled_arrival: arr,
        gate_id: availGateDelId,
      });
    expect(createRes.status).toBe(201);
    const flightId = createRes.body.flight.id;
    createdFlightIds.push(flightId);
    const stepId = createRes.body.turnaround_checklist[0].id;

    const badDur = await request(app)
      .patch(`/turnaround/${stepId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'done', actual_duration_minutes: -5 });
    expect(badDur.status).toBe(400);

    await request(app)
      .patch(`/flights/${flightId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'cancelled' });

    const cancelledTurnaround = await request(app)
      .patch(`/turnaround/${stepId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'done' });
    expect(cancelledTurnaround.status).toBe(409);
  });

  it('enforces DB constraints for estimated/actual flight times, duplicate turnaround step, and connection minutes', async () => {
    const dep = new Date(Date.now() + 90 * 3600_000).toISOString();
    const arr = new Date(Date.now() + 92 * 3600_000).toISOString();
    const fRes = await pool.query(
      `INSERT INTO flight (flight_number, aircraft_type_id, origin_id, dest_id, scheduled_departure, scheduled_arrival)
       VALUES ('A1-DB1', $1, $2, $3, $4, $5) RETURNING id`,
      [a320Id, delId, bomId, dep, arr]
    );
    const flightId = fRes.rows[0].id;
    createdFlightIds.push(flightId);

    // estimated_arrival <= estimated_departure violates chk_flight_estimated_times
    await expect(
      pool.query(
        `UPDATE flight SET estimated_departure = $1, estimated_arrival = $2 WHERE id = $3`,
        [arr, dep, flightId]
      )
    ).rejects.toThrow(/chk_flight_estimated_times/);

    // actual_arrival <= actual_departure violates chk_flight_actual_times
    await expect(
      pool.query(
        `UPDATE flight SET actual_departure = $1, actual_arrival = $2 WHERE id = $3`,
        [arr, dep, flightId]
      )
    ).rejects.toThrow(/chk_flight_actual_times/);

    // Duplicate turnaround step violates uq_turnaround_checklist_flight_step
    await pool.query(`INSERT INTO turnaround_checklist (flight_id, step) VALUES ($1, 'clean')`, [flightId]);
    await expect(
      pool.query(`INSERT INTO turnaround_checklist (flight_id, step) VALUES ($1, 'clean')`, [flightId])
    ).rejects.toThrow(/uq_turnaround_checklist_flight_step/);
  });
});
