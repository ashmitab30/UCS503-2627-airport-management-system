import { useEffect } from 'react';
import {
  BAGGAGE_STATUS_LABELS,
  getNextStatuses,
} from '../../../utils/baggageValidation.js';
import { formatDate, formatTime } from '../../../utils/format.js';
import { getBaggageStatusMeta } from './baggageStatusMeta.js';

export default function BaggageHistoryDrawer({
  bag,
  onClose,
  onOpenStatusModal,
}) {
  useEffect(() => {
    if (!bag) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [bag, onClose]);

  if (!bag) return null;

  const bagMeta = getBaggageStatusMeta(bag.status);
  const nextStatuses = getNextStatuses(bag.status);
  const scans = bag.scans || [];

  return (
    <>
      <div
        className="fixed inset-0 bg-slate-900/40 z-40 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Scan History: Tag #${bag.tag_number}`}
        className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-white shadow-2xl border-l border-slate-200 flex flex-col justify-between"
      >
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-6 border-b border-slate-200 bg-slate-50/70 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono font-extrabold text-blue-600 text-lg tracking-tight">
                  #{bag.tag_number}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${bagMeta.pillBg} ${bagMeta.pillText}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${bagMeta.dot}`} />
                  <span>{bagMeta.label}</span>
                </span>
              </div>
              <h2 className="font-bold text-base text-slate-900 mt-1 truncate">
                {bag.passenger_name || 'Passenger'}
              </h2>
              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500 font-medium">
                <span className="font-mono">{bag.booking_ref}</span>
                <span>•</span>
                <span>
                  {bag.flight_number || '—'}
                  {bag.origin_code && bag.destination_code
                    ? ` · ${bag.origin_code} → ${bag.destination_code}`
                    : ''}
                </span>
                <span>•</span>
                <span className="tabular-nums">{bag.weight} kg</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close timeline"
              className="w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>

          <div className="p-6 overflow-y-auto flex-1">
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-5">
              Scan Checkpoint History ({scans.length})
            </div>

            {scans.length === 0 ? (
              <p className="text-xs text-slate-500">No scan events recorded yet.</p>
            ) : (
              <div className="space-y-6 relative before:absolute before:inset-y-2 before:left-[11px] before:w-[2px] before:bg-slate-200">
                {scans.map((scan, index) => {
                  const sMeta = getBaggageStatusMeta(scan.status);
                  return (
                    <div key={scan.id || index} className="relative pl-7">
                      <span
                        className={`w-3 h-3 rounded-full ${sMeta.dot} ring-4 ring-white absolute left-1.5 top-1 z-10`}
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-slate-800">
                          {BAGGAGE_STATUS_LABELS[scan.status] || scan.status}
                        </span>
                        <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
                          {formatDate(scan.scanned_at)} {formatTime(scan.scanned_at)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 font-medium">{scan.location}</p>
                      {scan.scanned_by_email && (
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Staff: {scan.scanned_by_email}{' '}
                          {scan.scanned_by_role ? `(${scan.scanned_by_role})` : ''}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="p-5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {nextStatuses.map((nxt) => (
              <button
                key={nxt}
                type="button"
                onClick={() => onOpenStatusModal(bag, nxt)}
                className={
                  nxt === 'lost'
                    ? 'h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors cursor-pointer border-0'
                    : 'h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer border-0'
                }
              >
                {nxt === 'lost' ? 'Report Lost' : `Advance to ${BAGGAGE_STATUS_LABELS[nxt]}`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-xs font-semibold transition-colors cursor-pointer ml-auto"
          >
            Close
          </button>
        </div>
      </aside>
    </>
  );
}
