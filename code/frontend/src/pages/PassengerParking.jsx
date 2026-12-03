import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { apiFetch } from '../api/client.js';
import SiteHeader from './SiteHeader.jsx';
import PageContainer from '../components/common/PageContainer.jsx';
import AirportSelect from '../components/common/AirportSelect.jsx';
import DateTimePicker from '../components/common/DateTimePicker.jsx';
import { formatINR } from '../utils/format.js';
import {
  validateVehiclePlate,
  calculateParkingPrice,
  validateParkingReservationForm,
} from '../utils/parkingValidation.js';
import ParkingZoneGrid from './parking/ParkingZoneGrid.jsx';
import ParkingReservationsList from './parking/ParkingReservationsList.jsx';
import ParkingPriceEstimate from './parking/ParkingPriceEstimate.jsx';
import { BookingSuccessModal, CancelReservationModal } from './parking/ParkingModals.jsx';

const PAYMENT_OPTIONS = [
  {
    value: 'mock_card',
    label: 'Credit / Debit Card (simulated payment)',
    icon: 'credit_card',
  },
  {
    value: 'upi',
    label: 'UPI / Net Banking (simulated payment)',
    icon: 'account_balance',
  },
];

// Default initial date-time strings: tomorrow 10:00 to tomorrow 18:00
function getTomorrowDateTime(hours = 10, minutes = 0) {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hours, minutes, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function PassengerParking() {
  const { token } = useAuth();
  const { socket } = useSocket();

  const [airports, setAirports] = useState([]);
  const [selectedAirportId, setSelectedAirportId] = useState('');
  const [fromDateTime, setFromDateTime] = useState(getTomorrowDateTime(10, 0));
  const [untilDateTime, setUntilDateTime] = useState(getTomorrowDateTime(18, 0));

  const [lots, setLots] = useState([]);
  const [lotsLoading, setLotsLoading] = useState(false);
  const [lotsError, setLotsError] = useState(null);
  const [selectedLotId, setSelectedLotId] = useState('');

  const [vehicleNumber, setVehicleNumber] = useState('');
  const [vehicleError, setVehicleError] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('mock_card');
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState(null);
  const [confirmationData, setConfirmationData] = useState(null);

  const [myBookings, setMyBookings] = useState([]);
  const [myBookingsLoading, setMyBookingsLoading] = useState(true);
  const [myBookingsError, setMyBookingsError] = useState(null);
  const [actionMessage, setActionMessage] = useState(null);

  const [cancelTargetBooking, setCancelTargetBooking] = useState(null);
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [cancelError, setCancelError] = useState(null);

  // Load airports once
  useEffect(() => {
    let isMounted = true;
    apiFetch('/airports', { token })
      .then((data) => {
        if (!isMounted) return;
        const list = data.airports || [];
        setAirports(list);
        if (list.length > 0 && !selectedAirportId) {
          setSelectedAirportId(String(list[0].id));
        }
      })
      .catch((err) => {
        console.warn('Could not load airports:', err.message);
      });
    return () => {
      isMounted = false;
    };
  }, [token]);

  const loadMyBookings = async () => {
    if (!token) return;
    setMyBookingsLoading(true);
    setMyBookingsError(null);
    try {
      const data = await apiFetch('/parking/bookings/mine', { token });
      setMyBookings(data.bookings || []);
    } catch (err) {
      console.error('Could not load parking bookings:', err);
      setMyBookingsError('Something went wrong loading parking. Try again.');
    } finally {
      setMyBookingsLoading(false);
    }
  };

  useEffect(() => {
    loadMyBookings();
  }, [token]);

  const loadLots = async () => {
    if (!token || !selectedAirportId || !fromDateTime || !untilDateTime) return;
    const fromD = new Date(fromDateTime);
    const untilD = new Date(untilDateTime);
    if (
      isNaN(fromD.getTime()) ||
      isNaN(untilD.getTime()) ||
      fromD.getTime() < Date.now() - 60_000 ||
      untilD.getTime() <= fromD.getTime() ||
      untilD.getTime() - fromD.getTime() < 15 * 60_000
    ) {
      return;
    }
    setLotsLoading(true);
    setLotsError(null);
    try {
      const params = new URLSearchParams({
        airport_id: selectedAirportId,
        from: fromDateTime,
        until: untilDateTime,
      });
      const data = await apiFetch(`/parking/lots?${params.toString()}`, { token });
      const fetchedLots = data.lots || [];
      setLots(fetchedLots);

      const stillValid = fetchedLots.find(
        (l) => String(l.id) === String(selectedLotId) && Number(l.free_slots) > 0
      );
      if (!stillValid) {
        const firstAvailable = fetchedLots.find((l) => Number(l.free_slots) > 0);
        setSelectedLotId(firstAvailable ? String(firstAvailable.id) : '');
      }
    } catch (err) {
      console.error('Failed to search parking lots:', err);
      setLotsError('Something went wrong loading parking. Try again.');
      setLots([]);
    } finally {
      setLotsLoading(false);
    }
  };

  useEffect(() => {
    loadLots();
  }, [selectedAirportId, fromDateTime, untilDateTime, token]);

  // Socket updates
  useEffect(() => {
    if (!socket) return;
    const handleParkingUpdate = () => {
      loadMyBookings();
      loadLots();
    };
    socket.on('parking:updated', handleParkingUpdate);
    socket.on('parking:booking_created', handleParkingUpdate);
    socket.on('parking:cancelled', handleParkingUpdate);
    return () => {
      socket.off('parking:updated', handleParkingUpdate);
      socket.off('parking:booking_created', handleParkingUpdate);
      socket.off('parking:cancelled', handleParkingUpdate);
    };
  }, [socket, selectedAirportId, fromDateTime, untilDateTime]);

  const selectedLot = useMemo(
    () => lots.find((l) => String(l.id) === String(selectedLotId)) || null,
    [lots, selectedLotId]
  );

  const priceEstimate = useMemo(() => {
    if (!selectedLot) return null;
    return calculateParkingPrice(fromDateTime, untilDateTime, selectedLot.hourly_rate);
  }, [selectedLot, fromDateTime, untilDateTime]);

  function handleVehicleChange(val) {
    setVehicleNumber(val);
    if (!val.trim()) {
      setVehicleError('Vehicle registration number is required');
      return;
    }
    const valRes = validateVehiclePlate(val);
    setVehicleError(valRes.valid ? null : valRes.error);
  }

  async function handleConfirmBooking(e) {
    e.preventDefault();
    if (!selectedLot) {
      setBookingError('Please select an available parking zone.');
      return;
    }
    const valRes = validateVehiclePlate(vehicleNumber);
    if (!valRes.valid) {
      setVehicleError(valRes.error);
      return;
    }

    setBookingSubmitting(true);
    setBookingError(null);
    try {
      const data = await apiFetch('/parking/bookings', {
        method: 'POST',
        token,
        body: {
          lot_id: selectedLot.id,
          vehicle_number: valRes.plate,
          from: fromDateTime,
          until: untilDateTime,
        },
      });
      setConfirmationData(data.booking);
      setVehicleNumber('');
      setVehicleError(null);
      loadMyBookings();
      loadLots();
    } catch (err) {
      console.error('Parking booking failed:', err);
      setBookingError(err?.message || 'Something went wrong loading parking. Try again.');
    } finally {
      setBookingSubmitting(false);
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTargetBooking) return;
    setCancelSubmitting(true);
    setCancelError(null);
    try {
      const res = await apiFetch(`/parking/bookings/${cancelTargetBooking.id}/cancel`, {
        method: 'POST',
        token,
      });
      setActionMessage(
        `Reservation ${cancelTargetBooking.booking_ref} cancelled successfully. Full refund of ${formatINR(
          res.refund.amount_refunded * 100
        )} processed.`
      );
      setTimeout(() => setActionMessage(null), 6000);
      setCancelTargetBooking(null);
      loadMyBookings();
      loadLots();
    } catch (err) {
      console.error('Could not cancel parking reservation:', err);
      setCancelError(err?.message || 'Could not cancel reservation');
    } finally {
      setCancelSubmitting(false);
    }
  }

  const reserveAmount =
    selectedLot?.estimated_cost !== undefined
      ? selectedLot.estimated_cost
      : priceEstimate?.amountRupees ?? 0;

  const formValidation = validateParkingReservationForm({
    airportId: selectedAirportId,
    selectedLot,
    vehicleNumber,
    fromDateTime,
    untilDateTime,
  });
  const disabledReason = formValidation.valid ? null : formValidation.reason;

  const isReserveDisabled = bookingSubmitting || Boolean(disabledReason);
  const availableZonesCount = lots.filter((l) => Number(l.free_slots) > 0).length;

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      <SiteHeader />

      <PageContainer>
        {/* Header & Breadcrumbs */}
        <header className="mb-6 flex flex-col gap-1">
          <nav className="flex items-center gap-1 text-on-surface-variant text-[11px] font-semibold">
            <span>Meridian Ops</span>
            <span className="material-symbols-outlined text-[14px] text-outline-variant">
              chevron_right
            </span>
            <span>Passenger Portal</span>
            <span className="material-symbols-outlined text-[14px] text-outline-variant">
              chevron_right
            </span>
            <span className="text-primary font-semibold">Airport Parking</span>
          </nav>
          <h1 className="font-display text-[24px] sm:text-[32px] leading-[32px] sm:leading-[40px] font-bold text-on-surface tracking-[-0.02em] m-0 pt-1">
            Airport Parking
          </h1>
          <p className="text-sm sm:text-base text-on-surface-variant m-0">
            Reserve terminal parking in advance across all major Meridian hubs.
          </p>
        </header>

        {/* Action Success Notification */}
        {actionMessage && (
          <div className="mb-6 p-4 rounded-2xl bg-success-bg text-success-text flex items-center gap-2.5 text-sm font-semibold shadow-sm">
            <span className="material-symbols-outlined text-[20px]">check_circle</span>
            <span>{actionMessage}</span>
          </div>
        )}

        {/* Two-Column Layout Grid (8 cols / 4 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Reserve a spot + Price estimate (8 of 12) */}
          <section className="lg:col-span-8 flex flex-col gap-6 min-w-0">
            {lotsError && (
              <div
                role="alert"
                className="bg-error-container rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-error flex items-center justify-center shrink-0 text-on-error">
                    <span className="material-symbols-outlined text-[18px]">warning</span>
                  </div>
                  <span className="text-sm font-semibold text-on-error-container">{lotsError}</span>
                </div>
                <button
                  type="button"
                  onClick={loadLots}
                  className="px-4 py-1.5 rounded-full bg-error text-on-error text-xs font-semibold border-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            <form
              onSubmit={handleConfirmBooking}
              className="bg-surface-lowest rounded-2xl p-6 shadow-card flex flex-col gap-6"
            >
              {/* Card Header */}
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-[24px]">
                    local_parking
                  </span>
                  <h2 className="font-display text-2xl font-bold text-on-surface m-0">
                    Reserve a spot
                  </h2>
                </div>
                <p className="text-sm text-on-surface-variant m-0">
                  Select airport, zone, parking schedule and vehicle details
                </p>
              </div>

              {/* Airport Selector (shared AirportSelect) */}
              <div>
                <AirportSelect
                  label="Select Airport"
                  value={selectedAirportId}
                  onChange={(val) => setSelectedAirportId(val || '')}
                  valueKey="id"
                  airports={airports}
                  clearable={false}
                  required
                />
              </div>

              {/* Parking Zones Grid */}
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] text-on-surface font-bold uppercase tracking-wider">
                    Select Parking Zone
                  </span>
                  <span className="text-[11px] font-semibold text-on-surface-variant">
                    {availableZonesCount} {availableZonesCount === 1 ? 'zone' : 'zones'} available
                  </span>
                </div>

                <ParkingZoneGrid
                  lots={lots}
                  selectedLotId={selectedLotId}
                  onSelectLot={(lot) => setSelectedLotId(String(lot.id))}
                  loading={lotsLoading}
                />
              </div>

              {/* Schedule Selection Section */}
              <div className="flex flex-col gap-2.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] text-on-surface font-bold uppercase tracking-wider">
                    Schedule
                  </span>
                  {priceEstimate?.valid && (
                    <span className="text-[11px] text-primary font-bold">
                      Duration: {priceEstimate.hours} hours calculated
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <DateTimePicker
                    label="Entry Date & Time"
                    value={fromDateTime}
                    minDate={new Date().toISOString().slice(0, 10)}
                    onChange={(val) => setFromDateTime(val)}
                    required
                  />
                  <DateTimePicker
                    label="Exit Date & Time"
                    value={untilDateTime}
                    minDate={fromDateTime ? fromDateTime.slice(0, 10) : new Date().toISOString().slice(0, 10)}
                    onChange={(val) => setUntilDateTime(val)}
                    required
                  />
                </div>
              </div>

              {/* Vehicle Details */}
              <div className="flex flex-col gap-1.5 pt-1">
                <label
                  className="text-[13px] text-on-surface font-bold uppercase tracking-wider"
                  htmlFor="vehicle-reg"
                >
                  Vehicle Registration Number
                </label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-3 text-on-surface-variant text-[20px] pointer-events-none">
                    directions_car
                  </span>
                  <input
                    id="vehicle-reg"
                    type="text"
                    value={vehicleNumber}
                    onChange={(e) => handleVehicleChange(e.target.value)}
                    placeholder="e.g. MH12AB1234"
                    className="w-full h-11 rounded-xl bg-surface-low pl-10 pr-4 font-mono uppercase text-on-surface text-base tracking-wider font-semibold border-0 focus:outline-none focus:bg-surface-lowest focus:ring-2 focus:ring-primary-fixed transition-all"
                    required
                  />
                </div>
                {vehicleError && (
                  <div className="text-xs text-error font-semibold">{vehicleError}</div>
                )}
              </div>

              {/* Payment Method Option Cards */}
              <div className="flex flex-col gap-2">
                <span className="text-[13px] text-on-surface font-bold uppercase tracking-wider">
                  Payment Method
                </span>
                <div
                  role="radiogroup"
                  aria-label="Payment Method"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  {PAYMENT_OPTIONS.map((opt) => {
                    const isSelected = paymentMethod === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => setPaymentMethod(opt.value)}
                        className={`text-left p-3.5 rounded-xl border-0 cursor-pointer transition-all flex items-center gap-3 ${
                          isSelected
                            ? 'bg-surface-lowest ring-2 ring-primary shadow-sm'
                            : 'bg-surface-low hover:bg-surface-container'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-primary-fixed text-primary'
                              : 'bg-surface-container text-on-surface-variant'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[18px]">{opt.icon}</span>
                        </div>
                        <span className="text-xs font-semibold text-on-surface leading-snug">
                          {opt.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {bookingError && (
                <div className="p-3 rounded-xl bg-error-container text-on-error-container text-xs font-semibold">
                  {bookingError}
                </div>
              )}

              {/* Primary CTA Button + Inline Validation Reason */}
              <div className="flex flex-col gap-2">
                {disabledReason && !bookingSubmitting && (
                  <p
                    role="alert"
                    aria-live="polite"
                    className="text-xs font-semibold text-error text-center m-0"
                  >
                    {disabledReason}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={isReserveDisabled}
                  className={`w-full h-11 rounded-xl text-[13px] font-bold flex items-center justify-center gap-2 border-0 transition-all ${
                    isReserveDisabled
                      ? 'bg-surface-container text-on-surface-variant opacity-60 cursor-not-allowed'
                      : 'bg-gradient-to-r from-primary to-primary-container text-on-primary cursor-pointer shadow-card hover:shadow-elevated'
                  }`}
                >
                  <span>
                    {bookingSubmitting
                      ? 'Processing…'
                      : selectedLot
                        ? `Reserve Spot (${formatINR(reserveAmount * 100)})`
                        : 'Reserve Spot'}
                  </span>
                  <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                </button>
              </div>
            </form>

            <ParkingPriceEstimate
              selectedLot={selectedLot}
              priceEstimate={priceEstimate}
              fromDateTime={fromDateTime}
              untilDateTime={untilDateTime}
            />
          </section>

          {/* Right Column: Your reservations (4 of 12) */}
          <aside className="lg:col-span-4 flex flex-col gap-6 min-w-0">
            <ParkingReservationsList
              bookings={myBookings}
              loading={myBookingsLoading}
              error={myBookingsError}
              onRetry={loadMyBookings}
              onCancelClick={(b) => {
                setCancelError(null);
                setCancelTargetBooking(b);
              }}
            />
          </aside>
        </div>

        <BookingSuccessModal
          confirmationData={confirmationData}
          onClose={() => setConfirmationData(null)}
        />

        <CancelReservationModal
          cancelTargetBooking={cancelTargetBooking}
          cancelSubmitting={cancelSubmitting}
          cancelError={cancelError}
          onClose={() => setCancelTargetBooking(null)}
          onConfirm={handleConfirmCancel}
        />
      </PageContainer>
    </div>
  );
}
