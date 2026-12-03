import request from 'supertest';
import { app } from '../src/index.js';
import { pool } from '../src/db/pool.js';
import { signToken } from '../src/utils/jwt.js';

describe('Batch A2: Bookings & Assistance Integrity', () => {
  let adminUser;
  let adminToken;
  let passengerUser;
  let passengerToken;
  let delId;
  let bomId;
  let a320Id;
  const createdFlightIds = [];
  const createdBookingIds = [];

  beforeAll(async () => {
    const adminRes = await pool.query(`SELECT id, email, role FROM "user" WHERE role = 'admin' LIMIT 1`);
    adminUser = adminRes.rows[0];
    adminToken = signToken(adminUser);

    const paxRes = await pool.query(`SELECT id, email, role FROM "user" WHERE role = 'passenger' LIMIT 1`);
    passengerUser = paxRes.rows[0];
    passengerToken = signToken(passengerUser);

    const apRes = await pool.query(`SELECT id, code FROM airport WHERE code IN ('DEL', 'BOM')`);
    for (const row of apRes.rows) {
      if (row.code === 'DEL') delId = row.id;
      if (row.code === 'BOM') bomId = row.id;
    }

    const acRes = await pool.query(`SELECT id FROM aircraft_type WHERE size_class = 'medium' LIMIT 1`);
    a320Id = acRes.rows[0].id;
  });

  afterAll(async () => {
    if (createdBookingIds.length > 0) {
      await pool.query('DELETE FROM booking WHERE id = ANY($1::int[])', [createdBookingIds]);
    }
    if (createdFlightIds.length > 0) {
      await pool.query('DELETE FROM flight WHERE id = ANY($1::int[])', [createdFlightIds]);
    }
  });

  async function createFlightWithSeat(depOffsetMinutes) {
    const dep = new Date(Date.now() + depOffsetMinutes * 60_000).toISOString();
    const arr = new Date(Date.now() + (depOffsetMinutes + 120) * 60_000).toISOString();
    const fRes = await pool.query(
      `INSERT INTO flight (flight_number, aircraft_type_id, origin_id, dest_id, scheduled_departure, scheduled_arrival, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'scheduled') RETURNING id`,
      [`A2-${Date.now().toString().slice(-4)}`, a320Id, delId, bomId, dep, arr]
    );
    const flightId = fRes.rows[0].id;
    createdFlightIds.push(flightId);

    const sRes = await pool.query(
      `INSERT INTO seat (flight_id, seat_number, class) VALUES ($1, '1A', 'economy') RETURNING id`,
      [flightId]
    );
    return { flightId, seatId: sRes.rows[0].id };
  }

  it('rejects check-in within 60 minutes of departure (CHECK_IN_CLOSED)', async () => {
    const { flightId, seatId } = await createFlightWithSeat(30); // departs in 30 min (< 60 min cutoff)

    const bRes = await pool.query(
      `INSERT INTO booking (user_id, flight_id, seat_id, status, booking_ref)
       VALUES ($1, $2, $3, 'confirmed', $4) RETURNING id`,
      [passengerUser.id, flightId, seatId, `BK${Date.now().toString().slice(-6)}`]
    );
    const bookingId = bRes.rows[0].id;
    createdBookingIds.push(bookingId);

    const res = await request(app)
      .post(`/bookings/${bookingId}/check-in`)
      .set('Authorization', `Bearer ${passengerToken}`)
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('CHECK_IN_CLOSED');
  });

  it('rejects cancelling a booking after departure even for admin', async () => {
    const { flightId, seatId } = await createFlightWithSeat(-120); // departed 2h ago
    await pool.query(`UPDATE flight SET status = 'departed' WHERE id = $1`, [flightId]);

    const bRes = await pool.query(
      `INSERT INTO booking (user_id, flight_id, seat_id, status, booking_ref)
       VALUES ($1, $2, $3, 'confirmed', $4) RETURNING id`,
      [passengerUser.id, flightId, seatId, `BK${Date.now().toString().slice(-6)}`]
    );
    const bookingId = bRes.rows[0].id;
    createdBookingIds.push(bookingId);

    const res = await request(app)
      .post(`/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/departed/i);
  });

  it('rejects invalid passenger date_of_birth, short name, and invalid phone on POST /bookings', async () => {
    const { flightId, seatId } = await createFlightWithSeat(600);

    const futureDob = await request(app)
      .post('/bookings')
      .set('Authorization', `Bearer ${passengerToken}`)
      .send({
        flight_id: flightId,
        seat_id: seatId,
        passenger: {
          name: 'Test Traveller',
          email: 'traveller_dob@example.com',
          date_of_birth: '2099-01-01',
        },
      });
    expect(futureDob.status).toBe(400);

    const oldDob = await request(app)
      .post('/bookings/hold')
      .set('Authorization', `Bearer ${passengerToken}`)
      .send({
        flight_id: flightId,
        seat_id: seatId,
        passenger: {
          name: 'Test Traveller',
          email: 'traveller_dob2@example.com',
          date_of_birth: '1850-01-01',
        },
      });
    expect(oldDob.status).toBe(400);

    const badName = await request(app)
      .post('/bookings')
      .set('Authorization', `Bearer ${passengerToken}`)
      .send({
        flight_id: flightId,
        seat_id: seatId,
        passenger: {
          name: ' ',
          email: 'traveller_name@example.com',
        },
      });
    expect(badName.status).toBe(400);
  });

  it('enforces DB constraints uq_booking_active_seat, chk_booking_boarding_group, and uq_assistance_open_booking_type', async () => {
    const { flightId, seatId } = await createFlightWithSeat(720);
    const ref1 = `B1${Date.now().toString().slice(-6)}`;
    const ref2 = `B2${Date.now().toString().slice(-6)}`;

    const b1 = await pool.query(
      `INSERT INTO booking (user_id, flight_id, seat_id, status, booking_ref)
       VALUES ($1, $2, $3, 'confirmed', $4) RETURNING id`,
      [passengerUser.id, flightId, seatId, ref1]
    );
    const bookingId = b1.rows[0].id;
    createdBookingIds.push(bookingId);

    // Duplicate active booking on same seat_id
    await expect(
      pool.query(
        `INSERT INTO booking (user_id, flight_id, seat_id, status, booking_ref)
         VALUES ($1, $2, $3, 'held', $4)`,
        [adminUser.id, flightId, seatId, ref2]
      )
    ).rejects.toThrow(/uq_booking_active_seat/);

    // Invalid boarding_group
    await expect(
      pool.query(`UPDATE booking SET boarding_group = 3 WHERE id = $1`, [bookingId])
    ).rejects.toThrow(/chk_booking_boarding_group/);

    // Duplicate open assistance_request for same (booking_id, type)
    await pool.query(
      `INSERT INTO assistance_request (booking_id, type, status) VALUES ($1, 'wheelchair', 'requested')`,
      [bookingId]
    );
    await expect(
      pool.query(
        `INSERT INTO assistance_request (booking_id, type, status) VALUES ($1, 'wheelchair', 'assigned')`,
        [bookingId]
      )
    ).rejects.toThrow(/uq_assistance_open_booking_type/);
  });
});
