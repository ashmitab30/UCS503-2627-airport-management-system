import { Link } from 'react-router-dom';
import { formatDate, formatTime, dayOffsetLabel } from '../../utils/format.js';
import {
  formatCabinClass,
  formatSeatLabel,
  getDelayInfo,
  isBoardingPassAvailable,
  isCheckInOpen,
} from './myFlightsHelpers.js';

function getNextTripStatusLabel(booking, checkInReady) {
  if (booking.status === 'boarded') return 'Boarded';
  if (booking.status === 'checked_in') return 'Checked in';
  if (booking.status === 'held') return 'Seat held';
  if (booking.status === 'confirmed') return checkInReady ? 'Check-in open' : 'Confirmed';
  if (booking.status === 'cancelled') return 'Cancelled';
  if (booking.status === 'no_show') return 'No-show';
  return booking.status || 'Confirmed';
}

export default function NextTripCard({ booking, busyId, onCheckIn }) {
  if (!booking) return null;

  const hasPass = isBoardingPassAvailable(booking.status);
  const checkInReady = isCheckInOpen(booking);
  const depDelay = getDelayInfo(
    booking.scheduled_departure,
    booking.actual_departure || booking.estimated_departure,
    booking.delay_minutes,
    booking.flight_status
  );
  const arrDelay = getDelayInfo(
    booking.scheduled_arrival,
    booking.estimated_arrival,
    depDelay.delayMinutes,
    booking.flight_status
  );
  const offset = dayOffsetLabel(depDelay.newTimeIso, arrDelay.newTimeIso);

  return (
    <section
      aria-label="Your next trip"
      className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 mb-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
            Your next trip
          </span>
          <span className="text-xs text-slate-400">•</span>
          <span className="text-xs font-semibold text-slate-600">
            {booking.flight_number}
          </span>
          {booking.booking_ref && (
            <>
              <span className="text-xs text-slate-400">•</span>
              <span className="text-xs font-medium text-slate-500">
                Ref {booking.booking_ref}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {depDelay.isDelayed && (
            <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
              {depDelay.delayMinutes > 0 ? `Delayed ${depDelay.delayMinutes} min` : 'Delayed'}
            </span>
          )}
          <span
            className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
              hasPass
                ? 'bg-emerald-100 text-emerald-900'
                : booking.status === 'held'
                ? 'bg-amber-100 text-amber-900'
                : 'bg-blue-50 text-blue-700'
            }`}
          >
            {getNextTripStatusLabel(booking, checkInReady)}
          </span>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-extrabold text-slate-900 font-display m-0">
            {booking.origin_code} → {booking.dest_code}
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-700">
            <span className="font-semibold">{formatDate(booking.scheduled_departure)}</span>
            <span className="text-slate-300">|</span>
            {depDelay.isDelayed && depDelay.delayMinutes > 0 ? (
              <span>
                <span className="line-through text-slate-400 mr-1">
                  {depDelay.scheduledTime}
                </span>
                <span className="font-bold text-amber-800">
                  → {depDelay.estimatedTime}
                </span>
                <span className="text-slate-400 mx-1">–</span>
                <span>{arrDelay.estimatedTime}{offset ? ` (${offset})` : ''}</span>
              </span>
            ) : (
              <span>
                {formatTime(booking.scheduled_departure)} – {formatTime(booking.scheduled_arrival)}
                {offset ? ` (${offset})` : ''}
              </span>
            )}
            <span className="text-slate-300">|</span>
            <span className="font-medium text-slate-700">
              {formatSeatLabel(booking.seat_number)} · {formatCabinClass(booking.seat_class)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasPass ? (
            <Link
              to={`/boarding-pass/${booking.id}`}
              className="btn-primary-aero"
              style={{ padding: '10px 18px', fontSize: '13px' }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>
                qr_code
              </span>
              <span>View boarding pass</span>
            </Link>
          ) : checkInReady ? (
            <button
              type="button"
              onClick={() => onCheckIn(booking.id)}
              disabled={busyId === booking.id}
              className="btn-primary-aero"
              style={{ padding: '10px 18px', fontSize: '13px' }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>
                check_circle
              </span>
              <span>{busyId === booking.id ? 'Checking in…' : 'Check in'}</span>
            </button>
          ) : (
            <Link
              to={`/track/${booking.flight_id}`}
              className="btn-glass"
              style={{ padding: '10px 18px', fontSize: '13px' }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>
                radar
              </span>
              <span>Track flight</span>
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
