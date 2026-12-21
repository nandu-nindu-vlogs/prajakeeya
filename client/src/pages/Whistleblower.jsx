import React, { useEffect, useState } from 'react';
import { Box, Card, CardContent, Typography, TextField, MenuItem, Button, Grid, Alert, Table, TableHead, TableRow, TableCell, TableBody, Select } from '@mui/material';
import { Campaign, Lock } from '@mui/icons-material';
import { submitTip, getTipStatus, getTips, updateTip } from '../api';
import { useAuth } from '../context/AuthContext';
import { PageHeader, StatusChip, Msg, errText, fmtDate } from '../components/Ui';
import { t } from '../i18n';

const CATEGORIES = {
  bribery: 'Bribery', fraud: 'Fraud', tender_rigging: 'Tender rigging', ghost_beneficiary: 'Ghost beneficiary',
  misuse_of_funds: 'Misuse of funds', harassment: 'Harassment', other: 'Other',
};
const DEPTS = ['Revenue Department', 'Public Works Department', 'Health Department', 'Education Department', 'Social Welfare Department', 'Water Resources Department'];
const STATUSES = ['received', 'under_investigation', 'action_taken', 'closed'];

function AuditorTips() {
  const [tips, setTips] = useState([]);
  const load = () => getTips().then(r => setTips(r.data));
  useEffect(() => { load(); }, []);
  const change = async (tip, status) => {
    const note = window.prompt(t('Public note shown to the tipper (optional)'), tip.public_note || '') ?? tip.public_note;
    await updateTip(tip.id, { status, public_note: note });
    load();
  };
  return (
    <Card sx={{ mt: 3 }}>
      <CardContent>
        <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>{t("Tips (decrypted for auditor only)")}</Typography>
        <Typography variant="caption" color="text.secondary">{t("Every time this list is opened, the access is written to the ledger.")}</Typography>
        <Table size="small" sx={{ mt: 1 }}>
          <TableHead><TableRow><TableCell>#</TableCell><TableCell>{t("Category")}</TableCell><TableCell>{t("Department")}</TableCell><TableCell>{t("Tip")}</TableCell><TableCell>{t("Received")}</TableCell><TableCell>{t("Status")}</TableCell></TableRow></TableHead>
          <TableBody>
            {tips.map(tp => (
              <TableRow key={tp.id}>
                <TableCell>{tp.id}</TableCell>
                <TableCell>{t(CATEGORIES[tp.category] || tp.category)}</TableCell>
                <TableCell>{t(tp.dept_name) || '—'}</TableCell>
                <TableCell sx={{ maxWidth: 420 }}>
                  <Typography variant="body2">{tp.message}</Typography>
                  {tp.evidence_description && <Typography variant="caption" color="text.secondary">{t('Evidence')}: {tp.evidence_description}</Typography>}
                </TableCell>
                <TableCell>{fmtDate(tp.created_at)}</TableCell>
                <TableCell>
                  <Select size="small" value={tp.status} onChange={e => change(tp, e.target.value)}>
                    {STATUSES.map(s => <MenuItem key={s} value={s}><StatusChip status={s} /></MenuItem>)}
                  </Select>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

export default function Whistleblower() {
  const { user } = useAuth();
  const [form, setForm] = useState({ category: 'bribery', dept_id: '', message: '', evidence_description: '' });
  const [receipt, setReceipt] = useState(null);
  const [msg, setMsg] = useState(null);
  const [code, setCode] = useState('');
  const [status, setStatus] = useState(null);

  const send = async () => {
    try {
      const r = await submitTip({ ...form, dept_id: form.dept_id || null });
      setReceipt(r.data.receipt_code);
      setForm({ category: 'bribery', dept_id: '', message: '', evidence_description: '' });
    } catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };
  const check = async () => {
    try { setStatus((await getTipStatus(code)).data); }
    catch (e) { setStatus(null); setMsg({ type: 'error', text: errText(e) }); }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1100, mx: 'auto' }}>
      <PageHeader icon={<Campaign />} title={t("Whistleblower Channel")}
        subtitle={t("Report corruption anonymously. No login, no name, no IP address is stored. Only the auditor can read tips.")} />
      <Msg msg={msg} onClose={() => setMsg(null)} />
      {user?.role !== 'auditor' && (
        <Grid container spacing={3}>
          <Grid item xs={12} md={7}>
            <Card><CardContent>
              <Alert icon={<Lock />} severity="info" sx={{ mb: 2 }}>
               {t("Your tip is encrypted the moment it is sent. Even database administrators cannot read it.")}
              </Alert>
              {receipt && (
                <Alert severity="success" sx={{ mb: 2 }}>
                  {t('Tip received. Save this code — it is the only way to check progress:')} <b style={{ fontFamily: 'monospace' }}>{receipt}</b>
                </Alert>
              )}
              <TextField select fullWidth label={t("What kind of wrongdoing?")} value={form.category} sx={{ mb: 2 }}
                onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                {Object.entries(CATEGORIES).map(([k, v]) => <MenuItem key={k} value={k}>{t(v)}</MenuItem>)}
              </TextField>
              <TextField select fullWidth label={t("Department (optional)")} value={form.dept_id} sx={{ mb: 2 }}
                onChange={e => setForm(f => ({ ...f, dept_id: e.target.value }))}>
                <MenuItem value="">{t('Not sure')}</MenuItem>
                {DEPTS.map((d, i) => <MenuItem key={d} value={i + 1}>{t(d)}</MenuItem>)}
              </TextField>
              <TextField fullWidth multiline rows={5} label={t("What happened? Who, where, when?")} value={form.message} sx={{ mb: 2 }}
                onChange={e => setForm(f => ({ ...f, message: e.target.value }))} />
              <TextField fullWidth label={t("What evidence exists? (do not include your name)")} value={form.evidence_description} sx={{ mb: 2 }}
                onChange={e => setForm(f => ({ ...f, evidence_description: e.target.value }))} />
              <Button variant="contained" onClick={send} disabled={form.message.trim().length < 20}>{t("Send anonymously")}</Button>
            </CardContent></Card>
          </Grid>
          <Grid item xs={12} md={5}>
            <Card><CardContent>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>{t("Check a tip's status")}</Typography>
              <TextField fullWidth label={t("Receipt code")} placeholder={t("WB-XXXXXXXXXXXX")} value={code} onChange={e => setCode(e.target.value)} sx={{ mb: 2 }} />
              <Button variant="outlined" onClick={check} disabled={!code}>{t("Check")}</Button>
              {status && (
                <Box sx={{ mt: 2 }}>
                  <StatusChip status={status.status} />
                  <Typography variant="body2" sx={{ mt: 1 }}>{t('Received')}: {fmtDate(status.created_at)} · {t('Updated')}: {fmtDate(status.updated_at)}</Typography>
                  {status.public_note && <Alert severity="info" sx={{ mt: 1 }}>{status.public_note}</Alert>}
                </Box>
              )}
            </CardContent></Card>
          </Grid>
        </Grid>
      )}
      {user?.role === 'auditor' && <AuditorTips />}
    </Box>
  );
}
