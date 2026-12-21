import React, { useEffect, useState } from 'react';
import {
  Box, Card, CardContent, Tabs, Tab, Table, TableHead, TableRow, TableCell, TableBody, Button, Grid, TextField,
  MenuItem, Typography, Chip, TableContainer, Alert, LinearProgress, IconButton, Link,
} from '@mui/material';
import { Engineering, PhotoCamera, Delete, Add, CheckCircle, Cancel } from '@mui/icons-material';
import {
  getProjects, getMilestones, createMilestone, submitMilestoneProof, inspectMilestone,
  getContractorScores, debarContractor, liftDebarment, getMyOwnership, saveMyOwnership, getOwnershipRegister, getOwnershipFlags,
} from '../api';
import { useAuth } from '../context/AuthContext';
import { PageHeader, StatusChip, Msg, inr, fmtDate, errText, getPosition } from '../components/Ui';
import { t } from '../i18n';

const BREAKDOWN = {
  delayed_projects: 'Delayed projects', failed_inspections: 'Failed inspections', upheld_objections: 'Upheld citizen objections',
  invoice_mismatches: 'Invoice mismatches', on_time_completions: 'On-time completions',
};
const FLAG_TEXT = {
  officer_link: 'Owner matches a government official', shared_owner: 'Two bidders share an owner', undeclared: 'No owners declared',
};

function Milestones({ user, setMsg }) {
  const [projects, setProjects] = useState([]);
  const [pid, setPid] = useState('');
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(null);
  const [newM, setNewM] = useState({ title: '', amount: '', due_date: '' });

  useEffect(() => {
    getProjects().then(r => {
      const list = user?.role === 'contractor' ? r.data.filter(p => p.contractor_id === user.id) : r.data;
      setProjects(list);
      if (list.length) setPid(list[0].id);
    });
  }, []);
  const load = () => pid && getMilestones(pid).then(r => setRows(r.data));
  useEffect(() => { load(); }, [pid]);

  const proof = async (m, file) => {
    setBusy(m.id);
    try {
      const pos = await getPosition();
      const r = await submitMilestoneProof(m.id, file, { lat: pos?.lat, lng: pos?.lng, captured_at: new Date().toISOString() });
      setMsg({ type: r.data.on_site === false ? 'warning' : 'success',
        text: r.data.on_site === false ? `${t('Proof saved, but the photo was taken')} ${r.data.distance_km} km ${t('from the site. The inspector has been alerted.')}` : t('Proof submitted for inspection') });
      load();
    } catch (e) { setMsg({ type: 'error', text: errText(e) }); }
    setBusy(null);
  };
  const inspect = async (m, decision) => {
    const note = decision === 'rejected' ? window.prompt(t('Why did the inspection fail?')) : '';
    if (decision === 'rejected' && !note) return;
    try { await inspectMilestone(m.id, { decision, note }); load(); }
    catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };
  const add = async () => {
    try { await createMilestone(pid, newM); setNewM({ title: '', amount: '', due_date: '' }); load(); }
    catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };

  return (
    <>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
       {t("Each payment is tied to a milestone. The contractor uploads a geotagged, time-stamped photo; an officer inspects it; only a verified milestone can be paid.")}
      </Typography>
      <TextField select size="small" label={t("Project")} value={pid} onChange={e => setPid(e.target.value)} sx={{ mb: 2, minWidth: 360 }}>
        {projects.map(p => <MenuItem key={p.id} value={p.id}>{p.title}</MenuItem>)}
      </TextField>
      <Card><TableContainer><Table size="small">
        <TableHead><TableRow>
          <TableCell>#</TableCell><TableCell>{t("Milestone")}</TableCell><TableCell>{t("Payment")}</TableCell><TableCell>{t("Due")}</TableCell>
          <TableCell>{t("Proof")}</TableCell><TableCell>{t("Status")}</TableCell><TableCell />
        </TableRow></TableHead>
        <TableBody>
          {rows.map(m => (
            <TableRow key={m.id}>
              <TableCell>{m.seq}</TableCell>
              <TableCell sx={{ fontWeight: 600 }}>{m.title}
                {m.inspection_note && <Typography variant="caption" display="block" color="error">{m.inspection_note}</Typography>}</TableCell>
              <TableCell>{inr(m.amount)}</TableCell>
              <TableCell>{fmtDate(m.due_date)}</TableCell>
              <TableCell>
                {m.proof ? (
                  <Box>
                    <Link href={m.proof.url} target="_blank" rel="noreferrer">{t('View photo')}</Link>
                    <Typography variant="caption" display="block">
                      📍 {m.proof.lat?.toFixed(4)}, {m.proof.lng?.toFixed(4)} ({m.proof.gps_source === 'exif' ? t('from photo') : t('from device')})
                    </Typography>
                    {m.proof.distance_km != null && (
                      <Chip size="small" color={m.proof.on_site ? 'success' : 'error'}
                        label={m.proof.on_site ? `${t('On site')} (${m.proof.distance_km} km)` : `${t('Off site')}: ${m.proof.distance_km} km`} />
                    )}
                    {m.proof.captured_at && <Typography variant="caption" display="block">🕒 {new Date(m.proof.captured_at).toLocaleString()}</Typography>}
                  </Box>
                ) : '—'}
              </TableCell>
              <TableCell><StatusChip status={m.status} /></TableCell>
              <TableCell>
                {user?.role === 'contractor' && ['pending', 'rejected'].includes(m.status) && (
                  <Button size="small" component="label" startIcon={<PhotoCamera />} disabled={busy === m.id}>
                    {busy === m.id ? t('Uploading...') : t('Upload proof')}
                    <input hidden type="file" accept="image/*" capture="environment" onChange={e => e.target.files[0] && proof(m, e.target.files[0])} />
                  </Button>
                )}
                {['officer', 'admin'].includes(user?.role) && m.status === 'proof_submitted' && (
                  <>
                    <IconButton color="success" title={t('Verify')} onClick={() => inspect(m, 'verified')}><CheckCircle /></IconButton>
                    <IconButton color="error" title={t('Fail inspection')} onClick={() => inspect(m, 'rejected')}><Cancel /></IconButton>
                  </>
                )}
              </TableCell>
            </TableRow>
          ))}
          {!rows.length && <TableRow><TableCell colSpan={7}>{t("No milestones for this project yet.")}</TableCell></TableRow>}
        </TableBody>
      </Table></TableContainer></Card>
      {['officer', 'admin'].includes(user?.role) && pid && (
        <Card sx={{ mt: 2 }}><CardContent>
          <Grid container spacing={2} alignItems="center">
            <Grid item xs={12} md={5}><TextField fullWidth size="small" label={t("New milestone")} value={newM.title} onChange={e => setNewM(m => ({ ...m, title: e.target.value }))} /></Grid>
            <Grid item xs={6} md={2}><TextField fullWidth size="small" type="number" label={t("Payment (₹)")} value={newM.amount} onChange={e => setNewM(m => ({ ...m, amount: e.target.value }))} /></Grid>
            <Grid item xs={6} md={3}><TextField fullWidth size="small" type="date" label={t("Due date")} InputLabelProps={{ shrink: true }} value={newM.due_date} onChange={e => setNewM(m => ({ ...m, due_date: e.target.value }))} /></Grid>
            <Grid item xs={12} md={2}><Button variant="contained" onClick={add} disabled={!newM.title}>{t("Add")}</Button></Grid>
          </Grid>
        </CardContent></Card>
      )}
    </>
  );
}

function Contractors({ user, setMsg }) {
  const [rows, setRows] = useState([]);
  const load = () => getContractorScores().then(r => setRows(r.data));
  useEffect(() => { load(); }, []);
  const debar = async c => {
    const reason = window.prompt(t('Reason for debarment'));
    if (!reason) return;
    try { await debarContractor(c.id, { reason }); load(); } catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };
  const lift = async c => {
    const reason = window.prompt(t('Reason for lifting the debarment'));
    if (!reason) return;
    try { await liftDebarment(c.debarment.id, { reason }); load(); } catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };
  return (
    <>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
       {t("Delays, failed inspections, upheld objections and invoice mismatches lower a contractor's score. Below the threshold, the contractor is barred from bidding automatically.")}
      </Typography>
      <Grid container spacing={2}>
        {rows.map(c => (
          <Grid item xs={12} md={4} key={c.id}>
            <Card sx={{ height: '100%', borderColor: c.debarred ? '#DC2626' : undefined }}><CardContent>
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <Typography variant="h6" sx={{ fontWeight: 700 }}>{c.company_name || c.name}</Typography>
                {c.debarred ? <Chip color="error" size="small" label={t('Barred')} /> : <Chip color="success" size="small" label={t('Eligible')} />}
              </Box>
              <Typography variant="h3" sx={{ fontWeight: 800, color: c.score >= 75 ? '#1B5E20' : c.score >= c.threshold ? '#D97706' : '#DC2626' }}>{c.score}</Typography>
              <LinearProgress variant="determinate" value={c.score} sx={{ mb: 1 }} />
              <Typography variant="caption" color="text.secondary">{t('Debarment threshold')}: {c.threshold} · {c.projects} {t('projects')}</Typography>
              {c.breakdown.filter(b => b.count).map(b => (
                <Box key={b.key} sx={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Typography variant="body2">{t(BREAKDOWN[b.key])} × {b.count}</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 700, color: b.points < 0 ? '#DC2626' : '#1B5E20' }}>{b.points > 0 ? '+' : ''}{b.points}</Typography>
                </Box>
              ))}
              {c.debarment && <Alert severity="error" sx={{ mt: 1 }}>{c.debarment.reason} ({t('until')} {fmtDate(c.debarment.end_date)})</Alert>}
              {user?.role === 'admin' && (c.debarred
                ? <Button size="small" sx={{ mt: 1 }} onClick={() => lift(c)}>{t("Lift debarment")}</Button>
                : <Button size="small" color="error" sx={{ mt: 1 }} onClick={() => debar(c)}>{t("Debar")}</Button>)}
            </CardContent></Card>
          </Grid>
        ))}
      </Grid>
    </>
  );
}

function Ownership({ user, setMsg }) {
  const [owners, setOwners] = useState([]);
  const [flags, setFlags] = useState([]);
  const [register, setRegister] = useState([]);
  const [tenderFlags, setTenderFlags] = useState([]);
  const isContractor = user?.role === 'contractor';
  useEffect(() => {
    if (isContractor) getMyOwnership().then(r => { setOwners(r.data.owners.length ? r.data.owners : [{ owner_name: '', id_number: '', share_pct: '', relation: '' }]); setFlags(r.data.flags); });
    getOwnershipRegister().then(r => setRegister(r.data));
    if (['admin', 'auditor'].includes(user?.role)) getOwnershipFlags().then(r => setTenderFlags(r.data));
  }, []);
  const set = (i, k, v) => setOwners(o => o.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const save = async () => {
    try { const r = await saveMyOwnership(owners); setFlags(r.data.flags); setMsg({ type: 'success', text: t('Ownership declaration saved') }); }
    catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };
  return (
    <>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
       {t("Contractors must declare the real people who own them before bidding. The system flags owners who match government officials, and bidders on one tender who share an owner.")}
      </Typography>
      {isContractor && (
        <Card sx={{ mb: 2 }}><CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>{t("My beneficial owners")}</Typography>
          {flags.map((f, i) => <Alert key={i} severity="warning" sx={{ mb: 1 }}>{t(FLAG_TEXT[f.type])}{f.official ? `: ${f.owner} ↔ ${f.official}` : ''}</Alert>)}
          {owners.map((o, i) => (
            <Grid container spacing={1} key={i} sx={{ mb: 1 }}>
              <Grid item xs={12} md={4}><TextField fullWidth size="small" label={t("Owner name")} value={o.owner_name} onChange={e => set(i, 'owner_name', e.target.value)} /></Grid>
              <Grid item xs={12} md={3}><TextField fullWidth size="small" label={t("Aadhaar / PAN")} value={o.id_number || ''} onChange={e => set(i, 'id_number', e.target.value)} /></Grid>
              <Grid item xs={6} md={2}><TextField fullWidth size="small" type="number" label={t("Share %")} value={o.share_pct} onChange={e => set(i, 'share_pct', e.target.value)} /></Grid>
              <Grid item xs={5} md={2}><TextField fullWidth size="small" label={t("Role")} value={o.relation || ''} onChange={e => set(i, 'relation', e.target.value)} /></Grid>
              <Grid item xs={1}><IconButton onClick={() => setOwners(x => x.filter((_, j) => j !== i))}><Delete /></IconButton></Grid>
            </Grid>
          ))}
          <Button startIcon={<Add />} onClick={() => setOwners(o => [...o, { owner_name: '', id_number: '', share_pct: '', relation: '' }])}>{t("Add owner")}</Button>
          <Button variant="contained" sx={{ ml: 1 }} onClick={save}>{t("Save declaration")}</Button>
        </CardContent></Card>
      )}
      {tenderFlags.length > 0 && (
        <Card sx={{ mb: 2 }}><CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>{t("Conflicts on tenders")}</Typography>
          {tenderFlags.map((f, i) => (
            <Alert key={i} severity={f.type === 'undeclared' ? 'warning' : 'error'} sx={{ mb: 1 }}>
              <b>{f.tender_title}</b>: {t(FLAG_TEXT[f.type])} — {f.vendor_name || (f.vendors || []).join(', ')}{f.official ? ` (${f.owner} ↔ ${f.official})` : f.owner ? ` (${f.owner})` : ''}
            </Alert>
          ))}
        </CardContent></Card>
      )}
      <Card><TableContainer><Table size="small">
        <TableHead><TableRow><TableCell>{t("Company")}</TableCell><TableCell>{t("Owner")}</TableCell><TableCell>{t("ID")}</TableCell><TableCell>{t("Share")}</TableCell><TableCell>{t("Role")}</TableCell></TableRow></TableHead>
        <TableBody>
          {register.map(r => (
            <TableRow key={r.id}><TableCell>{r.company_name}</TableCell><TableCell>{r.owner_name}</TableCell><TableCell>{r.id_number || '—'}</TableCell><TableCell>{r.share_pct}%</TableCell><TableCell>{r.relation}</TableCell></TableRow>
          ))}
        </TableBody>
      </Table></TableContainer></Card>
    </>
  );
}

export default function Works() {
  const { user } = useAuth();
  const [tab, setTab] = useState(0);
  const [msg, setMsg] = useState(null);
  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1300, mx: 'auto' }}>
      <PageHeader icon={<Engineering />} title={t("Works & Contractors")}
        subtitle={t("Proof of work before payment, contractor performance, and who really owns each contractor.")} />
      <Msg msg={msg} onClose={() => setMsg(null)} />
      <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label={t("Milestones & proof")} />
        <Tab label={t("Contractor ratings")} />
        <Tab label={t("Beneficial ownership")} />
      </Tabs>
      {tab === 0 && <Milestones user={user} setMsg={setMsg} />}
      {tab === 1 && <Contractors user={user} setMsg={setMsg} />}
      {tab === 2 && <Ownership user={user} setMsg={setMsg} />}
    </Box>
  );
}
