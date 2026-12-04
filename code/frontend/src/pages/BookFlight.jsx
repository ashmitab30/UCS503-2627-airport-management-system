/**
 * BookFlight — orchestrator for the 4-step booking flow:
 *   search → results → seat+hold → confirmed
 *
 * Step 2 uses POST /bookings/hold (timed 10-min hold).
 * Step 3 uses POST /bookings/:id/confirm-payment (mock payment).
 * UI subcomponents match Stitch screens c5c9a568520849df9dfbead3d474cfc6
 * and 43f3c451383540d481c4f25bf8ae6b61.
 */
import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import SiteHeader from './SiteHeader.jsx';
import PageContainer from '../components/common/PageContainer.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { apiFetch } from '../api/client.js';
import { styles } from '../styles.js';
import FlightSearchFilters from '../components/booking/FlightSearchFilters.jsx';
import FlightSearchResults from '../components/booking/FlightSearchResults.jsx';
import SeatDeckMap from '../components/booking/SeatDeckMap.jsx';
import BookingHoldModal from '../components/booking/BookingHoldModal.jsx';
import BookingConfirmation from '../components/booking/BookingConfirmation.jsx';
import { formatINR, formatDate, formatTime, dayOffsetLabel } from '../utils/format.js';

export default function BookFlight() {
  const { token } = useAuth();
  const { socket } = useSocket() || {};
  const location = useLocation();

  // ── Search state ──────────────────────────────────────────────────────────
  const [origin, setOrigin] = useState('DEL');
  const [destination, setDestination] = useState('BOM');
  const [date, setDate] = useState('');
  const [seatClass, setSeatClass] = useState('economy');
  const [flights, setFlights] = useState([]);

  // ── Seat selection state ──────────────────────────────────────────────────
  const [selectedFlight, setSelectedFlight] = useState(null);
  const [seats, setSeats] = useState([]);
  const [selectedSeat, setSelectedSeat] = useState(null);
  const [assistanceType, setAssistanceType] = useState('');
  const [assistanceNotes, setAssistanceNotes] = useState('');

  // ── Hold state ────────────────────────────────────────────────────────────
  const [heldBooking, setHeldBooking] = useState(null); // { id, held_until, ... }

  // ── Confirmation state ────────────────────────────────────────────────────
  const [confirmedBooking, setConfirmedBooking] = useState(null);

  // ── Shared UI state ───────────────────────────────────────────────────────
  const [step, setStep] = useState('search'); // search | results | seat | hold | confirmed
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Subscribe to flight room while seat map is open; unsubscribe when leaving
  useEffect(() => {
    if (!socket || step !== 'seat' || !selectedFlight?.id) return;
    const fId = selectedFlight.id;

    const subscribe = () => {
      socket.emit('subscribe_flight', fId);
    };

    const handleSeatEvent = (payload) => {
      if (!payload || Number(payload.flightId) !== Number(fId) || !payload.seatId) return;
      const isReleased = payload.status === 'cancelled' || payload.status === 'available';
      setSeats((prev) =>
        prev.map((s) =>
          s.id === payload.seatId
            ? { ...s, is_booked: !isReleased, is_available: isReleased }
            : s
        )
      );
    };

    subscribe();
    socket.on('connect', subscribe);
    socket.on('seat:held', handleSeatEvent);
    socket.on('seat:released', handleSeatEvent);
    socket.on('booking:created', handleSeatEvent);
    socket.on('booking:cancelled', handleSeatEvent);

    return () => {
      socket.emit('unsubscribe_flight', fId);
      socket.off('connect', subscribe);
      socket.off('seat:held', handleSeatEvent);
      socket.off('seat:released', handleSeatEvent);
      socket.off('booking:created', handleSeatEvent);
      socket.off('booking:cancelled', handleSeatEvent);
    };
  }, [socket, step, selectedFlight?.id]);

  // Handle hold expiry for the current user's held booking
  useEffect(() => {
    if (!socket) return;
    const handleHoldExpired = (payload) => {
      if (heldBooking && Number(payload?.bookingId) === Number(heldBooking.id)) {
        setHeldBooking(null);
        setSelectedSeat(null);
        setStep('seat');
        setError('Your seat hold expired. Please select a seat again.');
      }
    };
    socket.on('booking:hold_expired', handleHoldExpired);
    return () => {
      socket.off('booking:hold_expired', handleHoldExpired);
    };
  }, [socket, heldBooking]);

  // Pre-fill search from query params (e.g. from FlightTracking link)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const originParam = params.get('origin');
    const destParam = params.get('dest');
    const dateParam = params.get('date');
    if (originParam) setOrigin(originParam);
    if (destParam) setDestination(destParam);
    if (dateParam) setDate(dateParam);
    if (originParam || destParam) {
      runSearch(originParam || origin, destParam || destination, dateParam || date, seatClass);
    }
  }, [location.search]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Handlers ──────────────────────────────────────────────────────────────

  async function runSearch(orig, dest, dt, cls) {
    setError(null);
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (orig) params.set('origin', orig);
      if (dest) params.set('destination', dest);
      if (dt) params.set('date', dt);
      if (cls) params.set('class', cls);
      const data = await apiFetch(`/bookings/search-flights?${params.toString()}`, { token });
      const nowMs = Date.now();
      const activeFlights = (data.flights || []).filter((f) => {
        if (f.has_departed) return false;
        if (['cancelled', 'departed', 'landed'].includes(f.status)) return false;
        return new Date(f.scheduled_departure).getTime() > nowMs;
      });
      setFlights(activeFlights);
      setStep('results');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleSearch(e) {
    e.preventDefault();
    runSearch(origin, destination, date, seatClass);
  }

  function handleSwap() {
    setOrigin(destination);
    setDestination(origin);
  }

  async function handleSelectFlight(flight, cls) {
    setError(null);
    const nowMs = Date.now();
    if (flight.has_departed || new Date(flight.scheduled_departure).getTime() <= nowMs || ['cancelled', 'departed', 'landed'].includes(flight.status)) {
      setError('This flight has already departed and is no longer available for booking. Please select an upcoming flight.');
      return;
    }
    setSelectedFlight(flight);
    setSelectedSeat(null);
    setAssistanceType('');
    setAssistanceNotes('');
    setLoading(true);
    try {
      const data = await apiFetch(`/bookings/flights/${flight.id}/seats`, { token });
      // Filter to selected class (or show all if no filter)
      const filtered = cls ? data.seats.filter((s) => s.class === cls) : data.seats;
      setSeats(filtered.length > 0 ? filtered : data.seats);
      const firstAvail = data.seats.find((s) => s.is_available && (!cls || s.class === cls));
      if (firstAvail) setSelectedSeat(firstAvail);
      setStep('seat');
    } catch (err) {
      if (err.detail?.code === 'FLIGHT_DEPARTED' || err.message?.includes('departed')) {
        setError('This flight has already departed and is no longer available for booking. Please choose another flight.');
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleHoldSeat() {
    if (!selectedSeat) {
      setError('Please select a seat from the cabin map.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch('/bookings/hold', {
        method: 'POST',
        token,
        body: {
          flight_id: selectedFlight.id,
          seat_id: selectedSeat.id,
          assistance_type: assistanceType || undefined,
          assistance_notes: assistanceNotes || undefined,
        },
      });
      setHeldBooking(data.booking);
      setStep('hold');
    } catch (err) {
      if (err.detail?.code === 'FLIGHT_DEPARTED' || err.message?.includes('departed')) {
        setError('This flight has already departed and is no longer available for booking. Please select an upcoming flight.');
      } else if (err.detail?.code === 'FLIGHT_CANCELLED' || err.message?.includes('cancelled')) {
        setError('This flight is cancelled and cannot be booked. Please select an upcoming flight.');
      } else if (err.detail?.code === 'DUPLICATE_BOOKING' || err.detail?.code === 'TIME_CONFLICT') {
        const flightNum = err.detail?.conflicting_flight_number;
        const suffix = flightNum && !err.message?.includes(flightNum) ? ` (Conflicting flight: ${flightNum})` : '';
        setError(`${err.message}${suffix}`);
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmPayment() {
    if (!heldBooking) return;
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch(`/bookings/${heldBooking.id}/confirm-payment`, {
        method: 'POST',
        token,
        body: { payment_method: 'mock_card' },
      });
      if (assistanceType) {
        try {
          await apiFetch(`/bookings/${heldBooking.id}/assistance`, {
            method: 'POST',
            token,
            body: {
              type: assistanceType,
              notes: assistanceNotes.trim() || undefined,
            },
          });
        } catch (assistErr) {
          setError(
            `Booking confirmed, but your special assistance request could not be saved: ${assistErr.message}. You can request it from My Flights.`
          );
        }
      }
      setConfirmedBooking({ ...data.booking, payment: data.payment });
      setAssistanceType('');
      setAssistanceNotes('');
      setStep('confirmed');
    } catch (err) {
      if (err.detail?.code === 'FLIGHT_DEPARTED' || err.message?.includes('departed')) {
        setError('This flight departed while your seat was held and can no longer be confirmed. Please select an upcoming flight.');
      } else if (err.detail?.code === 'DUPLICATE_BOOKING' || err.detail?.code === 'TIME_CONFLICT') {
        const flightNum = err.detail?.conflicting_flight_number;
        const suffix = flightNum && !err.message?.includes(flightNum) ? ` (Conflicting flight: ${flightNum})` : '';
        setError(`${err.message}${suffix}`);
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }

  function handleHoldExpired() {
    setHeldBooking(null);
    setSelectedSeat(null);
    setAssistanceType('');
    setAssistanceNotes('');
    setStep('search');
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--color-background)' }}>
      <SiteHeader />

      {/* Hero */}
      <div className="aero-hero-light" style={{ borderRadius: 0, padding: '48px 32px 72px' }}>
        <div className="map-dots-ambient" />
        <div style={{ maxWidth: 840, margin: '0 auto', textAlign: 'center', position: 'relative', zIndex: 2 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '6px 16px', borderRadius: '999px', background: 'rgba(255,255,255,0.85)', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--color-primary)', marginBottom: '14px' }}>
            <span className="pulse-radar-dot" />
            <span>Flight Booking &amp; Passenger Dispatch</span>
          </div>
          <h1 style={{ fontSize: '2.5rem', fontWeight: 800, margin: 0, letterSpacing: '-0.025em', fontFamily: 'var(--font-display)', color: 'var(--color-on-surface)' }}>
            Where will you fly next?
          </h1>
          <p style={{ color: 'var(--color-on-surface-variant)', fontSize: '1.05rem', margin: '8px auto 0', maxWidth: 540 }}>
            Real-time flight schedule availability, interactive deck seating, and specialised passenger care.
          </p>
        </div>
      </div>

      <PageContainer>

        {/* Step 1 — always visible search bar */}
        <div className="-mt-[72px] relative z-10">
          <FlightSearchFilters
            origin={origin}
            destination={destination}
            date={date}
            seatClass={seatClass}
            loading={loading}
            onOriginChange={setOrigin}
            onDestinationChange={setDestination}
            onDateChange={setDate}
            onClassChange={setSeatClass}
            onSwap={handleSwap}
            onSubmit={handleSearch}
          />
        </div>

        {error && (
          <div
            role="alert"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '14px 20px',
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid #ef4444',
              borderRadius: '12px',
              color: '#b91c1c',
              fontSize: '13.5px',
              fontWeight: 600,
              marginBottom: '20px',
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '20px', color: '#ef4444' }}>
              error
            </span>
            <span>{error}</span>
          </div>
        )}

        {/* Step 2 — results */}
        {step === 'results' && (
          <FlightSearchResults
            flights={flights}
            origin={origin}
            destination={destination}
            seatClass={seatClass}
            onSelectFlight={handleSelectFlight}
          />
        )}

        {/* Step 3 — seat selection */}
        {step === 'seat' && selectedFlight && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '28px', alignItems: 'start' }}>
            {/* Left: flight summary + proceed CTA */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div className="ticket-notch-card">
                <div style={{ padding: '20px 24px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="status-pill status-pill-blue">Flight {selectedFlight.flight_number}</span>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-primary)' }}>
                        {formatDate(selectedFlight.scheduled_departure)}
                      </span>
                    </div>
                    <button type="button" onClick={() => setStep('results')} style={{ background: 'none', border: 'none', color: 'var(--color-primary)', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>
                      ← Change Flight
                    </button>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <div>
                      <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--color-primary)', fontFamily: 'var(--font-display)', lineHeight: 1 }}>{selectedFlight.origin_code}</div>
                      <span style={{ fontSize: '12px', color: 'var(--color-slate)' }}>{formatTime(selectedFlight.scheduled_departure)}</span>
                    </div>
                    <span className="material-symbols-outlined" style={{ fontSize: '28px', color: 'var(--color-outline)' }}>flight_takeoff</span>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--color-secondary)', fontFamily: 'var(--font-display)', lineHeight: 1 }}>{selectedFlight.dest_code}</div>
                      <span style={{ fontSize: '12px', color: 'var(--color-slate)' }}>
                        {formatTime(selectedFlight.scheduled_arrival)}{dayOffsetLabel(selectedFlight.scheduled_departure, selectedFlight.scheduled_arrival) ? ` (${dayOffsetLabel(selectedFlight.scheduled_departure, selectedFlight.scheduled_arrival)})` : ''}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="ticket-notch-row"><div className="ticket-notch-left" /><div className="ticket-perf-line" /><div className="ticket-notch-right" /></div>
                <div style={{ padding: '12px 24px', background: 'var(--color-surface-low)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--color-outline)', display: 'block' }}>Selected Seat</span>
                    <span style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--color-primary)', fontFamily: 'var(--font-display)' }}>{selectedSeat?.seat_number ?? 'None'}</span>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--color-outline)', display: 'block' }}>Total Fare</span>
                    <span style={{ fontSize: '1.4rem', fontWeight: 800, fontFamily: 'var(--font-display)' }}>
                      {selectedSeat ? formatINR(selectedSeat.price_cents) : '—'}
                    </span>
                  </div>
                </div>
              </div>

              <button
                className="btn-primary-aero"
                onClick={handleHoldSeat}
                disabled={loading || !selectedSeat}
                style={{ padding: '14px 32px', fontSize: '15px' }}
              >
                <span>{loading ? 'Holding Seat…' : 'Hold Seat & Continue'}</span>
                <span className="material-symbols-outlined" style={{ fontSize: '20px' }}>lock_clock</span>
              </button>
            </div>

            {/* Right: seat map */}
            <SeatDeckMap
              seats={seats}
              selectedSeat={selectedSeat}
              onSelectSeat={setSelectedSeat}
            />
          </div>
        )}

        {/* Step 4 — hold checkout */}
        {step === 'hold' && heldBooking && selectedFlight && (
          <div style={{ maxWidth: 680, margin: '0 auto' }}>
            <BookingHoldModal
              flight={selectedFlight}
              seat={selectedSeat}
              assistanceType={assistanceType}
              assistanceNotes={assistanceNotes}
              heldUntil={heldBooking.held_until}
              onAssistanceChange={setAssistanceType}
              onNotesChange={setAssistanceNotes}
              onConfirm={handleConfirmPayment}
              onExpired={handleHoldExpired}
              loading={loading}
              error={error}
            />
          </div>
        )}

        {/* Step 5 — confirmed */}
        {step === 'confirmed' && confirmedBooking && (
          <BookingConfirmation booking={confirmedBooking} />
        )}

      </PageContainer>
    </div>
  );
}
