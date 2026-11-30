import { styles } from '../../styles.js';
import { ASSISTANCE_TYPE_LABELS } from '../../utils/assistanceValidation.js';

export default function AssistanceModal({
  booking,
  assistanceType,
  setAssistanceType,
  assistanceNotes,
  setAssistanceNotes,
  assistanceBusy,
  assistanceError,
  onClose,
  onSubmit,
}) {
  if (!booking) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div style={{ ...styles.card, maxWidth: '480px', width: '100%', padding: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
          <span className="material-symbols-outlined" style={{ color: 'var(--color-primary)', fontSize: '24px' }}>
            accessible
          </span>
          <h3 style={{ ...styles.cardTitle, margin: 0, fontSize: '18px' }}>
            Request Special Assistance
          </h3>
        </div>
        <p style={{ ...styles.subtitle, marginBottom: '16px' }}>
          Flight #{booking.flight_number} ({booking.origin_code} &rarr; {booking.dest_code}). Passengers with an active assistance request automatically receive <strong>Priority Boarding (Group 1)</strong>.
        </p>

        {assistanceError && <p style={styles.error}>{assistanceError}</p>}

        <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-slate)' }}>Service Type:</span>
            <select
              value={assistanceType}
              onChange={(e) => setAssistanceType(e.target.value)}
              style={styles.input}
              required
            >
              {Object.entries(ASSISTANCE_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-slate)' }}>
                Special Requirements / Notes:
              </span>
              <span style={{ fontSize: '11px', color: 'var(--color-outline)' }}>
                {assistanceNotes.length}/500
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={500}
              value={assistanceNotes}
              onChange={(e) => setAssistanceNotes(e.target.value)}
              placeholder="e.g. Electric wheelchair transport, escort through security, or oxygen assistance requirements (optional)"
              style={{ ...styles.input, resize: 'vertical' }}
            />
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
            <button
              type="button"
              className="btn-glass"
              onClick={onClose}
              disabled={assistanceBusy}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary-aero"
              disabled={assistanceBusy}
            >
              {assistanceBusy ? 'Submitting…' : 'Submit Assistance Request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
