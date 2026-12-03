// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

let mockUser = { id: 2, name: 'Crew User', role: 'ground_crew', email: 'crew@example.com' };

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

import { apiFetch } from '../../api/client.js';
import StaffGate from './StaffGate.jsx';

const sampleFlights = [
  {
    id: 10,
    flight_number: 'AI-101',
    status: 'boarding',
    origin_code: 'DEL',
    origin_name: 'Indira Gandhi Intl',
    dest_code: 'BOM',
    dest_name: 'Chhatrapati Shivaji Maharaj Intl',
    gate_code: 'A12',
    scheduled_departure: '2026-12-03T11:30:00Z',
  },
  {
    id: 20,
    flight_number: 'AI-202',
    status: 'scheduled',
    origin_code: 'DEL',
    dest_code: 'BLR',
    gate_code: 'B08',
  },
];

const sampleQueue = {
  flight: { id: 10, flight_number: 'AI-101', status: 'boarding', origin_code: 'DEL', dest_code: 'BOM' },
  queue: [
    {
      booking_id: 1,
      booking_ref: 'BK-101',
      passenger_name: 'Asha Rao',
      seat_number: '12A',
      seat_class: 'economy',
      boarding_group: 1,
      boarded: true,
    },
    {
      booking_id: 2,
      booking_ref: 'BK-202',
      passenger_name: 'Vikram Singh',
      seat_number: '14B',
      seat_class: 'business',
      boarding_group: 2,
      boarded: false,
      assistance_type: 'wheelchair',
    },
  ],
  total: 2,
  boarded_count: 1,
  not_arrived: [
    {
      booking_id: 3,
      booking_ref: 'BK-303',
      passenger_name: 'Meera Nair',
      seat_number: '18C',
      seat_class: 'economy',
      booking_status: 'confirmed',
    },
  ],
  not_arrived_count: 1,
};

describe('StaffGate (Gate Boarding page)', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: 2, name: 'Crew User', role: 'ground_crew' };
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    cleanup();
  });

  it('excludes all removed Stitch placeholder strings and fake actions', async () => {
    apiFetch.mockImplementation((path) => {
      if (path.startsWith('/flights?')) return Promise.resolve({ flights: sampleFlights });
      if (path.includes('/boarding-queue')) return Promise.resolve(sampleQueue);
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <StaffGate />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Asha Rao')).toBeDefined();
    }, { timeout: 4000 });

    const removedPatterns = [
      /Public Audio PA/i,
      /Infant on Lap/i,
      /Priority Security Clear/i,
      /Fast-Track/i,
      /Cabin Baggage Checked/i,
      /Gate Holds Remaining/i,
      /Revert/i,
      /Manual Board/i,
      /DEL-4091/i,
      /Devendra Rao/i,
    ];
    for (const pattern of removedPatterns) {
      expect(screen.queryByText(pattern)).toBeNull();
    }
  });

  it('supports flight selector switching, search, and status filters for ground_crew', async () => {
    apiFetch.mockImplementation((path) => {
      if (path.startsWith('/flights?')) return Promise.resolve({ flights: sampleFlights });
      if (path === '/flights/10/boarding-queue') return Promise.resolve(sampleQueue);
      if (path === '/flights/20/boarding-queue') {
        return Promise.resolve({
          flight: { id: 20, flight_number: 'AI-202', status: 'scheduled', origin_code: 'DEL', dest_code: 'BLR' },
          queue: [],
          total: 0,
          boarded_count: 0,
          not_arrived: [],
          not_arrived_count: 0,
        });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <StaffGate />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Asha Rao')).toBeDefined();
    }, { timeout: 4000 });
    expect(screen.getByText('Vikram Singh')).toBeDefined();
    expect(screen.getByText('1 / 2')).toBeDefined();
    expect(screen.getByText('Passengers Boarded (50%)')).toBeDefined();
    expect(screen.getByText('Passengers must be checked in before they can board.')).toBeDefined();

    // Filter by Boarded
    fireEvent.click(screen.getByRole('button', { name: 'Boarded (1)' }));
    expect(screen.getByText('Asha Rao')).toBeDefined();
    expect(screen.queryByText('Vikram Singh')).toBeNull();

    // Filter by Waiting
    fireEvent.click(screen.getByRole('button', { name: 'Waiting (1)' }));
    expect(screen.queryByText('Asha Rao')).toBeNull();
    expect(screen.getByText('Vikram Singh')).toBeDefined();

    // Search with no matches shows Clear filters
    const searchInput = screen.getByPlaceholderText(/Search seat/i);
    fireEvent.change(searchInput, { target: { value: 'ZZZ999' } });
    expect(screen.getByText('No matching passengers')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /Clear filters/i }));
    expect(screen.getByText('Asha Rao')).toBeDefined();
    expect(screen.getByText('Vikram Singh')).toBeDefined();

    // Switch flight
    const flightSelect = screen.getByLabelText('Flight');
    fireEvent.change(flightSelect, { target: { value: '20' } });
    await waitFor(() => {
      expect(screen.getByText(/No passengers checked in for flight #AI-202 yet\./i)).toBeDefined();
    });
  });

  it('handles scanner submission for valid, already used, wrong flight, and not checked in results', async () => {
    apiFetch.mockImplementation((path, opts = {}) => {
      if (path.startsWith('/flights?')) return Promise.resolve({ flights: sampleFlights });
      if (path.includes('/boarding-queue')) return Promise.resolve(sampleQueue);
      if (path === '/gate/board' && opts.method === 'POST') {
        const val = opts.body?.url;
        if (val === 'BK-VALID') {
          return Promise.resolve({
            success: true,
            booking_ref: 'BK-VALID',
            passenger_name: 'Karan Verma',
            flight_number: 'AI-101',
            seat_number: '14B',
            status: 'boarded',
            boarding_group: 2,
          });
        }
        if (val === 'BK-USED') {
          return Promise.reject(new Error('Booking BK-USED has already been boarded'));
        }
        if (val === 'BK-WRONG') {
          return Promise.reject(new Error('Cannot board: flight AI-999 has already departed'));
        }
        if (val === 'BK-NOTCI') {
          return Promise.reject(new Error("Cannot board passenger with status 'confirmed'. Passenger must be checked in first."));
        }
        return Promise.reject(new Error('Invalid or missing boarding pass signature'));
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <StaffGate />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Paste scanned URL/i)).toBeDefined();
    });

    const input = screen.getByPlaceholderText(/Paste scanned URL/i);
    const submitBtn = screen.getByRole('button', { name: /Mark as Boarded/i });

    // 1. Valid scan
    fireEvent.change(input, { target: { value: 'BK-VALID' } });
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(screen.getByText('Passenger Successfully Boarded')).toBeDefined();
    });
    expect(screen.getByText('Karan Verma')).toBeDefined();

    // 2. Already used
    fireEvent.change(input, { target: { value: 'BK-USED' } });
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(screen.getByText('Invalid / Already Used')).toBeDefined();
    });
    expect(screen.getByText(/already been boarded/i)).toBeDefined();

    // 3. Wrong flight / departed
    fireEvent.change(input, { target: { value: 'BK-WRONG' } });
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(screen.getByText('Wrong Flight Detected')).toBeDefined();
    });

    // 4. Not checked in
    fireEvent.change(input, { target: { value: 'BK-NOTCI' } });
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(screen.getByText('Not Checked In')).toBeDefined();
    });

    // 5. Invalid signature
    fireEvent.change(input, { target: { value: 'BK-BAD' } });
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(screen.getByText('Boarding Refused')).toBeDefined();
    });
  });

  it('shows read-only view with Boarded / Checked In / Not Arrived counts and no scanner for ops_manager', async () => {
    mockUser = { id: 3, name: 'Ops Mgr', role: 'ops_manager' };
    apiFetch.mockImplementation((path) => {
      if (path.startsWith('/flights?')) return Promise.resolve({ flights: sampleFlights });
      if (path.includes('/boarding-queue')) return Promise.resolve(sampleQueue);
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <StaffGate />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Boarded: 1')).toBeDefined();
    });
    expect(screen.getByText('Checked In: 1')).toBeDefined();
    expect(screen.getByText('Not Arrived: 1')).toBeDefined();
    expect(screen.getByText('Meera Nair')).toBeDefined();
    expect(screen.queryByPlaceholderText(/Paste scanned URL/i)).toBeNull();
    expect(screen.queryByText('Mark as Boarded')).toBeNull();

    // Filter by Not Arrived
    fireEvent.click(screen.getByRole('button', { name: 'Not Arrived (1)' }));
    expect(screen.getByText('Meera Nair')).toBeDefined();
    expect(screen.queryByText('Asha Rao')).toBeNull();
  });

  it('shows empty state when no flights are available and friendly errors with Retry', async () => {
    // 1. Flights error + Retry
    let attempt = 0;
    apiFetch.mockImplementation((path) => {
      if (path.startsWith('/flights?')) {
        attempt += 1;
        if (attempt === 1) return Promise.reject(new Error('DB connection failed'));
        return Promise.resolve({ flights: [] });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <StaffGate />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Something went wrong loading flights. Try again.')).toBeDefined();
    });
    expect(screen.queryByText(/DB connection failed/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByText('No flights available for boarding')).toBeDefined();
    });
  });

  it('shows friendly queue error with Retry when boarding queue fails to load', async () => {
    let qAttempt = 0;
    apiFetch.mockImplementation((path) => {
      if (path.startsWith('/flights?')) return Promise.resolve({ flights: sampleFlights });
      if (path.includes('/boarding-queue')) {
        qAttempt += 1;
        if (qAttempt === 1) return Promise.reject(new Error('SQL timeout'));
        return Promise.resolve(sampleQueue);
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <StaffGate />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Something went wrong loading boarding queue. Try again.')).toBeDefined();
    });
    expect(screen.queryByText(/SQL timeout/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByText('Asha Rao')).toBeDefined();
    }, { timeout: 4000 });
  });
});
