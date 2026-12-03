import { useEffect } from 'react';
import { BAGGAGE_STATUS_LABELS } from '../../../utils/baggageValidation.js';

export default function BaggageStatusModal({
  target,
  location,
  onLocationChange,
  error,
  submitting,
  onClose,
  onSubmit,
}) {
  useEffect(() => {
    if (!target) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [target, submitting, onClose]);

  if (!target) return null;

  const isLost = target.targetStatus === 'lost';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          isLost
            ? 'Report Baggage as Lost'
            : `Update Status: ${BAGGAGE_STATUS_LABELS[target.targetStatus]}`
        }
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 flex flex-col gap-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isLost ? 'bg-rose-50 text-rose-600' : 'bg-blue-50 text-blue-600'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">
                {isLost ? 'report_problem' : 'sync_alt'}
              </span>
            </div>
            <h2 className="font-bold text-base text-slate-900 m-0">
              {isLost
                ? 'Report Baggage as Lost'
                : `Update Status: ${BAGGAGE_STATUS_LABELS[target.targetStatus]}`}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center cursor-pointer border-0"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700 space-y-1">
          <div>
            Tag: <strong className="font-mono">#{target.bag.tag_number}</strong>
          </div>
          <div>
            Current Status:{' '}
            <strong>{BAGGAGE_STATUS_LABELS[target.bag.status] || target.bag.status}</strong>
          </div>
          <div>
            Target Status:{' '}
            <strong className={isLost ? 'text-rose-600' : 'text-blue-600'}>
              {BAGGAGE_STATUS_LABELS[target.targetStatus]}
            </strong>
          </div>
        </div>

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
              Scan Location (Required) *
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => onLocationChange(e.target.value)}
              placeholder="e.g. Ramp Bay 4, Cargo Hold, Carousel 2"
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              disabled={submitting}
              autoFocus
              required
            />
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-semibold text-xs transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !location.trim()}
              className={
                isLost
                  ? 'h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold text-xs shadow-sm transition-colors cursor-pointer border-0'
                  : 'h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-xs shadow-sm transition-colors cursor-pointer border-0'
              }
            >
              {submitting ? 'Recording…' : 'Confirm Status Update'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
