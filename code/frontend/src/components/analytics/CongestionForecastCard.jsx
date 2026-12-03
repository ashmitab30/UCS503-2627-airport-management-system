import AirportSelect from '../common/AirportSelect.jsx';
import { groupCongestionByTerminal } from '../../utils/analyticsHelpers.js';
import { formatTime } from '../../utils/format.js';

const HOUR_OPTIONS = [3, 6, 12];

function getHeatCellClasses(level) {
  if (level === 'high') return 'bg-error-container text-on-error-container font-bold';
  if (level === 'medium') return 'bg-warn-bg text-warn-text font-semibold';
  return 'bg-success-bg text-success-text font-semibold';
}

export default function CongestionForecastCard({
  airports = [],
  airportCode = '',
  onAirportChange,
  hours = 6,
  onHoursChange,
  data,
  loading = false,
  error = null,
  onRetry,
}) {
  const { hours: hourCols, rows } = groupCongestionByTerminal(data?.buckets || []);
  const lowMax = data?.thresholds?.low_max ?? 3;
  const mediumMax = data?.thresholds?.medium_max ?? 6;
  const hasAnyMovements = rows.some((row) =>
    row.buckets.some((b) => b && (b.total_movements ?? 0) > 0)
  );

  return (
    <div
      className="bg-surface-container-lowest p-space-lg rounded-card shadow-card flex flex-col gap-space-lg min-w-0"
      role="region"
      aria-label="Terminal congestion forecast"
    >
      <div>
        <div className="flex items-start justify-between gap-space-sm flex-wrap">
          <div className="flex flex-col">
            <h2 className="font-headline-sm text-headline-sm text-on-surface m-0">
              Terminal congestion forecast
            </h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5 mb-0">
              Hourly movement density for the next {hours} hours
            </p>
          </div>
          <span className="inline-flex items-center gap-1 bg-surface-container px-2.5 py-1 rounded-full text-on-surface-variant font-label-sm text-label-sm shrink-0">
            <span className="material-symbols-outlined text-[14px]">history</span>
            Estimated from historical data
          </span>
        </div>

        {/* Airport & Hours Selectors */}
        <div className="mt-space-md flex flex-wrap items-center gap-3">
          <div className="w-full sm:w-64 min-w-0">
            <AirportSelect
              id="congestion-airport-select"
              label="Airport"
              value={airportCode}
              onChange={(val) => onAirportChange(val)}
              valueKey="code"
              airports={airports}
              clearable={false}
              placeholder="Select airport..."
            />
          </div>

          <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-full shrink-0" role="group" aria-label="Forecast hours">
            {HOUR_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                aria-pressed={hours === opt}
                onClick={() => onHoursChange(opt)}
                className={`px-3 py-1.5 rounded-full text-xs font-label-md border-0 cursor-pointer transition-colors ${
                  hours === opt
                    ? 'bg-primary-container text-on-primary-container shadow-xs'
                    : 'bg-transparent text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                }`}
              >
                {opt}h
              </button>
            ))}
          </div>
        </div>

        {loading && (
          <div className="mt-space-lg flex flex-col gap-3" aria-label="Loading terminal congestion">
            <div className="h-9 rounded-2xl bg-surface-low animate-pulse" />
            <div className="h-9 rounded-2xl bg-surface-low animate-pulse" />
            <div className="h-9 rounded-2xl bg-surface-low animate-pulse" />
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

        {!loading && !error && rows.length === 0 && (
          <div className="mt-space-lg p-6 rounded-2xl bg-surface-low text-center text-body-sm text-on-surface-variant">
            No terminal congestion data available for this airport.
          </div>
        )}

        {!loading && !error && rows.length > 0 && (
          <div className="mt-space-lg overflow-x-auto">
            <div className="min-w-[340px] flex flex-col gap-space-sm">
              {/* Hour header */}
              <div className="flex items-center gap-space-sm">
                <div className="w-24 shrink-0" />
                <div className="flex-1 grid grid-flow-col auto-cols-fr gap-1.5 text-center font-telemetry text-xs text-on-surface-variant">
                  {hourCols.map((h) => (
                    <span key={h}>{formatTime(h)}</span>
                  ))}
                </div>
              </div>

              {/* Terminal rows */}
              {rows.map((row) => (
                <div key={row.terminal} className="flex items-center gap-space-sm">
                  <div className="w-24 shrink-0 flex flex-col min-w-0">
                    <span className="font-label-md text-label-md text-on-surface font-bold truncate">
                      {row.terminal}
                    </span>
                  </div>
                  <div className="flex-1 grid grid-flow-col auto-cols-fr gap-1.5 h-9">
                    {row.buckets.map((bucket, idx) => {
                      if (!bucket) {
                        return (
                          <div
                            key={idx}
                            className="rounded-2xl bg-surface-low flex items-center justify-center text-xs text-outline"
                          >
                            —
                          </div>
                        );
                      }
                      const hourLabel = formatTime(bucket.hour);
                      const cellLabel = `${row.terminal} at ${hourLabel}: ${bucket.total_movements} movements (${bucket.level})`;
                      const tooltip = `${hourLabel} · ${bucket.level.toUpperCase()} (${bucket.departures} dep, ${bucket.arrivals} arr)`;
                      return (
                        <div
                          key={bucket.hour}
                          title={tooltip}
                          aria-label={cellLabel}
                          className={`rounded-2xl flex items-center justify-center font-label-sm text-label-sm tabular-nums ${getHeatCellClasses(bucket.level)}`}
                        >
                          {bucket.total_movements}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            {!hasAnyMovements && (
              <p className="mt-space-sm mb-0 font-body-sm text-body-sm text-on-surface-variant">
                No scheduled movements in the next {hours} hours.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="pt-space-xs flex flex-col gap-2">
        <div className="flex items-center gap-space-md flex-wrap">
          <span className="flex items-center gap-1.5 font-label-sm text-label-sm text-success-text">
            <span className="w-2.5 h-2.5 rounded-full bg-success" />
            Low (0–{lowMax})
          </span>
          <span className="flex items-center gap-1.5 font-label-sm text-label-sm text-warn-text">
            <span className="w-2.5 h-2.5 rounded-full bg-warn" />
            Medium ({lowMax + 1}–{mediumMax})
          </span>
          <span className="flex items-center gap-1.5 font-label-sm text-label-sm text-on-error-container">
            <span className="w-2.5 h-2.5 rounded-full bg-error" />
            High (&gt;{mediumMax} moves/hr)
          </span>
        </div>
        <p className="font-body-sm text-body-sm text-on-surface-variant m-0">
          Terminal figures cover departures; arrivals at this airport appear under &ldquo;Unassigned&rdquo;.
        </p>
      </div>
    </div>
  );
}
