import { AlertTriangle, Clock, ShieldAlert, ShieldCheck } from 'lucide-react';

const CONFIG = {
  verified: {
    label: 'Verified',
    className: 'badge-verified',
    Icon: ShieldCheck,
  },
  unverified: {
    label: 'Unverified',
    className: 'badge-unverified',
    Icon: AlertTriangle,
  },
  suspicious: {
    label: 'Suspicious',
    className: 'badge-suspicious',
    Icon: ShieldAlert,
  },
  pending: {
    label: 'Pending',
    className: 'badge-neutral',
    Icon: Clock,
  },
};

export function ClassificationBadge({ classification = 'pending', size = 'sm' }) {
  const key = String(classification || 'pending').toLowerCase();
  const item = CONFIG[key] || CONFIG.pending;
  const Icon = item.Icon;

  return (
    <span
      className={`badge ${item.className}`}
      style={size === 'lg' ? { fontSize: '13px', padding: '5px 12px' } : undefined}
    >
      <Icon size={size === 'lg' ? 15 : 13} />
      {item.label}
    </span>
  );
}
