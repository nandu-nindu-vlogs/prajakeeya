import React, { useEffect, useState } from 'react';
import { Box, Card, CardContent, Grid, Typography, Button, Alert, Table, TableHead, TableRow, TableCell, TableBody, TableContainer } from '@mui/material';
import { Dataset, Download, Flag, Anchor } from '@mui/icons-material';
import { getRedFlags, getLedgerAnchors, anchorLedger } from '../api';
import { useAuth } from '../context/AuthContext';
import { PageHeader, StatusChip, Msg, fmtDate, errText } from '../components/Ui';
import { t } from '../i18n';

const FLAG_LABEL = {
  single_bidder: 'Single bidder', short_bid_window: 'Very short bid window', near_threshold: 'Just under approval threshold', repeated_loser: 'Same loser, same winner',
};

export default function OpenData() {
  const { user } = useAuth();
  const [flags, setFlags] = useState([]);
  const [anchors, setAnchors] = useState([]);
  const [msg, setMsg] = useState(null);
  const loadAnchors = () => getLedgerAnchors().then(r => setAnchors(r.data.anchors));
  useEffect(() => { getRedFlags().then(r => setFlags(r.data)); loadAnchors(); }, []);

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1300, mx: 'auto' }}>
      <PageHeader icon={<Dataset />} title={t("Open Data")}
        subtitle={t("Download all contracting data, see procurement red flags, and keep your own copy of the ledger's daily fingerprint.")} />
      <Msg msg={msg} onClose={() => setMsg(null)} />
      <Grid container spacing={3}>
        <Grid item xs={12} md={5}>
          <Card sx={{ height: '100%' }}><CardContent>
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>{t("Open Contracting Data Standard")}</Typography>
            <Typography variant="body2" sx={{ mb: 2 }}>
             {t("Every tender, bid, award and payment in OCDS 1.1 format, the international standard journalists and auditors use to analyse public contracts.")}
            </Typography>
            <Button variant="contained" startIcon={<Download />} href="/api/open-data/ocds?download=1" sx={{ mr: 1, mb: 1 }}>{t("OCDS JSON")}</Button>
            <Button variant="outlined" startIcon={<Download />} href="/api/open-data/ocds.csv" sx={{ mb: 1 }}>{t("CSV summary")}</Button>
            <Typography variant="caption" display="block" color="text.secondary">{t("Sealed bid amounts are left out until the bids are opened. Licence: CC BY 4.0.")}</Typography>
          </CardContent></Card>
        </Grid>
        <Grid item xs={12} md={7}>
          <Card sx={{ height: '100%' }}><CardContent>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
              <Typography variant="h6" sx={{ fontWeight: 700 }}><Anchor fontSize="small" /> {t('Ledger anchors')}</Typography>
              {['admin', 'auditor'].includes(user?.role) && (
                <Button size="small" onClick={async () => { try { await anchorLedger(); loadAnchors(); } catch (e) { setMsg({ type: 'error', text: errText(e) }); } }}>{t("Publish now")}</Button>
              )}
            </Box>
            <Typography variant="body2" sx={{ mb: 1 }}>
             {t("Once a day the latest ledger hash is published outside the database. Save these values: if anyone later rewrites history, the hashes will no longer match.")}
            </Typography>
            <Button size="small" startIcon={<Download />} href="/api/ledger-anchors">{t("Download all anchors")}</Button>
            <TableContainer sx={{ maxHeight: 240 }}><Table size="small" stickyHeader>
              <TableHead><TableRow><TableCell>{t("Date")}</TableCell><TableCell>{t("Block")}</TableCell><TableCell>{t("Head hash")}</TableCell></TableRow></TableHead>
              <TableBody>{anchors.map((a, i) => (
                <TableRow key={i}><TableCell>{a.anchor_date}</TableCell><TableCell>#{a.block_id}</TableCell>
                  <TableCell sx={{ fontFamily: 'monospace', fontSize: 11 }}>{a.head_hash.slice(0, 32)}…</TableCell></TableRow>
              ))}</TableBody>
            </Table></TableContainer>
          </CardContent></Card>
        </Grid>
        <Grid item xs={12}>
          <Card><CardContent>
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}><Flag fontSize="small" color="error" /> {t('Procurement red flags')}</Typography>
            {!flags.length && <Alert severity="success">{t("No red flags.")}</Alert>}
            <Table size="small">
              <TableHead><TableRow><TableCell>{t("Flag")}</TableCell><TableCell>{t("Severity")}</TableCell><TableCell>{t("Tender")}</TableCell><TableCell>{t("Details")}</TableCell></TableRow></TableHead>
              <TableBody>{flags.map((f, i) => (
                <TableRow key={i}><TableCell sx={{ fontWeight: 700 }}>{t(FLAG_LABEL[f.type] || f.type)}</TableCell><TableCell><StatusChip status={f.severity} /></TableCell>
                  <TableCell>#{f.tender_id} {f.tender_title}</TableCell><TableCell>{f.message}</TableCell></TableRow>
              ))}</TableBody>
            </Table>
          </CardContent></Card>
        </Grid>
      </Grid>
    </Box>
  );
}
