import { useState } from 'react';
import { formatTrendDayLabel } from '../../utils/analyticsHelpers.js';

export default function DelayTrendChart({ dailyDelayTrend = [] }) {
  const [activeIndex, setActiveIndex] = useState(null);

  const points = Array.isArray(dailyDelayTrend)
    ? dailyDelayTrend.filter((d) => d && typeof d === 'object' && d.date)
    : [];
  const hasPoints = points.length > 0;

  const maxDelay = Math.max(
    10,
    ...points.map((d) => (d.avg_delay_minutes !== null && d.avg_delay_minutes !== undefined ? d.avg_delay_minutes : 0))
  );
  const yCeiling = Math.ceil(maxDelay / 10) * 10;
  const yTicks = [0, Math.round(yCeiling / 2), yCeiling];

  const width = 540;
  const height = 210;
  const padLeft = 42;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 20;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const coords = points.map((d, idx) => {
    const val = d.avg_delay_minutes !== null && d.avg_delay_minutes !== undefined ? d.avg_delay_minutes : 0;
    const x = points.length === 1 ? padLeft + plotW / 2 : padLeft + (idx / (points.length - 1)) * plotW;
    const y = padTop + plotH - (val / yCeiling) * plotH;
    return { ...d, val, x, y };
  });

  const linePath = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)},${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} Z`
      : '';

  const activePoint = activeIndex !== null && coords[activeIndex] ? coords[activeIndex] : null;
  const totalDelayed = points.reduce((sum, p) => sum + (p.delayed_flights || 0), 0);

  const ariaSummary = hasPoints
    ? `Daily delay trend line chart showing ${points.length} days and ${totalDelayed} delayed flights, measured in average delay minutes.`
    : 'Daily delay trend chart with no data for this period.';

  // Choose up to 6 evenly spaced x-axis labels
  const labelIndices = [];
  if (coords.length > 0) {
    const step = Math.max(1, Math.ceil(coords.length / 6));
    for (let i = 0; i < coords.length; i += step) labelIndices.push(i);
    if (labelIndices[labelIndices.length - 1] !== coords.length - 1) {
      labelIndices.push(coords.length - 1);
    }
  }

  return (
    <div
      className="bg-surface-container-lowest p-space-lg rounded-card shadow-card flex flex-col justify-between min-w-0"
      role="region"
      aria-label="Delay trend"
    >
      <div>
        <div className="flex items-start justify-between gap-space-sm flex-wrap">
          <div className="flex flex-col">
            <h2 className="font-headline-sm text-headline-sm text-on-surface m-0">
              Delay trend
            </h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5 mb-0">
              Daily average departure delay (minutes)
            </p>
          </div>
          <div className="flex items-center gap-1.5 font-label-sm text-label-sm text-on-surface">
            <span className="w-3 h-0.5 bg-primary-container rounded" />
            <span>Avg delay (min)</span>
          </div>
        </div>

        {!hasPoints ? (
          <div className="mt-space-lg h-56 flex items-center justify-center rounded-2xl bg-surface-low text-body-sm text-on-surface-variant">
            No daily delay trend data for this period.
          </div>
        ) : (
          <div className="relative mt-space-lg">
            {activePoint && (
              <div
                className="mb-2 inline-flex items-center gap-2 bg-inverse-surface text-inverse-on-surface px-3 py-1.5 rounded-xl text-xs font-label-sm shadow-sm tabular-nums"
                role="status"
              >
                <span className="font-semibold">{formatTrendDayLabel(activePoint.date)}</span>
                <span>·</span>
                <span>{activePoint.val} min avg</span>
                <span>·</span>
                <span>
                  {activePoint.delayed_flights} {activePoint.delayed_flights === 1 ? 'delayed flight' : 'delayed flights'}
                </span>
              </div>
            )}

            <svg
              className="w-full h-56 overflow-visible block"
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label={ariaSummary}
            >
              <defs>
                <linearGradient id="delayTrendAreaGrad" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#0066ff" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#0066ff" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {yTicks.map((tick) => {
                const y = padTop + plotH - (tick / yCeiling) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      x2={width - padRight}
                      y1={y}
                      y2={y}
                      stroke={tick === 0 ? '#c2c6d8' : '#e2e8f0'}
                      strokeDasharray={tick === 0 ? undefined : '3,3'}
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 4}
                      textAnchor="end"
                      fill="#727687"
                      fontSize="10"
                      fontFamily="Inter, sans-serif"
                    >
                      {tick}m
                    </text>
                  </g>
                );
              })}

              {areaPath && <path d={areaPath} fill="url(#delayTrendAreaGrad)" />}
              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke="#0066ff"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2.5"
                />
              )}

              {coords.map((c, idx) => {
                const isActive = activeIndex === idx;
                return (
                  <g key={c.date}>
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={isActive ? 6 : 3.5}
                      fill={isActive ? '#0066ff' : '#ffffff'}
                      stroke={isActive ? '#ffffff' : '#0066ff'}
                      strokeWidth="2"
                      className="cursor-pointer"
                      tabIndex={0}
                      aria-label={`${formatTrendDayLabel(c.date)}: ${c.val} min average delay, ${c.delayed_flights} delayed flights`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseLeave={() => setActiveIndex(null)}
                      onFocus={() => setActiveIndex(idx)}
                      onBlur={() => setActiveIndex(null)}
                    >
                      <title>
                        {`${formatTrendDayLabel(c.date)}: ${c.val} min avg delay · ${c.delayed_flights} delayed flights`}
                      </title>
                    </circle>
                  </g>
                );
              })}
            </svg>

            <div className="flex items-center justify-between text-outline font-label-sm text-label-sm pl-10 pr-2 mt-1">
              {labelIndices.map((idx) => (
                <span key={coords[idx].date}>{formatTrendDayLabel(coords[idx].date)}</span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
