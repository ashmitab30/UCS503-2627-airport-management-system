import { Fragment, useState } from 'react';
import { formatTime } from '../../utils/format.js';
import { formatFactorValue, getMainRiskFactor } from '../../utils/analyticsHelpers.js';

function getRiskPillClasses(level) {
  if (level === 'high') return 'bg-error-container text-on-error-container';
  if (level === 'medium') return 'bg-warn-bg text-warn-text';
  return 'bg-success-bg text-success-text';
}

function getRiskLevelLabel(level) {
  if (level === 'high') return 'High';
  if (level === 'medium') return 'Medium';
  return 'Low';
}

export default function DelayRiskTableCard({
  data,
  loading = false,
  error = null,
  onRetry,
}) {
  const [expandedFlightId, setExpandedFlightId] = useState(null);
  const predictions = data?.predictions || [];

  function toggleRow(flightId) {
    setExpandedFlightId((prev) => (prev === flightId ? null : flightId));
  }

  return (
    <div
      className="bg-surface-container-lowest p-space-lg rounded-card shadow-card flex flex-col justify-between min-w-0"
      role="region"
      aria-label="Delay risk, next departures"
    >
      <div>
        <div className="flex items-start justify-between gap-space-sm flex-wrap">
          <div className="flex flex-col">
            <h2 className="font-headline-sm text-headline-sm text-on-surface m-0">
              Delay risk, next departures
            </h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5 mb-0">
              Upcoming departures ranked by predicted delay risk
            </p>
          </div>
          <span className="inline-flex items-center gap-1 bg-surface-container px-2.5 py-1 rounded-full text-on-surface-variant font-label-sm text-label-sm shrink-0">
            <span className="material-symbols-outlined text-[14px]">history</span>
            Estimated from historical data
          </span>
        </div>

        {loading && (
          <div className="mt-space-lg flex flex-col gap-3" aria-label="Loading delay risk predictions">
            <div className="h-10 rounded-2xl bg-surface-low animate-pulse" />
            <div className="h-10 rounded-2xl bg-surface-low animate-pulse" />
            <div className="h-10 rounded-2xl bg-surface-low animate-pulse" />
          </div>
        )}

        {!loading && error && (
          <div className="mt-space-lg p-4 rounded-2xl bg-error-container/50 text-on-error-container flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-sm font-medium">{error}</span>
            <button
              type="button"
              onClick={onRetry}
              className="px-4 py-1.5 rounded-full bg-error text-on-error text-xs font-semibold border-0 cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && predictions.length === 0 && (
          <div className="mt-space-lg p-6 rounded-2xl bg-surface-low text-center text-body-sm text-on-surface-variant">
            No upcoming departures in the prediction window.
          </div>
        )}

        {!loading && !error && predictions.length > 0 && (
          <div className="mt-space-md overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
                  <th className="pb-3 pr-2 font-semibold">Flight</th>
                  <th className="pb-3 pr-2 font-semibold">Route</th>
                  <th className="pb-3 px-2 font-semibold text-center">Risk</th>
                  <th className="pb-3 pl-2 font-semibold">Main factor</th>
                  <th className="pb-3 pl-2 font-semibold text-right">Details</th>
                </tr>
              </thead>
              <tbody>
                {predictions.map((row) => {
                  const mainFactor = getMainRiskFactor(row.factors);
                  const isExpanded = expandedFlightId === row.flight_id;
                  const mainFactorText = mainFactor
                    ? mainFactor.insufficient_history
                      ? `${mainFactor.label} (Not enough history)`
                      : `${mainFactor.label} (${formatFactorValue(mainFactor)})`
                    : '—';

                  return (
                    <Fragment key={row.flight_id}>
                      <tr className="hover:bg-surface-container-low transition-colors border-t border-outline-variant/30">
                        <td className="py-2.5 pr-2">
                          <div className="flex flex-col">
                            <span className="font-label-md text-label-md font-bold text-on-surface">
                              {row.flight_number}
                            </span>
                            <span className="font-telemetry text-xs text-outline tabular-nums">
                              {formatTime(row.scheduled_departure)}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 pr-2">
                          <div className="flex items-center gap-1 font-iata-code-sm text-sm text-on-surface whitespace-nowrap">
                            <span>{row.origin_code}</span>
                            <span className="material-symbols-outlined text-outline text-[14px]">arrow_forward</span>
                            <span>{row.dest_code}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-label-sm text-label-sm font-bold whitespace-nowrap tabular-nums ${getRiskPillClasses(row.risk_level)}`}
                          >
                            {row.risk_percent}% {getRiskLevelLabel(row.risk_level)}
                          </span>
                        </td>
                        <td className="py-2.5 pl-2">
                          <span className="font-body-sm text-body-sm text-on-surface-variant">
                            {mainFactorText}
                          </span>
                        </td>
                        <td className="py-2.5 pl-2 text-right">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-label={`Toggle risk factors for ${row.flight_number}`}
                            onClick={() => toggleRow(row.flight_id)}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-surface-low hover:bg-surface-container-high text-on-surface-variant border-0 cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[18px]">
                              {isExpanded ? 'expand_less' : 'expand_more'}
                            </span>
                          </button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-surface-low/70">
                          <td colSpan={5} className="px-3 py-3">
                            <div className="flex flex-col gap-2">
                              <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                                Risk factor breakdown
                              </span>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                {(row.factors || []).map((factor) => (
                                  <div
                                    key={factor.key}
                                    className="bg-surface-container-lowest rounded-xl p-2.5 flex flex-col gap-0.5"
                                  >
                                    <span className="font-label-sm text-label-sm text-on-surface-variant">
                                      {factor.label}
                                    </span>
                                    <span className="font-label-md text-label-md text-on-surface font-semibold tabular-nums">
                                      {formatFactorValue(factor)}
                                    </span>
                                    {!factor.insufficient_history && (
                                      <span className="font-body-sm text-xs text-outline tabular-nums">
                                        Contribution: +{factor.contribution} pts
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
