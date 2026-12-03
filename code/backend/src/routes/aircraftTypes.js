import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

export const aircraftTypesRouter = Router();

const VALID_SIZES = ['small', 'medium', 'large', 'jumbo'];

const createAircraftTypeSchema = z.object({
  model: z.string().trim().min(1, 'model is required').max(100, 'model must be at most 100 characters'),
  capacity: z.coerce
    .number({ invalid_type_error: 'capacity must be an integer between 1 and 1000' })
    .int('capacity must be an integer between 1 and 1000')
    .min(1, 'capacity must be at least 1')
    .max(1000, 'capacity must be at most 1000'),
  size_class: z.enum(VALID_SIZES, {
    errorMap: () => ({ message: `size_class must be one of: ${VALID_SIZES.join(', ')}` }),
  }),
});

aircraftTypesRouter.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT id, model, capacity, size_class FROM aircraft_type ORDER BY model');
    res.json({ aircraft_types: rows });
  } catch (err) {
    console.error('list aircraft types error:', err.message);
    res.status(500).json({ error: 'Could not list aircraft types' });
  }
});

aircraftTypesRouter.post('/', authenticate, requireRole('admin'), validate({ body: createAircraftTypeSchema }), async (req, res) => {
  const { model, capacity, size_class } = req.body;
  try {
    const existing = await pool.query(
      'SELECT id FROM aircraft_type WHERE LOWER(BTRIM(model)) = LOWER(BTRIM($1))',
      [model]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: `Aircraft type "${model}" already exists` });
    }

    const { rows } = await pool.query(
      `INSERT INTO aircraft_type (model, capacity, size_class) VALUES ($1, $2, $3)
       RETURNING id, model, capacity, size_class`,
      [model, capacity, size_class]
    );
    res.status(201).json({ aircraft_type: rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: `Aircraft type "${model}" already exists` });
    }
    if (err.code === '23514') {
      return res.status(400).json({ error: 'Invalid aircraft type capacity or size_class' });
    }
    if (err.code === '23P01') {
      return res.status(409).json({ error: 'Aircraft type conflicts with existing data' });
    }
    if (err.code === '23503') {
      return res.status(400).json({ error: 'Invalid aircraft type reference' });
    }
    console.error('create aircraft type error:', err.message);
    res.status(500).json({ error: 'Could not create aircraft type' });
  }
});
