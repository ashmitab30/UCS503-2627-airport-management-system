import { Link } from 'react-router-dom';
import { formatINR, formatDate, formatTime, dayOffsetLabel, getBrowserTimeZone } from '../../utils/format.js';
import { findValidConnectionPartners } from '../../utils/connectionValidation.js';
import {
  formatCabinClass,
  formatSeatLabel,
  getAirportFullName,
  getDelayInfo,
  isBoardingPassAvailable,
  isBookingDeparted,
  isCheckInOpen,
} from './myFlightsHelpers.js';
import BookingExtras from './BookingExtras.jsx';

export default function BookingCard({
  booking: b,
  isPast,
  upcomingBookings,
  upcomingConnections,
  airports,
  bags,
  busyId,
  cancelAssistanceBusyId,
  apiUrl,
  token,
  onConfirmHold,
  onCheckIn,
  onOpenCancelModal,
  onOpenLinkModal,
  onOpenAssistanceModal,
  onCancelAssistance,
}) {
  const isHeld = b.status === 'held';
  const isConfirmed = b.status === 'confirmed';
  const hasPass = isBoardingPassAvailable(b.status);
  const isCancelled = b.status === 'cancelled';
  const isNoShow = b.status === 'no_show';
  const isDeparted = isBookingDeparted(b);
  const checkInReady = isCheckInOpen(b);
  const validPartners =
    !isPast && isConfirmed && !isDeparted
      ? findValidConnectionPartners(b, upcomingBookings, airports, upcomingConnections)
      : [];
  const canLink = validPartners.length > 0;

  const depDelay = getDelayInfo(
    b.scheduled_departure,
    b.actual_departure || b.estimated_departure,
    b.delay_minutes,
    b.flight_status
  );
  const arrDelay = getDelayInfo(
    b.scheduled_arrival,
    b.estimated_arrival,
    depDelay.delayMinutes,
    b.flight_status
  );

  const originName = getAirportFullName(b.origin_code, b.origin_name, airports);
  const destName = getAirportFullName(b.dest_code, b.dest_name, airports);
  const offset = dayOffsetLabel(depDelay.newTimeIso, arrDelay.newTimeIso);

  return (
    <div className="ticket-notch-card">
      <div style={{ padding: '24px 28px 18px' }}>
        <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="status-pill status-pill-blue">Flight #{b.flight_number}</span>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-primary)', fontFamily: 'var(--font-display)' }}>
              Ref {b.booking_ref}
            </span>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-slate)' }}>
              {formatDate(b.scheduled_departure)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {depDelay.isDelayed && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
                {depDelay.delayMinutes > 0 ? `Delayed ${depDelay.delayMinutes} min` : 'Delayed'}
              </span>
            )}

            {isPast ? (
              <>
                {hasPass && (
                  <span className="status-pill status-pill-green">
                    <span className="dot-indicator green" />
                    Completed (Checked In)
                  </span>
                )}
                {isConfirmed && (
                  <span className="status-pill status-pill-slate">
                    <span className="dot-indicator slate" />
                    Departed
                  </span>
                )}
                {isCancelled && (
                  <span className="status-pill status-pill-red">
                    <span className="dot-indicator red" />
                    Cancelled &amp; Refunded
                  </span>
                )}
                {isNoShow && (
                  <span className="status-pill status-pill-red">
                    <span className="dot-indicator red" />
                    No-Show
                  </span>
                )}
                {isHeld && (
                  <span className="status-pill status-pill-amber">
                    <span className="dot-indicator amber" />
                    Expired Hold
                  </span>
                )}
              </>
            ) : (
              <>
                {isHeld && (
                  <span className="status-pill status-pill-amber">
                    <span className="dot-indicator amber" />
                    Seat Held (Pending Payment)
                  </span>
                )}
                {isConfirmed && checkInReady && (
                  <span className="status-pill status-pill-green">
                    <span className="dot-indicator green" />
                    Confirmed (Check-In Ready)
                  </span>
                )}
                {isConfirmed && !checkInReady && (
                  <span className="status-pill status-pill-blue">
                    <span className="dot-indicator blue" />
                    Confirmed
                  </span>
                )}
                {b.status === 'checked_in' && (
                  <span className="status-pill status-pill-green">
                    <span className="dot-indicator green" />
                    Checked In
                  </span>
                )}
                {b.status === 'boarded' && (
                  <span className="status-pill status-pill-green">
                    <span className="dot-indicator green" />
                    Boarded
                  </span>
                )}
                {b.boarding_group === 1 && (
                  <span className="status-pill status-pill-cyan" style={{ fontWeight: 800 }}>
                    ★ Priority Boarding (Group 1)
                  </span>
                )}
                {b.boarding_group === 2 && <span className="status-pill status-pill-blue">Boarding Group 2</span>}
                {isCancelled && (
                  <span className="status-pill status-pill-red">
                    <span className="dot-indicator red" />
                    Cancelled &amp; Refunded
                  </span>
                )}
                {isNoShow && (
                  <span className="status-pill status-pill-red">
                    <span className="dot-indicator red" />
                    No-Show
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', margin: '14px 0 16px' }}>
          <div>
            <div style={{ fontSize: '2.4rem', fontWeight: 800, color: 'var(--color-primary)', fontFamily: 'var(--font-display)', lineHeight: 1 }}>
              {b.origin_code}
            </div>
            {originName && (
              <span style={{ fontSize: '11px', color: 'var(--color-slate)', display: 'block', marginTop: '3px' }}>
                {originName}
              </span>
            )}
            <span style={{ fontSize: '12px', color: 'var(--color-slate)', marginTop: '4px', display: 'block' }}>
              {depDelay.isDelayed && depDelay.delayMinutes > 0 ? (
                <>
                  <span className="line-through text-slate-400 mr-1">{depDelay.scheduledTime}</span>
                  <span className="font-bold text-amber-800">→ {depDelay.estimatedTime}</span>
                </>
              ) : (
                formatTime(b.scheduled_departure)
              )}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <span className="material-symbols-outlined" style={{ color: 'var(--color-outline)', transform: 'rotate(90deg)', fontSize: '24px' }}>
              flight
            </span>
            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--color-slate)', marginTop: '4px' }}>
              {formatINR(b.price_cents)}
            </span>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '2.4rem', fontWeight: 800, color: 'var(--color-secondary)', fontFamily: 'var(--font-display)', lineHeight: 1 }}>
              {b.dest_code}
            </div>
            {destName && (
              <span style={{ fontSize: '11px', color: 'var(--color-slate)', display: 'block', marginTop: '3px' }}>
                {destName}
              </span>
            )}
            <span style={{ fontSize: '12px', color: 'var(--color-slate)', marginTop: '4px', display: 'block' }}>
              {arrDelay.isDelayed && arrDelay.delayMinutes > 0 ? (
                <>
                  <span className="line-through text-slate-400 mr-1">{arrDelay.scheduledTime}</span>
                  <span className="font-bold text-amber-800">→ {arrDelay.estimatedTime}</span>
                </>
              ) : (
                formatTime(b.scheduled_arrival)
              )}
              {offset ? ` (${offset})` : ''}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap justify-between items-center gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap gap-5 text-[13px]">
            <span>
              <strong>{formatSeatLabel(b.seat_number)}</strong> · {formatCabinClass(b.seat_class)}
            </span>
            <span>
              <strong>Passenger:</strong> {b.passenger_name}
            </span>
          </div>

          <div className="flex flex-wrap gap-2.5 items-center">
            {isPast ? (
              <span style={{ fontSize: '12px', color: 'var(--color-slate)', fontWeight: 600 }}>
                {isCancelled ? 'Booking Cancelled' : hasPass ? 'Travel Completed' : 'Historical Flight'}
              </span>
            ) : (
              <>
                {isHeld && (
                  <button
                    onClick={() => onConfirmHold(b.id)}
                    disabled={busyId === b.id}
                    className="btn-primary-aero"
                    style={{ padding: '8px 16px', fontSize: '12.5px', background: 'var(--color-primary)' }}
                  >
                    <span>Pay &amp; Confirm</span>
                  </button>
                )}

                {isConfirmed && checkInReady && (
                  <button
                    onClick={() => onCheckIn(b.id)}
                    disabled={busyId === b.id}
                    className="btn-primary-aero"
                    style={{ padding: '8px 18px', fontSize: '12.5px', background: '#10B981' }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>
                      check_circle
                    </span>
                    <span>Check in</span>
                  </button>
                )}

                {isConfirmed && !checkInReady && !isDeparted && (
                  <span style={{ fontSize: '11.5px', color: 'var(--color-slate)', fontWeight: 600, padding: '4px 8px', background: 'rgba(241, 245, 249, 0.9)', borderRadius: '6px' }}>
                    Check-in opens 24h prior
                  </span>
                )}

                {hasPass && (
                  <>
                    <Link to={`/boarding-pass/${b.id}`} className="btn-glass" style={{ padding: '8px 14px', fontSize: '12px' }}>
                      <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>
                        qr_code
                      </span>
                      <span>Boarding pass</span>
                    </Link>
                    <a
                      href={`${apiUrl}/bookings/${b.id}/boarding-pass.pdf?${new URLSearchParams({
                        ...(token ? { token } : {}),
                        ...(getBrowserTimeZone() ? { tz: getBrowserTimeZone() } : {}),
                      }).toString()}`}
                      download
                      className="btn-glass"
                      style={{ padding: '8px 12px', fontSize: '12px', textDecoration: 'none' }}
                      title="Download PDF"
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>
                        download
                      </span>
                    </a>
                  </>
                )}

                {!isCancelled && !isNoShow && (
                  <button
                    type="button"
                    onClick={() => onOpenCancelModal(b)}
                    disabled={busyId === b.id}
                    className="btn-destructive-aero"
                    title="Cancel Booking & Refund"
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>
                      cancel
                    </span>
                    <span>Cancel</span>
                  </button>
                )}

                <Link to={`/track/${b.flight_id}`} className="btn-glass" style={{ padding: '8px 14px', fontSize: '12px' }}>
                  <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>
                    radar
                  </span>
                  <span>Track</span>
                </Link>

                {canLink && (
                  <button
                    type="button"
                    onClick={() => onOpenLinkModal(b)}
                    className="btn-glass"
                    style={{ padding: '8px 14px', fontSize: '12px', borderColor: 'rgba(37, 99, 235, 0.4)', color: 'var(--color-primary)' }}
                    title="Link this flight with a connecting flight"
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: '16px', color: 'var(--color-primary)' }}>
                      link
                    </span>
                    <span>Link as connection</span>
                  </button>
                )}

                {(isConfirmed || hasPass) &&
                  !isDeparted &&
                  (!b.assistance_type || ['completed', 'cancelled'].includes(b.assistance_status)) && (
                    <button
                      type="button"
                      onClick={() => onOpenAssistanceModal(b)}
                      className="btn-glass"
                      style={{ padding: '8px 14px', fontSize: '12px', color: 'var(--color-primary)' }}
                      title="Request special passenger assistance (wheelchair, medical, visual, etc.)"
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>
                        accessible
                      </span>
                      <span>Request Assistance</span>
                    </button>
                  )}
              </>
            )}
          </div>
        </div>
      </div>

      <BookingExtras
        booking={b}
        bags={bags}
        cancelAssistanceBusyId={cancelAssistanceBusyId}
        onCancelAssistance={onCancelAssistance}
      />
    </div>
  );
}
