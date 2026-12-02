import { formatINR } from '../../utils/format.js';

function getAvailabilityMeta(lot) {
  const total = Number(lot.total_slots) || 0;
  const free = Number(lot.free_slots) || 0;
  const pct = total > 0 ? Math.round((free / total) * 100) : 0;

  if (free === 0) {
    return {
      isFull: true,
      pct: 0,
      statusLabel: 'No Slots',
      statusTextClass: 'text-error',
      barClass: 'bg-outline',
      dotClass: 'bg-error',
    };
  }
  if (pct < 20) {
    return {
      isFull: false,
      pct,
      statusLabel: 'Low availability',
      statusTextClass: 'text-warn-text',
      barClass: 'bg-warn',
      dotClass: 'bg-warn',
    };
  }
  return {
    isFull: false,
    pct,
    statusLabel: 'Available',
    statusTextClass: 'text-success-text',
    barClass: 'bg-success',
    dotClass: 'bg-success',
  };
}

export default function ParkingZoneGrid({
  lots,
  selectedLotId,
  onSelectLot,
  loading,
}) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-label="Loading parking zones">
        {[0, 1].map((idx) => (
          <div
            key={idx}
            className="p-4 rounded-xl bg-surface-low animate-pulse flex flex-col gap-4"
          >
            <div className="h-5 w-2/3 rounded bg-surface-container" />
            <div className="h-6 w-1/3 rounded bg-surface-container" />
            <div className="h-2 w-full rounded-full bg-surface-container" />
          </div>
        ))}
      </div>
    );
  }

  if (!lots || lots.length === 0) {
    return (
      <div className="p-6 rounded-xl bg-surface-low text-center text-sm text-on-surface-variant">
        No parking lots found for this airport.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-4">
      {lots.map((lot) => {
        const meta = getAvailabilityMeta(lot);
        const isSelected = String(lot.id) === String(selectedLotId) && !meta.isFull;

        return (
          <button
            key={lot.id}
            type="button"
            disabled={meta.isFull}
            onClick={() => onSelectLot(lot)}
            aria-pressed={isSelected}
            className={`text-left p-4 rounded-xl border-0 transition-all flex flex-col justify-between gap-4 ${
              meta.isFull
                ? 'bg-surface-low opacity-60 cursor-not-allowed'
                : isSelected
                  ? 'bg-surface-lowest ring-2 ring-primary shadow-sm cursor-pointer'
                  : 'bg-surface-low hover:bg-surface-container cursor-pointer'
            }`}
          >
            <div className="flex items-start justify-between gap-2 w-full">
              <div className="min-w-0">
                <div className="font-display text-[17px] leading-snug font-bold text-on-surface">
                  {lot.name}
                </div>
                <div className="text-xs text-on-surface-variant mt-0.5">
                  {lot.airport_code} · {lot.airport_name}
                </div>
              </div>

              {meta.isFull ? (
                <span className="bg-error-container text-error text-[11px] px-2.5 py-0.5 rounded-full font-bold uppercase shrink-0">
                  Full
                </span>
              ) : (
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                    isSelected ? 'bg-primary text-on-primary' : 'bg-surface-container text-transparent'
                  }`}
                >
                  <span className="material-symbols-outlined text-[14px]">check</span>
                </span>
              )}
            </div>

            <div className="flex flex-col gap-2 w-full">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-1">
                  <span className="font-display text-2xl font-bold text-on-surface tracking-tight tabular-nums">
                    {formatINR(lot.hourly_rate * 100)}
                  </span>
                  <span className="text-xs text-on-surface-variant">/ hr</span>
                </div>

                <div className="flex items-center gap-1.5">
                  {!meta.isFull && <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} />}
                  <span className={`text-[11px] font-semibold ${meta.statusTextClass}`}>
                    {meta.statusLabel}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                  <div
                    className={`${meta.barClass} h-full rounded-full transition-all duration-300`}
                    style={{ width: `${meta.pct}%` }}
                  />
                </div>
                <div className="flex justify-between items-center text-[11px] text-on-surface-variant font-medium tabular-nums">
                  <span>
                    {lot.free_slots} of {lot.total_slots} free
                  </span>
                  <span>{meta.isFull ? '0%' : `${meta.pct}% remaining`}</span>
                </div>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
