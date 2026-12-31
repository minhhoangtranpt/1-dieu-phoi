// ============================================================================
// Trang Điều phối viên độc lập — Hệ thống Chuyển ngữ & Đánh giá Chuyên gia
// - Sử dụng bộ câu hỏi hoàn toàn ĐỘNG trên Firestore (không gắn cứng trong code)
// - Kết nối dự án Firebase: danh-gia-chuyen-gia
// - Chỉ cho phép các Email Điều phối viên được cấp quyền đăng nhập bằng Google
// - 5 mục chính: BỘ CÂU HỎI | DỊCH XUÔI | DỊCH NGƯỢC | ĐÁNH GIÁ CHUYÊN GIA | QUẢN LÝ TÀI KHOẢN
// - Thanh điều hướng có thể thu gọn + mục Link mời gọn gàng (nút ⋯ mở Sửa)
// - Không tính tài khoản Điều phối viên vào thống kê các vai trò khác
// - Bản dịch xuôi tổng hợp: tách bạch Xem & Chỉnh sửa, tự động lưu nháp,
//   bắt buộc điền đủ toàn bộ các mục mới được bấm Đồng bộ sang Dịch ngược & Chuyên gia
// - Đánh giá chuyên gia: tính TB, I-CVI, S-CVI/Ave từ đúng phiên bản tổng hợp mới nhất
// ============================================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc,
  deleteDoc,
  writeBatch,
  onSnapshot,
  collection,
  getDocs,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// ============================================================================
// 1. CẤU HÌNH FIREBASE, PHÂN QUYỀN & HỆ MÀU NÚT
// ============================================================================
const MANUAL_FIREBASE_CONFIG = {
  apiKey: "AIzaSyDhlUU3XIV2I2diaaQQ4NQ4MihOAv_Dzek",
  authDomain: "danh-gia-chuyen-gia.firebaseapp.com",
  projectId: "danh-gia-chuyen-gia",
  storageBucket: "danh-gia-chuyen-gia.firebasestorage.app",
  messagingSenderId: "194198943170",
  appId: "1:194198943170:web:200d76936ccc407338125b",
  measurementId: "G-BB8PF7V7RF"
};

const appId = typeof __app_id !== 'undefined' ? __app_id : 'danh-gia-chuyen-gia';
const firebaseConfig =
  typeof __firebase_config !== 'undefined'
    ? JSON.parse(__firebase_config)
    : MANUAL_FIREBASE_CONFIG;

// Danh sách Email Google được phép đăng nhập vào trang Điều phối viên
const ALLOWED_COORDINATOR_EMAILS = [
  'hoangtran1483@gmail.com',
  'nghiencuukhoahoc.ltv@gmail.com'
];

const SIDEBAR_STORAGE_KEY = 'beaton_custom_coordinator_sidebar_collapsed';

// Hệ màu nút thống nhất cho tất cả các tab trên trang Điều phối viên
const BTN = {
  tabActive: 'bg-sky-500 text-white border border-sky-600 shadow-sm',
  tabIdle: 'bg-white text-sky-900 border border-sky-200 hover:bg-sky-50',
  excelPrimary: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm',
  excelCompact: 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200',
  editPrimary: 'bg-amber-500 hover:bg-amber-600 text-white shadow-sm',
  editCompact: 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200',
  view: 'bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200',
  syncPrimary: 'bg-sky-600 hover:bg-sky-700 text-white shadow-sm',
  dangerCompact: 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200',
  neutral: 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-300'
};

const NAV_ITEMS = [
  { key: 'questions', label: 'BỘ CÂU HỎI' },
  { key: 'forward', label: 'DỊCH XUÔI' },
  { key: 'back', label: 'DỊCH NGƯỢC' },
  { key: 'expert', label: 'ĐÁNH GIÁ CHUYÊN GIA' },
  { key: 'accounts', label: 'QUẢN LÝ TÀI KHOẢN' }
];

const INVITE_LINK_ITEMS = [
  { key: 'forward', label: 'Dịch xuôi' },
  { key: 'back', label: 'Dịch ngược' },
  { key: 'expert', label: 'Chuyên gia' }
];

const SCORE_RUBRIC = [
  {
    score: 1,
    level: 'Không liên quan',
    relevance: 'Không liên quan',
    clarity: 'Không rõ ràng',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200'
  },
  {
    score: 2,
    level: 'Cần chỉnh sửa nhiều',
    relevance: 'Cần chỉnh sửa nhiều',
    clarity: 'Cần chỉnh sửa nhiều',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200'
  },
  {
    score: 3,
    level: 'Có liên quan nhưng cần chỉnh sửa ít',
    relevance: 'Có liên quan nhưng cần chỉnh sửa ít',
    clarity: 'Rõ ràng nhưng cần chỉnh sửa ít',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200'
  },
  {
    score: 4,
    level: 'Rất liên quan',
    relevance: 'Rất liên quan',
    clarity: 'Rất rõ ràng',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200'
  }
];

const DEFAULT_PROJECT_CONFIG = {
  title: 'Hệ thống Chuyển ngữ & Đánh giá Chuyên gia',
  sourceLang: 'Tiếng Anh',
  targetLang: 'Tiếng Việt',
  description: ''
};

// ============================================================================
// 2. BIẾN KẾT NỐI FIRESTORE & TRẠNG THÁI ỨNG DỤNG
// ============================================================================
let app = null;
let auth = null;
let db = null;
let fbUser = null;
let isCloudConnected = false;
let activeUnsubscribers = [];
let sheetJsPromise = null;
let synthesisAutoSaveTimer = null;
let isSynthesisAutoSaving = false;
let hasQueuedSynthesisSave = false;

const state = {
  currentUser: null,
  sidebarCollapsed: false,
  openInviteMenuKey: null,
  activeTab: 'questions',       // 'questions' | 'forward' | 'back' | 'expert' | 'accounts'
  forwardSubTab: 'overview',    // 'overview' | 'submissions' | 'synthesis'
  backSubTab: 'overview',       // 'overview' | 'submissions'
  expertSubTab: 'overview',     // 'overview' | 'submissions'
  forwardSubFilter: 'ALL',
  backSubFilter: 'ALL',
  expertSubFilter: 'ALL',
  questionsMode: 'view',        // 'view' | 'edit'
  questionsDraft: null,         // Mảng câu hỏi đang chỉnh sửa [{ id, groupLabel, source, note }]
  projectConfigDraft: null,     // { title, sourceLang, targetLang, description }
  synthesisMode: 'view',        // 'view' | 'edit'
  synthesisFilter: 'ALL',       // 'ALL' | 'UNFINISHED'
  submittedModalKind: 'forward',
  submittedModalFilterKey: 'ALL',
  projectConfig: { ...DEFAULT_PROJECT_CONFIG },
  accounts: [],
  items: {},                    // Hoàn toàn ĐỘNG từ Firestore collection beaton_items
  inviteLinks: { forward: '', back: '', expert: '' },
  forwardDraftsByUser: {},
  backDraftsByUser: {},
  expertDraftsByUser: {},
  forwardSubmissions: [],
  backSubmissions: [],
  expertSubmissions: [],
  synthesisDoc: null,
  synthesisVersions: [],
  localSynthesisDrafts: {}      // { [itemId]: { text?, note? } }
};

function isCloudReady() {
  return Boolean(isCloudConnected && db && fbUser);
}

// Đường dẫn Firestore đồng bộ cho toàn bộ hệ thống (coordinator, forward, back, expert)
function getAccountsCol() {
  return collection(db, 'artifacts', appId, 'public', 'data', 'beaton_accounts');
}
function getAccountDoc(id) {
  return doc(db, 'artifacts', appId, 'public', 'data', 'beaton_accounts', id);
}
function getItemsCol() {
  return collection(db, 'artifacts', appId, 'public', 'data', 'beaton_items');
}
function getItemDoc(id) {
  return doc(db, 'artifacts', appId, 'public', 'data', 'beaton_items', id);
}
function getProjectConfigDoc() {
  return doc(db, 'artifacts', appId, 'public', 'data', 'beaton_meta', 'project_config');
}
function getForwardDraftsCol() {
  return collection(db, 'artifacts', appId, 'public', 'data', 'beaton_forward_drafts');
}
function getBackDraftsCol() {
  return collection(db, 'artifacts', appId, 'public', 'data', 'beaton_back_drafts');
}
function getExpertDraftsCol() {
  return collection(db, 'artifacts', appId, 'public', 'data', 'beaton_expert_drafts');
}
function getSubmissionHistoryCol() {
  return collection(db, 'artifacts', appId, 'public', 'data', 'beaton_submission_history');
}
function getForwardSynthesisDoc() {
  return doc(db, 'artifacts', appId, 'public', 'data', 'beaton_meta', 'forward_synthesis');
}
function getInviteLinksDoc() {
  return doc(db, 'artifacts', appId, 'public', 'data', 'beaton_meta', 'invite_links');
}
function getSynthesisVersionsCol() {
  return collection(db, 'artifacts', appId, 'public', 'data', 'beaton_synthesis_versions');
}
function getSynthesisVersionDoc(versionId) {
  return doc(db, 'artifacts', appId, 'public', 'data', 'beaton_synthesis_versions', versionId);
}

// ============================================================================
// 3. TIỆN ÍCH CHUNG
// ============================================================================
function getProjectTitle() {
  return String((state.projectConfig && state.projectConfig.title) || DEFAULT_PROJECT_CONFIG.title).trim();
}

function getSourceLangLabel() {
  return String((state.projectConfig && state.projectConfig.sourceLang) || 'Tiếng Anh').trim();
}

function getTargetLangLabel() {
  return String((state.projectConfig && state.projectConfig.targetLang) || 'Tiếng Việt').trim();
}

function updateProjectTitleDOM() {
  const title = getProjectTitle();
  document.title = `Điều phối viên | ${title}`;
  const headerTitle = document.getElementById('header-project-title');
  if (headerTitle) headerTitle.textContent = title;
  const loginTitle = document.getElementById('login-project-title');
  if (loginTitle) loginTitle.textContent = title;
}

function getUserEmail(user) {
  if (!user) return '';
  if (user.email) return String(user.email).trim().toLowerCase();
  if (Array.isArray(user.providerData)) {
    const withEmail = user.providerData.find(p => p && p.email);
    if (withEmail) return String(withEmail.email).trim().toLowerCase();
  }
  return '';
}

function isAllowedCoordinatorEmail(email) {
  return ALLOWED_COORDINATOR_EMAILS.includes(String(email || '').trim().toLowerCase());
}

function isCoordinatorDraftOrSubmission(rec) {
  if (!rec) return false;
  const email = String(
    rec.submittedByEmail || rec.translatorEmail || rec.expertEmail || rec.email || ''
  ).trim().toLowerCase();
  if (email && isAllowedCoordinatorEmail(email)) return true;

  const uidCandidates = [rec.submittedByUid, rec.translatorKey, rec.translatorId, rec.expertKey, rec.expertId, rec.id]
    .filter(Boolean)
    .map(String);
  if (uidCandidates.length > 0) {
    const acc = state.accounts.find(a =>
      uidCandidates.includes(String(a.id || '')) || uidCandidates.includes(String(a.authUid || ''))
    );
    if (acc && isAllowedCoordinatorEmail(acc.email)) return true;
  }
  return false;
}

function getNonCoordinatorForwardSubmissions() {
  return state.forwardSubmissions.filter(s => !isCoordinatorDraftOrSubmission(s));
}
function getNonCoordinatorBackSubmissions() {
  return state.backSubmissions.filter(s => !isCoordinatorDraftOrSubmission(s));
}
function getNonCoordinatorExpertSubmissions() {
  return state.expertSubmissions.filter(s => !isCoordinatorDraftOrSubmission(s));
}

function sortAccountsList(list) {
  return [...list].sort((a, b) => {
    const ta = getTimestampMs(a.lastAccessAt);
    const tb = getTimestampMs(b.lastAccessAt);
    if (tb !== ta) return tb - ta;
    return String(a.name || a.email || '').localeCompare(String(b.name || b.email || ''), 'vi');
  });
}

function getOrderedItems() {
  return Object.values(state.items)
    .filter(i => i && i.id && i.id !== 'ATTRIBUTION')
    .sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999));
}

function getOrderedItemIds() {
  return getOrderedItems().map(i => i.id);
}

function getDegreeAbbreviation(degree) {
  const raw = String(degree || '').trim();
  if (!raw) return '';
  const match = raw.match(/\(([^)]+)\)/);
  const abbr = (match ? match[1] : raw).trim();
  if (!abbr) return '';
  return abbr.endsWith('.') ? abbr : `${abbr}.`;
}

function formatFullNameWithDegree(name, degree = '') {
  const cleanName = String(name || '').trim();
  if (!cleanName) return '';
  const abbr = getDegreeAbbreviation(degree);
  if (!abbr) return cleanName;
  if (cleanName.toLowerCase().startsWith(abbr.toLowerCase())) return cleanName;
  return `${abbr} ${cleanName}`;
}

function getSubmissionDisplayName(sub, fallbackLabel = 'Thành viên') {
  if (!sub) return fallbackLabel;
  const baseName = String(sub.submittedBy || '').trim();
  let degree = sub.submittedByDegree || '';
  if (!degree) {
    const emailLower = String(sub.submittedByEmail || '').trim().toLowerCase();
    const matchedAcc = state.accounts.find(a =>
      (sub.translatorKey && (a.id === sub.translatorKey || a.authUid === sub.translatorKey)) ||
      (sub.expertKey && (a.id === sub.expertKey || a.authUid === sub.expertKey)) ||
      (emailLower && String(a.email || '').trim().toLowerCase() === emailLower)
    );
    if (matchedAcc && matchedAcc.degree) degree = matchedAcc.degree;
  }
  return formatFullNameWithDegree(baseName, degree) || sub.submittedByEmail || fallbackLabel;
}

function getTimestampMs(val) {
  if (!val) return 0;
  try {
    if (typeof val.toDate === 'function') return val.toDate().getTime();
    if (typeof val === 'object' && typeof val.seconds === 'number') return val.seconds * 1000;
    const d = new Date(val);
    return isNaN(d.getTime()) ? 0 : d.getTime();
  } catch (_) {
    return 0;
  }
}

function formatSavedTime(val) {
  const ms = getTimestampMs(val);
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  } catch (_) {
    return '';
  }
}

function getRubricItem(score) {
  return SCORE_RUBRIC.find(r => r.score === Number(score)) || null;
}

function stripLeadingNumber(text) {
  return String(text || '').replace(/^\s*\d+\.\s*/, '');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeAttr(str) {
  return String(str || '').replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

function makeFileSlug(str, fallback = 'BoCauHoi') {
  const clean = String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  return clean || fallback;
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const colors = {
    success: 'bg-emerald-600 text-white',
    error: 'bg-rose-600 text-white',
    info: 'bg-sky-700 text-white'
  };
  const toast = document.createElement('div');
  toast.className = `pointer-events-auto px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium transition-all duration-300 max-w-md ${colors[type] || colors.info}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 4500);
}

// ============================================================================
// 4. QUẢN LÝ MÀN HÌNH, ĐĂNG NHẬP GOOGLE & HỒ SƠ ĐIỀU PHỐI VIÊN
// ============================================================================
function hideLoadingScreen() {
  const loader = document.getElementById('loading-screen');
  if (loader) loader.classList.add('hidden');
}

function showLoginScreen(errorMessage = '') {
  hideLoadingScreen();
  const workEl = document.getElementById('workspace-wrapper');
  if (workEl) workEl.classList.add('hidden');
  const loginEl = document.getElementById('login-screen');
  if (loginEl) loginEl.classList.remove('hidden');

  const btn = document.getElementById('google-login-btn');
  const btnText = document.getElementById('google-login-btn-text');
  if (btn) btn.disabled = false;
  if (btnText) btnText.textContent = 'Đăng nhập bằng Google';

  const errBox = document.getElementById('login-error');
  if (errBox) {
    if (errorMessage) {
      errBox.textContent = errorMessage;
      errBox.classList.remove('hidden');
    } else {
      errBox.classList.add('hidden');
    }
  }
}

function showWorkspace() {
  hideLoadingScreen();
  const loginEl = document.getElementById('login-screen');
  if (loginEl) loginEl.classList.add('hidden');
  const workEl = document.getElementById('workspace-wrapper');
  if (workEl) workEl.classList.remove('hidden');
  applySidebarVisibility();
  updateProjectTitleDOM();
  updateHeaderUserBar();
  renderCoordinatorPage();
}

function updateHeaderUserBar() {
  const nameEl = document.getElementById('user-display-name');
  if (!nameEl || !state.currentUser) return;
  const email = getUserEmail(fbUser) || state.currentUser.email || '';
  const displayName = formatFullNameWithDegree(state.currentUser.name, state.currentUser.degree) || email || '—';
  nameEl.innerHTML = `
    <div class="text-xs font-bold text-sky-950 leading-tight">${escapeHtml(displayName)}</div>
    ${email ? `<div class="text-[11px] font-mono text-sky-700 leading-tight">${escapeHtml(email)}</div>` : ''}
  `;
}

function stopRealtimeListeners() {
  activeUnsubscribers.forEach(fn => {
    try { fn(); } catch (_) {}
  });
  activeUnsubscribers = [];
}

function formatGoogleAuthError(err) {
  if (!err || !err.code) return 'Đăng nhập bằng Google thất bại. Vui lòng thử lại.';
  switch (err.code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Bạn đã đóng cửa sổ đăng nhập Google trước khi hoàn tất.';
    case 'auth/operation-not-allowed':
      return 'Phương thức đăng nhập bằng Google chưa được kích hoạt trên Firebase Authentication.';
    case 'auth/unauthorized-domain':
      return 'Tên miền hiện tại chưa được cấp phép trong Firebase Authentication.';
    case 'auth/network-request-failed':
      return 'Lỗi kết nối mạng. Vui lòng kiểm tra Internet và thử lại.';
    default:
      return `Đăng nhập bằng Google thất bại (${err.code}).`;
  }
}

async function handleGoogleLogin() {
  const errBox = document.getElementById('login-error');
  const btn = document.getElementById('google-login-btn');
  const btnText = document.getElementById('google-login-btn-text');

  if (!auth) {
    showLoginScreen('Chưa kết nối được hệ thống xác thực.');
    return;
  }

  if (errBox) errBox.classList.add('hidden');
  if (btn) btn.disabled = true;
  if (btnText) btnText.textContent = 'Đang kết nối Google...';

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    console.error('Google login error:', err);
    if (err.code === 'auth/popup-blocked') {
      try {
        await signInWithRedirect(auth, provider);
        return;
      } catch (redirErr) {
        console.error('Google redirect login error:', redirErr);
        showLoginScreen(formatGoogleAuthError(redirErr));
      }
    } else {
      showLoginScreen(formatGoogleAuthError(err));
    }
  }
}

function initCoordinatorAuth() {
  try {
    state.sidebarCollapsed = localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
  } catch (_) {
    state.sidebarCollapsed = false;
  }

  document.addEventListener('click', (e) => {
    if (state.openInviteMenuKey && !e.target.closest('[data-invite-menu-wrap]')) {
      state.openInviteMenuKey = null;
      renderSidebarInviteLinks();
    }
  });

  if (!firebaseConfig || !firebaseConfig.apiKey) {
    isCloudConnected = false;
    const notice = document.getElementById('firebase-config-notice');
    if (notice) notice.classList.remove('hidden');
    showLoginScreen();
    return;
  }

  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    isCloudConnected = true;

    getRedirectResult(auth).catch((err) => {
      console.error('Google redirect result error:', err);
      showLoginScreen(formatGoogleAuthError(err));
    });

    let resolvedFirstAuth = false;
    const fallbackTimer = setTimeout(() => {
      if (!resolvedFirstAuth) showLoginScreen();
    }, 6000);

    onAuthStateChanged(auth, async (user) => {
      resolvedFirstAuth = true;
      clearTimeout(fallbackTimer);

      if (!user || user.isAnonymous) {
        if (user && user.isAnonymous) {
          try { await signOut(auth); } catch (_) {}
        }
        fbUser = null;
        state.currentUser = null;
        stopRealtimeListeners();
        showLoginScreen();
        return;
      }

      fbUser = user;
      try {
        await resolveCoordinatorUserProfile(user);
      } catch (err) {
        console.error('Lỗi tải hồ sơ Điều phối viên:', err);
        showLoginScreen('Không thể đọc dữ liệu phân quyền từ Firebase. Hãy kiểm tra Firestore Rules và thử lại.');
      }
    });
  } catch (err) {
    console.error('Lỗi khởi tạo Firebase:', err);
    isCloudConnected = false;
    showLoginScreen();
  }
}

async function resolveCoordinatorUserProfile(user) {
  const emailLower = getUserEmail(user);
  if (!isAllowedCoordinatorEmail(emailLower)) {
    await signOut(auth);
    showLoginScreen('Tài khoản Google này không có quyền Điều phối viên.');
    return;
  }

  const snap = await getDocs(getAccountsCol());
  const allAccounts = [];
  snap.forEach(d => allAccounts.push({ id: d.id, ...d.data() }));

  let matched = allAccounts.find(
    a => a.id === user.uid || a.authUid === user.uid || (a.email && a.email.trim().toLowerCase() === emailLower)
  );

  const nowIso = new Date().toISOString();
  if (!matched) {
    matched = {
      id: user.uid,
      authUid: user.uid,
      email: emailLower,
      role: 'coordinator',
      name: user.displayName || emailLower.split('@')[0] || 'Điều phối viên',
      degree: '',
      specialty: '',
      org: '',
      profileCompleted: true,
      lastAccessAt: nowIso
    };
    await setDoc(getAccountDoc(user.uid), matched, { merge: true });
    allAccounts.push(matched);
  } else {
    matched.role = 'coordinator';
    matched.authUid = user.uid;
    matched.email = emailLower;
    matched.profileCompleted = true;
    matched.lastAccessAt = nowIso;
    try {
      await setDoc(getAccountDoc(matched.id), {
        role: 'coordinator',
        authUid: user.uid,
        email: emailLower,
        profileCompleted: true,
        lastAccessAt: nowIso
      }, { merge: true });
    } catch (_) {}
  }

  state.accounts = sortAccountsList(allAccounts);
  state.currentUser = matched;
  startRealtimeListeners();
  showWorkspace();
}

function openProfileEditModal() {
  if (!state.currentUser) return;
  const nameEl = document.getElementById('edit-profile-name');
  const degreeEl = document.getElementById('edit-profile-degree');
  const specEl = document.getElementById('edit-profile-specialty');
  const orgEl = document.getElementById('edit-profile-org');
  const emailEl = document.getElementById('edit-profile-email');
  const errEl = document.getElementById('edit-profile-error');
  const btnEl = document.getElementById('edit-profile-submit-btn');

  if (nameEl) nameEl.value = state.currentUser.name || '';
  if (degreeEl) degreeEl.value = state.currentUser.degree || '';
  if (specEl) specEl.value = state.currentUser.specialty || '';
  if (orgEl) orgEl.value = state.currentUser.org || '';
  if (emailEl) emailEl.value = getUserEmail(fbUser) || state.currentUser.email || '';
  if (errEl) errEl.classList.add('hidden');
  if (btnEl) {
    btnEl.disabled = false;
    btnEl.textContent = 'Lưu thông tin';
  }
  openModal('profile-edit-modal');
  if (nameEl) setTimeout(() => nameEl.focus(), 50);
}

async function handleProfileEditSubmit(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  if (!state.currentUser || !isCloudReady()) {
    showToast('Chưa kết nối máy chủ dữ liệu.', 'error');
    return;
  }

  const nameEl = document.getElementById('edit-profile-name');
  const degreeEl = document.getElementById('edit-profile-degree');
  const specEl = document.getElementById('edit-profile-specialty');
  const orgEl = document.getElementById('edit-profile-org');
  const errEl = document.getElementById('edit-profile-error');
  const btnEl = document.getElementById('edit-profile-submit-btn');

  const fullName = (nameEl ? nameEl.value : '').trim();
  const degreeVal = (degreeEl ? degreeEl.value : '').trim();
  const specialtyVal = (specEl ? specEl.value : '').trim();
  const orgVal = (orgEl ? orgEl.value : '').trim();

  if (!fullName) {
    if (errEl) {
      errEl.textContent = 'Vui lòng nhập đầy đủ họ và tên của bạn.';
      errEl.classList.remove('hidden');
    }
    if (nameEl) nameEl.focus();
    return;
  }

  if (errEl) errEl.classList.add('hidden');
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = 'Đang lưu...';
  }

  const accountId = state.currentUser.id || fbUser.uid;
  const lockedEmail = getUserEmail(fbUser) || (state.currentUser.email || '').trim().toLowerCase();
  const patch = {
    name: fullName,
    degree: degreeVal,
    specialty: specialtyVal,
    org: orgVal,
    email: lockedEmail,
    role: 'coordinator',
    authUid: fbUser.uid,
    profileCompleted: true
  };

  try {
    await setDoc(getAccountDoc(accountId), patch, { merge: true });
    state.currentUser = { ...state.currentUser, ...patch };
    updateHeaderUserBar();
    closeModal('profile-edit-modal');
    showToast('Đã cập nhật thông tin cá nhân thành công.', 'success');
  } catch (err) {
    console.error('Lỗi cập nhật thông tin Điều phối viên:', err);
    if (errEl) {
      errEl.textContent = 'Không thể lưu thông tin. Vui lòng thử lại.';
      errEl.classList.remove('hidden');
    }
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = 'Lưu thông tin';
    }
  }
}

async function handleLogout() {
  clearTimeout(synthesisAutoSaveTimer);
  stopRealtimeListeners();
  state.currentUser = null;
  state.localSynthesisDrafts = {};
  state.questionsDraft = null;
  state.projectConfigDraft = null;
  try {
    if (auth) await signOut(auth);
  } catch (err) {
    console.error('Sign out error:', err);
  }
  showLoginScreen();
  showToast('Đã đăng xuất khỏi tài khoản.', 'info');
}

// ============================================================================
// 5. ĐỒNG BỘ THỜI GIAN THỰC FIRESTORE
// ============================================================================
function startRealtimeListeners() {
  stopRealtimeListeners();
  if (!db || !fbUser) return;

  // 1. Cấu hình dự án / tên bộ câu hỏi
  const unsubProjectConfig = onSnapshot(
    getProjectConfigDoc(),
    (snap) => {
      const data = snap.exists() ? (snap.data() || {}) : {};
      state.projectConfig = {
        title: String(data.title || DEFAULT_PROJECT_CONFIG.title).trim(),
        sourceLang: String(data.sourceLang || DEFAULT_PROJECT_CONFIG.sourceLang).trim(),
        targetLang: String(data.targetLang || DEFAULT_PROJECT_CONFIG.targetLang).trim(),
        description: String(data.description || '').trim(),
        updatedAt: data.updatedAt || ''
      };
      updateProjectTitleDOM();
      if (state.currentUser) smartRefreshUI();
    },
    (err) => console.error('Project config snapshot error:', err)
  );

  // 2. Tài khoản
  const unsubAccounts = onSnapshot(
    getAccountsCol(),
    (snap) => {
      const list = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() }));
      state.accounts = sortAccountsList(list);
      if (state.currentUser) {
        const updatedMe = state.accounts.find(a => a.id === state.currentUser.id || a.email === state.currentUser.email);
        if (updatedMe) state.currentUser = updatedMe;
        updateHeaderUserBar();
        smartRefreshUI();
      }
    },
    (err) => console.error('Accounts snapshot error:', err)
  );

  // 3. Danh sách câu hỏi gốc ĐỘNG (xây dựng lại hoàn toàn từ Firestore)
  const unsubItems = onSnapshot(
    getItemsCol(),
    (snap) => {
      const nextMap = {};
      let fallbackOrder = 0;
      snap.forEach(d => {
        const incoming = d.data() || {};
        nextMap[d.id] = {
          id: d.id,
          order: typeof incoming.order === 'number' ? incoming.order : fallbackOrder,
          group: String(incoming.group || '').trim(),
          groupLabel: String(incoming.groupLabel || '').trim(),
          source: String(incoming.source || ''),
          note: String(incoming.note || '')
        };
        fallbackOrder += 1;
      });
      state.items = nextMap;
      if (state.currentUser) smartRefreshUI();
    },
    (err) => console.error('Items snapshot error:', err)
  );

  // 4. Link mời
  const unsubInviteLinks = onSnapshot(
    getInviteLinksDoc(),
    (snap) => {
      const data = snap.exists() ? (snap.data() || {}) : {};
      state.inviteLinks = {
        forward: String(data.forward || '').trim(),
        back: String(data.back || '').trim(),
        expert: String(data.expert || '').trim()
      };
      if (state.currentUser) renderSidebarInviteLinks();
    },
    (err) => console.error('Invite links snapshot error:', err)
  );

  // 5. Bản nháp Dịch xuôi
  const unsubForwardDrafts = onSnapshot(
    getForwardDraftsCol(),
    (snap) => {
      const map = {};
      snap.forEach(d => { map[d.id] = { id: d.id, ...d.data() }; });
      state.forwardDraftsByUser = map;
      if (state.currentUser) smartRefreshUI();
    },
    (err) => console.error('Forward drafts snapshot error:', err)
  );

  // 6. Bản nháp Dịch ngược
  const unsubBackDrafts = onSnapshot(
    getBackDraftsCol(),
    (snap) => {
      const map = {};
      snap.forEach(d => { map[d.id] = { id: d.id, ...d.data() }; });
      state.backDraftsByUser = map;
      if (state.currentUser) smartRefreshUI();
    },
    (err) => console.error('Back drafts snapshot error:', err)
  );

  // 7. Bản nháp Đánh giá chuyên gia
  const unsubExpertDrafts = onSnapshot(
    getExpertDraftsCol(),
    (snap) => {
      const map = {};
      snap.forEach(d => { map[d.id] = { id: d.id, ...d.data() }; });
      state.expertDraftsByUser = map;
      if (state.currentUser) smartRefreshUI();
    },
    (err) => console.error('Expert drafts snapshot error:', err)
  );

  // 8. Toàn bộ lịch sử nộp (Dịch xuôi / Dịch ngược / Chuyên gia Bộ câu hỏi / Chuyên gia Tùy chọn)
  const unsubHistory = onSnapshot(
    getSubmissionHistoryCol(),
    (snap) => {
      const fwd = [];
      const bck = [];
      const exp = [];
      const expCustom = [];
      snap.forEach(d => {
        const rec = { id: d.id, ...d.data() };
        const rk = String(rec.roleKey || '').trim().toLowerCase();
        if (rk === 'back' || rk === 'bt1' || rk === 'bt2') bck.push(rec);
        else if (rk === 'expert_custom') expCustom.push(rec);
        else if (rk === 'expert_forward' || rk === 'expert') exp.push(rec);
        else fwd.push(rec);
  // 8. Toàn bộ lịch sử nộp (Dịch xuôi / Dịch ngược / Chuyên gia)
  const unsubHistory = onSnapshot(
    getSubmissionHistoryCol(),
    (snap) => {
      const fwd = [];
      const bck = [];
      const exp = [];
      snap.forEach(d => {
        const rec = { id: d.id, ...d.data() };
        const rk = String(rec.roleKey || '').trim().toLowerCase();
        if (rk === 'back' || rk === 'bt1' || rk === 'bt2') bck.push(rec);
        else if (rk === 'expert_forward' || rk === 'expert') exp.push(rec);
        else if (rk !== 'expert_custom') fwd.push(rec);
      });
      const sortDesc = (a, b) => getTimestampMs(b.serverTimestamp || b.submittedAt) - getTimestampMs(a.serverTimestamp || a.submittedAt);
      fwd.sort(sortDesc);
      bck.sort(sortDesc);
      exp.sort(sortDesc);

      state.forwardSubmissions = fwd;
      state.backSubmissions = bck;
      state.expertSubmissions = exp;

      if (state.currentUser) {
        smartRefreshUI();
        const modal = document.getElementById('submitted-preview-modal');
        if (modal && !modal.classList.contains('hidden')) {
          renderSubmittedModalContent();
        }
      }
    },
    (err) => console.error('Submission history snapshot error:', err)
  );

  // 9. Bản dịch xuôi tổng hợp
  const unsubSynthesis = onSnapshot(
    getForwardSynthesisDoc(),
    (snap) => {
      state.synthesisDoc = snap.exists() ? (snap.data() || null) : null;
      if (state.currentUser) smartRefreshUI();
    },
    (err) => console.error('Forward synthesis snapshot error:', err)
  );

  // 10. Lịch sử các phiên bản của Bản dịch xuôi tổng hợp
  const unsubSynVersions = onSnapshot(
    getSynthesisVersionsCol(),
    (snap) => {
      const list = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() }));
      list.sort((a, b) => {
        const na = Number(a.versionNumber) || 0;
        const nb = Number(b.versionNumber) || 0;
        if (nb !== na) return nb - na;
        return getTimestampMs(b.serverTimestamp || b.createdAt) - getTimestampMs(a.serverTimestamp || a.createdAt);
      });
      state.synthesisVersions = list;
      if (state.currentUser) smartRefreshUI();
    },
    (err) => console.error('Synthesis versions snapshot error:', err)
  );

  activeUnsubscribers = [
    unsubProjectConfig,
    unsubAccounts,
    unsubItems,
    unsubInviteLinks,
    unsubForwardDrafts,
    unsubBackDrafts,
    unsubExpertDrafts,
    unsubHistory,
    unsubSynthesis,
    unsubSynVersions
  ];
}

function smartRefreshUI() {
  const activeEl = document.activeElement;
  if (activeEl && (activeEl.hasAttribute('data-bind-question') || activeEl.hasAttribute('data-bind-project-config'))) {
    return;
  }
  const isTypingInSynthesis = activeEl && activeEl.hasAttribute('data-bind-synthesis');
  if (isTypingInSynthesis) {
    document.querySelectorAll('[data-bind-synthesis]').forEach(el => {
      if (el === activeEl) return;
      const [itemId, prop] = el.getAttribute('data-bind-synthesis').split(':');
      if (!(state.localSynthesisDrafts[itemId] && prop in state.localSynthesisDrafts[itemId])) {
        const savedVal = getSavedSynthesisEntry(itemId)[prop] || '';
        if (el.value !== savedVal) {
          el.value = savedVal;
          autoResizeTextarea(el);
        }
      }
    });
    updateSynthesisLiveProgressUI();
    return;
  }
  renderCoordinatorPage();
}

// ============================================================================
// 6. SIDEBAR THU GỌN & QUẢN LÝ LINK MỜI (NÚT ⋯ ẨN NÚT SỬA CĂN GIỮA)
// ============================================================================
function applySidebarVisibility() {
  const sidebar = document.getElementById('coordinator-sidebar');
  const toggleBtn = document.getElementById('sidebar-toggle-btn');
  if (sidebar) sidebar.classList.toggle('hidden', state.sidebarCollapsed);
  if (toggleBtn) toggleBtn.setAttribute('aria-expanded', state.sidebarCollapsed ? 'false' : 'true');
}

function toggleSidebar() {
  state.sidebarCollapsed = !state.sidebarCollapsed;
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, state.sidebarCollapsed ? '1' : '0');
  } catch (_) {}
  applySidebarVisibility();
}

function toggleInviteLinkMenu(key, event) {
  if (event) event.stopPropagation();
  state.openInviteMenuKey = state.openInviteMenuKey === key ? null : key;
  renderSidebarInviteLinks();
}

function renderSidebarInviteLinks() {
  const container = document.getElementById('sidebar-invite-links');
  if (!container) return;

  container.innerHTML = INVITE_LINK_ITEMS.map(item => {
    const url = (state.inviteLinks && state.inviteLinks[item.key]) || '';
    const hasLink = Boolean(url);
    const isMenuOpen = state.openInviteMenuKey === item.key;
    return `
      <div class="relative flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl border border-sky-100 bg-sky-50/40" data-invite-menu-wrap>
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-2 h-2 rounded-full shrink-0 ${hasLink ? 'bg-emerald-500' : 'bg-slate-300'}" title="${hasLink ? 'Đã có link mời' : 'Chưa dán link mời'}"></span>
          <span class="text-xs font-semibold text-sky-950 truncate" title="${hasLink ? escapeAttr(url) : 'Chưa dán link mời'}">${escapeHtml(item.label)}</span>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onclick="copyInviteLink('${item.key}')"
            class="px-2 py-1 text-[11px] font-semibold rounded-lg transition ${BTN.view}"
          >
            Sao chép
          </button>
          <button
            type="button"
            onclick="toggleInviteLinkMenu('${item.key}', event)"
            title="Tùy chọn"
            aria-label="Tùy chọn ${escapeAttr(item.label)}"
            class="w-7 h-7 flex items-center justify-center text-xs font-bold rounded-lg border border-sky-200 bg-white hover:bg-sky-50 text-sky-900 transition"
          >
            ⋯
          </button>
        </div>
        ${isMenuOpen ? `
          <div class="absolute right-2 top-full mt-1 z-30 w-24 bg-white rounded-xl border border-sky-200 shadow-lg p-1">
            <button
              type="button"
              onclick="openInviteLinkModal('${item.key}')"
              class="w-full px-2.5 py-1.5 text-xs font-semibold text-center rounded-lg transition ${BTN.editCompact}"
            >
              Sửa
            </button>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');
}

function openInviteLinkModal(key) {
  state.openInviteMenuKey = null;
  renderSidebarInviteLinks();

  const meta = INVITE_LINK_ITEMS.find(x => x.key === key);
  if (!meta) return;
  const titleEl = document.getElementById('invite-link-modal-title');
  const keyEl = document.getElementById('invite-link-key');
  const urlEl = document.getElementById('invite-link-url');
  const errEl = document.getElementById('invite-link-error');
  const btnEl = document.getElementById('invite-link-submit-btn');

  if (titleEl) titleEl.textContent = `Cập nhật Link mời — ${meta.label}`;
  if (keyEl) keyEl.value = key;
  if (urlEl) urlEl.value = (state.inviteLinks && state.inviteLinks[key]) || '';
  if (errEl) errEl.classList.add('hidden');
  if (btnEl) {
    btnEl.disabled = false;
    btnEl.textContent = 'Lưu link';
  }
  openModal('invite-link-modal');
  if (urlEl) setTimeout(() => urlEl.focus(), 50);
}

async function handleInviteLinkSubmit(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  if (!isCloudReady()) {
    showToast('Chưa kết nối máy chủ dữ liệu.', 'error');
    return;
  }

  const keyEl = document.getElementById('invite-link-key');
  const urlEl = document.getElementById('invite-link-url');
  const errEl = document.getElementById('invite-link-error');
  const btnEl = document.getElementById('invite-link-submit-btn');

  const key = (keyEl ? keyEl.value : '').trim();
  const url = (urlEl ? urlEl.value : '').trim();
  const meta = INVITE_LINK_ITEMS.find(x => x.key === key);
  if (!meta) return;

  if (url && !/^https?:\/\//i.test(url)) {
    if (errEl) {
      errEl.textContent = 'Đường dẫn phải bắt đầu bằng https:// hoặc http://';
      errEl.classList.remove('hidden');
    }
    if (urlEl) urlEl.focus();
    return;
  }

  if (errEl) errEl.classList.add('hidden');
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = 'Đang lưu...';
  }

  try {
    await setDoc(getInviteLinksDoc(), {
      [key]: url,
      updatedAt: new Date().toISOString(),
      updatedBy: getUserEmail(fbUser)
    }, { merge: true });
    state.inviteLinks[key] = url;
    renderSidebarInviteLinks();
    closeModal('invite-link-modal');
    showToast(url ? `Đã lưu link mời ${meta.label}.` : `Đã xóa link mời ${meta.label}.`, 'success');
  } catch (err) {
    console.error('Save invite link error:', err);
    if (errEl) {
      errEl.textContent = 'Không thể lưu đường dẫn lên hệ thống. Vui lòng thử lại.';
      errEl.classList.remove('hidden');
    }
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = 'Lưu link';
    }
  }
}

async function copyInviteLink(key) {
  const meta = INVITE_LINK_ITEMS.find(x => x.key === key);
  const url = (state.inviteLinks && state.inviteLinks[key]) || '';
  if (!url) {
    showToast(`Chưa có link mời cho ${meta ? meta.label : key}. Hãy bấm nút ⋯ → Sửa để dán link.`, 'error');
    return;
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(url);
    } else {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    showToast(`Đã sao chép link mời ${meta ? meta.label : ''}.`, 'success');
  } catch (_) {
    showToast('Không thể sao chép vào bộ nhớ tạm.', 'error');
  }
}

// ============================================================================
// 7. ĐIỀU HƯỚNG TAB & RENDER CHÍNH
// ============================================================================
async function setActiveTab(tab) {
  if (!NAV_ITEMS.some(x => x.key === tab)) return;
  if (state.activeTab === 'forward' && state.forwardSubTab === 'synthesis' && state.synthesisMode === 'edit') {
    await flushAutoSaveSynthesis();
    state.synthesisMode = 'view';
  }
  if (state.activeTab === 'questions' && state.questionsMode === 'edit') {
    state.questionsMode = 'view';
    state.questionsDraft = null;
  }
  state.activeTab = tab;
  renderCoordinatorPage();
}

async function setForwardSubTab(subTab) {
  if (state.forwardSubTab === 'synthesis' && state.synthesisMode === 'edit' && subTab !== 'synthesis') {
    await flushAutoSaveSynthesis();
    state.synthesisMode = 'view';
  }
  state.forwardSubTab = subTab;
  renderCoordinatorPage();
}

function setBackSubTab(subTab) {
  state.backSubTab = subTab;
  renderCoordinatorPage();
}

function setExpertSubTab(subTab) {
  state.expertSubTab = subTab;
  renderCoordinatorPage();
}

function setForwardSubFilter(key) {
  state.forwardSubFilter = key || 'ALL';
  renderCoordinatorPage();
}

function setBackSubFilter(key) {
  state.backSubFilter = key || 'ALL';
  renderCoordinatorPage();
}

function setExpertSubFilter(key) {
  state.expertSubFilter = key || 'ALL';
  renderCoordinatorPage();
}

function setCustomExpertSubFilter(key) {
  state.customExpertSubFilter = key || 'ALL';
  renderCoordinatorPage();
}

function renderSidebar() {
  const tabsEl = document.getElementById('sidebar-tabs');
  if (tabsEl) {
    tabsEl.innerHTML = NAV_ITEMS.map(item => {
      const active = state.activeTab === item.key;
      const countBadge = item.key === 'questions'
        ? `<span class="ml-auto px-2 py-0.5 text-[11px] rounded-full ${active ? 'bg-white/20 text-white' : 'bg-sky-100 text-sky-800'}">${getOrderedItemIds().length}</span>`
        : '';
      return `
        <button
          type="button"
          onclick="setActiveTab('${item.key}')"
          class="w-full text-left px-3 py-2 text-xs sm:text-sm font-bold rounded-xl transition flex items-center justify-between gap-2 ${
            active ? BTN.tabActive : 'text-sky-950 hover:bg-sky-50 border border-transparent'
          }"
        >
          <span>${item.label}</span>
          ${countBadge}
        </button>
      `;
    }).join('');
  }

  renderSidebarInviteLinks();

  const actionsEl = document.getElementById('sidebar-actions');
  if (actionsEl) {
    actionsEl.innerHTML = `
      <button type="button" onclick="openOriginalPreviewModal()" class="w-full text-left px-3 py-2 text-xs font-semibold rounded-xl transition ${BTN.view}">
        Xem bản gốc (${escapeHtml(getSourceLangLabel())})
      </button>
      <button type="button" onclick="openModal('export-modal')" class="w-full text-left px-3 py-2 text-xs font-semibold rounded-xl transition ${BTN.excelCompact}">
        Xuất dữ liệu
      </button>
    `;
  }
}

function renderCoordinatorPage() {
  if (!state.currentUser) return;
  renderSidebar();

  const main = document.getElementById('app-content');
  if (!main) return;

  if (state.activeTab === 'questions') {
    main.innerHTML = renderQuestionsSection();
    if (state.questionsMode === 'edit') {
      requestAnimationFrame(() => {
        document.querySelectorAll('#app-content textarea[data-bind-question]').forEach(autoResizeTextarea);
      });
    }
  } else if (state.activeTab === 'forward') {
    main.innerHTML = renderForwardSection();
    if (state.forwardSubTab === 'synthesis' && state.synthesisMode === 'edit') {
      requestAnimationFrame(() => {
        document.querySelectorAll('#app-content textarea[data-bind-synthesis]').forEach(autoResizeTextarea);
      });
    }
  } else if (state.activeTab === 'back') {
    main.innerHTML = renderBackSection();
  } else if (state.activeTab === 'expert') {
    main.innerHTML = renderExpertSection();
  } else if (state.activeTab === 'accounts') {
    main.innerHTML = renderAccountsSection();
  }
}

// ============================================================================
// 8C. MỤC 3: ĐÁNH GIÁ CHUYÊN GIA (Tổng hợp | Phiếu đã gửi)
// ============================================================================
function getLatestSynthesisVersionInfo() {
  const syn = state.synthesisDoc;
  if (!syn || !syn.publishedToExpert || !syn.publishedItems) return null;
  const latestVerDoc = state.synthesisVersions[0] || null;
  const versionId = String(
    syn.latestVersionId ||
    (latestVerDoc && latestVerDoc.id) ||
    (syn.publishedAt ? `pub_${syn.publishedAt}` : '')
  ).trim();
  const versionNumber = syn.latestVersionNumber
    ? Number(syn.latestVersionNumber)
    : (latestVerDoc && latestVerDoc.versionNumber
      ? Number(latestVerDoc.versionNumber)
      : (state.synthesisVersions.length || null));
  const publishedAt = syn.publishedAt || (latestVerDoc && (latestVerDoc.serverTimestamp || latestVerDoc.createdAt)) || '';
  return {
    versionId,
    versionNumber,
    publishedAt,
    publishedItems: syn.publishedItems
  };
}

function getLatestSynthesisVersionLabel(verInfo) {
  if (!verInfo) return 'Chưa đồng bộ';
  const verName = verInfo.versionNumber ? `Phiên bản #${verInfo.versionNumber}` : 'Phiên bản mới nhất';
  const timeStr = formatSavedTime(verInfo.publishedAt);
  return timeStr ? `${verName} (đồng bộ lúc ${timeStr})` : verName;
}

function doesExpertSubmissionMatchVersion(sub, verInfo) {
  if (!sub || !verInfo) return false;
  if (sub.synthesisVersionId) {
    return String(sub.synthesisVersionId).trim() === verInfo.versionId;
  }
  if (sub.synthesisVersionNumber && verInfo.versionNumber) {
    return Number(sub.synthesisVersionNumber) === Number(verInfo.versionNumber);
  }
  const pubMs = getTimestampMs(verInfo.publishedAt);
  const subMs = getTimestampMs(sub.serverTimestamp || sub.submittedAt);
  if (state.synthesisVersions.length > 1 && pubMs > 0 && subMs > 0 && subMs < pubMs) {
    return false;
  }
  const orderedIds = getOrderedItemIds();
  if (!sub.snapshot || orderedIds.length === 0) return false;
  return orderedIds.every(id => {
    const pubTxt = stripLeadingNumber((verInfo.publishedItems[id] && verInfo.publishedItems[id].text) || '').trim();
    const snapTxt = stripLeadingNumber((sub.snapshot[id] && sub.snapshot[id].vietnamese) || '').trim();
    return pubTxt === snapTxt;
  });
}

function getExpertDraftItemsForVersion(draft, verInfo) {
  if (!draft || !verInfo) return {};
  if (draft.forwardByVersion && draft.forwardByVersion[verInfo.versionId]) {
    return draft.forwardByVersion[verInfo.versionId];
  }
  if (draft.forward) {
    if (draft.synthesisVersionId && String(draft.synthesisVersionId).trim() === verInfo.versionId) {
      return draft.forward;
    }
    if (!draft.synthesisVersionId && (!verInfo.versionNumber || verInfo.versionNumber <= 1)) {
      const pubMs = getTimestampMs(verInfo.publishedAt);
      const updMs = getTimestampMs(draft.updatedAt);
      if (!(state.synthesisVersions.length > 1 && pubMs > 0 && updMs > 0 && updMs < pubMs)) {
        return draft.forward;
      }
    }
  }
  return {};
}

function buildExpertParticipantsList() {
  const orderedIds = getOrderedItemIds();
  const total = orderedIds.length;
  const verInfo = getLatestSynthesisVersionInfo();
  const subs = getNonCoordinatorExpertSubmissions();
  const map = new Map();

  const ensureEntry = (key, name, email) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const mapKey = cleanEmail || String(key || '').trim();
    if (!mapKey || isAllowedCoordinatorEmail(cleanEmail)) return null;
    if (!map.has(mapKey)) {
      map.set(mapKey, {
        key: key || mapKey,
        name: name || cleanEmail || 'Chuyên gia',
        email: cleanEmail,
        completed: 0,
        total,
        percent: 0,
        submissions: [],
        allSubmissions: []
      });
    }
    return map.get(mapKey);
  };

  Object.values(state.expertDraftsByUser).forEach(draft => {
    if (isCoordinatorDraftOrSubmission(draft)) return;
    const acc = state.accounts.find(a =>
      a.id === draft.id || a.authUid === draft.id ||
      (draft.expertEmail && String(a.email || '').toLowerCase() === String(draft.expertEmail).toLowerCase())
    );
    const name = acc ? formatFullNameWithDegree(acc.name, acc.degree) : (draft.expertName || draft.expertEmail || 'Chuyên gia');
    const email = (acc && acc.email) || draft.expertEmail || '';
    const entry = ensureEntry(draft.id, name, email);
    if (!entry) return;
    const fwd = getExpertDraftItemsForVersion(draft, verInfo);
    const comp = orderedIds.filter(id => {
      const e = fwd[id];
      if (!e) return false;
      const hasTwoCriteria = ('clarityScore' in e) || ('relevanceScore' in e);
      if (hasTwoCriteria) {
        const cl = Number(e.clarityScore);
        const rel = Number(e.relevanceScore);
        if (!(cl >= 1 && cl <= 4 && rel >= 1 && rel <= 4)) return false;
        if ((cl <= 3 || rel <= 3) && !String(e.comment || '').trim()) return false;
        return true;
      }
      const sc = Number(e.score);
      if (!sc || sc < 1 || sc > 4) return false;
      if (sc <= 3 && !String(e.comment || '').trim()) return false;
      return true;
    }).length;
    if (comp > entry.completed) entry.completed = comp;
    entry.percent = total > 0 ? Math.round((entry.completed / total) * 100) : 0;
  });

  subs.forEach(sub => {
    const name = getSubmissionDisplayName(sub, 'Chuyên gia');
    const entry = ensureEntry(sub.expertKey || sub.submittedByUid, name, sub.submittedByEmail);
    if (!entry) return;
    entry.allSubmissions.push(sub);
    if (verInfo && doesExpertSubmissionMatchVersion(sub, verInfo)) {
      entry.submissions.push(sub);
      entry.completed = total;
      entry.percent = total > 0 ? 100 : 0;
    }
  });

  return Array.from(map.values()).sort((a, b) => {
    if (b.submissions.length !== a.submissions.length) return b.submissions.length - a.submissions.length;
    if (b.completed !== a.completed) return b.completed - a.completed;
    return String(a.name).localeCompare(String(b.name), 'vi');
  });
}

function getLatestExpertSubPerMember() {
  const verInfo = getLatestSynthesisVersionInfo();
  if (!verInfo) return [];
  const subs = getNonCoordinatorExpertSubmissions().filter(s => doesExpertSubmissionMatchVersion(s, verInfo));
  const latestMap = new Map();
  subs.forEach(s => {
    const key = String(s.submittedByEmail || '').trim().toLowerCase() || s.expertKey || s.id;
    if (!latestMap.has(key)) latestMap.set(key, s);
  });
  return Array.from(latestMap.values());
}

function renderExpertSection() {
  const allSubs = getNonCoordinatorExpertSubmissions();
  const subTabs = [
    { key: 'overview', label: 'Tổng hợp Bộ câu hỏi' },
    { key: 'submissions', label: `Phiếu đã gửi (${allSubs.length})` }
  ];

  const bodyHtml = state.expertSubTab === 'overview'
    ? renderExpertOverview()
    : renderExpertSubmissionsTab();

  return `
    <div class="space-y-4">
      <div class="bg-white rounded-2xl px-5 py-3.5 border border-sky-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-lg font-bold text-sky-950 uppercase tracking-tight">ĐÁNH GIÁ CHUYÊN GIA</h2>
        <div class="flex flex-wrap items-center gap-2">
          ${subTabs.map(t => `
            <button
              type="button"
              onclick="setExpertSubTab('${t.key}')"
              class="px-3.5 py-1.5 text-sm font-semibold rounded-xl transition ${
                state.expertSubTab === t.key ? BTN.tabActive : BTN.tabIdle
              }"
            >
              ${t.label}
            </button>
          `).join('')}
        </div>
      </div>
      ${bodyHtml}
    </div>
  `;
}

function renderExpertOverview() {
  const orderedIds = getOrderedItemIds();
  const verInfo = getLatestSynthesisVersionInfo();
  const isSynced = Boolean(verInfo);
  const versionTitle = verInfo && verInfo.versionNumber ? `Phiên bản #${verInfo.versionNumber}` : 'Phiên bản mới nhất';
  const versionLabel = getLatestSynthesisVersionLabel(verInfo);
  const allSubs = getNonCoordinatorExpertSubmissions();
  const latestSubs = getLatestExpertSubPerMember();
  const olderSubsCount = verInfo
    ? allSubs.filter(s => !doesExpertSubmissionMatchVersion(s, verInfo)).length
    : allSubs.length;
  const participants = buildExpertParticipantsList();

  let totalClaritySum = 0;
  let totalClarityCount = 0;
  let totalRelevanceSum = 0;
  let totalRelevanceCount = 0;
  const clarityIcviValues = [];
  const relevanceIcviValues = [];

  const matrixRowsHtml = orderedIds.map((id, idx) => {
    const item = state.items[id] || {};
    const synItem = verInfo && verInfo.publishedItems && verInfo.publishedItems[id]
      ? verInfo.publishedItems[id]
      : null;
    const viText = String((synItem && synItem.text) || '');

    const evals = latestSubs.map(sub => {
      const snap = (sub.snapshot && sub.snapshot[id]) || {};
      const cl = Number(snap.clarityScore || 0);
      const rel = Number(snap.relevanceScore || snap.score || 0);
      return {
        expertName: getSubmissionDisplayName(sub, 'Chuyên gia'),
        clarityScore: cl >= 1 && cl <= 4 ? cl : 0,
        relevanceScore: rel >= 1 && rel <= 4 ? rel : 0,
        comment: String(snap.comment || '').trim()
      };
    }).filter(e => e.clarityScore > 0 || e.relevanceScore > 0);

    const clEvals = evals.filter(e => e.clarityScore >= 1 && e.clarityScore <= 4);
    const relEvals = evals.filter(e => e.relevanceScore >= 1 && e.relevanceScore <= 4);

    let clAvgStr = '—';
    let clIcviStr = '—';
    let clIcviClass = 'text-slate-400';
    let clAgreeLabel = '';
    if (clEvals.length > 0) {
      const sum = clEvals.reduce((s, e) => s + e.clarityScore, 0);
      totalClaritySum += sum;
      totalClarityCount += clEvals.length;
      clAvgStr = (sum / clEvals.length).toFixed(2);
      const agree = clEvals.filter(e => e.clarityScore >= 3).length;
      const icvi = agree / clEvals.length;
      clarityIcviValues.push(icvi);
      clIcviStr = icvi.toFixed(2);
      clAgreeLabel = `${agree}/${clEvals.length}`;
      clIcviClass = icvi >= 0.78 ? 'text-emerald-700' : (icvi >= 0.5 ? 'text-amber-700' : 'text-rose-700');
    }

    let relAvgStr = '—';
    let relIcviStr = '—';
    let relIcviClass = 'text-slate-400';
    let relAgreeLabel = '';
    if (relEvals.length > 0) {
      const sum = relEvals.reduce((s, e) => s + e.relevanceScore, 0);
      totalRelevanceSum += sum;
      totalRelevanceCount += relEvals.length;
      relAvgStr = (sum / relEvals.length).toFixed(2);
      const agree = relEvals.filter(e => e.relevanceScore >= 3).length;
      const icvi = agree / relEvals.length;
      relevanceIcviValues.push(icvi);
      relIcviStr = icvi.toFixed(2);
      relAgreeLabel = `${agree}/${relEvals.length}`;
      relIcviClass = icvi >= 0.78 ? 'text-emerald-700' : (icvi >= 0.5 ? 'text-amber-700' : 'text-rose-700');
    }

    const detailsHtml = evals.length === 0
      ? '<span class="text-xs text-slate-400">—</span>'
      : `<div class="space-y-1.5">${evals.map(e => {
          const clRb = getRubricItem(e.clarityScore);
          const relRb = getRubricItem(e.relevanceScore);
          return `
            <div class="text-xs leading-relaxed">
              <span class="font-bold text-sky-950">${escapeHtml(e.expertName)}:</span>
              ${clRb ? `<span class="inline-block px-1.5 py-0.5 rounded border font-bold ${clRb.badgeClass}">RR: ${e.clarityScore}</span>` : ''}
              ${relRb ? `<span class="inline-block px-1.5 py-0.5 rounded border font-bold ${relRb.badgeClass}">LQ: ${e.relevanceScore}</span>` : ''}
              ${e.comment ? `<span class="text-slate-700 ml-1">${escapeHtml(e.comment)}</span>` : ''}
            </div>
          `;
        }).join('')}</div>`;

    return `
      <tr class="border-b border-sky-200 hover:bg-sky-50/30">
        <td class="border-r border-sky-200 px-2 py-2.5 text-center align-middle font-bold text-xs text-sky-900 bg-sky-50/30">${idx + 1}</td>
        <td class="border-r border-sky-200 px-3 py-2.5 text-left align-middle text-xs sm:text-sm text-slate-700 whitespace-pre-wrap">${escapeHtml(item.source || '')}</td>
        <td class="border-r border-sky-200 px-3 py-2.5 text-left align-middle text-xs sm:text-sm text-sky-950 font-medium whitespace-pre-wrap">${viText ? escapeHtml(viText) : '<span class="text-slate-400 font-normal">—</span>'}</td>
        <td class="border-r border-sky-200 px-2 py-2.5 text-center align-middle">
          <div class="font-bold text-xs sm:text-sm text-sky-900">TB: ${clAvgStr}</div>
          <div class="font-bold text-xs ${clIcviClass}">I-CVI: ${clIcviStr}${clAgreeLabel ? ` <span class="font-normal text-slate-500">(${clAgreeLabel})</span>` : ''}</div>
        </td>
        <td class="border-r border-sky-200 px-2 py-2.5 text-center align-middle">
          <div class="font-bold text-xs sm:text-sm text-sky-900">TB: ${relAvgStr}</div>
          <div class="font-bold text-xs ${relIcviClass}">I-CVI: ${relIcviStr}${relAgreeLabel ? ` <span class="font-normal text-slate-500">(${relAgreeLabel})</span>` : ''}</div>
        </td>
        <td class="px-3 py-2.5 text-left align-middle">${detailsHtml}</td>
      </tr>
    `;
  }).join('');

  const overallClarityAvg = totalClarityCount > 0 ? (totalClaritySum / totalClarityCount).toFixed(2) : '—';
  const overallRelevanceAvg = totalRelevanceCount > 0 ? (totalRelevanceSum / totalRelevanceCount).toFixed(2) : '—';
  const sCviClarityNum = clarityIcviValues.length > 0
    ? clarityIcviValues.reduce((s, v) => s + v, 0) / clarityIcviValues.length
    : null;
  const sCviRelevanceNum = relevanceIcviValues.length > 0
    ? relevanceIcviValues.reduce((s, v) => s + v, 0) / relevanceIcviValues.length
    : null;
  const sCviClarityStr = sCviClarityNum !== null ? sCviClarityNum.toFixed(2) : '—';
  const sCviRelevanceStr = sCviRelevanceNum !== null ? sCviRelevanceNum.toFixed(2) : '—';
  const colorForScvi = (val) => val === null
    ? 'text-slate-400'
    : (val >= 0.9 ? 'text-emerald-700' : (val >= 0.8 ? 'text-sky-700' : 'text-amber-700'));

  return `
    <div class="space-y-4">
      ${!isSynced ? `
        <div class="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 text-sm text-amber-900">
          Chưa có <strong>Bản dịch xuôi tổng hợp</strong> nào được đồng bộ sang trang Hội đồng chuyên gia. Hãy vào mục <strong>DỊCH XUÔI → Bản tổng hợp</strong> để chỉnh sửa và bấm <strong>Đồng bộ</strong>.
        </div>
      ` : `
        <div class="bg-sky-50 border border-sky-200 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-sky-950">
          <div>
            Đang tổng hợp kết quả đánh giá của <strong class="text-sky-900">${escapeHtml(versionLabel)}</strong> — chỉ tính các chuyên gia đánh giá cùng phiên bản mới nhất này.
          </div>
          ${olderSubsCount > 0 ? `<span class="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">Không gộp ${olderSubsCount} phiếu của phiên bản cũ</span>` : ''}
        </div>
      `}

      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div class="bg-white rounded-2xl p-4 border border-sky-200 shadow-sm">
          <div class="text-xs font-semibold text-slate-500">Chuyên gia tham gia</div>
          <div class="text-2xl font-extrabold text-sky-950 mt-1">${participants.length}</div>
        </div>
        <div class="bg-white rounded-2xl p-4 border border-sky-200 shadow-sm">
          <div class="text-xs font-semibold text-slate-500">Đã gửi phiếu (${escapeHtml(versionTitle)})</div>
          <div class="text-2xl font-extrabold text-emerald-700 mt-1">${latestSubs.length}</div>
        </div>
        <div class="bg-white rounded-2xl p-4 border border-sky-200 shadow-sm">
          <div class="text-xs font-semibold text-slate-500">S-CVI/Ave — Rõ ràng</div>
          <div class="text-2xl font-extrabold ${colorForScvi(sCviClarityNum)} mt-1">${sCviClarityStr}</div>
          <div class="text-xs text-slate-500 mt-0.5">Điểm TB: <strong class="text-sky-900">${overallClarityAvg}${overallClarityAvg !== '—' ? '/4' : ''}</strong></div>
        </div>
        <div class="bg-white rounded-2xl p-4 border border-sky-200 shadow-sm">
          <div class="text-xs font-semibold text-slate-500">S-CVI/Ave — Liên quan</div>
          <div class="text-2xl font-extrabold ${colorForScvi(sCviRelevanceNum)} mt-1">${sCviRelevanceStr}</div>
          <div class="text-xs text-slate-500 mt-0.5">Điểm TB: <strong class="text-sky-900">${overallRelevanceAvg}${overallRelevanceAvg !== '—' ? '/4' : ''}</strong></div>
        </div>
      </div>

      <!-- Tiến độ từng chuyên gia theo phiên bản mới nhất -->
      <div class="bg-white rounded-2xl border border-sky-200 shadow-sm overflow-hidden">
        <div class="px-5 py-3.5 bg-sky-100/80 border-b border-sky-200 flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-sm font-bold text-sky-950 uppercase tracking-wider">Tiến độ thành viên Hội đồng${isSynced ? ` (${escapeHtml(versionTitle)})` : ''}</h3>
          <button type="button" onclick="exportExpertSummaryExcel()" class="px-3.5 py-1.5 text-xs font-semibold rounded-xl transition ${BTN.excelPrimary}">
            Xuất Excel tổng hợp
          </button>
        </div>
        ${participants.length === 0 ? `
          <div class="p-8 text-center text-sm text-slate-500">Chưa có thành viên Hội đồng nào tham gia đánh giá.</div>
        ` : `
          <div class="overflow-x-auto">
            <table class="w-full border-collapse text-sm">
              <thead>
                <tr class="bg-sky-50/70 text-sky-950 border-b border-sky-200 text-xs uppercase tracking-wider font-bold">
                  <th class="px-4 py-3 text-left">Chuyên gia</th>
                  <th class="px-4 py-3 text-left w-56">Tiến độ (${escapeHtml(versionTitle)})</th>
                  <th class="px-4 py-3 text-center">Trạng thái gửi</th>
                  <th class="px-4 py-3 text-center">Thao tác</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-sky-100">
                ${participants.map(p => {
                  const latestVerSub = p.submissions[0] || null;
                  const latestTime = latestVerSub ? formatSavedTime(latestVerSub.serverTimestamp || latestVerSub.submittedAt) : '';
                  const hasOnlyOlderSubs = !latestVerSub && p.allSubmissions.length > 0;
                  return `
                    <tr class="hover:bg-sky-50/40">
                      <td class="px-4 py-3 align-middle">
                        <div class="font-bold text-sky-950">${escapeHtml(p.name)}</div>
                        ${p.email ? `<div class="text-xs font-mono text-slate-500">${escapeHtml(p.email)}</div>` : ''}
                      </td>
                      <td class="px-4 py-3 align-middle">
                        <div class="flex items-center justify-between text-xs font-semibold mb-1">
                          <span class="text-sky-900">${p.completed}/${p.total} mục</span>
                          <span class="text-sky-700">${p.percent}%</span>
                        </div>
                        <div class="w-full h-2 bg-sky-100 rounded-full overflow-hidden">
                          <div class="h-full bg-sky-500 rounded-full" style="width: ${p.percent}%"></div>
                        </div>
                      </td>
                      <td class="px-4 py-3 text-center align-middle">
                        ${latestVerSub
                          ? `<span class="inline-block px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Đã gửi ${p.submissions.length} phiếu (${latestTime})</span>`
                          : (hasOnlyOlderSubs
                            ? `<span class="inline-block px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-50 text-amber-800 border border-amber-200">Chưa gửi ${escapeHtml(versionTitle)} (đã gửi bản cũ)</span>`
                            : `<span class="inline-block px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-50 text-amber-800 border border-amber-200">Chưa gửi</span>`)}
                      </td>
                      <td class="px-4 py-3 text-center align-middle whitespace-nowrap space-x-1.5">
                        ${(latestVerSub || hasOnlyOlderSubs) ? `
                          <button type="button" onclick="openSubmittedModal('expert', '${escapeAttr(p.email || p.key)}')" class="px-3 py-1.5 text-xs font-semibold rounded-lg transition ${BTN.view}">
                            Xem phiếu đã gửi
                          </button>
                          ${latestVerSub ? `
                            <button type="button" onclick="downloadSubmittedExpertExcel('${escapeAttr(latestVerSub.id)}')" class="px-3 py-1.5 text-xs font-semibold rounded-lg transition ${BTN.excelCompact}">
                              Tải Excel
                            </button>
                          ` : ''}
                        ` : '<span class="text-xs text-slate-400">—</span>'}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>

      <!-- Bảng tổng hợp các mục kèm Điểm TB & I-CVI cho cả Rõ ràng và Liên quan -->
      <div class="bg-white rounded-2xl border border-sky-200 shadow-sm overflow-hidden">
        <div class="px-5 py-3.5 bg-sky-100/80 border-b border-sky-200 flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-sm font-bold text-sky-950 uppercase tracking-wider">Tổng hợp điểm &amp; chỉ số CVI theo từng mục${isSynced ? ` — ${escapeHtml(versionTitle)}` : ''}</h3>
          <span class="text-xs text-sky-800 font-medium">RR = Rõ ràng • LQ = Liên quan • I-CVI = (Số chuyên gia chấm 3–4) / (Tổng chuyên gia)</span>
        </div>
        ${orderedIds.length === 0 ? `
          <div class="p-8 text-center text-sm text-slate-500">Chưa có mục câu hỏi nào.</div>
        ` : `
          <div class="overflow-x-auto">
            <table class="w-full border-collapse min-w-[960px]">
              <thead>
                <tr class="bg-sky-50/70 text-sky-950 border-b border-sky-200 text-xs uppercase tracking-wider font-bold">
                  <th class="border-r border-sky-200 px-2 py-3 text-center w-12">STT</th>
                  <th class="border-r border-sky-200 px-3 py-3 text-left w-[19%]">BẢN GỐC</th>
                  <th class="border-r border-sky-200 px-3 py-3 text-left w-[19%]">BẢN DỊCH XUÔI TỔNG HỢP</th>
                  <th class="border-r border-sky-200 px-2 py-3 text-center w-32">RÕ RÀNG<br />(TB / I-CVI)</th>
                  <th class="border-r border-sky-200 px-2 py-3 text-center w-32">LIÊN QUAN<br />(TB / I-CVI)</th>
                  <th class="px-3 py-3 text-left">CHI TIẾT ĐIỂM &amp; GÓP Ý</th>
                </tr>
              </thead>
              <tbody>${matrixRowsHtml}</tbody>
              <tfoot>
                <tr class="bg-sky-100/70 border-t-2 border-sky-200 font-bold text-sky-950 text-xs sm:text-sm">
                  <td colspan="3" class="border-r border-sky-200 px-3.5 py-3 text-right uppercase tracking-wider">
                    Tổng hợp toàn thang đo (TB chung &amp; S-CVI/Ave)
                  </td>
                  <td class="border-r border-sky-200 px-2 py-3 text-center">
                    <div>TB: ${overallClarityAvg}</div>
                    <div class="text-xs ${colorForScvi(sCviClarityNum)}">S-CVI: ${sCviClarityStr}</div>
                  </td>
                  <td class="border-r border-sky-200 px-2 py-3 text-center">
                    <div>TB: ${overallRelevanceAvg}</div>
                    <div class="text-xs ${colorForScvi(sCviRelevanceNum)}">S-CVI: ${sCviRelevanceStr}</div>
                  </td>
                  <td class="px-3 py-3 text-left text-xs font-medium text-slate-600">
                    ${latestSubs.length > 0
                      ? `Tính từ ${latestSubs.length} chuyên gia cùng đánh giá ${escapeHtml(versionTitle)}`
                      : `Chưa có phiếu đánh giá nào được gửi cho ${escapeHtml(versionTitle)}`}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        `}
      </div>
    </div>
  `;
}

function renderExpertSubmissionsTab() {
  const allSubs = getNonCoordinatorExpertSubmissions();
  const uniqueExperts = [];
  const seen = new Set();
  allSubs.forEach(s => {
    const key = String(s.submittedByEmail || '').trim().toLowerCase() || s.expertKey || s.id;
    if (!seen.has(key)) {
      seen.add(key);
      uniqueExperts.push({ key, label: getSubmissionDisplayName(s, 'Chuyên gia') });
    }
  });

  const filtered = state.expertSubFilter === 'ALL'
    ? allSubs
    : allSubs.filter(s => matchesFilterKey(s, state.expertSubFilter));

  return `
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" onclick="setExpertSubFilter('ALL')" class="px-3 py-1.5 text-xs font-semibold rounded-xl transition ${state.expertSubFilter === 'ALL' ? BTN.tabActive : BTN.tabIdle}">
            Tất cả (${allSubs.length})
          </button>
          ${uniqueExperts.map(ex => {
            const cnt = allSubs.filter(s => matchesFilterKey(s, ex.key)).length;
            return `
              <button type="button" onclick="setExpertSubFilter('${escapeAttr(ex.key)}')" class="px-3 py-1.5 text-xs font-semibold rounded-xl transition ${state.expertSubFilter === ex.key ? BTN.tabActive : BTN.tabIdle}">
                ${escapeHtml(ex.label)} (${cnt})
              </button>
            `;
          }).join('')}
        </div>
        ${allSubs.length > 0 ? `
          <button type="button" onclick="exportExpertSummaryExcel()" class="px-3.5 py-1.5 text-xs font-semibold rounded-xl transition ${BTN.excelPrimary}">
            Xuất Excel tổng hợp
          </button>
        ` : ''}
      </div>
      ${buildSubmittedExpertListHTML(filtered)}
    </div>
  `;
}

function buildSubmittedExpertListHTML(list) {
  if (!list || list.length === 0) {
    return `
      <div class="bg-white p-8 rounded-2xl border border-sky-200 text-center text-sm text-amber-700">
        Chưa có phiếu đánh giá nào được gửi từ Hội đồng chuyên gia.
      </div>
    `;
  }

  const orderedIds = getOrderedItemIds();
  const totalVersions = list.length;
  const latestVerInfo = getLatestSynthesisVersionInfo();

  return `
    <div class="space-y-4">
      ${list.map((sub, vIdx) => {
        const versionNum = totalVersions - vIdx;
        const isLatest = vIdx === 0;
        const displayTime = formatSavedTime(sub.serverTimestamp || sub.submittedAt) || '—';
        const senderName = getSubmissionDisplayName(sub, 'Chuyên gia');
        const matchesLatest = latestVerInfo ? doesExpertSubmissionMatchVersion(sub, latestVerInfo) : false;
        const rowIds = orderedIds.length > 0 ? orderedIds : Object.keys(sub.snapshot || {});

        const rowsHtml = rowIds.map((id, idx) => {
          const snapItem = (sub.snapshot && sub.snapshot[id]) || {};
          const clScore = Number(snapItem.clarityScore || 0);
          const relScore = Number(snapItem.relevanceScore || 0);
          const clRb = getRubricItem(clScore);
          const relRb = getRubricItem(relScore);
          const legacyScore = Number(snapItem.score || 0);
          const legacyRb = getRubricItem(legacyScore);
          const fwdList = Array.isArray(snapItem.forwardList)
            ? snapItem.forwardList
            : [snapItem.forward1 || '', snapItem.forward2 || ''];
          const bckList = Array.isArray(snapItem.backList)
            ? snapItem.backList
            : [snapItem.back1 || '', snapItem.back2 || ''];

          let scoreCellHtml = '<span class="text-slate-400">—</span>';
          if (clRb || relRb) {
            scoreCellHtml = `
              <div class="space-y-1.5 text-left">
                <div>
                  <div class="text-[10px] font-bold uppercase text-sky-800">Rõ ràng</div>
                  ${clRb ? `<span class="inline-block px-2 py-0.5 rounded border text-[11px] font-bold ${clRb.badgeClass}">${clRb.score} — ${escapeHtml(clRb.clarity)}</span>` : '<span class="text-slate-400">—</span>'}
                </div>
                <div class="pt-1 border-t border-sky-100">
                  <div class="text-[10px] font-bold uppercase text-sky-800">Liên quan</div>
                  ${relRb ? `<span class="inline-block px-2 py-0.5 rounded border text-[11px] font-bold ${relRb.badgeClass}">${relRb.score} — ${escapeHtml(relRb.relevance)}</span>` : '<span class="text-slate-400">—</span>'}
                </div>
              </div>
            `;
          } else if (legacyRb) {
            scoreCellHtml = `<span class="inline-block px-2.5 py-1 rounded-lg border text-xs font-bold ${legacyRb.badgeClass}">${legacyRb.score} — ${escapeHtml(snapItem.level || legacyRb.relevance)}</span>`;
          }

          return `
            <tr class="border-b border-sky-200 hover:bg-sky-50/40">
              <td class="border-r border-sky-200 py-2 px-2 font-bold text-sky-900 align-middle w-12 text-center bg-sky-50/30">${idx + 1}</td>
              <td class="border-r border-sky-200 py-2 px-2.5 text-slate-700 align-middle whitespace-pre-wrap">${snapItem.english ? escapeHtml(snapItem.english) : '<span class="text-slate-400">—</span>'}</td>
              <td class="border-r border-sky-200 py-2 px-2.5 align-middle">${renderStackedVersionsHtml(fwdList, 'Bản dịch xuôi')}</td>
              <td class="border-r border-sky-200 py-2 px-2.5 align-middle">${renderStackedVersionsHtml(bckList, 'Bản dịch ngược')}</td>
              <td class="border-r border-sky-200 py-2 px-2.5 text-sky-950 font-medium align-middle whitespace-pre-wrap">${snapItem.vietnamese ? escapeHtml(snapItem.vietnamese) : '<span class="text-slate-400">—</span>'}</td>
              <td class="border-r border-sky-200 py-2 px-2.5 text-center align-middle">${scoreCellHtml}</td>
              <td class="py-2 px-2.5 text-slate-700 align-middle whitespace-pre-wrap">${snapItem.comment ? escapeHtml(snapItem.comment) : '<span class="text-slate-400">—</span>'}</td>
            </tr>
          `;
        }).join('');

        return `
          <details ${isLatest ? 'open' : ''} class="bg-white rounded-2xl border ${isLatest ? 'border-sky-300' : 'border-sky-200'} shadow-sm overflow-hidden">
            <summary class="cursor-pointer list-none px-5 py-3.5 bg-sky-100/70 hover:bg-sky-100 flex flex-wrap items-center justify-between gap-2 transition">
              <div class="flex flex-wrap items-center gap-2">
                <span class="px-2.5 py-0.5 rounded-lg text-xs font-bold ${isLatest ? 'bg-sky-500 text-white' : 'bg-white text-sky-900 border border-sky-200'}">
                  Phiếu #${versionNum}${isLatest ? ' • Mới nhất' : ''}
                </span>
                <span class="px-2 py-0.5 rounded-md text-xs font-semibold border ${
                  matchesLatest
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }">
                  ${sub.synthesisVersionNumber ? `Phiên bản #${sub.synthesisVersionNumber}` : 'Phiên bản cũ'}${matchesLatest ? ' • Bản mới nhất' : ' (Bản cũ)'}
                </span>
                <span class="text-sm font-bold text-sky-950">${escapeHtml(senderName)}</span>
                ${sub.submittedByEmail ? `<span class="text-xs font-mono text-sky-700">(${escapeHtml(sub.submittedByEmail)})</span>` : ''}
                <span class="text-xs text-slate-600">• Lúc: <strong class="text-sky-900">${displayTime}</strong></span>
              </div>
              <div class="flex items-center gap-2 flex-wrap">
                ${typeof sub.averageClarityScore === 'number' && typeof sub.averageRelevanceScore === 'number'
                  ? `<span class="px-2.5 py-0.5 text-xs font-bold rounded-full bg-white text-sky-900 border border-sky-200">RR: ${sub.averageClarityScore.toFixed(2)} • LQ: ${sub.averageRelevanceScore.toFixed(2)}</span>`
                  : (typeof sub.averageScore === 'number' ? `<span class="px-2.5 py-0.5 text-xs font-bold rounded-full bg-white text-sky-900 border border-sky-200">TB: ${sub.averageScore.toFixed(2)}/4</span>` : '')}
                <button type="button" onclick="event.preventDefault(); event.stopPropagation(); downloadSubmittedExpertExcel('${escapeAttr(sub.id)}')" class="px-2.5 py-1 text-xs font-semibold rounded-lg transition ${BTN.excelCompact}">
                  Tải Excel
                </button>
              </div>
            </summary>
            <div class="overflow-x-auto border-t border-sky-200">
              <table class="w-full border-collapse text-xs sm:text-sm min-w-[1080px]">
                <thead>
                  <tr class="bg-sky-100/80 text-sky-950 border-b border-sky-200 text-[11px] uppercase tracking-wider font-bold">
                    <th class="border-r border-sky-200 py-2.5 px-2 text-center w-12">STT</th>
                    <th class="border-r border-sky-200 py-2.5 px-2.5 text-left w-[14%]">BẢN GỐC</th>
                    <th class="border-r border-sky-200 py-2.5 px-2.5 text-left w-[17%]">BẢN DỊCH XUÔI 1<br />BẢN DỊCH XUÔI 2</th>
                    <th class="border-r border-sky-200 py-2.5 px-2.5 text-left w-[17%]">BẢN DỊCH NGƯỢC 1<br />BẢN DỊCH NGƯỢC 2</th>
                    <th class="border-r border-sky-200 py-2.5 px-2.5 text-left w-[15%]">BẢN DỊCH XUÔI TỔNG HỢP</th>
                    <th class="border-r border-sky-200 py-2.5 px-2.5 text-center w-[17%]">MỨC ĐỘ RÕ RÀNG<br />MỨC ĐỘ LIÊN QUAN</th>
                    <th class="py-2.5 px-2.5 text-left">GÓP Ý CHỈNH SỬA</th>
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
          </details>
        `;
      }).join('')}
    </div>
  `;
}

function renderStackedVersionsHtml(list, labelPrefix) {
  const safeList = Array.isArray(list) && list.length >= 2
    ? list
    : [list && list[0] ? list[0] : '', list && list[1] ? list[1] : ''];
  return `
    <div class="divide-y divide-sky-100">
      ${safeList.map((txt, idx) => `
        <div class="${idx === 0 ? 'pb-1.5' : 'pt-1.5'}${idx > 0 && idx < safeList.length - 1 ? ' pb-1.5' : ''}">
          <div class="text-[10px] font-bold uppercase tracking-wide text-sky-700 mb-0.5">${escapeHtml(labelPrefix)} ${idx + 1}</div>
          <div class="text-xs leading-relaxed text-sky-950 whitespace-pre-wrap">${txt ? escapeHtml(txt) : '<span class="text-slate-400">—</span>'}</div>
        </div>
      `).join('')}
    </div>
  `;
}

// ============================================================================
// 8D. MỤC 4: QUẢN LÝ TÀI KHOẢN (Không xóa tài khoản, hiển thị Lần truy cập gần nhất)
// ============================================================================
function renderAccountsSection() {
  const list = sortAccountsList(state.accounts);

  return `
    <div class="space-y-4">
      <div class="bg-white rounded-2xl px-5 py-3.5 border border-sky-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-lg font-bold text-sky-950 uppercase tracking-tight">QUẢN LÝ TÀI KHOẢN (${list.length})</h2>
      </div>

      <div class="bg-white rounded-2xl border border-sky-200 shadow-sm overflow-hidden">
        ${list.length === 0 ? `
          <div class="p-8 text-center text-sm text-slate-500">Chưa có tài khoản nào đăng nhập hệ thống.</div>
        ` : `
          <div class="overflow-x-auto">
            <table class="w-full border-collapse text-sm">
              <thead>
                <tr class="bg-sky-100/80 text-sky-950 border-b border-sky-200 text-xs uppercase tracking-wider font-bold">
                  <th class="px-4 py-3 text-left">Họ và tên / Email</th>
                  <th class="px-4 py-3 text-left">Đơn vị / Chuyên ngành</th>
                  <th class="px-4 py-3 text-center">Lần truy cập gần nhất</th>
                  <th class="px-4 py-3 text-center">Thao tác</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-sky-100">
                ${list.map(acc => {
                  const displayName = formatFullNameWithDegree(acc.name, acc.degree) || acc.name || acc.email || '—';
                  const lastAccess = formatSavedTime(acc.lastAccessAt) || '—';
                  const orgMeta = [acc.org, acc.specialty].filter(Boolean).join(' • ');
                  return `
                    <tr class="hover:bg-sky-50/40 transition">
                      <td class="px-4 py-3 align-middle">
                        <div class="font-bold text-sky-950">${escapeHtml(displayName)}</div>
                        ${acc.email ? `<div class="text-xs font-mono text-slate-500">${escapeHtml(acc.email)}</div>` : ''}
                      </td>
                      <td class="px-4 py-3 align-middle text-slate-700 text-xs sm:text-sm">
                        ${orgMeta ? escapeHtml(orgMeta) : '<span class="text-slate-400">—</span>'}
                      </td>
                      <td class="px-4 py-3 text-center align-middle text-xs sm:text-sm text-slate-700 whitespace-nowrap">
                        ${escapeHtml(lastAccess)}
                      </td>
                      <td class="px-4 py-3 text-center align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onclick="openAccountViewModal('${escapeAttr(acc.id)}')"
                          class="px-3 py-1.5 text-xs font-semibold rounded-lg transition ${BTN.view}"
                        >
                          Xem thông tin
                        </button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    </div>
  `;
}

function openAccountViewModal(accId) {
  const acc = state.accounts.find(a => a.id === accId);
  if (!acc) return;
  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setText('view-acc-name', formatFullNameWithDegree(acc.name, acc.degree) || acc.name || '—');
  setText('view-acc-last-access', formatSavedTime(acc.lastAccessAt) || '—');
  setText('view-acc-degree', acc.degree || '—');
  setText('view-acc-specialty', acc.specialty || '—');
  setText('view-acc-org', acc.org || '—');
  setText('view-acc-email', acc.email || '—');
  openModal('account-view-modal');
}

// ============================================================================
// 9. HỘP THOẠI DÙNG CHUNG, XEM BẢN GỐC ĐỘNG & XEM LỊCH SỬ BẢN ĐÃ GỬI
// ============================================================================
function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('hidden');
  el.classList.add('flex');
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('hidden');
  el.classList.remove('flex');
}

function openConfirmDialog(title, message, onConfirm) {
  const titleEl = document.getElementById('confirm-title');
  const msgEl = document.getElementById('confirm-message');
  const okBtn = document.getElementById('confirm-ok-btn');
  if (!titleEl || !msgEl || !okBtn) return;
  titleEl.textContent = title;
  msgEl.textContent = message;
  okBtn.onclick = async () => {
    closeModal('confirm-modal');
    if (typeof onConfirm === 'function') await onConfirm();
  };
  openModal('confirm-modal');
}

function openOriginalPreviewModal() {
  const body = document.getElementById('original-preview-modal-body');
  if (!body) return;
  const ordered = getOrderedItems();

  if (ordered.length === 0) {
    body.innerHTML = `
      <div class="bg-white p-8 rounded-xl border border-sky-200 text-center text-sm text-amber-700 max-w-2xl mx-auto">
        Bộ câu hỏi bản gốc hiện đang trống. Hãy vào mục <strong>BỘ CÂU HỎI</strong> để thêm câu hỏi.
      </div>
    `;
    openModal('original-preview-modal');
    return;
  }

  // Gom nhóm các mục liên tiếp có cùng groupLabel để hiển thị rõ ràng, mạch lạc
  const groupedSections = [];
  ordered.forEach((it, idx) => {
    const gLabel = String(it.groupLabel || '').trim();
    const last = groupedSections[groupedSections.length - 1];
    if (!last || last.label !== gLabel) {
      groupedSections.push({ label: gLabel, items: [{ ...it, stt: idx + 1 }] });
    } else {
      last.items.push({ ...it, stt: idx + 1 });
    }
  });

  body.innerHTML = `
    <div class="bg-white p-6 sm:p-8 rounded-xl border border-sky-200 shadow-sm max-w-3xl mx-auto text-slate-900 space-y-5">
      <div class="border-b-2 border-sky-800 pb-3 space-y-1">
        <h2 class="text-xl font-bold text-sky-950">${escapeHtml(getProjectTitle())}</h2>
        <p class="text-xs text-slate-600">
          Ngôn ngữ gốc: <strong>${escapeHtml(getSourceLangLabel())}</strong> → Ngôn ngữ đích: <strong>${escapeHtml(getTargetLangLabel())}</strong> • Tổng cộng <strong>${ordered.length} mục</strong>
        </p>
        ${state.projectConfig && state.projectConfig.description
          ? `<p class="text-xs text-slate-600 pt-1">${escapeHtml(state.projectConfig.description)}</p>`
          : ''}
      </div>

      ${groupedSections.map(sec => `
        <div class="space-y-2">
          ${sec.label ? `<div class="bg-sky-50 px-3 py-1.5 font-bold text-xs tracking-wide text-sky-950 rounded">${escapeHtml(sec.label)}</div>` : ''}
          <table class="w-full border-collapse text-sm">
            <tbody>
              ${sec.items.map(it => `
                <tr class="border-b border-slate-200">
                  <td class="py-2 pr-3 font-bold text-sky-900 w-10 align-top text-center">${it.stt}</td>
                  <td class="py-2 text-slate-800 whitespace-pre-wrap leading-relaxed">
                    <div>${escapeHtml(it.source)}</div>
                    ${it.note ? `<div class="text-xs text-slate-500 mt-0.5 italic">Ghi chú: ${escapeHtml(it.note)}</div>` : ''}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `).join('')}
    </div>
  `;
  openModal('original-preview-modal');
}

function matchesFilterKey(sub, filterKey) {
  if (!filterKey || filterKey === 'ALL') return true;
  const fLower = String(filterKey).trim().toLowerCase();
  const subEmail = String(sub.submittedByEmail || '').trim().toLowerCase();
  return (
    subEmail === fLower ||
    String(sub.translatorKey || '') === filterKey ||
    String(sub.expertKey || '') === filterKey ||
    String(sub.submittedByUid || '') === filterKey
  );
}

function openSubmittedModal(kind = 'forward', filterKey = 'ALL') {
  state.submittedModalKind = kind;
  state.submittedModalFilterKey = filterKey || 'ALL';
  renderSubmittedModalContent();
  openModal('submitted-preview-modal');
}

function renderSubmittedModalContent() {
  const titleEl = document.getElementById('submitted-preview-modal-title');
  const bodyEl = document.getElementById('submitted-preview-modal-body');
  if (!bodyEl) return;

  const kind = state.submittedModalKind;
  const fKey = state.submittedModalFilterKey;

  if (kind === 'back') {
    const list = getNonCoordinatorBackSubmissions().filter(s => matchesFilterKey(s, fKey));
    if (titleEl) titleEl.textContent = 'Lịch sử bản dịch ngược đã gửi';
    bodyEl.innerHTML = buildSubmittedBackListHTML(list);
  } else if (kind === 'expert') {
    const list = getNonCoordinatorExpertSubmissions().filter(s => matchesFilterKey(s, fKey));
    if (titleEl) titleEl.textContent = 'Lịch sử phiếu đánh giá chuyên gia đã gửi';
    bodyEl.innerHTML = buildSubmittedExpertListHTML(list);
  } else {
    const list = getNonCoordinatorForwardSubmissions().filter(s => matchesFilterKey(s, fKey));
    if (titleEl) titleEl.textContent = 'Lịch sử bản dịch xuôi đã gửi';
    bodyEl.innerHTML = buildSubmittedForwardListHTML(list);
  }
}

// ============================================================================
// 10. XUẤT DỮ LIỆU EXCEL (.XLSX) & SAO LƯU JSON
// ============================================================================
function loadSheetJS() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (sheetJsPromise) return sheetJsPromise;

  sheetJsPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    script.async = true;
    script.onload = () => {
      if (window.XLSX) resolve(window.XLSX);
      else reject(new Error('Không khởi tạo được thư viện Excel.'));
    };
    script.onerror = () => reject(new Error('Không thể tải thư viện Excel.'));
    document.head.appendChild(script);
  });

  return sheetJsPromise;
}

async function writeExcelOrCsv(filenameBase, sheetName, allRows, colWidths = []) {
  try {
    const XLSX = await loadSheetJS();
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(allRows);
    if (colWidths.length > 0) {
      ws['!cols'] = colWidths.map(w => ({ wch: w }));
    }
    XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
    XLSX.writeFile(wb, `${filenameBase}.xlsx`);
    showToast(`Đã tải xuống tệp Excel (${filenameBase}.xlsx).`, 'success');
  } catch (err) {
    console.warn('Chuyển sang xuất CSV UTF-8 BOM:', err);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvLines = allRows.map(row => row.map(esc).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csvLines], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenameBase}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Đã tải xuống tệp bảng tính (${filenameBase}.csv).`, 'success');
  }
}

async function downloadSubmittedForwardExcel(subId) {
  const sub = state.forwardSubmissions.find(s => s.id === subId);
  if (!sub) return;
  const orderedIds = getOrderedItemIds();
  const rowIds = orderedIds.length > 0 ? orderedIds : Object.keys(sub.snapshot || {});
  const sender = getSubmissionDisplayName(sub, 'DichXuoi');
  const srcLang = getSourceLangLabel().toUpperCase();
  const tgtLang = getTargetLangLabel().toUpperCase();

  const metaRows = [
    [`BẢN DỊCH XUÔI ĐÃ GỬI — ${getProjectTitle().toUpperCase()}`, ''],
    ['Người dịch', `${sender}${sub.submittedByEmail ? ` (${sub.submittedByEmail})` : ''}`],
    ['Thời gian gửi', formatSavedTime(sub.serverTimestamp || sub.submittedAt) || '—'],
    []
  ];
  const headerRow = ['STT', srcLang, tgtLang, 'GHI CHÚ'];
  const dataRows = rowIds.map((id, idx) => {
    const item = state.items[id] || {};
    const snap = (sub.snapshot && sub.snapshot[id]) || {};
    return [
      idx + 1,
      item.source || snap.source || '',
      snap.text || '',
      snap.note || ''
    ];
  });
  const safeName = makeFileSlug(sender, 'DichXuoi');
  const stamp = (sub.submittedAt || new Date().toISOString()).slice(0, 10);
  await writeExcelOrCsv(`BanDichXuoi_${safeName}_${stamp}`, 'BanDichXuoi', [...metaRows, headerRow, ...dataRows], [8, 45, 45, 30]);
}

async function downloadSubmittedBackExcel(subId) {
  const sub = state.backSubmissions.find(s => s.id === subId);
  if (!sub) return;
  const orderedIds = getOrderedItemIds();
  const rowIds = orderedIds.length > 0 ? orderedIds : Object.keys(sub.snapshot || {});
  const sender = getSubmissionDisplayName(sub, 'DichNguoc');
  const srcLang = getSourceLangLabel().toUpperCase();
  const tgtLang = getTargetLangLabel().toUpperCase();

  const metaRows = [
    [`BẢN DỊCH NGƯỢC ĐÃ GỬI — ${getProjectTitle().toUpperCase()}`, ''],
    ['Người dịch', `${sender}${sub.submittedByEmail ? ` (${sub.submittedByEmail})` : ''}`],
    ['Thời gian gửi', formatSavedTime(sub.serverTimestamp || sub.submittedAt) || '—'],
    []
  ];
  const headerRow = ['STT', tgtLang, srcLang, 'GHI CHÚ'];
  const dataRows = rowIds.map((id, idx) => {
    const snap = (sub.snapshot && sub.snapshot[id]) || {};
    const synPub = (state.synthesisDoc && state.synthesisDoc.publishedToBackItems && state.synthesisDoc.publishedToBackItems[id]) || {};
    return [
      idx + 1,
      snap.vietnamese || synPub.text || '',
      snap.text || '',
      snap.note || ''
    ];
  });
  const safeName = makeFileSlug(sender, 'DichNguoc');
  const stamp = (sub.submittedAt || new Date().toISOString()).slice(0, 10);
  await writeExcelOrCsv(`BanDichNguoc_${safeName}_${stamp}`, 'BanDichNguoc', [...metaRows, headerRow, ...dataRows], [8, 45, 45, 30]);
}

async function downloadSubmittedExpertExcel(subId) {
  const sub = state.expertSubmissions.find(s => s.id === subId);
  if (!sub) return;
  const orderedIds = getOrderedItemIds();
  const rowIds = orderedIds.length > 0 ? orderedIds : Object.keys(sub.snapshot || {});
  const sender = getSubmissionDisplayName(sub, 'ChuyenGia');
  const metaRows = [
    [`PHIẾU ĐÁNH GIÁ CHUYÊN GIA — ${getProjectTitle().toUpperCase()}`, ''],
    ['Phiên bản đánh giá', sub.synthesisVersionNumber ? `Phiên bản #${sub.synthesisVersionNumber}` : 'Bản dịch xuôi tổng hợp'],
    ['Chuyên gia', `${sender}${sub.submittedByEmail ? ` (${sub.submittedByEmail})` : ''}`],
    ['Thời gian gửi', formatSavedTime(sub.serverTimestamp || sub.submittedAt) || '—'],
    []
  ];
  const headerRow = [
    'STT',
    'BẢN GỐC',
    'BẢN DỊCH XUÔI 1',
    'BẢN DỊCH XUÔI 2',
    'BẢN DỊCH NGƯỢC 1',
    'BẢN DỊCH NGƯỢC 2',
    'BẢN DỊCH XUÔI TỔNG HỢP',
    'MỨC ĐỘ RÕ RÀNG',
    'MỨC ĐỘ LIÊN QUAN',
    'GÓP Ý CHỈNH SỬA'
  ];
  const dataRows = rowIds.map((id, idx) => {
    const snap = (sub.snapshot && sub.snapshot[id]) || {};
    const clRb = getRubricItem(snap.clarityScore);
    const relRb = getRubricItem(snap.relevanceScore || snap.score);
    const fwd1 = snap.forward1 || (Array.isArray(snap.forwardList) ? snap.forwardList[0] : '') || '';
    const fwd2 = snap.forward2 || (Array.isArray(snap.forwardList) ? snap.forwardList[1] : '') || '';
    const bck1 = snap.back1 || (Array.isArray(snap.backList) ? snap.backList[0] : '') || '';
    const bck2 = snap.back2 || (Array.isArray(snap.backList) ? snap.backList[1] : '') || '';
    return [
      idx + 1,
      snap.english || '',
      fwd1,
      fwd2,
      bck1,
      bck2,
      snap.vietnamese || '',
      clRb ? `${clRb.score} - ${clRb.clarity}` : '',
      relRb ? `${relRb.score} - ${relRb.relevance}` : '',
      snap.comment || ''
    ];
  });
  const safeName = makeFileSlug(sender, 'ChuyenGia');
  const stamp = (sub.submittedAt || new Date().toISOString()).slice(0, 10);
  await writeExcelOrCsv(
    `DanhGiaChuyenGia_${safeName}_${stamp}`,
    'DanhGiaChuyenGia',
    [...metaRows, headerRow, ...dataRows],
    [8, 36, 36, 36, 36, 36, 36, 26, 30, 32]
  );
}

async function exportSynthesisExcel(versionId = null) {
  const orderedIds = getOrderedItemIds();
  let itemsMap = (state.synthesisDoc && state.synthesisDoc.items) || {};
  let verLabel = 'Bản hiện tại';
  let verTag = '';
  if (versionId) {
    const ver = state.synthesisVersions.find(v => v.id === versionId);
    if (ver && ver.items) {
      itemsMap = ver.items;
      verLabel = `Phiên bản #${ver.versionNumber || ''} (${formatSavedTime(ver.serverTimestamp || ver.createdAt)})`;
      verTag = `_v${ver.versionNumber || ''}`;
    }
  }
  const srcLang = getSourceLangLabel().toUpperCase();
  const tgtLang = getTargetLangLabel().toUpperCase();
  const metaRows = [
    [`BẢN DỊCH XUÔI TỔNG HỢP — ${getProjectTitle().toUpperCase()}`, ''],
    ['Phiên bản', verLabel],
    []
  ];
  const headerRow = ['STT', srcLang, `${tgtLang} (TỔNG HỢP)`, 'GHI CHÚ'];
  const dataRows = orderedIds.map((id, idx) => {
    const it = state.items[id] || {};
    const entry = itemsMap[id] || {};
    return [
      idx + 1,
      it.source || '',
      entry.text || '',
      entry.note || ''
    ];
  });
  const slug = makeFileSlug(getProjectTitle());
  const stamp = new Date().toISOString().slice(0, 10);
  await writeExcelOrCsv(`BanDichXuoiTongHop${verTag}_${slug}_${stamp}`, 'TongHopDichXuoi', [...metaRows, headerRow, ...dataRows], [8, 46, 46, 30]);
}

// Xuất Excel tổng hợp Dịch xuôi
async function exportCSV() {
  const orderedIds = getOrderedItemIds();
  const latestSubs = getLatestForwardSubPerTranslator();
  const srcLang = getSourceLangLabel().toUpperCase();
  const tgtLang = getTargetLangLabel().toUpperCase();

  const headerRow = ['STT', srcLang];
  const colWidths = [8, 44];

  latestSubs.forEach((sub, idx) => {
    const label = getSubmissionDisplayName(sub, `Dịch giả ${idx + 1}`);
    headerRow.push(`${tgtLang} - ${label}`, `GHI CHÚ - ${label}`);
    colWidths.push(42, 28);
  });

  headerRow.push('BẢN DỊCH XUÔI TỔNG HỢP', 'GHI CHÚ TỔNG HỢP');
  colWidths.push(44, 28);

  const dataRows = orderedIds.map((id, idx) => {
    const item = state.items[id] || {};
    const row = [idx + 1, item.source || ''];
    latestSubs.forEach(sub => {
      const snap = (sub.snapshot && sub.snapshot[id]) || {};
      row.push(snap.text || '', snap.note || '');
    });
    const synEntry = getSavedSynthesisEntry(id);
    row.push(synEntry.text || '', synEntry.note || '');
    return row;
  });

  const slug = makeFileSlug(getProjectTitle());
  const stamp = new Date().toISOString().slice(0, 10);
  await writeExcelOrCsv(`TongHop_DichXuoi_${slug}_${stamp}`, 'TongHopDichXuoi', [headerRow, ...dataRows], colWidths);
}

// Xuất Excel tổng hợp Dịch ngược
async function exportBackSummaryExcel() {
  const orderedIds = getOrderedItemIds();
  const latestSubs = getLatestBackSubPerTranslator();
  const srcLang = getSourceLangLabel().toUpperCase();
  const tgtLang = getTargetLangLabel().toUpperCase();

  const headerRow = ['STT', `${srcLang} GỐC`, `${tgtLang} TỔNG HỢP`];
  const colWidths = [8, 42, 42];

  latestSubs.forEach((sub, idx) => {
    const label = getSubmissionDisplayName(sub, `Dịch giả ngược ${idx + 1}`);
    headerRow.push(`DỊCH NGƯỢC - ${label}`, `GHI CHÚ - ${label}`);
    colWidths.push(42, 28);
  });

  const dataRows = orderedIds.map((id, idx) => {
    const item = state.items[id] || {};
    const synPub = (state.synthesisDoc && state.synthesisDoc.publishedToBackItems && state.synthesisDoc.publishedToBackItems[id]) || {};
    const row = [
      idx + 1,
      item.source || '',
      synPub.text || ''
    ];
    latestSubs.forEach(sub => {
      const snap = (sub.snapshot && sub.snapshot[id]) || {};
      row.push(snap.text || '', snap.note || '');
    });
    return row;
  });

  const slug = makeFileSlug(getProjectTitle());
  const stamp = new Date().toISOString().slice(0, 10);
  await writeExcelOrCsv(`TongHop_DichNguoc_${slug}_${stamp}`, 'TongHopDichNguoc', [headerRow, ...dataRows], colWidths);
}

// Xuất Excel tổng hợp Đánh giá chuyên gia (chỉ tính các phiếu cùng phiên bản tổng hợp mới nhất)
async function exportExpertSummaryExcel() {
  const verInfo = getLatestSynthesisVersionInfo();
  if (!verInfo) {
    showToast('Chưa có Bản dịch xuôi tổng hợp nào được đồng bộ sang Hội đồng chuyên gia.', 'error');
    return;
  }

  const orderedIds = getOrderedItemIds();
  const latestSubs = getLatestExpertSubPerMember();
  const versionLabel = getLatestSynthesisVersionLabel(verInfo);

  const headerRow = [
    'STT',
    'BẢN GỐC',
    'BẢN DỊCH XUÔI TỔNG HỢP',
    'ĐIỂM TB RÕ RÀNG',
    'I-CVI RÕ RÀNG',
    'ĐIỂM TB LIÊN QUAN',
    'I-CVI LIÊN QUAN'
  ];
  const colWidths = [8, 40, 40, 18, 14, 18, 14];

  latestSubs.forEach((sub, i) => {
    const label = getSubmissionDisplayName(sub, `Chuyên gia ${i + 1}`);
    headerRow.push(`RÕ RÀNG - ${label}`, `LIÊN QUAN - ${label}`, `GÓP Ý - ${label}`);
    colWidths.push(22, 24, 30);
  });

  let totalClaritySum = 0;
  let totalClarityCount = 0;
  let totalRelevanceSum = 0;
  let totalRelevanceCount = 0;
  const clarityIcviValues = [];
  const relevanceIcviValues = [];

  const dataRows = orderedIds.map((id, idx) => {
    const item = state.items[id] || {};
    const synItem = (verInfo.publishedItems && verInfo.publishedItems[id]) ? verInfo.publishedItems[id] : null;
    const viText = String((synItem && synItem.text) || '');

    const evals = latestSubs.map(sub => {
      const snap = (sub.snapshot && sub.snapshot[id]) || {};
      return {
        clarityScore: Number(snap.clarityScore || 0),
        relevanceScore: Number(snap.relevanceScore || snap.score || 0),
        comment: String(snap.comment || '').trim()
      };
    });

    const validCl = evals.filter(e => e.clarityScore >= 1 && e.clarityScore <= 4);
    const validRel = evals.filter(e => e.relevanceScore >= 1 && e.relevanceScore <= 4);

    let clAvg = '';
    let clIcvi = '';
    if (validCl.length > 0) {
      const sum = validCl.reduce((s, e) => s + e.clarityScore, 0);
      totalClaritySum += sum;
      totalClarityCount += validCl.length;
      clAvg = Number((sum / validCl.length).toFixed(2));
      const icvi = validCl.filter(e => e.clarityScore >= 3).length / validCl.length;
      clarityIcviValues.push(icvi);
      clIcvi = Number(icvi.toFixed(2));
    }

    let relAvg = '';
    let relIcvi = '';
    if (validRel.length > 0) {
      const sum = validRel.reduce((s, e) => s + e.relevanceScore, 0);
      totalRelevanceSum += sum;
      totalRelevanceCount += validRel.length;
      relAvg = Number((sum / validRel.length).toFixed(2));
      const icvi = validRel.filter(e => e.relevanceScore >= 3).length / validRel.length;
      relevanceIcviValues.push(icvi);
      relIcvi = Number(icvi.toFixed(2));
    }

    const row = [
      idx + 1,
      item.source || '',
      viText,
      clAvg,
      clIcvi,
      relAvg,
      relIcvi
    ];

    evals.forEach(e => {
      const clRb = getRubricItem(e.clarityScore);
      const relRb = getRubricItem(e.relevanceScore);
      row.push(
        clRb ? `${clRb.score} - ${clRb.clarity}` : '',
        relRb ? `${relRb.score} - ${relRb.relevance}` : '',
        e.comment || ''
      );
    });

    return row;
  });

  const overallClAvg = totalClarityCount > 0 ? Number((totalClaritySum / totalClarityCount).toFixed(2)) : '';
  const overallRelAvg = totalRelevanceCount > 0 ? Number((totalRelevanceSum / totalRelevanceCount).toFixed(2)) : '';
  const sCviCl = clarityIcviValues.length > 0
    ? Number((clarityIcviValues.reduce((s, v) => s + v, 0) / clarityIcviValues.length).toFixed(2))
    : '';
  const sCviRel = relevanceIcviValues.length > 0
    ? Number((relevanceIcviValues.reduce((s, v) => s + v, 0) / relevanceIcviValues.length).toFixed(2))
    : '';

  const metaRows = [
    [`TỔNG HỢP ĐÁNH GIÁ HỘI ĐỒNG CHUYÊN GIA — ${getProjectTitle().toUpperCase()}`, ''],
    ['Phiên bản tổng hợp được đánh giá', versionLabel],
    ['Số chuyên gia đã gửi phiếu (cùng phiên bản)', latestSubs.length],
    ['Điểm TB chung (Rõ ràng) / S-CVI/Ave (Rõ ràng)', `${overallClAvg !== '' ? overallClAvg : '—'} / ${sCviCl !== '' ? sCviCl : '—'}`],
    ['Điểm TB chung (Liên quan) / S-CVI/Ave (Liên quan)', `${overallRelAvg !== '' ? overallRelAvg : '—'} / ${sCviRel !== '' ? sCviRel : '—'}`],
    []
  ];

  const summaryRow = [
    '',
    '',
    'TỔNG HỢP (TB chung & S-CVI/Ave)',
    overallClAvg,
    sCviCl,
    overallRelAvg,
    sCviRel
  ];

  const slug = makeFileSlug(getProjectTitle());
  const stamp = new Date().toISOString().slice(0, 10);
  const verTag = verInfo.versionNumber ? `_v${verInfo.versionNumber}` : '';
  await writeExcelOrCsv(
    `TongHop_DanhGiaChuyenGia${verTag}_${slug}_${stamp}`,
    'TongHopChuyenGia',
    [...metaRows, headerRow, ...dataRows, summaryRow],
    colWidths
  );
}

function exportJSON() {
  const payload = {
    exportedAt: new Date().toISOString(),
    projectConfig: state.projectConfig,
    accounts: state.accounts,
    items: state.items,
    inviteLinks: state.inviteLinks,
    synthesis: state.synthesisDoc,
    synthesisVersions: state.synthesisVersions,
    forwardDrafts: state.forwardDraftsByUser,
    backDrafts: state.backDraftsByUser,
    expertDrafts: state.expertDraftsByUser,
    forwardSubmissions: state.forwardSubmissions,
    backSubmissions: state.backSubmissions,
    expertSubmissions: state.expertSubmissions
  };
  const slug = makeFileSlug(getProjectTitle());
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}_Backup_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Đã xuất tệp sao lưu JSON thành công.', 'success');
}

// ============================================================================
// 11. ĐĂNG KÝ SỰ KIỆN TOÀN CỤC & KHỞI CHẠY
// ============================================================================
Object.assign(window, {
  handleGoogleLogin,
  handleLogout,
  openProfileEditModal,
  handleProfileEditSubmit,
  toggleSidebar,
  toggleInviteLinkMenu,
  openInviteLinkModal,
  handleInviteLinkSubmit,
  copyInviteLink,
  setActiveTab,
  setForwardSubTab,
  setBackSubTab,
  setExpertSubTab,
  setForwardSubFilter,
  setBackSubFilter,
  setExpertSubFilter,
  updateProjectConfigDraft,
  saveProjectConfig,
  enterQuestionsEditMode,
  cancelQuestionsEditMode,
  addQuestionDraftRow,
  updateQuestionDraftField,
  moveQuestionDraftRow,
  removeQuestionDraftRow,
  saveQuestionsDraft,
  openBulkImportModal,
  handleBulkImportSubmit,
  confirmClearAllQuestions,
  setSynthesisMode,
  exitSynthesisEditMode,
  setSynthesisFilter,
  updateSynthesisField,
  flushAutoSaveSynthesis,
  copyTranslatorItemToSynthesis,
  confirmPrefillSynthesisFromSelect,
  confirmSyncSynthesis,
  restoreSynthesisVersion,
  autoResizeTextarea,
  focusCellTextarea,
  openAccountViewModal,
  openModal,
  closeModal,
  openOriginalPreviewModal,
  openSubmittedModal,
  downloadSubmittedForwardExcel,
  downloadSubmittedBackExcel,
  downloadSubmittedExpertExcel,
  exportSynthesisExcel,
  exportCSV,
  exportBackSummaryExcel,
  exportExpertSummaryExcel,
  exportJSON
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCoordinatorAuth);
} else {
  initCoordinatorAuth();
}
