// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

let mockUser = { id: 1, name: 'Test User', role: 'passenger', email: 'test@example.com' };

vi.mock('../api/client.js', () => ({
  apiFetch: vi.fn().mockResolvedValue({ bookings: [] }),
}));

vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({
    user: mockUser,
    token: 'mock-token',
    logout: vi.fn(),
  }),
}));

vi.mock('../context/SocketContext.jsx', () => ({
  useSocket: () => ({ socket: null, connected: true, status: 'connected' }),
  LiveStatusPill: () => <span data-testid="live-pill">Live</span>,
}));

vi.mock('../components/EmergencyBanner.jsx', () => ({
  default: () => <div />,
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

import SiteHeader from './SiteHeader.jsx';
import AdminLayout from './admin/AdminLayout.jsx';
import Dashboard from './Dashboard.jsx';

describe('Header and layout cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('SiteHeader removes Passenger Terminal • T3 chip while keeping brand, nav, real user name, and Sign Out', () => {
    mockUser = { id: 5, name: 'Asha Verma', role: 'passenger' };
    render(
      <MemoryRouter>
        <SiteHeader />
      </MemoryRouter>
    );

    expect(screen.queryByText(/Passenger Terminal/i)).toBeNull();
    expect(screen.queryByText(/T3/i)).toBeNull();
    expect(screen.getByText('MERIDIAN')).toBeDefined();
    expect(screen.getByText('Passenger Ops')).toBeDefined();
    expect(screen.getByText('Asha Verma')).toBeDefined();
    expect(screen.getByText('Sign Out')).toBeDefined();
    expect(screen.getByText('Dashboard')).toBeDefined();
    expect(screen.getByText('Book Flight')).toBeDefined();
    expect(screen.getByText('My Flights')).toBeDefined();
    expect(screen.getByText('Parking')).toBeDefined();
    expect(screen.getByText('Facilities')).toBeDefined();
  });

  it('AdminLayout removes hard-coded Airport Operations Lead label while keeping real user name, role badge, and LiveStatusPill', () => {
    mockUser = { id: 1, name: 'Rohan Mehta', role: 'ops_manager' };
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AdminLayout />
      </MemoryRouter>
    );

    expect(screen.queryByText(/Airport Operations Lead/i)).toBeNull();
    expect(screen.getAllByText('Rohan Mehta').length).toBeGreaterThan(0);
    expect(screen.getByText('ops manager')).toBeDefined();
    expect(screen.getByTestId('live-pill')).toBeDefined();
  });

  it('Dashboard non-passenger header removes UTC Dispatch chip while keeping brand, real role, user name, LiveStatusPill, and Sign Out', () => {
    mockUser = { id: 2, name: 'Vikram Singh', role: 'ground_crew' };
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(screen.queryByText(/UTC Dispatch/i)).toBeNull();
    expect(document.querySelector('.zulu-timer-chip')).toBeNull();
    expect(screen.getByText('MERIDIAN OPS')).toBeDefined();
    expect(screen.getByText('ground crew Console')).toBeDefined();
    expect(screen.getByText('Vikram Singh')).toBeDefined();
    expect(screen.getByTestId('live-pill')).toBeDefined();
    expect(screen.getByText('Sign Out')).toBeDefined();
  });
});
