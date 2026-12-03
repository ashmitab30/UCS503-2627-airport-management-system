import { BAGGAGE_STATUSES } from '../../../utils/baggageValidation.js';
import { getBaggageStatusMeta } from './baggageStatusMeta.js';

export default function BaggageStatTiles({ statusCounts }) {
  if (!statusCounts) return null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-3 grid grid-cols-2 md:grid-cols-5 gap-3">
      {BAGGAGE_STATUSES.map((status) => {
        const meta = getBaggageStatusMeta(status);
        const count = statusCounts[status] ?? 0;
        const isLost = status === 'lost';

        return (
          <div
            key={status}
            className={
              isLost
                ? 'col-span-2 md:col-span-1 bg-rose-50/70 hover:bg-rose-50 rounded-xl p-4 transition-colors border border-rose-100'
                : 'bg-slate-50 hover:bg-slate-100/80 rounded-xl p-4 transition-colors'
            }
          >
            <div className="flex items-center gap-2 mb-1.5">
              <span className={`w-2 h-2 rounded-full ${meta.tileDot}`} />
              <span
                className={`text-[11px] font-bold tracking-wider uppercase ${
                  isLost ? 'text-rose-700' : 'text-slate-500'
                }`}
              >
                {meta.label}
              </span>
            </div>
            <div
              className={`text-2xl font-extrabold tabular-nums ${
                isLost ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {count.toLocaleString()}
            </div>
          </div>
        );
      })}
    </div>
  );
}
