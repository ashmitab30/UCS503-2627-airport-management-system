export const DEFAULT_ANALYTICS_TIMEZONE = 'Asia/Kolkata';

export const ANALYTICS_PRESETS = [
  { days: 7, label: 'Last 7 days' },
  { days: 14, label: 'Last 14 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
];

export const DELAY_REASON_DEFINITIONS = [
  { code: 'WX', label: 'Weather' },
  { code: 'TECH', label: 'Technical' },
  { code: 'ATC', label: 'Air traffic control' },
  { code: 'LATE_INBOUND', label: 'Late inbound aircraft' },
  { code: 'GROUND', label: 'Ground handling' },
  { code: 'SEC', label: 'Security' },
  { code: 'CREW', label: 'Crew' },
];

/**
 * Format a Date as YYYY-MM-DD in the given IANA timezone.
 */
export function formatDateOnlyInTimezone(date, timeZone = DEFAULT_ANALYTICS_TIMEZONE) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(date));
}

/**
 * Compute date-only { from, to } YYYY-MM-DD bounds in the API timezone for a preset day count.
 */
export function computePresetDateRange(days, timeZone = DEFAULT_ANALYTICS_TIMEZONE, now = new Date()) {
  const safeDays = Math.max(1, Number(days) || 14);
  const to = formatDateOnlyInTimezone(now, timeZone);
  const [y, m, d] = to.split('-').map(Number);
  const fromUtc = new Date(Date.UTC(y, m - 1, d - (safeDays - 1)));
  const from = fromUtc.toISOString().slice(0, 10);
  return { from, to };
}

/**
 * Format a UTC ISO timestamp as a short calendar date in the API timezone.
 */
export function formatShortDateInTimezone(iso, timeZone = DEFAULT_ANALYTICS_TIMEZONE) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

/**
 * Format a YYYY-MM-DD string as "01 Oct" without browser timezone shift.
 */
export function formatTrendDayLabel(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
  }).format(utc);
}

/**
 * Format the resolved API range for display in the header.
 */
export function formatResolvedRange(range, timeZone = DEFAULT_ANALYTICS_TIMEZONE) {
  if (!range?.from || !range?.to) return '';
  const fromLabel = formatShortDateInTimezone(range.from, timeZone);
  const toLabel = formatShortDateInTimezone(range.to, timeZone);
  const daysPart = range.days ? `${range.days} days` : '';
  return daysPart ? `${fromLabel} – ${toLabel} (${daysPart}, ${timeZone})` : `${fromLabel} – ${toLabel}`;
}

/**
 * Format a period-over-period delta badge with direction and semantic tone.
 */
export function formatDeltaBadge(delta, { higherIsBetter = true, unit = '' } = {}) {
  if (delta === null || delta === undefined || Number.isNaN(Number(delta))) {
    return {
      hasValue: false,
      text: 'No comparison data',
      direction: null,
      tone: 'none',
    };
  }

  const num = Number(delta);
  if (num === 0) {
    return {
      hasValue: true,
      text: `0${unit} vs prev`,
      direction: 'flat',
      tone: 'neutral',
    };
  }

  const isPositive = num > 0;
  const sign = isPositive ? '+' : '';
  const direction = isPositive ? 'up' : 'down';
  const isGood = higherIsBetter ? isPositive : !isPositive;

  return {
    hasValue: true,
    text: `${sign}${num}${unit}`,
    direction,
    tone: isGood ? 'good' : 'bad',
  };
}

/**
 * Merge API delays_by_reason rows with all 7 canonical delay reasons so every reason appears.
 */
export function normalizeDelaysByReason(rows = []) {
  const byCode = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row?.reason_code) {
      byCode.set(row.reason_code, row);
    }
  }

  const knownCodes = new Set(DELAY_REASON_DEFINITIONS.map((d) => d.code));
  const merged = DELAY_REASON_DEFINITIONS.map((def) => {
    const match = byCode.get(def.code);
    return {
      reason_code: def.code,
      label: def.label,
      count: match?.count ?? 0,
      total_minutes: match?.total_minutes ?? 0,
      avg_minutes: match?.avg_minutes ?? 0,
    };
  });

  // Preserve any unexpected reason codes returned by the API
  for (const [code, row] of byCode.entries()) {
    if (!knownCodes.has(code)) {
      merged.push({
        reason_code: code,
        label: code,
        count: row?.count ?? 0,
        total_minutes: row?.total_minutes ?? 0,
        avg_minutes: row?.avg_minutes ?? 0,
      });
    }
  }

  return merged;
}

/**
 * Group flat congestion buckets into { hours, rows } by terminal.
 */
export function groupCongestionByTerminal(buckets = []) {
  const hourSet = new Set();
  const terminalMap = new Map();

  for (const b of Array.isArray(buckets) ? buckets : []) {
    hourSet.add(b.hour);
    if (!terminalMap.has(b.terminal)) {
      terminalMap.set(b.terminal, new Map());
    }
    terminalMap.get(b.terminal).set(b.hour, b);
  }

  const hours = Array.from(hourSet).sort((a, b) => new Date(a) - new Date(b));
  const terminals = Array.from(terminalMap.keys()).sort((a, b) => {
    if (a === 'Unassigned') return 1;
    if (b === 'Unassigned') return -1;
    return a.localeCompare(b);
  });

  const rows = terminals.map((terminal) => ({
    terminal,
    buckets: hours.map((h) => terminalMap.get(terminal).get(h) || null),
  }));

  return { hours, rows };
}

/**
 * Return the factor with the largest contribution from a prediction's factors array.
 */
export function getMainRiskFactor(factors = []) {
  if (!Array.isArray(factors) || factors.length === 0) return null;
  let best = factors[0];
  for (let i = 1; i < factors.length; i += 1) {
    if ((factors[i]?.contribution ?? 0) > (best?.contribution ?? 0)) {
      best = factors[i];
    }
  }
  return best;
}

/**
 * Format a risk factor value for display, suppressing numbers when insufficient_history is true.
 */
export function formatFactorValue(factor) {
  if (!factor) return '—';
  if (factor.insufficient_history) return 'Not enough history';
  if (factor.value === null || factor.value === undefined) return 'No data';
  if (factor.unit === 'minutes') return `${factor.value} min`;
  if (factor.unit === 'ratio') return `${Math.round(Number(factor.value) * 100)}%`;
  return String(factor.value);
}
