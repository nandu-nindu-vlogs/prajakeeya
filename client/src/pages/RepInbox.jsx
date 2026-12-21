import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Card, CardContent, Grid, Typography, Button, Chip, Tabs, Tab, Dialog, DialogTitle, DialogContent, DialogActions, TextField, Alert, LinearProgress,
} from '@mui/material';
import { PhoneInTalk, CalendarMonth, Phone, Videocam, Check, Close, TaskAlt } from '@mui/icons-material';
import { getRepInbox, confirmRepCall, declineRepCall, completeRepCall } from '../api';
import { PageHeader, Stat, StatusChip, Msg, errText, GOLD } from '../components/Ui';
import { t, pick, LOCALE } from '../i18n';

const dayLabel = d => new Date(d + 'T00:00:00').toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' });
const ACTIONS = {
  confirm: { title: 'Confirm call', label: 'Note for the citizen (optional)', min: 0, fn: confirmRepCall, done: 'Call confirmed. The citizen has been told.' },
  decline: { title: 'Decline call', label: 'Reason for the citizen *', min: 10, fn: declineRepCall, done: 'Call declined. The citizen has been told the reason.' },
  complete: { title: 'Mark call as done', label: 'What was agreed on the call *', min: 10, fn: completeRepCall, done: 'Saved. The summary is sent to the citizen.' },
};

/** Inbox where an MLA or MP (or an admin, for all of them) answers citizens' call requests. */
export default function RepInbox() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState(0);
  const [act, setAct] = useState(null);   // { kind, call }
  const [text, setText] = useState('');
  const [msg, setMsg] = useState(null);

  const load = () => getRepInbox().then(r => setData(r.data)).catch(e => setMsg({ type: 'error', text: errText(e) }));
  useEffect(() => { load(); }, []);
  if (!data) return <Box sx={{ p: 3 }}><Msg msg={msg} /><LinearProgress /></Box>;

  const { rep, calls } = data;
  const groups = [
    calls.filter(c => c.status === 'requested'),
    calls.filter(c => c.status === 'confirmed'),
    calls.filter(c => !['requested', 'confirmed'].includes(c.status)),
  ];
  const office = r => (r.office === 'MP' ? t('MP') : t('MLA'));

  const run = async () => {
    const a = ACTIONS[act.kind];
    try { await a.fn(act.call.id, text.trim()); setMsg({ type: 'success', text: t(a.done) }); setAct(null); setText(''); load(); }
    catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1100, mx: 'auto' }}>
      <PageHeader icon={<PhoneInTalk />} title={t('Citizen call requests')}
        subtitle={rep ? `${pick(rep, 'name')} · ${office(rep)} · ${pick(rep, 'constituency')}` : t('All representatives')}
        action={rep && <Button variant="contained" startIcon={<CalendarMonth />} onClick={() => navigate(`/representatives?rep=${rep.id}`)}>{t('My calendar')}</Button>} />
      <Msg msg={msg} onClose={() => setMsg(null)} />

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={4}><Stat label={t('New requests')} value={groups[0].length} color="#8A6100" /></Grid>
        <Grid item xs={4}><Stat label={t('Upcoming calls')} value={groups[1].length} color="#1B5E20" /></Grid>
        <Grid item xs={4}><Stat label={t('Calls held')} value={calls.filter(c => c.status === 'completed').length} /></Grid>
      </Grid>
      <Alert severity="info" sx={{ mb: 2 }}>{t('Every reply is recorded in the public ledger, and citizens see how many calls each representative held or declined.')}</Alert>

      <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label={`${t('New requests')} (${groups[0].length})`} />
        <Tab label={`${t('Upcoming calls')} (${groups[1].length})`} />
        <Tab label={`${t('Past')} (${groups[2].length})`} />
      </Tabs>

      {groups[tab].length === 0 && <Typography color="text.secondary">{t('Nothing here.')}</Typography>}
      {groups[tab].map(c => (
        <Card key={c.id} sx={{ mb: 1.5, borderLeft: `4px solid ${c.status === 'requested' ? GOLD : c.status === 'confirmed' ? '#1B5E20' : '#A8A29E'}` }}>
          <CardContent>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mb: 0.75 }}>
              <Typography sx={{ fontWeight: 800, flex: '1 1 220px' }}>{c.subject}</Typography>
              <Chip size="small" label={t(c.category)} />
              <StatusChip status={c.status} />
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
              <CalendarMonth sx={{ fontSize: 16 }} /> {dayLabel(c.date)} · {c.start_time}–{c.end_time} ·
              {c.mode === 'video' ? <><Videocam sx={{ fontSize: 16 }} /> {t('Video call')}</> : <><Phone sx={{ fontSize: 16 }} /> {t('Phone call')}</>}
            </Typography>
            <Typography variant="body2" sx={{ mt: 1 }}>{c.description}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {t('Citizen')}: <b>{pick(c, 'citizen_name')}</b>{c.phone ? ` · ${c.phone}` : ''}{!rep ? ` · ${t('For')}: ${pick(c, 'rep_name')}` : ''}
            </Typography>
            {c.rep_note && <Typography variant="body2" sx={{ mt: 0.5 }}><b>{t('Your note')}:</b> {c.rep_note}</Typography>}
            {c.outcome && <Typography variant="body2" sx={{ mt: 0.5 }}><b>{t('What was agreed')}:</b> {c.outcome}</Typography>}
            <Box sx={{ display: 'flex', gap: 1, mt: 1.5, flexWrap: 'wrap' }}>
              {c.status === 'requested' && <Button size="small" variant="contained" startIcon={<Check />} onClick={() => setAct({ kind: 'confirm', call: c })}>{t('Confirm')}</Button>}
              {c.status === 'confirmed' && c.call_link && <Button size="small" variant="contained" startIcon={<Videocam />} href={c.call_link} target="_blank" rel="noopener">{t('Join video call')}</Button>}
              {c.status === 'confirmed' && c.mode === 'phone' && c.phone && <Button size="small" variant="contained" startIcon={<Phone />} href={`tel:${c.phone.replace(/\s/g, '')}`}>{t('Call now')}</Button>}
              {c.status === 'confirmed' && <Button size="small" variant="outlined" startIcon={<TaskAlt />} onClick={() => setAct({ kind: 'complete', call: c })}>{t('Mark as done')}</Button>}
              {['requested', 'confirmed'].includes(c.status) && <Button size="small" color="error" startIcon={<Close />} onClick={() => setAct({ kind: 'decline', call: c })}>{t('Decline')}</Button>}
            </Box>
          </CardContent>
        </Card>
      ))}

      {act && (
        <Dialog open onClose={() => setAct(null)} fullWidth maxWidth="sm">
          <DialogTitle sx={{ fontWeight: 800 }}>{t(ACTIONS[act.kind].title)}</DialogTitle>
          <DialogContent sx={{ pt: '8px !important' }}>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{act.call.subject} · {dayLabel(act.call.date)} {act.call.start_time}</Typography>
            <TextField autoFocus fullWidth multiline minRows={3} label={t(ACTIONS[act.kind].label)} value={text} onChange={e => setText(e.target.value)} />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setAct(null)}>{t('Cancel')}</Button>
            <Button variant="contained" disabled={text.trim().length < ACTIONS[act.kind].min} onClick={run}>{t('Save')}</Button>
          </DialogActions>
        </Dialog>
      )}
    </Box>
  );
}
