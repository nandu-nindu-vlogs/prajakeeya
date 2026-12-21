import React, { useEffect, useState } from 'react';
import { TextField, MenuItem, ListSubheader } from '@mui/material';
import { Place } from '@mui/icons-material';
import { useAuth } from '../context/AuthContext';
import { loadConstituencies } from '../hooks/useArea';
import { t, pick } from '../i18n';

/** Dropdown to filter a page by MLA or MP constituency. */
export default function AreaFilter({ value, onChange, sx }) {
  const { user } = useAuth();
  const [c, setC] = useState({ assembly: [], parliamentary: [] });
  useEffect(() => { loadConstituencies().then(setC); }, []);

  const items = [<MenuItem key="all" value="all">{t('All constituencies')}</MenuItem>];
  if (user?.mla_ac_id) items.push(<MenuItem key="my-ac" value={`ac:${user.mla_ac_id}`}>{t('My MLA area')}: {pick(user, 'mla_ac_name')}</MenuItem>);
  if (user?.mp_pc_id) items.push(<MenuItem key="my-pc" value={`pc:${user.mp_pc_id}`}>{t('My MP area')}: {pick(user, 'mp_pc_name')}</MenuItem>);
  items.push(<ListSubheader key="h-ac">{t('MLA constituencies (Assembly)')}</ListSubheader>);
  c.assembly.forEach(a => items.push(<MenuItem key={`ac${a.id}`} value={`ac:${a.id}`}>{pick(a, 'name')}</MenuItem>));
  items.push(<ListSubheader key="h-pc">{t('MP constituencies (Lok Sabha)')}</ListSubheader>);
  c.parliamentary.forEach(p => items.push(<MenuItem key={`pc${p.id}`} value={`pc:${p.id}`}>{pick(p, 'name')}</MenuItem>));

  // A "my area" value and the same id in the long list would both match; MUI shows the first
  const known = value === 'all' || [...c.assembly.map(a => `ac:${a.id}`), ...c.parliamentary.map(p => `pc:${p.id}`)].includes(value);
  return (
    <TextField select size="small" label={t('Constituency')} value={known ? value : 'all'} onChange={e => onChange(e.target.value)}
      InputProps={{ startAdornment: <Place fontSize="small" sx={{ color: '#C8102E', mr: 0.5 }} /> }}
      sx={{ minWidth: 240, width: { xs: '100%', sm: 'auto' }, bgcolor: 'white', ...sx }}
      SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 420 } } } }}>
      {items}
    </TextField>
  );
}
