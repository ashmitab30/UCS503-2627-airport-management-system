import { normalizeDelaysByReason } from '../../utils/analyticsHelpers.js';

const BAR_COLORS = [
  '#0050cb',
  '#0066ff',
  '#2563eb',
  '#3b82f6',
  '#60a5fa',
  '#93c5fd',
  '#b3c5ff',
];

export default function DelayReasonChart({ delaysByReason = [] }) {
  const items = normalizeDelaysByReason(delaysByReason);
  const maxMinutes = Math.max(1, ...items.map((item) => item.total_minutes || 0));
  const totalMinutes = items.reduce((sum, item) => sum + (item.total_minutes || 0), 0);
  const totalCount = items.reduce((sum, item) => sum + (item.count || 0), 0);

  const summaryAriaLabel = `Delays by reason bar chart. ${totalCount} delayed flights totaling ${totalMinutes} minutes across 7 categories.`;

  return (
    <div
      className="bg-surface-container-lowest p-space-lg rounded-card shadow-card flex flex-col justify-between min-w-0"
      role="region"
      aria-label="Delays by reason"
    >
      <div>
        <div className="flex items-start justify-between gap-space-sm flex-wrap">
          <div className="flex flex-col">
            <h2 className="font-headline-sm text-headline-sm text-on-surface m-0">
              Delays by reason
            </h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5 mb-0">
              Count and average delay minutes across all 7 categories
            </p>
          </div>
          <div className="bg-surface-container-low px-space-sm py-1 rounded-full text-primary font-telemetry text-telemetry tabular-nums">
            {totalMinutes} min total
          </div>
        </div>

        <div className="mt-space-lg flex flex-col gap-space-sm" role="img" aria-label={summaryAriaLabel}>
          {items.map((item, idx) => {
            const pct = totalMinutes > 0 ? Math.round((item.total_minutes / maxMinutes) * 100) : 0;
            const barWidth = item.total_minutes > 0 ? Math.max(4, pct) : 0;
            const color = BAR_COLORS[idx % BAR_COLORS.length];
            const avgText = item.count > 0 ? `${item.avg_minutes ?? 0} min avg` : '0 min avg';
            const tooltip = `${item.reason_code} (${item.label}): ${item.count} flights, ${avgText}, ${item.total_minutes} min total`;

            return (
              <div key={item.reason_code} className="flex flex-col gap-1" title={tooltip}>
                <div className="flex items-center justify-between gap-2 font-label-md text-label-md flex-wrap">
                  <span className="text-on-surface font-semibold flex items-center gap-2 min-w-0">
                    <span className="text-xs font-telemetry text-primary bg-primary-fixed/60 px-1.5 py-0.5 rounded">
                      {item.reason_code}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="text-on-surface-variant font-telemetry text-telemetry tabular-nums shrink-0">
                    {item.count} {item.count === 1 ? 'flight' : 'flights'}{' '}
                    <span className="font-normal text-outline">· {avgText}</span>
                  </span>
                </div>
                <svg
                  className="w-full h-3 block rounded-full overflow-hidden"
                  viewBox="0 0 100 6"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <rect x="0" y="0" width="100" height="6" rx="3" fill="#f1f3ff" />
                  {barWidth > 0 && (
                    <rect x="0" y="0" width={barWidth} height="6" rx="3" fill={color} />
                  )}
                </svg>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
