import { BAGGAGE_STATUS_LABELS } from '../../../utils/baggageValidation.js';

export const BAGGAGE_STATUS_META = {
  checked_in: {
    label: BAGGAGE_STATUS_LABELS.checked_in,
    pillBg: 'bg-slate-100',
    pillText: 'text-slate-700',
    dot: 'bg-blue-600',
    tileDot: 'bg-blue-600',
  },
  loaded: {
    label: BAGGAGE_STATUS_LABELS.loaded,
    pillBg: 'bg-sky-50',
    pillText: 'text-sky-700',
    dot: 'bg-sky-500',
    tileDot: 'bg-sky-500',
  },
  in_transit: {
    label: BAGGAGE_STATUS_LABELS.in_transit,
    pillBg: 'bg-amber-50',
    pillText: 'text-amber-800',
    dot: 'bg-amber-500',
    tileDot: 'bg-indigo-500',
  },
  arrived: {
    label: BAGGAGE_STATUS_LABELS.arrived,
    pillBg: 'bg-emerald-50',
    pillText: 'text-emerald-700',
    dot: 'bg-emerald-500',
    tileDot: 'bg-emerald-500',
  },
  lost: {
    label: BAGGAGE_STATUS_LABELS.lost,
    pillBg: 'bg-rose-50',
    pillText: 'text-rose-700',
    dot: 'bg-rose-600',
    tileDot: 'bg-rose-600',
  },
};

export function getBaggageStatusMeta(status) {
  return (
    BAGGAGE_STATUS_META[status] || {
      label: BAGGAGE_STATUS_LABELS[status] || status || 'Unknown',
      pillBg: 'bg-slate-100',
      pillText: 'text-slate-700',
      dot: 'bg-slate-500',
      tileDot: 'bg-slate-500',
    }
  );
}
