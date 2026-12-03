import {
  BAGGAGE_STATUS_LABELS,
  getNextStatuses,
} from '../../../utils/baggageValidation.js';
import { formatDate, formatTime } from '../../../utils/format.js';
import { getBaggageStatusMeta } from './baggageStatusMeta.js';

export default function BaggageScannerCard({
  searchTerm,
  onSearchTermChange,
  onScanSubmit,
  onClear,
  tagLookupLoading,
  tagLookupError,
  tagLookupResult,
  onOpenStatusModal,
}) {
  const resultMeta = tagLookupResult ? getBaggageStatusMeta(tagLookupResult.status) : null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-5 space-y-4">
      <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <span className="material-symbols-outlined text-[20px] text-blue-600">
          qr_code_scanner
        </span>
        <span>Quick Tag Scanner &amp; Verification</span>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onScanSubmit();
        }}
        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
      >
        <div className="relative flex-1 min-w-0">
          <span className="material-symbols-outlined text-slate-400 text-[20px] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
            search
          </span>
          <input
            type="text"
            placeholder="Scan or enter 10-digit Tag Number (e.g. 1000001001)"
            value={searchTerm}
            onChange={(e) => onSearchTermChange(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 text-sm font-mono placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="submit"
            disabled={tagLookupLoading || !searchTerm.trim()}
            className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-xs shadow-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer border-0"
          >
            <span className="material-symbols-outlined text-[18px]">qr_code_scanner</span>
            <span>{tagLookupLoading ? 'Scanning…' : 'Scan'}</span>
          </button>

          {searchTerm && (
            <button
              type="button"
              onClick={onClear}
              className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Clear
            </button>
          )}
        </div>
      </form>

      {tagLookupError && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px] shrink-0">error</span>
          <span>{tagLookupError}</span>
        </div>
      )}

      {tagLookupResult && resultMeta && (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
          <div className="text-xs font-bold text-emerald-700">
            Found bag #{tagLookupResult.tag_number} — Status:{' '}
            {BAGGAGE_STATUS_LABELS[tagLookupResult.status] || tagLookupResult.status}
          </div>

          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono font-extrabold text-base text-blue-600">
                  TAG #{tagLookupResult.tag_number}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${resultMeta.pillBg} ${resultMeta.pillText}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${resultMeta.dot}`} />
                  <span>{resultMeta.label}</span>
                </span>
                <span className="text-xs font-bold text-slate-500 tabular-nums">
                  {tagLookupResult.weight} kg
                </span>
              </div>

              <div className="text-xs text-slate-700">
                Booking: <strong className="font-semibold">{tagLookupResult.booking_ref}</strong> •
                Passenger:{' '}
                <strong className="font-semibold">
                  {tagLookupResult.passenger_name || 'Passenger'}
                </strong>{' '}
                • Flight:{' '}
                <strong className="font-semibold">{tagLookupResult.flight_number}</strong> (
                {tagLookupResult.origin_code} → {tagLookupResult.destination_code})
              </div>

              <div className="text-[11px] text-slate-500">
                Last scanned:{' '}
                <strong className="font-semibold text-slate-700">
                  {tagLookupResult.last_scanned_location || 'N/A'}
                </strong>{' '}
                at{' '}
                {tagLookupResult.last_scanned_at
                  ? `${formatDate(tagLookupResult.last_scanned_at)} ${formatTime(
                      tagLookupResult.last_scanned_at
                    )}`
                  : 'N/A'}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              {getNextStatuses(tagLookupResult.status).map((nxt) => (
                <button
                  key={nxt}
                  type="button"
                  onClick={() => onOpenStatusModal(tagLookupResult, nxt)}
                  className={
                    nxt === 'lost'
                      ? 'h-8 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors cursor-pointer border-0'
                      : 'h-8 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer border-0'
                  }
                >
                  {nxt === 'lost'
                    ? 'Report Lost'
                    : `Advance to ${BAGGAGE_STATUS_LABELS[nxt]}`}
                </button>
              ))}
            </div>
          </div>

          {tagLookupResult.scans && tagLookupResult.scans.length > 0 && (
            <div className="pt-3 border-t border-slate-200/80 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Scan Audit Trail ({tagLookupResult.scans.length})
              </div>
              <div className="space-y-1.5">
                {tagLookupResult.scans.map((s, idx) => (
                  <div
                    key={s.id || idx}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs bg-white px-3 py-2 rounded-lg border border-slate-200/70"
                  >
                    <span className="font-semibold text-slate-800">
                      {BAGGAGE_STATUS_LABELS[s.status] || s.status} — {s.location}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {formatDate(s.scanned_at)} {formatTime(s.scanned_at)}{' '}
                      {s.scanned_by_email ? `(${s.scanned_by_email})` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
