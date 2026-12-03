import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import {
  ANALYTICS_MAX_DAYS,
  CONGESTION_DEFAULT_HOURS,
  CONGESTION_MAX_HOURS,
} from '../constants/index.js';
import {
  getAnalyticsSummary,
  getTerminalCongestion,
  resolveAnalyticsDateRange,
} from '../services/analyticsService.js';

export const analyticsRouter = Router();

const summaryQuerySchema = z
  .object({
    from: z.string().trim().optional(),
    to: z.string().trim().optional(),
  })
  .superRefine((val, ctx) => {
    const { fromDate, toDate } = resolveAnalyticsDateRange(val.from, val.to);

    if (val.from && Number.isNaN(fromDate.getTime())) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['from'], message: 'Invalid from date' });
    }
    if (val.to && Number.isNaN(toDate.getTime())) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: 'Invalid to date' });
    }
    if (!Number.isNaN(fromDate.getTime()) && !Number.isNaN(toDate.getTime())) {
      if (fromDate >= toDate) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['from'], message: 'from must be before to' });
      }
      const diffDays = (toDate.getTime() - fromDate.getTime()) / 86_400_000;
      if (diffDays > ANALYTICS_MAX_DAYS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['to'],
          message: `Date range cannot exceed ${ANALYTICS_MAX_DAYS} days`,
        });
      }
    }
  });

const congestionQuerySchema = z
  .object({
    airport_id: z.coerce.number().int().positive('airport_id must be a positive integer').optional(),
    code: z.string().trim().min(1).max(10).optional(),
    hours: z.coerce
      .number()
      .int('hours must be an integer')
      .min(1, 'hours must be at least 1')
      .max(CONGESTION_MAX_HOURS, `hours cannot exceed ${CONGESTION_MAX_HOURS}`)
      .optional()
      .default(CONGESTION_DEFAULT_HOURS),
  })
  .refine((val) => val.airport_id !== undefined || val.code !== undefined, {
    message: 'Either airport_id or code is required',
  });

// GET /analytics/summary?from=&to= — admin, ops_manager
analyticsRouter.get('/summary', authenticate, requireRole('admin', 'ops_manager'), async (req, res) => {
  const parsed = summaryQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    });
  }

  const { fromDate, toDate } = resolveAnalyticsDateRange(parsed.data.from, parsed.data.to);

  try {
    const summary = await getAnalyticsSummary({ fromDate, toDate });
    res.json(summary);
  } catch (err) {
    console.error('analytics summary error:', err.message);
    res.status(500).json({ error: 'Could not compute analytics summary' });
  }
});

// GET /analytics/congestion?airport_id=&code=&hours=6 — admin, ops_manager
analyticsRouter.get('/congestion', authenticate, requireRole('admin', 'ops_manager'), async (req, res) => {
  const parsed = congestionQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    });
  }

  try {
    const { airport_id: airportId, code, hours } = parsed.data;
    const airportRes = airportId
      ? await pool.query('SELECT id, code, name, city FROM airport WHERE id = $1', [airportId])
      : await pool.query('SELECT id, code, name, city FROM airport WHERE UPPER(code) = UPPER($1)', [code]);

    if (airportRes.rows.length === 0) {
      return res.status(400).json({ error: 'Unknown airport' });
    }

    const result = await getTerminalCongestion({ airport: airportRes.rows[0], hours });
    res.json(result);
  } catch (err) {
    console.error('analytics congestion error:', err.message);
    res.status(500).json({ error: 'Could not compute terminal congestion' });
  }
});
