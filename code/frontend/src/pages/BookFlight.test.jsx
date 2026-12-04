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
    user: { id: 1, name: 'Test Passenger', role: 'passenger', email: 'passenger@meridian.com' },
    token: 'mock-passenger-token',
  }),
}));

vi.mock('../context/SocketContext.jsx', () => ({
  useSocket: () => ({
    socket: { on: vi.fn(), off: vi.fn(), emit: vi.fn() },
    status: 'connected',
    connected: true,
  }),
  LiveStatusPill: () => <span data-testid="live-status-pill">LIVE</span>,
}));

import { apiFetch } from '../api/client.js';
import BookFlight from './BookFlight.jsx';
import MyFlights from './MyFlights.jsx';

describe('Booking conflict error banners in BookFlight and MyFlights', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('BookFlight shows readable error banner with conflicting flight number on 409 DUPLICATE_BOOKING or TIME_CONFLICT', async () => {
    const futureDep = new Date(Date.now() + 48 * 3600_000).toISOString();
    const futureArr = new Date(Date.now() + 50 * 3600_000).toISOString();

    const conflictErr = new Error('This flight overlaps with your existing booking on flight AI-101.');
    conflictErr.status = 409;
    conflictErr.detail = {
      error: 'This flight overlaps with your existing booking on flight AI-101.',
      code: 'TIME_CONFLICT',
      conflicting_flight_number: 'AI-101',
    };

    apiFetch.mockImplementation((path) => {
      if (path.startsWith('/airports')) {
        return Promise.resolve({ airports: [] });
      }
      if (path.startsWith('/bookings/search-flights')) {
        return Promise.resolve({
          flights: [
            {
              id: 10,
              flight_number: '6E-202',
              origin_code: 'DEL',
              dest_code: 'BOM',
              scheduled_departure: futureDep,
              scheduled_arrival: futureArr,
              status: 'scheduled',
              has_departed: false,
              economy_price_cents: 500000,
              fare_cents: 500000,
            },
          ],
        });
      }
      if (path === '/bookings/flights/10/seats') {
        return Promise.resolve({
          seats: [
            { id: 101, seat_number: '1A', class: 'economy', is_available: true, price_cents: 500000 },
          ],
        });
      }
      if (path === '/bookings/hold') {
        return Promise.reject(conflictErr);
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter initialEntries={['/book?origin=DEL&dest=BOM']}>
        <BookFlight />
      </MemoryRouter>
    );

    // Select flight
    const selectBtn = await screen.findByRole('button', { name: /select flight 6e-202/i });
    fireEvent.click(selectBtn);

    // Click Hold Seat & Continue
    const holdBtn = await screen.findByRole('button', { name: /hold seat & continue/i });
    fireEvent.click(holdBtn);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('AI-101');
    expect(alert.textContent).toContain('overlaps');
  });

  it('MyFlights shows readable error banner with conflicting flight number when confirm-payment returns 409', async () => {
    const futureDep = new Date(Date.now() + 48 * 3600_000).toISOString();
    const futureArr = new Date(Date.now() + 50 * 3600_000).toISOString();

    const conflictErr = new Error('You already have an active booking.');
    conflictErr.status = 409;
    conflictErr.detail = {
      error: 'You already have an active booking.',
      code: 'DUPLICATE_BOOKING',
      conflicting_flight_number: '6E-822',
    };

    apiFetch.mockImplementation((path) => {
      if (path === '/bookings/mine') {
        return Promise.resolve({
          bookings: [
            {
              id: 55,
              booking_ref: 'BKHOLD1',
              status: 'held',
              held_until: new Date(Date.now() + 600_000).toISOString(),
              flight_number: '6E-822',
              origin_code: 'BOM',
              dest_code: 'CCU',
              scheduled_departure: futureDep,
              scheduled_arrival: futureArr,
              price_cents: 450000,
              passenger_name: 'Test Passenger',
              seat_number: '12A',
              seat_class: 'economy',
              flight_status: 'scheduled',
            },
          ],
        });
      }
      if (path === '/connections/mine') return Promise.resolve({ connections: [] });
      if (path === '/airports') return Promise.resolve({ airports: [] });
      if (path === '/bookings/55/confirm-payment') return Promise.reject(conflictErr);
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <MyFlights />
      </MemoryRouter>
    );

    const confirmBtn = await screen.findByRole('button', { name: /pay & confirm/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      const alert = screen.getByRole('alert');
      expect(alert.textContent).toContain('6E-822');
      expect(alert.textContent).toContain('already have an active booking');
    });
  });

  it('BookFlight shows traveller-named DUPLICATE_BOOKING message in the error banner', async () => {
    const futureDep = new Date(Date.now() + 48 * 3600_000).toISOString();
    const futureArr = new Date(Date.now() + 50 * 3600_000).toISOString();

    const conflictErr = new Error('Priya Sharma already has a booking on flight 6E-202.');
    conflictErr.status = 409;
    conflictErr.detail = {
      error: 'Priya Sharma already has a booking on flight 6E-202.',
      code: 'DUPLICATE_BOOKING',
      conflicting_flight_number: '6E-202',
    };

    apiFetch.mockImplementation((path) => {
      if (path.startsWith('/airports')) {
        return Promise.resolve({ airports: [] });
      }
      if (path.startsWith('/bookings/search-flights')) {
        return Promise.resolve({
          flights: [
            {
              id: 10,
              flight_number: '6E-202',
              origin_code: 'DEL',
              dest_code: 'BOM',
              scheduled_departure: futureDep,
              scheduled_arrival: futureArr,
              status: 'scheduled',
              has_departed: false,
              economy_price_cents: 500000,
              fare_cents: 500000,
            },
          ],
        });
      }
      if (path === '/bookings/flights/10/seats') {
        return Promise.resolve({
          seats: [
            { id: 101, seat_number: '1A', class: 'economy', is_available: true, price_cents: 500000 },
          ],
        });
      }
      if (path === '/bookings/hold') {
        return Promise.reject(conflictErr);
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter initialEntries={['/book?origin=DEL&dest=BOM']}>
        <BookFlight />
      </MemoryRouter>
    );

    const selectBtn = await screen.findByRole('button', { name: /select flight 6e-202/i });
    fireEvent.click(selectBtn);

    const holdBtn = await screen.findByRole('button', { name: /hold seat & continue/i });
    fireEvent.click(holdBtn);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Priya Sharma already has a booking on flight 6E-202.');
  });

  it('BookFlight submits POST /bookings/:id/assistance when passenger selects assistance during hold checkout', async () => {
    const futureDep = new Date(Date.now() + 48 * 3600_000).toISOString();
    const futureArr = new Date(Date.now() + 50 * 3600_000).toISOString();
    const heldUntil = new Date(Date.now() + 10 * 60_000).toISOString();

    apiFetch.mockImplementation((path) => {
      if (path.startsWith('/airports')) return Promise.resolve({ airports: [] });
      if (path.startsWith('/bookings/search-flights')) {
        return Promise.resolve({
          flights: [
            {
              id: 20,
              flight_number: 'AI-303',
              origin_code: 'DEL',
              dest_code: 'BOM',
              scheduled_departure: futureDep,
              scheduled_arrival: futureArr,
              status: 'scheduled',
              has_departed: false,
              economy_price_cents: 500000,
              fare_cents: 500000,
            },
          ],
        });
      }
      if (path === '/bookings/flights/20/seats') {
        return Promise.resolve({
          seats: [
            { id: 201, seat_number: '4A', class: 'economy', is_available: true, price_cents: 500000 },
          ],
        });
      }
      if (path === '/bookings/hold') {
        return Promise.resolve({
          booking: { id: 555, booking_ref: 'BK555AA', status: 'held', held_until: heldUntil },
          assistance: null,
        });
      }
      if (path === '/bookings/555/confirm-payment') {
        return Promise.resolve({
          booking: { id: 555, booking_ref: 'BK555AA', status: 'confirmed', price_cents: 500000 },
          payment: { status: 'success', amount: '5000.00', method: 'mock_card' },
        });
      }
      if (path === '/bookings/555/assistance') {
        return Promise.resolve({
          request: { id: 901, booking_id: 555, type: 'wheelchair', status: 'requested' },
        });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter initialEntries={['/book?origin=DEL&dest=BOM']}>
        <BookFlight />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole('button', { name: /select flight ai-303/i }));
    fireEvent.click(await screen.findByRole('button', { name: /hold seat & continue/i }));

    // Select Wheelchair Mobility in BookingHoldModal
    const wheelchairOption = await screen.findByRole('radio', { name: /wheelchair mobility/i });
    fireEvent.click(wheelchairOption);

    const notesInput = screen.getByPlaceholderText(/foldable wheelchair/i);
    fireEvent.change(notesInput, { target: { value: 'Gate buggy please' } });

    fireEvent.click(screen.getByRole('button', { name: /confirm & pay/i }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/bookings/555/assistance', {
        method: 'POST',
        token: 'mock-passenger-token',
        body: {
          type: 'wheelchair',
          notes: 'Gate buggy please',
        },
      });
    });
  });
});
