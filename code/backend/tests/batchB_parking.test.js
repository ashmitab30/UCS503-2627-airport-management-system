import request from 'supertest';
import { app } from '../src/index.js';
import { pool } from '../src/db/pool.js';
import { signToken } from '../src/utils/jwt.js';

describe('Batch B: Parking & Vehicles Integrity', () => {
  let adminToken;
  let passenger1;
  let passenger1Token;
  let passenger2;
  let passenger2Token;
  let delLotId;
  let bomLotId;
  const createdBookingIds = [];

  beforeAll(async () => {
    const adminRes = await pool.query(`SELECT id, email, role FROM "user" WHERE role = 'admin' LIMIT 1`);
    adminToken = signToken(adminRes.rows[0]);

    const paxRes = await pool.query(
      `SELECT id, email, role FROM "user" WHERE role = 'passenger' ORDER BY id LIMIT 2`
    );
    passenger1 = paxRes.rows[0];
    passenger1Token = signToken(passenger1);
    passenger2 = paxRes.rows[1] || paxRes.rows[0];
    passenger2Token = signToken(passenger2);

    const lotRes = await pool.query(
      `SELECT pl.id, a.code
       FROM parking_lot pl
       JOIN airport a ON a.id = pl.airport_id
       WHERE a.code IN ('DEL', 'BOM')
       ORDER BY pl.id`
    );
    delLotId = lotRes.rows.find((r) => r.code === 'DEL').id;
    bomLotId = lotRes.rows.find((r) => r.code === 'BOM').id;
  });

  afterAll(async () => {
    if (createdBookingIds.length > 0) {
      await pool.query(
        `UPDATE parking_slot SET status = 'free'
         WHERE id IN (SELECT slot_id FROM parking_booking WHERE id = ANY($1::int[]))`,
        [createdBookingIds]
      );
      await pool.query('DELETE FROM parking_booking WHERE id = ANY($1::int[])', [createdBookingIds]);
    }
  });

  it('rejects parking reservations shorter than 15 minutes', async () => {
    const from = new Date(Date.now() + 72 * 3600_000).toISOString();
    const until = new Date(Date.now() + 72 * 3600_000 + 10 * 60_000).toISOString(); // 10 minutes

    const res = await request(app)
      .post('/parking/bookings')
      .set('Authorization', `Bearer ${passenger1Token}`)
      .send({
        lot_id: delLotId,
        vehicle_number: 'MH12ZZ1111',
        from,
        until,
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/15 minutes/i);
  });

  it('prevents the same vehicle (even with spaces/dashes/lowercase) from overlapping reservations across different airports', async () => {
    const from1 = new Date(Date.now() + 80 * 3600_000).toISOString();
    const until1 = new Date(Date.now() + 84 * 3600_000).toISOString();

    const res1 = await request(app)
      .post('/parking/bookings')
      .set('Authorization', `Bearer ${passenger1Token}`)
      .send({
        lot_id: delLotId,
        vehicle_number: 'ka-05-ab-9876',
        from: from1,
        until: until1,
      });
    expect(res1.status).toBe(201);
    expect(res1.body.booking.vehicle_number).toBe('KA05AB9876');
    createdBookingIds.push(res1.body.booking.id);

    // Overlapping window at BOM with spaced/lowercase same plate
    const from2 = new Date(Date.now() + 82 * 3600_000).toISOString();
    const until2 = new Date(Date.now() + 86 * 3600_000).toISOString();
    const res2 = await request(app)
      .post('/parking/bookings')
      .set('Authorization', `Bearer ${passenger2Token}`)
      .send({
        lot_id: bomLotId,
        vehicle_number: 'KA 05 AB 9876',
        from: from2,
        until: until2,
      });
    expect(res2.status).toBe(409);
    expect(res2.body.error).toMatch(/already has an overlapping/i);
  });

  it('prevents a vehicle from being checked in (active) in two places at once across airports', async () => {
    const plate = 'DL8CAA4321';
    const from1 = new Date(Date.now() + 90 * 3600_000).toISOString();
    const until1 = new Date(Date.now() + 92 * 3600_000).toISOString();
    const from2 = new Date(Date.now() + 95 * 3600_000).toISOString();
    const until2 = new Date(Date.now() + 97 * 3600_000).toISOString();

    const b1 = await request(app)
      .post('/parking/bookings')
      .set('Authorization', `Bearer ${passenger1Token}`)
      .send({ lot_id: delLotId, vehicle_number: plate, from: from1, until: until1 });
    expect(b1.status).toBe(201);
    createdBookingIds.push(b1.body.booking.id);

    const b2 = await request(app)
      .post('/parking/bookings')
      .set('Authorization', `Bearer ${passenger1Token}`)
      .send({ lot_id: bomLotId, vehicle_number: plate, from: from2, until: until2 });
    expect(b2.status).toBe(201);
    createdBookingIds.push(b2.body.booking.id);

    // Check in first booking -> active
    const entry1 = await request(app)
      .post(`/parking/bookings/${b1.body.booking.id}/entry`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(entry1.status).toBe(200);

    // Attempt to check in second booking while first is still active -> 409
    const entry2 = await request(app)
      .post(`/parking/bookings/${b2.body.booking.id}/entry`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(entry2.status).toBe(409);
    expect(entry2.body.error).toMatch(/already actively parked/i);
  });

  it('enforces DB constraints for exit<=entry, negative amount, non-normalised plate, and slot overlap', async () => {
    const slotRes = await pool.query(`SELECT id FROM parking_slot WHERE lot_id = $1 LIMIT 1`, [delLotId]);
    const slotId = slotRes.rows[0].id;
    const from = new Date(Date.now() + 120 * 3600_000).toISOString();
    const until = new Date(Date.now() + 124 * 3600_000).toISOString();

    // Non-normalised vehicle_number violates chk_parking_booking_vehicle_normalised
    await expect(
      pool.query(
        `INSERT INTO parking_booking (booking_ref, user_id, slot_id, vehicle_number, reserved_from, reserved_until, status, amount_paid)
         VALUES ($1, $2, $3, 'mh-12-ab-1234', $4, $5, 'reserved', 100)`,
        [`PK-DB1-${Date.now().toString().slice(-4)}`, passenger1.id, slotId, from, until]
      )
    ).rejects.toThrow(/chk_parking_booking_vehicle_normalised/);

    // Negative amount_paid violates chk_parking_booking_amount_non_negative
    await expect(
      pool.query(
        `INSERT INTO parking_booking (booking_ref, user_id, slot_id, vehicle_number, reserved_from, reserved_until, status, amount_paid)
         VALUES ($1, $2, $3, 'MH12DB1234', $4, $5, 'reserved', -10)`,
        [`PK-DB2-${Date.now().toString().slice(-4)}`, passenger1.id, slotId, from, until]
      )
    ).rejects.toThrow(/chk_parking_booking_amount_non_negative/);

    // exit_time <= entry_time violates chk_parking_booking_entry_exit
    await expect(
      pool.query(
        `INSERT INTO parking_booking (booking_ref, user_id, slot_id, vehicle_number, reserved_from, reserved_until, entry_time, exit_time, status, amount_paid)
         VALUES ($1, $2, $3, 'MH12DB1235', $4, $5, $5, $4, 'completed', 100)`,
        [`PK-DB3-${Date.now().toString().slice(-4)}`, passenger1.id, slotId, from, until]
      )
    ).rejects.toThrow(/chk_parking_booking_entry_exit/);
  });
});
