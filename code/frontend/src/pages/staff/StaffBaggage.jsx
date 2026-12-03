import { useAuth } from '../../context/AuthContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import { BAGGAGE_STATUSES, BAGGAGE_STATUS_LABELS } from '../../utils/baggageValidation.js';
import { useStaffBaggage } from './baggage/useStaffBaggage.js';
import BaggageStatTiles from './baggage/BaggageStatTiles.jsx';
import BaggageScannerCard from './baggage/BaggageScannerCard.jsx';
import BaggageTable from './baggage/BaggageTable.jsx';
import BaggageHistoryDrawer from './baggage/BaggageHistoryDrawer.jsx';
import BaggageRegisterModal from './baggage/BaggageRegisterModal.jsx';
import BaggageStatusModal from './baggage/BaggageStatusModal.jsx';

export default function StaffBaggage() {
  const { token } = useAuth();
  const { socket } = useSocket();
  const state = useStaffBaggage({ token, socket });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight m-0">
            Baggage Operations
          </h1>
          <p className="text-sm text-slate-500 mt-1 font-medium">
            Manage baggage check-in, apron loading, in-transit status, and arrival routing across all flights.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            state.setRegisterModalOpen(true);
            state.setRegError(null);
            state.setRegBookingError(null);
          }}
          className="h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-md shadow-blue-600/25 flex items-center justify-center gap-2 transition-all cursor-pointer border-0 shrink-0"
        >
          <span className="material-symbols-outlined text-[19px]">add</span>
          <span>Register Bag</span>
        </button>
      </div>

      {/* Notifications */}
      {state.successMessage && (
        <div className="px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2.5 text-sm font-semibold shadow-sm">
          <span className="material-symbols-outlined text-[20px] text-emerald-600 shrink-0">
            check_circle
          </span>
          <span>{state.successMessage}</span>
        </div>
      )}

      {state.error && (
        <div className="px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <span className="material-symbols-outlined text-[20px] text-rose-600 shrink-0">
              error
            </span>
            <span>{state.error}</span>
          </div>
          <button
            type="button"
            onClick={() => state.loadBaggage(state.page)}
            className="h-8 px-3 rounded-xl border border-rose-200 bg-white hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Top Segmented Stat Tiles (only when computed from real unfiltered list) */}
      <BaggageStatTiles statusCounts={state.statusCounts} />

      {/* Quick Tag Scanner */}
      <BaggageScannerCard
        searchTerm={state.searchTerm}
        onSearchTermChange={state.setSearchTerm}
        onScanSubmit={() => state.handleLookupTag(state.searchTerm)}
        onClear={() => {
          state.setSearchTerm('');
          state.setTagLookupResult(null);
          state.setTagLookupError(null);
        }}
        tagLookupLoading={state.tagLookupLoading}
        tagLookupError={state.tagLookupError}
        tagLookupResult={state.tagLookupResult}
        onOpenStatusModal={state.handleOpenStatusModal}
      />

      {/* Status Filter Pills */}
      <div
        className="inline-flex p-1.5 bg-white border border-slate-200/80 rounded-2xl shadow-sm flex-wrap gap-1"
        role="tablist"
        aria-label="Baggage status filters"
      >
        <button
          type="button"
          role="tab"
          aria-selected={state.statusFilter === 'all'}
          onClick={() => {
            state.setStatusFilter('all');
            state.setPage(1);
          }}
          className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border-0 ${
            state.statusFilter === 'all'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          All Baggage ({state.totalCount})
        </button>

        {BAGGAGE_STATUSES.map((st) => (
          <button
            type="button"
            role="tab"
            aria-selected={state.statusFilter === st}
            key={st}
            onClick={() => {
              state.setStatusFilter(st);
              state.setPage(1);
            }}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border-0 ${
              state.statusFilter === st
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            {BAGGAGE_STATUS_LABELS[st]}
          </button>
        ))}
      </div>

      {/* Baggage Table */}
      <BaggageTable
        baggageList={state.baggageList}
        loading={state.loading}
        totalCount={state.totalCount}
        page={state.page}
        totalPages={state.totalPages}
        activeHistoryTag={state.historyModalBag?.tag_number || null}
        hasActiveFilters={state.statusFilter !== 'all' || Boolean(state.debouncedSearch)}
        onResetFilters={state.handleResetFilters}
        onRefresh={() => state.loadBaggage(state.page)}
        onPageChange={(nextPage) => state.setPage(nextPage)}
        onOpenStatusModal={state.handleOpenStatusModal}
        onOpenHistoryDrawer={state.handleOpenHistoryDrawer}
      />

      {/* Scan History Drawer */}
      <BaggageHistoryDrawer
        bag={state.historyModalBag}
        onClose={() => state.setHistoryModalBag(null)}
        onOpenStatusModal={state.handleOpenStatusModal}
      />

      {/* Register Bag Modal */}
      <BaggageRegisterModal
        open={state.registerModalOpen}
        onClose={() => state.setRegisterModalOpen(false)}
        regBookingRef={state.regBookingRef}
        onBookingRefChange={state.setRegBookingRef}
        onFindBooking={state.handleFindBooking}
        regBookingLoading={state.regBookingLoading}
        regBookingError={state.regBookingError}
        regBookingData={state.regBookingData}
        regWeight={state.regWeight}
        onWeightChange={state.setRegWeight}
        regLocation={state.regLocation}
        onLocationChange={state.setRegLocation}
        regError={state.regError}
        regSubmitting={state.regSubmitting}
        onSubmit={state.handleRegisterSubmit}
      />

      {/* Status Transition Modal */}
      <BaggageStatusModal
        target={state.statusModalTarget}
        location={state.statusModalLocation}
        onLocationChange={state.setStatusModalLocation}
        error={state.statusModalError}
        submitting={state.statusModalSubmitting}
        onClose={() => state.setStatusModalTarget(null)}
        onSubmit={state.handleStatusSubmit}
      />
    </div>
  );
}
