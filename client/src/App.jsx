import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ThemeProvider, CssBaseline } from '@mui/material';
import { AuthProvider, useAuth } from './context/AuthContext';
import { theme } from './theme';
import Layout from './components/Layout';

import Login from './pages/Login';
import Register from './pages/Register';
import PublicTransparency from './pages/PublicTransparency';
import CitizenDashboard from './pages/CitizenDashboard';
import OfficerDashboard from './pages/OfficerDashboard';
import AdminDashboard from './pages/AdminDashboard';
import SubmitApplication from './pages/SubmitApplication';
import FileDetail from './pages/FileDetail';
import FilesList from './pages/FilesList';
import Beneficiaries from './pages/Beneficiaries';
import Procurement from './pages/Procurement';
import Finance from './pages/Finance';
import LedgerPage from './pages/LedgerPage';
import Grievances from './pages/Grievances';
import GrievanceDetail from './pages/GrievanceDetail';
import Documents from './pages/Documents';
import Analytics from './pages/Analytics';
import Projects from './pages/Projects';
import ContractorDashboard from './pages/ContractorDashboard';
import FraudAnalysis from './pages/FraudAnalysis';
import CitizenCharter from './pages/CitizenCharter';
import Roles from './pages/Roles';
import Scorecard from './pages/Scorecard';
import Whistleblower from './pages/Whistleblower';
import Accountability from './pages/Accountability';
import Works from './pages/Works';
import BudgetTracker from './pages/BudgetTracker';
import SocialAudit from './pages/SocialAudit';
import ParticipatoryBudget from './pages/ParticipatoryBudget';
import Promises from './pages/Promises';
import Representatives from './pages/Representatives';
import RepInbox from './pages/RepInbox';
import VoiceAssistant from './components/VoiceAssistant';
import OpenData from './pages/OpenData';

function DashboardRoute() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'citizen')    return <CitizenDashboard />;
  if (user.role === 'officer')    return <OfficerDashboard />;
  if (user.role === 'contractor') return <ContractorDashboard />;
  if (user.role === 'representative') return <RepInbox />;
  return <AdminDashboard />; // admin + auditor
}

function RequireAuth({ children, roles }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return children;
}

function PublicOrAuth({ children }) {
  // accessible whether logged in or not
  return children;
}

// Start every page at the top (otherwise the previous page's scroll position carries over)
function ScrollToTop() {
  const { pathname } = useLocation();
  React.useEffect(() => { window.scrollTo(0, 0); document.querySelectorAll('[data-scroll-root]').forEach(e => { e.scrollTop = 0; }); }, [pathname]);
  return null;
}

function AppRoutes() {
  const { user, loading } = useAuth();
  if (loading) return null;

  return (
    <Routes>
      {/* Public standalone pages (no sidebar) */}
      <Route path="/login"    element={!user ? <Login />    : <Navigate to="/dashboard" replace />} />
      <Route path="/register" element={!user ? <Register /> : <Navigate to="/dashboard" replace />} />

      {/* All app pages inside Layout (sidebar) */}
      <Route element={<RequireAuth><Layout /></RequireAuth>}>
        <Route path="/dashboard"    element={<DashboardRoute />} />
        <Route path="/files"        element={<FilesList />} />
        <Route path="/files/:id"    element={<FileDetail />} />
        <Route path="/submit"       element={<RequireAuth roles={['citizen']}><SubmitApplication /></RequireAuth>} />
        <Route path="/beneficiaries" element={<RequireAuth roles={['officer','admin','auditor']}><Beneficiaries /></RequireAuth>} />
        <Route path="/finance"      element={<RequireAuth roles={['officer','admin','auditor']}><Finance /></RequireAuth>} />
        <Route path="/procurement"  element={<Procurement />} />
        <Route path="/ledger"       element={<RequireAuth roles={['admin','auditor']}><LedgerPage /></RequireAuth>} />
        <Route path="/grievances"   element={<Grievances />} />
        <Route path="/grievances/:id" element={<GrievanceDetail />} />
        <Route path="/documents"    element={<Documents />} />
        <Route path="/analytics"    element={<RequireAuth roles={['officer','admin','auditor']}><Analytics /></RequireAuth>} />
        <Route path="/projects"     element={<Projects />} />
        <Route path="/fraud"        element={<RequireAuth roles={['admin','auditor']}><FraudAnalysis /></RequireAuth>} />
        <Route path="/contractor"   element={<RequireAuth roles={['contractor']}><ContractorDashboard /></RequireAuth>} />
        <Route path="/accountability" element={<Accountability />} />
        <Route path="/works"        element={<Works />} />
        <Route path="/rep-calls"    element={<RequireAuth roles={['representative','admin']}><RepInbox /></RequireAuth>} />
      </Route>

      {/* Public pages: open to everyone, with or without login */}
      <Route element={<Layout />}>
        <Route path="/public"       element={<PublicTransparency />} />
        <Route path="/charter"      element={<CitizenCharter />} />
        <Route path="/roles"        element={<Roles />} />
        <Route path="/scorecard"    element={<Scorecard />} />
        <Route path="/whistleblower" element={<Whistleblower />} />
        <Route path="/budget"       element={<BudgetTracker />} />
        <Route path="/social-audit" element={<SocialAudit />} />
        <Route path="/pb"           element={<ParticipatoryBudget />} />
        <Route path="/promises"     element={<Promises />} />
        <Route path="/representatives" element={<Representatives />} />
        <Route path="/open-data"    element={<OpenData />} />
      </Route>

      <Route path="/"  element={<Navigate to={user ? '/dashboard' : '/login'} replace />} />
      <Route path="*"  element={<Navigate to={user ? '/dashboard' : '/login'} replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter>
        <AuthProvider>
          <ScrollToTop />
          <AppRoutes />
          <VoiceAssistant />
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
