import React, { useEffect, useState } from 'react';
import {
  Box, Card, CardContent, Typography, Button, Chip, Stack, Alert,
  TextField, Select, MenuItem, FormControl, InputLabel, CircularProgress,
  Avatar, Divider, Grid, alpha, Dialog, DialogTitle, DialogContent, DialogActions
} from '@mui/material';
import {
  ArrowBack, CheckCircle, Cancel, TrendingUp, RateReview, Warning,
  Person, Schedule, Security, Send
} from '@mui/icons-material';
import { useParams, useNavigate } from 'react-router-dom';
import { getFile, actionFile, getRejectionReasons, fileAppeal, rateFile } from '../api';
import { t, pick, LOCALE } from '../i18n';
import { Rating } from '@mui/material';
import { useAuth } from '../context/AuthContext';

const NAVY = '#141414';
const GOLD = '#F5B800';

const STATUS_CONFIG = {
  submitted: { color: '#8A6100', bg: '#FFF4CC', label: t("Submitted") },
  under_review: { color: '#D97706', bg: '#FEF3C7', label: t("Under Review") },
  approved: { color: '#1B5E20', bg: '#E3F1E4', label: t("Approved") },
  rejected: { color: '#DC2626', bg: '#FEE2E2', label: t("Rejected") },
  escalated: { color: '#8B1A1A', bg: '#F6E3E3', label: t("Escalated") },
  closed: { color: '#64748B', bg: '#F7F3EA', label: t("Closed") },
};

const ACTION_COLORS = {
  submit: '#C8102E', approve: '#1B5E20', reject: '#DC2626',
  escalate: '#8B1A1A', review: '#D97706', login: '#94A3B8',
};

export default function FileDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actioning, setActioning] = useState(false);
  const [actionDialog, setActionDialog] = useState(null);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState(null);
  const [reasons, setReasons] = useState([]);
  const [code, setCode] = useState('');
  const [grounds, setGrounds] = useState('');
  const [stars, setStars] = useState(0);
  useEffect(() => { getRejectionReasons().then(r => setReasons(r.data)).catch(() => {}); }, []);
  const doAppeal = async () => {
    try { await fileAppeal(id, { grounds }); setGrounds(''); setMsg({ type: 'success', text: t('Appeal filed. A different officer will decide it.') }); load(); }
    catch (err) { setMsg({ type: 'error', text: err.response?.data?.error || 'Action failed' }); }
  };
  const doRate = async (v) => {
    setStars(v);
    try { await rateFile(id, { rating: v }); setMsg({ type: 'success', text: t('Thank you for rating this service.') }); load(); }
    catch (err) { setMsg({ type: 'error', text: err.response?.data?.error || 'Action failed' }); }
  };

  const load = () => {
    setLoading(true);
    getFile(id).then(r => setFile(r.data)).catch(() => navigate('/files')).finally(() => setLoading(false));
  };
  useEffect(load, [id]);

  const handleAction = async () => {
    if (!actionDialog) return;
    setActioning(true);
    try {
      await actionFile(id, { action: actionDialog, note, rejection_code: actionDialog === 'reject' ? code : undefined });
      setMsg({ type: 'success', text: t('Action recorded') });
      setActionDialog(null);
      setNote('');
      load();
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || 'Action failed' });
    } finally { setActioning(false); }
  };

  if (loading) return <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}><CircularProgress /></Box>;
  if (!file) return null;

  const sc = STATUS_CONFIG[file.status] || STATUS_CONFIG.submitted;
  const hoursElapsed = (Date.now() - new Date(file.created_at).getTime()) / 3600000;
  const slaBreached = hoursElapsed > (file.sla_hours || 48) && !['approved','rejected','closed'].includes(file.status);
  const hoursLeft = Math.max(0, (file.sla_hours || 48) - hoursElapsed);
  const slaPercent = Math.min(100, (hoursElapsed / (file.sla_hours || 48)) * 100);

  const canAct = ['officer','admin'].includes(user?.role) && !['approved','rejected','closed'].includes(file.status);

  const ACTIONS = [
    { key: 'review', label: t("Mark Under Review"), color: '#D97706', icon: <RateReview /> },
    { key: 'approve', label: t("Approve"), color: '#2E7D32', icon: <CheckCircle /> },
    { key: 'reject', label: t("Reject"), color: '#EF4444', icon: <Cancel /> },
    { key: 'escalate', label: t("Escalate"), color: '#A52A2A', icon: <TrendingUp /> },
  ];

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 900, mx: 'auto' }}>
      <Button startIcon={<ArrowBack />} onClick={() => navigate('/files')} sx={{ mb: 3, color: '#64748B' }}>
       {t("Back to Files")}
      </Button>

      {msg && <Alert severity={msg.type} sx={{ mb: 3 }} onClose={() => setMsg(null)}>{msg.text}</Alert>}

      {slaBreached && (
        <Alert severity="error" icon={<Warning />} sx={{ mb: 3 }}>
         {t("SLA BREACHED — File has been open")} {Math.round(hoursElapsed)} {t("hours (limit:")} {file.sla_hours}{t("h). Immediate action required.")}
        </Alert>
      )}

      {file.status === 'rejected' && file.rejection_code && (
        <Alert severity="warning" sx={{ mb: 3 }}>
          <b>{t('Reason for rejection')}:</b> {pick({ title: file.rejection_title, title_kn: file.rejection_title_kn }, 'title')} ({file.rejection_code}) · <b>{t('Rule')}:</b> {file.rejection_rule}
        </Alert>
      )}
      {file.compensation && (
        <Alert severity="info" sx={{ mb: 3 }}>
          <b>{t('Delay compensation')}:</b> {file.compensation.days_late} {t('days late')} · ₹{file.compensation.citizen_amount} {t('owed to citizen')} · ₹{file.compensation.officer_penalty} {t('penalty on officer')} · {t(file.compensation.status)}
        </Alert>
      )}
      {file.escalation_level > 0 && (
        <Alert severity="error" sx={{ mb: 3 }}>{t('Escalation level')}: {file.escalation_level} · {t('This file missed its time limit and moved to a senior officer automatically.')}</Alert>
      )}
      {file.appeal && (
        <Alert severity="info" sx={{ mb: 3 }}>
          <b>{t('Appeal')}:</b> {t(file.appeal.status)} · {t('Appellate officer')}: {file.appeal.appellate_officer_name || '-'}{file.appeal.decision_note ? ` · ${file.appeal.decision_note}` : ''}
        </Alert>
      )}
      {user?.role === 'citizen' && file.status === 'rejected' && !file.appeal && (
        <Card sx={{ mb: 3 }}><CardContent>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>{t('Appeal this decision')}</Typography>
          <TextField fullWidth multiline rows={3} label={t("Grounds for appeal")} value={grounds} onChange={e => setGrounds(e.target.value)} />
          <Button variant="contained" sx={{ mt: 1 }} disabled={grounds.trim().length < 10} onClick={doAppeal}>{t('File appeal')}</Button>
        </CardContent></Card>
      )}
      {user?.role === 'citizen' && ['approved', 'rejected', 'closed'].includes(file.status) && (
        <Card sx={{ mb: 3 }}><CardContent sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Typography variant="subtitle2">{t('Rate the officer who handled this')}</Typography>
          <Rating value={file.rating ? file.rating.rating : stars} readOnly={!!file.rating} onChange={(e, v) => v && doRate(v)} />
        </CardContent></Card>
      )}

      {/* Header */}
      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: 3 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 2, mb: 3 }}>
            <Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                <Typography variant="caption" sx={{ color: '#94A3B8', fontFamily: 'monospace' }}>{t("FILE #")}{file.id}</Typography>
                <Chip label={t(sc.label)} size="small" sx={{ bgcolor: sc.bg, color: sc.color, fontWeight: 700 }} />
                <Chip label={t(file.priority)} size="small" variant="outlined" sx={{ textTransform: 'capitalize', fontWeight: 600 }} />
              </Box>
              <Typography variant="h5" sx={{ fontWeight: 700, color: NAVY }}>{file.title}</Typography>
              <Typography variant="body2" sx={{ color: '#64748B', mt: 0.5 }}>{file.category} · {file.dept_name}</Typography>
            </Box>
            {canAct && (
              <Stack direction="row" spacing={1} flexWrap="wrap" gap={1}>
                {ACTIONS.map(a => (
                  <Button key={a.key} size="small" variant="outlined"
                    startIcon={a.icon}
                    onClick={() => setActionDialog(a.key)}
                    sx={{ borderColor: a.color, color: a.color, '&:hover': { bgcolor: alpha(a.color, 0.08) } }}>
                    {a.label}
                  </Button>
                ))}
              </Stack>
            )}
          </Box>

          {/* SLA progress */}
          <Box sx={{ mb: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
              <Typography variant="caption" sx={{ fontWeight: 600, color: '#374151' }}>{t("SLA Progress")}</Typography>
              <Typography variant="caption" sx={{ color: slaBreached ? '#DC2626' : hoursLeft < 12 ? '#D97706' : '#2E7D32', fontWeight: 600 }}>
                {slaBreached ? `${Math.round(hoursElapsed)}h elapsed — BREACHED` : `${Math.round(hoursLeft)}h remaining of ${file.sla_hours}h`}
              </Typography>
            </Box>
            <Box sx={{ height: 8, borderRadius: 4, bgcolor: '#F7F3EA', overflow: 'hidden' }}>
              <Box sx={{
                height: '100%', borderRadius: 4,
                width: `${slaPercent}%`,
                bgcolor: slaBreached ? '#DC2626' : slaPercent > 75 ? '#D97706' : '#2E7D32',
                transition: 'width 0.5s ease',
              }} />
            </Box>
          </Box>

          {/* File details grid */}
          <Grid container spacing={2}>
            {[
              { label: t("Submitted by"), value: file.citizen_name || '—' },
              { label: t("Department"), value: file.dept_name || '—' },
              { label: t("Submitted on"), value: new Date(file.created_at).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }) },
              { label: t("Last updated"), value: new Date(file.updated_at).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }) },
              { label: t("Assigned officer"), value: file.officer_name || 'Not assigned' },
              { label: t("SLA hours"), value: `${file.sla_hours}h` },
            ].map(d => (
              <Grid item xs={6} sm={4} key={d.label}>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{d.label}</Typography>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{d.value}</Typography>
              </Grid>
            ))}
          </Grid>

          {file.description && (
            <Box sx={{ mt: 2.5, p: 2, bgcolor: '#FCFAF5', borderRadius: 2 }}>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>{t("Description")}</Typography>
              <Typography variant="body2" sx={{ lineHeight: 1.7 }}>{file.description}</Typography>
            </Box>
          )}
        </CardContent>
      </Card>

      {/* Audit Timeline */}
      <Card>
        <CardContent sx={{ p: 3 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3 }}>
            <Security sx={{ color: NAVY, fontSize: 20 }} />
            <Typography variant="h6" sx={{ fontWeight: 700 }}>{t("Immutable Audit Trail")}</Typography>
            <Typography variant="caption" sx={{ color: '#94A3B8' }}>{t("· SHA-256 hash-chained · Tamper-proof")}</Typography>
          </Box>
          {!file.actions || file.actions.length === 0 ? (
            <Typography variant="body2" color="text.secondary">{t("No actions recorded yet.")}</Typography>
          ) : (
            <Box>
              {file.actions.map((action, i) => {
                const isLast = i === file.actions.length - 1;
                const color = ACTION_COLORS[action.action] || '#64748B';
                return (
                  <Box key={action.id} sx={{ display: 'flex', gap: 2, mb: isLast ? 0 : 3 }}>
                    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <Avatar sx={{ bgcolor: alpha(color, 0.12), color, width: 36, height: 36 }}>
                        <Person fontSize="small" />
                      </Avatar>
                      {!isLast && <Box sx={{ flex: 1, width: 2, bgcolor: '#F7F3EA', mt: 1, minHeight: 24 }} />}
                    </Box>
                    <Box sx={{ flex: 1, pb: isLast ? 0 : 1 }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5, flexWrap: 'wrap', gap: 0.5 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Typography variant="body2" sx={{ fontWeight: 700 }}>{action.actor_name}</Typography>
                          <Chip label={action.action.toUpperCase()} size="small"
                            sx={{ bgcolor: alpha(color, 0.12), color, fontWeight: 700, height: 20, fontSize: 10 }} />
                          {action.to_status && (
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                              <Typography variant="caption" color="text.secondary">→</Typography>
                              <Chip label={action.to_status.replace('_',' ')} size="small"
                                sx={{ bgcolor: (STATUS_CONFIG[action.to_status] || {}).bg || '#F7F3EA', color: (STATUS_CONFIG[action.to_status] || {}).color || '#64748B', height: 20, fontSize: 10, fontWeight: 700 }} />
                            </Box>
                          )}
                        </Box>
                        <Typography variant="caption" color="text.secondary">
                          {new Date(action.created_at).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' })}
                        </Typography>
                      </Box>
                      {action.note && (
                        <Box sx={{ bgcolor: '#FCFAF5', border: '1px solid #F7F3EA', borderRadius: 2, p: 1.5 }}>
                          <Typography variant="body2" sx={{ color: '#374151', lineHeight: 1.6 }}>{action.note}</Typography>
                        </Box>
                      )}
                    </Box>
                  </Box>
                );
              })}
            </Box>
          )}
        </CardContent>
      </Card>

      {/* Action dialog */}
      <Dialog open={!!actionDialog} onClose={() => setActionDialog(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ textTransform: 'capitalize' }}>{actionDialog} {t("File #")}{id}</DialogTitle>
        <DialogContent>
          {actionDialog === 'reject' && (
            <FormControl fullWidth sx={{ mt: 2 }}>
              <InputLabel>{t("Reason (from the rule list) *")}</InputLabel>
              <Select label={t("Reason (from the rule list) *")} value={code} onChange={e => setCode(e.target.value)}>
                {reasons.map(r => <MenuItem key={r.code} value={r.code}>{r.code} · {pick(r, 'title')} ({r.rule_ref})</MenuItem>)}
              </Select>
            </FormControl>
          )}
          <TextField
            label={t("Note / Reason")}
            multiline rows={4} fullWidth value={note}
            onChange={e => setNote(e.target.value)}
            placeholder={actionDialog === 'reject' ? t("Provide reason for rejection...") : t("Add a note (optional)...")}
            sx={{ mt: 2 }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3 }}>
          <Button onClick={() => setActionDialog(null)}>{t("Cancel")}</Button>
          <Button variant="contained" onClick={handleAction} disabled={actioning || (actionDialog === 'reject' && !code)}
            startIcon={actioning ? <CircularProgress size={16} /> : <Send />}
            sx={{ background: ACTION_COLORS[actionDialog] ? ACTION_COLORS[actionDialog] : `linear-gradient(135deg, ${NAVY}, #2B2B2B)` }}>
            {actioning ? t("Processing...") : `Confirm ${actionDialog}`}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
