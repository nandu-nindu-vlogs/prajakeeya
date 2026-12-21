import React from 'react';
import { Box, Typography, Card, CardContent, Chip, Alert } from '@mui/material';
import { t, LOCALE } from '../i18n';

export const NAVY = '#141414';
export const GOLD = '#F5B800';

export const inr = (n) => (n == null ? '—' : '₹' + Math.round(Number(n)).toLocaleString(LOCALE));
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const errText = (e, fallback = 'Something went wrong') => e?.response?.data?.error || t(fallback);

export function PageHeader({ title, subtitle, icon, action }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2, mb: 3 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        {icon && <Box sx={{ color: GOLD, display: 'flex' }}>{icon}</Box>}
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 800, color: NAVY }}>{title}</Typography>
          {subtitle && <Typography variant="body2" color="text.secondary">{subtitle}</Typography>}
        </Box>
      </Box>
      {action}
    </Box>
  );
}

export function Stat({ label, value, color = NAVY, sub }) {
  return (
    <Card sx={{ height: '100%' }}>
      <CardContent>
        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>{label}</Typography>
        <Typography variant="h5" sx={{ fontWeight: 800, color }}>{value}</Typography>
        {sub && <Typography variant="caption" color="text.secondary">{sub}</Typography>}
      </CardContent>
    </Card>
  );
}

const STATUS_COLORS = {
  completed: '#1B5E20',
  pending: '#D97706', proof_submitted: '#8A6100', verified: '#1B5E20', rejected: '#DC2626', paid: '#8B1A1A',
  accruing: '#D97706', payable: '#DC2626', upheld: '#DC2626', overturned: '#1B5E20',
  received: '#C8102E', under_investigation: '#D97706', action_taken: '#1B5E20', closed: '#64748B',
  open: '#1B5E20', proposals: '#C8102E', voting: '#D97706', selected: '#1B5E20', not_selected: '#64748B', submitted: '#8A6100',
  fulfilled: '#1B5E20', in_progress: '#C8102E', delayed: '#D97706', broken: '#DC2626', not_started: '#64748B',
  high: '#DC2626', medium: '#D97706', low: '#64748B', critical: '#991B1B',
  confirm: '#1B5E20', dispute: '#DC2626',
  requested: '#8A6100', confirmed: '#1B5E20', declined: '#DC2626', cancelled: '#64748B',
};

export const STATUS_LABELS = {
  pending: 'Pending', proof_submitted: 'Proof submitted', verified: 'Verified', rejected: 'Rejected', paid: 'Paid',
  accruing: 'Accruing', payable: 'Payable', upheld: 'Upheld', overturned: 'Overturned',
  received: 'Received', under_investigation: 'Under investigation', action_taken: 'Action taken', closed: 'Closed',
  open: 'Open', proposals: 'Taking proposals', voting: 'Voting', selected: 'Selected', not_selected: 'Not selected', submitted: 'Submitted',
  fulfilled: 'Fulfilled', in_progress: 'In progress', delayed: 'Delayed', broken: 'Broken', not_started: 'Not started',
  high: 'High', medium: 'Medium', low: 'Low', critical: 'Critical', confirm: 'Confirmed', dispute: 'Disputed',
  ongoing: 'Ongoing', completed: 'Completed', planning: 'Planning',
  requested: 'Requested', confirmed: 'Confirmed', declined: 'Declined', cancelled: 'Cancelled',
};

export function StatusChip({ status }) {
  const c = STATUS_COLORS[status] || '#64748B';
  return <Chip size="small" label={t(STATUS_LABELS[status] || status)} sx={{ bgcolor: c + '1A', color: c, fontWeight: 700 }} />;
}

export function Msg({ msg, onClose }) {
  if (!msg) return null;
  return <Alert severity={msg.type} sx={{ mb: 2 }} onClose={onClose}>{msg.text}</Alert>;
}

/** Ask the browser for the current position (used as a fallback when a photo has no GPS EXIF). */
export function getPosition() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });
}
