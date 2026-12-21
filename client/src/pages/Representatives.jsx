import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box, Card, CardContent, Grid, Typography, Button, Chip, Alert, Avatar, Dialog, DialogTitle, DialogContent,
  DialogActions, TextField, MenuItem, ToggleButtonGroup, ToggleButton, IconButton, FormControlLabel, Checkbox, LinearProgress, Divider,
} from '@mui/material';
import {
  RecordVoiceOver, CalendarMonth, ArrowBack, Phone, Videocam, Event, Delete, Add, Place, AccessTime, Login as LoginIcon,
} from '@mui/icons-material';
import {
  getReps, getRepCalendar, getCallCategories, bookRepCall, getMyRepCalls, cancelRepCall, addRepEvent, deleteRepEvent,
} from '../api';
import { useAuth } from '../context/AuthContext';
import AreaFilter from '../components/AreaFilter';
import useArea from '../hooks/useArea';
import { PageHeader, StatusChip, Msg, errText, NAVY, GOLD } from '../components/Ui';
import { t, pick, LOCALE } from '../i18n';

const RED = '#C8102E';
const GREEN = '#1B5E20';
const dayLabel = (d, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(d + 'T00:00:00').toLocaleDateString(LOCALE, opts);
// 20 Dec 2026 is a Sunday: used to print weekday names in the chosen language
const WEEKDAYS = [...Array(7)].map((_, i) => new Date(2026, 11, 20 + i).toLocaleDateString(LOCALE, { weekday: 'short' }));
const office = r => (r.office === 'MP' ? t('MP') : t('MLA'));

export default function Representatives() {
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const { area, setArea, params } = useArea();
  const [reps, setReps] = useState(null);
  const [mine, setMine] = useState([]);
  const [msg, setMsg] = useState(null);
  const repId = sp.get('rep');
  const isCitizen = user?.role === 'citizen';

  useEffect(() => { getReps(params).then(r => setReps(r.data)); }, [area]);
  const loadMine = () => { if (isCitizen) getMyRepCalls().then(r => setMine(r.data)); };
  useEffect(() => { loadMine(); }, []);

  const own = r => isCitizen && (r.constituency_id === user.mla_ac_id || r.constituency_id === user.mp_pc_id);

  const cancel = async (id) => {
    try { await cancelRepCall(id); setMsg({ type: 'success', text: t('Call cancelled') }); loadMine(); }
    catch (e) { setMsg({ type: 'error', text: errText(e) }); }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1300, mx: 'auto' }}>
      <PageHeader icon={<RecordVoiceOver />} title={t('MLA and MP calendars')}
        subtitle={t('See when your MLA and MP are available over the next month, and book a call about a serious issue.')}
        action={!repId && <AreaFilter value={area} onChange={setArea} />} />
      <Msg msg={msg} onClose={() => setMsg(null)} />

      {repId ? (
        <RepCalendar id={repId} onBack={() => setSp({})} onBooked={loadMine} />
      ) : (
        <>
          {isCitizen && mine.length > 0 && <MyCalls calls={mine} onCancel={cancel} />}
          {!reps ? <LinearProgress /> : reps.length === 0 ? (
            <Typography color="text.secondary">{t('Nothing for this constituency yet.')}</Typography>
          ) : (
            <Grid container spacing={2}>
              {reps.map(r => (
                <Grid item xs={12} sm={6} md={4} key={r.id}>
                  <Card sx={{ height: '100%', borderTop: `4px solid ${r.office === 'MP' ? GOLD : RED}` }}>
                    <CardContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, height: '100%' }}>
                      <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
                        <Avatar sx={{ bgcolor: NAVY, color: GOLD, fontWeight: 800, fontSize: 14 }}>{r.office}</Avatar>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography sx={{ fontWeight: 800, lineHeight: 1.3 }}>{pick(r, 'name')}</Typography>
                          <Typography variant="body2" color="text.secondary">{office(r)} · {pick(r, 'constituency')}</Typography>
                        </Box>
                      </Box>
                      <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                        {own(r) && <Chip size="small" label={r.office === 'MP' ? t('Your MP') : t('Your MLA')} sx={{ bgcolor: GOLD, fontWeight: 700 }} />}
                        <Chip size="small" variant="outlined" label={`${t('Calls held')}: ${r.calls.completed}`} />
                        {r.calls.declined > 0 && <Chip size="small" variant="outlined" label={`${t('Declined')}: ${r.calls.declined}`} />}
                        {r.calls.pending > 0 && <Chip size="small" variant="outlined" label={`${t('Waiting for reply')}: ${r.calls.pending}`} />}
                      </Box>
                      <Box sx={{ flex: 1 }} />
                      <Button variant={own(r) ? 'contained' : 'outlined'} startIcon={<CalendarMonth />} onClick={() => setSp({ rep: r.id })}>
                        {own(r) ? t('View calendar and book a call') : t('View calendar')}
                      </Button>
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>
          )}
        </>
      )}
    </Box>
  );
}

function MyCalls({ calls, onCancel }) {
  return (
    <Card sx={{ mb: 3 }}>
      <CardContent>
        <Typography variant="h6" sx={{ fontWeight: 800, mb: 1.5 }}>{t('My call requests')}</Typography>
        {calls.map(c => (
          <Box key={c.id} sx={{ py: 1.25, borderTop: '1px solid #E8E1D2', display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
              <Typography sx={{ fontWeight: 700 }}>{c.subject}</Typography>
              <Typography variant="body2" color="text.secondary">
                {pick(c, 'rep_name')} ({office(c)}) · {dayLabel(c.date)} · {c.start_time}–{c.end_time} · {c.mode === 'video' ? t('Video call') : t('Phone call')}
              </Typography>
              {c.rep_note && <Typography variant="body2" sx={{ mt: 0.5 }}><b>{t('Note from the representative')}:</b> {c.rep_note}</Typography>}
              {c.outcome && <Typography variant="body2" sx={{ mt: 0.5 }}><b>{t('What was agreed')}:</b> {c.outcome}</Typography>}
            </Box>
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
              <StatusChip status={c.status} />
              {c.status === 'confirmed' && c.call_link && (
                <Button size="small" variant="contained" startIcon={<Videocam />} href={c.call_link} target="_blank" rel="noopener">{t('Join video call')}</Button>
              )}
              {['requested', 'confirmed'].includes(c.status) && <Button size="small" color="error" onClick={() => onCancel(c.id)}>{t('Cancel')}</Button>}
            </Box>
          </Box>
        ))}
      </CardContent>
    </Card>
  );
}

function RepCalendar({ id, onBack, onBooked }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [cal, setCal] = useState(null);
  const [day, setDay] = useState(null);
  const [book, setBook] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = (keepDay) => getRepCalendar(id).then(r => {
    setCal(r.data);
    if (!keepDay) setDay((r.data.days.find(d => d.slots.some(s => s.status === 'open')) || r.data.days[0]).date);
  });
  useEffect(() => { load(); }, [id]);
  if (!cal) return <LinearProgress />;

  const { rep, days } = cal;
  const sel = days.find(d => d.date === day) || days[0];
  const blanks = days[0].weekday;
  const hoursText = cal.hours.map(h => `${WEEKDAYS[h.weekday]} ${h.start_time}–${h.end_time}`).join(' · ');

  const removeEvent = async (e) => {
    try { await deleteRepEvent(e.id); load(true); } catch (err) { setMsg({ type: 'error', text: errText(err) }); }
  };

  return (
    <Box>
      <Button startIcon={<ArrowBack />} onClick={onBack} sx={{ mb: 1.5 }}>{t('All representatives')}</Button>
      <Card sx={{ mb: 2, bgcolor: NAVY, color: 'white' }}>
        <CardContent sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
          <Avatar sx={{ bgcolor: GOLD, color: NAVY, fontWeight: 800, width: 52, height: 52 }}>{rep.office}</Avatar>
          <Box sx={{ flex: 1, minWidth: 200 }}>
            <Typography variant="h6" sx={{ fontWeight: 800 }}>{pick(rep, 'name')}</Typography>
            <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.7)' }}>{office(rep)} · {pick(rep, 'constituency')}</Typography>
            <Typography variant="caption" sx={{ color: GOLD, display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5 }}>
              <AccessTime sx={{ fontSize: 14 }} /> {t('Call hours')}: {hoursText || '—'}
            </Typography>
          </Box>
          {cal.can_edit && <Button variant="contained" startIcon={<Add />} onClick={() => setAddOpen(true)}>{t('Add calendar entry')}</Button>}
        </CardContent>
      </Card>

      <Msg msg={msg} onClose={() => setMsg(null)} />
      {!user && (
        <Alert severity="info" sx={{ mb: 2 }} action={<Button size="small" startIcon={<LoginIcon />} onClick={() => navigate('/login')}>{t('Sign In')}</Button>}>
          {t('Sign in as a citizen to book a call.')}
        </Alert>
      )}
      {user?.role === 'citizen' && !cal.can_book && (
        <Alert severity="warning" sx={{ mb: 2 }}>{t('You can book calls only with your own MLA or MP.')}</Alert>
      )}

      <Grid container spacing={2}>
        <Grid item xs={12} md={7}>
          <Card><CardContent sx={{ p: { xs: 1.25, sm: 2 } }}>
            <Typography sx={{ fontWeight: 800, mb: 1 }}>
              {dayLabel(days[0].date, { day: 'numeric', month: 'short' })} – {dayLabel(days[days.length - 1].date, { day: 'numeric', month: 'short', year: 'numeric' })}
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: { xs: 0.5, sm: 0.75 } }}>
              {WEEKDAYS.map(w => <Typography key={w} variant="caption" sx={{ textAlign: 'center', fontWeight: 700, color: 'text.secondary' }}>{w}</Typography>)}
              {[...Array(blanks)].map((_, i) => <Box key={'b' + i} />)}
              {days.map((d, i) => {
                const open = d.slots.filter(s => s.status === 'open').length;
                const blocked = d.events.some(e => e.blocks_calls);
                const active = d.date === sel.date;
                const dt = new Date(d.date + 'T00:00:00');
                return (
                  <Box key={d.date} onClick={() => setDay(d.date)} role="button"
                    sx={{
                      cursor: 'pointer', borderRadius: 1.5, p: { xs: 0.4, sm: 0.75 }, minHeight: { xs: 52, sm: 64 }, minWidth: 0,
                      border: `1.5px solid ${active ? NAVY : '#E8E1D2'}`, bgcolor: active ? '#FFF4CC' : blocked ? '#F5F0E6' : 'white',
                      display: 'flex', flexDirection: 'column', gap: 0.25, overflow: 'hidden',
                    }}>
                    <Typography variant="caption" sx={{ fontWeight: 800, lineHeight: 1.1 }}>
                      {dt.getDate()}{(dt.getDate() === 1 || i === 0) && <span style={{ fontWeight: 500 }}> {dt.toLocaleDateString(LOCALE, { month: 'short' })}</span>}
                    </Typography>
                    {open > 0 && <Box sx={{ fontSize: 10, fontWeight: 700, color: GREEN, lineHeight: 1.1 }}>{open} {t('free')}</Box>}
                    {blocked && <Box sx={{ fontSize: 10, fontWeight: 700, color: RED, lineHeight: 1.1 }}>{t('Away')}</Box>}
                    {!blocked && d.events.length > 0 && <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: GOLD }} />}
                  </Box>
                );
              })}
            </Box>
            <Box sx={{ display: 'flex', gap: 2, mt: 1.5, flexWrap: 'wrap' }}>
              <Typography variant="caption" sx={{ color: GREEN, fontWeight: 700 }}>● {t('Free call slots')}</Typography>
              <Typography variant="caption" sx={{ color: RED, fontWeight: 700 }}>● {t('Away (session or travel)')}</Typography>
              <Typography variant="caption" sx={{ color: '#8A6100', fontWeight: 700 }}>● {t('Public event')}</Typography>
            </Box>
          </CardContent></Card>
        </Grid>

        <Grid item xs={12} md={5}>
          <Card><CardContent>
            <Typography variant="h6" sx={{ fontWeight: 800 }}>{dayLabel(sel.date, { weekday: 'long', day: 'numeric', month: 'long' })}</Typography>
            {sel.events.map(e => (
              <Box key={e.id} sx={{ mt: 1.25, p: 1.25, borderRadius: 1.5, bgcolor: e.blocks_calls ? '#FDECEE' : '#FFF4CC', display: 'flex', gap: 1 }}>
                <Event sx={{ color: e.blocks_calls ? RED : '#8A6100', mt: 0.25 }} fontSize="small" />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>{pick(e, 'title')}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {e.start_time ? `${e.start_time}–${e.end_time || ''}` : t('All day')}{e.location ? ` · ${t(e.location)}` : ''}
                    {e.blocks_calls ? ` · ${t('No calls this day')}` : ''}
                  </Typography>
                </Box>
                {cal.can_edit && <IconButton size="small" onClick={() => removeEvent(e)}><Delete fontSize="small" /></IconButton>}
              </Box>
            ))}
            <Divider sx={{ my: 1.5 }} />
            <Typography variant="body2" sx={{ fontWeight: 700, mb: 1 }}>{t('Call slots')}</Typography>
            {sel.slots.length === 0 ? (
              <Typography variant="body2" color="text.secondary">{t('No call hours on this day.')}</Typography>
            ) : (
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 1 }}>
                {sel.slots.map(s => (
                  <Button key={s.start} size="small" variant={s.status === 'open' ? 'outlined' : 'text'}
                    disabled={s.status !== 'open' || !cal.can_book}
                    onClick={() => setBook({ date: sel.date, ...s })}
                    sx={{ flexDirection: 'column', py: 0.75, borderColor: GREEN, color: GREEN, lineHeight: 1.2 }}>
                    <span>{s.start}</span>
                    <span style={{ fontSize: 10, fontWeight: 500 }}>{s.status === 'open' ? t('Free') : s.status === 'booked' ? t('Booked') : t('Closed')}</span>
                  </Button>
                ))}
              </Box>
            )}
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
              {t('Calls are for serious issues. For a routine service request, file a grievance instead.')}
            </Typography>
          </CardContent></Card>
        </Grid>
      </Grid>

      {book && <BookDialog rep={rep} slot={book} onClose={() => setBook(null)}
        onDone={() => { setBook(null); setMsg({ type: 'success', text: t('Request sent. You will get a message when it is confirmed.') }); load(true); onBooked && onBooked(); }} />}
      {addOpen && <EventDialog repId={rep.id} defaultDate={sel.date} onClose={() => setAddOpen(false)} onDone={() => { setAddOpen(false); load(true); }} />}
    </Box>
  );
}

function BookDialog({ rep, slot, onClose, onDone }) {
  const { user } = useAuth();
  const [cats, setCats] = useState([]);
  const [f, setF] = useState({ category: '', subject: '', description: '', mode: 'phone', phone: user?.phone || '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { getCallCategories().then(r => setCats(r.data)); }, []);
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const ok = f.category && f.subject.trim().length >= 5 && f.description.trim().length >= 30 && (f.mode === 'video' || f.phone.trim().length >= 10);

  const submit = async () => {
    setBusy(true); setErr('');
    try { await bookRepCall(rep.id, { ...f, date: slot.date, start_time: slot.start }); onDone(); }
    catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 800 }}>{t('Book a call')}</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        <Alert severity="info" icon={<CalendarMonth />}>
          {pick(rep, 'name')} · {dayLabel(slot.date, { weekday: 'long', day: 'numeric', month: 'long' })} · {slot.start}–{slot.end}
        </Alert>
        {err && <Alert severity="error">{err}</Alert>}
        <TextField select label={t('Kind of issue *')} value={f.category} onChange={set('category')} fullWidth>
          {cats.map(c => <MenuItem key={c.name} value={c.name}>{pick(c, 'name')}</MenuItem>)}
        </TextField>
        <TextField label={t('Subject *')} value={f.subject} onChange={set('subject')} fullWidth inputProps={{ maxLength: 120 }} />
        <TextField label={t('Describe the issue *')} value={f.description} onChange={set('description')} fullWidth multiline minRows={4}
          helperText={`${t('At least 30 characters. Say what happened, since when, and who you have already contacted.')} (${f.description.trim().length})`} />
        <ToggleButtonGroup exclusive value={f.mode} onChange={(e, v) => v && setF(x => ({ ...x, mode: v }))} fullWidth size="small">
          <ToggleButton value="phone"><Phone fontSize="small" sx={{ mr: 0.75 }} />{t('Phone call')}</ToggleButton>
          <ToggleButton value="video"><Videocam fontSize="small" sx={{ mr: 0.75 }} />{t('Video call')}</ToggleButton>
        </ToggleButtonGroup>
        {f.mode === 'phone'
          ? <TextField label={t('Phone number to call *')} value={f.phone} onChange={set('phone')} fullWidth inputProps={{ inputMode: 'tel' }} />
          : <Typography variant="caption" color="text.secondary">{t('When the call is confirmed you get a video link to join from your phone or computer.')}</Typography>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('Cancel')}</Button>
        <Button variant="contained" disabled={!ok || busy} onClick={submit}>{t('Send request')}</Button>
      </DialogActions>
    </Dialog>
  );
}

function EventDialog({ repId, defaultDate, onClose, onDone }) {
  const [f, setF] = useState({ date: defaultDate, title: '', start_time: '', end_time: '', location: '', blocks_calls: false });
  const [err, setErr] = useState('');
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const submit = async () => {
    try { await addRepEvent(repId, f); onDone(); } catch (e) { setErr(errText(e)); }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 800 }}>{t('Add calendar entry')}</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        {err && <Alert severity="error">{err}</Alert>}
        <TextField type="date" label={t('Date')} value={f.date} onChange={set('date')} InputLabelProps={{ shrink: true }} />
        <TextField label={t('Title *')} value={f.title} onChange={set('title')} />
        <Box sx={{ display: 'flex', gap: 1 }}>
          <TextField type="time" label={t('From')} value={f.start_time} onChange={set('start_time')} InputLabelProps={{ shrink: true }} fullWidth />
          <TextField type="time" label={t('To')} value={f.end_time} onChange={set('end_time')} InputLabelProps={{ shrink: true }} fullWidth />
        </Box>
        <TextField label={t('Place')} value={f.location} onChange={set('location')}
          InputProps={{ startAdornment: <Place fontSize="small" sx={{ mr: 0.5, color: 'text.secondary' }} /> }} />
        <FormControlLabel control={<Checkbox checked={f.blocks_calls} onChange={e => setF(x => ({ ...x, blocks_calls: e.target.checked }))} />}
          label={t('Away all day (no calls)')} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('Cancel')}</Button>
        <Button variant="contained" disabled={!f.title.trim() || !f.date} onClick={submit}>{t('Save')}</Button>
      </DialogActions>
    </Dialog>
  );
}
