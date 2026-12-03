import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { STAFF_ROLES } from '../constants/index.js';

export const gatesRouter = Router();

const VALID_SIZES = ['small', 'medium', 'large', 'jumbo'];
const VALID_STATUSES = ['available', 'occupied', 'maintenance', 'locked'];

const createGateSchema = z.object({
  airport_id: z.coerce
    .number()
    .int('airport_id must be a positive integer')
    .positive('airport_id must be a positive integer'),
  code: z
    .string()
    .trim()
    .min(1, 'Gate code is required')
    .max(10, 'Gate code must be at most 10 characters')
    .transform((c) => c.toUpperCase()),
  size_class: z.enum(VALID_SIZES, {
    errorMap: () => ({ message: `size_class must be one of: ${VALID_SIZES.join(', ')}` }),
  }),
  terminal: z
    .string()
    .trim()
    .max(20, 'terminal cannot exceed 20 characters')
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

// POST /gates — admin, ops_manager.
gatesRouter.post('/', authenticate, requireRole('admin', 'ops_manager'), validate({ body: createGateSchema }), async (req, res) => {
  const { airport_id, code, size_class, terminal } = req.body;
  try {
    const apRes = await pool.query('SELECT id FROM airport WHERE id = $1', [airport_id]);
    if (apRes.rows.length === 0) {
      return res.status(404).json({ error: 'Airport not found' });
    }

    const { rows } = await pool.query(
      `INSERT INTO gate (airport_id, code, size_class, terminal) VALUES ($1, $2, $3, $4)
       RETURNING id, airport_id, code, size_class, status, terminal`,
      [airport_id, code, size_class, terminal ?? null]
    );
    res.status(201).json({ gate: rows[0] });
  } catch (err) {
    if (err.code === '23503') {
      return res.status(404).json({ error: 'Airport not found' });
    }
    if (err.code === '23505') {
      return res.status(409).json({ error: `Gate ${code} already exists at this airport` });
    }
    console.error('create gate error:', err.message);
    res.status(500).json({ error: 'Could not create gate' });
  }
});

// GET /gates?airport_id= — staff, ops_manager, admin.
gatesRouter.get('/', authenticate, requireRole(...STAFF_ROLES), async (req, res) => {
  const { airport_id } = req.query;
  try {
    const { rows } = await pool.query(
      `SELECT id, airport_id, code, size_class, status, terminal FROM gate
       WHERE ($1::int IS NULL OR airport_id = $1)
       ORDER BY code`,
      [airport_id || null]
    );
    res.json({ gates: rows });
  } catch (err) {
    console.error('list gates error:', err.message);
    res.status(500).json({ error: 'Could not list gates' });
  }
});

// PATCH /gates/:id/status — admin, ops_manager. e.g. take a gate into
// maintenance; separate from the automatic occupied/available flow
// that flight scheduling drives.
gatesRouter.patch('/:id/status', authenticate, requireRole('admin', 'ops_manager'), async (req, res) => {
  const { status } = req.body;
  if (!VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${VALID_STATUSES.join(', ')}` });
  }
  try {
    const { rows } = await pool.query(
      'UPDATE gate SET status = $1 WHERE id = $2 RETURNING id, status',
      [status, req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Gate not found' });
    res.json({ gate: rows[0] });
  } catch (err) {
    console.error('update gate status error:', err.message);
    res.status(500).json({ error: 'Could not update gate status' });
  }
});
