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
  default: ({ value, onChange, airports = [] }) => (
    <select
      aria-label="Select Airport"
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

import { apiFetch } from '../api/client.js';
import Facilities from './Facilities.jsx';

const SAMPLE_AIRPORTS = [
  { id: 1, code: 'DEL', name: 'Indira Gandhi International', city: 'Delhi' },
  { id: 2, code: 'BOM', name: 'Chhatrapati Shivaji Maharaj', city: 'Mumbai' },
];

const SAMPLE_FACILITIES = [
  {
    id: 10,
    airport_id: 1,
    name: 'Encalm Privé Lounge',
    type: 'lounge',
    location_terminal: 'Terminal 3',
    location_gate_proximity: 'Near Gate 32',
    status: 'open',
  },
  {
    id: 11,
    airport_id: 1,
    name: 'Relay Bookstore',
    type: 'shop',
    location_terminal: 'Terminal 3',
    location_gate_proximity: 'Near Gate 35',
    status: 'closed',
  },
];

describe('Facilities page (Stitch rebuild)', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    cleanup();
  });

  it('renders facilities with Open and Temporarily closed pills and excludes removed Stitch extras', async () => {
    apiFetch.mockImplementation((path) => {
      if (path === '/airports') return Promise.resolve({ airports: SAMPLE_AIRPORTS });
      if (path.startsWith('/facilities?')) return Promise.resolve({ facilities: SAMPLE_FACILITIES });
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <Facilities />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        expect.stringContaining('airport_id=1'),
        expect.any(Object)
      );
      expect(screen.getByText('Encalm Privé Lounge')).toBeDefined();
      expect(screen.getByText('Relay Bookstore')).toBeDefined();
    });
    expect(screen.getByText('Open')).toBeDefined();
    expect(screen.getByText('Temporarily closed')).toBeDefined();
    expect(screen.getByText(/Terminal 3 · Near Gate 32/)).toBeDefined();

    // Removed Stitch extras must not be present
    expect(screen.queryByText(/Live Telemetry/i)).toBeNull();
    expect(screen.queryByText(/Terminal Map & Navigation View/i)).toBeNull();
    expect(screen.queryByText(/Show on map/i)).toBeNull();
    expect(screen.queryByText(/Terminal Transit Assistance/i)).toBeNull();
    expect(screen.queryByText(/Preview View/i)).toBeNull();
    expect(screen.queryByText(/Alex Vance/i)).toBeNull();
    expect(screen.queryByText(/Airport Directory/i)).toBeNull();
  });

  it('filters by category, search query, and Open only toggle', async () => {
    apiFetch.mockImplementation((path) => {
      if (path === '/airports') return Promise.resolve({ airports: SAMPLE_AIRPORTS });
      if (path.startsWith('/facilities?')) {
        if (path.includes('type=lounge')) {
          return Promise.resolve({ facilities: [SAMPLE_FACILITIES[0]] });
        }
        return Promise.resolve({ facilities: SAMPLE_FACILITIES });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <Facilities />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Encalm Privé Lounge')).toBeDefined();
    });

    // Category chip click
    fireEvent.click(screen.getByRole('button', { name: /Lounge/i }));
    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        expect.stringContaining('type=lounge'),
        expect.any(Object)
      );
    });

    // Search input
    const searchInput = screen.getByLabelText(/Search Facilities/i);
    fireEvent.change(searchInput, { target: { value: 'Encalm' } });
    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        expect.stringContaining('q=Encalm'),
        expect.any(Object)
      );
    });

    // Open only toggle
    const openSwitch = screen.getByRole('switch', { name: /Open only/i });
    fireEvent.click(openSwitch);
    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        expect.stringContaining('status=open'),
        expect.any(Object)
      );
    });
  });

  it('shows empty state with Clear filters and resets filters when clicked', async () => {
    apiFetch.mockImplementation((path) => {
      if (path === '/airports') return Promise.resolve({ airports: SAMPLE_AIRPORTS });
      if (path.startsWith('/facilities?')) {
        if (path.includes('q=nonexistent')) {
          return Promise.resolve({ facilities: [] });
        }
        return Promise.resolve({ facilities: SAMPLE_FACILITIES });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <Facilities />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Encalm Privé Lounge')).toBeDefined();
    });

    const searchInput = screen.getByLabelText(/Search Facilities/i);
    fireEvent.change(searchInput, { target: { value: 'nonexistent' } });

    await waitFor(() => {
      expect(screen.getByText('No facilities found')).toBeDefined();
    });

    const clearBtn = screen.getByRole('button', { name: /Clear filters/i });
    fireEvent.click(clearBtn);

    await waitFor(() => {
      expect(screen.getByText('Encalm Privé Lounge')).toBeDefined();
    });
    expect(searchInput.value).toBe('');
  });

  it('shows friendly error state with Retry button and never exposes raw database errors', async () => {
    const rawDbError = 'relation "facility_secret" does not exist';
    let shouldFail = true;

    apiFetch.mockImplementation((path) => {
      if (path === '/airports') return Promise.resolve({ airports: SAMPLE_AIRPORTS });
      if (path.startsWith('/facilities?')) {
        if (shouldFail) return Promise.reject(new Error(rawDbError));
        return Promise.resolve({ facilities: SAMPLE_FACILITIES });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <Facilities />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Something went wrong loading facilities. Try again.')).toBeDefined();
    });
    expect(screen.queryByText(rawDbError)).toBeNull();
    expect(consoleErrorSpy).toHaveBeenCalled();

    shouldFail = false;
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText('Encalm Privé Lounge')).toBeDefined();
    });
  });

  it('shows description and opening_hours with clock icon when present, and hides them when null or empty', async () => {
    const facilitiesWithAndWithoutDetails = [
      {
        id: 21,
        airport_id: 1,
        name: 'Detailed Lounge',
        type: 'lounge',
        location_terminal: 'Terminal 3',
        location_gate_proximity: 'Near Gate 10',
        status: 'open',
        description: 'Quiet seating with snacks and Wi-Fi.',
        opening_hours: '06:00 - 23:00',
      },
      {
        id: 22,
        airport_id: 1,
        name: 'Minimal Shop',
        type: 'shop',
        location_terminal: 'Terminal 1',
        location_gate_proximity: 'Near Gate 2',
        status: 'open',
        description: null,
        opening_hours: '   ',
      },
    ];

    apiFetch.mockImplementation((path) => {
      if (path === '/airports') return Promise.resolve({ airports: SAMPLE_AIRPORTS });
      if (path.startsWith('/facilities?')) return Promise.resolve({ facilities: facilitiesWithAndWithoutDetails });
      return Promise.resolve({});
    });

    const { container } = render(
      <MemoryRouter>
        <Facilities />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Detailed Lounge')).toBeDefined();
      expect(screen.getByText('Minimal Shop')).toBeDefined();
    });

    expect(screen.getByText('Quiet seating with snacks and Wi-Fi.')).toBeDefined();
    expect(screen.getByText('06:00 - 23:00')).toBeDefined();

    // Only the card with opening_hours should render the schedule clock icon
    const scheduleIcons = Array.from(container.querySelectorAll('.material-symbols-outlined')).filter(
      (el) => el.textContent.trim() === 'schedule'
    );
    expect(scheduleIcons).toHaveLength(1);
  });
});
