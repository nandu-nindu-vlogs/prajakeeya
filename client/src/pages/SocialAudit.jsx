import React, { useEffect, useState } from 'react';
import { Box, Card, CardContent, Grid, Typography, Button, Chip, TextField, MenuItem, Alert, Divider, List, ListItemButton, ListItemText } from '@mui/material';
import { FactCheck, ThumbUp, ThumbDown } from '@mui/icons-material';
import { getSocialAudits, getSocialAudit, respondSocialAudit, createSocialAudit, closeSocialAudit, getWards } from '../api';
import { useAuth } from '../context/AuthContext';
import AreaFilter from '../components/AreaFilter';
import useArea from '../hooks/useArea';
import { PageHeader, StatusChip, Msg, inr, fmtDate, errText } from '../components/Ui';
import { t } from '../i18n';

const TYPE_LABEL = { work: 'Works', payment: 'Payments', beneficiary: 'Beneficiaries' };

export default function SocialAudit() {
  const { user } = useAuth();
  const [audits, setAudits] = useState([]);
  const [cur, setCur] = useState(null);
  const [msg, setMsg] = useState(null);
  const [wards, setWards] = useState([]);
  const [newWard, setNewWard] = useState('');

  const { area, setArea, params } = useArea();
  const loadList = (reset) => getSocialAudits(params).then(r => { setAudits(r.data); if (reset) setCur(null); if ((reset || !cur) && r.data[0]) open(r.data[0].id); });
  const open = id => getSocialAudit(id).then(r => setCur(r.data));
  useEffect(() => { getWards().then(r => setWards(r.data)); }, []);
  useEffect(() => { loadList(true); }, [area]);

  const respond = async (item, verdict) => {
    let comment = '';
    if (verdict === 'dispute') { comment = window.prompt(t('What is wrong with this line?')); if (!comment) return; }
    try { await respondSocialAudit(item.id, { verdict, comment }); open(cur.id); loadList(); }
    catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };
  const create = async () => {
    try { const r = await createSocialAudit({ ward: newWard }); setMsg({ type: 'success', text: `${t('Social audit opened with')} ${r.data.items} ${t('lines')}` }); loadList(); open(r.data.id); }
    catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };
  const close = async () => { await closeSocialAudit(cur.id); open(cur.id); loadList(); };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1300, mx: 'auto' }}>
      <PageHeader icon={<FactCheck />} title={t("Social Audit")}
        subtitle={t("Residents check every work, payment and beneficiary listed for their ward, and confirm or dispute each line.")}
        action={<AreaFilter value={area} onChange={setArea} />} />
      <Msg msg={msg} onClose={() => setMsg(null)} />
      <Grid container spacing={3}>
        <Grid item xs={12} md={3}>
          <Card><List dense>
            {audits.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>{t('Nothing for this constituency yet.')}</Typography>}
            {audits.map(a => (
              <ListItemButton key={a.id} selected={cur?.id === a.id} onClick={() => open(a.id)}>
                <ListItemText primary={a.title} secondary={`${t(a.ward)} · ${a.confirms} ✓ · ${a.disputes} ✗`} />
              </ListItemButton>
            ))}
          </List></Card>
          {['admin', 'officer'].includes(user?.role) && (
            <Card sx={{ mt: 2 }}><CardContent>
              <TextField select fullWidth size="small" label={t("Open audit for ward")} value={newWard} onChange={e => setNewWard(e.target.value)} sx={{ mb: 1 }}>
                {wards.map(w => <MenuItem key={w} value={w}>{t(w)}</MenuItem>)}
              </TextField>
              <Button fullWidth variant="contained" disabled={!newWard} onClick={create}>{t("Open social audit")}</Button>
            </CardContent></Card>
          )}
        </Grid>
        <Grid item xs={12} md={9}>
          {cur && (
            <Card><CardContent>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, mb: 1 }}>
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>{cur.title}</Typography>
                  <Typography variant="caption" color="text.secondary">{t(cur.ward)} · {t('closes')} {fmtDate(cur.closes_on)}</Typography>
                </Box>
                <Box>
                  <StatusChip status={cur.status} />
                  {['admin', 'officer'].includes(user?.role) && cur.status === 'open' && <Button size="small" onClick={close} sx={{ ml: 1 }}>{t("Close audit")}</Button>}
                </Box>
              </Box>
              {!user && <Alert severity="info" sx={{ mb: 1 }}>{t("Sign in as a resident to confirm or dispute lines.")}</Alert>}
              {['work', 'payment', 'beneficiary'].map(type => {
                const items = cur.items.filter(i => i.item_type === type);
                if (!items.length) return null;
                return (
                  <Box key={type} sx={{ mt: 2 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>{t(TYPE_LABEL[type])}</Typography>
                    {items.map(i => (
                      <Box key={i.id} sx={{ py: 1.5, borderBottom: '1px solid #F7F3EA' }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                          <Box>
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>{i.label}</Typography>
                            <Typography variant="caption" color="text.secondary">{inr(i.amount)}</Typography>
                          </Box>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Chip size="small" color="success" variant="outlined" label={`✓ ${i.confirms}`} />
                            <Chip size="small" color="error" variant={i.disputes ? 'filled' : 'outlined'} label={`✗ ${i.disputes}`} />
                            {user?.role === 'citizen' && cur.status === 'open' && (
                              <>
                                <Button size="small" startIcon={<ThumbUp />} variant={i.my_verdict === 'confirm' ? 'contained' : 'text'} color="success" onClick={() => respond(i, 'confirm')}>{t("Confirm")}</Button>
                                <Button size="small" startIcon={<ThumbDown />} variant={i.my_verdict === 'dispute' ? 'contained' : 'text'} color="error" onClick={() => respond(i, 'dispute')}>{t("Dispute")}</Button>
                              </>
                            )}
                          </Box>
                        </Box>
                        {i.comments.map((c, k) => (
                          <Typography key={k} variant="caption" display="block" sx={{ color: c.verdict === 'dispute' ? '#DC2626' : '#1B5E20', mt: 0.5 }}>
                            “{c.comment}” — {fmtDate(c.created_at)}
                          </Typography>
                        ))}
                      </Box>
                    ))}
                  </Box>
                );
              })}
              <Divider sx={{ my: 2 }} />
              <Typography variant="caption" color="text.secondary">{t("Lines disputed by two or more residents raise an alert for the auditor.")}</Typography>
            </CardContent></Card>
          )}
        </Grid>
      </Grid>
    </Box>
  );
}
