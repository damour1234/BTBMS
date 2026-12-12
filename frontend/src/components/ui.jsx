export function Spinner({ label = 'Loading…' }) {
  return (
    <div className="center" role="status" aria-label={label}>
      <div className="spinner" />
      <p className="muted small">{label}</p>
    </div>
  );
}

export function Alert({ type = 'error', children, onClose }) {
  if (!children) return null;
  return (
    <div className={`alert alert-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      {children}
      {onClose && (
        <button className="btn btn-ghost btn-sm" style={{ float: 'right' }} onClick={onClose} aria-label="Dismiss">×</button>
      )}
    </div>
  );
}

export function EmptyState({ title = 'Nothing here yet', message, action }) {
  return (
    <div className="card center" style={{ padding: '2.2rem 1.2rem' }}>
      <h3>{title}</h3>
      {message && <p className="muted">{message}</p>}
      {action}
    </div>
  );
}

export function StatusBadge({ status }) {
  const map = {
    paid: 'badge-green', successful: 'badge-green', issued: 'badge-green', active: 'badge-green', scheduled: 'badge-green',
    pending: 'badge-amber',
    cancelled: 'badge-red', failed: 'badge-red', inactive: 'badge-red', disabled: 'badge-red',
    confirmed: 'badge-blue',
    refunded: 'badge-gray',
  };
  const label = { paid: 'Paid', successful: 'Successful', issued: 'Issued', active: 'Active', scheduled: 'Scheduled', pending: 'Pending', cancelled: 'Cancelled', failed: 'Failed', inactive: 'Inactive', disabled: 'Disabled', confirmed: 'Confirmed', refunded: 'Refunded' };
  const key = String(status || '').toLowerCase();
  return <span className={`badge ${map[key] || 'badge-gray'}`}>{label[key] || status || '—'}</span>;
}

export function StatCard({ value, label }) {
  return (
    <div className="stat">
      <div className="num">{value}</div>
      <div className="lbl">{label}</div>
    </div>
  );
}

export function Modal({ title, children, onClose }) {
  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3>{title}</h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}
