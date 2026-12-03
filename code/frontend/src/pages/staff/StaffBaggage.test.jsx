// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

let mockUser = { id: 2, name: 'Ground Crew', role: 'ground_crew', email: 'crew@example.com' };

vi.mock('../../api/client.js', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('../../context/AuthContext.jsx', () => ({
  useAuth: () => ({
    user: mockUser,
    token: 'mock-token',
    logout: vi.fn(),
  }),
}));

vi.mock('../../context/SocketContext.jsx', () => ({
  useSocket: () => ({ socket: null }),
}));

import { apiFetch } from '../../api/client.js';
import StaffBaggage from './StaffBaggage.jsx';

const sampleBags = [
  {
    id: 1,
    tag_number: '1000001001',
    booking_ref: 'BK-101',
    passenger_name: 'Aarav Mehta',
    flight_number: 'AI-101',
    origin_code: 'DEL',
    destination_code: 'BOM',
    weight: 22.5,
    status: 'checked_in',
    last_scanned_location: 'DEL Check-in Counter 4',
    last_scanned_at: '2026-12-03T10:00:00Z',
  },
  {
    id: 2,
    tag_number: '1000001002',
    booking_ref: 'BK-102',
    passenger_name: 'Priya Nair',
    flight_number: 'AI-202',
    origin_code: 'BOM',
    destination_code: 'BLR',
    weight: 18.0,
    status: 'loaded',
    last_scanned_location: 'BOM Ramp Bay 2',
    last_scanned_at: '2026-12-03T10:15:00Z',
  },
  {
    id: 3,
    tag_number: '1000001003',
    booking_ref: 'BK-103',
    passenger_name: 'Vikram Singh',
    flight_number: 'AI-303',
    origin_code: 'CCU',
    destination_code: 'BOM',
    weight: 27.0,
    status: 'lost',
    last_scanned_location: 'Baggage Service Office',
    last_scanned_at: '2026-12-03T09:12:00Z',
  },
];

describe('StaffBaggage', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    cleanup();
  });

  it('renders real statuses, stat tiles, and omits removed Stitch strings', async () => {
    apiFetch.mockResolvedValue({
      items: sampleBags,
      total: 3,
      page: 1,
      limit: 50,
      totalPages: 1,
    });

    render(
      <MemoryRouter>
        <StaffBaggage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('1000001001')).toBeDefined();
    });

    expect(screen.getByText('Aarav Mehta')).toBeDefined();
    expect(screen.getByText('Priya Nair')).toBeDefined();
    expect(screen.getByText('Vikram Singh')).toBeDefined();

    // Real filter tabs
    expect(screen.getByRole('tab', { name: /All Baggage \(3\)/i })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Checked In' })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Loaded' })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'In Transit' })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Arrived' })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Lost' })).toBeDefined();

    // Removed fake/unbacked Stitch strings must not appear
    expect(screen.queryByText(/Screened/i)).toBeNull();
    expect(screen.queryByText(/Delayed \/ Lost/i)).toBeNull();
    expect(screen.queryByText(/Checkpoint & Location/i)).toBeNull();
    expect(screen.queryByText(/Concourse Dispatch/i)).toBeNull();
    expect(screen.queryByText(/Terminal Ops Lead/i)).toBeNull();
    expect(screen.queryByText(/Meridian Dispatch/i)).toBeNull();
    expect(screen.queryByText(/Hub Telemetry/i)).toBeNull();
  });

  it('filters baggage by status pill when clicked', async () => {
    apiFetch.mockImplementation((path) => {
      if (path.includes('status=loaded')) {
        return Promise.resolve({
          items: [sampleBags[1]],
          total: 1,
          page: 1,
          limit: 50,
          totalPages: 1,
        });
      }
      return Promise.resolve({
        items: sampleBags,
        total: 3,
        page: 1,
        limit: 50,
        totalPages: 1,
      });
    });

    render(
      <MemoryRouter>
        <StaffBaggage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('1000001001')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Loaded' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        expect.stringContaining('status=loaded'),
        expect.any(Object)
      );
    });
    expect(screen.queryByText('1000001001')).toBeNull();
    expect(screen.getByText('1000001002')).toBeDefined();
  });

  it('opens Scan History drawer and Status Transition modal and submits status update', async () => {
    apiFetch.mockImplementation((path, opts = {}) => {
      if (path.startsWith('/baggage?')) {
        return Promise.resolve({
          items: [sampleBags[0]],
          total: 1,
          page: 1,
          limit: 50,
          totalPages: 1,
        });
      }
      if (path === '/baggage/1000001001') {
        return Promise.resolve({
          ...sampleBags[0],
          scans: [
            {
              id: 10,
              status: 'checked_in',
              location: 'DEL Check-in Counter 4',
              scanned_at: '2026-12-03T10:00:00Z',
              scanned_by_email: 'crew@example.com',
              scanned_by_role: 'ground_crew',
            },
          ],
        });
      }
      if (path === '/baggage/1/status' && opts.method === 'PATCH') {
        return Promise.resolve({ ...sampleBags[0], status: 'loaded' });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <StaffBaggage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('1000001001')).toBeDefined();
    });

    // Open timeline drawer
    fireEvent.click(screen.getByRole('button', { name: /View Timeline/i }));

    await waitFor(() => {
      expect(screen.getByText(/Scan Checkpoint History \(1\)/i)).toBeDefined();
    });
    expect(screen.getByText(/crew@example\.com/i)).toBeDefined();

    // Close drawer
    fireEvent.click(screen.getByRole('button', { name: /Close timeline/i }));

    // Open status transition modal from table row
    fireEvent.click(screen.getByTitle('Move status to Loaded'));

    await waitFor(() => {
      expect(screen.getByText(/Update Status: Loaded/i)).toBeDefined();
    });

    const locInput = screen.getByPlaceholderText(/Ramp Bay 4/i);
    fireEvent.change(locInput, { target: { value: 'DEL Gate 12 Ramp' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Status Update/i }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        '/baggage/1/status',
        expect.objectContaining({
          method: 'PATCH',
          body: { status: 'loaded', location: 'DEL Gate 12 Ramp' },
        })
      );
    });
    expect(screen.getByText(/Bag #1000001001 updated to "Loaded"/i)).toBeDefined();
  });

  it('shows empty state with Clear filters action and pagination when totalPages > 1', async () => {
    apiFetch.mockImplementation((path) => {
      if (path.includes('status=arrived')) {
        return Promise.resolve({
          items: [],
          total: 0,
          page: 1,
          limit: 50,
          totalPages: 1,
        });
      }
      return Promise.resolve({
        items: [sampleBags[0]],
        total: 75,
        page: 1,
        limit: 50,
        totalPages: 2,
      });
    });

    render(
      <MemoryRouter>
        <StaffBaggage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Page 1 of 2 \(75 total\)/i)).toBeDefined();
    });
    // Stat tiles should be omitted when total > items.length
    expect(screen.queryByText('75')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Arrived' }));

    await waitFor(() => {
      expect(screen.getByText('No baggage found')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /Clear filters/i }));

    await waitFor(() => {
      expect(screen.getByText('1000001001')).toBeDefined();
    });
  });

  it('shows friendly error message and Retry button on load failure', async () => {
    const rawErr = 'ECONNREFUSED 127.0.0.1:5432';
    apiFetch.mockRejectedValueOnce(new Error(rawErr)).mockResolvedValueOnce({
      items: sampleBags,
      total: 3,
      page: 1,
      limit: 50,
      totalPages: 1,
    });

    render(
      <MemoryRouter>
        <StaffBaggage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Something went wrong loading baggage/i)).toBeDefined();
    });
    expect(screen.queryByText(rawErr)).toBeNull();
    expect(consoleErrorSpy).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText('1000001001')).toBeDefined();
    });
  });

  it('Register Bag modal has no tag input', async () => {
    apiFetch.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 50,
      totalPages: 1,
    });

    render(
      <MemoryRouter>
        <StaffBaggage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Register Bag/i }));

    await waitFor(() => {
      expect(screen.getByText('Register Checked Baggage')).toBeDefined();
    });

    expect(screen.queryByLabelText(/Tag ID/i)).toBeNull();
    expect(screen.queryByPlaceholderText(/BG-DEL/i)).toBeNull();
  });

  it('closes Register Bag modal on Escape key and click outside', async () => {
    apiFetch.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 50,
      totalPages: 1,
    });

    render(
      <MemoryRouter>
        <StaffBaggage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Register Bag/i }));
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: /Register Checked Baggage/i })).toBeDefined();
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: /Register Bag/i }));
    const dialog = await screen.findByRole('dialog', { name: /Register Checked Baggage/i });
    fireEvent.click(dialog.parentElement);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});
