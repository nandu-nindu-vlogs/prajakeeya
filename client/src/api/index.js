import axios from 'axios';
import { t } from '../i18n';

const api = axios.create({ baseURL: '/api' });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401 && localStorage.getItem('token')) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
    }
    // Show server error messages in the chosen language when a translation exists
    if (err.response?.data?.error) err.response.data.error = t(err.response.data.error);
    return Promise.reject(err);
  }
);

export default api;

// Auth
export const login = (data) => api.post('/auth/login', data);
export const register = (data) => api.post('/auth/register', data);
export const getMe = () => api.get('/auth/me');

// Files
export const getFiles = () => api.get('/files');
export const getFile = (id) => api.get(`/files/${id}`);
export const submitFile = (data) => api.post('/files', data);
export const actionFile = (id, data) => api.patch(`/files/${id}/action`, data);
export const getFileStats = () => api.get('/files/public/stats');

// Beneficiaries
export const getBeneficiaries = () => api.get('/beneficiaries');
export const addBeneficiary = (data) => api.post('/beneficiaries', data);
export const verifyBeneficiary = (id, data) => api.patch(`/beneficiaries/${id}/verify`, data);
export const transferBeneficiary = (id, data) => api.patch(`/beneficiaries/${id}/transfer`, data);

// Procurement / Tenders
export const getTenders = () => api.get('/tenders');
export const getTenderDetail = (id) => api.get(`/tenders/${id}`);
export const createTender = (data) => api.post('/tenders', data);
export const awardTender = (id) => api.post(`/tenders/${id}/award`);
// Contractor bidding
export const submitBid = (tenderId, data) => api.post(`/tenders/${tenderId}/bid`, data);
export const getMyBids = () => api.get('/tenders/contractor/my-bids');
export const getContractorProfile = () => api.get('/tenders/contractor/profile');
export const updateContractorProfile = (data) => api.put('/tenders/contractor/profile', data);

// Finance
export const getPOs = () => api.get('/finance/pos');
export const createPO = (data) => api.post('/finance/pos', data);
export const submitGR = (id, data) => api.post(`/finance/pos/${id}/gr`, data);
export const submitInvoice = (id, data) => api.post(`/finance/pos/${id}/invoice`, data);
export const getBudget = () => api.get('/finance/budget');

// Ledger
export const getLedger = (params) => api.get('/ledger', { params });
export const getPublicLedger = () => api.get('/ledger/public');
export const verifyChain = () => api.get('/ledger/verify');

// Dashboard
export const getPublicDashboard = () => api.get('/dashboard/public');
export const getAdminDashboard = () => api.get('/dashboard/admin');
export const getOfficerDashboard = () => api.get('/dashboard/officer');
export const resolveAlert = (id) => api.patch(`/dashboard/alerts/${id}/resolve`);

// Grievances
export const getGrievances = () => api.get('/grievances');
export const getGrievance = (id) => api.get(`/grievances/${id}`);
export const createGrievance = (data) => api.post('/grievances', data);
export const respondGrievance = (id, data) => api.post(`/grievances/${id}/respond`, data);
export const escalateGrievance = (id) => api.post(`/grievances/${id}/escalate`);
export const getGrievanceStats = () => api.get('/grievances/stats');

// Documents (instant delivery)
export const generateDocument = (data) => api.post('/documents/generate', data);
export const getMyDocuments = () => api.get('/documents/my');
export const getDocument = (id) => api.get(`/documents/${id}`);
export const getAvailableDocTypes = () => api.get('/documents/types/available');

// Analytics
export const getAnalyticsOverview = () => api.get('/analytics/overview');
export const getSlaAnalytics = () => api.get('/analytics/sla');
export const getOfficerAnalytics = () => api.get('/analytics/officers');
export const getFraudAnalytics = () => api.get('/analytics/fraud');

// Projects (public — no auth required to view)
export const getProjects = (params) => api.get('/projects', { params });
export const getProjectStats = () => api.get('/projects/stats');
export const getProjectDetail = (id) => api.get(`/projects/${id}`);
export const fileObjection = (id, data) => api.post(`/projects/${id}/objections`, data);
export const respondToObjection = (id, objId, data) => api.post(`/projects/${id}/respond/${objId}`, data);
export const postProjectUpdate = (id, data) => api.post(`/projects/${id}/updates`, data);
export const getMyContractorProjects = () => api.get('/projects/contractor/my');

// ── Accountability ──────────────────────────────────────────────────────────
export const getRejectionReasons = () => api.get('/files/rejection-reasons');
export const fileAppeal = (id, data) => api.post(`/files/${id}/appeal`, data);
export const rateFile = (id, data) => api.post(`/files/${id}/rate`, data);
export const getAppeals = () => api.get('/files/appeals/list');
export const decideAppeal = (id, data) => api.patch(`/files/appeals/${id}/decide`, data);
export const getCompensation = () => api.get('/files/compensation/list');
export const payCompensation = (id) => api.patch(`/files/compensation/${id}/pay`);
export const getServices = () => api.get('/accountability/services');
export const getOfficerScorecards = () => api.get('/accountability/scorecard/officers');
export const getDeptScorecards = () => api.get('/accountability/scorecard/departments');
export const getDelegations = () => api.get('/accountability/delegations');
export const getOfficers = () => api.get('/accountability/officers');
export const createDelegation = (data) => api.post('/accountability/delegations', data);
export const revokeDelegation = (id) => api.patch(`/accountability/delegations/${id}/revoke`);
export const submitTip = (data) => api.post('/accountability/whistleblower', data);
export const getTipStatus = (code) => api.get(`/accountability/whistleblower/status/${encodeURIComponent(code)}`);
export const getTips = () => api.get('/accountability/whistleblower');
export const updateTip = (id, data) => api.patch(`/accountability/whistleblower/${id}`, data);
export const getNotifications = () => api.get('/accountability/notifications');
export const runSla = () => api.post('/accountability/sla/run');

// ── Works: milestones, contractors, ownership ──────────────────────────────
export const uploadEvidence = (file, fields = {}) => {
  const fd = new FormData();
  fd.append('file', file);
  Object.entries(fields).forEach(([k, v]) => v != null && fd.append(k, v));
  return api.post('/uploads', fd);
};
export const getMilestones = (projectId) => api.get(`/works/projects/${projectId}/milestones`);
export const createMilestone = (projectId, data) => api.post(`/works/projects/${projectId}/milestones`, data);
export const submitMilestoneProof = (id, file, fields = {}) => {
  const fd = new FormData();
  fd.append('file', file);
  Object.entries(fields).forEach(([k, v]) => v != null && fd.append(k, v));
  return api.post(`/works/milestones/${id}/proof`, fd);
};
export const inspectMilestone = (id, data) => api.patch(`/works/milestones/${id}/inspect`, data);
export const getContractorScores = () => api.get('/works/contractors');
export const debarContractor = (id, data) => api.post(`/works/contractors/${id}/debar`, data);
export const liftDebarment = (id, data) => api.patch(`/works/debarments/${id}/lift`, data);
export const getMyOwnership = () => api.get('/works/ownership/me');
export const saveMyOwnership = (owners) => api.put('/works/ownership/me', { owners });
export const getOwnershipRegister = () => api.get('/works/ownership');
export const getOwnershipFlags = () => api.get('/works/ownership/flags');
export const openBids = (id) => api.post(`/tenders/${id}/open`);

// ── Transparency ───────────────────────────────────────────────────────────
export const getWards = (params) => api.get('/wards', { params });
export const getSocialAudits = (params) => api.get('/social-audits', { params });
export const getSocialAudit = (id) => api.get(`/social-audits/${id}`);
export const createSocialAudit = (data) => api.post('/social-audits', data);
export const respondSocialAudit = (itemId, data) => api.post(`/social-audits/items/${itemId}/respond`, data);
export const closeSocialAudit = (id) => api.patch(`/social-audits/${id}/close`);
export const getRedFlags = () => api.get('/red-flags');
export const getBudgetTracker = (params) => api.get('/budget-tracker', { params });
export const getPbCycles = (params) => api.get('/pb/cycles', { params });
export const getPbCycle = (id) => api.get(`/pb/cycles/${id}`);
export const createPbCycle = (data) => api.post('/pb/cycles', data);
export const proposePb = (id, data) => api.post(`/pb/cycles/${id}/proposals`, data);
export const votePb = (proposalId) => api.post(`/pb/proposals/${proposalId}/vote`);
export const advancePb = (id) => api.patch(`/pb/cycles/${id}/advance`);
export const getPromises = (params) => api.get('/promises', { params });
export const getLedgerAnchors = () => api.get('/ledger-anchors');
export const anchorLedger = () => api.post('/ledger-anchors');

// ── MLA / MP constituencies, calendars and calls ─────────────────────────────
export const updateMe = (data) => api.patch('/auth/me', data);
export const getConstituencies = () => api.get('/reps/constituencies');
export const getReps = (params) => api.get('/reps', { params });
export const getRepCalendar = (id) => api.get(`/reps/${id}/calendar`);
export const getCallCategories = () => api.get('/reps/categories');
export const bookRepCall = (id, data) => api.post(`/reps/${id}/calls`, data);
export const getMyRepCalls = () => api.get('/reps/calls/mine');
export const cancelRepCall = (id) => api.post(`/reps/calls/${id}/cancel`);
export const getRepInbox = () => api.get('/reps/calls/inbox');
export const confirmRepCall = (id, note) => api.post(`/reps/calls/${id}/confirm`, { note });
export const declineRepCall = (id, reason) => api.post(`/reps/calls/${id}/decline`, { reason });
export const completeRepCall = (id, outcome) => api.post(`/reps/calls/${id}/complete`, { outcome });
export const addRepEvent = (id, data) => api.post(`/reps/${id}/events`, data);
export const deleteRepEvent = (id) => api.delete(`/reps/events/${id}`);
