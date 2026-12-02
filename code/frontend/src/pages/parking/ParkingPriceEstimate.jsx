import { formatINR } from '../../utils/format.js';

export default function ParkingPriceEstimate({
  selectedLot,
  priceEstimate,
  fromDateTime,
  untilDateTime,
}) {
  const hours = selectedLot?.hours ?? priceEstimate?.hours ?? 0;
  const totalAmount =
    selectedLot?.estimated_cost !== undefined
      ? selectedLot.estimated_cost
      : priceEstimate?.amountRupees ?? 0;

  return (
    <div className="bg-surface-lowest rounded-2xl p-5 shadow-card flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-[20px] leading-[28px] font-bold text-on-surface m-0">
          Price estimate
        </h3>
        <span className="material-symbols-outlined text-on-surface-variant text-[20px]">
          receipt_long
        </span>
      </div>

      {!selectedLot ? (
        <p className="text-xs text-on-surface-variant m-0">
          Select an available parking zone and schedule to see your price estimate.
        </p>
      ) : (
        <div className="flex flex-col gap-2.5 text-xs">
          <div className="flex justify-between items-center gap-2">
            <span className="text-on-surface-variant">Selected Zone</span>
            <span className="font-semibold text-on-surface text-right">{selectedLot.name}</span>
          </div>

          <div className="flex justify-between items-center gap-2">
            <span className="text-on-surface-variant">Duration</span>
            <span className="font-semibold text-on-surface tabular-nums">
              {hours} {hours === 1 ? 'hour' : 'hours'}
            </span>
          </div>

          <div className="flex justify-between items-center gap-2">
            <span className="text-on-surface-variant">Hourly Rate</span>
            <span className="font-semibold text-on-surface tabular-nums">
              {formatINR(selectedLot.hourly_rate * 100)} / hr
            </span>
          </div>

          {!priceEstimate?.valid && fromDateTime && untilDateTime && (
            <div className="text-[11px] font-semibold text-error">
              {priceEstimate?.error}
            </div>
          )}

          <div className="mt-1 bg-surface-low p-3 rounded-xl flex justify-between items-baseline">
            <span className="text-[11px] text-on-surface-variant uppercase font-bold tracking-wider">
              Total Payable
            </span>
            <span className="font-display text-2xl text-primary font-bold tracking-tight tabular-nums">
              {formatINR(totalAmount * 100)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
