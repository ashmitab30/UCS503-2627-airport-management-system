import { formatConnectionAlertText } from './myFlightsHelpers.js';

export default function ConnectionAlert({ connection, airports = [], onSeeOtherFlights }) {
  if (!connection || (connection.status !== 'at_risk' && connection.status !== 'missed')) {
    return null;
  }

  const isMissed = connection.status === 'missed';
  const message = formatConnectionAlertText(connection, airports);

  return (
    <div
      role="status"
      className={`w-full rounded-xl border p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        isMissed
          ? 'bg-rose-50 border-rose-200 text-rose-900'
          : 'bg-amber-50 border-amber-200 text-amber-900'
      }`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`material-symbols-outlined text-[20px] shrink-0 mt-0.5 ${
            isMissed ? 'text-rose-700' : 'text-amber-700'
          }`}
        >
          {isMissed ? 'error' : 'warning'}
        </span>
        <p className="text-sm font-medium m-0 leading-snug">{message}</p>
      </div>
      <button
        type="button"
        onClick={() => onSeeOtherFlights(connection)}
        className={`px-4 py-2 rounded-full text-xs font-bold text-white shrink-0 transition-colors ${
          isMissed
            ? 'bg-rose-600 hover:bg-rose-700'
            : 'bg-blue-600 hover:bg-blue-700'
        }`}
      >
        See other flights
      </button>
    </div>
  );
}
