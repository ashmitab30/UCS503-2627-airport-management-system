// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../api/client.js', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('../../context/AuthContext.jsx', () => ({
  useAuth: () => ({
    user: { id: 1, name: 'Admin Lead', role: 'admin', email: 'admin@meridianops.com' },
    token: 'mock-admin-token',
  }),
}));

import { apiFetch } from '../../api/client.js';
import AdminPassengers from './AdminPassengers.jsx';

const samplePassengers = [
  {
    id: 10,
    name: 'Aarav Sharma',
    email: 'aarav@example.com',
    created_at: '2026-11-20T10:00:00Z',
    booking_count: 3,
    upcoming_booking_count: 1,
  },
  {
    id: 11,
    name: 'Priya Nair',
    email: 'priya@example.com',
    created_at: '2026-11-19T10:00:00Z',
    booking_count: 0,
    upcoming_booking_count: 0,
  },
];

describe('AdminPassengers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it('renders passenger list from GET /passengers and handles empty & error states', async () => {
    apiFetch.mockResolvedValueOnce({ passengers: samplePassengers, total: 2, limit: 25, offset: 0 });

    render(
      <MemoryRouter>
        <AdminPassengers />
      </MemoryRouter>
    );

    expect(screen.getByText('Loading…')).toBeDefined();

    await waitFor(() => {
      expect(screen.getByText('Aarav Sharma')).toBeDefined();
    });
    expect(screen.getByText('priya@example.com')).toBeDefined();
    expect(screen.getByText('Showing 1–2 of 2')).toBeDefined();
    expect(apiFetch).toHaveBeenCalledWith('/passengers?limit=25&offset=0', { token: 'mock-admin-token' });

    cleanup();
    apiFetch.mockRejectedValueOnce(new Error('Network down'));

    render(
      <MemoryRouter>
        <AdminPassengers />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Network down')).toBeDefined();
    });
  });

  it('debounces search input and queries GET /passengers with q', async () => {
    apiFetch.mockResolvedValue({ passengers: samplePassengers, total: 2, limit: 25, offset: 0 });

    render(
      <MemoryRouter>
        <AdminPassengers />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Aarav Sharma')).toBeDefined();
    });

    apiFetch.mockClear();
    apiFetch.mockResolvedValueOnce({ passengers: [samplePassengers[0]], total: 1, limit: 25, offset: 0 });

    const searchBox = screen.getByLabelText('Search passengers');
    fireEvent.change(searchBox, { target: { value: 'aarav' } });

    // Should not fire immediately before debounce completes
    expect(apiFetch).not.toHaveBeenCalled();

    await waitFor(
      () => {
        expect(apiFetch).toHaveBeenCalledWith('/passengers?limit=25&offset=0&q=aarav', {
          token: 'mock-admin-token',
        });
      },
      { timeout: 1500 }
    );
  });

  it('paginates at 25 per page with Next and Previous buttons', async () => {
    apiFetch
      .mockResolvedValueOnce({ passengers: samplePassengers, total: 30, limit: 25, offset: 0 })
      .mockResolvedValueOnce({ passengers: [samplePassengers[1]], total: 30, limit: 25, offset: 25 })
      .mockResolvedValueOnce({ passengers: samplePassengers, total: 30, limit: 25, offset: 0 });

    render(
      <MemoryRouter>
        <AdminPassengers />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Showing 1–25 of 30')).toBeDefined();
    });

    const prevBtn = screen.getByRole('button', { name: 'Previous' });
    const nextBtn = screen.getByRole('button', { name: 'Next' });
    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/passengers?limit=25&offset=25', { token: 'mock-admin-token' });
    });
    expect(screen.getByText('Showing 26–30 of 30')).toBeDefined();
    expect(screen.getByText('Page 2 of 2')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/passengers?limit=25&offset=0', { token: 'mock-admin-token' });
    });
  });

  it('opens detail panel on row click with passenger bookings and closes it', async () => {
    apiFetch
      .mockResolvedValueOnce({ passengers: samplePassengers, total: 2, limit: 25, offset: 0 })
      .mockResolvedValueOnce({
        passenger: samplePassengers[0],
        bookings: [
          {
            id: 99,
            booking_ref: 'BK-9901',
            flight_number: 'AI-101',
            origin_code: 'DEL',
            dest_code: 'BOM',
            scheduled_departure: '2026-12-01T10:30:00Z',
            status: 'confirmed',
          },
        ],
      })
      .mockResolvedValueOnce({
        passenger: samplePassengers[1],
        bookings: [],
      });

    render(
      <MemoryRouter>
        <AdminPassengers />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Aarav Sharma')).toBeDefined();
    });

    fireEvent.click(screen.getByText('Aarav Sharma'));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/passengers/10/bookings', { token: 'mock-admin-token' });
    });

    const region = screen.getByRole('region', { name: 'Passenger bookings' });
    expect(region).toBeDefined();
    expect(screen.getByText('BK-9901')).toBeDefined();
    expect(screen.getByText('AI-101')).toBeDefined();
    expect(screen.getByText('DEL → BOM')).toBeDefined();
    expect(screen.getByText('confirmed')).toBeDefined();

    // Clicking another passenger with no bookings shows empty state
    fireEvent.click(screen.getByText('Priya Nair'));
    await waitFor(() => {
      expect(screen.getByText('No bookings for this passenger.')).toBeDefined();
    });

    // Close panel
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: 'Passenger bookings' })).toBeNull();
  });
});
