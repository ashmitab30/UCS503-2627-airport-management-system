// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext.jsx';
import { SocketProvider } from '../context/SocketContext.jsx';
import MyFlights, {
  isBookingDeparted,
  isConnectionDeparted,
  isCheckInOpen,
} from './MyFlights.jsx';

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  };
}

function renderWithProviders(ui) {
  return renderToString(
    <AuthProvider>
      <SocketProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </SocketProvider>
    </AuthProvider>
  );
}

describe('Task 12.1 Part A: MyFlights Render Crash & Awkward Data Regression Tests', () => {
  const baseTime = new Date('2026-11-24T12:00:00.000Z').getTime();

  describe('Departure and Check-In Helper Robustness', () => {
    it('handles null, undefined, or empty bookings safely', () => {
      expect(isBookingDeparted(null, baseTime)).toBe(false);
      expect(isBookingDeparted(undefined, baseTime)).toBe(false);
      expect(isBookingDeparted({}, baseTime)).toBe(false);
      expect(isCheckInOpen(null, baseTime)).toBe(false);
      expect(isCheckInOpen(undefined, baseTime)).toBe(false);
      expect(isCheckInOpen({}, baseTime)).toBe(false);
    });

    it('identifies departed flights correctly by status or scheduled time', () => {
      expect(isBookingDeparted({ flight_status: 'departed' }, baseTime)).toBe(true);
      expect(isBookingDeparted({ flight_status: 'landed' }, baseTime)).toBe(true);
      expect(
        isBookingDeparted(
          { flight_status: 'scheduled', scheduled_departure: '2026-11-24T10:00:00.000Z' },
          baseTime
        )
      ).toBe(true);
      expect(
        isBookingDeparted(
          { flight_status: 'scheduled', scheduled_departure: '2026-11-24T16:00:00.000Z' },
          baseTime
        )
      ).toBe(false);
    });

    it('handles connection departure status and missing leg dates safely', () => {
      expect(isConnectionDeparted(null, baseTime)).toBe(false);
      expect(isConnectionDeparted({}, baseTime)).toBe(false);
      expect(isConnectionDeparted({ outbound_status: 'landed' }, baseTime)).toBe(true);
      expect(
        isConnectionDeparted(
          { outbound_status: 'scheduled', outbound_departure: '2026-11-24T10:00:00.000Z' },
          baseTime
        )
      ).toBe(true);
      expect(
        isConnectionDeparted(
          { outbound_status: 'scheduled', outbound_departure: null },
          baseTime
        )
      ).toBe(false);
    });

    it('calculates check-in availability window safely with invalid date strings', () => {
      expect(
        isCheckInOpen({ status: 'confirmed', scheduled_departure: 'not-a-date' }, baseTime)
      ).toBe(false);
      expect(
        isCheckInOpen(
          { status: 'confirmed', scheduled_departure: '2026-11-24T18:00:00.000Z' },
          baseTime
        )
      ).toBe(true); // 6 hours ahead -> within 24h
      expect(
        isCheckInOpen(
          { status: 'confirmed', scheduled_departure: '2026-11-26T18:00:00.000Z' },
          baseTime
        )
      ).toBe(false); // 54 hours ahead -> outside 24h
    });
  });

  describe('JSX Rendering with Awkward Data', () => {
    it('renders without crashing when booking has no baggage, no assistance, and null boarding_group', () => {
      const awkwardBooking = {
        id: 901,
        booking_ref: 'BK-AWK01',
        status: 'confirmed',
        flight_number: '6E-101',
        origin_code: 'DEL',
        dest_code: 'BOM',
        scheduled_departure: new Date(Date.now() + 4 * 3600_000).toISOString(),
        scheduled_arrival: new Date(Date.now() + 6 * 3600_000).toISOString(),
        price_cents: 450000,
        passenger_name: 'Test Passenger',
        seat_number: '14B',
        seat_class: 'economy',
        flight_status: 'scheduled',
        boarding_group: null, // null boarding group
        assistance_type: null, // no assistance
        assistance_status: null,
      };

      const html = renderWithProviders(
        <MyFlights
          initialBookings={[awkwardBooking]}
          initialConnections={[]}
          initialBaggage={{}}
          initialActiveTab="upcoming"
        />
      );

      expect(html).toContain('BK-AWK01');
      expect(html).toContain('DEL');
      expect(html).toContain('BOM');
      expect(html).toContain('6E-101');
      expect(html).not.toContain('Boarding Group');
      expect(html).not.toContain('Requested Care:');
    });

    it('renders without crashing for a past booking (historical)', () => {
      const pastBooking = {
        id: 902,
        booking_ref: 'BK-PAST01',
        status: 'checked_in',
        flight_number: 'AI-505',
        origin_code: 'BLR',
        dest_code: 'DEL',
        scheduled_departure: new Date(Date.now() - 48 * 3600_000).toISOString(),
        scheduled_arrival: new Date(Date.now() - 45 * 3600_000).toISOString(),
        price_cents: 600000,
        passenger_name: 'Historical Traveler',
        seat_number: '03A',
        seat_class: 'business',
        flight_status: 'landed',
        boarding_group: 1,
      };

      const html = renderWithProviders(
        <MyFlights
          initialBookings={[pastBooking]}
          initialConnections={[]}
          initialBaggage={{}}
          initialActiveTab="past"
        />
      );

      expect(html).toContain('BK-PAST01');
      expect(html).toContain('Travel Completed');
      expect(html).toContain('AI-505');
    });

    it('renders without crashing when connection has a missing leg / missing telemetry', () => {
      const brokenConnection = {
        id: 77,
        status: 'on_track',
        hub_code: 'BOM',
        hub_name: null,
        min_connection_minutes: 60,
        actual_connection_minutes: 90,
        // Segment 1 (inbound) exists
        inbound_booking_id: 801,
        inbound_flight_number: 'UK-101',
        inbound_origin_code: 'DEL',
        inbound_origin_name: null,
        inbound_departure: new Date(Date.now() + 5 * 3600_000).toISOString(),
        inbound_arrival: new Date(Date.now() + 7 * 3600_000).toISOString(),
        inbound_class: null,
        inbound_seat_number: null,
        inbound_delay_minutes: 0,
        // Segment 2 (outbound) has missing details
        outbound_booking_id: null,
        outbound_flight_number: null,
        destination_code: 'GOI',
        destination_name: null,
        outbound_departure: null,
        outbound_arrival: null,
        outbound_status: 'scheduled',
      };

      const html = renderWithProviders(
        <MyFlights
          initialBookings={[]}
          initialConnections={[brokenConnection]}
          initialBaggage={{}}
          initialActiveTab="upcoming"
        />
      );

      expect(html).not.toContain('Connecting Flight Itineraries');
      expect(html).toContain('DEL → BOM → GOI');
      expect(html).toContain('BOM');
      expect(html).toContain('UK-101');
    });

    it('renders without crashing when baggage is lost or has incomplete scan history', () => {
      const bookingWithLostBag = {
        id: 903,
        booking_ref: 'BK-BAG01',
        status: 'checked_in',
        flight_number: '6E-303',
        origin_code: 'DEL',
        dest_code: 'MAA',
        scheduled_departure: new Date(Date.now() + 8 * 3600_000).toISOString(),
        scheduled_arrival: new Date(Date.now() + 10 * 3600_000).toISOString(),
        price_cents: 350000,
        passenger_name: 'Luggage Passenger',
        seat_number: '20C',
        seat_class: 'economy',
        flight_status: 'scheduled',
        boarding_group: 2,
      };

      const lostBags = [
        {
          id: 501,
          tag_number: 'BG-999-LOST',
          weight: null, // null weight
          status: 'lost',
          scans: [], // empty scans
        },
        {
          id: 502,
          tag_number: 'BG-999-SCAN',
          weight: '18.50',
          status: 'in_transit',
          scans: [
            { id: 1, status: 'checked_in', location: null, scanned_at: new Date().toISOString() },
            { id: 2, status: 'loaded', location: 'Gate 4', scanned_at: new Date().toISOString() },
          ],
        },
      ];

      const html = renderWithProviders(
        <MyFlights
          initialBookings={[bookingWithLostBag]}
          initialConnections={[]}
          initialBaggage={{ [bookingWithLostBag.id]: lostBags }}
          initialActiveTab="upcoming"
        />
      );

      expect(html).toContain('BG-999-LOST');
      expect(html).toContain('Baggage irregularity reported');
      expect(html).toContain('BG-999-SCAN');
      expect(html).toContain('18.50');
      expect(html).toContain('kg');
    });
  });
});

function renderRTL(ui) {
  return render(
    <AuthProvider>
      <SocketProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </SocketProvider>
    </AuthProvider>
  );
}

describe('MyFlights Clarity & Structure', () => {
  afterEach(() => {
    cleanup();
  });

  const makeBooking = (overrides = {}) => {
    const dep = overrides.scheduled_departure || new Date(Date.now() + 6 * 3600_000).toISOString();
    const arr = overrides.scheduled_arrival || new Date(new Date(dep).getTime() + 2 * 3600_000).toISOString();
    return {
      id: 1,
      flight_id: 101,
      booking_ref: 'BK-001',
      status: 'confirmed',
      flight_number: '6E-101',
      origin_code: 'DEL',
      dest_code: 'BOM',
      scheduled_departure: dep,
      scheduled_arrival: arr,
      price_cents: 450000,
      passenger_name: 'Asha Rao',
      seat_number: '1A',
      seat_class: 'business',
      flight_status: 'scheduled',
      boarding_group: null,
      ...overrides,
    };
  };

  it('shows "Your next trip" card with View boarding pass only for checked_in or boarded, Check in when open, and Track flight otherwise', () => {
    // 1. checked_in -> View boarding pass
    const checkedInBooking = makeBooking({ id: 10, status: 'checked_in', seat_number: '1A', seat_class: 'business' });
    const { unmount: u1 } = renderRTL(
      <MyFlights initialBookings={[checkedInBooking]} initialConnections={[]} />
    );
    const nextSection1 = screen.getByLabelText('Your next trip');
    expect(nextSection1.textContent).toContain('Your next trip');
    expect(nextSection1.textContent).toContain('Seat 1A');
    expect(nextSection1.textContent).toContain('Business');
    expect(nextSection1.textContent).toContain('View boarding pass');
    expect(nextSection1.textContent).not.toContain('Track flight');
    u1();

    // 2. confirmed & check-in open (within 24h) -> Check in (and NO boarding pass link anywhere)
    const checkInOpenBooking = makeBooking({
      id: 11,
      status: 'confirmed',
      scheduled_departure: new Date(Date.now() + 4 * 3600_000).toISOString(),
    });
    const { unmount: u2 } = renderRTL(
      <MyFlights initialBookings={[checkInOpenBooking]} initialConnections={[]} />
    );
    const nextSection2 = screen.getByLabelText('Your next trip');
    expect(nextSection2.textContent).toContain('Check in');
    expect(nextSection2.textContent).not.toContain('View boarding pass');
    expect(screen.queryByRole('link', { name: /boarding pass/i })).toBeNull();
    u2();

    // 3. confirmed & check-in closed (> 24h) -> Track flight
    const futureBooking = makeBooking({
      id: 12,
      status: 'confirmed',
      scheduled_departure: new Date(Date.now() + 48 * 3600_000).toISOString(),
    });
    renderRTL(<MyFlights initialBookings={[futureBooking]} initialConnections={[]} />);
    const nextSection3 = screen.getByLabelText('Your next trip');
    expect(nextSection3.textContent).toContain('Track flight');
    expect(nextSection3.textContent).not.toContain('View boarding pass');
  });

  it('groups upcoming flights under Today, This week, and Later and allows collapsing each group', () => {
    vi.useFakeTimers();
    const fixedNow = new Date(2026, 11, 1, 10, 0, 0); // 1 Dec 2026, 10:00 AM local
    vi.setSystemTime(fixedNow);

    try {
      const todayBooking = makeBooking({
        id: 21,
        booking_ref: 'BK-TODAY',
        flight_number: 'AI-101',
        scheduled_departure: new Date(fixedNow.getTime() + 2 * 3600_000).toISOString(),
      });
      const thisWeekBooking = makeBooking({
        id: 22,
        booking_ref: 'BK-WEEK',
        flight_number: 'AI-202',
        scheduled_departure: new Date(fixedNow.getTime() + 3 * 24 * 3600_000).toISOString(),
      });
      const laterBooking = makeBooking({
        id: 23,
        booking_ref: 'BK-LATER',
        flight_number: 'AI-303',
        scheduled_departure: new Date(fixedNow.getTime() + 14 * 24 * 3600_000).toISOString(),
      });

      renderRTL(
        <MyFlights
          initialBookings={[todayBooking, thisWeekBooking, laterBooking]}
          initialConnections={[]}
        />
      );

      const todayToggle = screen.getByRole('button', { name: /Today/i });
      const weekToggle = screen.getByRole('button', { name: /This week/i });
      const laterToggle = screen.getByRole('button', { name: /Later/i });

      expect(todayToggle.getAttribute('aria-expanded')).toBe('true');
      expect(weekToggle.getAttribute('aria-expanded')).toBe('true');
      expect(laterToggle.getAttribute('aria-expanded')).toBe('true');

      expect(screen.getAllByText('Ref BK-TODAY').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Ref BK-WEEK')).toBeDefined();
      expect(screen.getByText('Ref BK-LATER')).toBeDefined();

      fireEvent.click(weekToggle);
      expect(weekToggle.getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByText('Ref BK-WEEK')).toBeNull();

      fireEvent.click(weekToggle);
      expect(weekToggle.getAttribute('aria-expanded')).toBe('true');
      expect(screen.getByText('Ref BK-WEEK')).toBeDefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows plain-language at-risk and missed connection alerts with real numbers and no removed jargon', () => {
    const inDep = new Date(Date.now() + 3 * 3600_000).toISOString();
    const inArr = new Date(Date.now() + 5 * 3600_000).toISOString();
    const outDep = new Date(Date.now() + 6 * 3600_000).toISOString();
    const outArr = new Date(Date.now() + 8 * 3600_000).toISOString();

    const b1 = makeBooking({ id: 31, status: 'checked_in', flight_number: 'AI-101', origin_code: 'DEL', dest_code: 'BOM', scheduled_departure: inDep, scheduled_arrival: inArr, seat_class: 'premium_economy', seat_number: '12C' });
    const b2 = makeBooking({ id: 32, status: 'confirmed', flight_number: 'AI-202', origin_code: 'BOM', dest_code: 'GOI', scheduled_departure: outDep, scheduled_arrival: outArr });

    const atRiskConn = {
      id: 401,
      status: 'at_risk',
      hub_code: 'BOM',
      hub_city: 'Mumbai',
      min_connection_minutes: 60,
      actual_connection_minutes: 25,
      inbound_delay_minutes: 42,
      inbound_booking_id: 31,
      inbound_flight_number: 'AI-101',
      inbound_origin_code: 'DEL',
      inbound_departure: inDep,
      inbound_arrival: inArr,
      outbound_booking_id: 32,
      outbound_flight_number: 'AI-202',
      destination_code: 'GOI',
      outbound_departure: outDep,
      outbound_arrival: outArr,
      outbound_status: 'scheduled',
    };

    const { container: c1, unmount: u1 } = renderRTL(
      <MyFlights initialBookings={[b1, b2]} initialConnections={[atRiskConn]} />
    );

    const expectedAtRisk =
      "Your connection in Mumbai is tight. Your first flight is 42 minutes late, so you'll have 25 minutes to change planes. You need at least 60 minutes.";
    expect(c1.textContent).toContain(expectedAtRisk);
    expect(screen.getAllByRole('button', { name: 'See other flights' }).length).toBeGreaterThanOrEqual(1);
    expect(c1.textContent).toContain('Premium Economy');
    expect(c1.textContent).toContain('Seat 12C');
    expect(c1.textContent).toContain('Delayed 42 min');
    expect(c1.textContent).toContain('Boarding pass (AI-101)');
    expect(c1.textContent).not.toContain('Boarding pass (AI-202)');

    const removedStrings = [
      'Seamless Connect',
      'Guarantee',
      'zero-penalty protection',
      '₹0 rebooking',
      'Passenger Protection Guarantee',
      'MCT',
      'buffer',
      'layover deficit',
      'transfer window',
      'Inbound Segment',
      'Outbound Segment',
      'Itinerary Route',
      'Transfer Hub',
    ];
    for (const s of removedStrings) {
      expect(c1.textContent).not.toContain(s);
    }
    u1();

    // Missed connection with delayed inbound flight -> no green On Schedule badge on delayed flight
    const missedConn = {
      ...atRiskConn,
      id: 402,
      status: 'missed',
      actual_connection_minutes: 10,
      inbound_delay_minutes: 38,
    };

    const { container: c2 } = renderRTL(
      <MyFlights initialBookings={[b1, b2]} initialConnections={[missedConn]} />
    );

    expect(c2.textContent).toContain(
      "You'll miss your connecting flight AI-202. We can rebook you on another flight."
    );
    expect(c2.textContent).toContain('Delayed 38 min');
    expect(c2.textContent).not.toContain('On Schedule');
  });

  it('opens the Remove connection confirmation dialog explaining what it does', () => {
    const inDep = new Date(Date.now() + 3 * 3600_000).toISOString();
    const inArr = new Date(Date.now() + 5 * 3600_000).toISOString();
    const outDep = new Date(Date.now() + 7 * 3600_000).toISOString();
    const outArr = new Date(Date.now() + 9 * 3600_000).toISOString();

    const b1 = makeBooking({ id: 41, status: 'confirmed', flight_number: 'UK-101', origin_code: 'DEL', dest_code: 'BOM', scheduled_departure: inDep, scheduled_arrival: inArr });
    const b2 = makeBooking({ id: 42, status: 'confirmed', flight_number: 'UK-202', origin_code: 'BOM', dest_code: 'BLR', scheduled_departure: outDep, scheduled_arrival: outArr });

    const conn = {
      id: 501,
      status: 'on_track',
      hub_code: 'BOM',
      min_connection_minutes: 60,
      actual_connection_minutes: 120,
      inbound_delay_minutes: 0,
      inbound_booking_id: 41,
      inbound_flight_number: 'UK-101',
      inbound_origin_code: 'DEL',
      inbound_departure: inDep,
      inbound_arrival: inArr,
      outbound_booking_id: 42,
      outbound_flight_number: 'UK-202',
      destination_code: 'BLR',
      outbound_departure: outDep,
      outbound_arrival: outArr,
      outbound_status: 'scheduled',
    };

    renderRTL(<MyFlights initialBookings={[b1, b2]} initialConnections={[conn]} />);

    const removeBtn = screen.getByRole('button', { name: /remove connection/i });
    fireEvent.click(removeBtn);

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Remove connection');
    expect(dialog.textContent).toContain(
      'Removing this connection only unlinks the two flights from each other. Both of your flight bookings will stay confirmed and active.'
    );
  });
});
