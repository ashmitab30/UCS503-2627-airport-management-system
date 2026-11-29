// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const mockSocketHandlers = {};
const mockSocket = {
  on: vi.fn((ev, cb) => {
    mockSocketHandlers[ev] = mockSocketHandlers[ev] || [];
    mockSocketHandlers[ev].push(cb);
  }),
  off: vi.fn((ev, cb) => {
    if (mockSocketHandlers[ev]) {
      mockSocketHandlers[ev] = mockSocketHandlers[ev].filter((fn) => fn !== cb);
    }
  }),
  emit: vi.fn(),
};

vi.mock('../api/client.js', () => ({
  apiFetch: vi.fn(),
}));

const mockAuthValue = {
  user: { id: 1, name: 'Test Passenger', role: 'passenger', email: 'passenger@meridian.com' },
  token: 'mock-passenger-token',
  logout: vi.fn(),
};

vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => mockAuthValue,
}));

vi.mock('../context/SocketContext.jsx', () => ({
  useSocket: () => ({
    socket: mockSocket,
    status: 'connected',
    connected: true,
  }),
  LiveStatusPill: () => <span data-testid="live-status-pill">LIVE</span>,
}));

import { apiFetch } from '../api/client.js';
import BookFlight from './BookFlight.jsx';
import MyFlights from './MyFlights.jsx';
import Dashboard from './Dashboard.jsx';
import FlightTracking from './FlightTracking.jsx';

describe('Frontend Flight Room Subscriptions & Reconnect Re-subscription', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    for (const k of Object.keys(mockSocketHandlers)) delete mockSocketHandlers[k];
    mockSocket.on.mockImplementation((ev, cb) => {
      mockSocketHandlers[ev] = mockSocketHandlers[ev] || [];
      mockSocketHandlers[ev].push(cb);
    });
    mockSocket.off.mockImplementation((ev, cb) => {
      if (mockSocketHandlers[ev]) {
        mockSocketHandlers[ev] = mockSocketHandlers[ev].filter((fn) => fn !== cb);
      }
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('BookFlight subscribes to flight room when seat map opens, re-subscribes on reconnect, and unsubscribes on unmount', async () => {
    const futureDep = new Date(Date.now() + 48 * 3600_000).toISOString();
    const futureArr = new Date(Date.now() + 50 * 3600_000).toISOString();

    apiFetch.mockImplementation((path) => {
      if (path.startsWith('/airports')) return Promise.resolve({ airports: [] });
      if (path.startsWith('/bookings/search-flights')) {
        return Promise.resolve({
          flights: [
            {
              id: 77,
              flight_number: '6E-777',
              origin_code: 'DEL',
              dest_code: 'BOM',
              scheduled_departure: futureDep,
              scheduled_arrival: futureArr,
              status: 'scheduled',
              has_departed: false,
              economy_price_cents: 500000,
            },
          ],
        });
      }
      if (path === '/bookings/flights/77/seats') {
        return Promise.resolve({
          seats: [{ id: 701, seat_number: '1A', class: 'economy', is_available: true, price_cents: 500000 }],
        });
      }
      return Promise.resolve({});
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/book?origin=DEL&dest=BOM']}>
        <BookFlight />
      </MemoryRouter>
    );

    const selectBtn = await screen.findByRole('button', { name: /select flight 6e-777/i });
    fireEvent.click(selectBtn);

    await waitFor(() => {
      expect(mockSocket.emit).toHaveBeenCalledWith('subscribe_flight', 77);
    });

    // Simulate reconnect
    mockSocket.emit.mockClear();
    (mockSocketHandlers.connect || []).forEach((fn) => fn());
    expect(mockSocket.emit).toHaveBeenCalledWith('subscribe_flight', 77);

    unmount();
    expect(mockSocket.emit).toHaveBeenCalledWith('unsubscribe_flight', 77);
  });

  it('MyFlights subscribes to booked flight rooms and re-subscribes on reconnect', async () => {
    const futureDep = new Date(Date.now() + 48 * 3600_000).toISOString();
    const futureArr = new Date(Date.now() + 50 * 3600_000).toISOString();

    apiFetch.mockImplementation((path) => {
      if (path === '/bookings/mine') {
        return Promise.resolve({
          bookings: [
            {
              id: 1,
              flight_id: 88,
              booking_ref: 'BK88',
              status: 'confirmed',
              flight_number: 'AI-88',
              origin_code: 'DEL',
              dest_code: 'BOM',
              scheduled_departure: futureDep,
              scheduled_arrival: futureArr,
              price_cents: 500000,
              passenger_name: 'Test Passenger',
              seat_number: '1A',
              seat_class: 'economy',
              flight_status: 'scheduled',
            },
          ],
        });
      }
      if (path === '/connections/mine') return Promise.resolve({ connections: [] });
      if (path === '/airports') return Promise.resolve({ airports: [] });
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <MyFlights />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mockSocket.emit).toHaveBeenCalledWith('subscribe_flight', 88);
    });

    mockSocket.emit.mockClear();
    (mockSocketHandlers.connect || []).forEach((fn) => fn());
    expect(mockSocket.emit).toHaveBeenCalledWith('subscribe_flight', 88);
  });

  it('Dashboard passenger view subscribes to recentBooking flight room', async () => {
    const futureDep = new Date(Date.now() + 48 * 3600_000).toISOString();
    const futureArr = new Date(Date.now() + 50 * 3600_000).toISOString();

    apiFetch.mockImplementation((path) => {
      if (path === '/bookings/mine') {
        return Promise.resolve({
          bookings: [
            {
              id: 2,
              flight_id: 99,
              booking_ref: 'BK99',
              status: 'confirmed',
              flight_number: 'AI-99',
              origin_code: 'DEL',
              dest_code: 'BOM',
              scheduled_departure: futureDep,
              scheduled_arrival: futureArr,
              seat_number: '2A',
              flight_status: 'scheduled',
            },
          ],
        });
      }
      if (path === '/airports') return Promise.resolve({ airports: [] });
      if (path === '/emergencies/active') return Promise.resolve({ emergencies: [] });
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mockSocket.emit).toHaveBeenCalledWith('subscribe_flight', 99);
    });
  });

  it('FlightTracking subscribes to flightId room and re-subscribes on reconnect', async () => {
    apiFetch.mockImplementation((path) => {
      if (path === '/tracking/42') {
        return Promise.resolve({
          flight: {
            id: 42,
            flight_number: 'AI-42',
            origin_code: 'DEL',
            dest_code: 'BOM',
            scheduled_departure: new Date().toISOString(),
            scheduled_arrival: new Date(Date.now() + 7200_000).toISOString(),
            status: 'scheduled',
          },
          tracking: { phase: 'scheduled', progress_pct: 0 },
        });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter initialEntries={['/tracking/42']}>
        <Routes>
          <Route path="/tracking/:flightId" element={<FlightTracking />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mockSocket.emit).toHaveBeenCalledWith('subscribe_flight', 42);
    });

    mockSocket.emit.mockClear();
    (mockSocketHandlers.connect || []).forEach((fn) => fn());
    expect(mockSocket.emit).toHaveBeenCalledWith('subscribe_flight', 42);
  });
});
