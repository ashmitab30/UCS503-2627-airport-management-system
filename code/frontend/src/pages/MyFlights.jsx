import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket, LiveStatusPill } from '../context/SocketContext.jsx';
import { apiFetch } from '../api/client.js';
import SiteHeader from './SiteHeader.jsx';
import RebookConnectionModal from '../components/connections/RebookConnectionModal.jsx';
import LinkConnectionModal from '../components/connections/LinkConnectionModal.jsx';
import UnlinkConnectionModal from '../components/connections/UnlinkConnectionModal.jsx';
import CancelBookingModal from '../components/booking/CancelBookingModal.jsx';
import { formatINR } from '../utils/format.js';
import { validateAssistanceInput } from '../utils/assistanceValidation.js';
import {
  isBookingDeparted,
  isConnectionDeparted,
  isCheckInOpen,
  buildTrips,
  getMostUrgentConnection,
  getNextUpcomingBooking,
  getTripGroup,
} from './my-flights/myFlightsHelpers.js';
import NextTripCard from './my-flights/NextTripCard.jsx';
import ConnectionAlert from './my-flights/ConnectionAlert.jsx';
import FlightGroupSection from './my-flights/FlightGroupSection.jsx';
import BookingCard from './my-flights/BookingCard.jsx';
import ConnectionTripCard from './my-flights/ConnectionTripCard.jsx';
import AssistanceModal from './my-flights/AssistanceModal.jsx';

export { isBookingDeparted, isConnectionDeparted, isCheckInOpen };

export default function MyFlights({
  initialBookings = null,
  initialConnections = null,
  initialBaggage = {},
  initialActiveTab = 'upcoming',
} = {}) {
  let token = null;
  try {
    const auth = useAuth();
    token = auth?.token;
  } catch {
    // In test harness or unauthenticated fallback
  }

  let socket = null;
  try {
    const sockCtx = useSocket();
    socket = sockCtx?.socket;
  } catch {
    // In test harness
  }

  const [bookings, setBookings] = useState(initialBookings);
  const [connections, setConnections] = useState(initialConnections);
  const [airports, setAirports] = useState([]);
  const [rebookTarget, setRebookTarget] = useState(null);
  const [linkTargetBooking, setLinkTargetBooking] = useState(null);
  const [unlinkTargetConnection, setUnlinkTargetConnection] = useState(null);
  const [cancelModalBooking, setCancelModalBooking] = useState(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const [error, setError] = useState(null);
  const [actionMessage, setActionMessage] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [activeTab, setActiveTab] = useState(initialActiveTab);
  const [baggageByBooking, setBaggageByBooking] = useState(initialBaggage);

  const [assistanceModalBooking, setAssistanceModalBooking] = useState(null);
  const [assistanceType, setAssistanceType] = useState('wheelchair');
  const [assistanceNotes, setAssistanceNotes] = useState('');
  const [assistanceBusy, setAssistanceBusy] = useState(false);
  const [assistanceError, setAssistanceError] = useState(null);
  const [cancelAssistanceBusyId, setCancelAssistanceBusyId] = useState(null);

  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

  const loadBaggage = async (bookingList) => {
    if (!bookingList || !token) return;
    const map = {};
    await Promise.all(
      bookingList.map(async (b) => {
        try {
          const res = await apiFetch(`/bookings/${b.id}/baggage`, { token });
          if (res.baggage && res.baggage.length > 0) {
            map[b.id] = res.baggage;
          }
        } catch {
          // ignore error for no baggage or non-owner
        }
      })
    );
    setBaggageByBooking((prev) => ({ ...prev, ...map }));
  };

  const loadBookings = () => {
    apiFetch('/bookings/mine', { token })
      .then((data) => {
        setBookings(data.bookings);
        loadBaggage(data.bookings);
      })
      .catch((err) => setError(err.message));
  };

  const loadConnections = () => {
    apiFetch('/connections/mine', { token })
      .then((data) => setConnections(data.connections || []))
      .catch((err) => console.warn('Could not load connections:', err.message));
  };

  useEffect(() => {
    if (!token) return;
    loadBookings();
    loadConnections();
    apiFetch('/airports')
      .then((data) => setAirports(data.airports || []))
      .catch((err) => console.warn('Could not load airports:', err.message));
  }, [token]);

  useEffect(() => {
    if (!socket) return;
    const flightIds = new Set();
    (bookings || []).forEach((b) => {
      if (b?.flight_id) flightIds.add(b.flight_id);
    });
    (connections || []).forEach((c) => {
      if (c?.inbound_flight_id) flightIds.add(c.inbound_flight_id);
      if (c?.outbound_flight_id) flightIds.add(c.outbound_flight_id);
    });

    const subscribeAll = () => {
      flightIds.forEach((fId) => socket.emit('subscribe_flight', fId));
    };

    subscribeAll();
    socket.on('connect', subscribeAll);

    return () => {
      socket.off('connect', subscribeAll);
      flightIds.forEach((fId) => socket.emit('unsubscribe_flight', fId));
    };
  }, [socket, bookings, connections]);

  useEffect(() => {
    if (!socket) return;
    const onEvent = () => {
      loadBookings();
      loadConnections();
    };
    const onHoldExpired = () => {
      setActionMessage('A held booking expired and its seat was released.');
      onEvent();
    };
    socket.on('booking:hold_expired', onHoldExpired);
    socket.on('booking:cancelled', onEvent);
    socket.on('flight:delayed', onEvent);
    socket.on('delay:cascade', onEvent);
    socket.on('flight:gate_changed', onEvent);
    socket.on('flight:status_updated', onEvent);
    socket.on('connection:status_changed', onEvent);
    socket.on('baggage_updated', onEvent);
    socket.on('baggage_registered', onEvent);
    socket.on('assistance:created', onEvent);
    socket.on('assistance:updated', onEvent);
    socket.on('assistance:cancelled', onEvent);

    return () => {
      socket.off('booking:hold_expired', onHoldExpired);
      socket.off('booking:cancelled', onEvent);
      socket.off('flight:delayed', onEvent);
      socket.off('delay:cascade', onEvent);
      socket.off('flight:gate_changed', onEvent);
      socket.off('flight:status_updated', onEvent);
      socket.off('connection:status_changed', onEvent);
      socket.off('baggage_updated', onEvent);
      socket.off('baggage_registered', onEvent);
      socket.off('assistance:created', onEvent);
      socket.off('assistance:updated', onEvent);
      socket.off('assistance:cancelled', onEvent);
    };
  }, [socket]);

  const handleCheckIn = async (bookingId) => {
    setBusyId(bookingId);
    setActionMessage(null);
    setError(null);
    try {
      await apiFetch(`/bookings/${bookingId}/check-in`, { method: 'POST', token });
      setActionMessage('Check-in complete. Your boarding pass is ready.');
      loadBookings();
    } catch (err) {
      if (err.detail?.code === 'FLIGHT_DEPARTED' || err.message?.includes('departed')) {
        setError('This flight has already departed and check-in is closed.');
      } else {
        setError(err.message);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateAssistance = async (e) => {
    if (e) e.preventDefault();
    if (!assistanceModalBooking) return;

    const validation = validateAssistanceInput(assistanceType, assistanceNotes);
    if (!validation.valid) {
      setAssistanceError(validation.error);
      return;
    }

    setAssistanceBusy(true);
    setAssistanceError(null);
    try {
      await apiFetch(`/bookings/${assistanceModalBooking.id}/assistance`, {
        method: 'POST',
        token,
        body: {
          type: assistanceType,
          notes: assistanceNotes.trim() || undefined,
        },
      });
      setActionMessage('Special assistance request submitted. You have been assigned Priority Boarding (Group 1).');
      setAssistanceModalBooking(null);
      setAssistanceType('wheelchair');
      setAssistanceNotes('');
      loadBookings();
    } catch (err) {
      setAssistanceError(err.message || 'Could not submit assistance request');
    } finally {
      setAssistanceBusy(false);
    }
  };

  const handleCancelAssistance = async (booking) => {
    if (!booking?.assistance_id) return;
    setCancelAssistanceBusyId(booking.id);
    setActionMessage(null);
    setError(null);
    try {
      await apiFetch(`/bookings/assistance/${booking.assistance_id}/cancel`, {
        method: 'POST',
        token,
      });
      setActionMessage('Special assistance request cancelled.');
      loadBookings();
    } catch (err) {
      setError(err.message || 'Could not cancel assistance request');
    } finally {
      setCancelAssistanceBusyId(null);
    }
  };

  const handleConfirmHold = async (bookingId) => {
    setBusyId(bookingId);
    setActionMessage(null);
    setError(null);
    try {
      await apiFetch(`/bookings/${bookingId}/confirm-payment`, {
        method: 'POST',
        token,
        body: { payment_method: 'mock_card' },
      });
      setActionMessage('Seat reservation confirmed and mock payment processed.');
      loadBookings();
    } catch (err) {
      if (err.detail?.code === 'FLIGHT_DEPARTED' || err.message?.includes('departed')) {
        setError('This flight departed while your seat was held and can no longer be confirmed.');
      } else if (err.detail?.code === 'DUPLICATE_BOOKING' || err.detail?.code === 'TIME_CONFLICT') {
        const flightNum = err.detail?.conflicting_flight_number;
        const suffix = flightNum && !err.message?.includes(flightNum) ? ` (Conflicting flight: ${flightNum})` : '';
        setError(`${err.message}${suffix}`);
      } else {
        setError(err.message);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenCancelModal = (booking) => {
    setCancelModalBooking(booking);
    setCancelError(null);
  };

  const handleCloseCancelModal = () => {
    if (cancelLoading) return;
    setCancelModalBooking(null);
    setCancelError(null);
  };

  const handleConfirmCancel = async () => {
    if (!cancelModalBooking || cancelLoading) return;
    const bookingId = cancelModalBooking.id;
    setCancelLoading(true);
    setCancelError(null);
    setBusyId(bookingId);
    setActionMessage(null);
    setError(null);
    try {
      const res = await apiFetch(`/bookings/${bookingId}/cancel`, { method: 'POST', token });
      setActionMessage(
        res.refund
          ? `Booking cancelled. Mock refund of ${formatINR(Math.round(Number(res.refund.amount) * 100))} processed.`
          : 'Booking cancelled.'
      );
      setCancelModalBooking(null);
      loadBookings();
    } catch (err) {
      setCancelError(err.message || 'Could not cancel booking.');
    } finally {
      setCancelLoading(false);
      setBusyId(null);
    }
  };

  const upcomingBookings = bookings ? bookings.filter((b) => !isBookingDeparted(b)) : [];
  const pastBookings = bookings ? bookings.filter((b) => isBookingDeparted(b)) : [];

  const upcomingConnections = connections ? connections.filter((c) => !isConnectionDeparted(c)) : [];
  const pastConnections = connections ? connections.filter((c) => isConnectionDeparted(c)) : [];

  const upcomingTrips = buildTrips(upcomingBookings, upcomingConnections);
  const pastTrips = buildTrips(pastBookings, pastConnections);

  const nextUpcomingBooking = getNextUpcomingBooking(upcomingBookings);
  const urgentConnection = getMostUrgentConnection(upcomingConnections);

  const groupedUpcoming = {
    today: [],
    this_week: [],
    later: [],
  };
  upcomingTrips.forEach((trip) => {
    const grp = getTripGroup(trip.departureIso);
    groupedUpcoming[grp].push(trip);
  });

  const renderTripCard = (trip, isPast) => {
    if (trip.type === 'connection') {
      return (
        <ConnectionTripCard
          key={trip.id}
          connection={trip.connection}
          inboundBooking={trip.inboundBooking}
          outboundBooking={trip.outboundBooking}
          isPast={isPast}
          airports={airports}
          baggageByBooking={baggageByBooking}
          cancelAssistanceBusyId={cancelAssistanceBusyId}
          onSeeOtherFlights={(conn) => setRebookTarget(conn)}
          onRemoveConnection={(conn) => setUnlinkTargetConnection(conn)}
          onCancelAssistance={handleCancelAssistance}
        />
      );
    }

    const b = trip.booking;
    return (
      <BookingCard
        key={trip.id}
        booking={b}
        isPast={isPast}
        upcomingBookings={upcomingBookings}
        upcomingConnections={upcomingConnections}
        airports={airports}
        bags={baggageByBooking[b.id]}
        busyId={busyId}
        cancelAssistanceBusyId={cancelAssistanceBusyId}
        apiUrl={API_URL}
        token={token}
        onConfirmHold={handleConfirmHold}
        onCheckIn={handleCheckIn}
        onOpenCancelModal={handleOpenCancelModal}
        onOpenLinkModal={(booking) => setLinkTargetBooking(booking)}
        onOpenAssistanceModal={(booking) => {
          setAssistanceModalBooking(booking);
          setAssistanceType('wheelchair');
          setAssistanceNotes('');
          setAssistanceError(null);
        }}
        onCancelAssistance={handleCancelAssistance}
      />
    );
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--color-background)' }}>
      <SiteHeader />

      <main style={{ maxWidth: 960, width: '100%', margin: '2rem auto 4rem', padding: '0 24px', flex: 1 }}>
        {/* Compact Page Title */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-200/80">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 font-display m-0">
              My Flights
            </h1>
            <p className="text-sm text-slate-600 mt-1 mb-0">
              Your upcoming trips, boarding passes, and flight updates.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <LiveStatusPill />
            <Link to="/book" className="btn-primary-aero" style={{ padding: '10px 20px', fontSize: '13.5px' }}>
              <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>
                add
              </span>
              <span>Book New Flight</span>
            </Link>
          </div>
        </div>

        {/* Tab Selection: Upcoming vs Past */}
        <div style={{ display: 'flex', gap: '10px', marginBottom: '24px' }}>
          <button
            type="button"
            onClick={() => {
              setActiveTab('upcoming');
              setError(null);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '9px 20px',
              borderRadius: '999px',
              border: 'none',
              background: activeTab === 'upcoming' ? 'var(--color-primary)' : 'rgba(255, 255, 255, 0.8)',
              color: activeTab === 'upcoming' ? '#ffffff' : 'var(--color-slate)',
              fontWeight: 700,
              fontSize: '13px',
              cursor: 'pointer',
              boxShadow: activeTab === 'upcoming' ? '0 2px 8px rgba(29, 99, 255, 0.25)' : 'none',
              transition: 'all 0.2s ease',
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>
              flight_takeoff
            </span>
            <span>Upcoming Flights ({bookings ? upcomingTrips.length : 0})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('past');
              setError(null);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '9px 20px',
              borderRadius: '999px',
              border: 'none',
              background: activeTab === 'past' ? 'var(--color-primary)' : 'rgba(255, 255, 255, 0.8)',
              color: activeTab === 'past' ? '#ffffff' : 'var(--color-slate)',
              fontWeight: 700,
              fontSize: '13px',
              cursor: 'pointer',
              boxShadow: activeTab === 'past' ? '0 2px 8px rgba(29, 99, 255, 0.25)' : 'none',
              transition: 'all 0.2s ease',
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>
              history
            </span>
            <span>Past Flights ({bookings ? pastTrips.length : 0})</span>
          </button>
        </div>

        {actionMessage && (
          <div style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid #10b981', color: '#10b981', padding: '12px 18px', borderRadius: '12px', marginBottom: '20px', fontSize: '13px', fontWeight: 600 }}>
            {actionMessage}
          </div>
        )}

        {error && (
          <div role="alert" style={{ background: 'rgba(239, 68, 68, 0.12)', border: '1px solid #ef4444', color: '#b91c1c', padding: '12px 18px', borderRadius: '12px', marginBottom: '20px', fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>
              error
            </span>
            <span>{error}</span>
          </div>
        )}

        {!error && bookings === null && (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--color-slate)' }}>
            <p>Loading flight itineraries…</p>
          </div>
        )}

        {activeTab === 'upcoming' && (
          <>
            <NextTripCard
              booking={nextUpcomingBooking}
              busyId={busyId}
              onCheckIn={handleCheckIn}
            />

            <ConnectionAlert
              connection={urgentConnection}
              airports={airports}
              onSeeOtherFlights={(conn) => setRebookTarget(conn)}
            />

            {bookings && upcomingTrips.length === 0 ? (
              <div className="ticket-notch-card" style={{ padding: '40px', textAlign: 'center', color: 'var(--color-slate)' }}>
                <span className="material-symbols-outlined" style={{ fontSize: '48px', color: 'var(--color-outline-variant)', marginBottom: '12px' }}>
                  luggage
                </span>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '0 0 6px', fontFamily: 'var(--font-display)' }}>
                  No upcoming flight bookings found
                </h3>
                <p style={{ margin: '0 0 20px', fontSize: '14px' }}>
                  You don&apos;t have any upcoming journeys right now. Ready to explore?
                </p>
                <Link to="/book" className="btn-primary-aero">
                  Book a Flight Now
                </Link>
              </div>
            ) : (
              <>
                <FlightGroupSection title="Today" count={groupedUpcoming.today.length}>
                  {groupedUpcoming.today.map((trip) => renderTripCard(trip, false))}
                </FlightGroupSection>

                <FlightGroupSection title="This week" count={groupedUpcoming.this_week.length}>
                  {groupedUpcoming.this_week.map((trip) => renderTripCard(trip, false))}
                </FlightGroupSection>

                <FlightGroupSection title="Later" count={groupedUpcoming.later.length}>
                  {groupedUpcoming.later.map((trip) => renderTripCard(trip, false))}
                </FlightGroupSection>
              </>
            )}
          </>
        )}

        {activeTab === 'past' && (
          <>
            {bookings && pastTrips.length === 0 ? (
              <div className="ticket-notch-card" style={{ padding: '40px', textAlign: 'center', color: 'var(--color-slate)' }}>
                <span className="material-symbols-outlined" style={{ fontSize: '48px', color: 'var(--color-outline-variant)', marginBottom: '12px' }}>
                  history
                </span>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '0 0 6px', fontFamily: 'var(--font-display)' }}>
                  No past flight journeys found
                </h3>
                <p style={{ margin: '0 0 20px', fontSize: '14px' }}>
                  Your historical flights and past booking records will appear here.
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                {pastTrips.map((trip) => renderTripCard(trip, true))}
              </div>
            )}
          </>
        )}

        <CancelBookingModal
          isOpen={Boolean(cancelModalBooking)}
          booking={cancelModalBooking}
          onClose={handleCloseCancelModal}
          onConfirm={handleConfirmCancel}
          loading={cancelLoading}
          error={cancelError}
        />

        <RebookConnectionModal
          connection={rebookTarget}
          isOpen={Boolean(rebookTarget)}
          onClose={() => setRebookTarget(null)}
          onSuccess={() => {
            setActionMessage('Connection rebooked. Your updated trip is now active.');
            loadBookings();
            loadConnections();
          }}
        />

        <LinkConnectionModal
          isOpen={Boolean(linkTargetBooking)}
          sourceBooking={linkTargetBooking}
          allBookings={upcomingBookings}
          airports={airports}
          existingConnections={upcomingConnections}
          onClose={() => setLinkTargetBooking(null)}
          onSuccess={() => {
            setActionMessage('Flights linked as a connection.');
            loadBookings();
            loadConnections();
          }}
        />

        <UnlinkConnectionModal
          isOpen={Boolean(unlinkTargetConnection)}
          connection={unlinkTargetConnection}
          passengerMode={true}
          onClose={() => setUnlinkTargetConnection(null)}
          onSuccess={() => {
            setActionMessage('Connection removed. Your flight bookings remain confirmed and active.');
            loadBookings();
            loadConnections();
          }}
        />

        <AssistanceModal
          booking={assistanceModalBooking}
          assistanceType={assistanceType}
          setAssistanceType={setAssistanceType}
          assistanceNotes={assistanceNotes}
          setAssistanceNotes={setAssistanceNotes}
          assistanceBusy={assistanceBusy}
          assistanceError={assistanceError}
          onClose={() => {
            setAssistanceModalBooking(null);
            setAssistanceError(null);
          }}
          onSubmit={handleCreateAssistance}
        />
      </main>
    </div>
  );
}
