import React, { useEffect, useState } from 'react';
import {
  Box, Card, CardContent, TextField, Button, Typography, Alert, Stack,
  CircularProgress, MenuItem, Select, FormControl, InputLabel, Collapse, alpha
} from '@mui/material';
import { Shield, PersonAdd } from '@mui/icons-material';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { register } from '../api';
import { loadConstituencies } from '../hooks/useArea';

import { t, pick } from '../i18n';
const NAVY = '#141414';
const GOLD = '#F5B800';

const inputSx = {
  '& .MuiOutlinedInput-root': {
    color: 'white',
    '& fieldset': { borderColor: 'rgba(255,255,255,0.2)' },
    '&:hover fieldset': { borderColor: 'rgba(255,255,255,0.4)' },
    '&.Mui-focused fieldset': { borderColor: GOLD },
  },
  '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.6)' },
  '& .MuiInputLabel-root.Mui-focused': { color: GOLD },
  '& .MuiSelect-icon': { color: 'rgba(255,255,255,0.4)' },
};

export default function Register() {
  const [form, setForm] = useState({
    name: '', email: '', password: '', aadhaar_id: '', role: 'citizen', mla_ac_id: '', mp_pc_id: '', phone: '',
    company_name: '', contractor_type: 'Civil', license_no: '', gst_no: '', pan_no: '',
    experience_years: '', address: '', specialization: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const { loginUser } = useAuth();
  const [cons, setCons] = useState({ assembly: [], parliamentary: [] });
  useEffect(() => { loadConstituencies().then(setCons); }, []);
  // Each assembly constituency lies inside one Lok Sabha constituency, so pick the MP area for the user
  const setMla = (e) => {
    const ac = cons.assembly.find(a => a.id === e.target.value);
    setForm(f => ({ ...f, mla_ac_id: e.target.value, mp_pc_id: ac?.parent_id || f.mp_pc_id }));
  };
  const navigate = useNavigate();

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      const res = await register(form);
      const { token, user } = res.data;
      loginUser(token, user);
      navigate(user.role === 'contractor' ? '/contractor' : '/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || 'Registration failed');
    } finally { setLoading(false); }
  };

  const isContractor = form.role === 'contractor';

  return (
    <Box sx={{
      minHeight: '100vh',
      background: `linear-gradient(135deg, ${NAVY} 0%, #2B2B2B 50%, #1F1F1F 100%)`,
      display: 'flex', alignItems: 'center', justifyContent: 'center', px: 2, py: 4,
    }}>
      <Box sx={{ width: '100%', maxWidth: 520, position: 'relative', zIndex: 1 }}>
        <Box sx={{ textAlign: 'center', mb: 4 }}>
          <Box sx={{ display:'inline-flex', alignItems:'center', justifyContent:'center', width:64, height:64, borderRadius:3, background:`linear-gradient(135deg, ${GOLD}, #D97706)`, mb:2 }}>
            <Shield sx={{ color: NAVY, fontSize: 32 }} />
          </Box>
          <Typography variant="h4" sx={{ color:'white', fontWeight:800 }}>{t("Prajakeeya")}</Typography>
          <Typography variant="body2" sx={{ color:'rgba(255,255,255,0.5)', mt:0.5 }}>{t("Create your account")}</Typography>
        </Box>

        <Card elevation={0} sx={{ borderRadius:4, border:'1px solid rgba(255,255,255,0.08)', bgcolor:'rgba(255,255,255,0.04)', backdropFilter:'blur(20px)' }}>
          <CardContent sx={{ p:4 }}>
            <Typography variant="h6" sx={{ color:'white', fontWeight:700, mb:3 }}>{t("Register")}</Typography>
            {error && <Alert severity="error" sx={{ mb:3, borderRadius:2 }}>{error}</Alert>}

            <form onSubmit={handleSubmit}>
              <Stack spacing={2.5}>
                <TextField label={t("Full Name *")} value={form.name} onChange={set('name')} required InputLabelProps={{ required: false }} fullWidth sx={inputSx} />
                <TextField label={t("Email Address *")} type="email" value={form.email} onChange={set('email')} required InputLabelProps={{ required: false }} fullWidth sx={inputSx} />
                <TextField label={t("Password *")} type="password" value={form.password} onChange={set('password')} required InputLabelProps={{ required: false }} fullWidth sx={inputSx} />
                <TextField label={t("Aadhaar ID (optional)")} value={form.aadhaar_id} onChange={set('aadhaar_id')} fullWidth sx={inputSx}
                  placeholder={t("XXXX-XXXX-XXXX")} helperText={<span style={{ color:'rgba(255,255,255,0.35)' }}>{t("Required for scheme benefits")}</span>} />

                <FormControl fullWidth sx={inputSx}>
                  <InputLabel>{t("Register As")}</InputLabel>
                  <Select value={form.role} onChange={set('role')} label={t("Register As")}
                    sx={{ color:'white', '& .MuiOutlinedInput-notchedOutline': { borderColor:'rgba(255,255,255,0.2)' } }}>
                    <MenuItem value="citizen">{t("Citizen (ನಾಗರಿಕ) — Apply for services, track applications")}</MenuItem>
                    <MenuItem value="contractor">{t("Contractor (ಗುತ್ತಿಗೆದಾರ) — Bid on government tenders")}</MenuItem>
                  </Select>
                </FormControl>

                {!isContractor && (<>
                  <TextField select label={t("MLA constituency (Assembly)")} value={form.mla_ac_id} onChange={setMla} required fullWidth sx={inputSx}
                    SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 360 } } } }}>
                    {cons.assembly.map(a => <MenuItem key={a.id} value={a.id}>{pick(a, 'name')}</MenuItem>)}
                  </TextField>
                  <TextField select label={t("MP constituency (Lok Sabha)")} value={form.mp_pc_id} onChange={set('mp_pc_id')} required fullWidth sx={inputSx}
                    helperText={<span style={{ color:'rgba(255,255,255,0.35)' }}>{t("Filled in from your MLA constituency. Change it if it is wrong.")}</span>}>
                    {cons.parliamentary.map(p => <MenuItem key={p.id} value={p.id}>{pick(p, 'name')}</MenuItem>)}
                  </TextField>
                  <TextField label={t("Mobile number (optional)")} value={form.phone} onChange={set('phone')} fullWidth sx={inputSx}
                    inputProps={{ inputMode: 'tel' }}
                    helperText={<span style={{ color:'rgba(255,255,255,0.35)' }}>{t("Used when you book a call with your MLA or MP")}</span>} />
                </>)}

                {/* Contractor-specific fields */}
                <Collapse in={isContractor}>
                  <Stack spacing={2}>
                    <Alert severity="info" sx={{ fontSize: 12 }}>
                     {t("Contractor accounts require admin verification before bidding on tenders.")}
                    </Alert>
                    <TextField label={t("Company Name *")} value={form.company_name} onChange={set('company_name')} fullWidth sx={inputSx} required={isContractor} />
                    <FormControl fullWidth sx={inputSx}>
                      <InputLabel>{t("Contractor Type")}</InputLabel>
                      <Select value={form.contractor_type} onChange={set('contractor_type')} label={t("Contractor Type")}
                        sx={{ color:'white', '& .MuiOutlinedInput-notchedOutline': { borderColor:'rgba(255,255,255,0.2)' } }}>
                        {['Civil','Electrical','Mechanical','Hydraulic','IT & Technology','General','Environmental'].map(t => (
                          <MenuItem key={t} value={t}>{t}</MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                    <TextField label={t("License Number")} value={form.license_no} onChange={set('license_no')} fullWidth sx={inputSx} />
                    <TextField label={t("GST Number")} value={form.gst_no} onChange={set('gst_no')} fullWidth sx={inputSx} />
                    <TextField label={t("PAN Number")} value={form.pan_no} onChange={set('pan_no')} fullWidth sx={inputSx} />
                    <TextField label={t("Experience (Years)")} type="number" value={form.experience_years} onChange={set('experience_years')} fullWidth sx={inputSx} />
                    <TextField label={t("Registered Address")} value={form.address} onChange={set('address')} fullWidth sx={inputSx} />
                    <TextField label={t("Specialization")} value={form.specialization} onChange={set('specialization')} fullWidth sx={inputSx}
                      placeholder={t("e.g., Road Construction, Government Buildings…")} />
                  </Stack>
                </Collapse>

                <Button type="submit" variant="contained" size="large" fullWidth disabled={loading}
                  startIcon={loading ? <CircularProgress size={18} color="inherit" /> : <PersonAdd />}
                  sx={{ background:`linear-gradient(135deg, ${GOLD}, #D97706)`, color:NAVY, fontWeight:700, py:1.5 }}>
                  {loading ? t("Registering…") : isContractor ? t("Register as Contractor") : t("Register as Citizen")}
                </Button>
              </Stack>
            </form>

            <Box sx={{ mt:3, textAlign:'center' }}>
              <Typography variant="body2" sx={{ color:'rgba(255,255,255,0.4)' }}>
               {t("Already have an account?")}{' '}
                <Link to="/login" style={{ color:GOLD, textDecoration:'none', fontWeight:600 }}>{t("Sign in")}</Link>
              </Typography>
            </Box>
          </CardContent>
        </Card>
      </Box>
    </Box>
  );
}
