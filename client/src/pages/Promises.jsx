import React, { useEffect, useState } from 'react';
import { Box, Card, CardContent, Grid, Typography, Chip, LinearProgress, Table, TableBody, TableRow, TableCell, TableHead } from '@mui/material';
import { RecordVoiceOver } from '@mui/icons-material';
import { getPromises } from '../api';
import AreaFilter from '../components/AreaFilter';
import useArea from '../hooks/useArea';
import { PageHeader, StatusChip, inr, fmtDate } from '../components/Ui';
import { t, pick } from '../i18n';

export default function Promises() {
  const [reps, setReps] = useState([]);
  const { area, setArea, params } = useArea();
  useEffect(() => { getPromises(params).then(r => setReps(r.data)); }, [area]);
  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1300, mx: 'auto' }}>
      <PageHeader icon={<RecordVoiceOver />} title={t("Promise Tracker")}
        subtitle={t("What elected representatives promised, the real projects linked to each promise, and how their area funds were used.")}
        action={<AreaFilter value={area} onChange={setArea} />} />
      {reps.length === 0 && <Typography color="text.secondary">{t('Nothing for this constituency yet.')}</Typography>}
      {reps.map(r => (
        <Card key={r.id} sx={{ mb: 3 }}><CardContent>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, mb: 2 }}>
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 800 }}>{pick(r, 'name')}</Typography>
              <Typography variant="body2" color="text.secondary">{r.office} · {pick(r, 'constituency')} · {r.party} · {fmtDate(r.term_start)} – {fmtDate(r.term_end)}</Typography>
            </Box>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              {Object.entries(r.counts).map(([k, v]) => <Box key={k} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}><StatusChip status={k} /><b>{v}</b></Box>)}
            </Box>
          </Box>
          {r.promises.map(p => (
            <Box key={p.id} sx={{ py: 1.5, borderTop: '1px solid #F7F3EA' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
                <Box>
                  <Typography sx={{ fontWeight: 700 }}>“{pick(p, 'text')}”</Typography>
                  <Typography variant="caption" color="text.secondary">{t(p.category)} · {t('promised')} {fmtDate(p.made_on)} · {t('target')} {fmtDate(p.target_date)} · {t(p.source)}</Typography>
                </Box>
                <StatusChip status={p.status} />
              </Box>
              {p.projects.map(pr => (
                <Box key={pr.id} sx={{ mt: 1, pl: 2, borderLeft: '3px solid #E8E1D2' }}>
                  <Typography variant="body2">{pr.title} — <StatusChip status={pr.status} /> {inr(pr.actual_cost)} / {inr(pr.budget)}</Typography>
                  <LinearProgress variant="determinate" value={pr.completion_pct} sx={{ maxWidth: 300 }} />
                </Box>
              ))}
              {!p.projects.length && <Typography variant="caption" color="error">{t("No project has been started for this promise.")}</Typography>}
            </Box>
          ))}
          {r.funds.length > 0 && (
            <>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mt: 2 }}>{t('Area development funds')}: {inr(r.fund_released)} {t('released of')} {inr(r.fund_sanctioned)}</Typography>
              <Table size="small">
                <TableHead><TableRow><TableCell>{t("Fund")}</TableCell><TableCell>{t("Year")}</TableCell><TableCell>{t("Purpose")}</TableCell><TableCell>{t("Project")}</TableCell><TableCell>{t("Sanctioned")}</TableCell><TableCell>{t("Released")}</TableCell></TableRow></TableHead>
                <TableBody>{r.funds.map(f => (
                  <TableRow key={f.id}><TableCell>{t(f.fund)}</TableCell><TableCell>{f.fiscal_year}</TableCell><TableCell>{f.purpose}</TableCell>
                    <TableCell>{f.project_title ? <>{f.project_title} <StatusChip status={f.project_status} /></> : <Chip size="small" color="warning" label={t('No project')} />}</TableCell>
                    <TableCell>{inr(f.sanctioned)}</TableCell><TableCell>{inr(f.released)}</TableCell></TableRow>
                ))}</TableBody>
              </Table>
            </>
          )}
        </CardContent></Card>
      ))}
    </Box>
  );
}
