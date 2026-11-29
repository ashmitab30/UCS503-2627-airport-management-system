import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate, paginationQuerySchema } from '../middleware/validate.js';
import { ADMIN_OPS_ROLES } from '../constants/index.js';

export const passengersRouter = Router();

const listPassengersQuerySchema = paginationQuerySchema(25, 100).extend({
  q: z.string().optional(),
});

// GET /passengers — admin & ops_manager registry of passenger user accounts
passengersRouter.get(
  '/',
  authenticate,
  requireRole(...ADMIN_OPS_ROLES),
  validate({ query: listPassengersQuerySchema }),
  async (req, res) => {
    const { limit, offset } = req.query;
    const rawQ = req.query.q ? req.query.q.trim() : '';

    try {
      const conditions = ["u.role = 'passenger'"];
      const filterParams = [];

      if (rawQ) {
        const escaped = rawQ.replace(/[\\%_]/g, '\\$&');
        filterParams.push(`%${escaped}%`);
        conditions.push(`(u.name ILIKE $${filterParams.length} ESCAPE '\\' OR u.email ILIKE $${filterParams.length} ESCAPE '\\')`);
      }

      const whereClause = `WHERE ${conditions.join(' AND ')}`;

      const countResult = await pool.query(
        `SELECT COUNT(*)::int AS total
         FROM "user" u
         ${whereClause}`,
        filterParams
      );
      const total = countResult.rows[0].total;

      const listParams = [...filterParams, limit, offset];
      const limitParam = `$${listParams.length - 1}`;
      const offsetParam = `$${listParams.length}`;

      const { rows } = await pool.query(
        `SELECT u.id, u.name, u.email, u.created_at,
                COUNT(b.id) FILTER (WHERE b.status <> 'cancelled')::int AS booking_count,
                COUNT(b.id) FILTER (
                  WHERE b.status <> 'cancelled'
                    AND f.scheduled_departure > now()
                    AND f.status NOT IN ('cancelled', 'landed', 'departed', 'in_air')
                )::int AS upcoming_booking_count
         FROM "user" u
         LEFT JOIN booking b ON b.user_id = u.id
         LEFT JOIN flight f ON f.id = b.flight_id
         ${whereClause}
         GROUP BY u.id
         ORDER BY u.created_at DESC, u.id DESC
         LIMIT ${limitParam} OFFSET ${offsetParam}`,
        listParams
      );

      res.json({ passengers: rows, total, limit, offset });
    } catch (err) {
      console.error('list passengers error:', err.message);
      res.status(500).json({ error: 'Could not list passengers' });
    }
  }
);

// GET /passengers/:id/bookings — admin & ops_manager view of a passenger account's bookings
passengersRouter.get(
  '/:id/bookings',
  authenticate,
  requireRole(...ADMIN_OPS_ROLES),
  async (req, res) => {
    const passengerId = Number(req.params.id);
    if (!Number.isInteger(passengerId) || passengerId <= 0) {
      return res.status(400).json({ error: 'Invalid passenger ID' });
    }

    try {
      const userResult = await pool.query(
        `SELECT id, name, email, created_at
         FROM "user"
         WHERE id = $1 AND role = 'passenger'`,
        [passengerId]
      );
      if (userResult.rows.length === 0) {
        return res.status(404).json({ error: 'Passenger not found' });
      }

      const { rows } = await pool.query(
        `SELECT b.id, b.booking_ref, b.status, b.created_at, b.price_cents,
                f.id AS flight_id, f.flight_number, f.scheduled_departure, f.scheduled_arrival,
                f.status AS flight_status,
                o.code AS origin_code, o.name AS origin_name,
                d.code AS dest_code, d.name AS dest_name,
                s.seat_number, s.class AS seat_class
         FROM booking b
         JOIN flight f ON f.id = b.flight_id
         JOIN airport o ON o.id = f.origin_id
         JOIN airport d ON d.id = f.dest_id
         LEFT JOIN seat s ON s.id = b.seat_id
         WHERE b.user_id = $1
         ORDER BY f.scheduled_departure DESC, b.created_at DESC`,
        [passengerId]
      );

      res.json({ passenger: userResult.rows[0], bookings: rows });
    } catch (err) {
      console.error('get passenger bookings error:', err.message);
      res.status(500).json({ error: 'Could not load passenger bookings' });
    }
  }
);
