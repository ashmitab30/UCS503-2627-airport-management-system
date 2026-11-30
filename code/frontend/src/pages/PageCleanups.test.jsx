// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

let mockUser = { id: 1, name: 'Test User', role: 'ground_crew', email: 'test@example.com' };

vi.mock('../api/client.js', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({
    user: mockUser,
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

vi.mock('./OpsCore.jsx', () => ({
  TurnaroundBoard: () => <div />,
}));

vi.mock('./EmergencyBoard.jsx', () => ({
  default: () => <div />,
}));

vi.mock('../components/common/AirportSelect.jsx', () => ({
  default: ({ value, onChange }) => (
    <input value={value} onChange={(e) => onChange(e.target.value)} aria-label="airport" />
  ),
}));

vi.mock('../components/common/DatePicker.jsx', () => ({
  default: ({ value, onChange }) => (
    <input value={value} onChange={(e) => onChange(e.target.value)} aria-label="date" />
  ),
}));

import { apiFetch } from '../api/client.js';
import StaffGate from './staff/StaffGate.jsx';
import AdminConnections from './admin/AdminConnections.jsx';
import Dashboard from './Dashboard.jsx';
import StaffBaggage from './staff/StaffBaggage.jsx';
import AssistanceQueue from './AssistanceQueue.jsx';
import AdminFacilities from './admin/AdminFacilities.jsx';
import AdminParking from './admin/AdminParking.jsx';

describe('Page cleanups, role views, and error states', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    cleanup();
  });

  it('StaffGate shows scanner for ground_crew and read-only view for admin', async () => {
    const queuePayload = {
      flight: { id: 10, flight_number: 'AI-101' },
      queue: [
        { booking_id: 1, booking_ref: 'BK-1', passenger_name: 'Asha', seat_number: '12A', seat_class: 'economy', boarding_group: 1, boarded: true },
        { booking_id: 2, booking_ref: 'BK-2', passenger_name: 'Vikram', seat_number: '14B', seat_class: 'economy', boarding_group: 2, boarded: false },
      ],
      total: 2,
      boarded_count: 1,
      not_arrived: [
        { booking_id: 3, booking_ref: 'BK-3', passenger_name: 'Meera', seat_number: '15C', seat_class: 'economy', booking_status: 'confirmed' },
      ],
      not_arrived_count: 1,
    };

    mockUser = { id: 2, name: 'Crew', role: 'ground_crew' };
    apiFetch.mockImplementation((path) => {
      if (path.startsWith('/flights?')) return Promise.resolve({ flights: [{ id: 10, flight_number: 'AI-101', origin_code: 'DEL', dest_code: 'BOM' }] });
      if (path.includes('/boarding-queue')) return Promise.resolve(queuePayload);
      return Promise.resolve({});
    });

    render(<MemoryRouter><StaffGate /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Paste scanned URL/i)).toBeDefined();
    });
    expect(screen.getByText('Mark as Boarded')).toBeDefined();
    expect(screen.getByText('Passengers must be checked in before they can board.')).toBeDefined();
    expect(screen.queryByText(/Boarding Bridge Protocol/i)).toBeNull();
    expect(screen.queryByText(/HTTP 409/i)).toBeNull();

    cleanup();
    mockUser = { id: 1, name: 'Admin', role: 'admin' };
    render(<MemoryRouter><StaffGate /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByText('Boarded: 1')).toBeDefined();
    });
    expect(screen.getByText('Checked In: 1')).toBeDefined();
    expect(screen.getByText('Not Arrived: 1')).toBeDefined();
    expect(screen.getByText('Meera')).toBeDefined();
    expect(screen.getByText('Not Arrived')).toBeDefined();
    expect(screen.queryByPlaceholderText(/Paste scanned URL/i)).toBeNull();
    expect(screen.queryByText('Mark as Boarded')).toBeNull();
  });

  it('StaffGate shows empty state when no flights are available', async () => {
    mockUser = { id: 1, name: 'Admin', role: 'admin' };
    apiFetch.mockResolvedValue({ flights: [] });

    render(<MemoryRouter><StaffGate /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByText('No flights available for boarding')).toBeDefined();
    });
  });

  it('AdminConnections removes old telemetry/guarantee strings and shows updated copy', async () => {
    mockUser = { id: 1, name: 'Admin', role: 'admin' };
    apiFetch.mockResolvedValue({
      metrics: { monitored: 3, at_risk: 1, missed: 0, rebooked_today: 1 },
      connections: [],
      hubs: [],
    });

    render(<MemoryRouter><AdminConnections /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByText('Connections at Risk')).toBeDefined();
    });
    expect(screen.getByText('Passengers whose connecting flight is at risk because the first flight is late.')).toBeDefined();
    expect(screen.getByText('Not enough time')).toBeDefined();
    expect(screen.getByText('Fare difference applied')).toBeDefined();
    expect(screen.queryByText(/Transit Concourse Telemetry/i)).toBeNull();
    expect(screen.queryByText(/Zero-Fee Guarantee/i)).toBeNull();
    expect(screen.queryByText(/Layover Deficit/i)).toBeNull();
    expect(screen.queryByTestId('live-pill')).toBeNull();
  });

  it('Dashboard removes Flight Operations Live Sync and UTC Dispatch Time for passengers', async () => {
    mockUser = { id: 5, name: 'Passenger', role: 'passenger' };
    apiFetch.mockResolvedValue({ bookings: [] });

    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByText('Welcome back, Passenger')).toBeDefined();
    });
    expect(screen.queryByText(/Flight Operations Live Sync/i)).toBeNull();
    expect(screen.queryByText(/UTC Dispatch Time/i)).toBeNull();
  });

  it('StaffBaggage Quick Tag Scanner has Scan button and shows found/not found messages', async () => {
    mockUser = { id: 2, name: 'Crew', role: 'ground_crew' };
    apiFetch.mockImplementation((path) => {
      if (path.startsWith('/baggage?')) return Promise.resolve({ items: [], total: 0 });
      if (path === '/baggage/1000001001') {
        return Promise.resolve({
          id: 9,
          tag_number: '1000001001',
          status: 'checked_in',
          weight: 15,
          booking_ref: 'BK-101',
          flight_number: 'AI-101',
          origin_code: 'DEL',
          destination_code: 'BOM',
        });
      }
      if (path === '/baggage/9999999999') {
        const err = new Error('Not found');
        err.status = 404;
        return Promise.reject(err);
      }
      return Promise.resolve({});
    });

    render(<MemoryRouter><StaffBaggage /></MemoryRouter>);

    const input = screen.getByPlaceholderText(/Scan or enter 10-digit Tag Number/i);
    const scanBtn = screen.getByRole('button', { name: /Scan/i });

    fireEvent.change(input, { target: { value: '1000001001' } });
    fireEvent.click(scanBtn);

    await waitFor(() => {
      expect(screen.getByText(/Found bag #1000001001/i)).toBeDefined();
    });

    fireEvent.change(input, { target: { value: '9999999999' } });
    fireEvent.click(scanBtn);

    await waitFor(() => {
      expect(screen.getByText(/not found/i)).toBeDefined();
    });
  });

  it('StaffBaggage Register Bag modal shows seat number on booking confirmation, friendly error if not checked in, and generated tag on success', async () => {
    mockUser = { id: 2, name: 'Admin', role: 'admin' };
    apiFetch.mockImplementation((path, opts = {}) => {
      if (path.startsWith('/baggage?')) return Promise.resolve({ items: [], total: 0 });
      if (path === '/baggage/booking-lookup?ref=BK-CONF') {
        return Promise.resolve({
          id: 20,
          booking_ref: 'BK-CONF',
          status: 'confirmed',
          passenger_name: 'Asha Rao',
          flight_number: 'AI-202',
          origin_code: 'DEL',
          destination_code: 'BOM',
          seat_number: '14A',
          bag_count: 0,
          max_bags_per_booking: 3,
        });
      }
      if (path === '/baggage/booking-lookup?ref=BK-OK') {
        return Promise.resolve({
          id: 21,
          booking_ref: 'BK-OK',
          status: 'checked_in',
          passenger_name: 'Asha Rao',
          flight_number: 'AI-202',
          origin_code: 'DEL',
          destination_code: 'BOM',
          seat_number: '14A',
          bag_count: 0,
          max_bags_per_booking: 3,
        });
      }
      if (path === '/bookings/21/baggage' && opts.method === 'POST') {
        return Promise.resolve({
          id: 99,
          tag_number: '1234567890',
          status: 'checked_in',
          weight: 18.5,
          booking_id: 21,
        });
      }
      return Promise.resolve({});
    });

    render(<MemoryRouter><StaffBaggage /></MemoryRouter>);

    fireEvent.click(screen.getByRole('button', { name: /Register Bag/i }));

    const refInput = screen.getByPlaceholderText(/e\.g\. BK-IN101/i);
    fireEvent.change(refInput, { target: { value: 'BK-CONF' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify/i }));

    await waitFor(() => {
      expect(screen.getByText(/Check the passenger in before adding baggage/i)).toBeDefined();
    });

    fireEvent.change(refInput, { target: { value: 'BK-OK' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify/i }));

    await waitFor(() => {
      expect(screen.getByText(/Booking Verified \(BK-OK\)/i)).toBeDefined();
    });
    expect(screen.getByText('14A')).toBeDefined();
    expect(screen.getByText(/Asha Rao/i)).toBeDefined();

    const weightInput = screen.getByPlaceholderText(/e\.g\. 18\.5/i);
    fireEvent.change(weightInput, { target: { value: '18.5' } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Tag & Register/i }));

    await waitFor(() => {
      expect(screen.getByText(/Baggage registered successfully! Tag #1234567890/i)).toBeDefined();
    });
  });

  it('Error states show Retry button and never expose raw database error text', async () => {
    const rawDbError = 'relation "secret_db_table" does not exist';
    apiFetch.mockRejectedValue(new Error(rawDbError));
    mockUser = { id: 1, name: 'Admin', role: 'admin' };

    const pages = [
      <StaffGate key="gate" />,
      <AdminConnections key="conn" />,
      <StaffBaggage key="bag" />,
      <AssistanceQueue key="assist" token="mock-token" />,
      <AdminFacilities key="fac" />,
      <AdminParking key="park" />,
    ];

    for (const page of pages) {
      render(<MemoryRouter>{page}</MemoryRouter>);
      await waitFor(() => {
        expect(screen.getAllByText(/Something went wrong loading/i).length).toBeGreaterThan(0);
      });
      expect(screen.getAllByRole('button', { name: /Retry/i }).length).toBeGreaterThan(0);
      expect(screen.queryByText(rawDbError)).toBeNull();
      expect(consoleErrorSpy).toHaveBeenCalled();
      cleanup();
    }
  });
});
