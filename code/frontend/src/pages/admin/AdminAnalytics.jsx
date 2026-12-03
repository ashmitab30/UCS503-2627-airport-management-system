import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiFetch } from '../../api/client.js';
import { fetchAirportsOnce } from '../../components/common/AirportSelect.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import DelayReasonChart from '../../components/analytics/DelayReasonChart.jsx';
import DelayTrendChart from '../../components/analytics/DelayTrendChart.jsx';
import CongestionForecastCard from '../../components/analytics/CongestionForecastCard.jsx';
import DelayRiskTableCard from '../../components/analytics/DelayRiskTableCard.jsx';
import {
  ANALYTICS_PRESETS,
  DEFAULT_ANALYTICS_TIMEZONE,
  computePresetDateRange,
  formatDeltaBadge,
  formatResolvedRange,
} from '../../utils/analyticsHelpers.js';

function getDeltaPillClasses(tone) {
  if (tone === 'good') return 'bg-success-bg text-success-text';
  if (tone === 'bad') return 'bg-error-container text-on-error-container';
  if (tone === 'neutral') return 'bg-surface-container text-on-surface-variant';
  return 'bg-surface-container-low text-on-surface-variant';
}

function KpiTile({ label, value, unit, deltaInfo, footnote }) {
  return (
    <div className="bg-surface-container-lowest p-space-lg rounded-card shadow-card flex flex-col justify-between min-w-0">
      <div className="flex flex-col items-start min-w-0">
        <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider break-words">
          {label}
        </span>
        <span className="font-headline-lg text-headline-lg text-on-surface mt-space-xs tabular-nums">
          {value}
          {unit && value !== '—' && (
            <span className="font-body-md text-body-md text-on-surface-variant ml-1 font-normal">
              {unit}
            </span>
          )}
        </span>
        <span
          title={!deltaInfo.hasValue ? 'No earlier period available to compare' : undefined}
          className={`mt-space-xs inline-flex items-center gap-0.5 px-2.5 py-1 rounded-full font-label-sm text-label-sm font-semibold max-w-full tabular-nums ${getDeltaPillClasses(deltaInfo.tone)}`}
        >
          {deltaInfo.direction === 'up' && (
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              arrow_upward
            </span>
          )}
          {deltaInfo.direction === 'down' && (
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              arrow_downward
            </span>
          )}
          <span>{deltaInfo.text}</span>
        </span>
      </div>
      {footnote && (
        <div className="mt-space-md pt-space-xs text-on-surface-variant font-body-sm text-body-sm tabular-nums">
          {footnote}
        </div>
      )}
    </div>
  );
}

export default function AdminAnalytics() {
  const { token } = useAuth();

  const [presetDays, setPresetDays] = useState(14);
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState(null);

  const [airports, setAirports] = useState([]);
  const [selectedAirportCode, setSelectedAirportCode] = useState('');
  const [congestionHours, setCongestionHours] = useState(6);
  const [congestion, setCongestion] = useState(null);
  const [congestionLoading, setCongestionLoading] = useState(true);
  const [congestionError, setCongestionError] = useState(null);

  const [predictions, setPredictions] = useState(null);
  const [predictionsLoading, setPredictionsLoading] = useState(true);
  const [predictionsError, setPredictionsError] = useState(null);

  const loadSummary = useCallback(async () => {
    if (!token) return;
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const tz = summary?.timezone || DEFAULT_ANALYTICS_TIMEZONE;
      const { from, to } = computePresetDateRange(presetDays, tz);
      const params = new URLSearchParams({ from, to });
      const data = await apiFetch(`/analytics/summary?${params.toString()}`, { token });
      setSummary(data);
    } catch (err) {
      console.error('Failed to load analytics summary:', err);
      setSummaryError('Something went wrong loading analytics summary. Try again.');
    } finally {
      setSummaryLoading(false);
    }
  }, [token, presetDays]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  // Load airports for congestion selector
  useEffect(() => {
    let isMounted = true;
    fetchAirportsOnce()
      .then((list) => {
        if (!isMounted) return;
        const safeList = Array.isArray(list) ? list : [];
        setAirports(safeList);
        if (safeList.length > 0) {
          setSelectedAirportCode((prev) => prev || safeList[0].code);
        } else {
          setCongestionLoading(false);
        }
      })
      .catch((err) => {
        console.error('Failed to load airports for congestion:', err);
        if (isMounted) {
          setCongestionError('Something went wrong loading terminal congestion. Try again.');
          setCongestionLoading(false);
        }
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const loadCongestion = useCallback(async () => {
    if (!token || !selectedAirportCode) return;
    setCongestionLoading(true);
    setCongestionError(null);
    try {
      const params = new URLSearchParams({
        code: selectedAirportCode,
        hours: String(congestionHours),
      });
      const data = await apiFetch(`/analytics/congestion?${params.toString()}`, { token });
      setCongestion(data);
    } catch (err) {
      console.error('Failed to load terminal congestion:', err);
      setCongestionError('Something went wrong loading terminal congestion. Try again.');
    } finally {
      setCongestionLoading(false);
    }
  }, [token, selectedAirportCode, congestionHours]);

  useEffect(() => {
    loadCongestion();
  }, [loadCongestion]);

  const loadPredictions = useCallback(async () => {
    if (!token) return;
    setPredictionsLoading(true);
    setPredictionsError(null);
    try {
      const data = await apiFetch('/predictions/delay-risk', { token });
      setPredictions(data);
    } catch (err) {
      console.error('Failed to load delay risk predictions:', err);
      setPredictionsError('Something went wrong loading delay risk predictions. Try again.');
    } finally {
      setPredictionsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadPredictions();
  }, [loadPredictions]);

  const resolvedRangeText = summary?.range
    ? formatResolvedRange(summary.range, summary.timezone || DEFAULT_ANALYTICS_TIMEZONE)
    : '';

  const kpis = summary?.kpis;
  const comparison = summary?.comparison;

  return (
    <div className="flex flex-col gap-space-lg w-full min-w-0">
      {/* Page Header */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-md">
        <div className="flex flex-col gap-space-xs max-w-3xl min-w-0">
          <div className="flex items-center gap-space-xs text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
            <span>Operations</span>
            <span className="text-outline-variant font-body-sm">/</span>
            <span className="text-primary font-label-sm">Analytics &amp; Forecasting</span>
          </div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight m-0">
            Operations Analytics
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant max-w-2xl m-0">
            Flight schedule performance, delay attribution, terminal congestion forecasts, and departure delay risk.
          </p>
          {resolvedRangeText && (
            <p className="font-telemetry text-xs text-on-surface-variant m-0" data-testid="resolved-range">
              Window: {resolvedRangeText}
            </p>
          )}
        </div>

        {/* Date-Range Presets */}
        <div
          className="flex items-center gap-1 bg-surface-container-low p-1 rounded-full flex-wrap shrink-0"
          role="group"
          aria-label="Date range presets"
        >
          {ANALYTICS_PRESETS.map((preset) => (
            <button
              key={preset.days}
              type="button"
              aria-pressed={presetDays === preset.days}
              onClick={() => setPresetDays(preset.days)}
              className={`px-3.5 py-1.5 rounded-full font-label-md text-label-md border-0 cursor-pointer transition-colors ${
                presetDays === preset.days
                  ? 'bg-primary-container text-on-primary-container shadow-xs'
                  : 'bg-transparent text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </header>

      {/* Summary Section (KPIs + Delay Charts) */}
      {summaryLoading && (
        <div className="flex flex-col gap-space-lg" aria-label="Loading analytics summary">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-space-md">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-32 rounded-card bg-surface-container-lowest animate-pulse shadow-card" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-space-lg">
            <div className="h-72 rounded-card bg-surface-container-lowest animate-pulse shadow-card" />
            <div className="h-72 rounded-card bg-surface-container-lowest animate-pulse shadow-card" />
          </div>
        </div>
      )}

      {!summaryLoading && summaryError && (
        <div className="bg-surface-container-lowest p-space-lg rounded-card shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-sm font-medium text-on-error-container">{summaryError}</span>
          <button
            type="button"
            onClick={loadSummary}
            className="px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-semibold border-0 cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {!summaryLoading && !summaryError && summary && !summary.has_data && (
        <EmptyState
          icon="analytics"
          title="No flight data for this period"
          description="There are no recorded flights, cancellations, or delay logs in the selected window."
        />
      )}

      {!summaryLoading && !summaryError && summary && summary.has_data && (
        <>
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-space-md">
            <KpiTile
              label="On-time performance"
              value={kpis?.on_time_percent !== null && kpis?.on_time_percent !== undefined ? `${kpis.on_time_percent}%` : '—'}
              deltaInfo={formatDeltaBadge(comparison?.on_time_percent_delta, { higherIsBetter: true, unit: '%' })}
              footnote={`${kpis?.total_flights ?? 0} flights evaluated`}
            />
            <KpiTile
              label="Average delay"
              value={kpis?.avg_delay_minutes !== null && kpis?.avg_delay_minutes !== undefined ? kpis.avg_delay_minutes : '—'}
              unit="min"
              deltaInfo={formatDeltaBadge(comparison?.avg_delay_minutes_delta, { higherIsBetter: false, unit: ' min' })}
              footnote={`Threshold: ${summary.on_time_threshold_minutes ?? 15} min`}
            />
            <KpiTile
              label="Cancellations"
              value={kpis?.cancellations ?? 0}
              deltaInfo={formatDeltaBadge(comparison?.cancellations_delta, { higherIsBetter: false, unit: '' })}
              footnote="Cancelled departures in range"
            />
            <KpiTile
              label="Missed connections"
              value={kpis?.missed_connections ?? 0}
              deltaInfo={formatDeltaBadge(comparison?.missed_connections_delta, { higherIsBetter: false, unit: '' })}
              footnote="Outbound flights in range"
            />
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-2 gap-space-lg">
            <DelayReasonChart delaysByReason={summary.delays_by_reason} />
            <DelayTrendChart dailyDelayTrend={summary.daily_delay_trend} />
          </section>
        </>
      )}

      {/* Forecast & Prediction Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-space-lg">
        <CongestionForecastCard
          airports={airports}
          airportCode={selectedAirportCode}
          onAirportChange={setSelectedAirportCode}
          hours={congestionHours}
          onHoursChange={setCongestionHours}
          data={congestion}
          loading={congestionLoading}
          error={congestionError}
          onRetry={loadCongestion}
        />
        <DelayRiskTableCard
          data={predictions}
          loading={predictionsLoading}
          error={predictionsError}
          onRetry={loadPredictions}
        />
      </section>
    </div>
  );
}
