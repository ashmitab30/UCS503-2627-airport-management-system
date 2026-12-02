import { formatINR, formatDate, formatTime } from '../../utils/format.js';

export function BookingSuccessModal({ confirmationData, onClose }) {
  if (!confirmationData) return null;

  return (
    <div className="modal-backdrop">
      <div className="bg-surface-lowest rounded-2xl p-6 max-w-md w-full shadow-elevated text-center">
        <div className="w-14 h-14 rounded-full bg-success-bg text-success-text flex items-center justify-center mx-auto mb-4">
          <span className="material-symbols-outlined text-[32px]">check_circle</span>
        </div>

        <h2 className="font-display text-lg font-bold text-on-surface m-0 mb-1.5">
          Parking Space Reserved!
        </h2>
        <p className="text-xs text-on-surface-variant m-0 mb-5">
          Your parking slot is confirmed. Present your booking reference upon arrival.
        </p>

        <div className="p-4 bg-surface-low rounded-xl text-left mb-5 text-xs flex flex-col gap-2">
          <div className="flex justify-between gap-2">
            <span className="text-on-surface-variant">Booking Ref:</span>
            <strong className="font-mono text-primary">{confirmationData.booking_ref}</strong>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-on-surface-variant">Assigned Slot:</span>
            <strong className="text-primary">Slot {confirmationData.slot_number}</strong>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-on-surface-variant">Vehicle:</span>
            <strong className="font-mono text-on-surface">{confirmationData.vehicle_number}</strong>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-on-surface-variant">Location:</span>
            <strong className="text-on-surface">
              {confirmationData.lot_name} ({confirmationData.airport_code})
            </strong>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-on-surface-variant">Window:</span>
            <span className="text-on-surface">
              {formatDate(confirmationData.reserved_from)} {formatTime(confirmationData.reserved_from)}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full h-11 rounded-xl bg-primary text-on-primary text-sm font-bold border-0 cursor-pointer hover:bg-primary-container transition-colors"
        >
          Done
        </button>
      </div>
    </div>
  );
}

export function CancelReservationModal({
  cancelTargetBooking,
  cancelSubmitting,
  cancelError,
  onClose,
  onConfirm,
}) {
  if (!cancelTargetBooking) return null;

  return (
    <div className="modal-backdrop">
      <div className="bg-surface-lowest rounded-2xl p-6 max-w-md w-full shadow-elevated">
        <div className="flex items-center gap-2.5 mb-3">
          <span className="material-symbols-outlined text-[24px] text-error">cancel</span>
          <h2 className="font-display text-lg font-bold text-on-surface m-0">
            Cancel Parking Reservation?
          </h2>
        </div>

        <p className="text-xs text-on-surface-variant leading-relaxed m-0 mb-4">
          Are you sure you want to cancel reservation{' '}
          <strong className="text-on-surface">{cancelTargetBooking.booking_ref}</strong> for
          vehicle <strong className="text-on-surface">{cancelTargetBooking.vehicle_number}</strong>?
          <br />
          A full refund of{' '}
          <strong className="text-on-surface">
            {formatINR(parseFloat(cancelTargetBooking.amount_paid) * 100)}
          </strong>{' '}
          will be credited to your account.
        </p>

        {cancelError && (
          <div className="p-3 rounded-xl bg-error-container text-on-error-container text-xs font-semibold mb-4">
            {cancelError}
          </div>
        )}

        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={cancelSubmitting}
            className="px-4 py-2 rounded-xl bg-surface-low text-on-surface text-xs font-semibold border-0 cursor-pointer hover:bg-surface-container"
          >
            Keep Reservation
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={cancelSubmitting}
            className="px-4 py-2 rounded-xl bg-error text-on-error text-xs font-semibold border-0 cursor-pointer hover:opacity-90"
          >
            {cancelSubmitting ? 'Cancelling…' : 'Yes, Cancel & Refund'}
          </button>
        </div>
      </div>
    </div>
  );
}
