import EmptyState from '../../../components/common/EmptyState.jsx';
import {
  BAGGAGE_STATUS_LABELS,
  getNextStatuses,
} from '../../../utils/baggageValidation.js';
import { formatDate, formatTime } from '../../../utils/format.js';
import { getBaggageStatusMeta } from './baggageStatusMeta.js';

export default function BaggageTable({
  baggageList,
  loading,
  totalCount,
  page,
  totalPages,
  activeHistoryTag,
  hasActiveFilters,
  onResetFilters,
  onRefresh,
  onPageChange,
  onOpenStatusModal,
  onOpenHistoryDrawer,
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
      <div className="px-5 sm:px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
        <div className="text-sm font-bold text-slate-900">
          Active Baggage Items ({baggageList.length}
          {totalCount > baggageList.length ? ` of ${totalCount}` : ''})
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-600 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-[15px]">refresh</span>
          <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
        </button>
      </div>

      {loading ? (
        <div className="py-12 px-6 text-center text-sm text-slate-500 font-medium">
          Loading baggage records…
        </div>
      ) : baggageList.length === 0 ? (
        <div className="p-4">
          <EmptyState
            icon="luggage"
            title="No baggage found"
            description={
              hasActiveFilters
                ? 'No baggage records match your current status filter or search query.'
                : 'No checked baggage records have been registered yet.'
            }
            actionLabel={hasActiveFilters ? 'Clear filters' : undefined}
            onAction={hasActiveFilters ? onResetFilters : undefined}
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="py-3.5 px-6 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Tag ID
                </th>
                <th className="py-3.5 px-6 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Passenger
                </th>
                <th className="py-3.5 px-6 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Flight
                </th>
                <th className="py-3.5 px-6 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Weight
                </th>
                <th className="py-3.5 px-6 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Current Status
                </th>
                <th className="py-3.5 px-6 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Last Location
                </th>
                <th className="py-3.5 px-6 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Last Scan
                </th>
                <th className="py-3.5 px-6 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {baggageList.map((bag) => {
                const nextStatuses = getNextStatuses(bag.status);
                const statusMeta = getBaggageStatusMeta(bag.status);
                const isSelected = activeHistoryTag === bag.tag_number;

                return (
                  <tr
                    key={bag.id}
                    className={`hover:bg-slate-50/80 transition-colors ${
                      isSelected ? 'bg-blue-50/50' : ''
                    }`}
                  >
                    <td className="py-4 px-6 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {bag.tag_number}
                    </td>
                    <td className="py-4 px-6">
                      <div className="font-semibold text-slate-900">
                        {bag.passenger_name || 'Passenger'}
                      </div>
                      <div className="text-xs font-mono text-slate-500">{bag.booking_ref}</div>
                    </td>
                    <td className="py-4 px-6 text-slate-700 font-medium whitespace-nowrap">
                      <div>{bag.flight_number || '—'}</div>
                      {bag.origin_code && bag.destination_code && (
                        <div className="text-xs text-slate-500">
                          {bag.origin_code} → {bag.destination_code}
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-6 text-slate-600 tabular-nums whitespace-nowrap">
                      {bag.weight} kg
                    </td>
                    <td className="py-4 px-6 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusMeta.pillBg} ${statusMeta.pillText}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                        <span>{statusMeta.label}</span>
                      </span>
                    </td>
                    <td className="py-4 px-6 text-slate-700">
                      {bag.last_scanned_location || '—'}
                    </td>
                    <td className="py-4 px-6 text-slate-500 text-xs font-medium whitespace-nowrap">
                      {bag.last_scanned_at ? (
                        <div>
                          <div>{formatTime(bag.last_scanned_at)}</div>
                          <div className="text-[11px] text-slate-400">
                            {formatDate(bag.last_scanned_at)}
                          </div>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-4 px-6 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                        {nextStatuses.map((nxt) => (
                          <button
                            key={nxt}
                            type="button"
                            onClick={() => onOpenStatusModal(bag, nxt)}
                            className={
                              nxt === 'lost'
                                ? 'px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap'
                                : 'px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer border-0 whitespace-nowrap'
                            }
                            title={`Move status to ${BAGGAGE_STATUS_LABELS[nxt]}`}
                          >
                            {nxt === 'lost' ? 'Lost' : BAGGAGE_STATUS_LABELS[nxt]}
                          </button>
                        ))}
                        {nextStatuses.length === 0 && (
                          <span className="text-[11px] text-slate-400 italic pr-1">
                            Completed
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenHistoryDrawer(bag)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 text-slate-700 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
                          title="View Scan History"
                        >
                          <span className="material-symbols-outlined text-[15px]">history</span>
                          <span>View Timeline</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && totalPages > 1 && (
        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200/80 bg-slate-50/60 flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-slate-500">
            Page {page} of {totalPages} ({totalCount} total)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1}
              className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => onPageChange(page + 1)}
              disabled={page >= totalPages}
              className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
