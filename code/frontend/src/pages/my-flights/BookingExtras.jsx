import { formatDate, formatTime } from '../../utils/format.js';
import { BAGGAGE_STATUS_LABELS, getStatusBadgeStyle } from '../../utils/baggageValidation.js';
import { ASSISTANCE_TYPE_LABELS } from '../../utils/assistanceValidation.js';
import { PIPELINE_STEPS, PIPELINE_LABELS } from './myFlightsHelpers.js';

export default function BookingExtras({
  booking,
  bags = [],
  cancelAssistanceBusyId,
  onCancelAssistance,
}) {
  if (!booking) return null;
  const hasAssistance = booking.assistance_type && booking.assistance_status !== 'cancelled';
  const hasBaggage = Array.isArray(bags) && bags.length > 0;

  if (!hasAssistance && !hasBaggage) return null;

  return (
    <>
      {hasAssistance && (
        <>
          <div className="ticket-notch-row">
            <div className="ticket-notch-left" />
            <div className="ticket-perf-line" />
            <div className="ticket-notch-right" />
          </div>

          <div style={{ padding: '16px 28px 20px', background: 'var(--color-surface-low)' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '10px',
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  color: 'var(--color-on-surface)',
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: '18px', color: 'var(--color-primary)' }}>
                  accessibility_new
                </span>
                <span>
                  Requested Care:{' '}
                  {ASSISTANCE_TYPE_LABELS[booking.assistance_type] ||
                    booking.assistance_type?.replace(/_/g, ' ') ||
                    'Special Assistance'}
                </span>
                {booking.assigned_staff_first_name && (
                  <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-slate)', marginLeft: '4px' }}>
                    &middot; Assigned to:{' '}
                    <strong style={{ color: 'var(--color-on-surface)' }}>{booking.assigned_staff_first_name}</strong>
                  </span>
                )}
              </div>

              {booking.assistance_status === 'requested' && (
                <button
                  type="button"
                  onClick={() => onCancelAssistance(booking)}
                  disabled={cancelAssistanceBusyId === booking.id}
                  style={{
                    background: 'transparent',
                    border: '1px solid var(--color-danger)',
                    color: 'var(--color-danger)',
                    borderRadius: '8px',
                    padding: '4px 10px',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>
                    close
                  </span>
                  <span>{cancelAssistanceBusyId === booking.id ? 'Cancelling…' : 'Cancel Assistance'}</span>
                </button>
              )}
            </div>

            <div className="stepper-container">
              {PIPELINE_STEPS.map((step, i) => {
                const currentIndex = PIPELINE_STEPS.indexOf(booking.assistance_status);
                const state = i < currentIndex ? 'done' : i === currentIndex ? 'active' : 'pending';
                return (
                  <span key={step} className={`stepper-pill ${state}`}>
                    {state === 'done' && (
                      <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>
                        check
                      </span>
                    )}
                    {state === 'active' && <span className="pulse-radar-dot" />}
                    <span>{PIPELINE_LABELS[step]}</span>
                  </span>
                );
              })}
            </div>
          </div>
        </>
      )}

      {hasBaggage && (
        <>
          <div className="ticket-notch-row">
            <div className="ticket-notch-left" />
            <div className="ticket-perf-line" />
            <div className="ticket-notch-right" />
          </div>

          <div style={{ padding: '16px 28px 20px', background: 'var(--color-surface-low)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  color: 'var(--color-on-surface)',
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: '18px', color: 'var(--color-primary)' }}>
                  luggage
                </span>
                <span>
                  Checked Baggage ({bags.length} {bags.length === 1 ? 'bag' : 'bags'})
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {bags.map((bag) => {
                const isLost = bag.status === 'lost';
                const BAGGAGE_PIPELINE = ['checked_in', 'loaded', 'in_transit', 'arrived'];
                const currentStepIdx = BAGGAGE_PIPELINE.indexOf(bag.status);

                return (
                  <div
                    key={bag.id}
                    style={{
                      background: '#ffffff',
                      borderRadius: '12px',
                      border: '1px solid rgba(226, 232, 240, 0.9)',
                      padding: '14px 18px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '8px',
                        marginBottom: '10px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: '13.5px', color: 'var(--color-primary)' }}>
                          TAG #{bag.tag_number}
                        </span>
                        <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-slate)' }}>
                          {bag.weight != null ? bag.weight : '—'} kg
                        </span>
                      </div>
                      <span
                        style={{
                          padding: '3px 10px',
                          borderRadius: '999px',
                          fontSize: '11px',
                          fontWeight: 800,
                          textTransform: 'uppercase',
                          ...getStatusBadgeStyle(bag.status),
                        }}
                      >
                        {BAGGAGE_STATUS_LABELS[bag.status] || bag.status}
                      </span>
                    </div>

                    {!isLost && (
                      <div className="stepper-container" style={{ marginBottom: '10px' }}>
                        {BAGGAGE_PIPELINE.map((step, idx) => {
                          const state = idx < currentStepIdx ? 'done' : idx === currentStepIdx ? 'active' : 'pending';
                          return (
                            <span key={step} className={`stepper-pill ${state}`}>
                              {state === 'done' && (
                                <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>
                                  check
                                </span>
                              )}
                              {state === 'active' && <span className="pulse-radar-dot" />}
                              <span>{BAGGAGE_STATUS_LABELS[step]}</span>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {isLost && (
                      <div
                        style={{
                          padding: '8px 12px',
                          borderRadius: '8px',
                          background: 'rgba(239, 68, 68, 0.08)',
                          border: '1px solid rgba(239, 68, 68, 0.25)',
                          color: '#b91c1c',
                          fontSize: '12px',
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          marginBottom: '8px',
                        }}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>
                          warning
                        </span>
                        <span>Baggage irregularity reported. Please contact staff or visit the Baggage Desk.</span>
                      </div>
                    )}

                    {bag.scans && bag.scans.length > 0 && (
                      <div style={{ borderTop: '1px solid rgba(226, 232, 240, 0.7)', paddingTop: '8px', marginTop: '4px' }}>
                        <div
                          style={{
                            fontSize: '11px',
                            fontWeight: 800,
                            color: 'var(--color-slate)',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            marginBottom: '6px',
                          }}
                        >
                          Status History
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          {bag.scans.map((scan, sIdx) => (
                            <div
                              key={scan.id || sIdx}
                              style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: 'var(--color-on-surface)' }}
                            >
                              <span>
                                <strong style={{ color: 'var(--color-primary)' }}>
                                  {BAGGAGE_STATUS_LABELS[scan.status] || scan.status}
                                </strong>{' '}
                                — {scan.location || 'Airport'}
                              </span>
                              <span style={{ color: 'var(--color-slate)', fontSize: '11px' }}>
                                {formatDate(scan.scanned_at)} {formatTime(scan.scanned_at)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </>
  );
}
