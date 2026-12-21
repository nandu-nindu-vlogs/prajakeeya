import React, { useEffect, useState } from 'react';
import { Box, Card, Tabs, Tab, Table, TableHead, TableRow, TableCell, TableBody, Chip, LinearProgress, Typography, TableContainer } from '@mui/material';
import { Leaderboard } from '@mui/icons-material';
import { getOfficerScorecards, getDeptScorecards } from '../api';
import { PageHeader, inr } from '../components/Ui';
import { t, pick } from '../i18n';

const pct = v => (v == null ? '—' : v + '%');
const scoreColor = s => (s >= 75 ? '#1B5E20' : s >= 50 ? '#D97706' : '#DC2626');

function Score({ value }) {
  if (value == null) return '—';
  return (
    <Box sx={{ minWidth: 90 }}>
      <Typography variant="body2" sx={{ fontWeight: 800, color: scoreColor(value) }}>{value}</Typography>
      <LinearProgress variant="determinate" value={value} sx={{ '& .MuiLinearProgress-bar': { bgcolor: scoreColor(value) } }} />
    </Box>
  );
}

export default function Scorecard() {
  const [tab, setTab] = useState(0);
  const [officers, setOfficers] = useState([]);
  const [depts, setDepts] = useState([]);
  useEffect(() => {
    getOfficerScorecards().then(r => setOfficers(r.data));
    getDeptScorecards().then(r => setDepts(r.data));
  }, []);

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1300, mx: 'auto' }}>
      <PageHeader icon={<Leaderboard />} title={t("Public Scorecard")}
        subtitle={t("How each department and officer performs: on-time decisions, rejections, appeals lost, citizen ratings and penalties.")} />
      <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label={t("Departments")} />
        <Tab label={t("Officers")} />
      </Tabs>
      <Card>
        <TableContainer>
          {tab === 0 ? (
            <Table size="small">
              <TableHead><TableRow>
                <TableCell>{t("Rank")}</TableCell><TableCell>{t("Department")}</TableCell><TableCell>{t("Score")}</TableCell>
                <TableCell>{t("On time")}</TableCell><TableCell>{t("Overdue now")}</TableCell><TableCell>{t("Rejection rate")}</TableCell>
                <TableCell>{t("Compensation owed")}</TableCell><TableCell>{t("Grievances resolved")}</TableCell>
              </TableRow></TableHead>
              <TableBody>
                {depts.map(d => (
                  <TableRow key={d.dept_id}>
                    <TableCell><Chip size="small" label={'#' + d.rank} /></TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>{pick(d, 'name')}</TableCell>
                    <TableCell><Score value={d.score} /></TableCell>
                    <TableCell>{pct(d.on_time_rate)}</TableCell>
                    <TableCell sx={{ color: d.overdue ? '#DC2626' : undefined, fontWeight: 700 }}>{d.overdue}</TableCell>
                    <TableCell>{pct(d.rejection_rate)}</TableCell>
                    <TableCell>{inr(d.compensation_owed)}</TableCell>
                    <TableCell>{d.grievances_resolved}/{d.grievances}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Table size="small">
              <TableHead><TableRow>
                <TableCell>{t("Officer")}</TableCell><TableCell>{t("Department")}</TableCell><TableCell>{t("Score")}</TableCell>
                <TableCell>{t("Decided")}</TableCell><TableCell>{t("On time")}</TableCell><TableCell>{t("Overdue now")}</TableCell>
                <TableCell>{t("Escalated away")}</TableCell><TableCell>{t("Rejection rate")}</TableCell><TableCell>{t("Appeals overturned")}</TableCell>
                <TableCell>{t("Citizen rating")}</TableCell><TableCell>{t("Penalties")}</TableCell>
              </TableRow></TableHead>
              <TableBody>
                {officers.map(o => (
                  <TableRow key={o.officer_id}>
                    <TableCell sx={{ fontWeight: 700 }}>{o.name}{o.is_dept_head && <Chip size="small" label={t('Head')} sx={{ ml: 1 }} />}</TableCell>
                    <TableCell>{pick(o, 'dept_name')}</TableCell>
                    <TableCell><Score value={o.score} /></TableCell>
                    <TableCell>{o.decided}</TableCell>
                    <TableCell>{pct(o.on_time_rate)}</TableCell>
                    <TableCell sx={{ color: o.overdue ? '#DC2626' : undefined, fontWeight: 700 }}>{o.overdue}</TableCell>
                    <TableCell>{o.escalated_away}</TableCell>
                    <TableCell>{pct(o.rejection_rate)}</TableCell>
                    <TableCell>{o.appeals_overturned}/{o.appeals}</TableCell>
                    <TableCell>{o.rating ? `★ ${o.rating} (${o.ratings})` : '—'}</TableCell>
                    <TableCell sx={{ color: o.penalties ? '#DC2626' : undefined }}>{inr(o.penalties)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TableContainer>
      </Card>
    </Box>
  );
}
