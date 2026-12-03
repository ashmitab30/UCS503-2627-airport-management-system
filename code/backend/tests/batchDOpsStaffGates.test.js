import express from 'express';
import http from 'http';
import { pool } from '../src/db/pool.js';
import { shiftsRouter } from '../src/routes/shifts.js';
import { attendanceRouter } from '../src/routes/attendance.js';
import { resourceAssignmentsRouter } from '../src/routes/resourceAssignments.js';
import { employeesRouter } from '../src/routes/employees.js';
import { gatesRouter } from '../src/routes/gates.js';
import { signToken } from '../src/utils/jwt.js';

describe('Batch D: Shifts, Attendance, Resource Assignments, Employees & Gates', () => {
  let server;
  let baseUrl;

  let adminUser;
  let staffUser;
  let onLeaveUser;
  let adminToken;
  let staffToken;

  let staffEmployeeId;
  let onLeaveEmployeeId;
  let adminEmployeeId;

  let delId;
  let bomId;
  let delResourceId;
  let bomResourceId;
  let delFlightId;
  let shift1Id;
  let shift2Id;

  const createdUserIds = [];
  const createdFlightIds = [];
  const createdResourceIds = [];
  const createdGateIds = [];

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/shifts', shiftsRouter);
    app.use('/attendance', attendanceRouter);
    app.use('/resource-assignments', resourceAssignmentsRouter);
    app.use('/employees', employeesRouter);
    app.use('/gates', gatesRouter);

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const ts = Date.now();
    const uAdmin = await pool.query(
      `INSERT INTO "user" (name, email, password_hash, role)
       VALUES ('BatchD Admin', $1, 'hash', 'admin') RETURNING id, email, role`,
      [`batchd_admin_${ts}@test.com`]
    );
    adminUser = uAdmin.rows[0];
    createdUserIds.push(adminUser.id);

    const eAdmin = await pool.query(
      `INSERT INTO employee (user_id, department, role_title, status)
       VALUES ($1, 'IT', 'Admin', 'active') RETURNING id`,
      [adminUser.id]
    );
    adminEmployeeId = eAdmin.rows[0].id;

    const uStaff = await pool.query(
      `INSERT INTO "user" (name, email, password_hash, role)
       VALUES ('BatchD Crew', $1, 'hash', 'ground_crew') RETURNING id, email, role`,
      [`batchd_crew_${ts}@test.com`]
    );
    staffUser = uStaff.rows[0];
    createdUserIds.push(staffUser.id);

    const eStaff = await pool.query(
      `INSERT INTO employee (user_id, department, role_title, status)
       VALUES ($1, 'Ground Ops', 'Ramp Agent', 'active') RETURNING id`,
      [staffUser.id]
    );
    staffEmployeeId = eStaff.rows[0].id;

    const uLeave = await pool.query(
      `INSERT INTO "user" (name, email, password_hash, role)
       VALUES ('BatchD Leave', $1, 'hash', 'ground_crew') RETURNING id, email, role`,
      [`batchd_leave_${ts}@test.com`]
    );
    onLeaveUser = uLeave.rows[0];
    createdUserIds.push(onLeaveUser.id);

    const eLeave = await pool.query(
      `INSERT INTO employee (user_id, department, role_title, status)
       VALUES ($1, 'Ground Ops', 'Ramp Agent', 'on_leave') RETURNING id`,
      [onLeaveUser.id]
    );
    onLeaveEmployeeId = eLeave.rows[0].id;

    adminToken = signToken({ id: adminUser.id, role: 'admin', email: adminUser.email });
    staffToken = signToken({ id: staffUser.id, role: 'ground_crew', email: staffUser.email });

    const airRes = await pool.query("SELECT id, code FROM airport WHERE code IN ('DEL', 'BOM')");
    delId = airRes.rows.find((a) => a.code === 'DEL').id;
    bomId = airRes.rows.find((a) => a.code === 'BOM').id;

    const rDel = await pool.query(
      `INSERT INTO resource (airport_id, type, status) VALUES ($1, 'fuel_truck', 'available') RETURNING id`,
      [delId]
    );
    delResourceId = rDel.rows[0].id;
    createdResourceIds.push(delResourceId);

    const rBom = await pool.query(
      `INSERT INTO resource (airport_id, type, status) VALUES ($1, 'fuel_truck', 'available') RETURNING id`,
      [bomId]
    );
    bomResourceId = rBom.rows[0].id;
    createdResourceIds.push(bomResourceId);

    const actRes = await pool.query('SELECT id FROM aircraft_type LIMIT 1');
    const fRes = await pool.query(
      `INSERT INTO flight (flight_number, aircraft_type_id, origin_id, dest_id,
                           scheduled_departure, scheduled_arrival, status, base_price_cents)
       VALUES ('BD-DEL1', $1, $2, $3, now() + INTERVAL '2 days', now() + INTERVAL '2 days 2 hours', 'scheduled', 500000)
       RETURNING id`,
      [actRes.rows[0].id, delId, bomId]
    );
    delFlightId = fRes.rows[0].id;
    createdFlightIds.push(delFlightId);
  });

  afterAll(async () => {
    if (createdGateIds.length > 0) {
      await pool.query('DELETE FROM gate WHERE id = ANY($1::int[])', [createdGateIds]);
    }
    if (createdFlightIds.length > 0) {
      await pool.query('DELETE FROM flight WHERE id = ANY($1::int[])', [createdFlightIds]);
    }
    if (createdResourceIds.length > 0) {
      await pool.query('DELETE FROM resource WHERE id = ANY($1::int[])', [createdResourceIds]);
    }
    if (createdUserIds.length > 0) {
      await pool.query('DELETE FROM "user" WHERE id = ANY($1::int[])', [createdUserIds]);
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  describe('1. Shifts & Attendance Rules', () => {
    it('rejects POST /shifts for an employee who is on_leave (409)', async () => {
      const res = await fetch(`${baseUrl}/shifts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          employee_id: onLeaveEmployeeId,
          start_time: '2027-01-10T08:00:00Z',
          end_time: '2027-01-10T16:00:00Z',
          area_assigned: 'Gate A',
        }),
      });
      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.error).toMatch(/on leave/i);
    });

    it('creates two non-overlapping shifts and enforces excl_shift_employee_window at DB level', async () => {
      const r1 = await fetch(`${baseUrl}/shifts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          employee_id: staffEmployeeId,
          start_time: '2027-01-11T08:00:00Z',
          end_time: '2027-01-11T16:00:00Z',
          area_assigned: 'Ramp 1',
        }),
      });
      expect(r1.status).toBe(201);
      shift1Id = (await r1.json()).shift.id;

      const r2 = await fetch(`${baseUrl}/shifts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          employee_id: staffEmployeeId,
          start_time: '2027-01-11T16:00:00Z',
          end_time: '2027-01-12T00:00:00Z',
          area_assigned: 'Ramp 2',
        }),
      });
      expect(r2.status).toBe(201);
      shift2Id = (await r2.json()).shift.id;

      // Direct DB insert overlapping shift1 must hit excl_shift_employee_window (23P01)
      await expect(
        pool.query(
          `INSERT INTO shift (employee_id, start_time, end_time)
           VALUES ($1, '2027-01-11T10:00:00Z', '2027-01-11T14:00:00Z')`,
          [staffEmployeeId]
        )
      ).rejects.toMatchObject({ code: '23P01' });
    });

    it('enforces one open clock-in per employee across ALL shifts and clock_out > clock_in', async () => {
      // Clock in to shift 1
      const c1 = await fetch(`${baseUrl}/attendance/clock-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
        body: JSON.stringify({ shift_id: shift1Id }),
      });
      expect(c1.status).toBe(201);
      const att1Id = (await c1.json()).attendance.id;

      // Attempting to clock in to shift 2 while shift 1 is open must fail (409)
      const c2 = await fetch(`${baseUrl}/attendance/clock-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
        body: JSON.stringify({ shift_id: shift2Id }),
      });
      expect(c2.status).toBe(409);

      // Direct DB insert of a second open clock-in must hit uq_attendance_open_employee (23505)
      await expect(
        pool.query(
          `INSERT INTO attendance (employee_id, shift_id, clock_in)
           VALUES ($1, $2, now())`,
          [staffEmployeeId, shift2Id]
        )
      ).rejects.toMatchObject({ code: '23505' });

      // Direct DB insert with clock_out <= clock_in must hit chk_attendance_clock_out_after_in (23514)
      await expect(
        pool.query(
          `INSERT INTO attendance (employee_id, shift_id, clock_in, clock_out)
           VALUES ($1, $2, '2027-01-11T10:00:00Z', '2027-01-11T09:00:00Z')`,
          [staffEmployeeId, shift2Id]
        )
      ).rejects.toMatchObject({ code: '23514' });

      // Clock out of shift 1, then clock in to shift 2 succeeds
      const out1 = await fetch(`${baseUrl}/attendance/clock-out`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
        body: JSON.stringify({ attendance_id: att1Id }),
      });
      expect(out1.status).toBe(200);

      const c2After = await fetch(`${baseUrl}/attendance/clock-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
        body: JSON.stringify({ shift_id: shift2Id }),
      });
      expect(c2After.status).toBe(201);
    });
  });

  describe('2. Resource Assignments Rules', () => {
    it('rejects assigning a resource from a different airport than flight origin (409)', async () => {
      const res = await fetch(`${baseUrl}/resource-assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          resource_id: bomResourceId,
          flight_id: delFlightId,
          start_time: '2027-01-15T10:00:00Z',
          end_time: '2027-01-15T11:00:00Z',
        }),
      });
      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.code).toBe('AIRPORT_MISMATCH');
    });

    it('allows matching origin airport resource and enforces excl_resource_assignment_window at DB level', async () => {
      const res = await fetch(`${baseUrl}/resource-assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          resource_id: delResourceId,
          flight_id: delFlightId,
          start_time: '2027-01-15T10:00:00Z',
          end_time: '2027-01-15T11:00:00Z',
        }),
      });
      expect(res.status).toBe(201);

      await expect(
        pool.query(
          `INSERT INTO resource_assignment (resource_id, flight_id, start_time, end_time)
           VALUES ($1, $2, '2027-01-15T10:30:00Z', '2027-01-15T11:30:00Z')`,
          [delResourceId, delFlightId]
        )
      ).rejects.toMatchObject({ code: '23P01' });
    });
  });

  describe('3. Employees & Last-Active-Admin Protection', () => {
    it('validates POST /employees with Zod and normalizes email case-insensitively', async () => {
      const badRes = await fetch(`${baseUrl}/employees`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Test',
          email: 'not-an-email',
          role: 'ground_crew',
          department: 'Ops',
          role_title: 'Agent',
        }),
      });
      expect(badRes.status).toBe(400);

      const rawEmail = `BatchD_Case_${Date.now()}@Test.COM`;
      const okRes = await fetch(`${baseUrl}/employees`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Case Test',
          email: rawEmail,
          role: 'ground_crew',
          department: 'Ops',
          role_title: 'Agent',
        }),
      });
      expect(okRes.status).toBe(201);
      const okData = await okRes.json();
      createdUserIds.push(okData.employee.user.id);
      expect(okData.employee.user.email).toBe(rawEmail.toLowerCase());

      // Duplicate in different case must return 409
      const dupRes = await fetch(`${baseUrl}/employees`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Case Dup',
          email: rawEmail.toUpperCase(),
          role: 'ground_crew',
          department: 'Ops',
          role_title: 'Agent',
        }),
      });
      expect(dupRes.status).toBe(409);
    });

    it('prevents putting the last active admin on leave (409) and allows when another active admin exists', async () => {
      // Temporarily put all other active admins on leave except adminEmployeeId
      const otherActiveAdmins = await pool.query(
        `SELECT e.id
         FROM employee e
         JOIN "user" u ON u.id = e.user_id
         WHERE u.role = 'admin' AND e.status = 'active' AND e.id <> $1`,
        [adminEmployeeId]
      );
      const otherIds = otherActiveAdmins.rows.map((r) => r.id);
      if (otherIds.length > 0) {
        await pool.query(`UPDATE employee SET status = 'on_leave' WHERE id = ANY($1::int[])`, [otherIds]);
      }

      try {
        const failRes = await fetch(`${baseUrl}/employees/${adminEmployeeId}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ status: 'on_leave' }),
        });
        expect(failRes.status).toBe(409);
        const failData = await failRes.json();
        expect(failData.error).toMatch(/last active admin/i);

        // Create a second active admin
        const secondRes = await fetch(`${baseUrl}/employees`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            name: 'Second Admin',
            email: `batchd_admin2_${Date.now()}@test.com`,
            role: 'admin',
            department: 'IT',
            role_title: 'Backup Admin',
          }),
        });
        expect(secondRes.status).toBe(201);
        const secondData = await secondRes.json();
        createdUserIds.push(secondData.employee.user.id);

        const okRes = await fetch(`${baseUrl}/employees/${adminEmployeeId}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ status: 'on_leave' }),
        });
        expect(okRes.status).toBe(200);
      } finally {
        if (otherIds.length > 0) {
          await pool.query(`UPDATE employee SET status = 'active' WHERE id = ANY($1::int[])`, [otherIds]);
        }
      }
    });
  });

  describe('4. Gates Validation & Missing Airport', () => {
    it('returns 400 on invalid gate payload and 404 when airport does not exist', async () => {
      const badRes = await fetch(`${baseUrl}/gates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ airport_id: -5, code: '', size_class: 'invalid' }),
      });
      expect(badRes.status).toBe(400);

      const missingApRes = await fetch(`${baseUrl}/gates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ airport_id: 999999, code: 'Z77', size_class: 'medium' }),
      });
      expect(missingApRes.status).toBe(404);
      const data = await missingApRes.json();
      expect(data.error).toBe('Airport not found');
    });
  });
});
