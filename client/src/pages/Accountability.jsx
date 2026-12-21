import React, { useEffect, useState } from 'react';
import {
  Box, Card, CardContent, Tabs, Tab, Table, TableHead, TableRow, TableCell, TableBody, Button, Grid, TextField,
  MenuItem, Typography, Dialog, DialogTitle, DialogContent, DialogActions, Chip, TableContainer,
} from '@mui/material';
import { Balance } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import {
  getCompensation, payCompensation, getAppeals, decideAppeal, getDelegations, getOfficers,
  createDelegation, revokeDelegation, runSla,
} from '../api';
import { useAuth } from '../context/AuthContext';
import { PageHeader, Stat, StatusChip, Msg, inr, fmtDate, errText } from '../components/Ui';
import { t } from '../i18n';

function Compensation({ user, setMsg }) {
  const [data, setData] = useState({ rows: [], totals: {} });
  const navigate = useNavigate();
  const load = () => getCompensation().then(r => setData(r.data));
  useEffect(() => { load(); }, []);
  const pay = async id => {
    try { await payCompensation(id); setMsg({ type: 'success', text: t('Compensation marked as paid') }); load(); }
    catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };
  return (
    <>
      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} sm={4}><Stat label={t('Owed to citizens')} value={inr(data.totals.citizen_owed)} color="#DC2626" /></Grid>
        <Grid item xs={12} sm={4}><Stat label={t('Paid to citizens')} value={inr(data.totals.citizen_paid)} color="#059669" /></Grid>
        <Grid item xs={12} sm={4}><Stat label={t('Penalties on officers')} value={inr(data.totals.officer_penalties)} color="#7C3AED" /></Grid>
      </Grid>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
       {t("When a file misses its time limit, the citizen is owed a fixed amount per day of delay and the same amount is recovered from the officer who held it (Karnataka Sakala Act).")}
      </Typography>
      <Card><TableContainer><Table size="small">
        <TableHead><TableRow>
          <TableCell>{t("File")}</TableCell><TableCell>{t("Citizen")}</TableCell><TableCell>{t("Responsible officer")}</TableCell><TableCell>{t("Days late")}</TableCell>
          <TableCell>{t("Citizen gets")}</TableCell><TableCell>{t("Officer penalty")}</TableCell><TableCell>{t("Status")}</TableCell><TableCell />
        </TableRow></TableHead>
        <TableBody>
          {data.rows.map(r => (
            <TableRow key={r.id} hover>
              <TableCell sx={{ cursor: 'pointer', color: '#0891B2' }} onClick={() => navigate(`/files/${r.file_id}`)}>#{r.file_id} {r.file_title}</TableCell>
              <TableCell>{r.citizen_name}</TableCell>
              <TableCell>{r.officer_name || '—'}</TableCell>
              <TableCell>{r.days_late}</TableCell>
              <TableCell>{inr(r.citizen_amount)}</TableCell>
              <TableCell>{inr(r.officer_penalty)}</TableCell>
              <TableCell><StatusChip status={r.status} /></TableCell>
              <TableCell>{user.role === 'admin' && r.status === 'payable' && <Button size="small" onClick={() => pay(r.id)}>{t("Mark paid")}</Button>}</TableCell>
            </TableRow>
          ))}
          {!data.rows.length && <TableRow><TableCell colSpan={8}>{t("No delayed files.")}</TableCell></TableRow>}
        </TableBody>
      </Table></TableContainer></Card>
    </>
  );
}

function Appeals({ user, setMsg }) {
  const [rows, setRows] = useState([]);
  const [dlg, setDlg] = useState(null);
  const [note, setNote] = useState('');
  const navigate = useNavigate();
  const load = () => getAppeals().then(r => setRows(r.data));
  useEffect(() => { load(); }, []);
  const decide = async decision => {
    try {
      await decideAppeal(dlg.id, { decision, note });
      setMsg({ type: 'success', text: t('Appeal decided') }); setDlg(null); setNote(''); load();
    } catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };
  return (
    <>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
       {t("A rejected citizen can appeal. The appeal always goes to a different officer — never the one who rejected the file.")}
      </Typography>
      <Card><TableContainer><Table size="small">
        <TableHead><TableRow>
          <TableCell>{t("File")}</TableCell><TableCell>{t("Citizen")}</TableCell><TableCell>{t("Rejected by")}</TableCell><TableCell>{t("Appeal officer")}</TableCell>
          <TableCell>{t("Grounds")}</TableCell><TableCell>{t("Status")}</TableCell><TableCell />
        </TableRow></TableHead>
        <TableBody>
          {rows.map(a => (
            <TableRow key={a.id}>
              <TableCell sx={{ cursor: 'pointer', color: '#0891B2' }} onClick={() => navigate(`/files/${a.file_id}`)}>#{a.file_id} {a.file_title}</TableCell>
              <TableCell>{a.citizen_name}</TableCell>
              <TableCell>{a.original_officer_name}</TableCell>
              <TableCell>{a.appellate_officer_name}</TableCell>
              <TableCell sx={{ maxWidth: 300 }}>{a.grounds}{a.decision_note && <Typography variant="caption" display="block" color="text.secondary">{t('Decision')}: {a.decision_note}</Typography>}</TableCell>
              <TableCell><StatusChip status={a.status} /></TableCell>
              <TableCell>{a.status === 'pending' && (user.role === 'admin' || a.appellate_officer_id === user.id) &&
                <Button size="small" variant="outlined" onClick={() => setDlg(a)}>{t("Decide")}</Button>}</TableCell>
            </TableRow>
          ))}
          {!rows.length && <TableRow><TableCell colSpan={7}>{t("No appeals.")}</TableCell></TableRow>}
        </TableBody>
      </Table></TableContainer></Card>
      <Dialog open={!!dlg} onClose={() => setDlg(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{t('Decide appeal on file')} #{dlg?.file_id}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2 }}>{dlg?.grounds}</Typography>
          <TextField fullWidth multiline rows={3} label={t("Reasoned decision")} value={note} onChange={e => setNote(e.target.value)} />
        </DialogContent>
        <DialogActions>
          <Button color="error" onClick={() => decide('upheld')} disabled={note.length < 10}>{t("Keep rejection")}</Button>
          <Button variant="contained" color="success" onClick={() => decide('overturned')} disabled={note.length < 10}>{t("Overturn and approve")}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

function Delegations({ user, setMsg }) {
  const [rows, setRows] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [form, setForm] = useState({ officer_id: '', substitute_id: '', start_date: '', end_date: '', reason: '' });
  const load = () => getDelegations().then(r => setRows(r.data));
  useEffect(() => { load(); getOfficers().then(r => setOfficers(r.data)); }, []);
  const save = async () => {
    try {
      await createDelegation(form);
      setMsg({ type: 'success', text: t('Hand-over recorded') });
      setForm({ officer_id: '', substitute_id: '', start_date: '', end_date: '', reason: '' }); load();
    } catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };
  const revoke = async id => { try { await revokeDelegation(id); load(); } catch (e) { setMsg({ type: 'error', text: errText(e) }); } };
  const canCreate = ['officer', 'admin'].includes(user.role);
  return (
    <>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
       {t("Before going on leave, an officer names a substitute. During those dates the substitute sees and acts on the officer's files, so no file is left without an owner.")}
      </Typography>
      {canCreate && (
        <Card sx={{ mb: 2 }}><CardContent>
          <Grid container spacing={2}>
            {user.role === 'admin' && (
              <Grid item xs={12} md={3}><TextField select fullWidth size="small" label={t("Officer going on leave")} value={form.officer_id}
                onChange={e => setForm(f => ({ ...f, officer_id: e.target.value }))}>
                {officers.map(o => <MenuItem key={o.id} value={o.id}>{o.name}</MenuItem>)}</TextField></Grid>
            )}
            <Grid item xs={12} md={3}><TextField select fullWidth size="small" label={t("Substitute")} value={form.substitute_id}
              onChange={e => setForm(f => ({ ...f, substitute_id: e.target.value }))}>
              {officers.filter(o => o.id !== (form.officer_id || user.id)).map(o => <MenuItem key={o.id} value={o.id}>{o.name} — {t(o.dept_name)}</MenuItem>)}</TextField></Grid>
            <Grid item xs={6} md={2}><TextField type="date" fullWidth size="small" label={t("From")} InputLabelProps={{ shrink: true }} value={form.start_date}
              onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} /></Grid>
            <Grid item xs={6} md={2}><TextField type="date" fullWidth size="small" label={t("To")} InputLabelProps={{ shrink: true }} value={form.end_date}
              onChange={e => setForm(f => ({ ...f, end_date: e.target.value }))} /></Grid>
            <Grid item xs={12} md={user.role === 'admin' ? 2 : 5}><TextField fullWidth size="small" label={t("Reason")} value={form.reason}
              onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} /></Grid>
            <Grid item xs={12}><Button variant="contained" onClick={save}>{t("Record hand-over")}</Button></Grid>
          </Grid>
        </CardContent></Card>
      )}
      <Card><TableContainer><Table size="small">
        <TableHead><TableRow><TableCell>{t("Officer")}</TableCell><TableCell>{t("Substitute")}</TableCell><TableCell>{t("From")}</TableCell><TableCell>{t("To")}</TableCell><TableCell>{t("Reason")}</TableCell><TableCell>{t("Status")}</TableCell><TableCell /></TableRow></TableHead>
        <TableBody>
          {rows.map(d => (
            <TableRow key={d.id}>
              <TableCell>{d.officer_name}</TableCell><TableCell>{d.substitute_name}</TableCell>
              <TableCell>{fmtDate(d.start_date)}</TableCell><TableCell>{fmtDate(d.end_date)}</TableCell><TableCell>{d.reason}</TableCell>
              <TableCell>{d.revoked_at ? <Chip size="small" label={t('Revoked')} /> : d.active ? <Chip size="small" color="success" label={t('Active')} /> : <Chip size="small" label={t('Scheduled')} />}</TableCell>
              <TableCell>{!d.revoked_at && (user.role === 'admin' || d.officer_id === user.id) && <Button size="small" onClick={() => revoke(d.id)}>{t("Revoke")}</Button>}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table></TableContainer></Card>
    </>
  );
}

export default function Accountability() {
  const { user } = useAuth();
  const [tab, setTab] = useState(0);
  const [msg, setMsg] = useState(null);
  const tabs = ['Delay compensation', 'Appeals'];
  if (user.role !== 'citizen') tabs.push('Delegation log');

  const sla = async () => {
    try {
      const r = await runSla();
      setMsg({ type: 'success', text: `${t('Files escalated')}: ${r.data.escalated.length} · ${t('Compensation records updated')}: ${r.data.compensation_updated}` });
    } catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1300, mx: 'auto' }}>
      <PageHeader icon={<Balance />} title={t("Accountability")}
        subtitle={t("Delays cost the officer, rejections can be appealed, and every hand-over is on record.")}
        action={user.role === 'admin' && <Button variant="outlined" onClick={sla}>{t("Run SLA check now")}</Button>} />
      <Msg msg={msg} onClose={() => setMsg(null)} />
      <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 2 }}>
        {tabs.map(l => <Tab key={l} label={t(l)} />)}
      </Tabs>
      {tab === 0 && <Compensation user={user} setMsg={setMsg} />}
      {tab === 1 && <Appeals user={user} setMsg={setMsg} />}
      {tab === 2 && <Delegations user={user} setMsg={setMsg} />}
    </Box>
  );
}
