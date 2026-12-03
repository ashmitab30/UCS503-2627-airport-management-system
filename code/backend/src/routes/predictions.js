import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth.js';
import {
  PREDICTION_DEFAULT_HOURS,
  PREDICTION_MAX_HOURS,
  PREDICTION_DEFAULT_LIMIT,
  PREDICTION_MAX_LIMIT,
} from '../constants/index.js';
import { getDelayRiskPredictions } from '../services/analyticsService.js';

export const predictionsRouter = Router();

const delayRiskQuerySchema = z.object({
  hours: z.coerce
    .number()
    .int('hours must be an integer')
    .min(1, 'hours must be at least 1')
    .max(PREDICTION_MAX_HOURS, `hours cannot exceed ${PREDICTION_MAX_HOURS}`)
    .optional()
    .default(PREDICTION_DEFAULT_HOURS),
  limit: z.coerce
    .number()
    .int('limit must be an integer')
    .min(1, 'limit must be at least 1')
    .max(PREDICTION_MAX_LIMIT, `limit cannot exceed ${PREDICTION_MAX_LIMIT}`)
    .optional()
    .default(PREDICTION_DEFAULT_LIMIT),
});

// GET /predictions/delay-risk — admin, ops_manager
predictionsRouter.get('/delay-risk', authenticate, requireRole('admin', 'ops_manager'), async (req, res) => {
  const parsed = delayRiskQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    });
  }

  try {
    const result = await getDelayRiskPredictions({
      hours: parsed.data.hours,
      limit: parsed.data.limit,
    });
    res.json(result);
  } catch (err) {
    console.error('predictions delay-risk error:', err.message);
    res.status(500).json({ error: 'Could not compute delay risk predictions' });
  }
});
