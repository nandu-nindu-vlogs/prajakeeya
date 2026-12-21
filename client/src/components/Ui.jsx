import React from 'react';
import { Box, Typography, Card, CardContent, Chip, Alert } from '@mui/material';
import { t, LOCALE } from '../i18n';

export const NAVY = '#0D1B2A';
export const GOLD = '#F59E0B';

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
  pending: '#D97706', proof_submitted: '#0891B2', verified: '#059669', rejected: '#DC2626', paid: '#7C3AED',
  accruing: '#D97706', payable: '#DC2626', upheld: '#DC2626', overturned: '#059669',
  received: '#0891B2', under_investigation: '#D97706', action_taken: '#059669', closed: '#64748B',
  open: '#059669', proposals: '#0891B2', voting: '#D97706', selected: '#059669', not_selected: '#64748B', submitted: '#0891B2',
  fulfilled: '#059669', in_progress: '#0891B2', delayed: '#D97706', broken: '#DC2626', not_started: '#64748B',
  high: '#DC2626', medium: '#D97706', low: '#64748B', critical: '#991B1B',
  confirm: '#059669', dispute: '#DC2626',
};

export const STATUS_LABELS = {
  pending: 'Pending', proof_submitted: 'Proof submitted', verified: 'Verified', rejected: 'Rejected', paid: 'Paid',
  accruing: 'Accruing', payable: 'Payable', upheld: 'Upheld', overturned: 'Overturned',
  received: 'Received', under_investigation: 'Under investigation', action_taken: 'Action taken', closed: 'Closed',
  open: 'Open', proposals: 'Taking proposals', voting: 'Voting', selected: 'Selected', not_selected: 'Not selected', submitted: 'Submitted',
  fulfilled: 'Fulfilled', in_progress: 'In progress', delayed: 'Delayed', broken: 'Broken', not_started: 'Not started',
  high: 'High', medium: 'Medium', low: 'Low', critical: 'Critical', confirm: 'Confirmed', dispute: 'Disputed',
  ongoing: 'Ongoing', completed: 'Completed', planning: 'Planning',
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
