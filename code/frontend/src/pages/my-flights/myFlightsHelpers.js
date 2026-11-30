import { formatTime } from '../../utils/format.js';

export const PIPELINE_STEPS = ['requested', 'assigned', 'in_progress', 'completed'];
export const PIPELINE_LABELS = {
  requested: 'Submitted',
  assigned: 'Assigned',
  in_progress: 'In Progress',
  completed: 'Completed',
};

export const isBookingDeparted = (b, now = Date.now()) => {
  if (!b) return false;
  if (['departed', 'in_air', 'landed'].includes(b.flight_status)) return true;
  const depTime = b.actual_departure || b.scheduled_departure;
  return depTime ? new Date(depTime).getTime() <= now : false;
};

export const isConnectionDeparted = (c, now = Date.now()) => {
  if (!c) return false;
  if (['departed', 'in_air', 'landed'].includes(c.outbound_status)) return true;
  const outDep = c.outbound_estimated_departure || c.outbound_departure;
  return outDep ? new Date(outDep).getTime() <= now : false;
};

export const isCheckInOpen = (b, now = Date.now()) => {
  if (!b || b.status !== 'confirmed') return false;
  if (isBookingDeparted(b, now)) return false;
  const dep = b.actual_departure || b.scheduled_departure;
  if (!dep) return false;
  const depTime = new Date(dep).getTime();
  if (Number.isNaN(depTime)) return false;
  const diffHours = (depTime - now) / (1000 * 3600);
  return diffHours <= 24 && diffHours >= 0;
};

export const isBoardingPassAvailable = (status) =>
  status === 'checked_in' || status === 'boarded';

const CABIN_LABELS = {
  economy: 'Economy',
  premium_economy: 'Premium Economy',
  business: 'Business',
  first: 'First',
};

export function formatCabinClass(seatClass) {
  if (!seatClass) return 'Economy';
  const key = String(seatClass).toLowerCase().trim();
  if (CABIN_LABELS[key]) return CABIN_LABELS[key];
  return key
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export function formatSeatLabel(seatNumber) {
  if (!seatNumber) return 'Seat not assigned';
  const trimmed = String(seatNumber).trim();
  if (!trimmed) return 'Seat not assigned';
  return /^seat\s+/i.test(trimmed) ? trimmed : `Seat ${trimmed}`;
}

export function getCityName(code, fallbackName, airports = []) {
  if (code && Array.isArray(airports)) {
    const match = airports.find((a) => a.code === code);
    if (match?.city) return match.city;
  }
  return fallbackName || code || 'your connecting city';
}

export function getAirportFullName(code, fallbackName, airports = []) {
  if (fallbackName) return fallbackName;
  if (code && Array.isArray(airports)) {
    const match = airports.find((a) => a.code === code);
    if (match?.name) return match.name;
  }
  return null;
}

export function getDelayInfo(scheduledIso, estimatedIso, explicitDelayMinutes = 0, flightStatus = null) {
  const explicitMins = Number(explicitDelayMinutes) || 0;
  let computedMins = 0;

  if (scheduledIso && estimatedIso) {
    const sTime = new Date(scheduledIso).getTime();
    const eTime = new Date(estimatedIso).getTime();
    if (!Number.isNaN(sTime) && !Number.isNaN(eTime) && eTime > sTime) {
      computedMins = Math.round((eTime - sTime) / 60_000);
    }
  }

  const delayMinutes = Math.max(explicitMins, computedMins);
  const isDelayed = delayMinutes > 0 || flightStatus === 'delayed';

  let newTimeIso = estimatedIso;
  if (isDelayed && (!newTimeIso || newTimeIso === scheduledIso) && scheduledIso && delayMinutes > 0) {
    const sTime = new Date(scheduledIso).getTime();
    if (!Number.isNaN(sTime)) {
      newTimeIso = new Date(sTime + delayMinutes * 60_000).toISOString();
    }
  }

  return {
    isDelayed,
    delayMinutes,
    scheduledTime: formatTime(scheduledIso),
    estimatedTime: formatTime(newTimeIso || scheduledIso),
    newTimeIso: newTimeIso || scheduledIso,
  };
}

export function getTripGroup(dateIso, now = Date.now()) {
  if (!dateIso) return 'later';
  const dep = new Date(dateIso);
  if (Number.isNaN(dep.getTime())) return 'later';

  const nowDate = new Date(now);
  const startOfToday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  const startOfTomorrow = startOfToday + 24 * 3600_000;
  const endOfWeek = startOfToday + 7 * 24 * 3600_000;
  const depMs = dep.getTime();

  if (depMs < startOfTomorrow) return 'today';
  if (depMs < endOfWeek) return 'this_week';
  return 'later';
}

export function formatConnectionAlertText(connection, airports = []) {
  if (!connection) return '';
  if (connection.status === 'missed') {
    const flightNum = connection.outbound_flight_number || '';
    return flightNum
      ? `You'll miss your connecting flight ${flightNum}. We can rebook you on another flight.`
      : `You'll miss your connecting flight. We can rebook you on another flight.`;
  }
  if (connection.status === 'at_risk') {
    const city = getCityName(connection.hub_code, connection.hub_city || connection.hub_name, airports);
    const delayMins = Number(connection.inbound_delay_minutes ?? 0);
    const actualMins = Number(connection.actual_connection_minutes ?? 0);
    const mctMins = Number(connection.min_connection_minutes ?? connection.hub_mct ?? 60);
    return `Your connection in ${city} is tight. Your first flight is ${delayMins} minutes late, so you'll have ${actualMins} minutes to change planes. You need at least ${mctMins} minutes.`;
  }
  return '';
}

export function buildTrips(bookings = [], connections = []) {
  const safeBookings = Array.isArray(bookings) ? bookings : [];
  const safeConnections = Array.isArray(connections) ? connections : [];

  const bookingById = new Map();
  safeBookings.forEach((b) => {
    if (b?.id != null) bookingById.set(b.id, b);
  });

  const claimedBookingIds = new Set();
  const trips = [];

  safeConnections.forEach((c) => {
    if (!c) return;
    const inboundBooking = c.inbound_booking_id ? bookingById.get(c.inbound_booking_id) || null : null;
    const outboundBooking = c.outbound_booking_id ? bookingById.get(c.outbound_booking_id) || null : null;

    if (inboundBooking) claimedBookingIds.add(inboundBooking.id);
    if (outboundBooking) claimedBookingIds.add(outboundBooking.id);

    const depIso =
      c.inbound_departure ||
      inboundBooking?.scheduled_departure ||
      c.outbound_departure ||
      outboundBooking?.scheduled_departure;
    const sortMs = depIso ? new Date(depIso).getTime() : Number.MAX_SAFE_INTEGER;

    trips.push({
      id: `conn-${c.id}`,
      type: 'connection',
      connection: c,
      inboundBooking,
      outboundBooking,
      departureIso: depIso,
      sortTime: Number.isNaN(sortMs) ? Number.MAX_SAFE_INTEGER : sortMs,
    });
  });

  safeBookings.forEach((b) => {
    if (!b || claimedBookingIds.has(b.id)) return;
    const depIso = b.actual_departure || b.scheduled_departure;
    const sortMs = depIso ? new Date(depIso).getTime() : Number.MAX_SAFE_INTEGER;
    trips.push({
      id: `booking-${b.id}`,
      type: 'single',
      booking: b,
      departureIso: depIso,
      sortTime: Number.isNaN(sortMs) ? Number.MAX_SAFE_INTEGER : sortMs,
    });
  });

  trips.sort((a, b) => a.sortTime - b.sortTime);
  return trips;
}

export function getNextUpcomingBooking(upcomingBookings = [], now = Date.now()) {
  if (!Array.isArray(upcomingBookings) || upcomingBookings.length === 0) return null;
  const active = upcomingBookings.filter(
    (b) => b && !['cancelled', 'no_show'].includes(b.status) && !isBookingDeparted(b, now)
  );
  const pool = active.length > 0 ? active : upcomingBookings;
  return [...pool].sort((a, b) => {
    const aMs = new Date(a.actual_departure || a.scheduled_departure || 0).getTime() || Number.MAX_SAFE_INTEGER;
    const bMs = new Date(b.actual_departure || b.scheduled_departure || 0).getTime() || Number.MAX_SAFE_INTEGER;
    return aMs - bMs;
  })[0];
}

export function getMostUrgentConnection(upcomingConnections = []) {
  if (!Array.isArray(upcomingConnections) || upcomingConnections.length === 0) return null;
  const problems = upcomingConnections.filter((c) => c && (c.status === 'missed' || c.status === 'at_risk'));
  if (problems.length === 0) return null;
  return [...problems].sort((a, b) => {
    if (a.status === 'missed' && b.status !== 'missed') return -1;
    if (b.status === 'missed' && a.status !== 'missed') return 1;
    const aMs = new Date(a.inbound_departure || 0).getTime() || Number.MAX_SAFE_INTEGER;
    const bMs = new Date(b.inbound_departure || 0).getTime() || Number.MAX_SAFE_INTEGER;
    return aMs - bMs;
  })[0];
}
