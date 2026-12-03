import { pool } from '../db/pool.js';
import {
  ANALYTICS_TIMEZONE,
  ANALYTICS_DEFAULT_DAYS,
  ON_TIME_THRESHOLD_MINUTES,
  CONGESTION_THRESHOLDS,
  PREDICTION_DEFAULT_HOURS,
  PREDICTION_DEFAULT_LIMIT,
  DELAY_RISK_WEIGHTS,
  INBOUND_DELAY_CAP_MINUTES,
  HISTORICAL_DELAY_MIN_SAMPLE,
  DELAY_RISK_LEVEL_THRESHOLDS,
} from '../constants/index.js';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Format a Date as YYYY-MM-DD in the given IANA timezone.
 */
export function formatDateInTimezone(date, timeZone = ANALYTICS_TIMEZONE) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(date));
}

function getTimezoneOffsetMs(utcDate, timeZone = ANALYTICS_TIMEZONE) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(utcDate);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(hour),
    Number(map.minute),
    Number(map.second)
  );
  return asUtc - utcDate.getTime();
}

export function startOfDayInTimezone(dateStr, timeZone = ANALYTICS_TIMEZONE) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const roughUtc = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  const offset = getTimezoneOffsetMs(roughUtc, timeZone);
  return new Date(roughUtc.getTime() - offset);
}

export function endOfDayInTimezone(dateStr, timeZone = ANALYTICS_TIMEZONE) {
  const start = startOfDayInTimezone(dateStr, timeZone);
  return new Date(start.getTime() + 86_400_000 - 1);
}

/**
 * Resolve optional from/to query strings into UTC Date bounds in ANALYTICS_TIMEZONE.
 * Date-only values (YYYY-MM-DD) span 00:00:00.000 to 23:59:59.999 in ANALYTICS_TIMEZONE.
 * Defaults to the last ANALYTICS_DEFAULT_DAYS calendar days ending at the end of today in ANALYTICS_TIMEZONE.
 */
export function resolveAnalyticsDateRange(fromInput, toInput, now = new Date()) {
  let toDate;
  if (!toInput) {
    toDate = endOfDayInTimezone(formatDateInTimezone(now, ANALYTICS_TIMEZONE), ANALYTICS_TIMEZONE);
  } else if (DATE_ONLY_REGEX.test(toInput)) {
    toDate = endOfDayInTimezone(toInput, ANALYTICS_TIMEZONE);
  } else {
    toDate = new Date(toInput);
  }

  let fromDate;
  if (!fromInput) {
    const anchorDay = Number.isNaN(toDate.getTime())
      ? formatDateInTimezone(now, ANALYTICS_TIMEZONE)
      : formatDateInTimezone(toDate, ANALYTICS_TIMEZONE);
    const toDayStart = startOfDayInTimezone(anchorDay, ANALYTICS_TIMEZONE);
    fromDate = new Date(toDayStart.getTime() - (ANALYTICS_DEFAULT_DAYS - 1) * 86_400_000);
  } else if (DATE_ONLY_REGEX.test(fromInput)) {
    fromDate = startOfDayInTimezone(fromInput, ANALYTICS_TIMEZONE);
  } else {
    fromDate = new Date(fromInput);
  }

  return { fromDate, toDate };
}

/**
 * Pure helper: compute departure delay in whole minutes (clamped >= 0).
 */
export function computeDepartureDelayMinutes(flight) {
  const scheduled = new Date(flight.scheduled_departure).getTime();
  const actualOrEst = new Date(
    flight.actual_departure ?? flight.estimated_departure ?? flight.scheduled_departure
  ).getTime();
  if (Number.isNaN(scheduled) || Number.isNaN(actualOrEst)) return 0;
  return Math.max(0, Math.round((actualOrEst - scheduled) / 60_000));
}

/**
 * Pure helper: compute arrival delay in whole minutes (clamped >= 0).
 */
export function computeArrivalDelayMinutes(flight) {
  const scheduled = new Date(flight.scheduled_arrival).getTime();
  const actualOrEst = new Date(
    flight.actual_arrival ?? flight.estimated_arrival ?? flight.scheduled_arrival
  ).getTime();
  if (Number.isNaN(scheduled) || Number.isNaN(actualOrEst)) return 0;
  return Math.max(0, Math.round((actualOrEst - scheduled) / 60_000));
}

/**
 * Pure helper: compute KPIs from evaluated flights, cancellations, missed connections.
 * Evaluated flights must already be filtered to non-cancelled, scheduled_departure in range and <= now.
 */
export function computePeriodKpis({ evaluatedFlights = [], cancellations = 0, missedConnections = 0 } = {}) {
  const totalFlights = evaluatedFlights.length;
  if (totalFlights === 0) {
    return {
      total_flights: 0,
      on_time_percent: null,
      avg_delay_minutes: null,
      cancellations,
      missed_connections: missedConnections,
    };
  }

  let onTimeCount = 0;
  let delayedCount = 0;
  let delayedMinutesSum = 0;

  for (const f of evaluatedFlights) {
    const delayMin = computeDepartureDelayMinutes(f);
    if (delayMin <= ON_TIME_THRESHOLD_MINUTES) {
      onTimeCount += 1;
    } else {
      delayedCount += 1;
      delayedMinutesSum += delayMin;
    }
  }

  return {
    total_flights: totalFlights,
    on_time_percent: Math.round((onTimeCount / totalFlights) * 1000) / 10,
    avg_delay_minutes: delayedCount > 0 ? Math.round((delayedMinutesSum / delayedCount) * 10) / 10 : null,
    cancellations,
    missed_connections: missedConnections,
  };
}

/**
 * Pure helper: compute period-over-period deltas, returning null when not computable.
 */
export function computePeriodComparison(currentKpis, previousKpis, previousRange) {
  const hasPrevFlights = previousKpis && previousKpis.total_flights > 0;
  const deltaOrNull = (curr, prev) =>
    curr !== null && prev !== null && curr !== undefined && prev !== undefined
      ? Math.round((curr - prev) * 10) / 10
      : null;

  return {
    previous_range: previousRange,
    on_time_percent_delta: hasPrevFlights
      ? deltaOrNull(currentKpis.on_time_percent, previousKpis.on_time_percent)
      : null,
    avg_delay_minutes_delta: hasPrevFlights
      ? deltaOrNull(currentKpis.avg_delay_minutes, previousKpis.avg_delay_minutes)
      : null,
    cancellations_delta: hasPrevFlights
      ? currentKpis.cancellations - previousKpis.cancellations
      : null,
    missed_connections_delta: hasPrevFlights
      ? currentKpis.missed_connections - previousKpis.missed_connections
      : null,
  };
}

/**
 * Pure helper: build daily delay trend from evaluated and cancelled flights.
 */
export function buildDailyDelayTrend(evaluatedFlights = [], cancelledFlights = []) {
  const byDate = new Map();

  const ensureDay = (dateStr) => {
    if (!byDate.has(dateStr)) {
      byDate.set(dateStr, {
        date: dateStr,
        total_flights: 0,
        delayed_flights: 0,
        delayed_minutes_sum: 0,
        cancellations: 0,
      });
    }
    return byDate.get(dateStr);
  };

  for (const f of evaluatedFlights) {
    const dateStr = formatDateInTimezone(f.scheduled_departure, ANALYTICS_TIMEZONE);
    const entry = ensureDay(dateStr);
    entry.total_flights += 1;
    const delayMin = computeDepartureDelayMinutes(f);
    if (delayMin > ON_TIME_THRESHOLD_MINUTES) {
      entry.delayed_flights += 1;
      entry.delayed_minutes_sum += delayMin;
    }
  }

  for (const f of cancelledFlights) {
    const dateStr = formatDateInTimezone(f.scheduled_departure, ANALYTICS_TIMEZONE);
    const entry = ensureDay(dateStr);
    entry.cancellations += 1;
  }

  return Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      date: d.date,
      total_flights: d.total_flights,
      delayed_flights: d.delayed_flights,
      avg_delay_minutes:
        d.delayed_flights > 0 ? Math.round((d.delayed_minutes_sum / d.delayed_flights) * 10) / 10 : null,
      cancellations: d.cancellations,
    }));
}

/**
 * Pure helper: classify movement count into low / medium / high congestion level.
 */
export function classifyCongestionLevel(totalMovements) {
  if (totalMovements <= CONGESTION_THRESHOLDS.LOW_MAX) return 'low';
  if (totalMovements <= CONGESTION_THRESHOLDS.MEDIUM_MAX) return 'medium';
  return 'high';
}

/**
 * Pure helper: classify delay-risk percentage into low / medium / high.
 */
export function classifyRiskLevel(riskPercent) {
  if (riskPercent <= DELAY_RISK_LEVEL_THRESHOLDS.LOW_MAX) return 'low';
  if (riskPercent <= DELAY_RISK_LEVEL_THRESHOLDS.MEDIUM_MAX) return 'medium';
  return 'high';
}

/**
 * Pure helper: compute explainable delay-risk score and factor breakdown.
 */
export function computeDelayRisk({
  inboundDelayMinutes = null,
  historicalSampleSize = 0,
  historicalDelayedCount = 0,
  turnaroundTotalSteps = 0,
  turnaroundCompletedSteps = 0,
} = {}) {
  const inboundContribution =
    inboundDelayMinutes === null || inboundDelayMinutes === undefined
      ? 0
      : Math.min(
          Math.round(DELAY_RISK_WEIGHTS.INBOUND_DELAY * 100),
          Math.round(
            (Math.max(0, inboundDelayMinutes) / INBOUND_DELAY_CAP_MINUTES) *
              DELAY_RISK_WEIGHTS.INBOUND_DELAY *
              100
          )
        );

  const insufficientHistory = historicalSampleSize < HISTORICAL_DELAY_MIN_SAMPLE;
  const historicalRate =
    !insufficientHistory && historicalSampleSize > 0
      ? Math.round((historicalDelayedCount / historicalSampleSize) * 1000) / 1000
      : null;
  const historicalContribution =
    historicalRate === null
      ? 0
      : Math.round(historicalRate * DELAY_RISK_WEIGHTS.HISTORICAL_RATE * 100);

  const incompleteRatio =
    turnaroundTotalSteps > 0
      ? Math.round(((turnaroundTotalSteps - turnaroundCompletedSteps) / turnaroundTotalSteps) * 1000) / 1000
      : null;
  const turnaroundContribution =
    incompleteRatio === null
      ? 0
      : Math.round(incompleteRatio * DELAY_RISK_WEIGHTS.TURNAROUND_INCOMPLETE * 100);

  const riskPercent = Math.min(
    100,
    Math.max(0, inboundContribution + historicalContribution + turnaroundContribution)
  );

  return {
    risk_percent: riskPercent,
    risk_level: classifyRiskLevel(riskPercent),
    factors: [
      {
        key: 'inbound_delay',
        label: 'Inbound aircraft delay',
        weight: DELAY_RISK_WEIGHTS.INBOUND_DELAY,
        value: inboundDelayMinutes,
        unit: 'minutes',
        contribution: inboundContribution,
      },
      {
        key: 'historical_rate',
        label: 'Historical route/airline/hour delay rate',
        weight: DELAY_RISK_WEIGHTS.HISTORICAL_RATE,
        value: historicalRate,
        unit: 'ratio',
        sample_size: historicalSampleSize,
        insufficient_history: insufficientHistory,
        contribution: historicalContribution,
      },
      {
        key: 'turnaround_incomplete',
        label: 'Turnaround checklist incomplete',
        weight: DELAY_RISK_WEIGHTS.TURNAROUND_INCOMPLETE,
        value: incompleteRatio,
        unit: 'ratio',
        contribution: turnaroundContribution,
      },
    ],
  };
}

/**
 * Query analytics summary for [fromDate, toDate] and previous period of equal length.
 */
export async function getAnalyticsSummary({ fromDate, toDate, dbClient = pool }) {
  const now = new Date();
  const spanMs = toDate.getTime() - fromDate.getTime();
  const prevFrom = new Date(fromDate.getTime() - spanMs);
  const prevTo = new Date(fromDate.getTime());

  const [
    evalCurrRes,
    cancelCurrRes,
    missedCurrRes,
    reasonsRes,
    evalPrevRes,
    cancelPrevRes,
    missedPrevRes,
  ] = await Promise.all([
    dbClient.query(
      `SELECT id, scheduled_departure, estimated_departure, actual_departure
       FROM flight
       WHERE status <> 'cancelled'
         AND scheduled_departure >= $1
         AND scheduled_departure <= LEAST($2::timestamptz, $3::timestamptz)`,
      [fromDate.toISOString(), toDate.toISOString(), now.toISOString()]
    ),
    dbClient.query(
      `SELECT id, scheduled_departure
       FROM flight
       WHERE status = 'cancelled'
         AND scheduled_departure >= $1
         AND scheduled_departure <= $2`,
      [fromDate.toISOString(), toDate.toISOString()]
    ),
    dbClient.query(
      `SELECT COUNT(*)::int AS count
       FROM connection c
       JOIN flight f ON f.id = c.outbound_flight_id
       WHERE c.status = 'missed'
         AND f.scheduled_departure >= $1
         AND f.scheduled_departure <= $2`,
      [fromDate.toISOString(), toDate.toISOString()]
    ),
    // Exclude is_cascade = TRUE so upstream delays are not double-counted across downstream legs
    dbClient.query(
      `SELECT dl.reason_code,
              COUNT(DISTINCT dl.flight_id)::int AS count,
              COALESCE(SUM(dl.delay_minutes), 0)::int AS total_minutes,
              ROUND(AVG(dl.delay_minutes)::numeric, 1)::float AS avg_minutes
       FROM delay_log dl
       JOIN flight f ON f.id = dl.flight_id
       WHERE dl.is_cascade = FALSE
         AND f.scheduled_departure >= $1
         AND f.scheduled_departure <= $2
       GROUP BY dl.reason_code
       ORDER BY count DESC, total_minutes DESC, dl.reason_code ASC`,
      [fromDate.toISOString(), toDate.toISOString()]
    ),
    dbClient.query(
      `SELECT id, scheduled_departure, estimated_departure, actual_departure
       FROM flight
       WHERE status <> 'cancelled'
         AND scheduled_departure >= $1
         AND scheduled_departure < $2
         AND scheduled_departure <= $3`,
      [prevFrom.toISOString(), prevTo.toISOString(), now.toISOString()]
    ),
    dbClient.query(
      `SELECT COUNT(*)::int AS count
       FROM flight
       WHERE status = 'cancelled'
         AND scheduled_departure >= $1
         AND scheduled_departure < $2`,
      [prevFrom.toISOString(), prevTo.toISOString()]
    ),
    dbClient.query(
      `SELECT COUNT(*)::int AS count
       FROM connection c
       JOIN flight f ON f.id = c.outbound_flight_id
       WHERE c.status = 'missed'
         AND f.scheduled_departure >= $1
         AND f.scheduled_departure < $2`,
      [prevFrom.toISOString(), prevTo.toISOString()]
    ),
  ]);

  const currentKpis = computePeriodKpis({
    evaluatedFlights: evalCurrRes.rows,
    cancellations: cancelCurrRes.rows.length,
    missedConnections: missedCurrRes.rows[0]?.count ?? 0,
  });

  const previousKpis = computePeriodKpis({
    evaluatedFlights: evalPrevRes.rows,
    cancellations: cancelPrevRes.rows[0]?.count ?? 0,
    missedConnections: missedPrevRes.rows[0]?.count ?? 0,
  });

  const hasData =
    currentKpis.total_flights > 0 ||
    currentKpis.cancellations > 0 ||
    currentKpis.missed_connections > 0 ||
    reasonsRes.rows.length > 0;

  const days = Math.max(1, Math.round(spanMs / 86_400_000));

  return {
    has_data: hasData,
    timezone: ANALYTICS_TIMEZONE,
    on_time_threshold_minutes: ON_TIME_THRESHOLD_MINUTES,
    range: {
      from: fromDate.toISOString(),
      to: toDate.toISOString(),
      days,
    },
    kpis: currentKpis,
    comparison: computePeriodComparison(currentKpis, previousKpis, {
      from: prevFrom.toISOString(),
      to: prevTo.toISOString(),
    }),
    delays_by_reason: reasonsRes.rows,
    daily_delay_trend: buildDailyDelayTrend(evalCurrRes.rows, cancelCurrRes.rows),
  };
}

/**
 * Query terminal congestion for an airport over the next `hours`.
 * Departures use gate.terminal (falling back to 'Unassigned'); arrivals use 'Unassigned'.
 */
export async function getTerminalCongestion({ airport, hours, dbClient = pool }) {
  const start = new Date();
  start.setUTCMinutes(0, 0, 0);
  const end = new Date(start.getTime() + hours * 3600_000);

  const [depRes, arrRes, termRes] = await Promise.all([
    dbClient.query(
      `SELECT COALESCE(g.terminal, 'Unassigned') AS terminal,
              date_trunc('hour', COALESCE(f.estimated_departure, f.scheduled_departure) AT TIME ZONE 'UTC') AS hour_utc,
              COUNT(*)::int AS departures
       FROM flight f
       LEFT JOIN gate g ON g.id = f.gate_id
       WHERE f.origin_id = $1
         AND f.status <> 'cancelled'
         AND COALESCE(f.estimated_departure, f.scheduled_departure) >= $2
         AND COALESCE(f.estimated_departure, f.scheduled_departure) < $3
       GROUP BY 1, 2`,
      [airport.id, start.toISOString(), end.toISOString()]
    ),
    dbClient.query(
      `SELECT 'Unassigned'::text AS terminal,
              date_trunc('hour', COALESCE(f.estimated_arrival, f.scheduled_arrival) AT TIME ZONE 'UTC') AS hour_utc,
              COUNT(*)::int AS arrivals
       FROM flight f
       WHERE f.dest_id = $1
         AND f.status <> 'cancelled'
         AND COALESCE(f.estimated_arrival, f.scheduled_arrival) >= $2
         AND COALESCE(f.estimated_arrival, f.scheduled_arrival) < $3
       GROUP BY 1, 2`,
      [airport.id, start.toISOString(), end.toISOString()]
    ),
    dbClient.query(
      `SELECT DISTINCT COALESCE(terminal, 'Unassigned') AS terminal
       FROM gate
       WHERE airport_id = $1`,
      [airport.id]
    ),
  ]);

  const terminalSet = new Set(termRes.rows.map((r) => r.terminal));
  for (const r of depRes.rows) terminalSet.add(r.terminal);
  if (arrRes.rows.length > 0 || terminalSet.size === 0) terminalSet.add('Unassigned');

  const countsMap = new Map();
  for (const r of depRes.rows) {
    const hourIso = new Date(r.hour_utc).toISOString();
    const key = `${r.terminal}|${hourIso}`;
    const prev = countsMap.get(key) || { departures: 0, arrivals: 0 };
    countsMap.set(key, { ...prev, departures: prev.departures + r.departures });
  }
  for (const r of arrRes.rows) {
    const hourIso = new Date(r.hour_utc).toISOString();
    const key = `${r.terminal}|${hourIso}`;
    const prev = countsMap.get(key) || { departures: 0, arrivals: 0 };
    countsMap.set(key, { ...prev, arrivals: prev.arrivals + r.arrivals });
  }

  const terminals = Array.from(terminalSet).sort((a, b) => {
    if (a === 'Unassigned') return 1;
    if (b === 'Unassigned') return -1;
    return a.localeCompare(b);
  });

  const buckets = [];
  for (let i = 0; i < hours; i += 1) {
    const hourIso = new Date(start.getTime() + i * 3600_000).toISOString();
    for (const terminal of terminals) {
      const counts = countsMap.get(`${terminal}|${hourIso}`) || { departures: 0, arrivals: 0 };
      const totalMovements = counts.departures + counts.arrivals;
      buckets.push({
        terminal,
        hour: hourIso,
        departures: counts.departures,
        arrivals: counts.arrivals,
        total_movements: totalMovements,
        level: classifyCongestionLevel(totalMovements),
      });
    }
  }

  return {
    airport: {
      id: airport.id,
      code: airport.code,
      name: airport.name,
      city: airport.city ?? null,
    },
    hours,
    thresholds: {
      low_max: CONGESTION_THRESHOLDS.LOW_MAX,
      medium_max: CONGESTION_THRESHOLDS.MEDIUM_MAX,
    },
    buckets,
  };
}

/**
 * Predict delay risk for upcoming non-cancelled, non-departed departures within `hours`.
 * Sorted by risk_percent descending (tie-broken by scheduled_departure ascending), then sliced to `limit`.
 */
export async function getDelayRiskPredictions({
  hours = PREDICTION_DEFAULT_HOURS,
  limit = PREDICTION_DEFAULT_LIMIT,
  dbClient = pool,
} = {}) {
  const now = new Date();
  const windowEnd = new Date(now.getTime() + hours * 3600_000);
  const { rows: upcomingFlights } = await dbClient.query(
    `SELECT f.id, f.flight_number, f.tail_number, f.origin_id, f.dest_id,
            f.scheduled_departure, f.estimated_departure, f.status,
            o.code AS origin_code, d.code AS dest_code
     FROM flight f
     JOIN airport o ON o.id = f.origin_id
     JOIN airport d ON d.id = f.dest_id
     WHERE f.status NOT IN ('cancelled', 'departed', 'in_air', 'landed', 'diverted')
       AND COALESCE(f.estimated_departure, f.scheduled_departure) >= $1
       AND COALESCE(f.estimated_departure, f.scheduled_departure) <= $2
     ORDER BY f.scheduled_departure ASC`,
    [now.toISOString(), windowEnd.toISOString()]
  );

  const predictions = [];
  for (const flight of upcomingFlights) {
    let inboundDelayMinutes = null;
    if (flight.tail_number) {
      const { rows: inboundRows } = await dbClient.query(
        `SELECT scheduled_arrival, estimated_arrival, actual_arrival
         FROM flight
         WHERE id <> $1
           AND tail_number = $2
           AND dest_id = $3
           AND status <> 'cancelled'
           AND scheduled_arrival < $4
         ORDER BY scheduled_arrival DESC
         LIMIT 1`,
        [flight.id, flight.tail_number, flight.origin_id, flight.scheduled_departure]
      );
      if (inboundRows.length > 0) {
        inboundDelayMinutes = computeArrivalDelayMinutes(inboundRows[0]);
      }
    }

    const airlinePrefix = (flight.flight_number || '').split('-')[0] || '';
    const depHourUtc = new Date(flight.scheduled_departure).getUTCHours();
    const { rows: histRows } = await dbClient.query(
      `SELECT COUNT(*)::int AS sample_size,
              COUNT(*) FILTER (
                WHERE EXTRACT(EPOCH FROM (COALESCE(actual_departure, estimated_departure, scheduled_departure) - scheduled_departure)) / 60.0 > $5
              )::int AS delayed_count
       FROM flight
       WHERE id <> $1
         AND status <> 'cancelled'
         AND scheduled_departure < $2
         AND (
           (origin_id = $3 AND dest_id = $4)
           OR (SPLIT_PART(flight_number, '-', 1) = $6 AND EXTRACT(HOUR FROM scheduled_departure AT TIME ZONE 'UTC') = $7)
         )`,
      [
        flight.id,
        now.toISOString(),
        flight.origin_id,
        flight.dest_id,
        ON_TIME_THRESHOLD_MINUTES,
        airlinePrefix,
        depHourUtc,
      ]
    );

    const { rows: turnaroundRows } = await dbClient.query(
      `SELECT COUNT(*)::int AS total_steps,
              COUNT(*) FILTER (WHERE status IN ('done', 'skipped'))::int AS completed_steps
       FROM turnaround_checklist
       WHERE flight_id = $1`,
      [flight.id]
    );

    const risk = computeDelayRisk({
      inboundDelayMinutes,
      historicalSampleSize: histRows[0]?.sample_size ?? 0,
      historicalDelayedCount: histRows[0]?.delayed_count ?? 0,
      turnaroundTotalSteps: turnaroundRows[0]?.total_steps ?? 0,
      turnaroundCompletedSteps: turnaroundRows[0]?.completed_steps ?? 0,
    });

    predictions.push({
      flight_id: flight.id,
      flight_number: flight.flight_number,
      tail_number: flight.tail_number ?? null,
      origin_code: flight.origin_code,
      dest_code: flight.dest_code,
      scheduled_departure: new Date(flight.scheduled_departure).toISOString(),
      status: flight.status,
      ...risk,
    });
  }

  predictions.sort(
    (a, b) =>
      b.risk_percent - a.risk_percent ||
      new Date(a.scheduled_departure).getTime() - new Date(b.scheduled_departure).getTime()
  );

  return {
    estimated: true,
    hours,
    limit,
    weights: {
      inbound_delay: DELAY_RISK_WEIGHTS.INBOUND_DELAY,
      historical_rate: DELAY_RISK_WEIGHTS.HISTORICAL_RATE,
      turnaround_incomplete: DELAY_RISK_WEIGHTS.TURNAROUND_INCOMPLETE,
    },
    thresholds: {
      low_max: DELAY_RISK_LEVEL_THRESHOLDS.LOW_MAX,
      medium_max: DELAY_RISK_LEVEL_THRESHOLDS.MEDIUM_MAX,
      historical_min_sample: HISTORICAL_DELAY_MIN_SAMPLE,
    },
    predictions: predictions.slice(0, limit),
  };
}
