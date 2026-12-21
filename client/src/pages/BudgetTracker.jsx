import React, { useEffect, useState } from 'react';
import { Box, Card, CardContent, Grid, Typography, Table, TableHead, TableRow, TableCell, TableBody, LinearProgress, TableContainer, Link } from '@mui/material';
import { AccountBalanceWallet } from '@mui/icons-material';
import { getBudgetTracker } from '../api';
import AreaFilter from '../components/AreaFilter';
import useArea from '../hooks/useArea';
import { PageHeader, Stat, StatusChip, inr } from '../components/Ui';
import { t, pick } from '../i18n';

const STATUS_COLOR = { ongoing: '#C8102E', completed: '#1B5E20', delayed: '#DC2626', planning: '#94A3B8', suspended: '#8B1A1A', cancelled: '#64748B' };

/** Simple projected map of project locations (no external map library needed). */
function ProjectMap({ projects, selected, onSelect }) {
  const pts = projects.filter(p => p.lat != null);
  if (!pts.length) return null;
  const lats = pts.map(p => p.lat), lngs = pts.map(p => p.lng);
  const pad = 0.05;
  const minLat = Math.min(...lats) - pad, maxLat = Math.max(...lats) + pad, minLng = Math.min(...lngs) - pad, maxLng = Math.max(...lngs) + pad;
  const W = 600, H = 420;
  const x = lng => ((lng - minLng) / (maxLng - minLng)) * W;
  const y = lat => H - ((lat - minLat) / (maxLat - minLat)) * H;
  const maxB = Math.max(...pts.map(p => p.budget || 0));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', background: '#F7F3EA', borderRadius: 12 }}>
      {pts.map(p => (
        <g key={p.id} style={{ cursor: 'pointer' }} onClick={() => onSelect(p)}>
          <circle cx={x(p.lng)} cy={y(p.lat)} r={8 + 18 * Math.sqrt((p.budget || 0) / maxB)}
            fill={STATUS_COLOR[p.status] || '#64748B'} fillOpacity={selected?.id === p.id ? 0.9 : 0.55} stroke="#fff" strokeWidth={2} />
          <text x={x(p.lng)} y={y(p.lat) - 14 - 18 * Math.sqrt((p.budget || 0) / maxB)} textAnchor="middle" fontSize={12} fill="#0F172A">{t(p.ward)}</text>
        </g>
      ))}
    </svg>
  );
}

export default function BudgetTracker() {
  const [d, setD] = useState(null);
  const [sel, setSel] = useState(null);
  const { area, setArea, params } = useArea();
  useEffect(() => { setSel(null); getBudgetTracker(params).then(r => setD(r.data)); }, [area]);
  if (!d) return <LinearProgress />;
  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1300, mx: 'auto' }}>
      <PageHeader icon={<AccountBalanceWallet />} title={t("Public Budget Tracker")}
        subtitle={`${t('Money sanctioned, spent and left, by department and ward')} — FY ${d.year}`}
        action={<AreaFilter value={area} onChange={setArea} />} />
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={4}><Stat label={t('Allocated')} value={inr(d.totals.allocated)} /></Grid>
        <Grid item xs={12} sm={4}><Stat label={t('Spent')} value={inr(d.totals.spent)} color="#D97706" /></Grid>
        <Grid item xs={12} sm={4}><Stat label={t('Remaining')} value={inr(d.totals.remaining)} color="#1B5E20" /></Grid>
      </Grid>
      <Grid container spacing={3}>
        <Grid item xs={12} md={7}>
          <Card><CardContent>
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>{t("Projects on the map")}</Typography>
            <Typography variant="caption" color="text.secondary">{t("Circle size shows budget; colour shows status. Click a circle for details.")}</Typography>
            <ProjectMap projects={d.projects} selected={sel} onSelect={setSel} />
            {sel && (
              <Box sx={{ mt: 1, p: 1.5, bgcolor: '#FCFAF5', borderRadius: 2 }}>
                <Typography sx={{ fontWeight: 700 }}>{sel.title}</Typography>
                <Typography variant="body2">{pick(sel, 'dept_name')} · {t(sel.ward)} · <StatusChip status={sel.status} /></Typography>
                <Typography variant="body2">{t('Budget')} {inr(sel.budget)} · {t('Spent')} {inr(sel.actual_cost)} · {sel.completion_pct}% {t('complete')}</Typography>
                <Link href={`https://www.openstreetmap.org/?mlat=${sel.lat}&mlon=${sel.lng}#map=15/${sel.lat}/${sel.lng}`} target="_blank" rel="noreferrer">{t('Open in OpenStreetMap')}</Link>
              </Box>
            )}
          </CardContent></Card>
        </Grid>
        <Grid item xs={12} md={5}>
          <Card><CardContent>
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>{t("By ward")}</Typography>
            <TableContainer><Table size="small">
              <TableHead><TableRow><TableCell>{t("Ward")}</TableCell><TableCell>{t("Projects")}</TableCell><TableCell>{t("Sanctioned")}</TableCell><TableCell>{t("Spent")}</TableCell><TableCell>{t("Left")}</TableCell></TableRow></TableHead>
              <TableBody>{d.wards.map(w => (
                <TableRow key={w.ward}><TableCell sx={{ fontWeight: 600 }}>{t(w.ward)}</TableCell><TableCell>{w.projects}{w.delayed ? ` (${w.delayed} ${t('delayed')})` : ''}</TableCell>
                  <TableCell>{inr(w.sanctioned)}</TableCell><TableCell>{inr(w.spent)}</TableCell><TableCell>{inr(w.remaining)}</TableCell></TableRow>
              ))}</TableBody>
            </Table></TableContainer>
          </CardContent></Card>
        </Grid>
        <Grid item xs={12}>
          <Card><CardContent>
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>{t("By department")}</Typography>
            {d.departments.map(dep => {
              const pct = dep.allocated ? Math.round((dep.spent / dep.allocated) * 100) : 0;
              return (
                <Box key={dep.id} sx={{ mb: 1.5 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{pick(dep, 'name')}</Typography>
                    <Typography variant="body2">{inr(dep.spent)} / {inr(dep.allocated)} ({pct}%) · {t('left')} {inr(dep.remaining)}</Typography>
                  </Box>
                  <LinearProgress variant="determinate" value={Math.min(100, pct)} color={pct > 85 ? 'error' : pct > 70 ? 'warning' : 'primary'} />
                </Box>
              );
            })}
          </CardContent></Card>
        </Grid>
        {d.repFunds.length > 0 && (
          <Grid item xs={12}>
            <Card><CardContent>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>{t("Elected representatives' funds")}</Typography>
              <Table size="small">
                <TableHead><TableRow><TableCell>{t("Representative")}</TableCell><TableCell>{t("Constituency")}</TableCell><TableCell>{t("Fund")}</TableCell><TableCell>{t("Sanctioned")}</TableCell><TableCell>{t("Released")}</TableCell></TableRow></TableHead>
                <TableBody>{d.repFunds.map((f, i) => (
                  <TableRow key={i}><TableCell>{pick(f, 'name')}</TableCell><TableCell>{t(f.constituency)}</TableCell><TableCell>{t(f.fund)}</TableCell><TableCell>{inr(f.sanctioned)}</TableCell><TableCell>{inr(f.released)}</TableCell></TableRow>
                ))}</TableBody>
              </Table>
            </CardContent></Card>
          </Grid>
        )}
      </Grid>
    </Box>
  );
}
