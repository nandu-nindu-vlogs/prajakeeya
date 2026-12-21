import React, { useState } from 'react';
import { useNavigate, useLocation, Outlet } from 'react-router-dom';
import {
  Box, Drawer, List, ListItem, ListItemButton, ListItemIcon, ListItemText,
  Typography, Avatar, Chip, Divider, IconButton, Tooltip, Button, alpha, useMediaQuery
} from '@mui/material';
import {
  Dashboard, Folder, People, AccountBalance, Gavel, Assessment,
  Book, Public, Warning, ChevronLeft, Menu, Article, SupportAgent,
  Construction, Business, Shield, Groups, Person, Logout, TrendingUp, Login as LoginIcon,
  MenuBook, Leaderboard, CalendarMonth, PhoneInTalk, Campaign, Balance, Engineering, AccountBalanceWallet, FactCheck, HowToVote, RecordVoiceOver, Dataset
} from '@mui/icons-material';
import { useAuth } from '../context/AuthContext';
import LangToggle from './LangToggle';
import { t, LOCALE } from '../i18n';

const NAVY   = '#141414';
const GOLD   = '#F5B800';
const DRAWER = 252;

// Navigation items by role
const NAV = {
  citizen: [
    { label: t("Dashboard"),          path: '/dashboard',     icon: <Dashboard fontSize="small" /> },
    { label: t("My Applications"),    path: '/files',         icon: <Folder fontSize="small" /> },
    { label: t("Documents"),          path: '/documents',     icon: <Article fontSize="small" /> },
    { label: t("Dev Projects"),       path: '/projects',      icon: <Construction fontSize="small" /> },
    { label: t("Grievances"),         path: '/grievances',    icon: <SupportAgent fontSize="small" /> },
    { label: t("Talk to your MLA / MP"), path: '/representatives', icon: <CalendarMonth fontSize="small" /> },
    { label: t("Transparency"),       path: '/public',        icon: <Public fontSize="small" /> },
    { label: t("Citizen Charter"),    path: '/charter',       icon: <MenuBook fontSize="small" /> },
    { label: t("Appeals & Compensation"), path: '/accountability', icon: <Balance fontSize="small" /> },
    { label: t("Ward Budget Voting"), path: '/pb',            icon: <HowToVote fontSize="small" /> },
    { label: t("Social Audit"),       path: '/social-audit',  icon: <FactCheck fontSize="small" /> },
    { label: t("Budget Tracker"),     path: '/budget',        icon: <AccountBalanceWallet fontSize="small" /> },
    { label: t("Promise Tracker"),    path: '/promises',      icon: <RecordVoiceOver fontSize="small" /> },
    { label: t("Scorecard"),          path: '/scorecard',     icon: <Leaderboard fontSize="small" /> },
    { label: t("Report Corruption"),  path: '/whistleblower', icon: <Campaign fontSize="small" /> },
  ],
  officer: [
    { label: t("Dashboard"),          path: '/dashboard',     icon: <Dashboard fontSize="small" /> },
    { label: t("All Files"),          path: '/files',         icon: <Folder fontSize="small" /> },
    { label: t("Beneficiaries"),      path: '/beneficiaries', icon: <People fontSize="small" /> },
    { label: t("Finance & Budget"),   path: '/finance',       icon: <AccountBalance fontSize="small" /> },
    { label: t("Documents"),          path: '/documents',     icon: <Article fontSize="small" /> },
    { label: t("Projects"),           path: '/projects',      icon: <Construction fontSize="small" /> },
    { label: t("Grievances"),         path: '/grievances',    icon: <SupportAgent fontSize="small" /> },
    { label: t("Accountability"),     path: '/accountability', icon: <Balance fontSize="small" /> },
    { label: t("Works & Contractors"), path: '/works',        icon: <Engineering fontSize="small" /> },
    { label: t("Social Audit"),       path: '/social-audit',  icon: <FactCheck fontSize="small" /> },
    { label: t("Scorecard"),          path: '/scorecard',     icon: <Leaderboard fontSize="small" /> },
  ],
  admin: [
    { label: t("Dashboard"),          path: '/dashboard',     icon: <Dashboard fontSize="small" /> },
    { label: t("All Files"),          path: '/files',         icon: <Folder fontSize="small" /> },
    { label: t("Beneficiaries"),      path: '/beneficiaries', icon: <People fontSize="small" /> },
    { label: t("Finance & Budget"),   path: '/finance',       icon: <AccountBalance fontSize="small" /> },
    { label: t("Tenders"),            path: '/procurement',   icon: <Gavel fontSize="small" /> },
    { label: t("Projects"),           path: '/projects',      icon: <Construction fontSize="small" /> },
    { label: t("Grievances"),         path: '/grievances',    icon: <SupportAgent fontSize="small" /> },
    { label: t("Documents"),          path: '/documents',     icon: <Article fontSize="small" /> },
    { label: t("Analytics"),          path: '/analytics',     icon: <Assessment fontSize="small" /> },
    { label: t("Audit Ledger"),       path: '/ledger',        icon: <Book fontSize="small" /> },
    { label: t("Transparency"),       path: '/public',        icon: <Public fontSize="small" /> },
    { label: t("Fraud Analysis"),     path: '/fraud',         icon: <Warning fontSize="small" /> },
    { label: t("Accountability"),     path: '/accountability', icon: <Balance fontSize="small" /> },
    { label: t("Works & Contractors"), path: '/works',        icon: <Engineering fontSize="small" /> },
    { label: t("Scorecard"),          path: '/scorecard',     icon: <Leaderboard fontSize="small" /> },
    { label: t("Social Audit"),       path: '/social-audit',  icon: <FactCheck fontSize="small" /> },
    { label: t("Ward Budget Voting"), path: '/pb',            icon: <HowToVote fontSize="small" /> },
    { label: t("Budget Tracker"),     path: '/budget',        icon: <AccountBalanceWallet fontSize="small" /> },
    { label: t("Promise Tracker"),    path: '/promises',      icon: <RecordVoiceOver fontSize="small" /> },
    { label: t("MLA and MP calendars"), path: '/representatives', icon: <CalendarMonth fontSize="small" /> },
    { label: t("Citizen call requests"), path: '/rep-calls',  icon: <PhoneInTalk fontSize="small" /> },
    { label: t("Open Data"),          path: '/open-data',     icon: <Dataset fontSize="small" /> },
  ],
  representative: [
    { label: t("Citizen call requests"), path: '/dashboard',  icon: <PhoneInTalk fontSize="small" /> },
    { label: t("MLA and MP calendars"), path: '/representatives', icon: <CalendarMonth fontSize="small" /> },
    { label: t("Promise Tracker"),    path: '/promises',      icon: <RecordVoiceOver fontSize="small" /> },
    { label: t("Budget Tracker"),     path: '/budget',        icon: <AccountBalanceWallet fontSize="small" /> },
    { label: t("Dev Projects"),       path: '/projects',      icon: <Construction fontSize="small" /> },
    { label: t("Social Audit"),       path: '/social-audit',  icon: <FactCheck fontSize="small" /> },
    { label: t("Ward Budget Voting"), path: '/pb',            icon: <HowToVote fontSize="small" /> },
    { label: t("Transparency"),       path: '/public',        icon: <Public fontSize="small" /> },
  ],
  auditor: [
    { label: t("Dashboard"),          path: '/dashboard',     icon: <Dashboard fontSize="small" /> },
    { label: t("Analytics"),          path: '/analytics',     icon: <Assessment fontSize="small" /> },
    { label: t("All Files"),          path: '/files',         icon: <Folder fontSize="small" /> },
    { label: t("Audit Ledger"),       path: '/ledger',        icon: <Book fontSize="small" /> },
    { label: t("Projects"),           path: '/projects',      icon: <Construction fontSize="small" /> },
    { label: t("Transparency"),       path: '/public',        icon: <Public fontSize="small" /> },
    { label: t("Fraud Analysis"),     path: '/fraud',         icon: <Warning fontSize="small" /> },
    { label: t("Whistleblower Tips"), path: '/whistleblower', icon: <Campaign fontSize="small" /> },
    { label: t("Accountability"),     path: '/accountability', icon: <Balance fontSize="small" /> },
    { label: t("Works & Contractors"), path: '/works',        icon: <Engineering fontSize="small" /> },
    { label: t("Scorecard"),          path: '/scorecard',     icon: <Leaderboard fontSize="small" /> },
    { label: t("Social Audit"),       path: '/social-audit',  icon: <FactCheck fontSize="small" /> },
    { label: t("Open Data"),          path: '/open-data',     icon: <Dataset fontSize="small" /> },
  ],
  contractor: [
    { label: t("Contractor Portal"),  path: '/contractor',    icon: <Business fontSize="small" /> },
    { label: t("Open Tenders"),       path: '/procurement',   icon: <Gavel fontSize="small" /> },
    { label: t("Projects"),           path: '/projects',      icon: <Construction fontSize="small" /> },
    { label: t("Transparency"),       path: '/public',        icon: <Public fontSize="small" /> },
    { label: t("Milestones & Ownership"), path: '/works',     icon: <Engineering fontSize="small" /> },
    { label: t("Open Data"),          path: '/open-data',     icon: <Dataset fontSize="small" /> },
  ],
};

NAV.public = [
  { label: t("Transparency"),       path: '/public',        icon: <Public fontSize="small" /> },
  { label: t("Roles and responsibilities"), path: '/roles', icon: <Groups fontSize="small" /> },
  { label: t("Citizen Charter"),    path: '/charter',       icon: <MenuBook fontSize="small" /> },
  { label: t("Scorecard"),          path: '/scorecard',     icon: <Leaderboard fontSize="small" /> },
  { label: t("Budget Tracker"),     path: '/budget',        icon: <AccountBalanceWallet fontSize="small" /> },
  { label: t("Social Audit"),       path: '/social-audit',  icon: <FactCheck fontSize="small" /> },
  { label: t("Ward Budget Voting"), path: '/pb',            icon: <HowToVote fontSize="small" /> },
  { label: t("Promise Tracker"),    path: '/promises',      icon: <RecordVoiceOver fontSize="small" /> },
  { label: t("MLA and MP calendars"), path: '/representatives', icon: <CalendarMonth fontSize="small" /> },
  { label: t("Open Data"),          path: '/open-data',     icon: <Dataset fontSize="small" /> },
  { label: t("Report Corruption"),  path: '/whistleblower', icon: <Campaign fontSize="small" /> },
];

const ROLE_COLORS = {
  citizen:    '#C8102E',
  officer:    '#A52A2A',
  admin:      '#EF4444',
  auditor:    GOLD,
  contractor: '#2E7D32',
  representative: '#8B1A1A',
};

const ROLE_LABELS = {
  citizen:    'Citizen / ನಾಗರಿಕ',
  officer:    'Officer / ಅಧಿಕಾರಿ',
  admin:      'Administrator',
  auditor:    'Auditor / ಲೆಕ್ಕ ಪರಿಶೀಲಕ',
  contractor: 'Contractor / ಗುತ್ತಿಗೆದಾರ',
  representative: 'MLA / MP · ಜನಪ್ರತಿನಿಧಿ',
};

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Start collapsed by default to improve mobile initial view
  const isMobile = useMediaQuery('(max-width:899px)');
  const [desktopOpen, setDesktopOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  // On phones the sidebar is a slide-in drawer that always shows labels.
  const open = isMobile ? true : desktopOpen;
  const setOpen = (f) => (isMobile ? setMobileOpen(f) : setDesktopOpen(f));
  const go = (path) => { navigate(path); setMobileOpen(false); };

  const navItems = user ? (NAV[user.role] || NAV.citizen) : NAV.public;
  const roleColor = ROLE_COLORS[user?.role] || NAVY;

  const drawerContent = (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, bgcolor: NAVY }}>
      {/* Logo */}
      <Box sx={{ px: open ? 2.5 : 0, py: 2, flexShrink: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: open ? 'flex-start' : 'center', gap: 1.5 }}>
          <Avatar src="/logo-icon.webp" alt="ಪ್ರಜಾಕೀಯ" variant="rounded" sx={{ width: open ? 40 : 36, height: open ? 40 : 36, flexShrink: 0 }} />
          {open && (
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 800, color: GOLD, lineHeight: 1.1 }}>{t("Prajakeeya")}</Typography>
              <Typography variant="caption" noWrap sx={{ color: '#A8A29E', lineHeight: 1.2, display: 'block', fontSize: 11 }}>{t("Zero-Corruption Governance")}</Typography>
            </Box>
          )}
        </Box>
      </Box>

      <Divider sx={{ borderColor: alpha('#fff', 0.1) }} />

      {/* User badge */}
      {open && user && (
        <Box sx={{ p: 1.5, mx: 1.5, mt: 1.5, flexShrink: 0, bgcolor: alpha('#fff', 0.05), border: `1px solid ${alpha(GOLD, 0.15)}`, borderRadius: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1 }}>
            <Avatar sx={{ width: 32, height: 32, bgcolor: roleColor, fontSize: 13, fontWeight: 700 }}>
              {user.name?.[0]?.toUpperCase()}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: '#fff', display: 'block' }} noWrap>{user.name}</Typography>
            </Box>
          </Box>
          <Chip
            label={ROLE_LABELS[user.role] || user.role}
            size="small"
            sx={{ bgcolor: alpha(roleColor, 0.2), color: roleColor, border: `1px solid ${alpha(roleColor, 0.4)}`, fontSize: 10, fontWeight: 700, height: 20 }}
          />
        </Box>
      )}

      {/* Nav */}
      <List sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', px: 1, py: 1, '&::-webkit-scrollbar': { width: 6 }, '&::-webkit-scrollbar-thumb': { bgcolor: alpha('#fff', 0.15), borderRadius: 3 }, scrollbarWidth: 'thin', scrollbarColor: `${alpha('#fff', 0.2)} transparent` }}>
        {navItems.map(item => {
          const active = pathname === item.path || pathname.startsWith(item.path + '/');
          return (
            <ListItem key={item.path} disablePadding sx={{ mb: 0.25 }}>
              <ListItemButton
                onClick={() => go(item.path)}
                sx={{
                  position: 'relative',
                  borderRadius: 1.5,
                  minHeight: 40,
                  px: open ? 1.75 : 0,
                  py: 0.75,
                  justifyContent: open ? 'flex-start' : 'center',
                  bgcolor: active ? alpha(GOLD, 0.14) : 'transparent',
                  '&::before': active ? { content: '""', position: 'absolute', left: 0, top: 8, bottom: 8, width: 3, borderRadius: 2, bgcolor: GOLD } : {},
                  '&:hover': { bgcolor: active ? alpha(GOLD, 0.2) : alpha('#fff', 0.06) },
                }}
              >
                <ListItemIcon sx={{ minWidth: open ? 34 : 'auto', color: active ? GOLD : '#A8A29E', '& svg': { fontSize: 20 } }}>
                  {item.icon}
                </ListItemIcon>
                {open && (
                  <ListItemText
                    primary={t(item.label)}
                    primaryTypographyProps={{ variant: 'body2', noWrap: true, fontWeight: active ? 700 : 500, color: active ? GOLD : '#E7E5E4', fontSize: 13.5 }}
                  />
                )}
              </ListItemButton>
            </ListItem>
          );
        })}
      </List>

      <Divider sx={{ borderColor: alpha('#fff', 0.1) }} />

      {/* Footer */}
      <Box sx={{ p: 1, flexShrink: 0 }}>
        {user ? (
        <ListItemButton onClick={() => { logout(); navigate('/login'); }}
          sx={{ borderRadius: 1.5, px: open ? 1.75 : 0, py: 0.75, justifyContent: open ? 'flex-start' : 'center', '&:hover': { bgcolor: alpha('#C8102E', 0.18) } }}>
          <ListItemIcon sx={{ minWidth: open ? 34 : 'auto', color: '#F87171' }}><Logout fontSize="small" /></ListItemIcon>
          {open && <ListItemText primary={t("Sign Out")} primaryTypographyProps={{ variant: 'body2', color: '#FCA5A5', fontSize: 13.5, fontWeight: 600 }} />}
        </ListItemButton>
        ) : (
        <ListItemButton onClick={() => navigate('/login')}
          sx={{ borderRadius: 1.5, px: open ? 1.75 : 0, py: 0.75, justifyContent: open ? 'flex-start' : 'center', '&:hover': { bgcolor: alpha(GOLD, 0.1) } }}>
          <ListItemIcon sx={{ minWidth: open ? 34 : 'auto', color: GOLD }}><LoginIcon fontSize="small" /></ListItemIcon>
          {open && <ListItemText primary={t("Sign In")} primaryTypographyProps={{ variant: 'body2', color: GOLD, fontSize: 13 }} />}
        </ListItemButton>
        )}
        {open && (
          <Typography variant="caption" sx={{ color: '#78716C', display: 'block', textAlign: 'center', mt: 0.5 }}>
            v2.0 · ಪ್ರಜಾಕೀಯ ವ್ಯವಸ್ಥೆ
          </Typography>
        )}
      </Box>
    </Box>
  );

  if (!user) {
    // Signed-out visitors: a simple public header, no app sidebar or account controls.
    return (
      <Box sx={{ minHeight: '100vh', bgcolor: '#FCFAF5', display: 'flex', flexDirection: 'column' }}>
        <Box sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: NAVY, borderBottom: '4px solid', borderImage: 'linear-gradient(90deg, #F5B800 50%, #C8102E 50%) 1' }}>
          <Box sx={{ maxWidth: 1280, mx: 'auto', px: { xs: 1, md: 3 }, py: 1, display: 'flex', flexWrap: { xs: 'wrap', md: 'nowrap' }, alignItems: 'center', columnGap: { xs: 1, md: 2 }, rowGap: 1 }}>
            <Box onClick={() => navigate('/login')} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, cursor: 'pointer', flexShrink: 0 }}>
              <Avatar src="/logo-icon.webp" alt="ಪ್ರಜಾಕೀಯ" variant="rounded" sx={{ width: 36, height: 36 }} />
              <Typography sx={{ fontWeight: 800, color: GOLD, fontSize: 18, display: { xs: 'none', sm: 'block' } }}>{t("Prajakeeya")}</Typography>
            </Box>
            <Box sx={{ flex: { xs: '1 0 100%', md: 1 }, order: { xs: 3, md: 0 }, minWidth: 0, display: 'flex', gap: 0.5, overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
              {navItems.map(item => {
                const active = pathname === item.path;
                return (
                  <Box key={item.path} component="button" onClick={() => navigate(item.path)}
                    sx={{ flexShrink: 0, border: 0, cursor: 'pointer', font: 'inherit', fontSize: 13, fontWeight: active ? 700 : 500, px: 1.5, py: 0.75, borderRadius: 1.5,
                      color: active ? '#000' : '#E7E5E4', bgcolor: active ? GOLD : 'transparent', '&:hover': { bgcolor: active ? GOLD : alpha('#fff', 0.08) } }}>
                    {t(item.label)}
                  </Box>
                );
              })}
            </Box>
            <Box sx={{ bgcolor: '#fff', borderRadius: 2, flexShrink: 0, ml: { xs: 'auto', md: 0 } }}><LangToggle sx={{ ml: 0 }} /></Box>
            <Button variant="contained" color="secondary" size="small" onClick={() => navigate('/login')} sx={{ flexShrink: 0, py: 0.75, minWidth: 0, px: { xs: 1, sm: 2 } }}>
              <LoginIcon fontSize="small" /><Box component="span" sx={{ ml: 0.75, display: { xs: 'none', sm: 'inline' } }}>{t("Sign In")}</Box>
            </Button>
          </Box>
        </Box>
        <Box sx={{ flex: 1 }}>
          <Outlet />
        </Box>
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', height: '100dvh', overflow: 'hidden', bgcolor: '#FCFAF5' }}>
      <Drawer
        variant={isMobile ? 'temporary' : 'permanent'}
        open={isMobile ? mobileOpen : true}
        onClose={() => setMobileOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{
          width: isMobile ? 0 : open ? DRAWER : 64,
          flexShrink: 0,
          '& .MuiDrawer-paper': { width: open ? DRAWER : 64, boxSizing: 'border-box', bgcolor: NAVY, overflow: 'hidden', transition: 'width 0.2s', border: 'none', borderRight: '4px solid', borderImage: 'linear-gradient(#F5B800 50%, #C8102E 50%) 1' },
        }}
      >
        {drawerContent}
      </Drawer>

      <Box sx={{ flex: 1, minWidth: 0, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
        {/* Top bar */}
        <Box sx={{ position: 'sticky', top: 0, zIndex: 10, bgcolor: '#fff', borderBottom: '3px solid', borderImage: 'linear-gradient(90deg, #F5B800 50%, #C8102E 50%) 1',
          px: 2, py: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
          <IconButton size="small" onClick={() => setOpen(o => !o)} aria-label="menu">
            {open && !isMobile ? <ChevronLeft fontSize="small" /> : <Menu fontSize="small" />}
          </IconButton>
          {isMobile && <Avatar src="/logo-icon.webp" alt="ಪ್ರಜಾಕೀಯ" variant="rounded" sx={{ width: 28, height: 28 }} />}
          <Typography variant="caption" sx={{ color: '#94A3B8', ml: 1, display: { xs: 'none', sm: 'block' } }}>
            {new Date().toLocaleDateString(LOCALE, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
          </Typography>
          <Box sx={{ ml: 'auto', display: 'flex', alignItems: 'center', gap: 1 }}>
            <Shield sx={{ fontSize: 14, color: '#2E7D32' }} />
            <Typography variant="caption" sx={{ color: '#2E7D32', fontWeight: 600, display: { xs: 'none', sm: 'block' } }}>{t("Immutable Ledger Active")}</Typography>
            <LangToggle />
          </Box>
        </Box>

        <Box data-scroll-root sx={{ flex: 1, overflow: 'auto', minWidth: 0 }}>
          <Outlet />
        </Box>
      </Box>
    </Box>
  );
}
