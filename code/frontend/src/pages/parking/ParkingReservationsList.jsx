import { useState } from 'react';
import EmptyState from '../../components/common/EmptyState.jsx';
import { formatINR, formatDate, formatTime } from '../../utils/format.js';

function getReservationStatusMeta(booking, now = new Date()) {
  if (booking.status === 'reserved' && new Date(booking.reserved_until) <= now) {
    return {
      pill: 'bg-surface-container text-on-surface-variant',
      dot: 'bg-outline',
      label: 'Expired',
    };
  }
  switch (booking.status) {
    case 'active':
      return {
        pill: 'bg-success-bg text-success-text',
        dot: 'bg-success',
        label: 'Active',
      };
    case 'reserved':
      return {
        pill: 'bg-secondary-fixed text-on-secondary-fixed',
        dot: 'bg-secondary',
        label: 'Reserved',
      };
    case 'cancelled':
      return {
        pill: 'bg-error-container text-on-error-container',
        dot: 'bg-error',
        label: 'Cancelled',
      };
    case 'completed':
    default:
      return {
        pill: 'bg-surface-container text-on-surface-variant',
        dot: 'bg-outline',
        label: booking.status || 'Completed',
      };
  }
}

function ReservationCard({ booking, onCancelClick }) {
  const statusMeta = getReservationStatusMeta(booking);
  const canCancel =
    booking.status === 'reserved' && new Date(booking.reserved_from) > new Date();

  return (
    <div className="bg-surface-lowest rounded-2xl p-4 shadow-card flex flex-col gap-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-xs font-bold text-primary">
              {booking.booking_ref}
            </span>
            <span className="text-[11px] text-primary bg-primary-fixed px-2.5 py-0.5 rounded-full font-bold">
              Slot {booking.slot_number}
            </span>
          </div>
          <span className="text-[13px] font-bold text-on-surface">
            {booking.lot_name} · {booking.airport_code}
          </span>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase shrink-0 ${statusMeta.pill}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
          <span>{statusMeta.label}</span>
        </span>
      </div>

      <div className="text-on-surface-variant text-xs flex flex-col gap-1">
        <div className="flex items-center gap-1.5">
          <span className="material-symbols-outlined text-[15px] shrink-0">
            directions_car
          </span>
          <span className="font-mono font-semibold text-on-surface">
            {booking.vehicle_number}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="material-symbols-outlined text-[15px] shrink-0">schedule</span>
          <span>
            {formatDate(booking.reserved_from)} {formatTime(booking.reserved_from)} →{' '}
            {formatDate(booking.reserved_until)} {formatTime(booking.reserved_until)}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between pt-2 border-0 border-t border-solid border-outline-variant">
        <span className="font-display text-lg font-bold text-on-surface tabular-nums">
          {formatINR(parseFloat(booking.amount_paid) * 100)}
        </span>

        {canCancel && (
          <button
            type="button"
            onClick={() => onCancelClick(booking)}
            className="px-3 py-1 rounded-full bg-transparent border-0 text-error hover:bg-error-container text-xs font-semibold cursor-pointer transition-colors"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

export default function ParkingReservationsList({
  bookings,
  loading,
  error,
  onRetry,
  onCancelClick,
}) {
  const [showPast, setShowPast] = useState(false);

  const now = new Date();
  const isUpcomingOrActive = (b) =>
    b.status === 'active' ||
    (b.status === 'reserved' && new Date(b.reserved_until) > now);

  const upcomingBookings = bookings
    .filter(isUpcomingOrActive)
    .sort((a, b) => new Date(a.reserved_from) - new Date(b.reserved_from));

  const pastBookings = bookings
    .filter((b) => !isUpcomingOrActive(b))
    .sort((a, b) => new Date(b.reserved_from) - new Date(a.reserved_from));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-[20px] leading-[28px] font-bold text-on-surface m-0">
          Your reservations
        </h3>
        <span className="text-xs font-semibold text-on-surface-variant tabular-nums">
          {upcomingBookings.length} upcoming
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-error-container text-on-error-container"
        >
          <div className="flex items-center gap-2 text-xs font-medium">
            <span className="material-symbols-outlined text-[18px]">error</span>
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="px-3 py-1 rounded-full bg-error text-on-error text-xs font-semibold border-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-surface-lowest rounded-2xl p-6 shadow-card animate-pulse flex flex-col gap-3">
          <div className="h-4 w-1/2 rounded bg-surface-container" />
          <div className="h-3 w-2/3 rounded bg-surface-low" />
          <div className="h-4 w-1/3 rounded bg-surface-container" />
        </div>
      ) : (
        <>
          {!error && upcomingBookings.length === 0 ? (
            <EmptyState
              icon="local_parking"
              title="No upcoming reservations"
              description="Your upcoming and active parking bookings will appear here."
            />
          ) : (
            <div className="flex flex-col gap-3">
              {upcomingBookings.map((b) => (
                <ReservationCard key={b.id} booking={b} onCancelClick={onCancelClick} />
              ))}
            </div>
          )}

          {!error && pastBookings.length > 0 && (
            <div className="flex flex-col gap-3 pt-1">
              <button
                type="button"
                aria-expanded={showPast}
                onClick={() => setShowPast((prev) => !prev)}
                className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-surface-low hover:bg-surface-container text-on-surface text-xs font-bold border-0 cursor-pointer transition-colors"
              >
                <span>Past reservations ({pastBookings.length})</span>
                <span className="material-symbols-outlined text-[18px] text-on-surface-variant">
                  {showPast ? 'expand_less' : 'expand_more'}
                </span>
              </button>

              {showPast && (
                <div className="flex flex-col gap-3">
                  {pastBookings.map((b) => (
                    <ReservationCard key={b.id} booking={b} onCancelClick={onCancelClick} />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
