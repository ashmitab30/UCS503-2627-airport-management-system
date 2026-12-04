import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import http from 'http';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import 'dotenv/config';

import { pool } from './db/pool.js';
import { getPendingMigrations } from './db/migrations.js';
import { resolveCorsOrigin, validateProductionConfig } from './config/runtimeConfig.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { employeesRouter } from './routes/employees.js';
import { shiftsRouter } from './routes/shifts.js';
import { attendanceRouter } from './routes/attendance.js';
import { airportsRouter } from './routes/airports.js';
import { aircraftTypesRouter } from './routes/aircraftTypes.js';
import { gatesRouter } from './routes/gates.js';
import { flightsRouter } from './routes/flights.js';
import { turnaroundRouter } from './routes/turnaround.js';
import { resourcesRouter } from './routes/resources.js';
import { resourceAssignmentsRouter } from './routes/resourceAssignments.js';
import { bookingsRouter } from './routes/bookings.js';
import { passengersRouter } from './routes/passengers.js';
import { emergenciesRouter } from './routes/emergencies.js';
import { trackingRouter } from './routes/tracking.js';
import { connectionsRouter } from './routes/connections.js';
import { verifyRouter } from './routes/verify.js';
import { gateRouter } from './routes/gate.js';
import { baggageRouter } from './routes/baggage.js';
import { parkingRouter } from './routes/parking.js';
import { securityRouter } from './routes/security.js';
import { facilitiesRouter } from './routes/facilities.js';
import { chatRouter } from './routes/chat.js';
import { analyticsRouter } from './routes/analytics.js';
import { predictionsRouter } from './routes/predictions.js';
import { cleanupExpiredHolds } from './services/bookingService.js';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf-8'));

// Startup & production safety verification
try {
  validateProductionConfig(process.env);
} catch (err) {
  console.error(`FATAL: ${err.message}`);
  process.exit(1);
}

const app = express();

// Trust the first reverse proxy hop (e.g. Render) so req.ip and rate limiting work accurately
app.set('trust proxy', 1);

// Security headers
app.use(helmet());

// CORS configuration: CLIENT_ORIGIN (comma-separated, no wildcards) in production; dev behavior unchanged
const allowedOrigin = resolveCorsOrigin({
  nodeEnv: process.env.NODE_ENV,
  clientOrigin: process.env.CLIENT_ORIGIN,
  frontendUrl: process.env.FRONTEND_URL,
});

app.use(
  cors({
    origin: allowedOrigin,
    credentials: true,
  })
);

app.use(express.json());

// Global rate limiter: 1000 requests per 15 minutes
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later' },
});
app.use(apiLimiter);

// Strict rate limiter on authentication endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please try again later' },
});
app.use('/auth/login', authLimiter);
app.use('/auth/register', authLimiter);
app.use('/auth/change-password', authLimiter);
app.use('/auth/accept-invite', authLimiter);

const mountedModules = [
  ['health', healthRouter],
  ['auth', authRouter],
  ['employees', employeesRouter],
  ['shifts', shiftsRouter],
  ['attendance', attendanceRouter],
  ['airports', airportsRouter],
  ['aircraft-types', aircraftTypesRouter],
  ['gates', gatesRouter],
  ['flights', flightsRouter],
  ['turnaround', turnaroundRouter],
  ['resources', resourcesRouter],
  ['resource-assignments', resourceAssignmentsRouter],
  ['bookings', bookingsRouter],
  ['passengers', passengersRouter],
  ['emergencies', emergenciesRouter],
  ['tracking', trackingRouter],
  ['connections', connectionsRouter],
  ['verify', verifyRouter],
  ['gate', gateRouter],
  ['baggage', baggageRouter],
  ['parking', parkingRouter],
  ['security', securityRouter],
  ['facilities', facilitiesRouter],
  ['chat', chatRouter],
  ['analytics', analyticsRouter],
  ['predictions', predictionsRouter],
];

for (const [name, router] of mountedModules) {
  app.use(`/${name}`, router);
}

app.get('/', (req, res) => {
  res.json({
    message: 'Airport Management System API',
    status: 'operational',
    version: pkg.version,
    modules: mountedModules.map(([name]) => name),
  });
});

// Test-only route to verify error handling behavior
if (process.env.NODE_ENV === 'test') {
  app.get('/test-error-trigger', (req, res, next) => {
    next(new Error('Sensitive database leak: secret_pass_123'));
  });
}

// 404 handler for unknown routes
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Central JSON error handler: logs real error server-side, returns generic message + errorId
app.use((err, req, res, next) => {
  const errorId = crypto.randomUUID();
  console.error(`[Unhandled Error ${errorId}]:`, err);
  const status = typeof err.status === 'number' ? err.status : 500;
  res.status(status).json({
    error: 'Internal server error',
    errorId,
  });
});

export const server = http.createServer(app);

export const io = new Server(server, {
  cors: {
    origin: allowedOrigin,
    credentials: true,
  },
});
app.set('io', io);

// Authenticated Socket.IO middleware — verifies JWT from handshake.auth.token
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) {
    return next(new Error('unauthorized'));
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    socket.user = { id: payload.sub ?? payload.id, role: payload.role, email: payload.email };
    next();
  } catch {
    return next(new Error('unauthorized'));
  }
});

io.on('connection', (socket) => {
  const user = socket.user;
  const userId = user?.id ?? user?.sub;
  if (userId) {
    socket.join(`user:${userId}`);
  }
  if (user?.role) {
    socket.join(`role:${user.role}`);
    if (['ops_manager', 'admin', 'ground_crew', 'security', 'medical'].includes(user.role)) {
      socket.join('ops_feed');
    }
  }

  socket.on('subscribe_flight', async (flightId) => {
    const parsedId = typeof flightId === 'number'
      ? flightId
      : typeof flightId === 'string' && /^\d+$/.test(flightId.trim())
      ? Number(flightId.trim())
      : NaN;
    if (!Number.isInteger(parsedId) || parsedId <= 0) {
      socket.emit('subscribe_error', { error: 'flightId must be a positive integer' });
      return;
    }
    try {
      const { rows } = await pool.query('SELECT id FROM flight WHERE id = $1', [parsedId]);
      if (rows.length > 0) {
        socket.join(`flight:${parsedId}`);
      }
    } catch (err) {
      console.error(`Error subscribing to flight ${parsedId}:`, err.message);
    }
  });

  socket.on('unsubscribe_flight', (flightId) => {
    if (flightId) socket.leave(`flight:${flightId}`);
  });

  socket.on('disconnect', () => {
    // client disconnected
  });
});

export { app };

const __filename = fileURLToPath(import.meta.url);
const isDirectRun = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)
);

const PORT = process.env.PORT || 4000;
if (process.env.NODE_ENV !== 'test' && isDirectRun) {
  (async () => {
    try {
      const pending = await getPendingMigrations(pool);
      if (pending.length > 0) {
        console.error(
          `Database is out of date. Run: npm run migrate\nPending migrations:\n  - ${pending.join('\n  - ')}`
        );
        await pool.end();
        process.exit(1);
      }
    } catch (err) {
      console.error('FATAL: Failed to verify database migrations on startup:', err.message);
      await pool.end();
      process.exit(1);
    }

    server.listen(PORT, () => {
      console.log(`Airport Management backend listening on port ${PORT}`);
    });

    let holdCleanupInFlight = false;
    const holdCleanupInterval = setInterval(async () => {
      if (holdCleanupInFlight) return;
      holdCleanupInFlight = true;
      try {
        await cleanupExpiredHolds(pool, io);
      } catch (err) {
        console.error('Error cleaning up expired holds:', err.message);
      } finally {
        holdCleanupInFlight = false;
      }
    }, 60_000);
    holdCleanupInterval.unref?.();

    const stopHoldCleanup = () => {
      clearInterval(holdCleanupInterval);
    };
    server.on('close', stopHoldCleanup);
    process.on('SIGTERM', stopHoldCleanup);
    process.on('SIGINT', stopHoldCleanup);
  })();
}
