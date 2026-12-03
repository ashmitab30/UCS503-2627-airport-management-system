import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { evaluateConnectionStatus } from '../services/connectionService.js';

export const airportsRouter = Router();

const updateMctSchema = z.object({
  min_connection_minutes: z
    .number({ invalid_type_error: 'min_connection_minutes must be an integer between 15 and 240' })
    .int('min_connection_minutes must be an integer between 15 and 240')
    .min(15, 'min_connection_minutes must be at least 15')
    .max(240, 'min_connection_minutes must be at most 240'),
});

const createAirportSchema = z.object({
  name: z.string().trim().min(1, 'name is required').max(120, 'name must be at most 120 characters'),
  code: z
    .string()
    .trim()
    .transform((c) => c.toUpperCase())
    .refine((c) => /^[A-Z]{3}$/.test(c), {
      message: 'Airport code must be a 3-letter IATA code (A-Z)',
    }),
  timezone: z.string().trim().min(1).max(60).optional().default('UTC'),
  city: z.string().trim().max(100).optional().nullable(),
  min_connection_minutes: z.coerce
    .number({ invalid_type_error: 'min_connection_minutes must be an integer between 15 and 240' })
    .int('min_connection_minutes must be an integer between 15 and 240')
    .min(15, 'min_connection_minutes must be at least 15')
    .max(240, 'min_connection_minutes must be at most 240')
    .optional()
    .default(45),
});

// GET /airports — public. Needed by every dropdown in the frontend
// (flight creation, gate creation, resource creation, etc.).
airportsRouter.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, name, code, timezone, city, min_connection_minutes FROM airport ORDER BY code'
    );
    res.json({ airports: rows });
  } catch (err) {
    console.error('list airports error:', err.message);
    res.status(500).json({ error: 'Could not list airports' });
  }
});

// PATCH /airports/:id/mct — admin only.
airportsRouter.patch(
  '/:id/mct',
  authenticate,
  requireRole('admin'),
  validate({ body: updateMctSchema }),
  async (req, res) => {
    const airportId = parseInt(req.params.id, 10);
    if (isNaN(airportId) || airportId <= 0) {
      return res.status(400).json({ error: 'Invalid airport ID' });
    }

    const { min_connection_minutes } = req.body;

    try {
      const { rows } = await pool.query(
        `UPDATE airport
            SET min_connection_minutes = $1
          WHERE id = $2
          RETURNING id, name, code, timezone, city, min_connection_minutes`,
        [min_connection_minutes, airportId]
      );

      if (rows.length === 0) {
        return res.status(404).json({ error: 'Airport not found' });
      }

      const updatedAirport = rows[0];

      // Re-evaluate the status of affected active connections using the existing re-evaluation logic
      const { rows: affectedConns } = await pool.query(
        `SELECT c.id
           FROM connection c
           JOIN flight inf ON inf.id = c.inbound_flight_id
          WHERE inf.dest_id = $1`,
        [airportId]
      );

      const reevaluated = [];
      const io = req.app?.get?.('io');
      for (const c of affectedConns) {
        const reevaluatedConn = await evaluateConnectionStatus(c.id, { client: pool, io });
        if (reevaluatedConn) reevaluated.push(reevaluatedConn);
      }

      res.json({
        airport: updatedAirport,
        reevaluated_connections_count: reevaluated.length,
      });
    } catch (err) {
      if (err.code === '23514') {
        return res.status(400).json({ error: 'min_connection_minutes must be between 15 and 240' });
      }
      if (err.code === '23505' || err.code === '23P01') {
        return res.status(409).json({ error: 'Airport MCT update conflicts with existing data' });
      }
      if (err.code === '23503') {
        return res.status(404).json({ error: 'Airport not found' });
      }
      console.error('update airport mct error:', err.message);
      res.status(500).json({ error: 'Could not update airport MCT' });
    }
  }
);

// POST /airports — admin only. Reference data, rarely changes.
airportsRouter.post('/', authenticate, requireRole('admin'), validate({ body: createAirportSchema }), async (req, res) => {
  const { name, code, timezone, city, min_connection_minutes } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO airport (name, code, timezone, city, min_connection_minutes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, code, timezone, city, min_connection_minutes`,
      [name, code, timezone || 'UTC', city || null, min_connection_minutes]
    );
    res.status(201).json({ airport: rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: `Airport code ${code} already exists` });
    }
    if (err.code === '23514') {
      return res.status(400).json({ error: 'Invalid airport code or min_connection_minutes' });
    }
    if (err.code === '23P01') {
      return res.status(409).json({ error: 'Airport conflicts with existing data' });
    }
    if (err.code === '23503') {
      return res.status(400).json({ error: 'Invalid airport reference' });
    }
    console.error('create airport error:', err.message);
    res.status(500).json({ error: 'Could not create airport' });
  }
});
