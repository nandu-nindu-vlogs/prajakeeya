import React, { useState } from 'react';
import {
  Box, Card, CardContent, TextField, Button, Typography, Alert,
  Divider, Stack, CircularProgress, InputAdornment, IconButton, alpha, Grid
} from '@mui/material';
import { Visibility, VisibilityOff, Shield, Groups, Login as LoginIcon } from '@mui/icons-material';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LangToggle from '../components/LangToggle';

import { t } from '../i18n';
const NAVY = '#141414';
const GOLD = '#F5B800';

const DEMO_ACCOUNTS = [
  { role: 'Citizen',    roleKn: 'ನಾಗರಿಕ',        email: 'citizen1@gmail.com',       password: 'citizen123',    color: '#2E7D32', desc: t("Apply, track & query projects") },
  { role: 'Officer',    roleKn: 'ಅಧಿಕಾರಿ',         email: 'officer1@prajakeeya.gov',  password: 'officer123',    color: '#C8102E', desc: t("Approve files & manage welfare") },
  { role: 'Admin',      roleKn: 'ನಿರ್ವಾಹಕ',         email: 'admin@prajakeeya.gov',     password: 'admin123',      color: GOLD,      desc: t("Full system access & tenders") },
  { role: 'Auditor',    roleKn: 'ಲೆಕ್ಕ ಪರಿಶೀಲಕ',    email: 'auditor@prajakeeya.gov',   password: 'auditor123',    color: '#A52A2A', desc: t("Analytics, ledger & fraud") },
  { role: 'Contractor', roleKn: 'ಗುತ್ತಿಗೆದಾರ',       email: 'contractor1@gmail.com',    password: 'contractor123', color: '#EF4444', desc: t("Bid on tenders & manage projects") },
  { role: 'MLA',        roleKn: 'ಶಾಸಕ',            email: 'mla.jayanagar@prajakeeya.gov', password: 'rep123',    color: '#FFD54A', desc: t("Answer citizens' call requests") },
];

const inputSx = {
  '& .MuiOutlinedInput-root': {
    color: 'white',
    '& fieldset': { borderColor: 'rgba(255,255,255,0.2)' },
    '&:hover fieldset': { borderColor: 'rgba(255,255,255,0.4)' },
    '&.Mui-focused fieldset': { borderColor: GOLD },
  },
  '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.6)' },
  '& .MuiInputLabel-root.Mui-focused': { color: GOLD },
};

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    try { await login(email, password); navigate('/dashboard'); }
    catch (err) { setError(err.response?.data?.error || 'Login failed. Check your credentials.'); }
    finally { setLoading(false); }
  };

  const quickLogin = async (acc) => {
    setLoading(true); setError('');
    try { await login(acc.email, acc.password); navigate('/dashboard'); }
    catch (err) { setError(err.response?.data?.error || 'Quick login failed'); }
    finally { setLoading(false); }
  };

  return (
    <Box sx={{
      minHeight: '100vh',
      background: `linear-gradient(135deg, #000 0%, #141414 55%, #2a0a0e 100%)`,
      display: 'flex', alignItems: { xs: 'flex-start', sm: 'center' }, justifyContent: 'center',
      px: 2, pt: { xs: 8, sm: 4 }, pb: 4,
    }}>
      <Box sx={{ position: 'fixed', inset: 0, opacity: 0.03, backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '32px 32px' }} />

      <Box sx={{ position: 'fixed', top: 16, right: 16, zIndex: 2, bgcolor: 'white', borderRadius: 2 }}><LangToggle sx={{ ml: 0 }} /></Box>
      <Box sx={{ width: '100%', maxWidth: 480, position: 'relative', zIndex: 1 }}>
        {/* Header */}
        <Box sx={{ textAlign: 'center', mb: { xs: 2, sm: 4 } }}>
          <Box component="img" src="/logo-wordmark.jpg" alt="ಪ್ರಜಾಕೀಯ" sx={{ width: '100%', maxWidth: { xs: 220, sm: 360 }, borderRadius: 2, display: 'block', mx: 'auto', mb: 1 }} />
          <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.55)', mt: 0.5 }}>{t("Zero-Corruption Digital Governance")}</Typography>
        </Box>

        <Card elevation={0} sx={{ borderRadius: 4, border: '1px solid rgba(255,255,255,0.08)', bgcolor: 'rgba(255,255,255,0.04)', backdropFilter: 'blur(20px)' }}>
          <CardContent sx={{ p: { xs: 2.5, sm: 4 } }}>
            <Typography variant="h6" sx={{ color: 'white', fontWeight: 700, mb: 3 }}>{t("Sign in to your account")}</Typography>
            {error && <Alert severity="error" sx={{ mb: 3, borderRadius: 2 }}>{error}</Alert>}

            <form onSubmit={handleSubmit}>
              <Stack spacing={2.5}>
                <TextField label={t("Email Address")} type="email" value={email} onChange={e => setEmail(e.target.value)} required fullWidth sx={inputSx} />
                <TextField label={t("Password")} type={showPwd ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} required fullWidth sx={inputSx}
                  InputProps={{ endAdornment: <InputAdornment position="end"><IconButton onClick={() => setShowPwd(!showPwd)} sx={{ color: 'rgba(255,255,255,0.4)' }}>{showPwd ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}</IconButton></InputAdornment> }} />
                <Button type="submit" variant="contained" size="large" fullWidth disabled={loading}
                  startIcon={loading ? <CircularProgress size={18} color="inherit" /> : <LoginIcon />}
                  sx={{ background: `linear-gradient(135deg, #FFD54A, ${GOLD})`, color: '#000', fontWeight: 700, py: 1.5, fontSize: 15 }}>
                  {loading ? t("Signing in...") : t("Sign In")}
                </Button>
              </Stack>
            </form>

            <Divider sx={{ my: 3, borderColor: 'rgba(255,255,255,0.1)' }}>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.4)' }}>{t("Quick Demo Access")}</Typography>
            </Divider>

            <Grid container spacing={1}>
              {DEMO_ACCOUNTS.map(acc => (
                <Grid item xs={12} key={acc.role}>
                  <Button onClick={() => quickLogin(acc)} disabled={loading} fullWidth variant="outlined"
                    sx={{ borderColor: alpha(acc.color, 0.3), justifyContent: 'flex-start', px: 2, py: 1, borderRadius: 2, textAlign: 'left',
                      '&:hover': { borderColor: acc.color, bgcolor: alpha(acc.color, 0.08) } }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, width: '100%' }}>
                      <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: acc.color, flexShrink: 0 }} />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: acc.color, lineHeight: 1.2 }}>
                          {acc.role} · {acc.roleKn}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.35)', fontSize: 10.5, display: 'block' }}>
                          {acc.desc}
                        </Typography>
                      </Box>
                      <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.25)', fontSize: 10, flexShrink: 0, display: { xs: 'none', sm: 'block' } }}>
                        {acc.email}
                      </Typography>
                    </Box>
                  </Button>
                </Grid>
              ))}
            </Grid>

            <Button fullWidth variant="outlined" startIcon={<Groups />} onClick={() => navigate('/roles')}
              sx={{ mt: 2.5, color: GOLD, borderColor: alpha(GOLD, 0.5), fontWeight: 700, '&:hover': { borderColor: GOLD, bgcolor: alpha(GOLD, 0.08) } }}>
              {t("Roles and responsibilities")}
            </Button>

            <Box sx={{ mt: 3, textAlign: 'center' }}>
              <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.4)' }}>
               {t("New citizen?")}{' '}
                <Link to="/register" style={{ color: GOLD, textDecoration: 'none', fontWeight: 600 }}>{t("Register here")}</Link>
              </Typography>
              <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.4)', mt: 1 }}>
                <Link to="/public" style={{ color: GOLD, textDecoration: 'none', fontWeight: 600 }}>{t("View public records without signing in")}</Link>
                {' · '}
                <Link to="/whistleblower" style={{ color: GOLD, textDecoration: 'none', fontWeight: 600 }}>{t("Report corruption anonymously")}</Link>
              </Typography>
            </Box>
          </CardContent>
        </Card>

        <Typography variant="caption" sx={{ display: 'block', textAlign: 'center', mt: 3, color: 'rgba(255,255,255,0.25)' }}>
         {t("Secured by SHA-256 blockchain · Government of Karnataka")}
        </Typography>
      </Box>
    </Box>
  );
}
