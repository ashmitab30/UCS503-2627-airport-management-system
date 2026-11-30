// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../api/client.js', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({
    user: { id: 1, name: 'Priya Sharma', role: 'passenger', email: 'passenger@meridian.com' },
    token: 'mock-passenger-token',
  }),
}));

vi.mock('./SiteHeader.jsx', () => ({
  default: () => <header data-testid="site-header" />,
}));

import { apiFetch } from '../api/client.js';
import BoardingPass from './BoardingPass.jsx';

function renderBoardingPass(id = '12') {
  return render(
    <MemoryRouter initialEntries={[`/boarding-pass/${id}`]}>
      <Routes>
        <Route path="/boarding-pass/:id" element={<BoardingPass />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('BoardingPass page states', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows error message with Retry button on API failure and recovers on Retry', async () => {
    const validPass = {
      id: 12,
      booking_ref: 'BK12345',
      status: 'checked_in',
      flight_number: 'AI-504',
      origin_code: 'BOM',
      origin_name: 'Chhatrapati Shivaji Maharaj International Airport',
      dest_code: 'BLR',
      dest_name: 'Kempegowda International Airport',
      gate_code: 'C2',
      seat_number: '1A',
      seat_class: 'business',
      passenger_name: 'Priya Sharma',
      scheduled_departure: '2026-11-29T18:16:55.754Z',
      scheduled_arrival: '2026-11-29T20:16:55.754Z',
      boarding_group: 1,
      qr_code_data_url: 'data:image/png;base64,abc',
    };

    apiFetch
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({ boarding_pass: validPass });

    renderBoardingPass('12');

    await waitFor(() => {
      expect(screen.getByText("We couldn't load this boarding pass. Try again.")).toBeTruthy();
    });

    const retryBtn = screen.getByRole('button', { name: 'Retry' });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText('BOM')).toBeTruthy();
      expect(screen.getByText('BLR')).toBeTruthy();
      expect(screen.getByText('Priya Sharma')).toBeTruthy();
      expect(screen.getByText('1A')).toBeTruthy();
    });
  });

  it('treats incomplete boarding pass data as a failed load and never renders a blank card', async () => {
    apiFetch.mockResolvedValueOnce({
      boarding_pass: {
        id: 12,
        booking_ref: 'BKONLYREF',
        status: 'checked_in',
      },
    });

    renderBoardingPass('12');

    await waitFor(() => {
      expect(screen.getByText("We couldn't load this boarding pass. Try again.")).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    expect(screen.queryByText('OFFICIAL BOARDING PASS')).toBeNull();
  });

  it('shows not-checked-in message with Go to My Flights link on 409 NOT_CHECKED_IN', async () => {
    const err = new Error('Check in first to get your boarding pass');
    err.status = 409;
    err.detail = {
      error: 'Check in first to get your boarding pass',
      code: 'NOT_CHECKED_IN',
    };
    apiFetch.mockRejectedValueOnce(err);

    renderBoardingPass('12');

    await waitFor(() => {
      expect(screen.getByText('Check in first to get your boarding pass')).toBeTruthy();
    });
    const link = screen.getByRole('link', { name: 'Go to My Flights' });
    expect(link.getAttribute('href')).toBe('/my-flights');
  });
});
