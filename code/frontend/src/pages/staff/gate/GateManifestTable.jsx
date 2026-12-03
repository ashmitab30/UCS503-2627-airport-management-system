import { useState, useEffect, useMemo } from 'react';
import EmptyState from '../../../components/common/EmptyState.jsx';

function StatusBadge({ status }) {
  if (status === 'Boarded') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 font-label-sm text-label-sm font-bold whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
        Boarded
      </span>
    );
  }
  if (status === 'Checked In') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 text-secondary font-label-sm text-label-sm font-bold whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-secondary-container" aria-hidden="true" />
        Checked In
      </span>
    );
  }
  if (status === 'Waiting') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 text-secondary font-label-sm text-label-sm font-bold whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-secondary-container" aria-hidden="true" />
        Waiting
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-high text-outline font-label-sm text-label-sm font-bold whitespace-nowrap">
      <span className="w-1.5 h-1.5 rounded-full bg-outline" aria-hidden="true" />
      Not Arrived
    </span>
  );
}

export default function GateManifestTable({
  isReadOnly,
  queueData,
  boardedCount,
  checkedInCount,
  notArrivedCount,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  useEffect(() => {
    setSearchQuery('');
    setStatusFilter('all');
  }, [queueData?.flight?.id]);

  const rows = useMemo(() => {
    if (!queueData) return [];
    if (isReadOnly) {
      return [
        ...(queueData.queue || []).map((p) => ({
          ...p,
          displayStatus: p.boarded ? 'Boarded' : 'Checked In',
          filterKey: p.boarded ? 'boarded' : 'checked-in',
        })),
        ...(queueData.not_arrived || []).map((p) => ({
          ...p,
          displayStatus: 'Not Arrived',
          filterKey: 'not-arrived',
        })),
      ];
    }
    return (queueData.queue || []).map((p) => ({
      ...p,
      displayStatus: p.boarded ? 'Boarded' : 'Waiting',
      filterKey: p.boarded ? 'boarded' : 'waiting',
    }));
  }, [queueData, isReadOnly]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((p) => {
      if (statusFilter !== 'all' && p.filterKey !== statusFilter) return false;
      if (!q) return true;
      const haystack = [p.seat_number, p.passenger_name, p.booking_ref]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, statusFilter, searchQuery]);

  if (!queueData) return null;

  const totalBooked = (queueData.total || 0) + (queueData.not_arrived_count || 0);
  const crewWaitingCount = Math.max(0, (queueData.total || 0) - (queueData.boarded_count || 0));

  const filterTabs = isReadOnly
    ? [
        { key: 'all', label: `All (${totalBooked})` },
        { key: 'boarded', label: `Boarded (${boardedCount})` },
        { key: 'checked-in', label: `Checked In (${checkedInCount})` },
        { key: 'not-arrived', label: `Not Arrived (${notArrivedCount})` },
      ]
    : [
        { key: 'all', label: `All (${queueData.total || 0})` },
        { key: 'boarded', label: `Boarded (${queueData.boarded_count || 0})` },
        { key: 'waiting', label: `Waiting (${crewWaitingCount})` },
      ];

  const hasFilters = Boolean(searchQuery.trim() || statusFilter !== 'all');

  return (
    <div className="space-y-space-md">
      {/* Header & Summary Counts */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm">
        <div className="flex items-center gap-space-sm flex-wrap">
          <h3 className="font-headline-sm text-headline-sm text-on-surface m-0">
            Boarding Manifest
          </h3>
          {isReadOnly ? (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 font-label-sm text-label-sm font-bold">
                Boarded: {boardedCount}
              </span>
              <span className="px-3 py-1 rounded-full bg-sky-50 text-secondary font-label-sm text-label-sm font-bold">
                Checked In: {checkedInCount}
              </span>
              <span className="px-3 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm font-bold">
                Not Arrived: {notArrivedCount}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-3 py-1 rounded-full bg-sky-50 text-secondary font-label-sm text-label-sm font-bold">
                Checked In: {queueData.total || 0}
              </span>
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 font-label-sm text-label-sm font-bold">
                Boarded: {queueData.boarded_count || 0} / {queueData.total || 0}
              </span>
            </div>
          )}
        </div>
        {!isReadOnly && (
          <span className="font-body-sm text-body-sm text-outline">
            Display only &middot; Ordered by Group then Check-in time
          </span>
        )}
      </div>

      {/* Search & Filter Pills */}
      {rows.length > 0 && (
        <div className="space-y-space-sm">
          <div className="relative">
            <span
              className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-outline text-[20px] pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search seat (e.g. 12A), passenger name, PNR ref..."
              aria-label="Search boarding manifest"
              className="w-full pl-11 pr-4 py-2.5 bg-surface-container-low rounded-full border-0 font-body-md text-body-md text-on-surface placeholder-outline focus:ring-2 focus:ring-primary focus:bg-surface-container-lowest transition-all"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar">
            {filterTabs.map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-4 py-1.5 rounded-full font-label-md text-label-md transition-colors border-0 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-primary text-on-primary font-semibold'
                      : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Manifest Table or Empty State */}
      {rows.length === 0 ? (
        <EmptyState
          icon="group_off"
          title={
            isReadOnly
              ? `No passengers booked for flight #${queueData.flight?.flight_number || ''} yet.`
              : `No passengers checked in for flight #${queueData.flight?.flight_number || ''} yet.`
          }
        />
      ) : filteredRows.length === 0 ? (
        <EmptyState
          icon="search_off"
          title="No matching passengers"
          description="Try clearing the search query or switching the status filter."
          actionLabel={hasFilters ? 'Clear filters' : undefined}
          onAction={
            hasFilters
              ? () => {
                  setSearchQuery('');
                  setStatusFilter('all');
                }
              : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low font-label-sm text-label-sm text-outline uppercase tracking-wider">
                <th className="py-3 px-4 rounded-l-2xl">Seat</th>
                <th className="py-3 px-4">Passenger</th>
                <th className="py-3 px-4">Ref</th>
                {!isReadOnly && <th className="py-3 px-4">Boarding Group</th>}
                <th className="py-3 px-4 rounded-r-2xl">Status</th>
              </tr>
            </thead>
            <tbody className="font-body-md text-body-md">
              {filteredRows.map((p) => (
                <tr
                  key={p.booking_id}
                  className={`border-b border-outline-variant/30 transition-colors ${
                    p.displayStatus === 'Boarded'
                      ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                      : 'hover:bg-surface-container-low/40'
                  }`}
                >
                  <td className="py-3.5 px-4 font-headline-sm text-headline-sm text-on-surface font-bold whitespace-nowrap">
                    <span>{p.seat_number || 'TBD'}</span>
                    {!isReadOnly && p.seat_class && (
                      <span className="font-body-sm text-body-sm text-outline ml-1.5 capitalize font-normal">
                        ({p.seat_class})
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-label-md text-label-md font-semibold text-on-surface">
                      {p.passenger_name}
                    </div>
                    {!isReadOnly && p.assistance_type && (
                      <div className="font-body-sm text-body-sm text-primary inline-flex items-center gap-1 mt-0.5">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          accessible
                        </span>
                        <span className="capitalize">{p.assistance_type.replace(/_/g, ' ')}</span>
                      </div>
                    )}
                  </td>
                  <td className="py-3.5 px-4 font-mono font-telemetry text-telemetry text-on-surface-variant uppercase whitespace-nowrap">
                    {p.booking_ref || '—'}
                  </td>
                  {!isReadOnly && (
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`px-2.5 py-1 rounded-md font-label-sm text-label-sm font-semibold ${
                          p.boarding_group === 1
                            ? 'bg-sky-50 text-secondary'
                            : 'bg-surface-container text-on-surface-variant'
                        }`}
                      >
                        {p.boarding_group === 1
                          ? '★ Group 1'
                          : p.boarding_group === 2
                            ? 'Group 2'
                            : 'Unassigned'}
                      </span>
                    </td>
                  )}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <StatusBadge status={p.displayStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
