import React from 'react';
import { Box, Card, CardContent, Typography, Grid, Chip, Button, Stack } from '@mui/material';
import { Groups, Person, RecordVoiceOver, Badge, AccountBalance, AdminPanelSettings, FactCheck, Engineering, CheckCircle, Block, Login as LoginIcon } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { PageHeader, NAVY } from '../components/Ui';
import { t, isKn } from '../i18n';

const GOLD = '#F5B800';
const RED = '#C8102E';

// Each role: what they do, and what the system stops them from doing.
const ROLES = [
  {
    icon: <Person />, color: '#1B5E20',
    en: { name: 'Citizen', login: 'citizen1@gmail.com / citizen123',
      does: ['Apply for services from the Citizen Charter and track every file', 'Get certificates instantly when eligible', 'File grievances and raise public queries or objections on projects', 'Appeal a rejection to a different officer, and rate the officer', 'Receive delay compensation when a file misses its time limit', 'Vote on ward budgets and confirm or dispute social audit lines', 'Book a phone or video call with their own MLA or MP about a serious issue'],
      limits: ['Sees only their own files and documents'] },
    kn: { name: 'ನಾಗರಿಕ',
      does: ['ನಾಗರಿಕ ಸನ್ನದಿನ ಸೇವೆಗಳಿಗೆ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ ಪ್ರತಿ ಕಡತವನ್ನು ಗಮನಿಸುವುದು', 'ಅರ್ಹರಾಗಿದ್ದರೆ ತಕ್ಷಣ ಪ್ರಮಾಣಪತ್ರ ಪಡೆಯುವುದು', 'ಕುಂದುಕೊರತೆ ಸಲ್ಲಿಸುವುದು ಮತ್ತು ಯೋಜನೆಗಳ ಬಗ್ಗೆ ಸಾರ್ವಜನಿಕ ಪ್ರಶ್ನೆ/ಆಕ್ಷೇಪಣೆ ಎತ್ತುವುದು', 'ತಿರಸ್ಕಾರದ ವಿರುದ್ಧ ಬೇರೆ ಅಧಿಕಾರಿಗೆ ಮೇಲ್ಮನವಿ ಮತ್ತು ಅಧಿಕಾರಿಗೆ ರೇಟಿಂಗ್ ನೀಡುವುದು', 'ಕಡತ ಸಮಯಮಿತಿ ಮೀರಿದರೆ ವಿಳಂಬ ಪರಿಹಾರ ಪಡೆಯುವುದು', 'ವಾರ್ಡ್ ಬಜೆಟ್‌ಗೆ ಮತ ನೀಡುವುದು ಮತ್ತು ಸಾಮಾಜಿಕ ಪರಿಶೋಧನೆಯ ಸಾಲುಗಳನ್ನು ದೃಢೀಕರಿಸುವುದು/ಆಕ್ಷೇಪಿಸುವುದು', 'ಗಂಭೀರ ಸಮಸ್ಯೆಯ ಬಗ್ಗೆ ತಮ್ಮ ಶಾಸಕ ಅಥವಾ ಸಂಸದರೊಂದಿಗೆ ಫೋನ್ ಅಥವಾ ವೀಡಿಯೊ ಕರೆ ಕಾಯ್ದಿರಿಸುವುದು'],
      limits: ['ತಮ್ಮ ಕಡತಗಳು ಮತ್ತು ದಾಖಲೆಗಳನ್ನು ಮಾತ್ರ ನೋಡಬಹುದು'] },
  },
  {
    icon: <Badge />, color: '#8A6100',
    en: { name: 'Officer', login: 'officer1@prajakeeya.gov / officer123',
      does: ['Review, approve or reject files in their queue within the time limit', 'Cite a rule from the fixed list for every rejection', 'Respond to grievances and verify beneficiaries', 'Inspect contractor proof of work before a milestone can be paid', 'Hand files to a substitute before going on leave'],
      limits: ['Late files move to a senior officer automatically', 'Delay penalty is recorded against the officer who held the file', 'Cannot decide an appeal on a file they rejected', 'Cannot inspect their own proof'] },
    kn: { name: 'ಅಧಿಕಾರಿ',
      does: ['ತಮ್ಮ ಸರದಿಯ ಕಡತಗಳನ್ನು ಸಮಯಮಿತಿಯೊಳಗೆ ಪರಿಶೀಲಿಸಿ ಅನುಮೋದಿಸುವುದು ಅಥವಾ ತಿರಸ್ಕರಿಸುವುದು', 'ಪ್ರತಿ ತಿರಸ್ಕಾರಕ್ಕೆ ನಿಗದಿತ ಪಟ್ಟಿಯಿಂದ ನಿಯಮ ಉಲ್ಲೇಖಿಸುವುದು', 'ಕುಂದುಕೊರತೆಗಳಿಗೆ ಉತ್ತರಿಸುವುದು ಮತ್ತು ಫಲಾನುಭವಿಗಳನ್ನು ಪರಿಶೀಲಿಸುವುದು', 'ಹಂತದ ಪಾವತಿಗೆ ಮೊದಲು ಗುತ್ತಿಗೆದಾರರ ಕಾಮಗಾರಿ ಪುರಾವೆ ತಪಾಸಿಸುವುದು', 'ರಜೆಗೆ ಮೊದಲು ಕಡತಗಳನ್ನು ಬದಲಿ ಅಧಿಕಾರಿಗೆ ಹಸ್ತಾಂತರಿಸುವುದು'],
      limits: ['ತಡವಾದ ಕಡತಗಳು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಹಿರಿಯ ಅಧಿಕಾರಿಗೆ ಹೋಗುತ್ತವೆ', 'ವಿಳಂಬ ದಂಡ ಕಡತ ಹಿಡಿದಿದ್ದ ಅಧಿಕಾರಿಯ ಮೇಲೆ ದಾಖಲಾಗುತ್ತದೆ', 'ತಾವು ತಿರಸ್ಕರಿಸಿದ ಕಡತದ ಮೇಲ್ಮನವಿ ತೀರ್ಮಾನಿಸಲಾಗದು', 'ತಮ್ಮದೇ ಪುರಾವೆ ತಪಾಸಿಸಲಾಗದು'] },
  },
  {
    icon: <AccountBalance />, color: '#8B1A1A',
    en: { name: 'Department Head', login: 'head.revenue@prajakeeya.gov / officer123',
      does: ['Receives files that their officers and supervisors let run late', 'Decides appeals as an independent officer', 'Answers for the department on the public scorecard'],
      limits: ['Every action is written to the tamper-proof ledger'] },
    kn: { name: 'ಇಲಾಖಾ ಮುಖ್ಯಸ್ಥರು',
      does: ['ಅಧಿಕಾರಿಗಳು ಮತ್ತು ಮೇಲ್ವಿಚಾರಕರು ತಡಮಾಡಿದ ಕಡತಗಳನ್ನು ಪಡೆಯುವುದು', 'ಸ್ವತಂತ್ರ ಅಧಿಕಾರಿಯಾಗಿ ಮೇಲ್ಮನವಿಗಳನ್ನು ತೀರ್ಮಾನಿಸುವುದು', 'ಸಾರ್ವಜನಿಕ ಅಂಕಪಟ್ಟಿಯಲ್ಲಿ ಇಲಾಖೆಯ ಕಾರ್ಯಕ್ಷಮತೆಗೆ ಉತ್ತರದಾಯಿ'],
      limits: ['ಪ್ರತಿ ಕ್ರಮ ತಿದ್ದಲಾಗದ ಲೆಡ್ಜರ್‌ನಲ್ಲಿ ದಾಖಲಾಗುತ್ತದೆ'] },
  },
  {
    icon: <AdminPanelSettings />, color: NAVY,
    en: { name: 'Administrator', login: 'admin@prajakeeya.gov / admin123',
      does: ['Publish tenders and open sealed bids after the deadline', 'Create purchase orders and release payments after the 3-way match', 'Set project milestones, debar or reinstate contractors', 'Open social audits and participatory budgeting cycles', 'Mark delay compensation as paid'],
      limits: ['Cannot see bid amounts before the deadline', 'Cannot pay a milestone that has not been verified', 'Cannot read whistleblower tips'] },
    kn: { name: 'ನಿರ್ವಾಹಕರು',
      does: ['ಟೆಂಡರ್ ಪ್ರಕಟಿಸುವುದು ಮತ್ತು ಗಡುವಿನ ನಂತರ ಮುದ್ರಿತ ಬಿಡ್ ತೆರೆಯುವುದು', 'ಖರೀದಿ ಆದೇಶ ರಚಿಸಿ 3-ಮಾರ್ಗ ಹೊಂದಾಣಿಕೆಯ ನಂತರ ಪಾವತಿ ಬಿಡುಗಡೆ ಮಾಡುವುದು', 'ಯೋಜನಾ ಹಂತಗಳನ್ನು ನಿಗದಿಪಡಿಸುವುದು, ಗುತ್ತಿಗೆದಾರರನ್ನು ನಿಷೇಧಿಸುವುದು ಅಥವಾ ಮರುಸ್ಥಾಪಿಸುವುದು', 'ಸಾಮಾಜಿಕ ಪರಿಶೋಧನೆ ಮತ್ತು ಸಹಭಾಗಿತ್ವದ ಬಜೆಟ್ ಆವೃತ್ತಿಗಳನ್ನು ತೆರೆಯುವುದು', 'ವಿಳಂಬ ಪರಿಹಾರ ಪಾವತಿಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸುವುದು'],
      limits: ['ಗಡುವಿನ ಮೊದಲು ಬಿಡ್ ಮೊತ್ತ ನೋಡಲಾಗದು', 'ಪರಿಶೀಲಿಸದ ಹಂತಕ್ಕೆ ಪಾವತಿಸಲಾಗದು', 'ಮಾಹಿತಿದಾರರ ಮಾಹಿತಿ ಓದಲಾಗದು'] },
  },
  {
    icon: <FactCheck />, color: '#B45309',
    en: { name: 'Auditor', login: 'auditor@prajakeeya.gov / auditor123',
      does: ['Verify that the ledger has not been tampered with', 'Read and act on whistleblower tips (the only role that can)', 'Review fraud alerts, procurement red flags and disputed audit lines'],
      limits: ['Every time the auditor opens the tips list, it is logged'] },
    kn: { name: 'ಲೆಕ್ಕಪರಿಶೋಧಕರು',
      does: ['ಲೆಡ್ಜರ್ ತಿದ್ದಲ್ಪಟ್ಟಿಲ್ಲ ಎಂದು ಪರಿಶೀಲಿಸುವುದು', 'ಮಾಹಿತಿದಾರರ ಮಾಹಿತಿ ಓದಿ ಕ್ರಮ ಕೈಗೊಳ್ಳುವುದು (ಈ ಪಾತ್ರಕ್ಕೆ ಮಾತ್ರ ಸಾಧ್ಯ)', 'ವಂಚನೆ ಎಚ್ಚರಿಕೆಗಳು, ಖರೀದಿ ಎಚ್ಚರಿಕೆ ಸಂಕೇತಗಳು ಮತ್ತು ಆಕ್ಷೇಪಿತ ಪರಿಶೋಧನಾ ಸಾಲುಗಳನ್ನು ಪರಿಶೀಲಿಸುವುದು'],
      limits: ['ಮಾಹಿತಿ ಪಟ್ಟಿ ತೆರೆದ ಪ್ರತಿ ಬಾರಿ ದಾಖಲಾಗುತ್ತದೆ'] },
  },
  {
    icon: <Engineering />, color: RED,
    en: { name: 'Contractor', login: 'contractor1@gmail.com / contractor123',
      does: ['Declare the real owners of the company', 'Submit sealed bids on open tenders', 'Upload geotagged photo proof for each milestone', 'Submit invoices that must match the purchase order and goods receipt'],
      limits: ['Barred from bidding automatically if the performance score falls below 50', 'Cannot bid without declaring owners', 'Paid only after a milestone is verified'] },
    kn: { name: 'ಗುತ್ತಿಗೆದಾರರು',
      does: ['ಕಂಪನಿಯ ನೈಜ ಮಾಲೀಕರನ್ನು ಘೋಷಿಸುವುದು', 'ತೆರೆದ ಟೆಂಡರ್‌ಗಳಿಗೆ ಮುದ್ರಿತ ಬಿಡ್ ಸಲ್ಲಿಸುವುದು', 'ಪ್ರತಿ ಹಂತಕ್ಕೆ ಸ್ಥಳ ಮುದ್ರೆಯ ಫೋಟೋ ಪುರಾವೆ ಅಪ್‌ಲೋಡ್ ಮಾಡುವುದು', 'ಖರೀದಿ ಆದೇಶ ಮತ್ತು ಸರಕು ಸ್ವೀಕೃತಿಗೆ ಹೊಂದುವ ಬಿಲ್ ಸಲ್ಲಿಸುವುದು'],
      limits: ['ಕಾರ್ಯಕ್ಷಮತೆ ಅಂಕ 50ಕ್ಕಿಂತ ಕಡಿಮೆಯಾದರೆ ಸ್ವಯಂಚಾಲಿತ ನಿಷೇಧ', 'ಮಾಲೀಕರನ್ನು ಘೋಷಿಸದೆ ಬಿಡ್ ಮಾಡಲಾಗದು', 'ಹಂತ ಪರಿಶೀಲನೆಯಾದ ನಂತರವೇ ಪಾವತಿ'] },
  },
  {
    icon: <RecordVoiceOver />, color: '#8B1A1A',
    en: { name: 'MLA / MP (elected representative)', login: 'mla.jayanagar@prajakeeya.gov / rep123 (MP: mp.bengalurusouth@prajakeeya.gov / rep123)',
      does: ['Publish a one-month calendar with call hours, sessions and public meetings', 'Confirm or decline citizens\' call requests, giving a reason for every decline', 'Hold the call by phone or video and record what was agreed', 'Answer for promises and area development funds on the Promise Tracker'],
      limits: ['Only citizens from their own constituency can book a call', 'Every reply is written to the public ledger', 'Calls held, declined and unanswered are shown publicly'] },
    kn: { name: 'ಶಾಸಕ / ಸಂಸದ (ಜನಪ್ರತಿನಿಧಿ)',
      does: ['ಕರೆ ಸಮಯ, ಅಧಿವೇಶನ ಮತ್ತು ಸಾರ್ವಜನಿಕ ಸಭೆಗಳ ಒಂದು ತಿಂಗಳ ಕ್ಯಾಲೆಂಡರ್ ಪ್ರಕಟಿಸುವುದು', 'ನಾಗರಿಕರ ಕರೆ ವಿನಂತಿಗಳನ್ನು ದೃಢೀಕರಿಸುವುದು ಅಥವಾ ಕಾರಣ ನೀಡಿ ತಿರಸ್ಕರಿಸುವುದು', 'ಫೋನ್ ಅಥವಾ ವೀಡಿಯೊ ಮೂಲಕ ಮಾತನಾಡಿ ಒಪ್ಪಿದ ಕ್ರಮವನ್ನು ದಾಖಲಿಸುವುದು', 'ಭರವಸೆ ಪರಿಶೀಲಕದಲ್ಲಿ ಭರವಸೆಗಳು ಮತ್ತು ಕ್ಷೇತ್ರಾಭಿವೃದ್ಧಿ ನಿಧಿಗೆ ಉತ್ತರದಾಯಿಯಾಗುವುದು'],
      limits: ['ತಮ್ಮ ಕ್ಷೇತ್ರದ ನಾಗರಿಕರು ಮಾತ್ರ ಕರೆ ಕಾಯ್ದಿರಿಸಬಹುದು', 'ಪ್ರತಿ ಉತ್ತರ ಸಾರ್ವಜನಿಕ ಲೆಡ್ಜರ್‌ನಲ್ಲಿ ದಾಖಲಾಗುತ್ತದೆ', 'ನಡೆಸಿದ, ತಿರಸ್ಕರಿಸಿದ ಮತ್ತು ಉತ್ತರಿಸದ ಕರೆಗಳ ಸಂಖ್ಯೆ ಸಾರ್ವಜನಿಕವಾಗಿ ಕಾಣುತ್ತದೆ'] },
  },
];

export default function Roles() {
  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1200, mx: 'auto' }}>
      <PageHeader icon={<Groups />} title={t("Roles and responsibilities")}
        subtitle={t("Who does what in Prajakeeya, and what the system stops each role from doing.")} />
      <Grid container spacing={2}>
        {ROLES.map(r => {
          const L = isKn ? { ...r.en, ...r.kn } : r.en;
          return (
            <Grid item xs={12} md={6} key={r.en.name}>
              <Card sx={{ height: '100%', borderTop: `4px solid ${r.color}` }}>
                <CardContent>
                  <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1.5 }}>
                    <Box sx={{ color: r.color, display: 'flex' }}>{r.icon}</Box>
                    <Typography variant="h6" sx={{ fontWeight: 800, color: NAVY }}>{L.name}</Typography>
                    {isKn && <Typography variant="body2" color="text.secondary">({r.en.name})</Typography>}
                  </Stack>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>{t("Responsibilities")}</Typography>
                  {L.does.map(d => (
                    <Stack key={d} direction="row" spacing={1} sx={{ mb: 0.5 }}>
                      <CheckCircle sx={{ fontSize: 16, color: '#1B5E20', mt: '2px' }} />
                      <Typography variant="body2">{d}</Typography>
                    </Stack>
                  ))}
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mt: 1.5, mb: 0.5 }}>{t("Checks on this role")}</Typography>
                  {L.limits.map(d => (
                    <Stack key={d} direction="row" spacing={1} sx={{ mb: 0.5 }}>
                      <Block sx={{ fontSize: 16, color: RED, mt: '2px' }} />
                      <Typography variant="body2">{d}</Typography>
                    </Stack>
                  ))}
                  <Chip size="small" label={`${t("Demo login")}: ${r.en.login}`} sx={{ mt: 1.5, bgcolor: '#FFF4CC', color: '#5C4100', fontWeight: 600, height: 'auto', '& .MuiChip-label': { whiteSpace: 'normal', py: 0.5 } }} />
                </CardContent>
              </Card>
            </Grid>
          );
        })}
      </Grid>
    </Box>
  );
}
