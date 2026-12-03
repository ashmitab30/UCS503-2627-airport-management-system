import { useEffect } from 'react';

export default function BaggageRegisterModal({
  open,
  onClose,
  regBookingRef,
  onBookingRefChange,
  onFindBooking,
  regBookingLoading,
  regBookingError,
  regBookingData,
  regWeight,
  onWeightChange,
  regLocation,
  onLocationChange,
  regError,
  regSubmitting,
  onSubmit,
}) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !regSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, regSubmitting, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
      onClick={() => {
        if (!regSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Register Checked Baggage"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 flex flex-col gap-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]">luggage</span>
            </div>
            <div>
              <h2 className="font-bold text-base text-slate-900 leading-tight m-0">
                Register Checked Baggage
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Verify a checked-in booking to generate a 10-digit tag
              </p>
            </div>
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

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
              Booking Reference *
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={regBookingRef}
                onChange={(e) => onBookingRefChange(e.target.value)}
                placeholder="e.g. BK-IN101"
                className="flex-1 min-w-0 h-10 px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                disabled={regBookingLoading || regSubmitting}
              />
              <button
                type="button"
                onClick={onFindBooking}
                disabled={regBookingLoading || !regBookingRef.trim()}
                className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                {regBookingLoading ? 'Verifying…' : 'Verify'}
              </button>
            </div>
            {regBookingError && (
              <div className="text-xs text-rose-700 mt-1.5 font-semibold">{regBookingError}</div>
            )}
          </div>

          {regBookingData && (
            <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-slate-700 space-y-1">
              <div className="font-bold text-blue-700">
                ✓ Booking Verified ({regBookingData.booking_ref})
              </div>
              <div>
                Flight: <strong>{regBookingData.flight_number}</strong> • Seat:{' '}
                <strong>{regBookingData.seat_number || '—'}</strong> • Status:{' '}
                <strong className="text-sky-700">{regBookingData.status}</strong>
              </div>
              <div>Passenger: {regBookingData.passenger_name || 'Checked-in Passenger'}</div>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
              Baggage Weight (0.1 to 32.0 kg) *
            </label>
            <div className="relative">
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="32.0"
                value={regWeight}
                onChange={(e) => onWeightChange(e.target.value)}
                placeholder="e.g. 18.5"
                className="w-full h-10 pl-3.5 pr-10 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                disabled={regSubmitting}
                required
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-500 font-bold">
                kg
              </span>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
              Check-in Desk / Location
            </label>
            <input
              type="text"
              value={regLocation}
              onChange={(e) => onLocationChange(e.target.value)}
              placeholder="e.g. DEL Check-in Counter 04"
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              disabled={regSubmitting}
            />
          </div>

          {regError && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {regError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={regSubmitting}
              className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-semibold text-xs transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={regSubmitting || !regBookingData || !regWeight}
              className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-xs shadow-sm transition-colors cursor-pointer border-0"
            >
              {regSubmitting ? 'Registering…' : 'Generate Tag & Register'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
