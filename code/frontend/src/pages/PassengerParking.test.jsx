// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../api/client.js', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({
    user: { id: 1, name: 'Passenger', role: 'passenger', email: 'pass@example.com' },
    token: 'mock-token',
    logout: vi.fn(),
  }),
}));

vi.mock('../context/SocketContext.jsx', () => ({
  useSocket: () => ({ socket: null }),
  LiveStatusPill: () => <span data-testid="live-pill">Live</span>,
}));

vi.mock('./SiteHeader.jsx', () => ({
  default: () => <header data-testid="site-header" />,
}));

vi.mock('../components/common/AirportSelect.jsx', () => ({
  default: ({ label, value, onChange, airports = [] }) => (
    <select
      aria-label={label || 'Select Airport'}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {airports.map((a) => (
        <option key={a.id} value={String(a.id)}>
          {a.code} · {a.name}
        </option>
      ))}
    </select>
  ),
}));

vi.mock('../components/common/DateTimePicker.jsx', () => ({
  default: ({ label, value, onChange }) => (
    <label>
      <span>{label}</span>
      <input
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  ),
}));

import { apiFetch } from '../api/client.js';
import PassengerParking from './PassengerParking.jsx';

const SAMPLE_AIRPORTS = [
  { id: 1, code: 'DEL', name: 'Indira Gandhi International', city: 'Delhi' },
];

const SAMPLE_LOTS = [
  {
    id: 10,
    name: 'Terminal 3 Multi-Level (P1)',
    airport_code: 'DEL',
    airport_name: 'Indira Gandhi International',
    hourly_rate: 120,
    hours: 8,
    estimated_cost: 960,
    free_slots: 34,
    total_slots: 120,
  },
  {
    id: 11,
    name: 'Economy Surface Lot (P4)',
    airport_code: 'DEL',
    airport_name: 'Indira Gandhi International',
    hourly_rate: 60,
    hours: 8,
    estimated_cost: 480,
    free_slots: 0,
    total_slots: 200,
  },
];

const FUTURE_FROM = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
const FUTURE_UNTIL = new Date(Date.now() + 32 * 3600 * 1000).toISOString();
const PAST_FROM = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
const PAST_UNTIL = new Date(Date.now() - 40 * 3600 * 1000).toISOString();
const SOONER_FROM = new Date(Date.now() + 6 * 3600 * 1000).toISOString();
const SOONER_UNTIL = new Date(Date.now() + 10 * 3600 * 1000).toISOString();

const SAMPLE_BOOKINGS = [
  {
    id: 50,
    booking_ref: 'PK-9001',
    slot_number: 'B2-44',
    lot_name: 'Terminal 3 Multi-Level (P1)',
    airport_code: 'DEL',
    status: 'reserved',
    vehicle_number: 'MH12AB1234',
    reserved_from: FUTURE_FROM,
    reserved_until: FUTURE_UNTIL,
    amount_paid: '960.00',
  },
];

describe('PassengerParking page (Stitch rebuild)', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    cleanup();
  });

  it('renders zone availability, disabled Full zone, price estimate with real numbers, and excludes removed Stitch strings', async () => {
    apiFetch.mockImplementation((path) => {
      if (path === '/airports') return Promise.resolve({ airports: SAMPLE_AIRPORTS });
      if (path.startsWith('/parking/lots?')) return Promise.resolve({ lots: SAMPLE_LOTS });
      if (path === '/parking/bookings/mine') return Promise.resolve({ bookings: SAMPLE_BOOKINGS });
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <PassengerParking />
      </MemoryRouter>
    );

    await waitFor(
      () => {
        expect(screen.getAllByText('Terminal 3 Multi-Level (P1)').length).toBeGreaterThan(0);
        expect(screen.getByText('Economy Surface Lot (P4)')).toBeDefined();
      },
      { timeout: 5000 }
    );

    expect(screen.getByText('34 of 120 free')).toBeDefined();
    expect(screen.getByText('0 of 200 free')).toBeDefined();
    expect(screen.getByText('Full')).toBeDefined();

    const fullZoneBtn = screen.getByText('Economy Surface Lot (P4)').closest('button');
    expect(fullZoneBtn.disabled).toBe(true);

    // Price estimate real numbers (no invented GST)
    expect(screen.getByText('Price estimate')).toBeDefined();
    expect(screen.getByText('Total Payable')).toBeDefined();
    expect(screen.getByText('8 hours')).toBeDefined();
    expect(screen.queryByText(/GST/i)).toBeNull();

    // Removed Stitch extras must be absent
    expect(screen.queryByText(/Frequent Flyer/i)).toBeNull();
    expect(screen.queryByText(/SkyTier/i)).toBeNull();
    expect(screen.queryByText(/Live Hub Telemetry Active/i)).toBeNull();
    expect(screen.queryByText(/ANPR READY/i)).toBeNull();
    expect(screen.queryByText(/Terminal shuttle every 5 mins/i)).toBeNull();
    expect(screen.queryByText(/Covered walkway/i)).toBeNull();
    expect(screen.queryByText(/View QR/i)).toBeNull();
    expect(screen.queryByText(/Toggle Empty View/i)).toBeNull();
    expect(screen.queryByText(/Alex Vance/i)).toBeNull();
    expect(screen.queryByText(/Guarantee/i)).toBeNull();
  });

  it('validates vehicle registration number and completes reservation flow', async () => {
    apiFetch.mockImplementation((path, opts = {}) => {
      if (path === '/airports') return Promise.resolve({ airports: SAMPLE_AIRPORTS });
      if (path.startsWith('/parking/lots?')) return Promise.resolve({ lots: SAMPLE_LOTS });
      if (path === '/parking/bookings/mine') return Promise.resolve({ bookings: [] });
      if (path === '/parking/bookings' && opts.method === 'POST') {
        return Promise.resolve({
          booking: {
            id: 99,
            booking_ref: 'PK-9999',
            slot_number: 'A1-05',
            vehicle_number: 'MH12AB1234',
            lot_name: 'Terminal 3 Multi-Level (P1)',
            airport_code: 'DEL',
            reserved_from: FUTURE_FROM,
          },
        });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <PassengerParking />
      </MemoryRouter>
    );

    await waitFor(
      () => {
        expect(screen.getAllByText('Terminal 3 Multi-Level (P1)').length).toBeGreaterThan(0);
      },
      { timeout: 5000 }
    );

    const vehicleInput = screen.getByLabelText(/Vehicle Registration Number/i);
    fireEvent.change(vehicleInput, { target: { value: 'BAD' } });
    expect(screen.getAllByText(/too short/i).length).toBeGreaterThan(0);

    fireEvent.change(vehicleInput, { target: { value: 'MH12AB1234' } });
    expect(screen.queryByText(/too short/i)).toBeNull();

    const reserveBtn = screen.getByRole('button', { name: /Reserve Spot/i });
    fireEvent.click(reserveBtn);

    await waitFor(() => {
      expect(screen.getByText('Parking Space Reserved!')).toBeDefined();
    });
    expect(screen.getByText('PK-9999')).toBeDefined();
    expect(screen.getByText('Slot A1-05')).toBeDefined();
  });

  it('handles cancelling a reservation via confirmation modal', async () => {
    apiFetch.mockImplementation((path, opts = {}) => {
      if (path === '/airports') return Promise.resolve({ airports: SAMPLE_AIRPORTS });
      if (path.startsWith('/parking/lots?')) return Promise.resolve({ lots: SAMPLE_LOTS });
      if (path === '/parking/bookings/mine') return Promise.resolve({ bookings: SAMPLE_BOOKINGS });
      if (path === '/parking/bookings/50/cancel' && opts.method === 'POST') {
        return Promise.resolve({ refund: { amount_refunded: 960 } });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <PassengerParking />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('PK-9001')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(screen.getByText('Cancel Parking Reservation?')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /Yes, Cancel & Refund/i }));

    await waitFor(() => {
      expect(screen.getByText(/PK-9001 cancelled successfully/i)).toBeDefined();
    });
  });

  it('shows empty state when no reservations exist and friendly error state with Retry on failure', async () => {
    const rawDbError = 'relation "parking_secret" does not exist';
    let failBookings = true;

    apiFetch.mockImplementation((path) => {
      if (path === '/airports') return Promise.resolve({ airports: SAMPLE_AIRPORTS });
      if (path.startsWith('/parking/lots?')) return Promise.resolve({ lots: SAMPLE_LOTS });
      if (path === '/parking/bookings/mine') {
        if (failBookings) return Promise.reject(new Error(rawDbError));
        return Promise.resolve({ bookings: [] });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <PassengerParking />
      </MemoryRouter>
    );

    await waitFor(
      () => {
        expect(screen.getByText('Something went wrong loading parking. Try again.')).toBeDefined();
      },
      { timeout: 5000 }
    );
    expect(screen.queryByText(rawDbError)).toBeNull();
    expect(consoleErrorSpy).toHaveBeenCalled();

    failBookings = false;
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText('No upcoming reservations')).toBeDefined();
    });
  });

  it('places expired reserved (labelled Expired), completed, and cancelled bookings in Past reservations while keeping active past-exit bookings in main section', async () => {
    const mixedBookings = [
      {
        ...SAMPLE_BOOKINGS[0],
        id: 51,
        booking_ref: 'PK-EXP01',
        status: 'reserved',
        reserved_from: PAST_FROM,
        reserved_until: PAST_UNTIL,
      },
      {
        ...SAMPLE_BOOKINGS[0],
        id: 52,
        booking_ref: 'PK-CAN02',
        status: 'cancelled',
        reserved_from: SOONER_FROM,
        reserved_until: SOONER_UNTIL,
      },
      {
        ...SAMPLE_BOOKINGS[0],
        id: 53,
        booking_ref: 'PK-COMP03',
        status: 'completed',
        reserved_from: PAST_FROM,
        reserved_until: PAST_UNTIL,
      },
      {
        ...SAMPLE_BOOKINGS[0],
        id: 54,
        booking_ref: 'PK-ACT04',
        status: 'active',
        reserved_from: PAST_FROM,
        reserved_until: PAST_UNTIL,
      },
    ];

    apiFetch.mockImplementation((path) => {
      if (path === '/airports') return Promise.resolve({ airports: SAMPLE_AIRPORTS });
      if (path.startsWith('/parking/lots?')) return Promise.resolve({ lots: SAMPLE_LOTS });
      if (path === '/parking/bookings/mine') return Promise.resolve({ bookings: mixedBookings });
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <PassengerParking />
      </MemoryRouter>
    );

    // Active booking with past exit time stays in main section
    await waitFor(
      () => {
        expect(screen.getByText('PK-ACT04')).toBeDefined();
      },
      { timeout: 5000 }
    );

    // Past section is collapsed by default
    const pastToggle = screen.getByRole('button', { name: /Past reservations \(3\)/i });
    expect(pastToggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('PK-EXP01')).toBeNull();
    expect(screen.queryByText('PK-CAN02')).toBeNull();
    expect(screen.queryByText('PK-COMP03')).toBeNull();

    // Expand Past section
    fireEvent.click(pastToggle);
    expect(pastToggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('PK-EXP01')).toBeDefined();
    expect(screen.getByText('Expired')).toBeDefined();
    expect(screen.getByText('PK-CAN02')).toBeDefined();
    expect(screen.getByText('PK-COMP03')).toBeDefined();
    expect(screen.getByText(/^completed$/i)).toBeDefined();
  });

  it('renders payment option cards and shows disabled Reserve button helper text', async () => {
    apiFetch.mockImplementation((path) => {
      if (path === '/airports') return Promise.resolve({ airports: SAMPLE_AIRPORTS });
      if (path.startsWith('/parking/lots?')) return Promise.resolve({ lots: SAMPLE_LOTS });
      if (path === '/parking/bookings/mine') return Promise.resolve({ bookings: [] });
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <PassengerParking />
      </MemoryRouter>
    );

    await waitFor(
      () => {
        expect(screen.getAllByText('Terminal 3 Multi-Level (P1)').length).toBeGreaterThan(0);
      },
      { timeout: 5000 }
    );

    // Disabled Reserve button helper text
    const reserveBtn = screen.getByRole('button', { name: /Reserve Spot/i });
    expect(reserveBtn.disabled).toBe(true);
    expect(screen.getByText('Enter a vehicle number to continue')).toBeDefined();

    // Payment option cards
    const cardOption = screen.getByRole('radio', { name: /Credit \/ Debit Card \(simulated payment\)/i });
    const upiOption = screen.getByRole('radio', { name: /UPI \/ Net Banking \(simulated payment\)/i });
    expect(cardOption.getAttribute('aria-checked')).toBe('true');
    expect(upiOption.getAttribute('aria-checked')).toBe('false');

    fireEvent.click(upiOption);
    expect(upiOption.getAttribute('aria-checked')).toBe('true');
    expect(cardOption.getAttribute('aria-checked')).toBe('false');
  });

  it('shows inline validation messages in priority order (lot, vehicle, entry missing, exit<=entry, <15m, entry in past) and clears when fixed', async () => {
    apiFetch.mockImplementation((path) => {
      if (path === '/airports') return Promise.resolve({ airports: SAMPLE_AIRPORTS });
      if (path.startsWith('/parking/lots?')) return Promise.resolve({ lots: SAMPLE_LOTS });
      if (path === '/parking/bookings/mine') return Promise.resolve({ bookings: [] });
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <PassengerParking />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Terminal 3 Multi-Level (P1)').length).toBeGreaterThan(0);
    });

    const reserveBtn = screen.getByRole('button', { name: /Reserve Spot/i });
    const vehicleInput = screen.getByLabelText('Vehicle Registration Number');
    const entryInput = screen.getByLabelText('Entry Date & Time');
    const exitInput = screen.getByLabelText('Exit Date & Time');

    // 1. Vehicle missing
    expect(reserveBtn.disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe('Enter a vehicle number to continue');

    // 2. Vehicle invalid
    fireEvent.change(vehicleInput, { target: { value: 'AB' } });
    expect(screen.getByRole('alert').textContent).toMatch(/too short/i);

    // Fix vehicle
    fireEvent.change(vehicleInput, { target: { value: 'MH12AB1234' } });
    expect(reserveBtn.disabled).toBe(false);
    expect(screen.queryByRole('alert')).toBeNull();

    // 3. Entry time missing
    fireEvent.change(entryInput, { target: { value: '' } });
    expect(reserveBtn.disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe('Entry time is required');

    // 4. Exit before or equal to entry
    const base = new Date(Date.now() + 24 * 3600_000);
    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (d) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

    const entryStr = fmt(base);
    fireEvent.change(entryInput, { target: { value: entryStr } });
    fireEvent.change(exitInput, { target: { value: entryStr } });
    expect(reserveBtn.disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe('Exit time must be after entry time');

    // 5. Duration under 15 minutes
    const plus10Min = fmt(new Date(base.getTime() + 10 * 60_000));
    fireEvent.change(exitInput, { target: { value: plus10Min } });
    expect(reserveBtn.disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe('Reservation must be at least 15 minutes');

    // 6. Entry in the past
    const pastEntry = fmt(new Date(Date.now() - 2 * 3600_000));
    const pastExit = fmt(new Date(Date.now() - 1 * 3600_000));
    fireEvent.change(entryInput, { target: { value: pastEntry } });
    fireEvent.change(exitInput, { target: { value: pastExit } });
    expect(reserveBtn.disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe("Entry time can't be in the past");

    // Fix to valid future >= 15m window -> alert disappears and button enables
    const validExit = fmt(new Date(base.getTime() + 2 * 3600_000));
    fireEvent.change(entryInput, { target: { value: entryStr } });
    fireEvent.change(exitInput, { target: { value: validExit } });
    expect(reserveBtn.disabled).toBe(false);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
