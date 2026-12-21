import React, { useEffect, useState } from 'react';
import { Box, Card, CardContent, Typography, Grid, Chip, Button, TextField, Stack, Divider } from '@mui/material';
import { MenuBook, Schedule, CurrencyRupee, Person, Description } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { getServices } from '../api';
import { useAuth } from '../context/AuthContext';
import { PageHeader, inr, NAVY } from '../components/Ui';
import { t, pick, isKn } from '../i18n';

const slaText = (h) => (h % 24 === 0 ? `${h / 24} ${t('days')}` : `${h} ${t('hours')}`);

export default function CitizenCharter() {
  const [services, setServices] = useState([]);
  const [q, setQ] = useState('');
  const { user } = useAuth();
  const navigate = useNavigate();
  useEffect(() => { getServices().then(r => setServices(r.data)); }, []);

  const shown = services.filter(s => !q || (s.name + s.name_kn + s.dept_name).toLowerCase().includes(q.toLowerCase()));

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1200, mx: 'auto' }}>
      <PageHeader icon={<MenuBook />} title={t("Citizen Charter")}
        subtitle={t("Every service lists its documents, fee, time limit and the officer responsible — before you apply.")} />
      <TextField size="small" placeholder={t("Search services")} value={q} onChange={e => setQ(e.target.value)} sx={{ mb: 3, width: 320, maxWidth: '100%' }} />
      <Grid container spacing={2}>
        {shown.map(s => (
          <Grid item xs={12} md={6} key={s.id}>
            <Card sx={{ height: '100%' }}>
              <CardContent>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, mb: 1 }}>
                  <Box>
                    <Typography variant="h6" sx={{ fontWeight: 700, color: NAVY }}>{pick(s, 'name')}</Typography>
                    <Typography variant="caption" color="text.secondary">{pick(s, 'dept_name')} · {s.code}</Typography>
                  </Box>
                  <Chip size="small" label={s.fee ? inr(s.fee) : t('Free')} color={s.fee ? 'default' : 'success'} />
                </Box>
                <Typography variant="body2" sx={{ mb: 1.5 }}>{pick(s, 'description')}</Typography>
                <Stack direction="row" spacing={2} sx={{ mb: 1.5, flexWrap: 'wrap' }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}><Schedule fontSize="small" color="action" />
                    <Typography variant="body2"><b>{t('Time limit')}:</b> {slaText(s.sla_hours)}</Typography></Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}><CurrencyRupee fontSize="small" color="action" />
                    <Typography variant="body2"><b>{t('Delay compensation')}:</b> {inr(s.compensation_per_day)}/{t('day')} ({t('max')} {inr(s.max_compensation)})</Typography></Box>
                </Stack>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 1 }}><Person fontSize="small" color="action" />
                  <Typography variant="body2"><b>{t('Responsible')}:</b> {pick(s, 'owner_role')}</Typography></Box>
                <Divider sx={{ my: 1 }} />
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.5 }}><Description fontSize="small" color="action" />
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>{t('Documents needed')}</Typography></Box>
                <ul style={{ margin: 0, paddingLeft: 22 }}>
                  {(isKn && s.documents_kn.length ? s.documents_kn : s.documents).map(d => <li key={d}><Typography variant="body2">{d}</Typography></li>)}
                </ul>
                {user?.role === 'citizen' && (
                  <Button variant="contained" size="small" sx={{ mt: 2 }} onClick={() => navigate(`/submit?service=${s.id}`)}>{t("Apply for this service")}</Button>
                )}
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
    </Box>
  );
}
