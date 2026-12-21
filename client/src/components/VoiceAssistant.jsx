import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Fab, Paper, Typography, IconButton, TextField, Chip, Button, Tooltip, ToggleButtonGroup, ToggleButton, Zoom } from '@mui/material';
import { Mic, MicNone, Close, Send, VolumeUp, VolumeOff, SupportAgent, ArrowForward } from '@mui/icons-material';
import api from '../api';
import { LANG } from '../i18n';

const GOLD = '#F5B800';
const NAVY = '#141414';
const RED = '#C8102E';

// UI text for the assistant in its own language (it can differ from the app language)
const TXT = {
  en: {
    title: 'Voice assistant', hello: 'Namaskara! Tap the mic and ask me in English or Kannada.',
    listening: 'Listening…', placeholder: 'Type or tap the mic', noMic: 'Voice input is not supported in this browser. Use Chrome, or type your question.',
    noVoice: 'This device has no Kannada voice installed, so replies are shown as text.', micDenied: 'Microphone access was blocked. Allow it in the browser to speak.',
    tries: ['Status of my application', 'Who is my MLA?', 'Book a call with my MP', 'Documents for income certificate', 'Projects in my area'],
  },
  kn: {
    title: 'ಧ್ವನಿ ಸಹಾಯಕ', hello: 'ನಮಸ್ಕಾರ! ಮೈಕ್ ಒತ್ತಿ ಕನ್ನಡ ಅಥವಾ ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ಕೇಳಿ.',
    listening: 'ಕೇಳಿಸಿಕೊಳ್ಳುತ್ತಿದ್ದೇನೆ…', placeholder: 'ಟೈಪ್ ಮಾಡಿ ಅಥವಾ ಮೈಕ್ ಒತ್ತಿ', noMic: 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಇನ್‌ಪುಟ್ ಇಲ್ಲ. Chrome ಬಳಸಿ ಅಥವಾ ಪ್ರಶ್ನೆ ಟೈಪ್ ಮಾಡಿ.',
    noVoice: 'ಈ ಸಾಧನದಲ್ಲಿ ಕನ್ನಡ ಧ್ವನಿ ಇಲ್ಲ, ಹಾಗಾಗಿ ಉತ್ತರ ಪಠ್ಯವಾಗಿ ತೋರಿಸಲಾಗುತ್ತದೆ.', micDenied: 'ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ. ಮಾತನಾಡಲು ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಅನುಮತಿಸಿ.',
    tries: ['ನನ್ನ ಅರ್ಜಿಯ ಸ್ಥಿತಿ ಏನು', 'ನನ್ನ ಶಾಸಕರು ಯಾರು', 'ಸಂಸದರಿಗೆ ಕರೆ ಕಾಯ್ದಿರಿಸು', 'ಆದಾಯ ಪ್ರಮಾಣಪತ್ರಕ್ಕೆ ಯಾವ ದಾಖಲೆ ಬೇಕು', 'ನನ್ನ ಪ್ರದೇಶದ ಯೋಜನೆಗಳು'],
  },
};

const Recognition = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);

function pickVoice(lang) {
  const voices = window.speechSynthesis?.getVoices() || [];
  const code = lang === 'kn' ? 'kn' : 'en';
  return voices.find(v => v.lang === (code === 'kn' ? 'kn-IN' : 'en-IN'))
    || voices.find(v => v.lang.toLowerCase().startsWith(code))
    || null;
}

export default function VoiceAssistant() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState(LANG === 'kn' ? 'kn' : 'en');
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [muted, setMuted] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const recRef = useRef(null);
  const endRef = useRef(null);
  const T = TXT[lang];

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, interim]);
  // Voices load asynchronously in Chrome
  useEffect(() => { window.speechSynthesis?.getVoices(); }, []);
  useEffect(() => () => { recRef.current?.abort?.(); window.speechSynthesis?.cancel(); }, []);

  const speak = (reply, replyLang) => {
    if (muted || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const voice = pickVoice(replyLang);
    if (replyLang === 'kn' && (!voice || !voice.lang.toLowerCase().startsWith('kn'))) { setNote(TXT.kn.noVoice); return; }
    const u = new SpeechSynthesisUtterance(reply);
    u.lang = replyLang === 'kn' ? 'kn-IN' : 'en-IN';
    if (voice) u.voice = voice;
    u.rate = 0.95;
    window.speechSynthesis.speak(u);
  };

  const ask = async (q) => {
    const question = q.trim();
    if (!question) return;
    setText(''); setInterim('');
    setMsgs(m => [...m, { from: 'me', text: question }]);
    setBusy(true);
    try {
      const { data } = await api.post('/assistant', { text: question, lang });
      setMsgs(m => [...m, { from: 'bot', text: data.reply, action: data.action }]);
      speak(data.reply, data.lang);
      if (data.action?.go) setTimeout(() => navigate(data.action.path), 600);
    } catch (e) {
      setMsgs(m => [...m, { from: 'bot', text: e.response?.data?.error || (lang === 'kn' ? 'ಏನೋ ತಪ್ಪಾಗಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.' : 'Something went wrong. Try again.') }]);
    } finally { setBusy(false); }
  };

  const toggleMic = () => {
    if (!Recognition) { setNote(T.noMic); return; }
    if (listening) { recRef.current?.stop(); return; }
    window.speechSynthesis?.cancel();
    const rec = new Recognition();
    rec.lang = lang === 'kn' ? 'kn-IN' : 'en-IN';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let finalText = '';
    rec.onresult = (e) => {
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
        else live += e.results[i][0].transcript;
      }
      setInterim(finalText + live);
    };
    rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setNote(T.micDenied); };
    rec.onend = () => { setListening(false); if (finalText.trim()) ask(finalText); else setInterim(''); };
    recRef.current = rec;
    setNote('');
    setListening(true);
    rec.start();
  };

  return (
    <>
      <Zoom in={!open}>
        <Fab aria-label={T.title} onClick={() => setOpen(true)}
          sx={{ position: 'fixed', right: { xs: 16, md: 24 }, bottom: { xs: 16, md: 24 }, zIndex: 1300, bgcolor: NAVY, color: GOLD,
            border: `2px solid ${GOLD}`, '&:hover': { bgcolor: '#2B2B2B' } }}>
          <Mic />
        </Fab>
      </Zoom>

      {open && (
        <Paper elevation={12} sx={{
          position: 'fixed', zIndex: 1300, display: 'flex', flexDirection: 'column', overflow: 'hidden',
          right: { xs: 0, sm: 24 }, bottom: { xs: 0, sm: 24 }, left: { xs: 0, sm: 'auto' },
          width: { xs: '100%', sm: 380 }, height: { xs: '78dvh', sm: 560 }, borderRadius: { xs: '16px 16px 0 0', sm: 3 },
        }}>
          {/* Header */}
          <Box sx={{ bgcolor: NAVY, color: 'white', px: 1.5, py: 1, display: 'flex', alignItems: 'center', gap: 1,
            borderBottom: '3px solid', borderImage: `linear-gradient(90deg, ${GOLD} 50%, ${RED} 50%) 1` }}>
            <SupportAgent sx={{ color: GOLD }} />
            <Typography sx={{ fontWeight: 800, flex: 1 }}>{T.title}</Typography>
            <ToggleButtonGroup exclusive size="small" value={lang} onChange={(e, v) => { if (v) { setLang(v); setNote(''); } }}
              sx={{ bgcolor: 'white', '& .MuiToggleButton-root': { py: 0.25, px: 1, fontSize: 12, fontWeight: 700 } }}>
              <ToggleButton value="kn">ಕನ್ನಡ</ToggleButton>
              <ToggleButton value="en">EN</ToggleButton>
            </ToggleButtonGroup>
            <Tooltip title={muted ? 'Unmute' : 'Mute'}>
              <IconButton size="small" onClick={() => { setMuted(m => !m); window.speechSynthesis?.cancel(); }} sx={{ color: 'white' }}>
                {muted ? <VolumeOff fontSize="small" /> : <VolumeUp fontSize="small" />}
              </IconButton>
            </Tooltip>
            <IconButton size="small" onClick={() => { setOpen(false); recRef.current?.abort?.(); window.speechSynthesis?.cancel(); }} sx={{ color: 'white' }}>
              <Close fontSize="small" />
            </IconButton>
          </Box>

          {/* Conversation */}
          <Box sx={{ flex: 1, overflowY: 'auto', p: 1.5, bgcolor: '#FCFAF5', display: 'flex', flexDirection: 'column', gap: 1 }}>
            <Bubble from="bot" text={T.hello} />
            {msgs.length === 0 && (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                {T.tries.map(q => <Chip key={q} label={q} size="small" variant="outlined" onClick={() => ask(q)} sx={{ bgcolor: 'white' }} />)}
              </Box>
            )}
            {msgs.map((m, i) => (
              <Bubble key={i} from={m.from} text={m.text}
                action={m.action && <Button size="small" endIcon={<ArrowForward />} onClick={() => navigate(m.action.path)} sx={{ mt: 0.5, fontWeight: 700 }}>{m.action.label}</Button>} />
            ))}
            {(listening || interim) && <Bubble from="me" text={interim || T.listening} faded />}
            {busy && <Bubble from="bot" text="…" faded />}
            <div ref={endRef} />
          </Box>

          {note && <Typography variant="caption" sx={{ px: 1.5, py: 0.75, bgcolor: '#FFF4CC', color: '#8A6100' }}>{note}</Typography>}

          {/* Input */}
          <Box component="form" onSubmit={e => { e.preventDefault(); ask(text); }}
            sx={{ p: 1, display: 'flex', gap: 1, alignItems: 'center', borderTop: '1px solid #E8E1D2', bgcolor: 'white' }}>
            <TextField size="small" fullWidth placeholder={T.placeholder} value={text} onChange={e => setText(e.target.value)} />
            {text.trim()
              ? <IconButton type="submit" sx={{ bgcolor: GOLD, '&:hover': { bgcolor: '#FFD54A' } }}><Send /></IconButton>
              : (
                <IconButton onClick={toggleMic} aria-label="mic"
                  sx={{ bgcolor: listening ? RED : NAVY, color: listening ? 'white' : GOLD, width: 48, height: 48,
                    animation: listening ? 'pk-pulse 1.2s infinite' : 'none', '&:hover': { bgcolor: listening ? RED : '#2B2B2B' },
                    '@keyframes pk-pulse': { '0%': { boxShadow: '0 0 0 0 rgba(200,16,46,.6)' }, '100%': { boxShadow: '0 0 0 14px rgba(200,16,46,0)' } } }}>
                  {listening ? <MicNone /> : <Mic />}
                </IconButton>
              )}
          </Box>
        </Paper>
      )}
    </>
  );
}

function Bubble({ from, text, action, faded }) {
  const me = from === 'me';
  return (
    <Box sx={{ alignSelf: me ? 'flex-end' : 'flex-start', maxWidth: '85%', opacity: faded ? 0.6 : 1 }}>
      <Box sx={{ px: 1.5, py: 1, borderRadius: 2, bgcolor: me ? NAVY : 'white', color: me ? 'white' : NAVY,
        border: me ? 'none' : '1px solid #E8E1D2', borderBottomRightRadius: me ? 4 : 16, borderBottomLeftRadius: me ? 16 : 4 }}>
        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{text}</Typography>
      </Box>
      {action}
    </Box>
  );
}
