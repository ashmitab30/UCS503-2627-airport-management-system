function classifyScanError(message) {
  const text = String(message || '');
  if (/already.*boarded|already used|duplicate/i.test(text)) {
    return {
      title: 'Invalid / Already Used',
      containerClass: 'bg-red-50 text-red-900 border border-red-200',
      iconBgClass: 'bg-red-600 text-white',
      titleClass: 'text-red-950',
      subClass: 'text-red-700',
      icon: 'error',
    };
  }
  if (/wrong flight|different flight|cancelled|departed/i.test(text)) {
    return {
      title: 'Wrong Flight Detected',
      containerClass: 'bg-amber-50 text-amber-950 border border-amber-200',
      iconBgClass: 'bg-amber-500 text-white',
      titleClass: 'text-amber-950',
      subClass: 'text-amber-800',
      icon: 'alt_route',
    };
  }
  if (/checked in/i.test(text)) {
    return {
      title: 'Not Checked In',
      containerClass: 'bg-amber-50 text-amber-950 border border-amber-200',
      iconBgClass: 'bg-amber-500 text-white',
      titleClass: 'text-amber-950',
      subClass: 'text-amber-800',
      icon: 'warning',
    };
  }
  return {
    title: 'Boarding Refused',
    containerClass: 'bg-error-container text-on-error-container border border-error/20',
    iconBgClass: 'bg-error text-on-error',
    titleClass: 'text-on-error-container',
    subClass: 'text-on-error-container/80',
    icon: 'block',
  };
}

export default function GateScannerPanel({
  inputVal,
  onInputChange,
  busy,
  onSubmit,
  onReset,
  success,
  error,
}) {
  const errorMeta = error ? classifyScanError(error) : null;

  return (
    <div className="space-y-space-md">
      {/* Scanner & Input Card */}
      <div className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-[0_8px_30px_rgba(0,102,255,0.05)]">
        <form onSubmit={onSubmit} className="flex flex-col gap-space-md">
          <div className="flex items-center gap-space-sm">
            <div className="w-9 h-9 rounded-full bg-primary-fixed flex items-center justify-center text-primary shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                barcode_scanner
              </span>
            </div>
            <div>
              <h2 className="font-headline-sm text-headline-sm text-on-surface m-0">
                Boarding Pass Scanner
              </h2>
              <p className="font-body-sm text-body-sm text-outline m-0">
                Supports direct hardware barcode scanner input, pasted verification URLs, or manual booking references.
              </p>
            </div>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="font-label-sm text-label-sm text-outline uppercase tracking-wider">
              Scanned QR Code URL or Booking Reference
            </span>
            <div className="flex flex-col sm:flex-row gap-space-sm">
              <input
                type="text"
                value={inputVal}
                onChange={(e) => onInputChange(e.target.value)}
                placeholder="Paste scanned URL (http://.../verify/BK... or BK-XXXXX)"
                autoFocus
                disabled={busy}
                className="flex-1 min-w-0 px-4 py-2.5 bg-surface-container-low rounded-full border-0 font-mono text-body-md text-on-surface placeholder-outline focus:ring-2 focus:ring-primary focus:bg-surface-container-lowest transition-all"
              />
              <button
                type="submit"
                disabled={busy || !inputVal.trim()}
                className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-full bg-gradient-to-r from-primary to-primary-container text-on-primary font-label-md text-label-md font-bold shadow-lg shadow-primary/25 hover:shadow-primary/40 transition-all border-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  how_to_reg
                </span>
                <span>{busy ? 'Verifying…' : 'Mark as Boarded'}</span>
              </button>
            </div>
          </label>

          {(inputVal || error || success) && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onReset}
                className="bg-transparent border-0 text-primary font-label-sm text-label-sm font-bold cursor-pointer hover:underline p-0"
              >
                Clear Scanner
              </button>
            </div>
          )}
        </form>
      </div>

      {/* Success Banner */}
      {success && (
        <div
          role="status"
          className="p-space-md rounded-2xl bg-emerald-50 text-emerald-900 border border-emerald-200 flex items-start gap-space-md shadow-sm"
        >
          <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              check_circle
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-space-sm flex-wrap">
              <span className="font-headline-sm text-headline-sm text-emerald-950 font-bold">
                Passenger Successfully Boarded
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-200/70 text-emerald-900 font-label-sm text-label-sm font-bold uppercase">
                {success.status}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-space-sm bg-surface-container-lowest/80 p-space-md rounded-xl mt-space-sm">
              <div className="min-w-0">
                <div className="font-label-sm text-label-sm text-outline uppercase">PASSENGER</div>
                <div className="font-label-md text-label-md font-bold text-on-surface mt-0.5 truncate">
                  {success.passenger_name}
                </div>
              </div>
              <div className="min-w-0">
                <div className="font-label-sm text-label-sm text-outline uppercase">FLIGHT</div>
                <div className="font-label-md text-label-md font-bold text-primary mt-0.5">
                  {success.flight_number}
                </div>
              </div>
              <div className="min-w-0">
                <div className="font-label-sm text-label-sm text-outline uppercase">SEAT</div>
                <div className="font-label-md text-label-md font-bold text-on-surface mt-0.5">
                  {success.seat_number}
                </div>
              </div>
              <div className="min-w-0">
                <div className="font-label-sm text-label-sm text-outline uppercase">REF</div>
                <div className="font-telemetry text-telemetry font-bold text-on-surface-variant mt-0.5 font-mono">
                  {success.booking_ref}
                </div>
              </div>
              <div className="min-w-0">
                <div className="font-label-sm text-label-sm text-outline uppercase">BOARDING GROUP</div>
                <div
                  className={`font-label-md text-label-md font-bold mt-0.5 ${
                    success.boarding_group === 1 ? 'text-secondary' : 'text-on-surface'
                  }`}
                >
                  {success.boarding_group === 1
                    ? '★ Group 1 (Priority)'
                    : success.boarding_group === 2
                      ? 'Group 2'
                      : 'Unassigned'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Error / Refusal Banner */}
      {error && errorMeta && (
        <div
          role="alert"
          className={`p-space-md rounded-2xl flex items-start gap-space-md shadow-sm ${errorMeta.containerClass}`}
        >
          <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${errorMeta.iconBgClass}`}>
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              {errorMeta.icon}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <div className={`font-headline-sm text-headline-sm font-bold ${errorMeta.titleClass}`}>
              {errorMeta.title}
            </div>
            <div className="font-body-md text-body-md mt-1">{error}</div>
            <div className={`font-body-sm text-body-sm mt-1 ${errorMeta.subClass}`}>
              Please direct passenger to customer service or check-in assistance desk.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
