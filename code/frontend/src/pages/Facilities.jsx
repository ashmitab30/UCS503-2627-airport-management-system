import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { apiFetch } from '../api/client.js';
import SiteHeader from './SiteHeader.jsx';
import PageContainer from '../components/common/PageContainer.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import {
  FACILITY_TYPES,
  FACILITY_TYPE_CONFIG,
  getFacilityTypeMeta,
} from '../utils/facilitiesHelpers.js';

function getStatusBadgeClasses(status) {
  if (status === 'open') {
    return {
      pill: 'bg-secondary-fixed text-on-secondary-fixed',
      dot: 'bg-secondary',
      label: 'Open',
    };
  }
  if (status === 'closed') {
    return {
      pill: 'bg-error-container text-on-error-container',
      dot: 'bg-error',
      label: 'Temporarily closed',
    };
  }
  return {
    pill: 'bg-warn-bg text-warn-text',
    dot: 'bg-warn',
    label: status || 'Unknown',
  };
}

function formatAirportLabel(airport) {
  const location = airport.city ? `, ${airport.city}` : '';
  return `${airport.code} · ${airport.name}${location}`;
}

export default function Facilities() {
  const { token } = useAuth();
  const { socket } = useSocket();

  const [airports, setAirports] = useState([]);
  const [selectedAirportId, setSelectedAirportId] = useState('');
  const [selectedType, setSelectedType] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [facilities, setFacilities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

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

  // Load facilities when filters change
  const loadFacilities = async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedAirportId) params.set('airport_id', selectedAirportId);
      if (selectedType && selectedType !== 'all') params.set('type', selectedType);
      if (statusFilter && statusFilter !== 'all') params.set('status', statusFilter);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      params.set('limit', '100');

      const data = await apiFetch(`/facilities?${params.toString()}`, { token });
      setFacilities(data.facilities || []);
    } catch (err) {
      console.error('Could not load facilities:', err);
      setError('Something went wrong loading facilities. Try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFacilities();
  }, [selectedAirportId, selectedType, statusFilter, searchQuery, token]);

  // Live real-time socket listeners
  useEffect(() => {
    if (!socket) return;

    function handleFacilityUpdate() {
      loadFacilities();
    }

    socket.on('facility:created', handleFacilityUpdate);
    socket.on('facility:updated', handleFacilityUpdate);
    socket.on('facility:status_updated', handleFacilityUpdate);
    socket.on('facility:deleted', handleFacilityUpdate);

    return () => {
      socket.off('facility:created', handleFacilityUpdate);
      socket.off('facility:updated', handleFacilityUpdate);
      socket.off('facility:status_updated', handleFacilityUpdate);
      socket.off('facility:deleted', handleFacilityUpdate);
    };
  }, [socket, selectedAirportId, selectedType, statusFilter, searchQuery]);

  // Flat list ordered by terminal then name
  const sortedFacilities = useMemo(() => {
    return [...facilities].sort((a, b) => {
      const termA = (a.location_terminal || 'Main Terminal').toLowerCase();
      const termB = (b.location_terminal || 'Main Terminal').toLowerCase();
      if (termA !== termB) return termA.localeCompare(termB);
      return (a.name || '').toLowerCase().localeCompare((b.name || '').toLowerCase());
    });
  }, [facilities]);

  const openOnly = statusFilter === 'open';
  const hasActiveFilters = selectedType !== 'all' || statusFilter !== 'all' || searchQuery.trim() !== '';

  function handleClearFilters() {
    setSelectedType('all');
    setStatusFilter('all');
    setSearchQuery('');
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      <SiteHeader />

      <PageContainer>
        {/* Header Area */}
        <div className="flex flex-col gap-2 mb-6">
          <div className="flex items-center gap-1 text-on-surface-variant text-[11px] leading-[16px] tracking-[0.03em] font-semibold">
            <span>Airport Guide</span>
            <span className="material-symbols-outlined text-[14px]">chevron_right</span>
            <span className="text-primary font-bold">Facilities Directory</span>
          </div>
          <h1 className="font-display text-[24px] sm:text-[32px] leading-[32px] sm:leading-[40px] font-bold text-on-surface tracking-[-0.02em] m-0">
            Airport Facilities
          </h1>
          <p className="text-[16px] leading-[24px] tracking-[-0.005em] font-normal text-on-surface-variant max-w-2xl m-0">
            Explore lounges, dining, retail, charging stations, and passenger services across all terminals.
          </p>
        </div>

        {/* Controls Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-surface-low p-4 rounded-2xl shadow-sm mb-6">
          {/* Left Controls */}
          <div className="flex flex-wrap items-center gap-4 flex-1 min-w-0">
            {/* Airport Selector */}
            <div className="relative inline-flex items-center w-full sm:w-auto max-w-full">
              <label className="sr-only" htmlFor="airport-select">
                Select Airport
              </label>
              <span className="material-symbols-outlined absolute left-3 text-primary text-[20px] pointer-events-none">
                flight_takeoff
              </span>
              <select
                id="airport-select"
                aria-label="Select Airport"
                value={selectedAirportId}
                onChange={(e) => setSelectedAirportId(e.target.value)}
                className="h-11 w-full sm:w-auto max-w-full pl-10 pr-9 bg-surface-lowest text-on-surface text-[13px] leading-[18px] tracking-[0.01em] font-semibold rounded-2xl shadow-sm border-0 appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary-fixed truncate"
              >
                {airports.length === 0 ? (
                  <option value="">Loading airports...</option>
                ) : (
                  airports.map((a) => (
                    <option key={a.id} value={String(a.id)}>
                      {formatAirportLabel(a)}
                    </option>
                  ))
                )}
              </select>
              <span className="material-symbols-outlined absolute right-3 text-on-surface-variant text-[18px] pointer-events-none">
                expand_more
              </span>
            </div>

            {/* Search Input */}
            <div className="relative flex-1 min-w-[200px] sm:max-w-md">
              <label className="sr-only" htmlFor="facility-search">
                Search Facilities
              </label>
              <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px] pointer-events-none">
                search
              </span>
              <input
                id="facility-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search facilities (e.g., Lounge, Cafe, Gate)..."
                className="w-full h-11 pl-10 pr-9 bg-surface-lowest text-on-surface placeholder:text-outline text-[14px] leading-[20px] font-normal rounded-2xl border-0 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-fixed"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 bg-transparent border-0 text-on-surface-variant hover:text-on-surface cursor-pointer p-1 rounded-full"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              )}
            </div>
          </div>

          {/* Right Controls: Open Only Segmented Toggle */}
          <div className="flex items-center bg-surface-highest p-1 rounded-2xl shrink-0">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              aria-pressed={statusFilter === 'all'}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-[13px] leading-[18px] font-semibold border-0 cursor-pointer transition-all ${
                statusFilter === 'all'
                  ? 'bg-surface-lowest text-primary shadow-sm'
                  : 'bg-transparent text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span>All</span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={openOnly}
              onClick={() => setStatusFilter(openOnly ? 'all' : 'open')}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-[13px] leading-[18px] font-semibold border-0 cursor-pointer transition-all ${
                openOnly
                  ? 'bg-surface-lowest text-primary shadow-sm'
                  : 'bg-transparent text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-secondary" />
              <span>Open only</span>
            </button>
          </div>
        </div>

        {/* Category Filter Chips + Count */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
          <div
            className="flex items-center gap-2 overflow-x-auto pb-1 min-w-0"
            aria-label="Filter by Category"
          >
            <button
              type="button"
              onClick={() => setSelectedType('all')}
              aria-pressed={selectedType === 'all'}
              className={`whitespace-nowrap px-4 py-2 rounded-full text-[11px] leading-[16px] tracking-[0.03em] font-semibold border-0 cursor-pointer transition-all ${
                selectedType === 'all'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-lowest text-on-surface-variant hover:text-on-surface hover:bg-surface-high'
              }`}
            >
              {selectedType === 'all' ? `All Facilities (${facilities.length})` : 'All Facilities'}
            </button>

            {FACILITY_TYPES.map((typeKey) => {
              const meta = FACILITY_TYPE_CONFIG[typeKey];
              const isSelected = selectedType === typeKey;
              return (
                <button
                  key={typeKey}
                  type="button"
                  onClick={() => setSelectedType(typeKey)}
                  aria-pressed={isSelected}
                  className={`whitespace-nowrap px-4 py-2 rounded-full text-[11px] leading-[16px] tracking-[0.03em] font-semibold border-0 cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-lowest text-on-surface-variant hover:text-on-surface hover:bg-surface-high'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>

          {!loading && !error && (
            <div className="text-xs font-medium text-on-surface-variant shrink-0 tabular-nums">
              {facilities.length} {facilities.length === 1 ? 'facility' : 'facilities'} found
            </div>
          )}
        </div>

        {/* Error State */}
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-4 p-4 mb-6 rounded-2xl bg-error-container text-on-error-container"
          >
            <div className="flex items-center gap-2.5 text-sm font-medium">
              <span className="material-symbols-outlined text-[20px]">error</span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={loadFacilities}
              className="px-4 py-1.5 rounded-full bg-error text-on-error text-xs font-semibold border-0 cursor-pointer hover:opacity-90 transition-opacity"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading Skeleton Grid */}
        {loading && (
          <div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
            aria-label="Loading facilities"
          >
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <div
                key={idx}
                className="bg-surface-lowest rounded-card p-6 shadow-card animate-pulse"
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="w-11 h-11 rounded-full bg-surface-container" />
                  <div className="w-20 h-6 rounded-full bg-surface-container" />
                </div>
                <div className="h-5 w-3/4 rounded bg-surface-container mb-2" />
                <div className="h-4 w-1/2 rounded bg-surface-low" />
              </div>
            ))}
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && sortedFacilities.length === 0 && (
          <EmptyState
            icon="search_off"
            title="No facilities found"
            description="No facilities match your selected airport, category, or search keywords. Try clearing your filters or selecting another airport."
            actionLabel={hasActiveFilters ? 'Clear filters' : undefined}
            onAction={hasActiveFilters ? handleClearFilters : undefined}
          />
        )}

        {/* Flat 3-Column Facility Cards Grid */}
        {!loading && sortedFacilities.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-start">
            {sortedFacilities.map((facility) => {
              const meta = getFacilityTypeMeta(facility.type);
              const statusBadge = getStatusBadgeClasses(facility.status);

              return (
                <article
                  key={facility.id}
                  className="bg-surface-lowest rounded-card p-6 shadow-card hover:shadow-elevated border-0 transition-shadow flex flex-col gap-3"
                >
                  {/* Top Row: Tinted Circle Icon Tile & Status Pill */}
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="w-11 h-11 rounded-full bg-primary-fixed text-primary flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[22px]">{meta.icon}</span>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] leading-[16px] tracking-[0.03em] font-semibold ${statusBadge.pill}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dot}`} />
                      <span>{statusBadge.label}</span>
                    </span>
                  </div>

                  {/* Facility Name */}
                  <h3 className="font-display text-[18px] leading-[24px] font-bold tracking-[-0.01em] text-on-surface m-0 line-clamp-1">
                    {facility.name}
                  </h3>

                  {/* Location Line */}
                  <div className="flex items-center gap-1.5 text-on-surface-variant text-[12px] leading-[16px]">
                    <span className="material-symbols-outlined text-[16px] text-primary shrink-0">
                      location_on
                    </span>
                    <span>
                      {facility.location_terminal || 'Main Terminal'}
                      {facility.location_gate_proximity
                        ? ` · ${facility.location_gate_proximity}`
                        : ''}
                    </span>
                  </div>

                  {/* Description (only if real data exists) */}
                  {facility.description?.trim() && (
                    <p className="text-[12px] leading-[16px] text-on-surface-variant line-clamp-2 m-0">
                      {facility.description.trim()}
                    </p>
                  )}

                  {/* Opening Hours Footer (only if real data exists) */}
                  {facility.opening_hours?.trim() && (
                    <div className="pt-3 mt-1 border-0 border-t border-solid border-outline-variant flex items-center gap-1.5 text-[12px] leading-[16px] text-on-surface-variant">
                      <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">
                        schedule
                      </span>
                      <span>{facility.opening_hours.trim()}</span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </PageContainer>
    </div>
  );
}
