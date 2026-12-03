import { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiFetch } from '../../api/client.js';
import EmptyState from '../../components/common/EmptyState.jsx';
import GateTelemetryCard from './gate/GateTelemetryCard.jsx';
import GateScannerPanel from './gate/GateScannerPanel.jsx';
import GateManifestTable from './gate/GateManifestTable.jsx';

export default function StaffGate() {
  const { token, user } = useAuth();
  const isReadOnly = user?.role === 'admin' || user?.role === 'ops_manager';

  const [inputVal, setInputVal] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const [flights, setFlights] = useState([]);
  const [flightsLoading, setFlightsLoading] = useState(true);
  const [flightsError, setFlightsError] = useState(null);
  const [selectedFlightId, setSelectedFlightId] = useState('');
  const [queueData, setQueueData] = useState(null);
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState(null);

  const loadFlights = () => {
    if (!token) return;
    setFlightsLoading(true);
    setFlightsError(null);
    apiFetch('/flights?limit=50', { token })
      .then((data) => {
        const flightList = data.flights || [];
        setFlights(flightList);
        if (flightList.length > 0 && !selectedFlightId) {
          setSelectedFlightId(flightList[0].id);
        }
      })
      .catch((err) => {
        console.error('Could not load flights for gate boarding:', err);
        setFlightsError('Something went wrong loading flights. Try again.');
      })
      .finally(() => {
        setFlightsLoading(false);
      });
  };

  useEffect(() => {
    loadFlights();
  }, [token]);

  const loadQueue = (flightId) => {
    if (!flightId || !token) return;
    setQueueLoading(true);
    setQueueError(null);
    apiFetch(`/flights/${flightId}/boarding-queue`, { token })
      .then((data) => {
        setQueueData(data);
      })
      .catch((err) => {
        console.error('Could not load boarding queue:', err);
        setQueueError('Something went wrong loading boarding queue. Try again.');
      })
      .finally(() => {
        setQueueLoading(false);
      });
  };

  useEffect(() => {
    if (selectedFlightId) {
      loadQueue(selectedFlightId);
    }
  }, [selectedFlightId, token]);

  async function handleBoard(e) {
    if (e) e.preventDefault();
    if (!inputVal.trim()) {
      setError('Please enter a booking reference or paste a scanned QR code URL.');
      return;
    }

    setBusy(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await apiFetch('/gate/board', {
        method: 'POST',
        token,
        body: { url: inputVal.trim() },
      });

      setSuccess(res);
      setInputVal('');
      if (selectedFlightId) {
        loadQueue(selectedFlightId);
      }
    } catch (err) {
      console.error('Gate boarding request failed:', err);
      setError(err.message || 'Gate boarding rejected');
    } finally {
      setBusy(false);
    }
  }

  function handleReset() {
    setInputVal('');
    setError(null);
    setSuccess(null);
  }

  const checkedInCount = queueData
    ? (queueData.queue || []).filter((p) => !p.boarded).length
    : 0;
  const boardedCount = queueData ? queueData.boarded_count || 0 : 0;
  const notArrivedCount = queueData ? queueData.not_arrived_count || 0 : 0;
  const totalCount = isReadOnly
    ? (queueData?.total || 0) + notArrivedCount
    : queueData?.total || 0;

  const selectedFlight =
    flights.find((f) => String(f.id) === String(selectedFlightId)) ||
    queueData?.flight ||
    null;

  return (
    <div className="flex flex-col w-full space-y-space-lg">
      {/* Page Header & Top Gate Control Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-md bg-surface-container-lowest p-space-md rounded-2xl shadow-[0_8px_30px_rgba(0,80,203,0.04)]">
        <div className="flex items-center gap-space-md flex-wrap min-w-0">
          <div className="flex items-center gap-space-xs px-3 py-1.5 rounded-full bg-surface-container-low text-primary font-label-md text-label-md shrink-0">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              meeting_room
            </span>
            <span>{isReadOnly ? 'Gate Boarding' : 'Gate Boarding Scanner'}</span>
          </div>

          {flights.length > 0 && (
            <div className="relative min-w-0 max-w-full">
              <label htmlFor="gateFlightSelect" className="sr-only">
                Flight
              </label>
              <div className="flex items-center gap-2 bg-surface-container-low px-4 py-2 rounded-full hover:bg-surface-container transition-colors">
                <span className="w-2.5 h-2.5 rounded-full bg-primary-container animate-pulse shrink-0" aria-hidden="true" />
                <select
                  id="gateFlightSelect"
                  aria-label="Flight"
                  value={selectedFlightId}
                  onChange={(e) => setSelectedFlightId(e.target.value)}
                  className="bg-transparent font-headline-sm text-headline-sm text-on-surface font-bold pr-6 cursor-pointer focus:outline-none appearance-none border-0 p-0 max-w-full"
                >
                  {flights.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.flight_number} ({f.origin_code || 'DEL'} &rarr; {f.dest_code || 'BOM'})
                      {f.gate_code ? ` · Gate ${f.gate_code}` : ''}
                    </option>
                  ))}
                </select>
                <span
                  className="material-symbols-outlined text-outline pointer-events-none -ml-5 text-[20px] shrink-0"
                  aria-hidden="true"
                >
                  expand_more
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-space-sm justify-between md:justify-end">
          <p className="font-body-sm text-body-sm text-on-surface-variant m-0 hidden xl:block">
            {isReadOnly
              ? 'Read-only boarding overview for the selected flight.'
              : 'Scan digital boarding pass QR codes or enter booking references to board.'}
          </p>
          <button
            type="button"
            onClick={() => selectedFlightId && loadQueue(selectedFlightId)}
            disabled={queueLoading || !selectedFlightId}
            title="Refresh Queue"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-container text-on-surface-variant hover:text-primary hover:bg-surface-container-high transition-colors font-label-md text-label-md border-0 cursor-pointer disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              refresh
            </span>
            <span>{queueLoading ? 'Loading…' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Flights Error */}
      {flightsError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-space-md p-space-md rounded-2xl bg-error-container text-on-error-container"
        >
          <span className="font-label-md text-label-md font-semibold">{flightsError}</span>
          <button
            type="button"
            onClick={loadFlights}
            className="px-4 py-1.5 rounded-full bg-surface-container-lowest text-on-surface font-label-sm text-label-sm font-bold border-0 cursor-pointer hover:bg-surface-container-low transition-colors shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* No Flights Empty State */}
      {!flightsLoading && !flightsError && flights.length === 0 && (
        <EmptyState
          icon="flight_takeoff"
          title="No flights available for boarding"
          description="There are currently no active flights scheduled for gate boarding."
        />
      )}

      {/* Hero Current Flight Telemetry Card */}
      {selectedFlight && flights.length > 0 && (
        <GateTelemetryCard
          flight={selectedFlight}
          boardedCount={boardedCount}
          totalCount={totalCount}
        />
      )}

      {/* Scanner & Input Panel (ground_crew only) */}
      {!isReadOnly && (
        <GateScannerPanel
          inputVal={inputVal}
          onInputChange={setInputVal}
          busy={busy}
          onSubmit={handleBoard}
          onReset={handleReset}
          success={success}
          error={error}
        />
      )}

      {/* Boarding Queue Panel */}
      {(flights.length > 0 || queueError || queueLoading) && (
        <div className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-[0_8px_30px_rgba(0,102,255,0.05)] space-y-space-md">
          {queueError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-space-md p-space-md rounded-2xl bg-error-container text-on-error-container"
            >
              <span className="font-label-md text-label-md font-semibold">{queueError}</span>
              <button
                type="button"
                onClick={() => selectedFlightId && loadQueue(selectedFlightId)}
                className="px-4 py-1.5 rounded-full bg-surface-container-lowest text-on-surface font-label-sm text-label-sm font-bold border-0 cursor-pointer hover:bg-surface-container-low transition-colors shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {queueLoading && !queueData && (
            <p className="font-body-md text-body-md text-outline py-4 m-0">
              Loading boarding queue…
            </p>
          )}

          <GateManifestTable
            isReadOnly={isReadOnly}
            queueData={queueData}
            boardedCount={boardedCount}
            checkedInCount={checkedInCount}
            notArrivedCount={notArrivedCount}
          />
        </div>
      )}

      {/* Quick Protocol Guidelines */}
      <div className="px-space-lg py-space-md rounded-2xl border border-dashed border-outline-variant bg-surface-container-low/50">
        <p className="m-0 font-body-sm text-body-sm text-on-surface-variant">
          Passengers must be checked in before they can board.
        </p>
      </div>
    </div>
  );
}
