// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const mockUseAuth = vi.fn();

vi.mock('../../api/client.js', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('../../context/AuthContext.jsx', () => ({
  useAuth: () => mockUseAuth(),
}));

import { apiFetch } from '../../api/client.js';
import AdminAnalytics from './AdminAnalytics.jsx';
import ProtectedRoute from '../ProtectedRoute.jsx';
import { computePresetDateRange, formatDeltaBadge } from '../../utils/analyticsHelpers.js';

const MOCK_AIRPORTS = [
  { id: 1, code: 'DEL', name: 'Indira Gandhi International Airport', city: 'Delhi' },
  { id: 2, code: 'BOM', name: 'Chhatrapati Shivaji Maharaj International Airport', city: 'Mumbai' },
];

const MOCK_SUMMARY = {
  has_data: true,
  timezone: 'Asia/Kolkata',
  on_time_threshold_minutes: 15,
  range: {
    from: '2026-11-20T00:00:00.000Z',
    to: '2026-12-03T23:59:59.999Z',
    days: 14,
  },
  kpis: {
    total_flights: 120,
    on_time_percent: 82.5,
    avg_delay_minutes: 21.4,
    cancellations: 3,
    missed_connections: 5,
  },
  comparison: {
    on_time_percent_delta: 4.2,
    avg_delay_minutes_delta: -2.5,
    cancellations_delta: 2,
    missed_connections_delta: null,
  },
  delays_by_reason: [
    { reason_code: 'WX', count: 8, total_minutes: 240, avg_minutes: 30 },
    { reason_code: 'TECH', count: 3, total_minutes: 90, avg_minutes: 30 },
  ],
  daily_delay_trend: [
    { date: '2026-12-01', total_flights: 10, delayed_flights: 2, avg_delay_minutes: 25, cancellations: 0 },
    { date: '2026-12-02', total_flights: 12, delayed_flights: 1, avg_delay_minutes: 18, cancellations: 1 },
  ],
};

const MOCK_CONGESTION = {
  airport: { id: 1, code: 'DEL', name: 'Indira Gandhi International Airport', city: 'Delhi' },
  hours: 6,
  thresholds: { low_max: 3, medium_max: 6 },
  buckets: [
    { terminal: 'T1', hour: '2026-12-03T10:00:00.000Z', departures: 2, arrivals: 0, total_movements: 2, level: 'low' },
    { terminal: 'T1', hour: '2026-12-03T11:00:00.000Z', departures: 5, arrivals: 0, total_movements: 5, level: 'medium' },
    { terminal: 'Unassigned', hour: '2026-12-03T10:00:00.000Z', departures: 1, arrivals: 7, total_movements: 8, level: 'high' },
    { terminal: 'Unassigned', hour: '2026-12-03T11:00:00.000Z', departures: 0, arrivals: 2, total_movements: 2, level: 'low' },
  ],
};

const MOCK_PREDICTIONS = {
  estimated: true,
  hours: 24,
  limit: 20,
  predictions: [
    {
      flight_id: 101,
      flight_number: 'AI-402',
      origin_code: 'DEL',
      dest_code: 'BOM',
      scheduled_departure: '2026-12-03T12:30:00.000Z',
      risk_percent: 78,
      risk_level: 'high',
      factors: [
        { key: 'inbound_delay', label: 'Inbound aircraft delay', value: 45, unit: 'minutes', contribution: 30 },
        { key: 'historical_rate', label: 'Historical route/airline/hour delay rate', value: null, unit: 'ratio', sample_size: 2, insufficient_history: true, contribution: 0 },
        { key: 'turnaround_incomplete', label: 'Turnaround checklist incomplete', value: 0.5, unit: 'ratio', contribution: 13 },
      ],
    },
    {
      flight_id: 102,
      flight_number: '6E-210',
      origin_code: 'DEL',
      dest_code: 'BLR',
      scheduled_departure: '2026-12-03T13:15:00.000Z',
      risk_percent: 22,
      risk_level: 'low',
      factors: [
        { key: 'inbound_delay', label: 'Inbound aircraft delay', value: 0, unit: 'minutes', contribution: 0 },
        { key: 'historical_rate', label: 'Historical route/airline/hour delay rate', value: 0.4, unit: 'ratio', sample_size: 10, insufficient_history: false, contribution: 14 },
        { key: 'turnaround_incomplete', label: 'Turnaround checklist incomplete', value: 0.32, unit: 'ratio', contribution: 8 },
      ],
    },
  ],
};

function setupDefaultApiMocks() {
  apiFetch.mockImplementation((url) => {
    if (url === '/airports') return Promise.resolve({ airports: MOCK_AIRPORTS });
    if (url.startsWith('/analytics/summary')) return Promise.resolve(MOCK_SUMMARY);
    if (url.startsWith('/analytics/congestion')) return Promise.resolve(MOCK_CONGESTION);
    if (url.startsWith('/predictions/delay-risk')) return Promise.resolve(MOCK_PREDICTIONS);
    return Promise.resolve({});
  });
}

describe('AdminAnalytics (Operations Analytics page)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: { id: 1, name: 'Ops Lead', role: 'ops_manager', email: 'ops@meridian.com' },
      token: 'mock-ops-token',
      loading: false,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('computes preset date ranges as YYYY-MM-DD in Asia/Kolkata regardless of UTC day boundary', () => {
    // 2026-12-03T19:00:00.000Z is 2026-12-04 00:30:00 in Asia/Kolkata
    const utcEvening = new Date('2026-12-03T19:00:00.000Z');
    const range14 = computePresetDateRange(14, 'Asia/Kolkata', utcEvening);
    expect(range14).toEqual({ from: '2026-11-21', to: '2026-12-04' });

    const range7 = computePresetDateRange(7, 'Asia/Kolkata', utcEvening);
    expect(range7).toEqual({ from: '2026-11-28', to: '2026-12-04' });
  });

  it('formats KPI deltas with direction, semantic tone, and null handling', () => {
    expect(formatDeltaBadge(4.2, { higherIsBetter: true, unit: '%' })).toEqual({
      hasValue: true,
      text: '+4.2%',
      direction: 'up',
      tone: 'good',
    });
    expect(formatDeltaBadge(-2.5, { higherIsBetter: false, unit: ' min' })).toEqual({
      hasValue: true,
      text: '-2.5 min',
      direction: 'down',
      tone: 'good',
    });
    expect(formatDeltaBadge(2, { higherIsBetter: false, unit: '' })).toEqual({
      hasValue: true,
      text: '+2',
      direction: 'up',
      tone: 'bad',
    });
    expect(formatDeltaBadge(null, { higherIsBetter: false, unit: '' })).toEqual({
      hasValue: false,
      text: 'No prior data',
      direction: null,
      tone: 'none',
    });
  });

  it('sends Last 14 days by default and updates params when switching presets (7, 30, 90 days)', async () => {
    setupDefaultApiMocks();

    render(
      <MemoryRouter>
        <AdminAnalytics />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('82.5%')).toBeDefined();
    });

    const summaryCalls = () =>
      apiFetch.mock.calls.filter(([url]) => url.startsWith('/analytics/summary')).map(([url]) => url);

    expect(summaryCalls().length).toBeGreaterThanOrEqual(1);
    const firstUrl = new URL(`http://test${summaryCalls()[0]}`);
    expect(firstUrl.searchParams.get('from')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(firstUrl.searchParams.get('to')).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    fireEvent.click(screen.getByRole('button', { name: 'Last 7 days' }));
    await waitFor(() => {
      expect(summaryCalls().length).toBeGreaterThanOrEqual(2);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Last 30 days' }));
    await waitFor(() => {
      expect(summaryCalls().length).toBeGreaterThanOrEqual(3);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Last 90 days' }));
    await waitFor(() => {
      expect(summaryCalls().length).toBeGreaterThanOrEqual(4);
    });
  });

  it('renders KPI deltas, null comparison fallback, all 7 delay reasons, and no Stitch extras', async () => {
    setupDefaultApiMocks();

    render(
      <MemoryRouter>
        <AdminAnalytics />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('82.5%')).toBeDefined();
    });

    // KPI values & deltas
    expect(screen.getByText('+4.2%')).toBeDefined();
    expect(screen.getByText('-2.5 min')).toBeDefined();
    expect(screen.getByText('+2')).toBeDefined();
    expect(screen.getByText('No prior data')).toBeDefined();

    // All 7 delay reasons even when count is 0
    expect(screen.getByText('Weather')).toBeDefined();
    expect(screen.getByText('Technical')).toBeDefined();
    expect(screen.getByText('Air traffic control')).toBeDefined();
    expect(screen.getByText('Late inbound aircraft')).toBeDefined();
    expect(screen.getByText('Ground handling')).toBeDefined();
    expect(screen.getByText('Security')).toBeDefined();
    expect(screen.getByText('Crew')).toBeDefined();

    // Removed Stitch extras
    expect(screen.queryByText(/Attribution confidence rating/i)).toBeNull();
    expect(screen.queryByText(/Export Report/i)).toBeNull();
    expect(screen.queryByText(/Target:/i)).toBeNull();
  });

  it('renders congestion selectors, hourly heat cells, departure/unassigned note, and Estimated labels', async () => {
    setupDefaultApiMocks();

    render(
      <MemoryRouter>
        <AdminAnalytics />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('T1')).toBeDefined();
    });

    expect(screen.getByText('Unassigned')).toBeDefined();
    expect(
      screen.getByText(/Terminal figures cover departures; arrivals at this airport appear under/i)
    ).toBeDefined();

    // Estimated from historical data on both forecast & delay risk cards (2 total)
    const estimatedBadges = screen.getAllByText('Estimated from historical data');
    expect(estimatedBadges).toHaveLength(2);

    // Switch hours to 12h
    fireEvent.click(screen.getByRole('button', { name: '12h' }));
    await waitFor(() => {
      const congestionCalls = apiFetch.mock.calls.filter(([url]) =>
        url.startsWith('/analytics/congestion')
      );
      expect(congestionCalls.some(([url]) => url.includes('hours=12'))).toBe(true);
    });
  });

  it('renders delay risk table with risk pills, main factor, and expandable insufficient_history without a number', async () => {
    setupDefaultApiMocks();

    render(
      <MemoryRouter>
        <AdminAnalytics />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('AI-402')).toBeDefined();
    });

    expect(screen.getByText('78% High')).toBeDefined();
    expect(screen.getByText('22% Low')).toBeDefined();
    expect(screen.getByText('Inbound aircraft delay (45 min)')).toBeDefined();

    // Expand AI-402 to inspect all 3 factors including insufficient_history
    const toggleBtn = screen.getByRole('button', { name: /Toggle risk factors for AI-402/i });
    fireEvent.click(toggleBtn);

    expect(screen.getByText('Not enough history')).toBeDefined();
    expect(screen.getByText('45 min')).toBeDefined();
    expect(screen.getByText('50%')).toBeDefined();
  });

  it('renders empty state when has_data is false and per-card error states with Retry', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    apiFetch.mockImplementation((url) => {
      if (url === '/airports') return Promise.resolve({ airports: MOCK_AIRPORTS });
      if (url.startsWith('/analytics/summary')) {
        return Promise.resolve({ ...MOCK_SUMMARY, has_data: false });
      }
      if (url.startsWith('/analytics/congestion')) {
        return Promise.reject(new Error('DB connection lost'));
      }
      if (url.startsWith('/predictions/delay-risk')) {
        return Promise.reject(new Error('SQL syntax error'));
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <AdminAnalytics />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('No flight data for this period')).toBeDefined();
    });

    expect(screen.getByText('Something went wrong loading terminal congestion. Try again.')).toBeDefined();
    expect(screen.getByText('Something went wrong loading delay risk predictions. Try again.')).toBeDefined();
    // Raw DB/SQL errors must never be shown in UI
    expect(screen.queryByText(/DB connection lost/i)).toBeNull();
    expect(screen.queryByText(/SQL syntax error/i)).toBeNull();

    // Retry congestion
    setupDefaultApiMocks();
    const retryButtons = screen.getAllByRole('button', { name: 'Retry' });
    fireEvent.click(retryButtons[0]);

    await waitFor(() => {
      expect(screen.getByText('T1')).toBeDefined();
    });

    consoleSpy.mockRestore();
  });

  it('enforces role access: allows admin and ops_manager, redirects passenger and ground_crew', async () => {
    setupDefaultApiMocks();

    // Passenger should be redirected to /dashboard
    mockUseAuth.mockReturnValue({
      user: { id: 10, name: 'Traveller', role: 'passenger' },
      token: 'tok',
      loading: false,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/analytics']}>
        <Routes>
          <Route
            path="/admin/analytics"
            element={
              <ProtectedRoute roles={['admin', 'ops_manager']}>
                <AdminAnalytics />
              </ProtectedRoute>
            }
          />
          <Route path="/dashboard" element={<div>Passenger Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Passenger Dashboard')).toBeDefined();
    unmount();

    // Admin should see Operations Analytics
    mockUseAuth.mockReturnValue({
      user: { id: 1, name: 'Admin', role: 'admin' },
      token: 'tok',
      loading: false,
    });

    render(
      <MemoryRouter initialEntries={['/admin/analytics']}>
        <Routes>
          <Route
            path="/admin/analytics"
            element={
              <ProtectedRoute roles={['admin', 'ops_manager']}>
                <AdminAnalytics />
              </ProtectedRoute>
            }
          />
          <Route path="/dashboard" element={<div>Passenger Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Operations Analytics')).toBeDefined();
    });
  });

  it('keeps congestion card top-aligned without justify-between gap and notes zero-movement windows', async () => {
    apiFetch.mockImplementation((url) => {
      if (url === '/airports') return Promise.resolve({ airports: MOCK_AIRPORTS });
      if (url.startsWith('/analytics/summary')) return Promise.resolve(MOCK_SUMMARY);
      if (url.startsWith('/analytics/congestion')) {
        return Promise.resolve({
          ...MOCK_CONGESTION,
          buckets: [
            { terminal: 'T1', hour: '2026-12-03T10:00:00.000Z', departures: 0, arrivals: 0, total_movements: 0, level: 'low' },
            { terminal: 'T1', hour: '2026-12-03T11:00:00.000Z', departures: 0, arrivals: 0, total_movements: 0, level: 'low' },
          ],
        });
      }
      if (url.startsWith('/predictions/delay-risk')) return Promise.resolve(MOCK_PREDICTIONS);
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <AdminAnalytics />
      </MemoryRouter>
    );

    const region = await screen.findByRole('region', { name: 'Terminal congestion forecast' });
    await waitFor(() => {
      expect(screen.getByText('No scheduled movements in the next 6 hours.')).toBeDefined();
    });
    expect(region.className).not.toContain('justify-between');
  });

  it('handles Last 90 days preset with null or sparse daily_delay_trend entries without crashing', async () => {
    apiFetch.mockImplementation((url) => {
      if (url === '/airports') return Promise.resolve({ airports: MOCK_AIRPORTS });
      if (url.startsWith('/analytics/summary')) {
        return Promise.resolve({
          ...MOCK_SUMMARY,
          range: { from: '2026-09-05T00:00:00.000Z', to: '2026-12-03T23:59:59.999Z', days: 90 },
          delays_by_reason: null,
          daily_delay_trend: [
            null,
            { date: '2026-11-10', total_flights: 4, delayed_flights: 0, avg_delay_minutes: null, cancellations: 0 },
            { date: '2026-12-01', total_flights: 8, delayed_flights: 2, avg_delay_minutes: 22, cancellations: 0 },
          ],
        });
      }
      if (url.startsWith('/analytics/congestion')) return Promise.resolve(MOCK_CONGESTION);
      if (url.startsWith('/predictions/delay-risk')) return Promise.resolve(MOCK_PREDICTIONS);
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <AdminAnalytics />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('82.5%')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Last 90 days' }));
    await waitFor(() => {
      expect(screen.getByTestId('resolved-range').textContent).toContain('90 days');
    });
  });

  it('stacks KPI tile label above value and comparison indicator with "No prior data" tooltip when comparison is missing', async () => {
    apiFetch.mockImplementation((url) => {
      if (url === '/airports') return Promise.resolve({ airports: MOCK_AIRPORTS });
      if (url.startsWith('/analytics/summary')) {
        if (url.includes('from=')) {
          return Promise.resolve({
            ...MOCK_SUMMARY,
            comparison: {
              on_time_percent_delta: 4.2,
              avg_delay_minutes_delta: null,
              cancellations_delta: null,
              missed_connections_delta: null,
            },
          });
        }
        return Promise.resolve(MOCK_SUMMARY);
      }
      if (url.startsWith('/analytics/congestion')) return Promise.resolve(MOCK_CONGESTION);
      if (url.startsWith('/predictions/delay-risk')) return Promise.resolve(MOCK_PREDICTIONS);
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <AdminAnalytics />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('82.5%')).toBeDefined();
    });

    const onTimeLabel = screen.getByText('On-time performance');
    const onTimeDelta = screen.getByText('+4.2%');
    expect(onTimeLabel).not.toBe(onTimeDelta);
    expect(onTimeLabel.parentElement.className).toContain('flex-col');

    const avgDelayLabel = screen.getByText('Average delay');
    const priorDataBadges = screen.getAllByText('No prior data');
    expect(priorDataBadges).toHaveLength(3);
    expect(avgDelayLabel).not.toBe(priorDataBadges[0]);
    expect(avgDelayLabel.parentElement.className).toContain('flex-col');
    expect(priorDataBadges[0].closest('[title]')).not.toBeNull();
    expect(priorDataBadges[0].closest('[title]').getAttribute('title')).toBe(
      'No earlier period available to compare'
    );
  });
});
