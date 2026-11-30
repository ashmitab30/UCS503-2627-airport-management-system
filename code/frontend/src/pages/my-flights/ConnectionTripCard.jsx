import { Link } from 'react-router-dom';
import { formatDate, formatTime, dayOffsetLabel } from '../../utils/format.js';
import {
  formatCabinClass,
  formatConnectionAlertText,
  formatSeatLabel,
  getAirportFullName,
  getDelayInfo,
  isBoardingPassAvailable,
} from './myFlightsHelpers.js';
import BookingExtras from './BookingExtras.jsx';

export default function ConnectionTripCard({
  connection: c,
  inboundBooking,
  outboundBooking,
  isPast,
  airports = [],
  baggageByBooking = {},
  cancelAssistanceBusyId,
  onSeeOtherFlights,
  onRemoveConnection,
  onCancelAssistance,
}) {
  const isAtRisk = c.status === 'at_risk';
  const isMissed = c.status === 'missed';
  const isOnTrack = c.status === 'on_track';

  const inDepDelay = getDelayInfo(
    c.inbound_departure || inboundBooking?.scheduled_departure,
    inboundBooking?.actual_departure || inboundBooking?.estimated_departure,
    c.inbound_delay_minutes,
    c.inbound_status || inboundBooking?.flight_status
  );
  const inArrDelay = getDelayInfo(
    c.inbound_arrival || inboundBooking?.scheduled_arrival,
    c.inbound_estimated_arrival || inboundBooking?.estimated_arrival,
    c.inbound_delay_minutes || inDepDelay.delayMinutes,
    c.inbound_status || inboundBooking?.flight_status
  );

  const outDepDelay = getDelayInfo(
    c.outbound_departure || outboundBooking?.scheduled_departure,
    c.outbound_estimated_departure || outboundBooking?.actual_departure || outboundBooking?.estimated_departure,
    c.outbound_delay_minutes || outboundBooking?.delay_minutes,
    c.outbound_status || outboundBooking?.flight_status
  );
  const outArrDelay = getDelayInfo(
    c.outbound_arrival || outboundBooking?.scheduled_arrival,
    outboundBooking?.estimated_arrival,
    outDepDelay.delayMinutes,
    c.outbound_status || outboundBooking?.flight_status
  );

  const inStatus = inboundBooking?.status || c.inbound_booking_status;
  const outStatus = outboundBooking?.status || c.outbound_booking_status;
  const canShowInPass = !isPast && c.inbound_booking_id && isBoardingPassAvailable(inStatus);
  const canShowOutPass = !isPast && c.outbound_booking_id && isBoardingPassAvailable(outStatus);

  const originName = getAirportFullName(c.inbound_origin_code, c.inbound_origin_name, airports);
  const hubName = getAirportFullName(c.hub_code, c.hub_name, airports);
  const destName = getAirportFullName(c.destination_code, c.destination_name, airports);

  const inOffset = dayOffsetLabel(inDepDelay.newTimeIso, inArrDelay.newTimeIso);
  const outOffset = dayOffsetLabel(outDepDelay.newTimeIso, outArrDelay.newTimeIso);

  const alertMessage = !isPast && (isAtRisk || isMissed) ? formatConnectionAlertText(c, airports) : '';

  return (
    <div className="w-full bg-white rounded-2xl shadow-md border border-slate-200 overflow-hidden">
      {/* Trip Header */}
      <div className="px-6 py-4 bg-slate-50/80 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-base font-extrabold text-slate-900 font-display block">
            {`${c.inbound_origin_code || '—'} → ${c.hub_code || '—'} → ${c.destination_code || '—'}`}
          </span>
          {(originName || hubName || destName) && (
            <span className="text-xs text-slate-500">
              {[originName || c.inbound_origin_code, hubName || c.hub_code, destName || c.destination_code]
                .filter(Boolean)
                .join(' → ')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {isPast ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold border border-slate-200">
              <span>Journey Completed</span>
            </span>
          ) : (
            <>
              {isAtRisk && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-900 text-xs font-bold border border-amber-200">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  <span>Tight connection</span>
                </span>
              )}
              {isMissed && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-rose-900 text-xs font-bold border border-rose-200">
                  <span className="w-2 h-2 rounded-full bg-rose-600" />
                  <span>Missed connection</span>
                </span>
              )}
              {isOnTrack && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-900 text-xs font-bold border border-emerald-200">
                  <span className="w-2 h-2 rounded-full bg-emerald-600" />
                  <span>On track</span>
                </span>
              )}
            </>
          )}
          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
            2 Flights
          </span>
        </div>
      </div>

      {/* Inline Connection Alert if at risk or missed */}
      {alertMessage && (
        <div
          className={`px-6 py-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            isMissed
              ? 'bg-rose-50/70 border-rose-200 text-rose-900'
              : 'bg-amber-50/70 border-amber-200 text-amber-900'
          }`}
        >
          <p className="text-xs font-medium m-0">{alertMessage}</p>
          <button
            type="button"
            onClick={() => onSeeOtherFlights(c)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold text-white shrink-0 ${
              isMissed ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            See other flights
          </button>
        </div>
      )}

      {/* FLIGHT 1 */}
      <div className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex-1 flex flex-col gap-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 font-extrabold text-xs flex items-center justify-center">
                1
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-base font-bold text-slate-900 font-display">
                    {c.inbound_flight_number || 'Flight 1'}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-xs font-semibold">
                    {formatCabinClass(c.inbound_class || inboundBooking?.seat_class)} ·{' '}
                    {formatSeatLabel(c.inbound_seat_number || inboundBooking?.seat_number)}
                  </span>
                </div>
                <span className="text-[11px] text-blue-600 font-bold">
                  {formatDate(c.inbound_departure)}
                </span>
                <span className="text-[11px] text-slate-400">
                  {' '}• Flight 1 • {c.inbound_origin_code} to {c.hub_code}
                </span>
              </div>
            </div>

            {inDepDelay.isDelayed || inArrDelay.isDelayed ? (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-bold flex items-center gap-1">
                <span className="material-symbols-outlined text-[13px]">schedule</span>
                <span>
                  {inArrDelay.delayMinutes > 0
                    ? `Delayed ${inArrDelay.delayMinutes} min`
                    : 'Delayed'}
                </span>
              </span>
            ) : !isMissed ? (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold flex items-center gap-1">
                <span className="material-symbols-outlined text-[13px]">check</span>
                <span>{isPast ? 'Departed' : 'On Schedule'}</span>
              </span>
            ) : null}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center bg-slate-50 p-4 rounded-xl border border-slate-100">
            <div className="md:col-span-4 flex flex-col">
              <span className="text-2xl font-black text-slate-900 font-display">
                {c.inbound_origin_code}
              </span>
              <span className="text-xs font-bold text-slate-800">
                {inDepDelay.isDelayed && inDepDelay.delayMinutes > 0 ? (
                  <>
                    <span className="line-through text-slate-400 mr-1">{inDepDelay.scheduledTime}</span>
                    <span className="text-amber-800">→ {inDepDelay.estimatedTime}</span>
                  </>
                ) : (
                  formatTime(c.inbound_departure)
                )}
              </span>
            </div>

            <div className="md:col-span-4 flex flex-col items-center justify-center py-1">
              <div className="w-full flex items-center gap-1 my-1">
                <div className="h-1.5 w-1.5 rounded-full bg-blue-600 shrink-0" />
                <div className="flex-1 border-t-2 border-dashed border-blue-300 relative">
                  <span className="material-symbols-outlined text-blue-600 text-[16px] absolute -top-2 left-1/2 -translate-x-1/2 bg-slate-50 rounded-full">
                    flight
                  </span>
                </div>
                <div className="h-1.5 w-1.5 rounded-full bg-blue-600 shrink-0" />
              </div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Flight 1
              </span>
            </div>

            <div className="md:col-span-4 flex flex-col md:text-right">
              <span className="text-2xl font-black text-slate-900 font-display">{c.hub_code}</span>
              <span className="text-xs font-bold text-slate-800">
                {inArrDelay.isDelayed && inArrDelay.delayMinutes > 0 ? (
                  <>
                    <span className="line-through text-slate-400 mr-1">{inArrDelay.scheduledTime}</span>
                    <span className="text-amber-800">→ {inArrDelay.estimatedTime}</span>
                  </>
                ) : (
                  formatTime(c.inbound_arrival)
                )}
                {inOffset ? ` (${inOffset})` : ''}
              </span>
            </div>
          </div>
        </div>

        {canShowInPass && (
          <div className="md:border-l md:border-slate-100 md:pl-6 flex md:flex-col justify-end gap-2 shrink-0">
            <Link
              to={`/boarding-pass/${c.inbound_booking_id}`}
              className="px-4 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <span className="material-symbols-outlined text-[16px] text-blue-600">qr_code</span>
              <span>Boarding pass ({c.inbound_flight_number || 'Flight 1'})</span>
            </Link>
          </div>
        )}
      </div>

      {/* Perforation */}
      <div className="relative w-full my-1">
        <div className="absolute -left-3.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-slate-100 shadow-inner" />
        <div className="absolute -right-3.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-slate-100 shadow-inner" />
        <div className="mx-6 border-t-2 border-dashed border-slate-200" />
      </div>

      {/* FLIGHT 2 */}
      <div className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex-1 flex flex-col gap-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-full bg-sky-100 text-sky-700 font-extrabold text-xs flex items-center justify-center">
                2
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-base font-bold text-slate-900 font-display">
                    {c.outbound_flight_number || 'Flight 2'}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 text-xs font-semibold">
                    {formatCabinClass(c.outbound_class || outboundBooking?.seat_class)} ·{' '}
                    {formatSeatLabel(c.outbound_seat_number || outboundBooking?.seat_number)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-sky-600 font-bold">
                    {formatDate(c.outbound_departure)}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    • Flight 2 • {c.hub_code} to {c.destination_code}
                  </span>
                </div>
              </div>
            </div>

            {outDepDelay.isDelayed ? (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-bold flex items-center gap-1">
                <span className="material-symbols-outlined text-[13px]">schedule</span>
                <span>
                  {outDepDelay.delayMinutes > 0
                    ? `Delayed ${outDepDelay.delayMinutes} min`
                    : 'Delayed'}
                </span>
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold uppercase">
                {c.outbound_status || 'scheduled'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center bg-slate-50 p-4 rounded-xl border border-slate-100">
            <div className="md:col-span-4 flex flex-col">
              <span className="text-2xl font-black text-slate-900 font-display">{c.hub_code}</span>
              <span className="text-xs font-bold text-slate-800">
                {outDepDelay.isDelayed && outDepDelay.delayMinutes > 0 ? (
                  <>
                    <span className="line-through text-slate-400 mr-1">{outDepDelay.scheduledTime}</span>
                    <span className="text-amber-800">→ {outDepDelay.estimatedTime}</span>
                  </>
                ) : (
                  formatTime(c.outbound_departure)
                )}
              </span>
            </div>

            <div className="md:col-span-4 flex flex-col items-center justify-center py-1">
              <div className="w-full flex items-center gap-1 my-1">
                <div className="h-1.5 w-1.5 rounded-full bg-sky-600 shrink-0" />
                <div className="flex-1 border-t-2 border-dashed border-sky-300 relative">
                  <span className="material-symbols-outlined text-sky-600 text-[16px] absolute -top-2 left-1/2 -translate-x-1/2 bg-slate-50 rounded-full">
                    flight
                  </span>
                </div>
                <div className="h-1.5 w-1.5 rounded-full bg-sky-600 shrink-0" />
              </div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Flight 2
              </span>
            </div>

            <div className="md:col-span-4 flex flex-col md:text-right">
              <span className="text-2xl font-black text-slate-900 font-display">
                {c.destination_code}
              </span>
              <span className="text-xs font-bold text-slate-800">
                {outArrDelay.isDelayed && outArrDelay.delayMinutes > 0 ? (
                  <>
                    <span className="line-through text-slate-400 mr-1">{outArrDelay.scheduledTime}</span>
                    <span className="text-amber-800">→ {outArrDelay.estimatedTime}</span>
                  </>
                ) : (
                  formatTime(c.outbound_arrival)
                )}
                {outOffset ? ` (${outOffset})` : ''}
              </span>
            </div>
          </div>
        </div>

        {canShowOutPass && (
          <div className="md:border-l md:border-slate-100 md:pl-6 flex md:flex-col justify-end gap-2 shrink-0">
            <Link
              to={`/boarding-pass/${c.outbound_booking_id}`}
              className="px-4 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <span className="material-symbols-outlined text-[16px] text-sky-600">qr_code</span>
              <span>Boarding pass ({c.outbound_flight_number || 'Flight 2'})</span>
            </Link>
          </div>
        )}
      </div>

      {/* Extras for linked bookings if present */}
      {inboundBooking && (
        <BookingExtras
          booking={inboundBooking}
          bags={baggageByBooking[inboundBooking.id]}
          cancelAssistanceBusyId={cancelAssistanceBusyId}
          onCancelAssistance={onCancelAssistance}
        />
      )}
      {outboundBooking && (
        <BookingExtras
          booking={outboundBooking}
          bags={baggageByBooking[outboundBooking.id]}
          cancelAssistanceBusyId={cancelAssistanceBusyId}
          onCancelAssistance={onCancelAssistance}
        />
      )}

      {/* Footer */}
      <div className="px-6 py-3 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
        <div>
          {c.actual_connection_minutes != null && (
            <span>
              {c.actual_connection_minutes} min between flights in {c.hub_code}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className="font-bold text-slate-600">
            Ref: {c.outbound_booking_ref || c.inbound_booking_ref || `CON-${c.id}`}
          </span>
          {!isPast && (
            <button
              type="button"
              onClick={() => onRemoveConnection(c)}
              className="px-2.5 py-1 rounded-full bg-slate-200/80 hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-xs font-semibold flex items-center gap-1 transition-colors"
              title="Remove connection"
            >
              <span className="material-symbols-outlined text-[14px]">link_off</span>
              <span>Remove connection</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
