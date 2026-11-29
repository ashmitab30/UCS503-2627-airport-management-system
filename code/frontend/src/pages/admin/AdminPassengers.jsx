import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiFetch } from '../../api/client.js';
import { styles, colors, statusBadgeStyle } from '../../styles.js';
import { formatDate, formatDateTime } from '../../utils/format.js';

const PAGE_SIZE = 25;

export default function AdminPassengers() {
  const { token } = useAuth();
  const [passengers, setPassengers] = useState(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [page, setPage] = useState(0);

  const [selectedPassenger, setSelectedPassenger] = useState(null);
  const [bookings, setBookings] = useState(null);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingsError, setBookingsError] = useState(null);
  const activeBookingRequestRef = useRef(0);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedQuery) return;
    const timer = setTimeout(() => {
      setPage(0);
      setDebouncedQuery(trimmed);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedQuery]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(page * PAGE_SIZE),
    });
    if (debouncedQuery) {
      params.set('q', debouncedQuery);
    }

    apiFetch(`/passengers?${params.toString()}`, { token })
      .then((d) => {
        if (!active) return;
        setPassengers(d.passengers || []);
        setTotal(typeof d.total === 'number' ? d.total : (d.passengers || []).length);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token, page, debouncedQuery]);

  function handleSelectPassenger(passenger) {
    const requestId = activeBookingRequestRef.current + 1;
    activeBookingRequestRef.current = requestId;

    setSelectedPassenger(passenger);
    setBookings(null);
    setBookingsError(null);
    setBookingsLoading(true);

    apiFetch(`/passengers/${passenger.id}/bookings`, { token })
      .then((d) => {
        if (activeBookingRequestRef.current !== requestId) return;
        setBookings(d.bookings || []);
        setBookingsLoading(false);
      })
      .catch((err) => {
        if (activeBookingRequestRef.current !== requestId) return;
        setBookingsError(err.message);
        setBookingsLoading(false);
      });
  }

  function handleClosePanel() {
    activeBookingRequestRef.current += 1;
    setSelectedPassenger(null);
    setBookings(null);
    setBookingsError(null);
    setBookingsLoading(false);
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startItem = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const endItem = Math.min(total, (page + 1) * PAGE_SIZE);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
        <h1 style={{ ...styles.title, marginBottom: 0 }}>Passengers</h1>
        <input
          type="search"
          aria-label="Search passengers"
          placeholder="Search name or email…"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          style={{ ...styles.input, minWidth: 260 }}
        />
      </div>

      {error && <p style={styles.error}>{error}</p>}
      {!error && loading && passengers === null && <p style={styles.muted}>Loading…</p>}

      {passengers && (
        <div style={styles.card}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: `1px solid ${colors.line}` }}>
                <th style={{ padding: '0.5rem' }}>Name</th>
                <th style={{ padding: '0.5rem' }}>Email</th>
                <th style={{ padding: '0.5rem' }}>Bookings</th>
                <th style={{ padding: '0.5rem' }}>Upcoming</th>
                <th style={{ padding: '0.5rem' }}>Joined</th>
              </tr>
            </thead>
            <tbody>
              {passengers.map((p) => {
                const isSelected = selectedPassenger?.id === p.id;
                return (
                  <tr
                    key={p.id}
                    onClick={() => handleSelectPassenger(p)}
                    style={{
                      borderBottom: `1px solid ${colors.lineSoft}`,
                      cursor: 'pointer',
                      background: isSelected ? colors.surfaceLow : undefined,
                    }}
                  >
                    <td style={{ padding: '0.5rem', fontWeight: isSelected ? 600 : 400 }}>{p.name}</td>
                    <td style={{ padding: '0.5rem' }}>{p.email}</td>
                    <td style={{ padding: '0.5rem' }}>{p.booking_count}</td>
                    <td style={{ padding: '0.5rem' }}>{p.upcoming_booking_count}</td>
                    <td style={{ padding: '0.5rem' }}>{formatDate(p.created_at)}</td>
                  </tr>
                );
              })}
              {passengers.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ padding: '1rem', color: colors.muted }}>
                    {debouncedQuery ? 'No matching passenger accounts.' : 'No passenger accounts yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: '1rem',
              paddingTop: '0.75rem',
              borderTop: `1px solid ${colors.lineSoft}`,
              fontSize: '0.85rem',
            }}
          >
            <span style={styles.muted}>
              {loading
                ? 'Loading…'
                : total === 0
                  ? '0 passengers'
                  : `Showing ${startItem}–${endItem} of ${total}`}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                style={styles.buttonSecondary}
                disabled={page === 0 || loading}
                onClick={() => setPage((prev) => Math.max(0, prev - 1))}
              >
                Previous
              </button>
              <span style={styles.muted}>
                Page {page + 1} of {totalPages}
              </span>
              <button
                type="button"
                style={styles.buttonSecondary}
                disabled={(page + 1) * PAGE_SIZE >= total || loading}
                onClick={() => setPage((prev) => prev + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedPassenger && (
        <div style={styles.card} role="region" aria-label="Passenger bookings">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '1rem' }}>
            <div>
              <h2 style={{ ...styles.cardTitle, marginBottom: '0.2rem' }}>{selectedPassenger.name}</h2>
              <div style={styles.muted}>{selectedPassenger.email}</div>
            </div>
            <button type="button" style={styles.buttonSecondary} onClick={handleClosePanel}>
              Close
            </button>
          </div>

          {bookingsLoading && <p style={styles.muted}>Loading bookings…</p>}
          {bookingsError && <p style={styles.error}>{bookingsError}</p>}

          {!bookingsLoading && !bookingsError && bookings && (
            bookings.length === 0 ? (
              <p style={styles.muted}>No bookings for this passenger.</p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: `1px solid ${colors.line}` }}>
                    <th style={{ padding: '0.5rem' }}>Booking Ref</th>
                    <th style={{ padding: '0.5rem' }}>Flight</th>
                    <th style={{ padding: '0.5rem' }}>Route</th>
                    <th style={{ padding: '0.5rem' }}>Date</th>
                    <th style={{ padding: '0.5rem' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((b) => (
                    <tr key={b.id} style={{ borderBottom: `1px solid ${colors.lineSoft}` }}>
                      <td style={{ padding: '0.5rem' }}>{b.booking_ref}</td>
                      <td style={{ padding: '0.5rem' }}>{b.flight_number}</td>
                      <td style={{ padding: '0.5rem' }}>{b.origin_code} → {b.dest_code}</td>
                      <td style={{ padding: '0.5rem' }}>{formatDateTime(b.scheduled_departure)}</td>
                      <td style={{ padding: '0.5rem' }}>
                        <span style={statusBadgeStyle(b.status)}>{b.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}
        </div>
      )}
    </div>
  );
}
