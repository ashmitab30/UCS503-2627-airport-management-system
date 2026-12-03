function formatDepartureTime(isoStr) {
  if (!isoStr) return null;
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function GateTelemetryCard({
  flight,
  boardedCount = 0,
  totalCount = 0,
}) {
  if (!flight) return null;

  const originCode = flight.origin_code || '---';
  const destCode = flight.dest_code || '---';
  const originLabel = flight.origin_name
    ? `${flight.origin_name} (${originCode})`
    : originCode;
  const destLabel = flight.dest_name
    ? `${flight.dest_name} (${destCode})`
    : destCode;

  const stdFormatted = formatDepartureTime(flight.scheduled_departure);
  const etdFormatted = formatDepartureTime(flight.estimated_departure);
  const pct = totalCount > 0 ? Math.min(100, Math.round((boardedCount / totalCount) * 100)) : 0;

  return (
    <div className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-[0_12px_36px_-6px_rgba(0,102,255,0.08)] relative overflow-hidden">
      <div
        className="absolute -right-24 -top-24 w-80 h-80 rounded-full bg-primary-container/10 blur-3xl pointer-events-none"
        aria-hidden="true"
      />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-center relative z-10">
        {/* Flight Identity & Badges */}
        <div className="lg:col-span-4 space-y-space-xs min-w-0">
          <div className="flex items-center gap-space-sm flex-wrap">
            <span className="font-iata-code text-iata-code text-on-surface tracking-tight">
              {flight.flight_number}
            </span>
            {flight.status && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-high text-primary font-label-md text-label-md font-bold capitalize">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse" aria-hidden="true" />
                {String(flight.status).replace(/_/g, ' ')}
              </span>
            )}
          </div>
          <div className="font-body-md text-body-md text-on-surface-variant">
            {originLabel} &rarr; {destLabel}
          </div>
          {(stdFormatted || etdFormatted) && (
            <div className="flex items-center gap-space-md flex-wrap pt-1 font-telemetry text-telemetry text-outline">
              {stdFormatted && (
                <span>
                  STD: <strong className="text-on-surface font-bold">{stdFormatted}</strong>
                </span>
              )}
              {stdFormatted && etdFormatted && <span aria-hidden="true">&bull;</span>}
              {etdFormatted && (
                <span>
                  ETD: <strong className="text-primary font-bold">{etdFormatted}</strong>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Departure Timeline Arc Representation */}
        <div className="lg:col-span-4 flex flex-col items-center justify-center py-3 px-space-md bg-surface-container-low/70 rounded-2xl">
          <div className="flex items-center justify-between w-full max-w-xs font-iata-code-sm text-iata-code-sm text-on-surface">
            <span>{originCode}</span>
            <div className="flex-1 mx-3 flex items-center relative">
              <div className="w-full h-0.5 bg-surface-variant" />
              <div className="absolute inset-0 flex items-center justify-center">
                <span
                  className="material-symbols-outlined text-primary text-[20px] bg-surface-container-low px-1 rotate-90"
                  aria-hidden="true"
                >
                  flight
                </span>
              </div>
            </div>
            <span>{destCode}</span>
          </div>
          {flight.gate_code && (
            <div className="flex justify-center w-full max-w-xs mt-1 font-label-sm text-label-sm text-outline">
              <span>Gate {flight.gate_code}</span>
            </div>
          )}
        </div>

        {/* Radial Boarding Telemetry Ring & Counter */}
        <div className="lg:col-span-4 flex items-center justify-between lg:justify-end gap-space-lg">
          <div className="lg:text-right">
            <div className="font-headline-lg text-headline-lg text-primary font-extrabold leading-none tabular-nums">
              {boardedCount} / {totalCount}
            </div>
            <div className="font-label-md text-label-md text-on-surface font-semibold mt-1">
              Passengers Boarded ({pct}%)
            </div>
          </div>
          <div className="relative w-20 h-20 shrink-0 flex items-center justify-center" aria-hidden="true">
            <svg className="w-20 h-20 -rotate-90 transform" viewBox="0 0 36 36">
              <path
                className="text-surface-container-high"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                fill="none"
                stroke="currentColor"
                strokeWidth="3.5"
              />
              <path
                className="text-primary-container transition-all duration-700 ease-out"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                fill="none"
                stroke="currentColor"
                strokeDasharray={`${pct}, 100`}
                strokeLinecap="round"
                strokeWidth="3.5"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center font-label-md text-label-md font-bold text-on-surface tabular-nums">
              {pct}%
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
