import express from 'express';
import http from 'http';
import { pool } from '../src/db/pool.js';
import { analyticsRouter } from '../src/routes/analytics.js';
import { predictionsRouter } from '../src/routes/predictions.js';
import { gatesRouter } from '../src/routes/gates.js';
import { signToken } from '../src/utils/jwt.js';
import {
  formatDateInTimezone,
  resolveAnalyticsDateRange,
  computeDepartureDelayMinutes,
  computePeriodKpis,
  computePeriodComparison,
  buildDailyDelayTrend,
  classifyCongestionLevel,
  classifyRiskLevel,
  computeDelayRisk,
} from '../src/services/analyticsService.js';

describe('Week 9: Analytics, Terminal Congestion & Delay-Risk Predictions', () => {
  describe('Unit tests: calculation helpers', () => {
    it('handles empty flight arrays without division by zero', () => {
      const kpis = computePeriodKpis({ evaluatedFlights: [], cancellations: 0, missedConnections: 0 });
      expect(kpis).toEqual({
        total_flights: 0,
        on_time_percent: null,
        avg_delay_minutes: null,
        cancellations: 0,
        missed_connections: 0,
      });

      const comp = computePeriodComparison(
        kpis,
        { total_flights: 0, on_time_percent: null, avg_delay_minutes: null, cancellations: 0, missed_connections: 0 },
        { from: '2026-11-01T00:00:00.000Z', to: '2026-11-15T00:00:00.000Z' }
      );
      expect(comp.on_time_percent_delta).toBeNull();
      expect(comp.avg_delay_minutes_delta).toBeNull();
      expect(comp.cancellations_delta).toBeNull();
      expect(comp.missed_connections_delta).toBeNull();

      expect(buildDailyDelayTrend([], [])).toEqual([]);
    });

    it('treats 15-minute delay as on-time and 16-minute delay as delayed (boundary)', () => {
      const base = new Date('2026-11-20T10:00:00.000Z').getTime();
      const flights = [
        {
          scheduled_departure: new Date(base).toISOString(),
          actual_departure: new Date(base + 15 * 60_000).toISOString(),
        },
        {
          scheduled_departure: new Date(base).toISOString(),
          actual_departure: new Date(base + 16 * 60_000).toISOString(),
        },
      ];
      expect(computeDepartureDelayMinutes(flights[0])).toBe(15);
      expect(computeDepartureDelayMinutes(flights[1])).toBe(16);

      const kpis = computePeriodKpis({ evaluatedFlights: flights, cancellations: 1, missedConnections: 2 });
      expect(kpis.total_flights).toBe(2);
      expect(kpis.on_time_percent).toBe(50);
      expect(kpis.avg_delay_minutes).toBe(16);
      expect(kpis.cancellations).toBe(1);
      expect(kpis.missed_connections).toBe(2);
    });

    it('classifies congestion thresholds at exact boundaries (3/4/6/7)', () => {
      expect(classifyCongestionLevel(0)).toBe('low');
      expect(classifyCongestionLevel(3)).toBe('low');
      expect(classifyCongestionLevel(4)).toBe('medium');
      expect(classifyCongestionLevel(6)).toBe('medium');
      expect(classifyCongestionLevel(7)).toBe('high');
    });

    it('classifies delay-risk thresholds at exact boundaries (33/34/66/67)', () => {
      expect(classifyRiskLevel(0)).toBe('low');
      expect(classifyRiskLevel(33)).toBe('low');
      expect(classifyRiskLevel(34)).toBe('medium');
      expect(classifyRiskLevel(66)).toBe('medium');
      expect(classifyRiskLevel(67)).toBe('high');
    });

    it('enforces minimum sample size (5) for historical delay rate in computeDelayRisk', () => {
      const insufficient = computeDelayRisk({
        inboundDelayMinutes: 30,
        historicalSampleSize: 4,
        historicalDelayedCount: 4,
        turnaroundTotalSteps: 6,
        turnaroundCompletedSteps: 3,
      });
      const histFactor = insufficient.factors.find((f) => f.key === 'historical_rate');
      expect(histFactor.insufficient_history).toBe(true);
      expect(histFactor.value).toBeNull();
      expect(histFactor.contribution).toBe(0);

      const sufficient = computeDelayRisk({
        inboundDelayMinutes: 60,
        historicalSampleSize: 5,
        historicalDelayedCount: 5,
        turnaroundTotalSteps: 6,
        turnaroundCompletedSteps: 0,
      });
      const histFactorOk = sufficient.factors.find((f) => f.key === 'historical_rate');
      expect(histFactorOk.insufficient_history).toBe(false);
      expect(histFactorOk.value).toBe(1);
      expect(histFactorOk.contribution).toBe(35);
      expect(sufficient.risk_percent).toBe(100);
      expect(sufficient.risk_level).toBe('high');
    });

    it('buckets 00:30 IST (previous UTC day) onto the IST date and parses date-only bounds in IST', () => {
      // 2026-12-01T00:30:00+05:30 === 2026-11-30T19:00:00.000Z (previous day in UTC)
      const istMidnightHalf = '2026-11-30T19:00:00.000Z';
      expect(formatDateInTimezone(istMidnightHalf)).toBe('2026-12-01');

      const trend = buildDailyDelayTrend(
        [
          {
            scheduled_departure: istMidnightHalf,
            actual_departure: '2026-11-30T19:30:00.000Z',
          },
        ],
        []
      );
      expect(trend).toHaveLength(1);
      expect(trend[0].date).toBe('2026-12-01');
      expect(trend[0].delayed_flights).toBe(1);
      expect(trend[0].avg_delay_minutes).toBe(30);

      const { fromDate, toDate } = resolveAnalyticsDateRange('2026-11-20', '2026-11-25');
      expect(fromDate.toISOString()).toBe('2026-11-19T18:30:00.000Z');
      expect(toDate.toISOString()).toBe('2026-11-25T18:29:59.999Z');

      const now = new Date('2026-12-03T08:00:00.000Z'); // 13:30 IST on 2026-12-03
      const def = resolveAnalyticsDateRange(undefined, undefined, now);
      expect(def.toDate.toISOString()).toBe('2026-12-03T18:29:59.999Z');
      expect(def.fromDate.toISOString()).toBe('2026-11-19T18:30:00.000Z');
    });
  });

  describe('Route tests: /analytics, /predictions, and /gates', () => {
    let server;
    let baseUrl;
    let passengerToken;
    let opsToken;
    let adminToken;
    const createdGateIds = [];

    beforeAll(async () => {
      const app = express();
      app.use(express.json());
      app.use('/analytics', analyticsRouter);
      app.use('/predictions', predictionsRouter);
      app.use('/gates', gatesRouter);

      await new Promise((resolve) => {
        server = http.createServer(app);
        server.listen(0, '127.0.0.1', () => {
          baseUrl = `http://127.0.0.1:${server.address().port}`;
          resolve();
        });
      });

      passengerToken = signToken({ id: 9901, role: 'passenger', email: 'w9_pass@test.com' });
      opsToken = signToken({ id: 9902, role: 'ops_manager', email: 'w9_ops@test.com' });
      adminToken = signToken({ id: 9903, role: 'admin', email: 'w9_admin@test.com' });
    });

    afterAll(async () => {
      if (createdGateIds.length > 0) {
        await pool.query('DELETE FROM gate WHERE id = ANY($1::int[])', [createdGateIds]);
      }
      await new Promise((resolve) => server.close(resolve));
      await pool.end();
    });

    it('rejects unauthenticated (401) and passenger (403) requests on all 3 endpoints', async () => {
      const endpoints = [
        '/analytics/summary',
        '/analytics/congestion?code=DEL',
        '/predictions/delay-risk',
      ];
      for (const ep of endpoints) {
        const noAuth = await fetch(`${baseUrl}${ep}`);
        expect(noAuth.status).toBe(401);

        const passRes = await fetch(`${baseUrl}${ep}`, {
          headers: { Authorization: `Bearer ${passengerToken}` },
        });
        expect(passRes.status).toBe(403);
      }
    });

    it('GET /analytics/summary returns 200 for admin and ops_manager with seeded history', async () => {
      const resOps = await fetch(`${baseUrl}/analytics/summary`, {
        headers: { Authorization: `Bearer ${opsToken}` },
      });
      expect(resOps.status).toBe(200);
      const body = await resOps.json();
      expect(body.has_data).toBe(true);
      expect(body.kpis.total_flights).toBeGreaterThan(0);
      expect(Array.isArray(body.delays_by_reason)).toBe(true);
      expect(body.delays_by_reason.length).toBeGreaterThan(0);
      expect(Array.isArray(body.daily_delay_trend)).toBe(true);
      expect(body.comparison).toBeDefined();

      const resAdmin = await fetch(`${baseUrl}/analytics/summary`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(resAdmin.status).toBe(200);
    });

    it('GET /analytics/summary validates range and handles empty window (has_data: false)', async () => {
      const badDate = await fetch(`${baseUrl}/analytics/summary?from=not-a-date`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(badDate.status).toBe(400);

      const overMax = await fetch(
        `${baseUrl}/analytics/summary?from=2025-01-01T00:00:00Z&to=2025-06-01T00:00:00Z`,
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      expect(overMax.status).toBe(400);

      const emptyRes = await fetch(
        `${baseUrl}/analytics/summary?from=2010-01-01T00:00:00Z&to=2010-01-10T00:00:00Z`,
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      expect(emptyRes.status).toBe(200);
      const emptyBody = await emptyRes.json();
      expect(emptyBody.has_data).toBe(false);
      expect(emptyBody.kpis.total_flights).toBe(0);
      expect(emptyBody.kpis.on_time_percent).toBeNull();
      expect(emptyBody.kpis.avg_delay_minutes).toBeNull();
      expect(emptyBody.comparison.on_time_percent_delta).toBeNull();
    });

    it('GET /analytics/congestion validates airport and hours and returns terminal buckets', async () => {
      const missingAirport = await fetch(`${baseUrl}/analytics/congestion?hours=6`, {
        headers: { Authorization: `Bearer ${opsToken}` },
      });
      expect(missingAirport.status).toBe(400);

      const unknownAirport = await fetch(`${baseUrl}/analytics/congestion?code=ZZZ&hours=6`, {
        headers: { Authorization: `Bearer ${opsToken}` },
      });
      expect(unknownAirport.status).toBe(400);

      const badHours = await fetch(`${baseUrl}/analytics/congestion?code=DEL&hours=100`, {
        headers: { Authorization: `Bearer ${opsToken}` },
      });
      expect(badHours.status).toBe(400);

      const okRes = await fetch(`${baseUrl}/analytics/congestion?code=DEL&hours=6`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(okRes.status).toBe(200);
      const body = await okRes.json();
      expect(body.airport.code).toBe('DEL');
      expect(body.hours).toBe(6);
      expect(body.thresholds).toEqual({ low_max: 3, medium_max: 6 });
      expect(Array.isArray(body.buckets)).toBe(true);
      expect(body.buckets.length).toBeGreaterThan(0);
      expect(body.buckets.some((b) => b.terminal === 'T1')).toBe(true);
    });

    it('GET /predictions/delay-risk returns estimated: true, hours/limit, sorted descending, and validates params', async () => {
      const badHours = await fetch(`${baseUrl}/predictions/delay-risk?hours=73`, {
        headers: { Authorization: `Bearer ${opsToken}` },
      });
      expect(badHours.status).toBe(400);

      const badLimit = await fetch(`${baseUrl}/predictions/delay-risk?limit=101`, {
        headers: { Authorization: `Bearer ${opsToken}` },
      });
      expect(badLimit.status).toBe(400);

      const res = await fetch(`${baseUrl}/predictions/delay-risk?hours=48&limit=5`, {
        headers: { Authorization: `Bearer ${opsToken}` },
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.estimated).toBe(true);
      expect(body.hours).toBe(48);
      expect(body.limit).toBe(5);
      expect(body.weights).toEqual({
        inbound_delay: 0.4,
        historical_rate: 0.35,
        turnaround_incomplete: 0.25,
      });
      expect(Array.isArray(body.predictions)).toBe(true);
      expect(body.predictions.length).toBeGreaterThan(0);
      expect(body.predictions.length).toBeLessThanOrEqual(5);
      for (let i = 1; i < body.predictions.length; i += 1) {
        expect(body.predictions[i - 1].risk_percent).toBeGreaterThanOrEqual(body.predictions[i].risk_percent);
      }
      const first = body.predictions[0];
      expect(typeof first.risk_percent).toBe('number');
      expect(['low', 'medium', 'high']).toContain(first.risk_level);
      expect(Array.isArray(first.factors)).toBe(true);
      expect(first.factors).toHaveLength(3);
    });

    it('GET /analytics/summary includes today, full to-day (23:59 IST), and excludes just-before-from', async () => {
      const apRes = await pool.query("SELECT id FROM airport WHERE code IN ('DEL', 'BOM') ORDER BY code");
      const bomId = apRes.rows[0].id;
      const delId = apRes.rows[1].id;
      const acRes = await pool.query('SELECT id FROM aircraft_type LIMIT 1');
      const acId = acRes.rows[0].id;

      const insertedIds = [];
      try {
        // Test window: 2015-05-10 .. 2015-05-12 IST
        // 1) Just before from: 2015-05-09 23:59:00+05:30 -> excluded
        // 2) On `to` day at 23:59:00+05:30 -> included
        // 3) Today 10 minutes ago -> included in default range
        const r1 = await pool.query(
          `INSERT INTO flight (flight_number, aircraft_type_id, origin_id, dest_id, scheduled_departure, scheduled_arrival, status)
           VALUES ('T9-BFR', $1, $2, $3, '2015-05-09T23:59:00+05:30', '2015-05-10T02:00:00+05:30', 'cancelled') RETURNING id`,
          [acId, delId, bomId]
        );
        insertedIds.push(r1.rows[0].id);

        const r2 = await pool.query(
          `INSERT INTO flight (flight_number, aircraft_type_id, origin_id, dest_id, scheduled_departure, scheduled_arrival, status)
           VALUES ('T9-END', $1, $2, $3, '2015-05-12T23:59:00+05:30', '2015-05-13T02:00:00+05:30', 'landed') RETURNING id`,
          [acId, delId, bomId]
        );
        insertedIds.push(r2.rows[0].id);

        const tenMinAgo = new Date(Date.now() - 10 * 60_000);
        const twoHoursLater = new Date(tenMinAgo.getTime() + 2 * 3600_000);
        const r3 = await pool.query(
          `INSERT INTO flight (flight_number, aircraft_type_id, origin_id, dest_id, scheduled_departure, scheduled_arrival, actual_departure, status)
           VALUES ('T9-TDY', $1, $2, $3, $4, $5, $4, 'departed') RETURNING id`,
          [acId, delId, bomId, tenMinAgo.toISOString(), twoHoursLater.toISOString()]
        );
        insertedIds.push(r3.rows[0].id);

        const rangeRes = await fetch(`${baseUrl}/analytics/summary?from=2015-05-10&to=2015-05-12`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        expect(rangeRes.status).toBe(200);
        const rangeBody = await rangeRes.json();
        expect(rangeBody.kpis.total_flights).toBe(1);
        expect(rangeBody.kpis.cancellations).toBe(0);

        const defaultRes = await fetch(`${baseUrl}/analytics/summary`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        expect(defaultRes.status).toBe(200);
        const defaultBody = await defaultRes.json();
        const todayStr = formatDateInTimezone(new Date());
        expect(defaultBody.daily_delay_trend.some((d) => d.date === todayStr)).toBe(true);
      } finally {
        if (insertedIds.length > 0) {
          await pool.query('DELETE FROM flight WHERE id = ANY($1::int[])', [insertedIds]);
        }
      }
    });

    it('POST /gates and GET /gates support optional trimmed terminal (max 20 chars)', async () => {
      const delRes = await pool.query("SELECT id FROM airport WHERE code = 'DEL'");
      const delId = delRes.rows[0].id;

      const tooLong = await fetch(`${baseUrl}/gates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ airport_id: delId, code: 'Z98', size_class: 'medium', terminal: 'T'.repeat(21) }),
      });
      expect(tooLong.status).toBe(400);

      const withTerminal = await fetch(`${baseUrl}/gates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ airport_id: delId, code: 'Z98', size_class: 'medium', terminal: '  T9  ' }),
      });
      expect(withTerminal.status).toBe(201);
      const body1 = await withTerminal.json();
      createdGateIds.push(body1.gate.id);
      expect(body1.gate.terminal).toBe('T9');

      const emptyTerminal = await fetch(`${baseUrl}/gates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${opsToken}` },
        body: JSON.stringify({ airport_id: delId, code: 'Z99', size_class: 'small', terminal: '   ' }),
      });
      expect(emptyTerminal.status).toBe(201);
      const body2 = await emptyTerminal.json();
      createdGateIds.push(body2.gate.id);
      expect(body2.gate.terminal).toBeNull();

      const listRes = await fetch(`${baseUrl}/gates?airport_id=${delId}`, {
        headers: { Authorization: `Bearer ${opsToken}` },
      });
      expect(listRes.status).toBe(200);
      const listBody = await listRes.json();
      const g98 = listBody.gates.find((g) => g.code === 'Z98');
      expect(g98?.terminal).toBe('T9');
    });
  });
});
