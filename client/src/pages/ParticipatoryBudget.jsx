import React, { useEffect, useState } from 'react';
import { Box, Card, CardContent, Grid, Typography, Button, TextField, LinearProgress, List, ListItemButton, ListItemText, Alert, Chip } from '@mui/material';
import { HowToVote, ThumbUpAlt } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { getPbCycles, getPbCycle, proposePb, votePb, advancePb, createPbCycle, getWards } from '../api';
import { useAuth } from '../context/AuthContext';
import AreaFilter from '../components/AreaFilter';
import useArea from '../hooks/useArea';
import { PageHeader, StatusChip, Msg, inr, errText } from '../components/Ui';
import { t } from '../i18n';

export default function ParticipatoryBudget() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [cycles, setCycles] = useState([]);
  const [cur, setCur] = useState(null);
  const [msg, setMsg] = useState(null);
  const [prop, setProp] = useState({ title: '', description: '', cost: '' });
  const [nc, setNc] = useState({ ward: '', title: '', total_amount: '' });
  const [wards, setWards] = useState([]);

  const open = id => getPbCycle(id).then(r => setCur(r.data));
  const { area, setArea, params } = useArea();
  const loadList = (reset) => getPbCycles(params).then(r => { setCycles(r.data); if (reset) setCur(null); if ((reset || !cur) && r.data[0]) open(r.data[0].id); });
  useEffect(() => { getWards().then(r => setWards(r.data)); }, []);
  useEffect(() => { loadList(true); }, [area]);

  const act = async (fn, ok) => {
    try { await fn(); if (ok) setMsg({ type: 'success', text: ok }); open(cur.id); loadList(); }
    catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };
  const total = cur ? cur.total_amount : 0;
  const maxVotes = cur ? Math.max(1, ...cur.proposals.map(p => p.votes)) : 1;

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1300, mx: 'auto' }}>
      <PageHeader icon={<HowToVote />} title={t("Participatory Budgeting")}
        subtitle={t("Residents propose and vote on how part of the ward budget is spent. Winning ideas become tracked public projects.")}
        action={<AreaFilter value={area} onChange={setArea} />} />
      <Msg msg={msg} onClose={() => setMsg(null)} />
      <Grid container spacing={3}>
        <Grid item xs={12} md={3}>
          <Card><List dense>
            {cycles.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>{t('Nothing for this constituency yet.')}</Typography>}
            {cycles.map(c => (
              <ListItemButton key={c.id} selected={cur?.id === c.id} onClick={() => open(c.id)}>
                <ListItemText primary={c.title} secondary={`${t(c.ward)} · ${inr(c.total_amount)}`} />
              </ListItemButton>
            ))}
          </List></Card>
          {user?.role === 'admin' && (
            <Card sx={{ mt: 2 }}><CardContent>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>{t("New cycle")}</Typography>
              <TextField select SelectProps={{ native: true }} fullWidth size="small" label={t("Ward")} value={nc.ward} onChange={e => setNc(x => ({ ...x, ward: e.target.value }))} sx={{ mb: 1 }}>
                <option value="" />{wards.map(w => <option key={w} value={w}>{t(w)}</option>)}
              </TextField>
              <TextField fullWidth size="small" label={t("Title")} value={nc.title} onChange={e => setNc(x => ({ ...x, title: e.target.value }))} sx={{ mb: 1 }} />
              <TextField fullWidth size="small" type="number" label={t("Amount (₹)")} value={nc.total_amount} onChange={e => setNc(x => ({ ...x, total_amount: e.target.value }))} sx={{ mb: 1 }} />
              <Button fullWidth variant="contained" onClick={async () => {
                try { const r = await createPbCycle({ ...nc, total_amount: parseFloat(nc.total_amount) }); loadList(); open(r.data.id); }
                catch (e) { setMsg({ type: 'error', text: errText(e) }); }
              }}>{t("Create")}</Button>
            </CardContent></Card>
          )}
        </Grid>
        <Grid item xs={12} md={9}>
          {cur && (
            <Card><CardContent>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, mb: 2 }}>
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>{cur.title}</Typography>
                  <Typography variant="body2" color="text.secondary">{t(cur.ward)} · {t('Budget')} {inr(total)} · {cur.votes_per_citizen} {t('votes per resident')}</Typography>
                </Box>
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                  <StatusChip status={cur.status} />
                  {user?.role === 'admin' && cur.status !== 'closed' && (
                    <Button variant="outlined" size="small" onClick={() => act(() => advancePb(cur.id), cur.status === 'proposals' ? t('Voting is open') : t('Results published'))}>
                      {cur.status === 'proposals' ? t('Open voting') : t('Close and fund winners')}
                    </Button>
                  )}
                </Box>
              </Box>
              {user?.role === 'citizen' && cur.status === 'voting' && (
                <Alert severity="info" sx={{ mb: 2 }}>{t('Votes used')}: {cur.my_votes.length}/{cur.votes_per_citizen}. {t('Click a vote again to take it back.')}</Alert>
              )}
              {cur.proposals.map(p => (
                <Box key={p.id} sx={{ py: 1.5, borderBottom: '1px solid #F7F3EA' }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                    <Box sx={{ flex: 1, minWidth: 240 }}>
                      <Typography sx={{ fontWeight: 700 }}>{p.title} {p.status !== 'submitted' && <StatusChip status={p.status} />}</Typography>
                      <Typography variant="body2" color="text.secondary">{p.description}</Typography>
                      <Typography variant="caption">{inr(p.cost)} · {t('proposed by')} {p.citizen_name || '—'}</Typography>
                      {p.project_id && <Chip size="small" sx={{ ml: 1 }} label={t('Now a public project')} onClick={() => navigate('/projects')} />}
                    </Box>
                    <Box sx={{ width: 200 }}>
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>{p.votes} {t('votes')}</Typography>
                      <LinearProgress variant="determinate" value={(p.votes / maxVotes) * 100} sx={{ mb: 1 }} />
                      {user?.role === 'citizen' && cur.status === 'voting' && (
                        <Button size="small" startIcon={<ThumbUpAlt />} variant={cur.my_votes.includes(p.id) ? 'contained' : 'outlined'}
                          onClick={() => act(() => votePb(p.id))}>
                          {cur.my_votes.includes(p.id) ? t('Voted') : t('Vote')}
                        </Button>
                      )}
                    </Box>
                  </Box>
                </Box>
              ))}
              {!cur.proposals.length && <Typography color="text.secondary">{t("No proposals yet.")}</Typography>}
              {user?.role === 'citizen' && cur.status === 'proposals' && (
                <Box sx={{ mt: 2 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>{t("Propose an idea")}</Typography>
                  <Grid container spacing={1}>
                    <Grid item xs={12} md={5}><TextField fullWidth size="small" label={t("Idea")} value={prop.title} onChange={e => setProp(x => ({ ...x, title: e.target.value }))} /></Grid>
                    <Grid item xs={12} md={4}><TextField fullWidth size="small" label={t("Details")} value={prop.description} onChange={e => setProp(x => ({ ...x, description: e.target.value }))} /></Grid>
                    <Grid item xs={8} md={2}><TextField fullWidth size="small" type="number" label={t("Cost (₹)")} value={prop.cost} onChange={e => setProp(x => ({ ...x, cost: e.target.value }))} /></Grid>
                    <Grid item xs={4} md={1}><Button variant="contained" onClick={() => act(() => proposePb(cur.id, prop), t('Proposal submitted')).then(() => setProp({ title: '', description: '', cost: '' }))}>{t("Send")}</Button></Grid>
                  </Grid>
                </Box>
              )}
            </CardContent></Card>
          )}
        </Grid>
      </Grid>
    </Box>
  );
}
