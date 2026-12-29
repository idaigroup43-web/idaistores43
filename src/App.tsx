import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  Calculator,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Clock,
  Cloud,
  Copy,
  CreditCard,
  Download,
  Globe,
  HelpCircle,
  Home,
  Info,
  Landmark,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Package,
  PhoneCall,
  Plane,
  Plus,
  PlusCircle,
  Receipt,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Sun,
  Tag,
  Truck,
  UserCheck,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AppDatabase,
  BusinessProfile,
  ExpenseRecord,
  InvoiceRecord,
  ItemRecord,
  KitchenCallAlert,
  LangCode,
  NavSection,
  OnlineStoreConfig,
  OnlineStoreOrder,
  ReportTab,
  SalesDocKind,
  SalesDocumentRecord,
  StaffLinkRecord,
  StaffSyncEventRecord,
  SyncedUserRecord,
} from './types';
import {
  clearDemoDatabase,
  createBlankBusiness,
  createFreshCustomerDatabase,
  createInitialDatabase,
  exportTransactionsCSV,
  formatCurrency,
  getStorageKeyForScope,
  hasStoredWorkspaceForScope,
  loadDatabaseForScope,
  offsetDaysStr,
  saveDatabaseForScope,
  todayStr,
  uid,
  WorkspaceStorageScope,
} from './data/store';
import { DashboardView } from './components/DashboardView';
import { ItemsModule } from './components/ItemsModule';
import { PartiesModule } from './components/PartiesModule';
import { LoyaltyModule } from './components/LoyaltyModule';
import { SalesModule } from './components/SalesModule';
import { SalesDocumentEditor } from './components/SalesDocumentEditor';
import { InvoicePreviewStudio } from './components/InvoicePreviewStudio';
import { PosModule } from './components/PosModule';
import { ExpensesModule } from './components/ExpensesModule';
import { PaymentsModule } from './components/PaymentsModule';
import { CashBankModule, CashBankSection } from './components/CashBankModule';
import { UtilitiesModule, UtilitiesSection } from './components/UtilitiesModule';
import {
  DEFAULT_CUSTOM_ROLES,
  isNavAllowedForRole,
  SyncShareModule,
} from './components/SyncShareModule';
import { BillingModal } from './components/BillingModal';
import {
  ReportsView,
} from './components/BusinessModules';
import { HrPageSection, HrPayrollModule } from './components/HrPayrollModule';
import { OnlineStoreModule } from './components/OnlineStoreModule';
import { CouponsModule } from './components/CouponsModule';
import { CustomerDataModule } from './components/CustomerDataModule';
import { AiSalesAgentModule } from './components/AiSalesAgentModule';
import { BankTransferModule } from './components/BankTransferModule';
import { subscribeUnreadBankTransfers } from './services/bankTransferService';
import { loadLocalStoreOrders } from './utils/localStoreOrders';
import {
  AdminLoginGate,
  AdminRole,
  AdminUserInfo,
  ServerStaffUserPayload,
} from './components/AdminLoginGate';
import { DeliveryCompanyModule } from './components/DeliveryCompanyModule';
import { SettingsModule, getBizAppSettings } from './components/SettingsModule';
import { EditFirmProfileView } from './components/EditFirmProfileView';
import { getCurrencyForCountry, GLOBAL_COUNTRY_OPTIONS } from './data/currencies';
import { SoftwareLogo } from './components/SoftwareLogo';
import { GodownModule } from './components/GodownModule';
import { TravelModule } from './components/TravelModule';
import { computeDocumentPaymentStatus } from './utils/documentLinking';
import {
  applySaveExpenseToBiz,
  applySaveInvoiceToBiz,
  applySaveSalesDocToBiz,
} from './utils/txAccounting';
import { StandaloneKitchenScreen } from './components/StandaloneKitchenScreen';
import { PublicOnlineStoreView } from './components/PublicOnlineStoreView';
import { PWAInstallButton, OfflineIndicator } from './components/PWAInstallPrompt';
import { buildWhatsAppChatUrl } from './utils/whatsapp';
import {
  buildPublicStoreCatalogPayloads,
  buildPublicStoreOnlineBanks,
  extractIdaiRouteFromLocation,
  extractMarketRouteFromLocation,
  extractStoreSlugFromLocation,
  fetchOwnerPublicStoresByUid,
  fetchPublicStoreOrdersFromCloud,
  normalizeWebsiteUrl,
  PublicStoreSnapshot,
  publishPublicStoreToCloud,
  publishStaffOnlineBanksToCloud,
  sanitizeStoreSlug,
  subscribeOwnerPublicStoreActivity,
} from './services/publicStoreService';
import { saveLocalStorePreview } from './utils/localStorePreview';
import {
  buildNewProductNotification,
  dispatchNewProductAlert,
} from './utils/storeNotifications';
import { mergeCloudOrdersWithStockSync } from './utils/onlineOrderStock';
import { auth, googleProvider } from './firebase';
import {
  CustomerLicense,
  DEFAULT_SUPPORT_CONFIG,
  DemoTrialRecord,
  generateBusinessIdCode,
  getLicenseExpiryInfo,
  isLicenseCurrentlyValid,
  isMainLicense,
  isOwnerAdminUser,
  isUserLicense,
  LicensingSupportConfig,
  recordVerifiedUserSession,
  saveBusinessOnboardingProfile,
  subscribeAllDemos,
  subscribeAllLicenses,
  subscribeCustomerLicense,
  subscribeSupportConfig,
  subscribeUserDemo,
  subscribeUserProfile,
  type UserProfileRecord,
} from './services/licenseService';
import {
  BusinessIdSetupGate,
  CloudLicenseGate,
  LoginIntentMode,
  OwnerLicenseManager,
} from './components/LicensingModule';
import {
  AppUpdateState,
  checkForAppUpdates,
  getAppUpdateState,
  installPendingAppUpdate,
  subscribeAppUpdate,
} from './services/appUpdateService';
import { AboutUpdatesModal } from './components/AboutUpdatesModal';
import {
  clearWorkspaceCloudDownloaded,
  fetchWorkspaceSnapshotFromCloud,
  getLocalWorkspaceTimestamp,
  isFirestoreQuotaError,
  isLikelyUntouchedSeedDb,
  ONE_MIB_BYTES,
  pullAndMergeWorkspaceFromCloud,
  pushWorkspaceSnapshotToCloud,
  setLocalWorkspaceTimestamp,
  subscribeWorkspaceByOwnerUid,
} from './services/workspaceSyncService';
import {
  estimateUtf8Bytes,
  mergeWorkspaceDatabases,
  stampBizChanges,
  stripDeletedFromBusiness,
} from './utils/workspaceMerge';
import {
  buildDeviceSessionRecord,
  fetchDeviceLocationHint,
  getOrCreateLocalDeviceId,
  removeDeviceSessionList,
  upsertDeviceSessionList,
} from './utils/deviceSession';
import { ClearDataSecretModal } from './components/ClearDataSecretModal';
import {
  deleteStaffLinkRecord,
  markStaffEventApplied,
  pushStaffSyncEvent,
  subscribePendingStaffEvents,
  subscribeStaffLinksForEmail,
  upsertStaffLinkRecord,
} from './services/staffLinkService';
import {
  applyStaffDeltaToBiz,
  computeBizDelta,
  getAllowedBusinessUnitsForUser,
  projectBizForStaffScope,
  projectDatabaseForStaff,
} from './utils/staffDeltaSync';

// Strict production license enforcement: only Owner ID and Owner-registered Main/User IDs via Google Login.
const DEV_DISABLE_GOOGLE_LOGIN = false;

const NAV_ITEMS: {
  id: NavSection;
  en: string;
  ur: string;
  icon: React.ReactNode;
  children?: { id: NavSection; en: string; ur: string }[];
}[] = [
  { id: 'home', en: 'Home', ur: 'Dashboard', icon: <Home className="w-4 h-4" /> },
  { id: 'items', en: 'Items', ur: 'Items / Stock', icon: <Package className="w-4 h-4" /> },
  {
    id: 'parties',
    en: 'Parties',
    ur: 'Parties (Khata)',
    icon: <Users className="w-4 h-4" />,
    children: [
      { id: 'parties', en: 'All Parties', ur: 'Tamam Parties' },
      { id: 'loyalty', en: 'Loyalty Points', ur: 'Loyalty Points' },
    ],
  },
  {
    id: 'sales',
    en: 'Sales',
    ur: 'Farokht (Sales)',
    icon: <Receipt className="w-4 h-4" />,
    children: [
      { id: 'sales', en: 'Sale Invoices', ur: 'Sale Invoices' },
      { id: 'sale_quotation', en: 'Sale Quotation', ur: 'Sale Quotation' },
      { id: 'proforma_invoice', en: 'Proforma Invoice', ur: 'Proforma Invoice' },
      { id: 'sale_order', en: 'Sale Order', ur: 'Sale Order' },
      { id: 'delivery_challan', en: 'Delivery Challan', ur: 'Delivery Challan' },
      { id: 'sale_return', en: 'Sale Return/ Cr. Note', ur: 'Sale Return / Cr. Note' },
      { id: 'job_work_out', en: 'Job Work Out', ur: 'Job Work Out' },
      { id: 'pos', en: 'POS', ur: 'POS Counter' },
    ],
  },
  { id: 'store', en: 'Online Store', ur: 'Online Catalog', icon: <Globe className="w-4 h-4" /> },
  { id: 'coupons', en: 'Discount Coupons', ur: 'Discount Coupons', icon: <Tag className="w-4 h-4" /> },
  { id: 'customer_data', en: 'Customer Data', ur: 'Customer Data', icon: <Users className="w-4 h-4" /> },
  { id: 'ai_sales_agent', en: 'AI Sales Agent', ur: 'AI Sales Agent', icon: <Sparkles className="w-4 h-4" /> },
  { id: 'bank_transfer', en: 'Bank Transfer', ur: 'Bank Transfer', icon: <Landmark className="w-4 h-4" /> },
  {
    id: 'purchase',
    en: 'Purchase',
    ur: 'Kharid (Purchase)',
    icon: <ShoppingCart className="w-4 h-4" />,
    children: [
      { id: 'purchase', en: 'Purchase Bill', ur: 'Purchase Bill' },
      { id: 'purchase_order', en: 'Purchase Order', ur: 'Purchase Order' },
      { id: 'purchase_return', en: 'Purchase Return/ Dr. Note', ur: 'Purchase Return / Dr. Note' },
    ],
  },
  { id: 'expenses', en: 'Expenses', ur: 'Kharcha', icon: <Wallet className="w-4 h-4" /> },
  {
    id: 'payment',
    en: 'Payment',
    ur: 'Wasooli / Adaigi',
    icon: <CreditCard className="w-4 h-4" />,
    children: [
      { id: 'payment', en: 'Payment In', ur: 'Payment In (Wasooli)' },
      { id: 'payment_out', en: 'Payment Out', ur: 'Payment Out (Adaigi)' },
    ],
  },
  {
    id: 'bank',
    en: 'Cash & Bank',
    ur: 'Cash aur Bank',
    icon: <Landmark className="w-4 h-4" />,
    children: [
      { id: 'bank', en: 'Bank Account', ur: 'Bank Account' },
      { id: 'cash_payments', en: 'Cash Payments', ur: 'Cash Payments' },
      { id: 'cod_account', en: 'COD Account', ur: 'COD Account' },
      { id: 'petty_cash', en: 'Petty Cash', ur: 'Petty Cash' },
      { id: 'cheque', en: 'Cheque', ur: 'Cheque Details' },
      { id: 'loan_account', en: 'Loan Account', ur: 'Loan Account' },
    ],
  },
  { id: 'report', en: 'Report', ur: 'Reports', icon: <BarChart3 className="w-4 h-4" /> },
  {
    id: 'delivery_company',
    en: 'Delivery Company',
    ur: 'Delivery Company',
    icon: <Truck className="w-4 h-4" />,
  },
  {
    id: 'utilities',
    en: 'Utilities',
    ur: 'Tools / Utilities',
    icon: <Wrench className="w-4 h-4" />,
    children: [
      { id: 'utilities', en: 'Barcode Generator', ur: 'Barcode Generator' },
      { id: 'import_item', en: 'Import Item', ur: 'Import Item' },
      { id: 'import_parties', en: 'Import Parties', ur: 'Import Parties' },
      { id: 'bulk_update_items', en: 'Update Items In Bulk', ur: 'Update Items In Bulk' },
      { id: 'export_item', en: 'Export Item', ur: 'Export Item' },
      { id: 'export_parties', en: 'Export Parties', ur: 'Export Parties' },
      { id: 'backup', en: 'Backup', ur: 'Backup' },
      { id: 'recycle_bin', en: 'Recycle Bin', ur: 'Recycle Bin' },
      { id: 'purchase_limit', en: 'Purchase & Limit Settings', ur: 'Purchase & Limit Settings' },
      { id: 'close_fy', en: 'Close Financial Year', ur: 'Close Financial Year' },
      { id: 'track_salesperson', en: 'Track Salesperson', ur: 'Track Salesperson' },
      { id: 'system_audit', en: 'System Health & Self-Test', ur: 'System Test & Audit' },
    ],
  },
  { id: 'backup', en: 'Sync, Share & Backup', ur: 'Sync & Backup', icon: <Cloud className="w-4 h-4" /> },
  {
    id: 'hr',
    en: 'HR & Payroll',
    ur: 'Staff / Tankhwah',
    icon: <Briefcase className="w-4 h-4" />,
    children: [
      { id: 'hr', en: 'Dashboard', ur: 'HR Dashboard' },
      { id: 'hr_employees', en: 'Employees', ur: 'Employees' },
      { id: 'hr_masters', en: 'HR Masters', ur: 'HR Masters' },
      { id: 'hr_custom_fields', en: 'Custom Fields', ur: 'Custom Fields' },
      { id: 'hr_assets', en: 'Employee Assets', ur: 'Employee Assets' },
      { id: 'hr_payroll', en: 'Payroll Run', ur: 'Payroll Run' },
    ],
  },
  { id: 'settings', en: 'Settings', ur: 'Settings', icon: <Settings className="w-4 h-4" /> },
];

export default function App() {
  const [db, setDb] = useState<AppDatabase>(() => createFreshCustomerDatabase('MY BUSINESS'));
  const [activeSessionUser, setActiveSessionUser] = useState<SyncedUserRecord | null>(() => {
    try {
      const raw = sessionStorage.getItem('pb_react_session_user');
      return raw ? (JSON.parse(raw) as SyncedUserRecord) : null;
    } catch {
      return null;
    }
  });

  // Firebase Auth, Customer License & Demo Trial State
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [cloudAuthError, setCloudAuthError] = useState('');
  const [loginIntent, setLoginIntent] = useState<LoginIntentMode>('customer');
  const [devLoginScreenOpen, setDevLoginScreenOpen] = useState(false);
  const loginIntentRef = useRef<LoginIntentMode>('customer');
  const [customerLicense, setCustomerLicense] = useState<CustomerLicense | null>(null);
  const [userDemo, setUserDemo] = useState<DemoTrialRecord | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfileRecord | null>(null);
  const [licenseLoading, setLicenseLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [userProfileLoading, setUserProfileLoading] = useState(false);
  const [phoneVerifiedKey, setPhoneVerifiedKey] = useState<string>(() => {
    try {
      return typeof window !== 'undefined' ? window.sessionStorage.getItem('idai_phone_verified_key') || '' : '';
    } catch {
      return '';
    }
  });
  const currentDeviceId = React.useMemo(() => getOrCreateLocalDeviceId(), []);
  const [demoSetupPending, setDemoSetupPending] = useState(false);
  const [onboardingSubmitting, setOnboardingSubmitting] = useState(false);
  const [onboardingError, setOnboardingError] = useState('');
  const [licenseCheckNonce, setLicenseCheckNonce] = useState(0);
  const [demoExpiryTick, setDemoExpiryTick] = useState(0);
  const [allLicenses, setAllLicenses] = useState<CustomerLicense[]>([]);
  const [allDemos, setAllDemos] = useState<DemoTrialRecord[]>([]);
  const [supportConfig, setSupportConfig] =
    useState<LicensingSupportConfig>(DEFAULT_SUPPORT_CONFIG);
  const [licenseManagerOpen, setLicenseManagerOpen] = useState(false);

  // Staff Cloud Link & Live Main-ID Delta Sync State
  const [staffLinks, setStaffLinks] = useState<StaffLinkRecord[]>([]);
  const [staffLinkLoading, setStaffLinkLoading] = useState(false);
  const [ownerCloudDb, setOwnerCloudDb] = useState<AppDatabase | null>(null);
  const [pendingStaffEvents, setPendingStaffEvents] = useState<StaffSyncEventRecord[]>([]);
  const [localQueuedStaffEvents, setLocalQueuedStaffEvents] = useState<
    { eventId: string; bizId: string; payloadJson: string; clientCreatedAt: number }[]
  >([]);
  const [staffSyncError, setStaffSyncError] = useState('');
  const [staffSelectedBizId, setStaffSelectedBizId] = useState('');

  // Cloud Hydration & Sync Status
  const [cloudHydrating, setCloudHydrating] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<{
    state: 'idle' | 'syncing' | 'synced' | 'warning' | 'error' | 'offline';
    message?: string;
    lastSyncedAt?: number;
    bytes?: number;
  }>({ state: 'idle' });

  // Navigation & UI state
  const [lang, setLang] = useState<LangCode>('en');
  const [menuQuery, setMenuQuery] = useState('');
  const [navHist, setNavHist] = useState<NavSection[]>(['home']);
  const [navIdx, setNavIdx] = useState(0);
  const [reportTab, setReportTab] = useState<ReportTab>('sales');
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({});
  const [hrInitialEmpTab, setHrInitialEmpTab] = useState<'employees' | 'expenses' | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [staffLoginOpen, setStaffLoginOpen] = useState(false);
  const [staffUserIdInput, setStaffUserIdInput] = useState('');
  const [staffPasswordInput, setStaffPasswordInput] = useState('');
  const [staffLoginError, setStaffLoginError] = useState('');
  const [ownerReturnPasswordInput, setOwnerReturnPasswordInput] = useState('');

  // Modals
  const [billModalType, setBillModalType] = useState<'sale' | 'purchase' | null>(null);
  const [fullSaleEditorOpen, setFullSaleEditorOpen] = useState(false);
  const [fullPurchaseEditorOpen, setFullPurchaseEditorOpen] = useState(false);
  const [clearDataModalOpen, setClearDataModalOpen] = useState(false);
  const [purchaseEditorPreset, setPurchaseEditorPreset] = useState<{
    existing?: InvoiceRecord | null;
    businessUnit?: BusinessProfile['invoices'][number]['businessUnit'];
    godown?: string;
  } | null>(null);
  const [fullExpenseEditorOpen, setFullExpenseEditorOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [cmsDark, setCmsDark] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && localStorage.getItem('idai_cms_theme_v1') === 'dark';
    } catch {
      return false;
    }
  });
  const [calcExpr, setCalcExpr] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [newBizOpen, setNewBizOpen] = useState(false);
  const [newBizName, setNewBizName] = useState('');
  const [newBizCountry, setNewBizCountry] = useState('Pakistan');
  const [newBizPhone, setNewBizPhone] = useState('');
  const [newBizUserId, setNewBizUserId] = useState('');
  const [newBizPassword, setNewBizPassword] = useState('');
  const [softwareSettingsOverlayOpen, setSoftwareSettingsOverlayOpen] = useState(false);
  const [companySwitcherOpen, setCompanySwitcherOpen] = useState(false);
  const [companySearch, setCompanySearch] = useState('');
  const switcherRef = useRef<HTMLDivElement | null>(null);
  const [updateState, setUpdateState] = useState<AppUpdateState>(() => getAppUpdateState());
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [installingUpdateBanner, setInstallingUpdateBanner] = useState(false);
  const [sizeWarningDismissedBytes, setSizeWarningDismissedBytes] = useState<number | null>(null);
  const lastSeenBuildRef = useRef(updateState.latestBuildId);
  const [helpMenuOpen, setHelpMenuOpen] = useState(false);
  const helpMenuRef = useRef<HTMLDivElement | null>(null);
  const [aboutModalMode, setAboutModalMode] = useState<'about' | 'check_result' | 'support' | null>(null);
  const [previewInv, setPreviewInv] = useState<{
    invoice: InvoiceRecord;
    docTitle?: string;
    autoPrint?: boolean;
    autoWhatsApp?: boolean;
  } | null>(null);

  const [kitchenCallAlerts, setKitchenCallAlerts] = useState<KitchenCallAlert[]>([]);
  const kdsAckSeqRef = useRef(0);
  const kdsParams = (() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      return {
        isKds: sp.get('kds') === '1',
        bizId: sp.get('biz') || '',
        station: sp.get('station') || 'All',
      };
    } catch {
      return { isKds: false, bizId: '', station: 'All' };
    }
  })();
  const publicStoreSlug = React.useMemo(() => extractStoreSlugFromLocation(), []);
  const marketRoute = React.useMemo(() => extractMarketRouteFromLocation(), []);
  const idaiRoute = React.useMemo(() => extractIdaiRouteFromLocation(), []);
  const deletedFollowerIdsRef = useRef<Set<string>>(new Set());
  const [publishedStoreSlugsMap, setPublishedStoreSlugsMap] = useState<Record<string, string>>({});
  const publishedStoreSlugsRef = useRef<Record<string, string>>({});
  publishedStoreSlugsRef.current = publishedStoreSlugsMap;
  const [cloudOwnedStores, setCloudOwnedStores] = useState<PublicStoreSnapshot[]>([]);
  const [cloudHydratedScope, setCloudHydratedScope] = useState<string>('');
  const [cloudDownloadedScope, setCloudDownloadedScope] = useState<string>('');
  const [inAppStorePreviewSlug, setInAppStorePreviewSlug] = useState<string | null>(null);
  const isViewingWebsite = Boolean(
    marketRoute.isMarket ||
      publicStoreSlug ||
      inAppStorePreviewSlug ||
      idaiRoute.mode === 'website'
  );
  const [adminAuthState, setAdminAuthState] = useState<{
    loading: boolean;
    configured: boolean;
    authenticated: boolean;
    role: AdminRole;
    admin: AdminUserInfo | null;
    staffUser: ServerStaffUserPayload | null;
  }>({
    loading: idaiRoute.mode === 'admin',
    configured: false,
    authenticated: false,
    role: 'customer',
    admin: null,
    staffUser: null,
  });

  // Google Maps Demo Key quota/auth warning banner state (kept at top App level)
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    if (idaiRoute.mode !== 'admin') return;
    let alive = true;
    fetch('/api/admin/me', { credentials: 'same-origin' })
      .then(async (res) => {
        const data = (await res.json()) as {
          ok?: boolean;
          configured?: boolean;
          authenticated?: boolean;
          role?: AdminRole;
          admin?: AdminUserInfo;
          staffUser?: ServerStaffUserPayload | null;
        };
        if (!alive) return;
        const resolvedRole: AdminRole =
          data.role === 'owner' || data.admin?.role === 'owner'
            ? 'owner'
            : data.role === 'staff' || data.admin?.role === 'staff'
              ? 'staff'
              : 'customer';
        setAdminAuthState({
          loading: false,
          configured: Boolean(data.configured),
          authenticated: Boolean(data.authenticated),
          role: resolvedRole,
          admin: data.admin || null,
          staffUser: data.staffUser || null,
        });
      })
      .catch(() => {
        if (!alive) return;
        setAdminAuthState({
          loading: false,
          configured: false,
          authenticated: false,
          role: 'customer',
          admin: null,
          staffUser: null,
        });
      });
    return () => {
      alive = false;
    };
  }, [idaiRoute.mode]);

  useEffect(() => {
    try {
      localStorage.setItem('idai_cms_theme_v1', cmsDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('cms-dark', cmsDark && !isViewingWebsite);
    }
    return () => {
      if (typeof document !== 'undefined') {
        document.documentElement.classList.remove('cms-dark');
      }
    };
  }, [cmsDark, isViewingWebsite]);

  const lastAppliedSnapshotRef = useRef<AppDatabase | null>(null);
  const loadedScopeKeyRef = useRef('');
  const cloudHydratedScopeRef = useRef('');
  // Strictly set ONLY after a successful cloud download (never on error/offline)
  const cloudDownloadedScopeRef = useRef('');
  const cloudPushTimerRef = useRef<number | null>(null);
  const cloudPushInFlightRef = useRef(false);
  const cloudPushQueuedRef = useRef(false);
  const cloudPushRunnerRef = useRef<(() => void) | null>(null);
  const urgentCloudPushRef = useRef(false);
  const cloudQuotaBlockedUntilRef = useRef(0);
  const lastCloudHeartbeatAtRef = useRef(0);
  const latestDbRef = useRef<AppDatabase>(db);
  latestDbRef.current = db;
  const staffMergedRawDbRef = useRef<AppDatabase | null>(null);
  const lastPushedClientTsRef = useRef(0);
  const lastRemoteClientTsRef = useRef(0);
  const appliedStaffMarkedRef = useRef<Set<string>>(new Set());
  const pendingStaffAckIdsRef = useRef<Set<string>>(new Set());

  const isCloudQuotaBlocked = () => Date.now() < cloudQuotaBlockedUntilRef.current;
  const applyCloudQuotaExceededStatus = (bytes?: number) => {
    cloudQuotaBlockedUntilRef.current = Date.now() + 10 * 60_000;
    cloudPushQueuedRef.current = false;
    if (cloudPushTimerRef.current) {
      window.clearTimeout(cloudPushTimerRef.current);
      cloudPushTimerRef.current = null;
    }
    setCloudSyncStatus({
      state: 'error',
      ...(typeof bytes === 'number' ? { bytes } : {}),
      message: 'Daily cloud write limit reached — saving locally. Resets at midnight Pacific.',
    });
  };

  useEffect(() => {
    const unsub = subscribeAppUpdate((next) => {
      if (next.latestBuildId && next.latestBuildId !== lastSeenBuildRef.current) {
        lastSeenBuildRef.current = next.latestBuildId;
        setUpdateBannerDismissed(false);
      }
      setUpdateState(next);
    });
    const timer = window.setTimeout(() => {
      void checkForAppUpdates(false);
    }, 1500);
    return () => {
      unsub();
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!companySwitcherOpen && !helpMenuOpen) return;
    const onDocClick = (ev: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(ev.target as Node)) {
        setCompanySwitcherOpen(false);
      }
      if (helpMenuRef.current && !helpMenuRef.current.contains(ev.target as Node)) {
        setHelpMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [companySwitcherOpen, helpMenuOpen]);

  const currentSec = navHist[navIdx] || 'home';
  const isOwnerAdmin = isOwnerAdminUser(firebaseUser?.email);
  // In /admin mode, ONLY an explicit Owner ID login session shows Licenses & OwnerLicenseManager.
  // Customer Email + Password login NEVER sees the Licenses button or Owner panel.
  const isOwnerSession =
    idaiRoute.mode === 'admin'
      ? adminAuthState.authenticated && adminAuthState.role === 'owner'
      : isOwnerAdmin;
  const licenseValid = isLicenseCurrentlyValid(customerLicense);
  // Customer Main IDs are permanently disabled — single Owner ID + User IDs only.
  const isMainLicensed = false;
  const isUserLicensed = licenseValid && isUserLicense(customerLicense);
  // Demo trials are permanently disabled — strictly registered licenses & Owner ID only.
  const adminServerStaffLink = React.useMemo<StaffLinkRecord | null>(() => {
    if (
      idaiRoute.mode !== 'admin' ||
      !adminAuthState.authenticated ||
      adminAuthState.role !== 'staff' ||
      !adminAuthState.staffUser
    ) {
      return null;
    }
    const s = adminAuthState.staffUser;
    return {
      id: s.id,
      linkId: `srv_${s.id}`,
      mainOwnerUid: 'admin-main',
      mainOwnerEmail: '',
      mainBusinessName: s.mainBusinessName || 'IDAI STORES 43',
      bizId: s.bizId || 'b1',
      staffName: s.name,
      staffEmail: s.email,
      userId: s.userId,
      phone: s.phone,
      roleId: s.roleId,
      roleName: s.roleName,
      firmMode: s.firmMode,
      allowedFirmIdsCsv: (s.allowedFirmIds || []).join(','),
      businessMode: s.businessMode,
      allowedBusinessUnitsCsv: (s.allowedBusinessUnits || []).join(','),
      allowedBizMode: s.allowedBizMode,
      allowedBizIdsCsv: (s.allowedBizIds || []).join(','),
      godownMode: s.godownMode,
      godownsCsv: (s.godowns || []).join(','),
      active: s.active !== false,
    };
  }, [idaiRoute.mode, adminAuthState.authenticated, adminAuthState.role, adminAuthState.staffUser]);

  const isAdminStaffMode = Boolean(adminServerStaffLink);
  // Registered User ID (licensed by Owner with time limit under a Main ID) ALWAYS enters their
  // linked Main ID business directly — never creates a separate business or Main ID.
  const activeStaffLink = adminServerStaffLink
    ? adminServerStaffLink
    : !isOwnerAdmin && loginIntent !== 'owner' && isUserLicensed
      ? staffLinks.find((l) => l.active) || null
      : null;
  const pausedStaffLink =
    !adminServerStaffLink && !isOwnerAdmin && !activeStaffLink && loginIntent !== 'owner'
      ? staffLinks.find((l) => !l.active) || null
      : null;
  const isStaffLinkedMode = Boolean(
    isAdminStaffMode ||
      (firebaseUser && firebaseUser.emailVerified && activeStaffLink && isUserLicensed)
  );
  const waitingForMainLink = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      !isOwnerAdmin &&
      !isStaffLinkedMode &&
      !staffLinkLoading &&
      !licenseLoading &&
      loginIntent !== 'owner' &&
      isUserLicensed
  );

  const needsOnboarding = false;
  const phoneVerifySessionKey =
    firebaseUser?.uid && firebaseUser.email
      ? `${firebaseUser.uid}:${firebaseUser.email.trim().toLowerCase()}`
      : '';
  const needsCustomerPhoneVerification = false;
  const isDevBypassActive = false;
  const isCloudLicensed = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      (isOwnerAdmin || isStaffLinkedMode)
  );
  const workspaceScopeMode: WorkspaceStorageScope['mode'] | null =
    publicStoreSlug || marketRoute.isMarket || !isCloudLicensed || isStaffLinkedMode || !firebaseUser?.email
      ? null
      : isOwnerAdmin
        ? 'owner'
        : null;
  const workspaceScopeEmail = firebaseUser?.email || '';
  const workspaceScopeUid = firebaseUser?.uid || '';
  const workspaceScope = React.useMemo<WorkspaceStorageScope | null>(() => {
    if (!workspaceScopeMode || !workspaceScopeEmail) return null;
    return { mode: workspaceScopeMode, email: workspaceScopeEmail, uid: workspaceScopeUid };
  }, [workspaceScopeMode, workspaceScopeEmail, workspaceScopeUid]);
  const workspaceScopeKey = workspaceScope ? getStorageKeyForScope(workspaceScope) : '';

  // Merge pending cloud & optimistic local staff delta events onto live Main Owner snapshot
  const staffMergedRawDb = React.useMemo<AppDatabase | null>(() => {
    if (!isStaffLinkedMode || !ownerCloudDb) return null;
    const eventsToMerge = [...pendingStaffEvents, ...localQueuedStaffEvents];
    if (eventsToMerge.length === 0) return ownerCloudDb;
    const seenIds = new Set<string>();
    const orderedEvents = eventsToMerge.filter((ev) => {
      if (!ev.eventId || seenIds.has(ev.eventId)) return false;
      seenIds.add(ev.eventId);
      return true;
    });
    const nextBusinesses = ownerCloudDb.businesses.map((b) => {
      let cur = b;
      for (const ev of orderedEvents) {
        if (ev.bizId === cur.id) {
          cur = applyStaffDeltaToBiz(cur, ev.eventId, ev.payloadJson).nextBiz;
        }
      }
      return cur;
    });
    return { ...ownerCloudDb, businesses: nextBusinesses };
  }, [isStaffLinkedMode, ownerCloudDb, pendingStaffEvents, localQueuedStaffEvents]);
  staffMergedRawDbRef.current = staffMergedRawDb;

  const staffProjection = React.useMemo(() => {
    if (!isStaffLinkedMode || !staffMergedRawDb || !activeStaffLink) return null;
    const baseDb: AppDatabase = staffSelectedBizId
      ? { ...staffMergedRawDb, activeBizId: staffSelectedBizId }
      : staffMergedRawDb;
    return projectDatabaseForStaff(baseDb, activeStaffLink);
  }, [isStaffLinkedMode, staffMergedRawDb, activeStaffLink, staffSelectedBizId]);

  const effectiveDb = isStaffLinkedMode && staffProjection ? staffProjection.scopedDb : db;
  const effectiveSessionUser =
    isStaffLinkedMode && staffProjection ? staffProjection.staffUser : activeSessionUser;
  const isRestrictedCompanyUser = Boolean(
    isStaffLinkedMode || isUserLicensed || effectiveSessionUser
  );
  // Single online business ID — creating new companies is permanently disabled.
  const canCreateNewCompany = false;
  const canEditCompany = !isRestrictedCompanyUser;
  const rawActiveBiz =
    effectiveDb.businesses.find((b) => b.id === effectiveDb.activeBizId) ||
    effectiveDb.businesses[0];
  // Hide soft-deleted tombstones (`deleted: true`) from all UI modules while keeping them in `db` for sync
  const activeBiz = React.useMemo(
    () => stripDeletedFromBusiness(rawActiveBiz),
    [rawActiveBiz]
  );
  const publishedStoreSlug = publishedStoreSlugsMap[activeBiz.id] || '';
  const [unreadBankTransferCount, setUnreadBankTransferCount] = useState(0);
  useEffect(() => {
    const slug = sanitizeStoreSlug(publishedStoreSlug || activeBiz.onlineStore?.slug || 'mybusiness');
    return subscribeUnreadBankTransfers(slug, (cnt) => setUnreadBankTransferCount(cnt));
  }, [publishedStoreSlug, activeBiz.onlineStore?.slug]);
  const restaurantModeActive = false;

  // Restore persisted staff offline queue if browser refreshed before Main ID merged
  const staffQueueStorageKey =
    isStaffLinkedMode && activeStaffLink && firebaseUser?.email
      ? `mbs_staff_queue_${activeStaffLink.mainOwnerUid}_${firebaseUser.email.trim().toLowerCase()}`
      : '';

  useEffect(() => {
    if (!staffQueueStorageKey) {
      return;
    }
    try {
      const raw = localStorage.getItem(staffQueueStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          eventId: string;
          bizId: string;
          payloadJson: string;
          clientCreatedAt: number;
        }[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setLocalQueuedStaffEvents(parsed);
        }
      }
    } catch {
      // ignore corrupted queue storage
    }
  }, [staffQueueStorageKey]);

  useEffect(() => {
    if (!staffQueueStorageKey) return;
    try {
      if (localQueuedStaffEvents.length === 0) {
        localStorage.removeItem(staffQueueStorageKey);
      } else {
        localStorage.setItem(staffQueueStorageKey, JSON.stringify(localQueuedStaffEvents));
      }
    } catch {
      // ignore storage quota errors
    }
  }, [staffQueueStorageKey, localQueuedStaffEvents]);

  // Helper: score workspace data richness when comparing un-timestamped local vs cloud snapshot
  const scoreWorkspaceRichness = (candidate: AppDatabase | null | undefined): number => {
    if (!candidate || !Array.isArray(candidate.businesses)) return 0;
    return candidate.businesses.reduce((acc, b) => {
      return (
        acc +
        (b.invoices?.length || 0) * 10 +
        (b.payments?.length || 0) * 8 +
        (b.salesDocs?.length || 0) * 6 +
        (b.expenses?.length || 0) * 5 +
        (b.parties?.length || 0) * 3 +
        (b.items?.length || 0) * 2 +
        (b.syncedUsers?.length || 0) * 15 +
        (b.banks?.length || 0) * 4
      );
    }, 0);
  };

  const formatSizeWarning = (bytes?: number) => {
    const usedKb = Math.round((bytes || 0) / 1024);
    const maxKb = Math.round(ONE_MIB_BYTES / 1024);
    return `Cloud payload near 1 MiB limit (${usedKb} KB / ${maxKb} KB). Export backup or trim old media.`;
  };

  const applyCloudSyncSuccessStatus = (ts: number, bytes?: number, nearLimit?: boolean) => {
    if (nearLimit) {
      setCloudSyncStatus({
        state: 'warning',
        lastSyncedAt: ts,
        bytes,
        message: formatSizeWarning(bytes),
      });
    } else {
      setCloudSyncStatus({
        state: 'synced',
        lastSyncedAt: ts,
        bytes,
      });
    }
  };

  const isCloudAutoSyncEnabled = (appDb: AppDatabase): boolean => {
    const b = appDb.businesses.find((x) => x.id === appDb.activeBizId) || appDb.businesses[0];
    return b?.syncSettings?.cloudSyncEnabled !== false;
  };

  // Load isolated workspace & hydrate from Cloud BEFORE allowing local-to-cloud writes
  useEffect(() => {
    if (!workspaceScope || !workspaceScopeKey) {
      if (cloudPushTimerRef.current) {
        window.clearTimeout(cloudPushTimerRef.current);
        cloudPushTimerRef.current = null;
      }
      cloudPushInFlightRef.current = false;
      cloudPushQueuedRef.current = false;
      pendingStaffAckIdsRef.current.clear();
      appliedStaffMarkedRef.current.clear();
      loadedScopeKeyRef.current = '';
      cloudHydratedScopeRef.current = '';
      cloudDownloadedScopeRef.current = '';
      setCloudDownloadedScope('');
      clearWorkspaceCloudDownloaded();
      setCloudHydratedScope('');
      setCloudHydrating(false);
      setCloudSyncStatus({ state: 'idle' });
      const fresh = createFreshCustomerDatabase('MY BUSINESS');
      lastAppliedSnapshotRef.current = fresh;
      latestDbRef.current = fresh;
      setDb(fresh);
      return;
    }
    if (loadedScopeKeyRef.current === workspaceScopeKey) {
      return;
    }

    if (cloudPushTimerRef.current) {
      window.clearTimeout(cloudPushTimerRef.current);
      cloudPushTimerRef.current = null;
    }
    cloudPushInFlightRef.current = false;
    cloudPushQueuedRef.current = false;
    pendingStaffAckIdsRef.current.clear();
    appliedStaffMarkedRef.current.clear();
    loadedScopeKeyRef.current = workspaceScopeKey;
    cloudHydratedScopeRef.current = '';
    cloudDownloadedScopeRef.current = '';
    setCloudDownloadedScope('');
    clearWorkspaceCloudDownloaded();
    setCloudHydratedScope('');
    setCloudSyncStatus({ state: 'idle' });
    lastPushedClientTsRef.current = 0;
    lastRemoteClientTsRef.current = 0;
    setNavHist(['home']);
    setNavIdx(0);
    setActiveSessionUser(null);
    sessionStorage.removeItem('pb_react_session_user');

    const initialBizName =
      userProfile?.businessName ||
      customerLicense?.businessName ||
      (workspaceScope.mode === 'demo' ? 'DEMO BUSINESS' : 'MY BUSINESS');
    const initialBizDetails = {
      phone: userProfile?.phone || customerLicense?.phone || '',
      email: firebaseUser?.email || '',
    };

    const hadLocal = hasStoredWorkspaceForScope(workspaceScope);
    let initialLocalDb: AppDatabase | null = null;
    if (hadLocal) {
      initialLocalDb = loadDatabaseForScope(workspaceScope, initialBizName, initialBizDetails);
      lastAppliedSnapshotRef.current = initialLocalDb;
      latestDbRef.current = initialLocalDb;
      setDb(initialLocalDb);
      setCloudHydrating(false);
    } else if (firebaseUser && firebaseUser.emailVerified) {
      // Fresh browser (e.g. Chrome/new PC): fetch Cloud snapshot BEFORE seeding defaults so seed banks never flash or overwrite Cloud
      setCloudHydrating(true);
    } else {
      initialLocalDb = loadDatabaseForScope(workspaceScope, initialBizName, initialBizDetails);
      lastAppliedSnapshotRef.current = initialLocalDb;
      latestDbRef.current = initialLocalDb;
      setDb(initialLocalDb);
    }

    if (!firebaseUser || !firebaseUser.emailVerified) {
      cloudHydratedScopeRef.current = workspaceScopeKey;
      setCloudHydratedScope(workspaceScopeKey);
      setCloudHydrating(false);
      return;
    }

    let cancelled = false;
    setCloudSyncStatus({ state: 'syncing', message: 'Downloading Cloud data first...' });

    const runInitialDownload = () => {
      void fetchWorkspaceSnapshotFromCloud(firebaseUser)
        .then((res) => {
          if (cancelled) return;
          // Download SUCCEEDED — unlock local-to-cloud writes ONLY from this point forward!
          cloudDownloadedScopeRef.current = workspaceScopeKey;
          setCloudDownloadedScope(workspaceScopeKey);

          const localTs = getLocalWorkspaceTimestamp(workspaceScopeKey);
          // Compare against the LIVE latestDbRef in case the user added items while downloading!
          const liveLocalDb =
            hadLocal && latestDbRef.current && !isLikelyUntouchedSeedDb(latestDbRef.current)
              ? latestDbRef.current
              : initialLocalDb;
          const localSeed = !liveLocalDb || isLikelyUntouchedSeedDb(liveLocalDb);
          const cloudSeed = !res.db || isLikelyUntouchedSeedDb(res.db);

          let finalDb: AppDatabase;
          let shouldPushMerged = false;

          if (res.exists && res.db) {
            if (!hadLocal && localSeed) {
              // Fresh browser or untouched seed: always take Cloud data as truth
              finalDb = res.db;
            } else if (localSeed && !cloudSeed) {
              finalDb = res.db;
            } else if (cloudSeed && !localSeed && liveLocalDb) {
              // Cloud still holds untouched seed while local has real work
              finalDb = liveLocalDb;
              shouldPushMerged = true;
            } else if (liveLocalDb) {
              // Both local and cloud have real records — MERGE per record by unique `id` + `updatedAt`!
              const mergeRes = mergeWorkspaceDatabases(liveLocalDb, res.db);
              finalDb = mergeRes.merged;
              shouldPushMerged = mergeRes.changedFromRemote;
            } else {
              finalDb = res.db;
            }
          } else {
            if (!liveLocalDb) {
              initialLocalDb = loadDatabaseForScope(
                workspaceScope,
                initialBizName,
                initialBizDetails
              );
              finalDb = initialLocalDb;
            } else {
              finalDb = liveLocalDb;
            }
            shouldPushMerged = true;
          }

          lastAppliedSnapshotRef.current = finalDb;
          saveDatabaseForScope(workspaceScope, finalDb);
          const appliedTs = Math.max(res.clientUpdatedAt || 0, localTs, Date.now());
          setLocalWorkspaceTimestamp(workspaceScopeKey, appliedTs);
          lastRemoteClientTsRef.current = res.clientUpdatedAt || 0;
          latestDbRef.current = finalDb;
          setDb(finalDb);

          if (shouldPushMerged && isCloudAutoSyncEnabled(finalDb) && !isCloudQuotaBlocked()) {
            const stampTs = Math.max(Date.now(), (res.clientUpdatedAt || 0) + 1);
            lastPushedClientTsRef.current = stampTs;
            setLocalWorkspaceTimestamp(workspaceScopeKey, stampTs);
            cloudPushInFlightRef.current = true;
            void pushWorkspaceSnapshotToCloud(
              firebaseUser,
              workspaceScope.mode,
              finalDb,
              stampTs
            )
              .then((pushRes) => {
                if (cancelled) return;
                if (pushRes.ok) {
                  if (pushRes.mergedFromCloud && pushRes.mergedDb) {
                    const safeMerge = mergeWorkspaceDatabases(latestDbRef.current, pushRes.mergedDb);
                    if (safeMerge.changedFromLocal) {
                      lastAppliedSnapshotRef.current = safeMerge.merged;
                      saveDatabaseForScope(workspaceScope, safeMerge.merged);
                      latestDbRef.current = safeMerge.merged;
                      setDb(safeMerge.merged);
                    }
                    if (safeMerge.changedFromRemote && !pushRes.skippedNoOp) {
                      cloudPushQueuedRef.current = true;
                    }
                  }
                  const committedTs = pushRes.finalClientUpdatedAt || stampTs;
                  lastPushedClientTsRef.current = Math.max(lastPushedClientTsRef.current, committedTs);
                  lastRemoteClientTsRef.current = Math.max(lastRemoteClientTsRef.current, committedTs);
                  applyCloudSyncSuccessStatus(
                    committedTs,
                    pushRes.bytes,
                    pushRes.nearLimit
                  );
                } else if (pushRes.reason === 'quota-exceeded') {
                  applyCloudQuotaExceededStatus(pushRes.bytes);
                } else {
                  setCloudSyncStatus({
                    state: 'error',
                    bytes: pushRes.bytes,
                    message:
                      pushRes.reason === 'size-limit'
                        ? 'Workspace exceeds 860KB limit even after media trim.'
                        : 'Cloud sync paused.',
                  });
                }
              })
              .catch((err) => {
                if (cancelled) return;
                if (isFirestoreQuotaError(err)) {
                  applyCloudQuotaExceededStatus();
                  return;
                }
                setCloudSyncStatus({
                  state: 'error',
                  message: err instanceof Error ? err.message : 'Cloud sync failed.',
                });
              })
              .finally(() => {
                cloudPushInFlightRef.current = false;
                if (cloudPushQueuedRef.current && !cancelled && !isCloudQuotaBlocked()) {
                  cloudPushQueuedRef.current = false;
                  cloudPushRunnerRef.current?.();
                }
              });
          } else if (shouldPushMerged && isCloudQuotaBlocked()) {
            applyCloudQuotaExceededStatus(res.bytes);
          } else {
            applyCloudSyncSuccessStatus(
              res.clientUpdatedAt || localTs || Date.now(),
              res.bytes,
              res.nearLimit
            );
          }

          cloudHydratedScopeRef.current = workspaceScopeKey;
          setCloudHydratedScope(workspaceScopeKey);
          setCloudHydrating(false);
        })
        .catch((err) => {
          if (cancelled) return;
          if (err instanceof Error && err.message === 'AUTH_SESSION_CHANGED') return;
          if (!auth.currentUser || auth.currentUser.uid !== firebaseUser.uid) return;
          if (!hadLocal) {
            const localFallback = loadDatabaseForScope(workspaceScope, initialBizName, initialBizDetails);
            lastAppliedSnapshotRef.current = localFallback;
            latestDbRef.current = localFallback;
            setDb(localFallback);
          }
          // CRITICAL: Do NOT set cloudDownloadedScopeRef here! Keep cloud writes blocked
          // until a real cloud download succeeds so stale local data never overwrites Cloud.
          cloudHydratedScopeRef.current = workspaceScopeKey;
          setCloudHydratedScope(workspaceScopeKey);
          setCloudHydrating(false);
          const offlineNow = typeof navigator !== 'undefined' && !navigator.onLine;
          const rawErr = err instanceof Error ? err.message : '';
          const friendlyErr = /permission/i.test(rawErr)
            ? 'Cloud permission denied — please sign out & sign in again with your registered email.'
            : rawErr || 'Cloud download failed — writes paused to protect data';
          setCloudSyncStatus({
            state: offlineNow ? 'offline' : 'error',
            message: offlineNow
              ? 'Offline — cloud download pending (writes paused to protect data)'
              : friendlyErr,
          });
        });
    };

    runInitialDownload();

    // Retry initial cloud download automatically when internet reconnects
    const onOnlineRetry = () => {
      if (cancelled) return;
      if (cloudDownloadedScopeRef.current !== workspaceScopeKey) {
        setCloudSyncStatus({ state: 'syncing', message: 'Reconnected — downloading Cloud data...' });
        runInitialDownload();
      }
    };
    window.addEventListener('online', onOnlineRetry);

    return () => {
      cancelled = true;
      window.removeEventListener('online', onOnlineRetry);
    };
  }, [
    workspaceScope,
    workspaceScopeKey,
    customerLicense?.businessName,
    customerLicense?.phone,
    userProfile?.businessName,
    userProfile?.phone,
    firebaseUser,
  ]);

  // Live Multi-Device Owner/Customer Sync: keep Preview, Chrome, and Mobile in sync continuously
  useEffect(() => {
    if (
      isStaffLinkedMode ||
      !workspaceScope ||
      !workspaceScopeKey ||
      !firebaseUser ||
      !firebaseUser.emailVerified
    ) {
      return;
    }

    const unsub = subscribeWorkspaceByOwnerUid(
      firebaseUser.uid,
      (res) => {
        if (cloudDownloadedScopeRef.current !== workspaceScopeKey) return;
        if (!res.exists || !res.db) return;

        // Guard against any stale device overwriting real workspace with build-time seed data
        if (
          isLikelyUntouchedSeedDb(res.db) &&
          !isLikelyUntouchedSeedDb(latestDbRef.current)
        ) {
          return;
        }
        if (res.clientUpdatedAt > 0 && res.clientUpdatedAt === lastRemoteClientTsRef.current) {
          return;
        }

        // Always MERGE per record by unique `id` + `updatedAt` so concurrent edits never wipe each other!
        const mergeRes = mergeWorkspaceDatabases(latestDbRef.current, res.db);
        lastRemoteClientTsRef.current = Math.max(
          lastRemoteClientTsRef.current,
          res.clientUpdatedAt || 0
        );

        if (mergeRes.changedFromLocal) {
          lastAppliedSnapshotRef.current = mergeRes.merged;
          saveDatabaseForScope(workspaceScope, mergeRes.merged);
          setLocalWorkspaceTimestamp(
            workspaceScopeKey,
            Math.max(getLocalWorkspaceTimestamp(workspaceScopeKey), res.clientUpdatedAt || Date.now())
          );
          latestDbRef.current = mergeRes.merged;
          setDb(mergeRes.merged);
          applyCloudSyncSuccessStatus(
            res.clientUpdatedAt || Date.now(),
            res.bytes,
            res.nearLimit
          );
        }

        // If local ALSO had real records missing from Cloud snapshot, push the merged union back to Cloud!
        if (
          mergeRes.changedFromRemote &&
          !isLikelyUntouchedSeedDb(mergeRes.merged) &&
          isCloudAutoSyncEnabled(mergeRes.merged) &&
          !isCloudQuotaBlocked()
        ) {
          if (cloudPushInFlightRef.current) {
            cloudPushQueuedRef.current = true;
          } else {
            cloudPushRunnerRef.current?.();
          }
        }
      },
      (err) => {
        if (
          !firebaseUser ||
          !auth.currentUser ||
          auth.currentUser.uid !== firebaseUser.uid ||
          loadedScopeKeyRef.current !== workspaceScopeKey
        ) {
          return;
        }
        if (isFirestoreQuotaError(err)) {
          applyCloudQuotaExceededStatus();
          return;
        }
        const rawErr = err instanceof Error ? err.message : '';
        const friendlyErr = /permission/i.test(rawErr)
          ? 'Cloud permission denied — please sign out & sign in again.'
          : rawErr || 'Live cloud connection interrupted.';
        setCloudSyncStatus({
          state: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error',
          message: friendlyErr,
        });
      }
    );

    return () => unsub();
  }, [isStaffLinkedMode, workspaceScope, workspaceScopeKey, firebaseUser]);

  // Helper: serialized cloud push runner (never loses concurrent edits or overwrites newer local data)
  const executeSerializedCloudPush = () => {
    if (
      !workspaceScope ||
      !workspaceScopeKey ||
      !firebaseUser ||
      !firebaseUser.emailVerified ||
      !auth.currentUser ||
      auth.currentUser.uid !== firebaseUser.uid ||
      cloudDownloadedScopeRef.current !== workspaceScopeKey ||
      loadedScopeKeyRef.current !== workspaceScopeKey ||
      !isCloudAutoSyncEnabled(latestDbRef.current) ||
      isCloudQuotaBlocked()
    ) {
      return;
    }
    const activeUid = firebaseUser.uid;
    const activeScopeKey = workspaceScopeKey;
    if (cloudPushInFlightRef.current) {
      cloudPushQueuedRef.current = true;
      return;
    }

    cloudPushInFlightRef.current = true;
    const ackBatch = Array.from(pendingStaffAckIdsRef.current);
    const pushTs = Math.max(Date.now(), lastPushedClientTsRef.current + 1);
    lastPushedClientTsRef.current = pushTs;
    setLocalWorkspaceTimestamp(activeScopeKey, pushTs);

    void pushWorkspaceSnapshotToCloud(
      firebaseUser,
      workspaceScope.mode,
      latestDbRef.current,
      pushTs
    )
      .then((res) => {
        if (
          !auth.currentUser ||
          auth.currentUser.uid !== activeUid ||
          loadedScopeKeyRef.current !== activeScopeKey
        ) {
          return;
        }
        if (res.ok) {
          if (res.mergedFromCloud && res.mergedDb) {
            const safeMerge = mergeWorkspaceDatabases(latestDbRef.current, res.mergedDb);
            if (safeMerge.changedFromLocal) {
              lastAppliedSnapshotRef.current = safeMerge.merged;
              saveDatabaseForScope(workspaceScope, safeMerge.merged);
              latestDbRef.current = safeMerge.merged;
              setDb(safeMerge.merged);
            }
            if (safeMerge.changedFromRemote && !res.skippedNoOp) {
              cloudPushQueuedRef.current = true;
            }
          }
          const finalTs = res.finalClientUpdatedAt || lastRemoteClientTsRef.current || pushTs;
          lastPushedClientTsRef.current = Math.max(lastPushedClientTsRef.current, finalTs);
          lastRemoteClientTsRef.current = Math.max(lastRemoteClientTsRef.current, finalTs);
          setLocalWorkspaceTimestamp(activeScopeKey, finalTs);
          applyCloudSyncSuccessStatus(finalTs, res.bytes, res.nearLimit);

          // Acknowledge staff delta events ONLY AFTER the merged workspace commits to Firestore!
          if (ackBatch.length > 0) {
            ackBatch.forEach((id) => pendingStaffAckIdsRef.current.delete(id));
            ackBatch.forEach((id) => {
              if (appliedStaffMarkedRef.current.has(id)) return;
              appliedStaffMarkedRef.current.add(id);
              void markStaffEventApplied(activeUid, id).catch(() => {
                appliedStaffMarkedRef.current.delete(id);
                pendingStaffAckIdsRef.current.add(id);
              });
            });
          }
        } else if (res.reason === 'quota-exceeded') {
          applyCloudQuotaExceededStatus(res.bytes);
        } else if (res.reason !== 'auth-changed') {
          setCloudSyncStatus({
            state: res.reason === 'size-limit' ? 'error' : 'offline',
            bytes: res.bytes,
            message:
              res.reason === 'size-limit'
                ? 'Workspace exceeds 860KB limit even after media compression.'
                : res.reason === 'not-hydrated'
                  ? 'Waiting for initial cloud download before writing.'
                  : 'Cloud save did not complete.',
          });
        }
      })
      .catch((err) => {
        if (
          !auth.currentUser ||
          auth.currentUser.uid !== activeUid ||
          loadedScopeKeyRef.current !== activeScopeKey
        ) {
          return;
        }
        if (isFirestoreQuotaError(err)) {
          applyCloudQuotaExceededStatus();
          return;
        }
        const offlineNow = typeof navigator !== 'undefined' && !navigator.onLine;
        const rawErr = err instanceof Error ? err.message : '';
        const friendlyErr = /permission/i.test(rawErr)
          ? 'Cloud permission denied — please sign out & sign in again.'
          : rawErr || 'Cloud sync failed.';
        setCloudSyncStatus({
          state: offlineNow ? 'offline' : 'error',
          message: offlineNow ? 'Offline — queued locally' : friendlyErr,
        });
      })
      .finally(() => {
        if (loadedScopeKeyRef.current !== activeScopeKey) {
          cloudPushInFlightRef.current = false;
          cloudPushQueuedRef.current = false;
          return;
        }
        cloudPushInFlightRef.current = false;
        if (cloudPushQueuedRef.current && !isCloudQuotaBlocked()) {
          cloudPushQueuedRef.current = false;
          if (cloudPushTimerRef.current) {
            window.clearTimeout(cloudPushTimerRef.current);
          }
          cloudPushTimerRef.current = window.setTimeout(() => {
            cloudPushTimerRef.current = null;
            cloudPushRunnerRef.current?.();
          }, 800);
        }
      });
  };
  cloudPushRunnerRef.current = executeSerializedCloudPush;

  // Save into verified workspace key + safe Cloud Auto-Sync (read-before-write merge + download gate)
  useEffect(() => {
    if (lastAppliedSnapshotRef.current === db) {
      lastAppliedSnapshotRef.current = null;
      return;
    }
    if (!workspaceScope || !workspaceScopeKey || loadedScopeKeyRef.current !== workspaceScopeKey) {
      return;
    }
    const nowTs = Date.now();
    saveDatabaseForScope(workspaceScope, db);
    setLocalWorkspaceTimestamp(workspaceScopeKey, nowTs);
    if (!firebaseUser || !firebaseUser.emailVerified) {
      return;
    }
    // Wait until initial Cloud DOWNLOAD SUCCEEDS before allowing any local-to-cloud write
    if (cloudDownloadedScopeRef.current !== workspaceScopeKey) {
      return;
    }
    // Respect the "Cloud Sync: Enabled / Disabled" toggle in Sync & Share
    if (!isCloudAutoSyncEnabled(db)) {
      setCloudSyncStatus((prev) =>
        prev.state === 'idle' && prev.message === 'Cloud Sync paused (Local mode)'
          ? prev
          : { state: 'idle', message: 'Cloud Sync paused (Local mode)' }
      );
      return;
    }

    if (isCloudQuotaBlocked()) {
      setCloudSyncStatus((prev) =>
        prev.state === 'error' && /daily cloud write limit/i.test(prev.message || '')
          ? prev
          : {
              state: 'error',
              message:
                'Daily cloud write limit reached — saving locally. Resets at midnight Pacific.',
            }
      );
      return;
    }

    if (cloudPushTimerRef.current) {
      window.clearTimeout(cloudPushTimerRef.current);
    }
    const delayMs = urgentCloudPushRef.current ? 500 : 2500;
    urgentCloudPushRef.current = false;
    setCloudSyncStatus((prev) =>
      prev.state === 'syncing'
        ? prev
        : { ...prev, state: 'syncing', message: 'Merging & saving to Cloud...' }
    );

    cloudPushTimerRef.current = window.setTimeout(() => {
      cloudPushTimerRef.current = null;
      cloudPushRunnerRef.current?.();
    }, delayMs);

    return () => {
      if (cloudPushTimerRef.current) {
        window.clearTimeout(cloudPushTimerRef.current);
        cloudPushTimerRef.current = null;
      }
    };
  }, [db, workspaceScope, workspaceScopeKey, firebaseUser]);

  // Flush pending debounced cloud save immediately when switching apps/tabs
  useEffect(() => {
    const flushNow = () => {
      if (
        !cloudPushTimerRef.current ||
        !workspaceScope ||
        !workspaceScopeKey ||
        cloudDownloadedScopeRef.current !== workspaceScopeKey ||
        !firebaseUser?.emailVerified ||
        !isCloudAutoSyncEnabled(latestDbRef.current) ||
        isCloudQuotaBlocked()
      ) {
        return;
      }
      window.clearTimeout(cloudPushTimerRef.current);
      cloudPushTimerRef.current = null;
      cloudPushRunnerRef.current?.();
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushNow();
      }
    };
    window.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushNow);
    return () => {
      window.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushNow);
    };
  }, [workspaceScope, workspaceScopeKey, firebaseUser]);

  // Sync changes across tabs in the same browser by MERGING (never overwriting local additions)
  useEffect(() => {
    if (!workspaceScopeKey || !workspaceScope) return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== workspaceScopeKey || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue) as AppDatabase;
        if (!parsed || !Array.isArray(parsed.businesses) || parsed.businesses.length === 0) return;
        const mergeRes = mergeWorkspaceDatabases(latestDbRef.current, parsed);
        if (mergeRes.changedFromLocal) {
          lastAppliedSnapshotRef.current = mergeRes.merged;
          latestDbRef.current = mergeRes.merged;
          setDb(mergeRes.merged);
        }
        if (mergeRes.changedFromRemote) {
          saveDatabaseForScope(workspaceScope, mergeRes.merged);
          if (cloudDownloadedScopeRef.current === workspaceScopeKey) {
            cloudPushRunnerRef.current?.();
          }
        }
      } catch {
        // ignore malformed cross-tab payload
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [workspaceScope, workspaceScopeKey]);

  // Track this device's active session inside biz.deviceSessions.
  // Routine heartbeat refreshes stay LOCAL to avoid rewriting the entire workspace doc to Firestore every few minutes.
  // A cloud write is only allowed when this device is new/reactivated, just resolved its location, or > 6 hours old.
  useEffect(() => {
    if (!workspaceScope || !workspaceScopeKey || isStaffLinkedMode) return;
    if (firebaseUser?.emailVerified && cloudDownloadedScope !== workspaceScopeKey) {
      return;
    }

    const CLOUD_HEARTBEAT_INTERVAL_MS = 6 * 60 * 60_000;
    const LOCAL_HEARTBEAT_INTERVAL_MS = 30 * 60_000;
    let cancelled = false;
    let locationHintCache: { location: string; timezone: string } | null = null;
    const recordHeartbeat = async () => {
      if (cancelled) return;
      const nowTs = Date.now();
      const actorEmail = firebaseUser?.email || userProfile?.email || '';
      const curDb = latestDbRef.current;
      const targetBiz =
        curDb.businesses.find((b) => b.id === curDb.activeBizId) || curDb.businesses[0];
      if (!targetBiz) return;
      const existing = (targetBiz.deviceSessions || []).find((d) => d.id === currentDeviceId);
      const isAlreadyRegisteredActive = Boolean(
        existing && existing.status === 'active' && !existing.deleted && existing.location
      );
      if (
        isAlreadyRegisteredActive &&
        nowTs - (existing!.lastActiveAt || 0) < LOCAL_HEARTBEAT_INTERVAL_MS
      ) {
        return;
      }
      if (!locationHintCache && !existing?.location) {
        locationHintCache = await fetchDeviceLocationHint();
      }
      if (cancelled) return;
      const latestCurDb = latestDbRef.current;
      const latestTargetBiz =
        latestCurDb.businesses.find((b) => b.id === latestCurDb.activeBizId) || latestCurDb.businesses[0];
      if (!latestTargetBiz) return;
      const latestExisting = (latestTargetBiz.deviceSessions || []).find((d) => d.id === currentDeviceId);
      const afterTs = Date.now();
      const stillRegisteredActive = Boolean(
        latestExisting &&
          latestExisting.status === 'active' &&
          !latestExisting.deleted &&
          latestExisting.location
      );
      if (
        stillRegisteredActive &&
        afterTs - (latestExisting!.lastActiveAt || 0) < LOCAL_HEARTBEAT_INTERVAL_MS
      ) {
        return;
      }
      const needsCloudRegistration =
        !stillRegisteredActive ||
        afterTs - lastCloudHeartbeatAtRef.current >= CLOUD_HEARTBEAT_INTERVAL_MS;
      const nextSession = buildDeviceSessionRecord(
        'active',
        latestExisting,
        afterTs,
        actorEmail,
        locationHintCache || undefined
      );
      const nextList = upsertDeviceSessionList(latestTargetBiz.deviceSessions, nextSession);
      const nextDb: AppDatabase = {
        ...latestCurDb,
        businesses: latestCurDb.businesses.map((b) =>
          b.id === latestTargetBiz.id ? { ...b, deviceSessions: nextList } : b
        ),
      };
      if (needsCloudRegistration && !isCloudQuotaBlocked()) {
        lastCloudHeartbeatAtRef.current = afterTs;
      } else {
        // Save locally only — skip triggering a full-workspace Firestore write on routine heartbeats
        lastAppliedSnapshotRef.current = nextDb;
        saveDatabaseForScope(workspaceScope, nextDb);
      }
      latestDbRef.current = nextDb;
      setDb(nextDb);
    };

    void recordHeartbeat();
    const timer = window.setInterval(() => {
      void recordHeartbeat();
    }, LOCAL_HEARTBEAT_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    workspaceScope,
    workspaceScopeKey,
    cloudDownloadedScope,
    isStaffLinkedMode,
    firebaseUser?.email,
    firebaseUser?.emailVerified,
    userProfile?.email,
    currentDeviceId,
  ]);

  // Demo mode is permanently disabled — clean up any legacy local demo cache when a non-owner signs in.
  useEffect(() => {
    if (!firebaseUser || isOwnerAdmin) return;
    clearDemoDatabase(firebaseUser.uid);
    if (firebaseUser.email) {
      clearDemoDatabase(firebaseUser.email);
    }
  }, [firebaseUser, isOwnerAdmin]);

  // Monitor Firebase Auth State
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthLoading(false);
      setCloudAuthError('');
      if (!user) {
        setCustomerLicense(null);
        setUserDemo(null);
        setUserProfile(null);
        setAllLicenses([]);
        setAllDemos([]);
        setLicenseLoading(false);
        setDemoLoading(false);
        setUserProfileLoading(false);
        setLicenseManagerOpen(false);
        setDemoSetupPending(false);
        setOnboardingError('');
        setStaffLinks([]);
        setStaffLinkLoading(false);
        setOwnerCloudDb(null);
        setPendingStaffEvents([]);
        setLocalQueuedStaffEvents([]);
        setStaffSelectedBizId('');
      } else {
        setDevLoginScreenOpen(false);
        if (loginIntentRef.current === 'owner' && isOwnerAdminUser(user.email)) {
          setLicenseManagerOpen(true);
        }
      }
    });
    return () => unsub();
  }, []);

  // Live License, Demo Trial, User Business Profile & Owner Portal Subscriptions
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.email || !firebaseUser.emailVerified) {
      setCustomerLicense(null);
      setUserDemo(null);
      setUserProfile(null);
      setAllLicenses([]);
      setAllDemos([]);
      setStaffLinks([]);
      setStaffLinkLoading(false);
      setLicenseLoading(false);
      setDemoLoading(false);
      setUserProfileLoading(false);
      return;
    }

    const unsubSupport = subscribeSupportConfig(
      (cfg) => setSupportConfig(cfg),
      () => {
        // Fallback silently to default support info
      }
    );

    if (isOwnerAdminUser(firebaseUser.email)) {
      setCustomerLicense(null);
      setUserDemo(null);
      setUserProfile(null);
      setStaffLinks([]);
      setStaffLinkLoading(false);
      setLicenseLoading(false);
      setDemoLoading(false);
      setUserProfileLoading(false);
      void recordVerifiedUserSession(firebaseUser, 'owner-admin').catch(() => {});
      const unsubAllLic = subscribeAllLicenses(
        (items) => setAllLicenses(items),
        (err) => setCloudAuthError(err.message)
      );
      const unsubAllDemos = subscribeAllDemos(
        (items) => setAllDemos(items),
        (err) => setCloudAuthError(err.message)
      );
      return () => {
        unsubSupport();
        unsubAllLic();
        unsubAllDemos();
      };
    }

    setLicenseLoading(true);
    setDemoLoading(true);
    setUserProfileLoading(true);
    setStaffLinkLoading(true);

    const unsubStaffLinks = subscribeStaffLinksForEmail(
      firebaseUser.email,
      (links) => {
        setStaffLinks(links);
        setStaffLinkLoading(false);
      },
      () => {
        setStaffLinkLoading(false);
      }
    );

    const unsubProfile = subscribeUserProfile(
      firebaseUser.uid,
      (profile) => {
        setUserProfile(profile);
        setUserProfileLoading(false);
      },
      (err) => {
        setUserProfileLoading(false);
        setCloudAuthError(err.message);
      }
    );

    const unsubCustomer = subscribeCustomerLicense(
      firebaseUser.email,
      (lic) => {
        setCustomerLicense(lic);
        setLicenseLoading(false);
        if (lic && isLicenseCurrentlyValid(lic)) {
          void recordVerifiedUserSession(firebaseUser, lic.id).catch(() => {});
        }
      },
      (err) => {
        setLicenseLoading(false);
        setCloudAuthError(err.message);
      }
    );

    const unsubDemo = subscribeUserDemo(
      firebaseUser.uid,
      (demo) => {
        setUserDemo(demo);
        setDemoLoading(false);
      },
      () => {
        setDemoLoading(false);
      }
    );

    return () => {
      unsubSupport();
      unsubStaffLinks();
      unsubProfile();
      unsubCustomer();
      unsubDemo();
    };
  }, [firebaseUser, licenseCheckNonce]);

  // Staff Device: subscribe live to Main Owner's workspace snapshot
  useEffect(() => {
    if (!isStaffLinkedMode || !activeStaffLink || !firebaseUser?.emailVerified) {
      setOwnerCloudDb(null);
      setPendingStaffEvents([]);
      return;
    }
    const ownerUid = activeStaffLink.mainOwnerUid;
    const unsubWs = subscribeWorkspaceByOwnerUid(
      ownerUid,
      (res) => {
        if (res.exists && res.db) {
          setOwnerCloudDb(res.db);
        }
      },
      () => {}
    );
    return () => {
      unsubWs();
    };
  }, [isStaffLinkedMode, activeStaffLink?.mainOwnerUid, firebaseUser?.uid, firebaseUser?.emailVerified]);

  // Staff Device: subscribe to pending delta queue only after workspace access is confirmed
  const hasOwnerCloudDb = Boolean(ownerCloudDb);
  useEffect(() => {
    if (
      !isStaffLinkedMode ||
      !activeStaffLink ||
      !firebaseUser?.emailVerified ||
      !hasOwnerCloudDb
    ) {
      return;
    }
    const unsubEv = subscribePendingStaffEvents(
      activeStaffLink.mainOwnerUid,
      (events) => {
        setPendingStaffEvents(events);
      },
      () => {}
    );
    return () => {
      unsubEv();
    };
  }, [
    isStaffLinkedMode,
    activeStaffLink?.mainOwnerUid,
    firebaseUser?.uid,
    firebaseUser?.emailVerified,
    hasOwnerCloudDb,
  ]);

  // Prune optimistic local events once acknowledged or present in Main Owner's snapshot
  useEffect(() => {
    if (!isStaffLinkedMode || localQueuedStaffEvents.length === 0 || !ownerCloudDb) return;
    const ackedOrSynced = new Set<string>(pendingStaffEvents.map((e) => e.eventId));
    ownerCloudDb.businesses.forEach((b) => {
      (b.appliedStaffEventIds || []).forEach((id) => ackedOrSynced.add(id));
    });
    if (localQueuedStaffEvents.some((ev) => ackedOrSynced.has(ev.eventId))) {
      setLocalQueuedStaffEvents((prev) => prev.filter((ev) => !ackedOrSynced.has(ev.eventId)));
    }
  }, [isStaffLinkedMode, ownerCloudDb, pendingStaffEvents, localQueuedStaffEvents]);

  // Staff Device: auto-retry any pending local events that haven't appeared in Firestore yet
  useEffect(() => {
    if (!isStaffLinkedMode || !activeStaffLink || !firebaseUser?.emailVerified) return;
    if (localQueuedStaffEvents.length === 0) return;

    const retryPending = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const acked = new Set(pendingStaffEvents.map((e) => e.eventId));
      const unsent = localQueuedStaffEvents.filter((ev) => !acked.has(ev.eventId));
      if (unsent.length === 0) return;
      for (const ev of unsent) {
        void pushStaffSyncEvent(activeStaffLink.mainOwnerUid, {
          eventId: ev.eventId,
          staffUid: firebaseUser.uid,
          staffEmail: firebaseUser.email || activeStaffLink.staffEmail,
          staffUserId: effectiveSessionUser?.userId || activeStaffLink.userId,
          staffName: effectiveSessionUser?.name || activeStaffLink.staffName,
          bizId: ev.bizId,
          payloadJson: ev.payloadJson,
          clientCreatedAt: ev.clientCreatedAt,
        })
          .then(() => setStaffSyncError(''))
          .catch((err) => {
            setStaffSyncError(
              err instanceof Error ? err.message : 'Unable to sync bill to Main ID.'
            );
          });
      }
    };

    const timer = window.setInterval(retryPending, 8000);
    return () => window.clearInterval(timer);
  }, [
    isStaffLinkedMode,
    activeStaffLink,
    firebaseUser,
    effectiveSessionUser,
    localQueuedStaffEvents,
    pendingStaffEvents,
  ]);

  // Main Owner Device: subscribe to pending staff delta events
  useEffect(() => {
    if (isStaffLinkedMode || !isCloudLicensed || !firebaseUser?.uid || !firebaseUser.emailVerified) {
      return;
    }
    const ownerUid = firebaseUser.uid;
    const unsub = subscribePendingStaffEvents(
      ownerUid,
      (events) => {
        setPendingStaffEvents(events);
      },
      (err) => {
        setCloudSyncStatus((prev) => ({
          ...prev,
          message:
            err instanceof Error ? err.message : 'Staff sync listener encountered an error.',
        }));
      }
    );
    return () => unsub();
  }, [isStaffLinkedMode, isCloudLicensed, firebaseUser?.uid, firebaseUser?.emailVerified]);

  // Main Owner Device: idempotently merge pending staff events into Main ID db & only mark applied AFTER cloud save succeeds
  useEffect(() => {
    if (
      isStaffLinkedMode ||
      !isCloudLicensed ||
      !firebaseUser?.uid ||
      !firebaseUser.emailVerified ||
      pendingStaffEvents.length === 0
    ) {
      return;
    }
    const curDb = latestDbRef.current;
    const toApply = pendingStaffEvents.filter((ev) => {
      const targetBiz = curDb.businesses.find((b) => b.id === ev.bizId) || curDb.businesses[0];
      if (!targetBiz) return false;
      return !(targetBiz.appliedStaffEventIds || []).includes(ev.eventId);
    });
    if (toApply.length === 0) return;

    const nowStamp = Date.now();
    let anyChanged = false;
    const nextBusinesses = curDb.businesses.map((b) => {
      let cur = b;
      for (const ev of toApply) {
        if (ev.bizId === cur.id) {
          const res = applyStaffDeltaToBiz(cur, ev.eventId, ev.payloadJson);
          if (res.changed) {
            cur = stampBizChanges(cur, res.nextBiz, nowStamp);
            anyChanged = true;
          }
        }
      }
      return cur;
    });

    toApply.forEach((ev) => {
      pendingStaffAckIdsRef.current.add(ev.eventId);
    });

    if (anyChanged) {
      const nextDb: AppDatabase = { ...curDb, businesses: nextBusinesses };
      latestDbRef.current = nextDb;
      if (workspaceScope) {
        saveDatabaseForScope(workspaceScope, nextDb);
      }
      urgentCloudPushRef.current = true;
      setDb(nextDb);
    } else if (cloudDownloadedScopeRef.current === workspaceScopeKey) {
      cloudPushRunnerRef.current?.();
    }
  }, [
    isStaffLinkedMode,
    isCloudLicensed,
    firebaseUser?.uid,
    firebaseUser?.emailVerified,
    pendingStaffEvents,
    workspaceScope,
    workspaceScopeKey,
    db,
  ]);

  // KDS sync disabled: Restaurant mode has been removed.

  // Helper: build effective online store config for live public URL sync
  const resolveStoreConfigForBiz = (biz: BusinessProfile): OnlineStoreConfig => {
    const bankIds = new Set<string>(biz.onlineStore?.onlineBankIds || []);
    for (const bk of biz.banks || []) {
      if (bk.showOnOnlineStore) bankIds.add(bk.id);
    }
    const validOnlineBankIds = Array.from(bankIds).filter((id) =>
      (biz.banks || []).some((bk) => bk.id === id)
    );
    return {
      slug: sanitizeStoreSlug(biz.onlineStore?.slug || biz.name || 'mystore'),
      storeName: biz.onlineStore?.storeName || biz.name,
      description:
        biz.onlineStore?.description ||
        'SCHOOL | BEAUTY | GIFT | TOYS | HOUSE HOLD | PLASTIC | MORE',
      address: biz.onlineStore?.address ?? biz.address ?? '',
      gstNumber: biz.onlineStore?.gstNumber || biz.appSettings?.additional?.taxNumber || '',
      phone: biz.onlineStore?.phone ?? biz.phone ?? '',
      email: biz.onlineStore?.email || '',
      logo: biz.onlineStore?.logo || '',
      storeViews: biz.onlineStore?.storeViews ?? 0,
      followerCount: (biz.onlineFollowers || []).filter((f) => f.active !== false).length,
      deliveryChargesEnabled: biz.onlineStore?.deliveryChargesEnabled ?? true,
      deliveryCharge: Math.max(0, Number(biz.onlineStore?.deliveryCharge ?? 0) || 0),
      deliveryRate500g:
        biz.onlineStore?.deliveryRate500g !== undefined
          ? Math.max(0, Number(biz.onlineStore.deliveryRate500g) || 0)
          : 300,
      deliveryRate1kg:
        biz.onlineStore?.deliveryRate1kg !== undefined
          ? Math.max(0, Number(biz.onlineStore.deliveryRate1kg) || 0)
          : 350,
      deliveryRateExtraPerKg:
        biz.onlineStore?.deliveryRateExtraPerKg !== undefined
          ? Math.max(0, Number(biz.onlineStore.deliveryRateExtraPerKg) || 0)
          : 100,
      freeDeliveryMinOrder: Math.max(0, Number(biz.onlineStore?.freeDeliveryMinOrder ?? 0) || 0),
      allowPickupNoDelivery: biz.onlineStore?.allowPickupNoDelivery ?? true,
      deliveryNote: biz.onlineStore?.deliveryNote || '',
      active: biz.onlineStore?.active !== false,
      syncServicesToStore: biz.onlineStore?.syncServicesToStore === true,
      onlineBankIds: validOnlineBankIds,
      customWebsiteUrl: (() => {
        const normalized = normalizeWebsiteUrl(biz.onlineStore?.customWebsiteUrl);
        return /idaistores43\.onrender\.com/i.test(normalized) ? '' : normalized;
      })(),
      marketConnected: false,
    };
  };

  // Publish ALL open businesses' Online Stores, products & services live so customers see everything on /store/:slug and /market
  useEffect(() => {
    if (
      publicStoreSlug ||
      marketRoute.isMarket ||
      kdsParams.isKds ||
      isStaffLinkedMode ||
      !isCloudLicensed ||
      !firebaseUser?.uid ||
      !firebaseUser.emailVerified ||
      !workspaceScopeKey ||
      cloudHydratedScopeRef.current !== workspaceScopeKey
    ) {
      return;
    }

    const businessesSnap = db.businesses;
    const activeBizIdSnap = activeBiz.id;
    const ownerUidSnap = firebaseUser.uid;
    let cancelled = false;
    const allSlugsMatched = businessesSnap.every(
      (b) => publishedStoreSlugsRef.current[b.id] === resolveStoreConfigForBiz(b).slug
    );
    const delayMs = allSlugsMatched ? 900 : 250;

    const timer = window.setTimeout(() => {
      void (async () => {
        const slugUpdates: Record<string, string> = {};
        const orderedBusinesses = [
          ...businessesSnap.filter((b) => b.id === activeBizIdSnap),
          ...businessesSnap.filter((b) => b.id !== activeBizIdSnap),
        ];

        for (const bizItem of orderedBusinesses) {
          if (cancelled) return;
          const storeConfig = resolveStoreConfigForBiz(bizItem);
          try {
            const safeSlug = await publishPublicStoreToCloud({
              ownerUid: ownerUidSnap,
              biz: bizItem,
              storeConfig,
              isOwnerAdmin,
              skipFeaturedPointer: bizItem.id !== activeBizIdSnap,
            });
            if (cancelled) return;
            if (safeSlug) {
              slugUpdates[bizItem.id] = safeSlug;
            }
          } catch (err) {
            console.warn('Public store auto-publish error:', err);
          }
        }

        if (cancelled || Object.keys(slugUpdates).length === 0) return;

        setPublishedStoreSlugsMap((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const [id, slug] of Object.entries(slugUpdates)) {
            if (next[id] !== slug) {
              next[id] = slug;
              changed = true;
            }
          }
          return changed ? next : prev;
        });

        const needsDbSlugSync = businessesSnap.some(
          (b) => slugUpdates[b.id] && b.onlineStore?.slug !== slugUpdates[b.id]
        );
        if (needsDbSlugSync) {
          setDb((prev) => {
            let changed = false;
            const nextBusinesses = prev.businesses.map((b) => {
              const resolvedSlug = slugUpdates[b.id];
              if (resolvedSlug && b.onlineStore?.slug !== resolvedSlug) {
                changed = true;
                return {
                  ...b,
                  onlineStore: {
                    ...resolveStoreConfigForBiz(b),
                    slug: resolvedSlug,
                  },
                };
              }
              return b;
            });
            return changed ? { ...prev, businesses: nextBusinesses } : prev;
          });
        }

        // Pull any existing/offline cloud orders right after confirmed store publish
        const fetchedByBiz = await Promise.all(
          Object.entries(slugUpdates).map(async ([bId, safeSlug]) => ({
            bId,
            orders: await fetchPublicStoreOrdersFromCloud(safeSlug, {
              ownerUid: ownerUidSnap,
            }).catch(() => [] as OnlineStoreOrder[]),
          }))
        );
        if (!cancelled && fetchedByBiz.some((x) => x.orders.length > 0)) {
          setDb((prev) => {
            let changed = false;
            const nextBusinesses = prev.businesses.map((b) => {
              const match = fetchedByBiz.find((x) => x.bId === b.id);
              if (!match || match.orders.length === 0) return b;
              const merged = mergeCloudOrdersIntoBusiness(b, match.orders);
              if (merged.changed) changed = true;
              return merged.nextBiz;
            });
            return changed ? { ...prev, businesses: nextBusinesses } : prev;
          });
        }
      })();
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    publicStoreSlug,
    marketRoute.isMarket,
    kdsParams.isKds,
    isStaffLinkedMode,
    isCloudLicensed,
    firebaseUser?.uid,
    firebaseUser?.emailVerified,
    workspaceScopeKey,
    cloudHydratedScope,
    db.businesses,
    activeBiz.id,
    isOwnerAdmin,
  ]);

  // Discover ALL cloud publicStores owned by this user so no store slug is ever skipped
  useEffect(() => {
    if (
      publicStoreSlug ||
      marketRoute.isMarket ||
      kdsParams.isKds ||
      isStaffLinkedMode ||
      !isCloudLicensed ||
      !firebaseUser?.uid ||
      !firebaseUser.emailVerified
    ) {
      setCloudOwnedStores([]);
      return;
    }
    let cancelled = false;
    void fetchOwnerPublicStoresByUid(firebaseUser.uid).then((stores) => {
      if (!cancelled) setCloudOwnedStores(stores);
    });
    return () => {
      cancelled = true;
    };
  }, [
    publicStoreSlug,
    marketRoute.isMarket,
    kdsParams.isKds,
    isStaffLinkedMode,
    isCloudLicensed,
    firebaseUser?.uid,
    firebaseUser?.emailVerified,
    publishedStoreSlugsMap,
  ]);

  // Listen in real-time for customer orders & followers across ALL open business stores & owned cloud slugs
  const publishedActivityTargets = React.useMemo(() => {
    const seenSlugs = new Set<string>();
    const targets: { bizId: string; slug: string }[] = [];
    const ordered = [
      ...db.businesses.filter((b) => b.id === activeBiz.id),
      ...db.businesses.filter((b) => b.id !== activeBiz.id),
    ];

    const addTarget = (bizId: string, rawSlug: string) => {
      const safe = sanitizeStoreSlug(rawSlug);
      if (!safe || seenSlugs.has(safe) || targets.length >= 20) return;
      seenSlugs.add(safe);
      targets.push({ bizId, slug: safe });
    };

    for (const b of ordered) {
      if (publishedStoreSlugsMap[b.id]) {
        addTarget(b.id, publishedStoreSlugsMap[b.id]);
      }
    }

    for (const cs of cloudOwnedStores) {
      const byBizId = db.businesses.find((b) => b.id === cs.bizId);
      const bySlug = db.businesses.find(
        (b) => sanitizeStoreSlug(b.onlineStore?.slug || b.name) === cs.storeSlug
      );
      const targetBiz =
        byBizId || bySlug || (db.businesses.length === 1 ? db.businesses[0] : undefined);
      if (targetBiz) {
        addTarget(targetBiz.id, cs.storeSlug);
      }
    }

    return targets;
  }, [db.businesses, activeBiz.id, publishedStoreSlugsMap, cloudOwnedStores]);
  const publishedActivityKey = publishedActivityTargets
    .map((t) => `${t.bizId}:${t.slug}`)
    .join('|');

  const mergeCloudOrdersIntoBusiness = (
    b: BusinessProfile,
    cloudOrders: OnlineStoreOrder[]
  ): { nextBiz: BusinessProfile; changed: boolean } => {
    const res = mergeCloudOrdersWithStockSync(b, cloudOrders);
    return { nextBiz: res.nextBiz, changed: res.changed };
  };

  useEffect(() => {
    if (
      publicStoreSlug ||
      marketRoute.isMarket ||
      kdsParams.isKds ||
      isStaffLinkedMode ||
      !isCloudLicensed ||
      !firebaseUser?.uid ||
      !firebaseUser.emailVerified ||
      !workspaceScopeKey ||
      cloudHydratedScopeRef.current !== workspaceScopeKey ||
      publishedActivityTargets.length === 0
    ) {
      return;
    }

    const unsubs = publishedActivityTargets.map(({ bizId: targetBizId, slug }) =>
      subscribeOwnerPublicStoreActivity(
        slug,
        (cloudOrders) => {
          if (cloudOrders.length === 0) return;
          setDb((prev) => {
            let changed = false;
            const nextBusinesses = prev.businesses.map((b) => {
              if (b.id !== targetBizId) return b;
              const merged = mergeCloudOrdersIntoBusiness(b, cloudOrders);
              if (merged.changed) changed = true;
              return merged.nextBiz;
            });
            return changed ? { ...prev, businesses: nextBusinesses } : prev;
          });
        },
        (cloudFollowers) => {
          if (cloudFollowers.length === 0) return;
          setDb((prev) => {
            let changed = false;
            const nextBusinesses = prev.businesses.map((b) => {
              if (b.id !== targetBizId) return b;
              const existingIds = new Set((b.onlineFollowers || []).map((f) => f.id));
              const newFollowers = cloudFollowers.filter(
                (f) => !existingIds.has(f.id) && !deletedFollowerIdsRef.current.has(f.id)
              );
              if (newFollowers.length === 0) return b;
              changed = true;
              const merged = [...newFollowers, ...(b.onlineFollowers || [])];
              return {
                ...b,
                onlineFollowers: merged,
                onlineStore: {
                  ...resolveStoreConfigForBiz(b),
                  followerCount: merged.filter((f) => f.active !== false).length,
                },
              };
            });
            return changed ? { ...prev, businesses: nextBusinesses } : prev;
          });
        },
        (err) => {
          // One-shot recovery fetch only for transient errors (skip permission denials)
          if (!firebaseUser?.uid) return;
          if (/Missing or insufficient permissions|permission-denied/i.test(err?.message || '')) {
            return;
          }
          void fetchPublicStoreOrdersFromCloud(slug, { ownerUid: firebaseUser.uid })
            .then((fallbackOrders) => {
              if (fallbackOrders.length === 0) return;
              setDb((prev) => {
                let changed = false;
                const nextBusinesses = prev.businesses.map((b) => {
                  if (b.id !== targetBizId) return b;
                  const merged = mergeCloudOrdersIntoBusiness(b, fallbackOrders);
                  if (merged.changed) changed = true;
                  return merged.nextBiz;
                });
                return changed ? { ...prev, businesses: nextBusinesses } : prev;
              });
            })
            .catch(() => {});
        },
        firebaseUser.uid
      )
    );

    return () => {
      unsubs.forEach((unsub) => unsub());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    publicStoreSlug,
    marketRoute.isMarket,
    kdsParams.isKds,
    isStaffLinkedMode,
    isCloudLicensed,
    firebaseUser?.uid,
    firebaseUser?.emailVerified,
    workspaceScopeKey,
    cloudHydratedScope,
    publishedActivityKey,
  ]);

  // Always sync website orders from server queue (/api/store/orders) + same-browser localStorage,
  // regardless of whether CMS is in email/password /admin mode or Google Firebase Cloud mode.
  useEffect(() => {
    if (publicStoreSlug || marketRoute.isMarket || kdsParams.isKds) return;
    let cancelled = false;
    const pullLocalAndServerOrders = async () => {
      const mergedList: OnlineStoreOrder[] = [...loadLocalStoreOrders()];
      try {
        const res = await fetch('/api/store/orders', { credentials: 'same-origin' });
        if (res.ok) {
          const data = (await res.json()) as { ok?: boolean; orders?: OnlineStoreOrder[] };
          if (data.ok && Array.isArray(data.orders)) {
            mergedList.push(...data.orders);
          }
        }
      } catch {
        // offline fallback uses localStorage queue only
      }
      if (cancelled || mergedList.length === 0) return;

      // Deduplicate preferring newest updatedAt
      const byId = new Map<string, OnlineStoreOrder>();
      for (const ord of mergedList) {
        if (!ord?.id) continue;
        const prev = byId.get(ord.id);
        if (!prev || (Number(ord.updatedAt) || 0) >= (Number(prev.updatedAt) || 0)) {
          byId.set(ord.id, ord);
        }
      }
      const deduped = Array.from(byId.values());
      if (deduped.length === 0) return;

      setDb((prev) => {
        let changed = false;
        const targetId = prev.activeBizId || prev.businesses[0]?.id;
        const nextBusinesses = prev.businesses.map((b) => {
          if (b.id !== targetId) return b;
          const merged = mergeCloudOrdersIntoBusiness(b, deduped);
          if (merged.changed) changed = true;
          return merged.nextBiz;
        });
        return changed ? { ...prev, businesses: nextBusinesses } : prev;
      });
    };

    void pullLocalAndServerOrders();
    const interval = window.setInterval(() => void pullLocalAndServerOrders(), 8000);
    const onOrdersEvent = () => void pullLocalAndServerOrders();
    window.addEventListener('idai-orders-updated', onOrdersEvent);
    window.addEventListener('storage', onOrdersEvent);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener('idai-orders-updated', onOrdersEvent);
      window.removeEventListener('storage', onOrdersEvent);
    };
  }, [publicStoreSlug, marketRoute.isMarket, kdsParams.isKds, adminAuthState.authenticated]);

  const refreshActiveStoreOrdersFromCloud = async (): Promise<number> => {
    if (publicStoreSlug || marketRoute.isMarket || kdsParams.isKds) {
      return 0;
    }

    const combinedMap = new Map<string, OnlineStoreOrder>();
    const addOrders = (list: OnlineStoreOrder[]) => {
      for (const ord of list) {
        if (!ord?.id) continue;
        const prev = combinedMap.get(ord.id);
        if (!prev || (Number(ord.updatedAt) || 0) >= (Number(prev.updatedAt) || 0)) {
          combinedMap.set(ord.id, ord);
        }
      }
    };

    // 1. Pull same-browser localStorage queue & shared server orders API
    addOrders(loadLocalStoreOrders());
    try {
      const res = await fetch('/api/store/orders', { credentials: 'same-origin' });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; orders?: OnlineStoreOrder[] };
        if (data.ok && Array.isArray(data.orders)) {
          addOrders(data.orders);
        }
      }
    } catch {
      // ignore if offline
    }

    // 2. Also pull Firestore cloud orders if authenticated with verified Google Firebase session
    if (
      !isStaffLinkedMode &&
      isCloudLicensed &&
      firebaseUser?.uid &&
      firebaseUser.emailVerified
    ) {
      try {
        const candidateSlugs = new Set<string>();
        const discovered = await fetchOwnerPublicStoresByUid(firebaseUser.uid);
        const ownedSlugSet = new Set(discovered.map((cs) => sanitizeStoreSlug(cs.storeSlug)));

        if (discovered.length > 0) {
          setCloudOwnedStores(discovered);
          for (const cs of discovered) {
            if (cs.bizId === activeBiz.id || (db.businesses.length === 1 && cs.storeSlug)) {
              candidateSlugs.add(sanitizeStoreSlug(cs.storeSlug));
            }
          }
        }

        const activeTargetSlugs = publishedActivityTargets
          .filter((t) => t.bizId === activeBiz.id)
          .map((t) => t.slug);
        for (const s of activeTargetSlugs) {
          const safe = sanitizeStoreSlug(s);
          if (ownedSlugSet.has(safe)) candidateSlugs.add(safe);
        }
        if (publishedStoreSlug) {
          const safePub = sanitizeStoreSlug(publishedStoreSlug);
          if (ownedSlugSet.has(safePub)) candidateSlugs.add(safePub);
        }

        if (candidateSlugs.size > 0) {
          const perSlugOrders = await Promise.all(
            Array.from(candidateSlugs)
              .filter(Boolean)
              .map((s) =>
                fetchPublicStoreOrdersFromCloud(s, {
                  skipOwnerCheck: true,
                  ownerUid: firebaseUser.uid,
                }).catch(() => [] as OnlineStoreOrder[])
              )
          );
          addOrders(perSlugOrders.flat());
        }
      } catch {
        // non-fatal; server/local orders already collected
      }
    }

    const combinedOrders = Array.from(combinedMap.values());
    if (combinedOrders.length === 0) return 0;

    let addedCount = 0;
    const beforeCount = (activeBiz.onlineOrders || []).length;
    setDb((prev) => {
      let changed = false;
      const nextBusinesses = prev.businesses.map((b) => {
        if (b.id !== activeBiz.id) return b;
        const merged = mergeCloudOrdersIntoBusiness(b, combinedOrders);
        if (merged.changed) {
          changed = true;
          addedCount = Math.max(0, (merged.nextBiz.onlineOrders || []).length - beforeCount);
        }
        return merged.nextBiz;
      });
      return changed ? { ...prev, businesses: nextBusinesses } : prev;
    });
    return addedCount;
  };

  const ensurePublicStorePublished = async (): Promise<string> => {
    const storeConfig = resolveStoreConfigForBiz(activeBiz);
    if (
      publicStoreSlug ||
      marketRoute.isMarket ||
      kdsParams.isKds ||
      isStaffLinkedMode ||
      !isCloudLicensed ||
      !firebaseUser?.uid ||
      !firebaseUser.emailVerified
    ) {
      return publishedStoreSlug || storeConfig.slug;
    }
    if (publishedStoreSlug && publishedStoreSlug === storeConfig.slug) {
      return publishedStoreSlug;
    }
    const safeSlug = await publishPublicStoreToCloud({
      ownerUid: firebaseUser.uid,
      biz: activeBiz,
      storeConfig,
      isOwnerAdmin,
    });
    setPublishedStoreSlugsMap((prev) => ({ ...prev, [activeBiz.id]: safeSlug }));
    if (activeBiz.onlineStore?.slug !== safeSlug) {
      setDb((prev) => ({
        ...prev,
        businesses: prev.businesses.map((b) =>
          b.id === activeBiz.id
            ? {
                ...b,
                onlineStore: {
                  ...resolveStoreConfigForBiz(b),
                  slug: safeSlug,
                },
              }
            : b
        ),
      }));
    }
    return safeSlug;
  };

  const forcePublishPublicStore = async (): Promise<string> => {
    const activeStoreConfig = resolveStoreConfigForBiz(activeBiz);
    if (
      publicStoreSlug ||
      marketRoute.isMarket ||
      kdsParams.isKds ||
      !isCloudLicensed ||
      !firebaseUser?.uid ||
      !firebaseUser.emailVerified
    ) {
      return publishedStoreSlug || activeStoreConfig.slug;
    }

    if (isStaffLinkedMode && activeStaffLink) {
      const mergedDb = staffMergedRawDbRef.current || staffMergedRawDb;
      const targetBiz =
        mergedDb?.businesses.find((b) => b.id === activeBiz.id) ||
        mergedDb?.businesses[0] ||
        activeBiz;
      const cfg = resolveStoreConfigForBiz(targetBiz);
      return await publishStaffOnlineBanksToCloud({
        mainOwnerUid: activeStaffLink.mainOwnerUid,
        biz: targetBiz,
        storeSlug: cfg.slug,
        onlineBankIds: cfg.onlineBankIds,
      });
    }

    const businessesSnap = latestDbRef.current.businesses;
    const orderedBusinesses = [
      ...businessesSnap.filter((b) => b.id === activeBiz.id),
      ...businessesSnap.filter((b) => b.id !== activeBiz.id),
    ];
    const slugUpdates: Record<string, string> = {};
    let activeError: unknown = null;

    for (const bizItem of orderedBusinesses) {
      const cfg = resolveStoreConfigForBiz(bizItem);
      try {
        const safeSlug = await publishPublicStoreToCloud({
          ownerUid: firebaseUser.uid,
          biz: bizItem,
          storeConfig: cfg,
          force: true,
          isOwnerAdmin,
          skipFeaturedPointer: bizItem.id !== activeBiz.id,
        });
        if (safeSlug) {
          slugUpdates[bizItem.id] = safeSlug;
        }
      } catch (err) {
        console.warn('Force publish public store error:', err);
        if (bizItem.id === activeBiz.id) {
          activeError = err;
        }
      }
    }

    if (Object.keys(slugUpdates).length > 0) {
      setPublishedStoreSlugsMap((prev) => ({ ...prev, ...slugUpdates }));
      const needsDbSlugSync = businessesSnap.some(
        (b) => slugUpdates[b.id] && b.onlineStore?.slug !== slugUpdates[b.id]
      );
      if (needsDbSlugSync) {
        const curDb = latestDbRef.current;
        let changed = false;
        const nextBusinesses = curDb.businesses.map((b) => {
          const resolvedSlug = slugUpdates[b.id];
          if (resolvedSlug && b.onlineStore?.slug !== resolvedSlug) {
            changed = true;
            return {
              ...b,
              onlineStore: {
                ...resolveStoreConfigForBiz(b),
                slug: resolvedSlug,
              },
            };
          }
          return b;
        });
        if (changed) {
          const nextDb = { ...curDb, businesses: nextBusinesses };
          latestDbRef.current = nextDb;
          setDb(nextDb);
        }
      }
    }

    if (activeError) {
      throw activeError instanceof Error
        ? activeError
        : new Error('Could not publish store updates to cloud.');
    }

    return slugUpdates[activeBiz.id] || activeStoreConfig.slug;
  };

  const handleNewProductUploaded = async (item: ItemRecord, notifyFollowers: boolean) => {
    if (item.storeVisible === false) return;
    const isOwnerCloud = Boolean(
      firebaseUser?.uid && firebaseUser.emailVerified && !isStaffLinkedMode && isCloudLicensed
    );

    const bizWithItem: BusinessProfile = {
      ...activeBiz,
      items: [item, ...activeBiz.items.filter((x) => x.id !== item.id)],
    };
    const storeConfigWithItem = resolveStoreConfigForBiz(bizWithItem);
    let storeSlug = sanitizeStoreSlug(storeConfigWithItem.slug || bizWithItem.name);

    if (isOwnerCloud && firebaseUser) {
      try {
        const safeSlug = await publishPublicStoreToCloud({
          ownerUid: firebaseUser.uid,
          biz: bizWithItem,
          storeConfig: storeConfigWithItem,
          isOwnerAdmin,
        });
        if (safeSlug) {
          storeSlug = safeSlug;
          setPublishedStoreSlugsMap((prev) => ({ ...prev, [activeBiz.id]: safeSlug }));
          if (activeBiz.onlineStore?.slug !== safeSlug) {
            setDb((prev) => ({
              ...prev,
              businesses: prev.businesses.map((b) =>
                b.id === activeBiz.id
                  ? {
                      ...b,
                      onlineStore: {
                        ...resolveStoreConfigForBiz(b),
                        slug: safeSlug,
                      },
                    }
                  : b
              ),
            }));
          }
        }
      } catch {
        // continue with local alert record even if offline
      }
    }

    if (!notifyFollowers) return;

    const notif = buildNewProductNotification({
      biz: bizWithItem,
      item,
      storeSlug,
    });

    updateActiveBiz((b) => ({
      ...b,
      onlineStoreNotifications: [notif, ...(b.onlineStoreNotifications || [])].slice(0, 80),
    }));

    const res = await dispatchNewProductAlert({
      biz: bizWithItem,
      notif,
      storeSlug,
      isOwnerCloudSynced: isOwnerCloud,
    });

    if (res.whatsappSentCount > 0) {
      updateActiveBiz((b) => ({
        ...b,
        onlineStoreNotifications: (b.onlineStoreNotifications || []).map((n) =>
          n.id === notif.id ? { ...n, whatsappSentCount: res.whatsappSentCount } : n
        ),
      }));
    }
  };

  const updateActiveBiz = (updater: (b: BusinessProfile) => BusinessProfile) => {
    if (isStaffLinkedMode && activeStaffLink) {
      const currentMerged = isAdminStaffMode
        ? staffMergedRawDbRef.current || ownerCloudDb || latestDbRef.current
        : staffMergedRawDbRef.current || staffMergedRawDb;
      if (!currentMerged) return;
      const rawTarget =
        currentMerged.businesses.find((b) => b.id === activeBiz.id) ||
        currentMerged.businesses[0];
      if (!rawTarget) return;
      const projBefore = projectBizForStaffScope(rawTarget, effectiveSessionUser, activeStaffLink);
      const projAfter = updater(projBefore);
      const delta = computeBizDelta(projBefore, projAfter);
      if (!delta) return;
      const payloadJson = JSON.stringify(delta);
      const eventId = `se_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const nowTs = Date.now();
      const newEvent = { eventId, bizId: rawTarget.id, payloadJson, clientCreatedAt: nowTs };

      // Update mutable ref synchronously so consecutive calls in the same handler compose cleanly
      const updatedMergedBiz = applyStaffDeltaToBiz(rawTarget, eventId, payloadJson).nextBiz;
      staffMergedRawDbRef.current = {
        ...currentMerged,
        businesses: currentMerged.businesses.map((b) =>
          b.id === rawTarget.id ? updatedMergedBiz : b
        ),
      };

      setLocalQueuedStaffEvents((prev) => [...prev.slice(-80), newEvent]);

      // In /admin staff mode, save delta directly into the Main Owner's server workspace!
      if (isAdminStaffMode) {
        void fetch('/api/workspace/staff-delta', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ eventId, bizId: rawTarget.id, payloadJson }),
        })
          .then((res) => {
            if (!res.ok) throw new Error('Could not sync entry to Main Owner account.');
            setStaffSyncError('');
          })
          .catch((err) => {
            setStaffSyncError(
              err instanceof Error
                ? err.message
                : 'Entry queued — will sync to Main Owner account automatically.'
            );
          });
        return;
      }

      if (firebaseUser) {
        void pushStaffSyncEvent(activeStaffLink.mainOwnerUid, {
          eventId,
          staffUid: firebaseUser.uid,
          staffEmail: firebaseUser.email || activeStaffLink.staffEmail,
          staffUserId: effectiveSessionUser?.userId || activeStaffLink.userId,
          staffName: effectiveSessionUser?.name || activeStaffLink.staffName,
          bizId: rawTarget.id,
          payloadJson,
          clientCreatedAt: nowTs,
        })
          .then(() => setStaffSyncError(''))
          .catch((err) => {
            console.error('Failed to push staff event to Main ID:', err);
            setStaffSyncError(
              err instanceof Error
                ? err.message
                : 'Bill saved locally — failed to push to Main ID. Will retry automatically.'
            );
          });
      }
      return;
    }

    const curDb = latestDbRef.current;
    const nowStamp = Date.now();
    const nextDb: AppDatabase = {
      ...curDb,
      businesses: curDb.businesses.map((b) => {
        if (b.id !== rawActiveBiz.id) return b;
        const rawUpdated = updater(b);
        return stampBizChanges(b, rawUpdated, nowStamp);
      }),
    };
    latestDbRef.current = nextDb;
    setDb(nextDb);
  };

  const handleSyncStaffUserToCloud = (userRec: SyncedUserRecord, prevEmail?: string) => {
    if (!firebaseUser || !firebaseUser.emailVerified || isStaffLinkedMode) return;
    urgentCloudPushRef.current = true;
    const ownerEmail = firebaseUser.email || db.auth.username || '';
    const prevClean = (prevEmail || '').trim().toLowerCase();
    const nextClean = (userRec.email || '').trim().toLowerCase();
    if (prevClean && prevClean !== nextClean) {
      void deleteStaffLinkRecord(firebaseUser.uid, prevClean).catch((err) => {
        setCloudSyncStatus({
          state: 'error',
          message: err instanceof Error ? err.message : 'Failed to unlink previous staff email.',
        });
      });
    }
    if (nextClean && nextClean.includes('@')) {
      void upsertStaffLinkRecord({
        ownerUid: firebaseUser.uid,
        ownerEmail,
        mainBusinessName: activeBiz.name,
        bizId: activeBiz.id,
        userRec,
      }).catch((err) => {
        setCloudSyncStatus({
          state: 'error',
          message: err instanceof Error ? err.message : 'Failed to sync staff access link.',
        });
      });
    }
  };

  const handleRemoveStaffUserFromCloud = (userRec: SyncedUserRecord) => {
    if (!firebaseUser || !firebaseUser.emailVerified || isStaffLinkedMode) return;
    urgentCloudPushRef.current = true;
    const clean = (userRec.email || '').trim().toLowerCase();
    if (clean && clean.includes('@')) {
      void deleteStaffLinkRecord(firebaseUser.uid, clean).catch(() => {});
    }
  };

  const handleSyncAllRolesAndUsersToCloud = (nextBiz: BusinessProfile) => {
    if (!firebaseUser || !firebaseUser.emailVerified || isStaffLinkedMode) return;
    urgentCloudPushRef.current = true;
    const ownerEmail = firebaseUser.email || db.auth.username || '';
    for (const u of nextBiz.syncedUsers || []) {
      const clean = (u.email || '').trim().toLowerCase();
      if (clean && clean.includes('@')) {
        void upsertStaffLinkRecord({
          ownerUid: firebaseUser.uid,
          ownerEmail,
          mainBusinessName: nextBiz.name,
          bizId: nextBiz.id,
          userRec: u,
        }).catch(() => {});
      }
    }
  };

  const syncAccordionForSection = (sec: NavSection, explicitParentId?: string) => {
    if (explicitParentId) {
      setOpenMenus({ [explicitParentId]: true });
      return;
    }
    const enableGodown = getBizAppSettings(activeBiz).general.enableGodownTransfer;
    const navList = NAV_ITEMS.map((item) =>
      item.id === 'items' && enableGodown
        ? {
            ...item,
            children: [
              { id: 'items' as NavSection, en: 'Items', ur: 'Items / Stock' },
              { id: 'godown' as NavSection, en: 'Godown', ur: 'Godown / Stock Transfer' },
            ],
          }
        : item
    );
    const parentOfChild = navList.find((n) =>
      n.children?.some((c) => c.id === sec && c.id !== n.id)
    );
    if (parentOfChild) {
      setOpenMenus({ [parentOfChild.id]: true });
    } else if (sec === 'items' && enableGodown) {
      setOpenMenus({ items: true });
    } else {
      setOpenMenus({});
    }
  };

  const navigate = (sec: NavSection, parentGroupId?: string, keepDrawerOpen?: boolean) => {
    if (effectiveSessionUser && !canAccessNav(sec)) {
      return;
    }
    if (!keepDrawerOpen && parentGroupId !== sec) {
      setMobileMenuOpen(false);
    }
    syncAccordionForSection(sec, parentGroupId);
    if (sec === currentSec) return;
    const nextHist = navHist.slice(0, navIdx + 1);
    nextHist.push(sec);
    setNavHist(nextHist);
    setNavIdx(nextHist.length - 1);
  };

  const handleBack = () => {
    if (navIdx > 0) {
      const targetIdx = navIdx - 1;
      setNavIdx(targetIdx);
      syncAccordionForSection(navHist[targetIdx] || 'home');
    }
  };

  const handleForward = () => {
    if (navIdx < navHist.length - 1) {
      const targetIdx = navIdx + 1;
      setNavIdx(targetIdx);
      syncAccordionForSection(navHist[targetIdx] || 'home');
    }
  };

  const handleSelectSignIn = async (intent: LoginIntentMode) => {
    const safeIntent: LoginIntentMode = intent === 'owner' ? 'owner' : 'customer';
    loginIntentRef.current = safeIntent;
    setLoginIntent(safeIntent);
    setDemoSetupPending(false);
    setSigningIn(true);
    setCloudAuthError('');
    setOnboardingError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
      if (!msg.includes('popup-closed-by-user')) {
        setCloudAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleActivateDemoNow = () => {
    setCloudAuthError(
      'Demo access is disabled. Only Owner ID and Owner-registered Main/User IDs can log in.'
    );
  };

  const handleCompleteBusinessSetup = async (data: {
    businessName: string;
    ownerName: string;
    phone: string;
  }) => {
    if (!firebaseUser || !firebaseUser.email || !isMainLicensed || !customerLicense) return;
    setOnboardingSubmitting(true);
    setOnboardingError('');
    try {
      const bizId = userProfile?.businessId || generateBusinessIdCode(firebaseUser.uid);
      const targetScope: WorkspaceStorageScope = {
        mode: 'customer',
        email: firebaseUser.email,
        uid: firebaseUser.uid,
      };

      // Only initialize a blank workspace if none exists locally yet (never overwrite existing saved data)
      if (!hasStoredWorkspaceForScope(targetScope)) {
        const freshDb = createFreshCustomerDatabase(data.businessName, 'Pakistan', {
          phone: data.phone,
          email: firebaseUser.email,
        });
        saveDatabaseForScope(targetScope, freshDb);
      }
      loadedScopeKeyRef.current = '';

      await saveBusinessOnboardingProfile(firebaseUser, {
        businessId: bizId,
        businessName: data.businessName,
        ownerName: data.ownerName,
        phone: data.phone,
        licenseId: customerLicense.id,
        accountType: 'customer',
      });

      setDemoSetupPending(false);
      setLicenseCheckNonce((n) => n + 1);
    } catch (err) {
      setOnboardingError(
        err instanceof Error ? err.message : 'Unable to create Business ID. Please try again.'
      );
    } finally {
      setOnboardingSubmitting(false);
    }
  };

  const handleLogout = async () => {
    // Cancel any pending debounced/queued cloud push BEFORE signing out so stale timers never write as null auth
    if (cloudPushTimerRef.current) {
      window.clearTimeout(cloudPushTimerRef.current);
      cloudPushTimerRef.current = null;
    }
    cloudPushQueuedRef.current = false;

    // Delete current device session from active devices and flush to Cloud before signing out
    if (!isStaffLinkedMode && workspaceScope) {
      try {
        const nowTs = Date.now();
        const curDb = latestDbRef.current;
        const targetBiz =
          curDb.businesses.find((b) => b.id === curDb.activeBizId) || curDb.businesses[0];
        if (targetBiz) {
          const nextList = removeDeviceSessionList(targetBiz.deviceSessions, currentDeviceId, nowTs);
          const nextDb: AppDatabase = {
            ...curDb,
            businesses: curDb.businesses.map((b) =>
              b.id === targetBiz.id ? { ...b, deviceSessions: nextList } : b
            ),
          };
          latestDbRef.current = nextDb;
          saveDatabaseForScope(workspaceScope, nextDb);
          if (
            firebaseUser?.emailVerified &&
            auth.currentUser?.uid === firebaseUser.uid &&
            cloudDownloadedScopeRef.current === workspaceScopeKey &&
            !isCloudQuotaBlocked()
          ) {
            await pushWorkspaceSnapshotToCloud(
              firebaseUser,
              workspaceScope.mode,
              nextDb,
              Math.max(nowTs, lastPushedClientTsRef.current + 1)
            ).catch(() => {});
          }
        }
      } catch {
        // never block sign-out
      }
    }

    // Reset all cloud sync refs/state so the next account starts clean with no stale errors or UIDs
    if (cloudPushTimerRef.current) {
      window.clearTimeout(cloudPushTimerRef.current);
      cloudPushTimerRef.current = null;
    }
    cloudPushInFlightRef.current = false;
    cloudPushQueuedRef.current = false;
    pendingStaffAckIdsRef.current.clear();
    appliedStaffMarkedRef.current.clear();
    loadedScopeKeyRef.current = '';
    cloudHydratedScopeRef.current = '';
    cloudDownloadedScopeRef.current = '';
    setCloudDownloadedScope('');
    clearWorkspaceCloudDownloaded();
    lastPushedClientTsRef.current = 0;
    lastRemoteClientTsRef.current = 0;
    setCloudSyncStatus({ state: 'idle' });

    // Also clear server CMS session cookie so one single Logout button signs out cleanly
    try {
      await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      // ignore
    }
    setOwnerCloudDb(null);
    setPendingStaffEvents([]);
    setLocalQueuedStaffEvents([]);
    setAdminAuthState((prev) => ({
      ...prev,
      authenticated: false,
      role: 'customer',
      admin: null,
      staffUser: null,
    }));

    sessionStorage.removeItem('pb_react_logged');
    sessionStorage.removeItem('pb_react_session_user');
    sessionStorage.removeItem('idai_phone_verified_key');
    setPhoneVerifiedKey('');
    setActiveSessionUser(null);
    setLicenseManagerOpen(false);
    loginIntentRef.current = 'customer';
    setLoginIntent('customer');
    setDemoSetupPending(false);
    setOnboardingError('');
    if (DEV_DISABLE_GOOGLE_LOGIN) {
      setDevLoginScreenOpen(true);
    }
    try {
      await signOut(auth);
    } catch {
      // ignore signOut failure
    }
  };

  const handleSwitchUserSession = (user: SyncedUserRecord | null) => {
    if (user) {
      sessionStorage.setItem('pb_react_session_user', JSON.stringify(user));
    } else {
      sessionStorage.removeItem('pb_react_session_user');
    }
    setActiveSessionUser(user);
    setNavHist(['home']);
    setNavIdx(0);
  };

  const currentActorUserId = effectiveSessionUser?.userId || 'ADMIN';
  const currentActorName = effectiveSessionUser?.name || effectiveDb.auth.username || 'Owner';

  const handleStaffLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const idTrim = staffUserIdInput.trim().toLowerCase();
    const matched = (activeBiz.syncedUsers || []).find(
      (u) => u.active !== false && u.userId.trim().toLowerCase() === idTrim && u.password === staffPasswordInput
    );
    if (!matched) {
      setStaffLoginError('Invalid Staff User ID or Password.');
      return;
    }
    handleSwitchUserSession(matched);
    setStaffUserIdInput('');
    setStaffPasswordInput('');
    setOwnerReturnPasswordInput('');
    setStaffLoginError('');
    setStaffLoginOpen(false);
  };

  const handleSwitchBackToOwner = (e: React.FormEvent) => {
    e.preventDefault();
    const expectedAdminPwd = db.auth.password || '1234';
    if (ownerReturnPasswordInput !== expectedAdminPwd) {
      setStaffLoginError('Incorrect Main Owner Password.');
      return;
    }
    handleSwitchUserSession(null);
    setOwnerReturnPasswordInput('');
    setStaffLoginError('');
    setStaffLoginOpen(false);
  };

  const handleSaveInvoice = (inv: InvoiceRecord, printAfter = true, keepOpen = false) => {
    const stampedInv: InvoiceRecord = {
      ...inv,
      createdByUserId: inv.createdByUserId || currentActorUserId,
      createdByName: inv.createdByName || currentActorName,
    };
    updateActiveBiz((b) => applySaveInvoiceToBiz(b, stampedInv, uid));

    setBillModalType(null);
    if (!keepOpen) {
      setFullSaleEditorOpen(false);
      setFullPurchaseEditorOpen(false);
    }
    if (!keepOpen || printAfter) {
      setPreviewInv({
        invoice: stampedInv,
        docTitle: stampedInv.type === 'purchase' ? 'Purchase Bill' : 'Tax Invoice',
        autoPrint: printAfter,
      });
    }
  };

  const handleSaveSalesDocRecord = (
    docRec: SalesDocumentRecord,
    printAfter = false,
    keepOpen = false
  ) => {
    const stampedDoc: SalesDocumentRecord = {
      ...docRec,
      createdByUserId: docRec.createdByUserId || currentActorUserId,
      createdByName: docRec.createdByName || currentActorName,
    };
    updateActiveBiz((b) => applySaveSalesDocToBiz(b, stampedDoc));
    if (!keepOpen) {
      setFullSaleEditorOpen(false);
      setFullPurchaseEditorOpen(false);
      setFullExpenseEditorOpen(false);
    }
    if (!keepOpen || printAfter) {
      const printable: InvoiceRecord = {
        ...stampedDoc,
        invNo: stampedDoc.docNo,
        type:
          stampedDoc.docType === 'purchase_bill' ||
          stampedDoc.docType === 'purchase_order' ||
          stampedDoc.docType === 'purchase_return'
            ? 'purchase'
            : 'sale',
        status:
          stampedDoc.status === 'Cancelled'
            ? 'Cancelled'
            : (computeDocumentPaymentStatus(
                stampedDoc.grandTotal,
                stampedDoc.paidAmount || 0,
                stampedDoc.status,
                false
              ) as InvoiceRecord['status']),
      };
      setPreviewInv({
        invoice: printable,
        docTitle: stampedDoc.docType.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        autoPrint: printAfter,
      });
    }
  };

  const handleSavePosInvoice = (inv: InvoiceRecord) => {
    const stampedPos: InvoiceRecord = {
      ...inv,
      createdByUserId: inv.createdByUserId || currentActorUserId,
      createdByName: inv.createdByName || currentActorName,
      salesperson:
        inv.salesperson || (effectiveSessionUser ? effectiveSessionUser.name : inv.salesperson),
    };
    updateActiveBiz((b) => {
      const updatedItems = b.items.map((item) => {
        if (item.type === 'service') return item;
        const matchedQty = stampedPos.lines
          .filter((l) => l.itemId === item.id)
          .reduce((sum, l) => sum + l.qty, 0);
        if (matchedQty === 0) return item;
        const nextStock = item.stock - matchedQty;
        return {
          ...item,
          stock: nextStock,
          storeInStock: nextStock > 0,
          storeInStockManual: false,
        };
      });

      const effectivePaid =
        stampedPos.payMode === 'cash'
          ? stampedPos.grandTotal
          : Math.max(0, Math.min(stampedPos.grandTotal, stampedPos.paidAmount ?? 0));
      const balanceDue = Math.max(0, stampedPos.grandTotal - effectivePaid);

      const updatedParties =
        stampedPos.payMode === 'credit' && stampedPos.partyId && balanceDue > 0
          ? b.parties.map((p) =>
              p.id === stampedPos.partyId ? { ...p, balance: p.balance + balanceDue } : p
            )
          : b.parties;

      const updatedBanks =
        stampedPos.paymentSplits && stampedPos.paymentSplits.length > 0
          ? b.banks.map((bk) => {
              const bankCredit = (stampedPos.paymentSplits || [])
                .filter((sp) => sp.method === bk.name || sp.method === bk.id)
                .reduce((sum, sp) => sum + (Number(sp.amount) || 0), 0);
              return bankCredit > 0 ? { ...bk, balance: bk.balance + bankCredit } : bk;
            })
          : b.banks;

      let updatedLoyaltyTx = b.loyaltyTransactions || [];
      const ls = b.loyaltySettings;
      if (stampedPos.partyId && ls?.enabled && ls.spendAmount > 0) {
        const party = b.parties.find((p) => p.id === stampedPos.partyId);
        if (party?.loyaltyPointsEnabled && stampedPos.grandTotal >= (ls.minInvoiceForEarn || 0)) {
          const earned = Math.floor(stampedPos.grandTotal / ls.spendAmount) * ls.earnAmount;
          if (earned > 0) {
            updatedLoyaltyTx = [
              ...updatedLoyaltyTx,
              {
                id: uid(),
                date: stampedPos.date,
                partyId: party.id,
                partyName: party.name,
                type: 'earned',
                amount: earned,
                note: `Earned on ${stampedPos.invNo}`,
              },
            ];
          }
        }
      }

      return {
        ...b,
        items: updatedItems,
        parties: updatedParties,
        banks: updatedBanks,
        loyaltyTransactions: updatedLoyaltyTx,
        invoices: [...b.invoices, stampedPos],
      };
    });
  };

  const handlePrintInvoice = (
    inv: InvoiceRecord,
    docTitle?: string,
    autoPrint = false,
    autoWhatsApp = false
  ) => {
    setPreviewInv({ invoice: inv, docTitle, autoPrint, autoWhatsApp });
  };

  const handleSaveExpenseRecord = (exp: ExpenseRecord, printAfter = false, keepOpen = false) => {
    const stampedExp: ExpenseRecord = {
      ...exp,
      createdByUserId: exp.createdByUserId || currentActorUserId,
      createdByName: exp.createdByName || currentActorName,
    };
    updateActiveBiz((b) => applySaveExpenseToBiz(b, stampedExp, uid));

    if (!keepOpen) {
      setFullExpenseEditorOpen(false);
    }
    if (printAfter) {
      const paidAmt =
        exp.paidAmount !== undefined
          ? exp.paidAmount
          : exp.payMode === 'credit'
            ? 0
            : exp.amount;
      const printable: InvoiceRecord = {
        id: exp.id,
        invNo: exp.expNo || `EXP-${exp.id.slice(-4).toUpperCase()}`,
        type: 'purchase',
        date: exp.date,
        time: exp.time || '',
        dueDate: exp.dueDate,
        godown: exp.godown,
        partyId: exp.partyId || '',
        partyName: exp.partyName || exp.category,
        phone: exp.phone,
        billingName: exp.billingName,
        billingAddress: exp.billingAddress,
        payMode: exp.payMode || 'cash',
        lines:
          exp.lines && exp.lines.length > 0
            ? exp.lines
            : [
                {
                  itemId: '',
                  name: exp.note || exp.category,
                  qty: 1,
                  unit: 'PCS',
                  price: exp.amount,
                  total: exp.amount,
                },
              ],
        subtotal: exp.subtotal ?? exp.amount,
        discount: exp.discount ?? 0,
        tax: exp.tax ?? 0,
        grandTotal: exp.amount,
        paidAmount: paidAmt,
        status: computeDocumentPaymentStatus(
          exp.amount,
          paidAmt,
          exp.status,
          false
        ) as InvoiceRecord['status'],
        paymentSplits: exp.paymentSplits,
        paymentTerms: exp.paymentTerms,
        notes: exp.note ? `${exp.category} — ${exp.note}` : exp.category,
      };
      setPreviewInv({ invoice: printable, docTitle: 'Expense Voucher', autoPrint: true });
    }
  };

  const handleCreateBusiness = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreateNewCompany) return;
    if (!newBizName.trim()) return;
    const created = createBlankBusiness(newBizName, newBizCountry);
    if (newBizPhone.trim()) {
      created.phone = newBizPhone.trim();
    }
    if (newBizUserId.trim()) {
      created.companyAuth = {
        username: newBizUserId.trim(),
        password: newBizPassword || '1234',
      };
    }
    setDb((prev) => ({
      ...prev,
      activeBizId: created.id,
      businesses: [...prev.businesses, created],
    }));
    setNewBizName('');
    setNewBizCountry('Pakistan');
    setNewBizPhone('');
    setNewBizUserId('');
    setNewBizPassword('');
    setNewBizOpen(false);
  };

  const handleOpenTestSandbox = () => {
    // Single Online ID mode: creating extra/sandbox companies is permanently disabled.
  };

  const handleClearDemoData = () => {
    setClearDataModalOpen(true);
  };

  const executeClearAllData = (resetAllCompanies: boolean) => {
    const clearBizEntries = (b: BusinessProfile): BusinessProfile => ({
      ...b,
      categories: [],
      items: [],
      partyGroups: [],
      parties: [],
      invoices: [],
      salesDocs: [],
      loyaltyTransactions: [],
      payments: [],
      expenses: [],
      employees: [],
      banks: [],
      bankTransactions: [],
      pettyCashWallets: [],
      pettyCashTransactions: [],
      cheques: [],
      loanAccounts: [],
      loanTransactions: [],
      recycleBin: [],
      closedFinancialYears: [],
      onlineOrders: [],
      deliveryCompanies: [],
      deliveryCompanyPayments: [],
      stockTransfers: [],
      activePosShift: null,
      posShiftHistory: [],
      travelBookings: [],
      travelPackages: [],
      travelAirlinePortals: [],
      travelPortalTxns: [],
      travelSupplierBills: [],
      travelVisaApplications: [],
      restaurantOrders: [],
      restaurantKots: [],
      printingJobs: [],
      pizzaOrders: [],
      pharmacyBatches: [],
      pharmacySales: [],
      appliedStaffEventIds: [],
    });

    urgentCloudPushRef.current = true;
    const nowStamp = Date.now();
    if (resetAllCompanies) {
      const curDb = latestDbRef.current;
      const clearedBusinesses = curDb.businesses.map((b) =>
        stampBizChanges(b, clearBizEntries(b), nowStamp)
      );
      const primaryBiz =
        clearedBusinesses.find((b) => b.id === curDb.activeBizId) || clearedBusinesses[0];
      const nextDb: AppDatabase = {
        ...curDb,
        activeBizId: primaryBiz ? primaryBiz.id : curDb.activeBizId,
        businesses: clearedBusinesses,
      };
      latestDbRef.current = nextDb;
      setDb(nextDb);
    } else {
      updateActiveBiz(clearBizEntries);
    }
    setClearDataModalOpen(false);
  };

  const evaluateCalc = () => {
    try {
      const cleaned = calcExpr.replace(/[^0-9+\-*/().]/g, '');
      if (!cleaned) return;
      const result = Function(`"use strict"; return (${cleaned})`)();
      setCalcExpr(String(result));
    } catch {
      setCalcExpr('Error');
    }
  };

  const lowStockAlerts = activeBiz.items.filter(
    (i) => i.type === 'product' && i.stock <= i.minStock
  );
  const expLimit = offsetDaysStr(30);
  const expiryAlerts = activeBiz.items.filter((i) => i.expiry && i.expiry <= expLimit);

  const appSettings = getBizAppSettings(activeBiz);
  const todayIso = todayStr();
  const todayMs = new Date(`${todayIso}T00:00:00`).getTime();
  const paymentReminderAlerts = activeBiz.parties
    .filter((p) => p.type !== 'supplier' && p.balance > 0)
    .map((p) => {
      const enabled = Boolean(p.paymentReminders || appSettings.general.paymentReminderEnabled);
      if (!enabled) return null;
      const thresholdDays = p.paymentReminderDays || appSettings.general.paymentReminderDays || 7;
      const unpaidDates = activeBiz.invoices
        .filter(
          (inv) =>
            inv.type === 'sale' &&
            inv.partyId === p.id &&
            inv.grandTotal - (inv.paidAmount ?? 0) > 0.01
        )
        .map((inv) => inv.date)
        .filter(Boolean)
        .sort();
      const refDate = unpaidDates[0] || p.asOfDate || todayIso;
      const refMs = new Date(`${refDate}T00:00:00`).getTime();
      const daysElapsed = Number.isFinite(refMs)
        ? Math.max(0, Math.floor((todayMs - refMs) / 86400000))
        : 0;
      if (daysElapsed < thresholdDays && !p.paymentReminders) return null;
      return {
        party: p,
        thresholdDays,
        daysElapsed,
        refDate,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const totalAlerts =
    lowStockAlerts.length + expiryAlerts.length + paymentReminderAlerts.length;

  const activeRolesList =
    activeBiz.customRoles && activeBiz.customRoles.length > 0
      ? activeBiz.customRoles
      : DEFAULT_CUSTOM_ROLES;
  const activeRole = effectiveSessionUser
    ? activeRolesList.find((r) => r.id === effectiveSessionUser.roleId)
    : undefined;
  const effectiveAllowedBusinessUnits = effectiveSessionUser
    ? getAllowedBusinessUnitsForUser(effectiveSessionUser, activeStaffLink)
    : null;
  const canAccessNav = (sec: NavSection): boolean => {
    if (isStaffLinkedMode && sec === 'system_audit') {
      return false;
    }
    if (isRestrictedCompanyUser && sec === 'edit_company') {
      return false;
    }
    if (
      sec === 'restaurant' ||
      sec === 'pizza_shop' ||
      sec === 'pharmacy' ||
      sec === 'printing'
    ) {
      return false;
    }
    if (effectiveAllowedBusinessUnits && effectiveAllowedBusinessUnits.length > 0) {
      if ((sec === 'pos' || sec === 'store') && !effectiveAllowedBusinessUnits.includes('Product Sale')) {
        return false;
      }
      if (sec === 'travel' && !effectiveAllowedBusinessUnits.includes('Travel Agency')) return false;
    }
    if (!effectiveSessionUser) return true;
    if (sec === 'system_audit') return false;
    return isNavAllowedForRole(activeRole, sec, effectiveSessionUser.roleId);
  };
  const canCreateSale =
    canAccessNav('sales') &&
    (!effectiveSessionUser ||
      !activeRole ||
      activeRole.transactions?.['Sale Invoice']?.create !== 'None');
  const canCreatePurchase =
    canAccessNav('purchase') &&
    (!effectiveSessionUser ||
      !activeRole ||
      activeRole.transactions?.['Purchase Invoice']?.create !== 'None');
  const canCreateExpense =
    canAccessNav('expenses') &&
    (!effectiveSessionUser ||
      !activeRole ||
      activeRole.transactions?.['Expense']?.create !== 'None');

  useEffect(() => {
    if (!isCloudLicensed) return;
    if (effectiveSessionUser && currentSec !== 'home' && !canAccessNav(currentSec)) {
      setNavHist(['home']);
      setNavIdx(0);
    }
  }, [
    isCloudLicensed,
    isStaffLinkedMode,
    effectiveSessionUser?.roleId,
    effectiveAllowedBusinessUnits?.join(','),
    currentSec,
  ]);

  const resolvedNavItems = NAV_ITEMS.flatMap<(typeof NAV_ITEMS)[number]>((item) => {
    if (item.id === 'hr') {
      const hrEnabled = appSettings.general.hrModule;
      const assetsEnabled = appSettings.general.employeeAssets;
      const payrollEnabled = appSettings.general.payrollManagement;
      if (!hrEnabled && !assetsEnabled && !payrollEnabled) {
        return [];
      }
      const children = (item.children || []).filter((sub) => {
        if (sub.id === 'hr_assets') return assetsEnabled;
        if (sub.id === 'hr_payroll') return payrollEnabled;
        return hrEnabled;
      });
      if (children.length === 0) return [];
      return [{ ...item, children }];
    }

    const mapped =
      item.id === 'items' && appSettings.general.enableGodownTransfer
        ? {
            ...item,
            children: [
              { id: 'items' as NavSection, en: 'Items', ur: 'Items / Stock' },
              { id: 'godown' as NavSection, en: 'Godown', ur: 'Godown / Stock Transfer' },
            ],
          }
        : item;

    if (item.id === 'delivery_company') {
      const extras: (typeof NAV_ITEMS)[number][] = [];
      if (appSettings.general.travelButton) {
        extras.push({
          id: 'travel' as NavSection,
          en: 'Travel Agency',
          ur: 'Travel & Ticketing',
          icon: <Plane className="w-4 h-4" />,
        });
      }
      return extras.length > 0 ? [mapped, ...extras] : [mapped];
    }
    return [mapped];
  });

  const filteredNav = resolvedNavItems.map((item) => {
    if (!effectiveSessionUser) return item;
    if (item.children && item.children.length > 0) {
      const allowedChildren = item.children.filter((c) => canAccessNav(c.id));
      if (allowedChildren.length === 0) return null;
      return { ...item, children: allowedChildren };
    }
    return canAccessNav(item.id) ? item : null;
  })
    .filter((item): item is (typeof NAV_ITEMS)[number] => item !== null)
    .filter((item) => {
      const q = menuQuery.trim().toLowerCase();
      if (!q) return true;
      const matchMain = item.en.toLowerCase().includes(q) || item.ur.toLowerCase().includes(q);
      const matchChild = item.children?.some(
        (c) => c.en.toLowerCase().includes(q) || c.ur.toLowerCase().includes(q)
      );
      return matchMain || Boolean(matchChild);
    });

  const activeNavObj = resolvedNavItems.find((n) => n.id === currentSec);
  const activeParentObj = resolvedNavItems.find((n) => n.children?.some((c) => c.id === currentSec));
  const activeChildObj = resolvedNavItems.flatMap((n) => n.children || []).find((c) => c.id === currentSec);
  const pageTitle =
    currentSec === 'edit_company'
      ? lang === 'ur'
        ? 'Company Profile Edit'
        : 'Edit Firm Profile'
      : activeChildObj
        ? lang === 'ur'
          ? activeChildObj.ur
          : activeChildObj.en
        : lang === 'ur'
          ? activeNavObj?.ur
          : activeNavObj?.en;

  useEffect(() => {
    if (idaiRoute.mode !== 'admin' && !inAppStorePreviewSlug) return;
    if (isAdminStaffMode) return;
    saveLocalStorePreview(activeBiz);
    if (idaiRoute.mode !== 'admin' || !adminAuthState.authenticated || adminAuthState.role === 'staff') return;

    const timer = window.setTimeout(() => {
      try {
        const cfg = activeBiz.onlineStore || {
          slug: 'mybusiness',
          storeName: activeBiz.name || 'IDAI STORES 43',
          description: '',
          address: activeBiz.address || '',
          gstNumber: activeBiz.gstNumber || '',
          phone: activeBiz.phone || '',
          email: activeBiz.email || '',
          logo: activeBiz.logoUrl || '',
          storeViews: 0,
          deliveryChargesEnabled: true,
          deliveryCharge: 250,
          freeDeliveryMinOrder: 5000,
          allowPickupNoDelivery: true,
          deliveryNote: '',
          followerCount: 0,
          active: true,
        };
        const slug = sanitizeStoreSlug(cfg.slug || 'mybusiness');
        const catalogMap = buildPublicStoreCatalogPayloads(activeBiz, cfg, slug);
        const items: Record<string, unknown>[] = [];
        const hiddenIds: string[] = [];
        for (const payload of catalogMap.values()) {
          if (payload.visible !== false && !payload.isDraft) {
            items.push(payload as unknown as Record<string, unknown>);
          } else {
            hiddenIds.push(payload.itemId);
          }
        }
        const storeSnapshot: PublicStoreSnapshot = {
          storeSlug: slug,
          ownerUid: firebaseUser?.uid || 'admin',
          bizId: activeBiz.id || 'b1',
          currency: activeBiz.currency || 'PKR',
          storeName: cfg.storeName || activeBiz.name || 'IDAI STORES 43',
          description: cfg.description || '',
          address: cfg.address || activeBiz.address || '',
          gstNumber: cfg.gstNumber || activeBiz.gstNumber || '',
          phone: cfg.phone || activeBiz.phone || '',
          email: cfg.email || activeBiz.email || '',
          logo: cfg.logo || activeBiz.logoUrl || '',
          deliveryChargesEnabled: cfg.deliveryChargesEnabled !== false,
          deliveryCharge: Math.max(0, Number(cfg.deliveryCharge) || 0),
          deliveryRate500g:
            cfg.deliveryRate500g !== undefined
              ? Math.max(0, Number(cfg.deliveryRate500g) || 0)
              : 300,
          deliveryRate1kg:
            cfg.deliveryRate1kg !== undefined
              ? Math.max(0, Number(cfg.deliveryRate1kg) || 0)
              : 350,
          deliveryRateExtraPerKg:
            cfg.deliveryRateExtraPerKg !== undefined
              ? Math.max(0, Number(cfg.deliveryRateExtraPerKg) || 0)
              : 100,
          freeDeliveryMinOrder: Math.max(0, Number(cfg.freeDeliveryMinOrder) || 0),
          allowPickupNoDelivery: cfg.allowPickupNoDelivery !== false,
          deliveryNote: cfg.deliveryNote || '',
          followerCount: (activeBiz.onlineFollowers || []).length || cfg.followerCount || 0,
          active: true,
          onlineBanks: buildPublicStoreOnlineBanks(activeBiz, cfg.onlineBankIds),
          customWebsiteUrl: cfg.customWebsiteUrl || '',
          marketConnected: false,
        };
        void fetch('/api/store/catalog/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ store: storeSnapshot, items, hiddenIds }),
        }).catch(() => {});
      } catch {
        // ignore transient sync errors
      }
    }, 450);

    return () => window.clearTimeout(timer);
  }, [activeBiz, idaiRoute.mode, inAppStorePreviewSlug, adminAuthState.authenticated, firebaseUser?.uid]);

  // Sync Main Owner staff users + main workspace snapshot + incoming staff deltas on /admin
  useEffect(() => {
    if (idaiRoute.mode !== 'admin' || !adminAuthState.authenticated) return;
    if (adminAuthState.role === 'staff') {
      // Staff user pulls LIVE Main Owner workspace from server (never creates a separate DB)
      let alive = true;
      const pullMainForStaff = async () => {
        try {
          const res = await fetch('/api/workspace/main', { credentials: 'same-origin' });
          if (!res.ok) return;
          const data = (await res.json()) as {
            ok?: boolean;
            db?: AppDatabase | null;
            pendingEvents?: StaffSyncEventRecord[];
          };
          if (!alive || !data.ok) return;
          if (data.db) {
            setOwnerCloudDb(data.db);
          }
          if (Array.isArray(data.pendingEvents)) {
            setPendingStaffEvents(data.pendingEvents);
          }
        } catch {
          // non-blocking
        }
      };
      void pullMainForStaff();
      const timer = window.setInterval(() => {
        void pullMainForStaff();
      }, 4000);
      return () => {
        alive = false;
        window.clearInterval(timer);
      };
    }

    // Main Owner / Store Admin: sync staff directory + merge any queued staff deltas into main DB
    let alive = true;
    const pollAndMergeDeltas = async () => {
      try {
        const res = await fetch('/api/workspace/main', { credentials: 'same-origin' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          pendingEvents?: Array<{ eventId: string; bizId: string; payloadJson: string }>;
        };
        if (!alive || !data.ok) return;
        const events = Array.isArray(data.pendingEvents) ? data.pendingEvents : [];
        if (events.length === 0) return;
        const ackIds: string[] = [];
        let mergedSnapshot: AppDatabase | null = null;
        setDb((prev) => {
          let changed = false;
          const nextBusinesses = prev.businesses.map((b) => {
            let cur = b;
            for (const ev of events) {
              if (ev.bizId === cur.id) {
                const resMerge = applyStaffDeltaToBiz(cur, ev.eventId, ev.payloadJson);
                if (resMerge.changed) changed = true;
                cur = resMerge.nextBiz;
                ackIds.push(ev.eventId);
              }
            }
            return cur;
          });
          if (!changed) return prev;
          const nextDb = { ...prev, businesses: nextBusinesses };
          latestDbRef.current = nextDb;
          mergedSnapshot = nextDb;
          return nextDb;
        });
        if (mergedSnapshot && ackIds.length > 0) {
          void fetch('/api/workspace/main', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ db: mergedSnapshot, ackEventIds: ackIds }),
          }).catch(() => {});
        }
      } catch {
        // non-blocking
      }
    };
    const deltaTimer = window.setInterval(() => {
      void pollAndMergeDeltas();
    }, 4500);
    return () => {
      alive = false;
      window.clearInterval(deltaTimer);
    };
  }, [idaiRoute.mode, adminAuthState.authenticated, adminAuthState.role]);

  // Debounced push of Main Owner workspace + staff directory to server (for /admin staff sync)
  useEffect(() => {
    if (
      idaiRoute.mode !== 'admin' ||
      !adminAuthState.authenticated ||
      adminAuthState.role === 'staff'
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      const users = (activeBiz.syncedUsers || []).filter((u) => !u.deleted);
      void fetch('/api/admin/staff/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          bizId: activeBiz.id,
          mainBusinessName: activeBiz.name || 'IDAI STORES 43',
          users,
        }),
      }).catch(() => {});
      void fetch('/api/workspace/main', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ db }),
      }).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    idaiRoute.mode,
    adminAuthState.authenticated,
    adminAuthState.role,
    activeBiz.id,
    activeBiz.name,
    activeBiz.syncedUsers,
    db,
  ]);

  const handleAdminLogout = async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      // ignore
    }
    setLicenseManagerOpen(false);
    setOwnerCloudDb(null);
    setPendingStaffEvents([]);
    setLocalQueuedStaffEvents([]);
    setAdminAuthState((prev) => ({
      ...prev,
      authenticated: false,
      role: 'customer',
      admin: null,
      staffUser: null,
    }));
  };

  if (publicStoreSlug) {
    return (
      <PublicOnlineStoreView
        storeSlug={publicStoreSlug}
        onBackToSoftware={() => window.location.assign('/admin')}
      />
    );
  }

  if (inAppStorePreviewSlug) {
    return (
      <PublicOnlineStoreView
        storeSlug={inAppStorePreviewSlug}
        localPreviewBiz={activeBiz}
        onBackToSoftware={() => setInAppStorePreviewSlug(null)}
      />
    );
  }

  if (idaiRoute.mode === 'website') {
    return (
      <PublicOnlineStoreView
        storeSlug="__default_shop__"
        initialPage={idaiRoute.page}
        initialProductHandle={idaiRoute.productHandle}
        useBrandPrefix={idaiRoute.useBrandPrefix}
        syncUrlPath
      />
    );
  }

  if (idaiRoute.mode === 'admin') {
    if (adminAuthState.loading) {
      return (
        <div className="min-h-screen bg-[#f5f5f0] flex items-center justify-center p-4">
          <div className="text-sm font-semibold text-[#5f6358]">Loading CMS...</div>
        </div>
      );
    }
    if (!adminAuthState.authenticated) {
      return (
        <AdminLoginGate
          configured={adminAuthState.configured}
          onAuthenticated={(admin, role, staffUser) => {
            setAdminAuthState({
              loading: false,
              configured: true,
              authenticated: true,
              role,
              admin,
              staffUser: staffUser || null,
            });
            if (role === 'owner') {
              setLicenseManagerOpen(true);
            } else {
              setLicenseManagerOpen(false);
            }
          }}
          onBackToWebsite={() =>
            window.location.assign(idaiRoute.useBrandPrefix ? '/idaistores43/home' : '/home')
          }
        />
      );
    }
  }

  if (kdsParams.isKds) {
    return (
      <StandaloneKitchenScreen
        bizId={kdsParams.bizId || activeBiz.id}
        initialStation={kdsParams.station || 'All'}
      />
    );
  }

  if (needsOnboarding && firebaseUser && !(idaiRoute.mode === 'admin' && adminAuthState.authenticated)) {
    return (
      <>
        <BusinessIdSetupGate
          firebaseUser={firebaseUser}
          mode="customer"
          demoDays={0}
          businessIdPreview={userProfile?.businessId || generateBusinessIdCode(firebaseUser.uid)}
          defaultValues={{
            businessName: userProfile?.businessName || customerLicense?.businessName || '',
            ownerName:
              userProfile?.ownerName ||
              customerLicense?.customerName ||
              firebaseUser.displayName ||
              '',
            phone: userProfile?.phone || customerLicense?.phone || '',
          }}
          submitting={onboardingSubmitting}
          error={onboardingError}
          onSubmit={(data) => void handleCompleteBusinessSetup(data)}
          onSignOut={() => void handleLogout()}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (!isCloudLicensed && !(idaiRoute.mode === 'admin' && adminAuthState.authenticated)) {
    const pausedStaffMsg = pausedStaffLink
      ? `Staff access to "${pausedStaffLink.mainBusinessName || 'Main Business'}" is currently paused by the Main Owner.`
      : '';
    return (
      <>
        <CloudLicenseGate
          authLoading={authLoading}
          firebaseUser={firebaseUser}
          licenseLoading={licenseLoading || userProfileLoading || staffLinkLoading}
          customerLicense={customerLicense}
          userDemo={userDemo}
          supportConfig={supportConfig}
          authError={cloudAuthError || pausedStaffMsg}
          signingIn={signingIn}
          loginIntent={loginIntent}
          needsPhoneVerification={needsCustomerPhoneVerification}
          waitingForMainLink={waitingForMainLink}
          onVerifyPhone={() => {
            if (!phoneVerifySessionKey) return;
            try {
              sessionStorage.setItem('idai_phone_verified_key', phoneVerifySessionKey);
            } catch {
              // ignore storage error
            }
            setPhoneVerifiedKey(phoneVerifySessionKey);
          }}
          onSelectSignIn={(intent) => void handleSelectSignIn(intent)}
          onActivateDemoNow={handleActivateDemoNow}
          onSignOut={() => void handleLogout()}
          onRetryCheck={() => setLicenseCheckNonce((n) => n + 1)}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (isStaffLinkedMode && !staffProjection) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-white gap-3">
        <RefreshCw className="w-7 h-7 text-emerald-400 animate-spin" />
        <div className="text-sm font-bold">
          Connecting to {activeStaffLink?.mainBusinessName || 'Main Business'}...
        </div>
        <div className="text-xs text-slate-400 text-center max-w-sm">
          Syncing permitted companies, firms, roles &amp; live Main ID records for{' '}
          {firebaseUser?.email}.
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  if (cloudHydrating) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-white gap-3">
        <Cloud className="w-8 h-8 text-emerald-400 animate-pulse" />
        <div className="text-sm font-bold">Restoring your Cloud Workspace...</div>
        <div className="text-xs text-slate-400 text-center max-w-sm">
          Loading latest invoices, bank accounts, parties &amp; settings for {firebaseUser?.email}.
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  return (
    <>
      {gmpQuotaExceeded && (
        <div className="no-print bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm flex items-center justify-center gap-3">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
          <button
            type="button"
            onClick={() => setGmpQuotaExceeded(false)}
            className="text-amber-800 hover:text-amber-950 font-bold px-1.5 cursor-pointer"
            aria-label="Dismiss warning"
          >
            ×
          </button>
        </div>
      )}
      <div className="no-print min-h-screen flex flex-col bg-[var(--app-canvas)]">
        {/* International Executive Command Header */}
        <header className="min-h-14 py-1.5 bg-[var(--app-topbar)] text-emerald-50 px-3 md:px-4 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 border-b border-emerald-400/15 z-30">
          {/* Left: Mobile Drawer Toggle + History Controls + Help Menu */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              title="Menu"
              aria-label="Toggle Menu"
              className="md:hidden p-1.5 bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg text-emerald-100 cursor-pointer shrink-0"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            <div className="hidden sm:flex items-center bg-white/5 border border-white/10 rounded-lg p-0.5 shrink-0">
              <button
                type="button"
                onClick={handleBack}
                disabled={navIdx <= 0}
                title="Back"
                className="p-1.5 rounded hover:bg-white/10 text-emerald-100 disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleForward}
                disabled={navIdx >= navHist.length - 1}
                title="Forward"
                className="p-1.5 rounded hover:bg-white/10 text-emerald-100 disabled:opacity-35 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  // Reset navigation to Home and reload the page cleanly
                  setNavHist(['home']);
                  setNavIdx(0);
                  try {
                    sessionStorage.setItem('idai_refresh_home', '1');
                  } catch {
                    // ignore
                  }
                  window.location.reload();
                }}
                title="Refresh Page & Go Home"
                aria-label="Refresh Page & Go Home"
                className="p-1.5 rounded hover:bg-white/10 text-emerald-100 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Help & Software Version / Manual Updates Dropdown */}
            <div ref={helpMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setHelpMenuOpen((v) => !v)}
                className="relative px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-emerald-100 hover:text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>Help</span>
                {updateState.updateAvailable && (
                  <span
                    className="w-2 h-2 rounded-full bg-amber-400"
                    title="New MBS update available"
                  />
                )}
              </button>

              {helpMenuOpen && (
                <div className="absolute top-full left-0 mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-2xl text-slate-800 z-50 py-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setHelpMenuOpen(false);
                      setAboutModalMode('support');
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <PhoneCall className="w-3.5 h-3.5 text-slate-500" />
                    <span>Customer Support</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHelpMenuOpen(false);
                      setAboutModalMode('check_result');
                      void checkForAppUpdates(true);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <RefreshCw className="w-3.5 h-3.5 text-sky-600" />
                      <span>Check for Updates</span>
                    </span>
                    {updateState.updateAvailable && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold text-[10px]">
                        New
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLang((l) => (l === 'en' ? 'ur' : 'en'));
                      setHelpMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Globe className="w-3.5 h-3.5 text-slate-500" />
                      <span>Language</span>
                    </span>
                    <span className="font-bold text-emerald-700">
                      {lang === 'en' ? 'EN' : 'Roman Urdu'}
                    </span>
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => {
                      setHelpMenuOpen(false);
                      setAboutModalMode('about');
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-50 flex items-center gap-2.5 font-medium cursor-pointer"
                  >
                    <Info className="w-3.5 h-3.5 text-slate-500" />
                    <span>About MBS</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right: Sale, Purchase, POS, Notification, Calculator, Sign Out, Software Name & Icon */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {canCreateSale && (
              <button
                type="button"
                onClick={() => setFullSaleEditorOpen(true)}
                className="px-2.5 sm:px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer shadow-xs"
              >
                + New Sale
              </button>
            )}
            {canCreatePurchase && (
              <button
                type="button"
                onClick={() => setFullPurchaseEditorOpen(true)}
                className="hidden sm:inline-flex px-2.5 py-1.5 bg-white/10 hover:bg-white/15 text-white border border-white/15 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                + New Purchase
              </button>
            )}
            {canAccessNav('pos') && (
              <button
                type="button"
                onClick={() => navigate('pos')}
                title="Open POS Billing"
                className={`px-2.5 py-1.5 border text-xs font-bold rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 ${
                  currentSec === 'pos'
                    ? 'bg-emerald-400/25 border-emerald-300/60 text-white'
                    : 'bg-white/10 hover:bg-white/15 border-white/15 text-emerald-50'
                }`}
              >
                <Receipt className="w-3.5 h-3.5 text-emerald-300" />
                <span>POS</span>
              </button>
            )}


            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              title="Notifications & Payment Reminders"
              className="relative p-1.5 bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg text-emerald-100 cursor-pointer shrink-0"
            >
              <Bell className="w-4 h-4" />
              {totalAlerts > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-bold flex items-center justify-center font-mono-num">
                  {totalAlerts}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setCalcOpen(true)}
              title="Calculator"
              className="p-1.5 bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg text-emerald-100 cursor-pointer shrink-0"
            >
              <Calculator className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setCmsDark((d) => !d)}
              title={cmsDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label={cmsDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="p-1.5 bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg text-emerald-100 cursor-pointer shrink-0"
            >
              {cmsDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
            </button>

            {isStaffLinkedMode ? (
              <div
                title={`Logged in as ${effectiveSessionUser?.roleName || 'Staff'}: ${effectiveSessionUser?.name || ''} (${firebaseUser?.email || ''})`}
                className="px-2.5 py-1.5 rounded-lg border bg-amber-400/20 border-amber-300/60 text-amber-100 flex items-center gap-1.5 whitespace-nowrap shrink-0 text-xs font-semibold"
              >
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="max-w-[140px] truncate hidden sm:inline">
                  {effectiveSessionUser?.roleName || 'Staff'}
                  {effectiveSessionUser?.name ? ` · ${effectiveSessionUser.name}` : ''}
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setStaffLoginError('');
                  setStaffLoginOpen(true);
                }}
                title="Active Account Role — Click to switch Staff User ID"
                className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 text-xs font-semibold ${
                  activeSessionUser
                    ? 'bg-amber-400/20 border-amber-300/60 text-amber-100 hover:bg-amber-400/30'
                    : isOwnerSession
                      ? 'bg-emerald-400/20 border-emerald-300/50 text-emerald-50 hover:bg-emerald-400/30'
                      : 'bg-white/10 hover:bg-white/15 border-white/15 text-emerald-100'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="max-w-[140px] truncate hidden sm:inline">
                  {activeSessionUser
                    ? `${activeSessionUser.roleName || 'Staff'} · ${activeSessionUser.name}`
                    : isOwnerSession
                      ? 'Owner'
                      : 'Main ID'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleLogout()}
              title="Logout / Sign Out"
              aria-label="Logout"
              className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-rose-500/25 border border-white/15 text-emerald-50 hover:text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 text-xs font-semibold"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Logout</span>
            </button>

            <span className="hidden sm:inline-block h-5 w-px bg-emerald-200/20 mx-0.5" aria-hidden="true" />
            <div className="hidden sm:block">
              <SoftwareLogo variant="header" />
            </div>
          </div>
        </header>

        {/* Workspace Shell */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0 relative">
          {mobileMenuOpen && (
            <div
              className="md:hidden fixed inset-0 bg-slate-950/50 z-40"
              onClick={() => setMobileMenuOpen(false)}
            />
          )}
          {/* Crisp Architectural White Sidebar (Mobile Slide-Out Drawer + Desktop Fixed Sidebar) */}
          <aside
            className={`${
              mobileMenuOpen
                ? 'fixed inset-y-0 left-0 z-50 w-72 shadow-2xl flex'
                : 'hidden md:flex md:w-56 lg:w-64'
            } bg-[var(--app-sidebar)] text-slate-700 flex-col p-3 shrink-0 border-r border-[var(--app-border)]`}
          >
            <div className="md:hidden flex items-center justify-between pb-2.5 mb-2.5 border-b border-[var(--app-border)]">
              <span className="text-xs font-bold text-slate-900 truncate">{activeBiz.name}</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative mb-3">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={menuQuery}
                onChange={(e) => setMenuQuery(e.target.value)}
                placeholder="Search menu..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-[var(--app-surface-muted)] border border-[var(--app-border)] rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>

            <nav className="flex-1 flex flex-col gap-1 overflow-y-auto pb-2 md:pb-0">
              {filteredNav.map((item) => {
                const hasChildren = Boolean(item.children && item.children.length > 0);
                const isChildActive = Boolean(item.children?.some((c) => c.id === currentSec));
                const isActive = currentSec === item.id || isChildActive;
                const isExpanded =
                  hasChildren && (Boolean(openMenus[item.id]) || menuQuery.trim().length > 0);

                if (hasChildren && item.children) {
                  const firstChildId = item.children[0]?.id || item.id;
                  return (
                    <div key={item.id} className="flex flex-col items-stretch gap-0 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const willOpen = !openMenus[item.id];
                          setOpenMenus(willOpen ? { [item.id]: true } : {});
                          if (willOpen && !isChildActive) {
                            navigate(firstChildId, item.id, true);
                          }
                        }}
                        className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs transition-colors whitespace-nowrap cursor-pointer ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-800 font-semibold ring-1 ring-inset ring-emerald-200/80'
                            : 'text-slate-600 hover:bg-[var(--app-sidebar-hover)] hover:text-slate-900 font-medium'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <span className={isActive ? 'text-emerald-700' : 'text-slate-400'}>
                            {item.icon}
                          </span>
                          <span>{lang === 'ur' ? item.ur : item.en}</span>
                        </span>
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-emerald-700 ml-1 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 ml-1 shrink-0" />
                        )}
                      </button>

                      {isExpanded && (
                        <div className="flex flex-col gap-0.5 ml-4 pl-3 my-1 border-l border-emerald-200/80">
                          {item.children.map((sub) => {
                            const subActive = currentSec === sub.id;
                            return (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() => navigate(sub.id, item.id)}
                                className={`text-left px-3 py-1.5 rounded-md text-xs whitespace-nowrap transition-colors cursor-pointer ${
                                  subActive
                                    ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                                    : 'text-slate-600 hover:bg-[var(--app-sidebar-hover)] hover:text-slate-900'
                                }`}
                              >
                                {lang === 'ur' ? sub.ur : sub.en}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                if (item.id === 'expenses') {
                  return (
                    <div
                      key={item.id}
                      onClick={() => navigate(item.id)}
                      className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-800 font-semibold ring-1 ring-inset ring-emerald-200/80'
                          : 'text-slate-600 hover:bg-[var(--app-sidebar-hover)] hover:text-slate-900 font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span className={isActive ? 'text-emerald-700' : 'text-slate-400'}>
                          {item.icon}
                        </span>
                        <span>{lang === 'ur' ? item.ur : item.en}</span>
                      </span>
                      {canCreateExpense && (
                        <button
                          type="button"
                          title="Add Expense"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate('expenses');
                            setFullExpenseEditorOpen(true);
                          }}
                          className="p-0.5 rounded hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                }

                return (
                  <React.Fragment key={item.id}>
                    <button
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-800 font-semibold ring-1 ring-inset ring-emerald-200/80'
                          : 'text-slate-600 hover:bg-[var(--app-sidebar-hover)] hover:text-slate-900 font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span className={isActive ? 'text-emerald-700' : 'text-slate-400'}>
                          {item.icon}
                        </span>
                        <span>{lang === 'ur' ? item.ur : item.en}</span>
                      </span>
                      {item.id === 'bank_transfer' && unreadBankTransferCount > 0 && (
                        <span className="min-w-5 h-5 px-1.5 rounded-full bg-rose-600 text-white text-[10px] font-bold font-mono-num flex items-center justify-center animate-pulse">
                          {unreadBankTransferCount}
                        </span>
                      )}
                    </button>

                    {item.id === 'backup' && (
                      <>
                        {isOwnerSession && !isStaffLinkedMode && (
                          <button
                            type="button"
                            onClick={() => {
                              setMobileMenuOpen(false);
                              setLicenseManagerOpen(true);
                            }}
                            title="Manage Registered Customer Emails, Demos & Licenses"
                            className="flex items-center justify-between px-3 py-2 rounded-lg text-xs bg-amber-50 hover:bg-amber-100 border border-amber-200/90 text-amber-950 font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span className="flex items-center gap-2.5">
                              <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                              <span>Licenses</span>
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-amber-200/80 text-amber-950 font-mono-num text-[10px] font-bold">
                              {allLicenses.length}
                            </span>
                          </button>
                        )}

                        {updateState.updateAvailable && (
                          <button
                            type="button"
                            onClick={() => {
                              setMobileMenuOpen(false);
                              setAboutModalMode('check_result');
                            }}
                            title="New MBS update ready — click to review & install safely"
                            className="flex items-center justify-between px-3 py-2 rounded-lg text-xs bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span className="flex items-center gap-2.5">
                              <Download className="w-4 h-4 text-sky-600 shrink-0" />
                              <span>Update Ready</span>
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-bold">
                              New
                            </span>
                          </button>
                        )}
                      </>
                    )}
                  </React.Fragment>
                );
              })}
            </nav>

            {/* Sidebar Firm Profile & Company Switcher (near Settings) */}
            <div ref={switcherRef} className="relative border-t border-[var(--app-border)] pt-2.5 mt-2 space-y-2">
              {!isStaffLinkedMode && cloudSyncStatus.state !== 'idle' && (
                <div
                  title={cloudSyncStatus.message || 'Cloud Auto-Sync Status'}
                  className={`px-2.5 py-1 rounded-lg border text-[10px] font-semibold flex items-center justify-between gap-1.5 ${
                    cloudSyncStatus.state === 'error'
                      ? 'bg-rose-50 border-rose-200 text-rose-700'
                      : cloudSyncStatus.state === 'warning'
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : cloudSyncStatus.state === 'offline'
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : cloudSyncStatus.state === 'syncing'
                            ? 'bg-sky-50 border-sky-200 text-sky-800'
                            : 'bg-emerald-50/70 border-emerald-200/80 text-emerald-800'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <Cloud className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {cloudSyncStatus.state === 'error'
                        ? cloudSyncStatus.message || 'Cloud Sync Error'
                        : cloudSyncStatus.state === 'warning'
                          ? `Near 1 MiB (${Math.round((cloudSyncStatus.bytes || 0) / 1024)} KB)`
                          : cloudSyncStatus.state === 'offline'
                            ? 'Offline (Local Saved)'
                            : cloudSyncStatus.state === 'syncing'
                              ? 'Cloud Syncing...'
                              : 'Cloud Synced'}
                    </span>
                  </span>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                {isStaffLinkedMode ? (
                  <div
                    title="Connected live to Main ID Cloud Workspace — all entries auto-save to Main Owner"
                    className="flex-1 px-2.5 py-1.5 rounded-lg border bg-emerald-50 border-emerald-200 text-emerald-800 text-[11px] font-bold flex items-center justify-center gap-1.5"
                  >
                    <Cloud className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Live Main Sync</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!workspaceScope) return;
                      const nowTs = Math.max(Date.now(), lastPushedClientTsRef.current + 1);
                      saveDatabaseForScope(workspaceScope, latestDbRef.current);
                      setLocalWorkspaceTimestamp(workspaceScopeKey, nowTs);
                      if (firebaseUser && firebaseUser.emailVerified) {
                        if (cloudDownloadedScopeRef.current !== workspaceScopeKey) {
                          setCloudSyncStatus({
                            state: 'syncing',
                            message: 'Downloading Cloud data first...',
                          });
                          try {
                            const pullRes = await pullAndMergeWorkspaceFromCloud(
                              firebaseUser,
                              latestDbRef.current
                            );
                            cloudDownloadedScopeRef.current = workspaceScopeKey;
                            setCloudDownloadedScope(workspaceScopeKey);
                            const safePull = mergeWorkspaceDatabases(
                              latestDbRef.current,
                              pullRes.mergedDb
                            );
                            if (safePull.changedFromLocal) {
                              lastAppliedSnapshotRef.current = safePull.merged;
                              saveDatabaseForScope(workspaceScope, safePull.merged);
                              latestDbRef.current = safePull.merged;
                              setDb(safePull.merged);
                            }
                          } catch (err) {
                            setCloudSyncStatus({
                              state: 'error',
                              message:
                                err instanceof Error
                                  ? err.message
                                  : 'Cloud download failed — saved locally.',
                            });
                            return;
                          }
                        }
                        cloudQuotaBlockedUntilRef.current = 0;
                        setCloudSyncStatus({ state: 'syncing', message: 'Merging & saving to Cloud...' });
                        try {
                          const res = await pushWorkspaceSnapshotToCloud(
                            firebaseUser,
                            workspaceScope.mode,
                            latestDbRef.current,
                            nowTs
                          );
                          if (res.ok) {
                            if (res.mergedFromCloud && res.mergedDb) {
                              const safeMerge = mergeWorkspaceDatabases(
                                latestDbRef.current,
                                res.mergedDb
                              );
                              if (safeMerge.changedFromLocal) {
                                lastAppliedSnapshotRef.current = safeMerge.merged;
                                saveDatabaseForScope(workspaceScope, safeMerge.merged);
                                latestDbRef.current = safeMerge.merged;
                                setDb(safeMerge.merged);
                              }
                              if (safeMerge.changedFromRemote && !res.skippedNoOp) {
                                cloudPushRunnerRef.current?.();
                              }
                            }
                            const finalTs = res.finalClientUpdatedAt || nowTs;
                            lastPushedClientTsRef.current = Math.max(
                              lastPushedClientTsRef.current,
                              finalTs
                            );
                            lastRemoteClientTsRef.current = Math.max(
                              lastRemoteClientTsRef.current,
                              finalTs
                            );
                            applyCloudSyncSuccessStatus(finalTs, res.bytes, res.nearLimit);
                          } else if (res.reason === 'quota-exceeded') {
                            applyCloudQuotaExceededStatus(res.bytes);
                          } else {
                            setCloudSyncStatus({
                              state: 'error',
                              bytes: res.bytes,
                              message:
                                res.reason === 'size-limit'
                                  ? 'Workspace over 860KB limit.'
                                  : 'Cloud save skipped.',
                            });
                          }
                        } catch (err) {
                          if (isFirestoreQuotaError(err)) {
                            applyCloudQuotaExceededStatus();
                          } else {
                            setCloudSyncStatus({
                              state: 'error',
                              message: err instanceof Error ? err.message : 'Cloud sync failed.',
                            });
                          }
                        }
                      }
                      setSavedFlash(true);
                      window.setTimeout(() => setSavedFlash(false), 1800);
                    }}
                    title="Save Database Locally & Cloud Now"
                    className={`flex-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      savedFlash
                        ? 'bg-emerald-600 border-emerald-600 text-white font-bold'
                        : 'bg-white hover:bg-slate-50 border-[var(--app-border)] text-slate-700'
                    }`}
                  >
                    {savedFlash ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5 text-emerald-700" />}
                    <span>{savedFlash ? 'Saved' : 'Save Now'}</span>
                  </button>
                )}
                <PWAInstallButton variant="sidebar" />
              </div>
              {companySwitcherOpen && (
                <div className="absolute bottom-full left-0 mb-2 w-full bg-white border border-[var(--app-border)] rounded-xl shadow-2xl text-slate-800 z-50 overflow-hidden">
                  <div className="p-2 space-y-1 text-xs">
                    {firebaseUser?.email && (
                      <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] flex items-center justify-between gap-2">
                        <span className="text-slate-700 font-medium truncate">{firebaseUser.email}</span>
                        <span className="font-bold uppercase text-emerald-700 shrink-0">
                          {isStaffLinkedMode
                            ? effectiveSessionUser?.roleName || customerLicense?.roleLabel || 'USER ID'
                            : 'OWNER'}
                        </span>
                      </div>
                    )}
                    {canEditCompany && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompanySwitcherOpen(false);
                          setCompanySearch('');
                          navigate('edit_company');
                        }}
                        className="w-full px-2.5 py-2 rounded-lg text-left text-slate-700 hover:bg-slate-100 font-semibold flex items-center gap-2 cursor-pointer"
                      >
                        <Building2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>Edit Profile</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCompanySwitcherOpen(false);
                        void handleLogout();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left text-rose-600 hover:bg-rose-50 font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Sign out</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-stretch gap-1.5">
                <button
                  type="button"
                  onClick={() => setCompanySwitcherOpen((v) => !v)}
                  title="Business Profile"
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-[var(--app-surface-muted)] hover:bg-[var(--app-sidebar-footer-hover)] border border-[var(--app-border)] text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <Building2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[10px] font-medium text-slate-500 leading-tight flex items-center gap-1.5">
                        <span>Business Profile</span>
                        {isStaffLinkedMode ? (
                          <span className="font-bold text-amber-700 uppercase">
                            {effectiveSessionUser?.roleName || 'STAFF'}
                          </span>
                        ) : (
                          userProfile?.businessId && (
                            <span className="font-mono-num font-bold text-emerald-700">
                              {userProfile.businessId}
                            </span>
                          )
                        )}
                      </div>
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {activeBiz.name}
                      </div>
                    </div>
                  </div>
                  <ChevronsUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              </div>
            </div>
          </aside>

          {/* Main Content Area */}
          <main className="flex-1 p-3 sm:p-5 md:p-6 overflow-y-auto overflow-x-hidden min-w-0">
            {/* Global Cloud Payload Size Warning Banner (approaching 1 MiB Firestore limit) */}
            {!isStaffLinkedMode &&
              (cloudSyncStatus.state === 'warning' ||
                (cloudSyncStatus.state === 'error' &&
                  /860kb|1\s*mib|size/i.test(cloudSyncStatus.message || ''))) &&
              (sizeWarningDismissedBytes === null ||
                (cloudSyncStatus.bytes || 0) > sizeWarningDismissedBytes) && (
                <div
                  role="alert"
                  className={`no-print mb-4 rounded-xl px-3.5 py-2.5 shadow-md flex flex-wrap items-center justify-between gap-2.5 border ${
                    cloudSyncStatus.state === 'error'
                      ? 'bg-rose-600 border-rose-700 text-white'
                      : 'bg-amber-500 border-amber-600 text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-4 h-4 text-white" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold leading-snug">
                        {cloudSyncStatus.state === 'error'
                          ? 'Cloud Storage Limit Reached (1 MiB)'
                          : `Warning: Cloud Backup Near 1 MiB (${Math.round((cloudSyncStatus.bytes || 0) / 1024)} KB / 1,024 KB)`}
                      </div>
                      <div className="text-[11px] text-white/90 leading-tight">
                        {cloudSyncStatus.message ||
                          'Export a backup and remove heavy product images or old unused records to keep multi-device sync safe.'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 ml-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => navigate('backup')}
                      className="px-2.5 py-1.5 rounded-lg bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold cursor-pointer"
                    >
                      Open Sync &amp; Backup
                    </button>
                    <button
                      type="button"
                      onClick={() => setSizeWarningDismissedBytes(cloudSyncStatus.bytes || 0)}
                      aria-label="Dismiss storage warning"
                      className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            {/* Global New Software Update Notification Banner (Mobile + Desktop) */}
            {updateState.updateAvailable && !updateBannerDismissed && (
              <div className="no-print mb-4 rounded-xl bg-emerald-600 text-white px-3.5 py-2.5 shadow-md flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                    <Download className="w-4 h-4 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold leading-snug">
                      New Update Available (v{updateState.latestVersion})
                    </div>
                    <div className="text-[11px] text-emerald-100 leading-tight">
                      Save your work &amp; tap Update Now to get the latest software update on this device.
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 ml-auto shrink-0">
                  <button
                    type="button"
                    disabled={installingUpdateBanner}
                    onClick={() => {
                      setUpdateBannerDismissed(true);
                      try {
                        if (updateState.latestBuildId) {
                          localStorage.setItem('idai_ack_build_id_v1', updateState.latestBuildId);
                        }
                      } catch {
                        // ignore storage errors
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                  >
                    Later
                  </button>
                  <button
                    type="button"
                    disabled={installingUpdateBanner}
                    onClick={() => {
                      setInstallingUpdateBanner(true);
                      void installPendingAppUpdate(() => {
                        if (workspaceScope) {
                          saveDatabaseForScope(workspaceScope, db);
                        }
                      });
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-emerald-50 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${installingUpdateBanner ? 'animate-spin' : ''}`}
                    />
                    <span>{installingUpdateBanner ? 'Updating...' : 'Update Now'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Staff Linked Live Mode Banner */}
            {isStaffLinkedMode && activeStaffLink && (
              <div
                className={`no-print mb-3 rounded-xl border px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${
                  staffSyncError
                    ? 'border-rose-300 bg-rose-50 text-rose-950'
                    : 'border-emerald-200 bg-emerald-50/80 text-emerald-950'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck
                    className={`w-4 h-4 shrink-0 ${
                      staffSyncError ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  />
                  <span className="truncate">
                    Connected to Main ID: <strong>{activeStaffLink.mainBusinessName}</strong> · Staff:{' '}
                    <strong>{effectiveSessionUser?.name || activeStaffLink.staffName}</strong> (
                    {effectiveSessionUser?.roleName || activeStaffLink.roleName})
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {staffSyncError ? (
                    <span className="text-[11px] font-bold text-rose-700">
                      Sync Error: {staffSyncError} (Auto-retrying...)
                    </span>
                  ) : localQueuedStaffEvents.length > 0 ? (
                    <span className="text-[11px] font-semibold text-amber-700">
                      Syncing {localQueuedStaffEvents.length} bill(s) to Main ID...
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-emerald-700">
                      All entries auto-save to Main Owner
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Clean Breadcrumb Page Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-3 border-b border-[var(--app-border)]">
              <div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span>{activeBiz.name}</span>
                  {activeParentObj && activeChildObj && activeParentObj.id !== activeChildObj.id && (
                    <>
                      <span aria-hidden="true">/</span>
                      <span>{lang === 'ur' ? activeParentObj.ur : activeParentObj.en}</span>
                    </>
                  )}
                  <span aria-hidden="true">/</span>
                  <span className="text-emerald-700 font-medium">{pageTitle}</span>
                </div>
                <h1 className="text-xl font-bold text-slate-900 mt-0.5">{pageTitle}</h1>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500 font-mono-num">
                <span>{todayStr()}</span>
              </div>
            </div>

            {/* Removed business mode banners */}

            {/* Active Section View */}
            {currentSec === 'home' && (
              <DashboardView
                biz={activeBiz}
                onNavigate={navigate}
                onOpenReport={(tab) => {
                  setReportTab(tab);
                  navigate('report');
                }}
              />
            )}
            {currentSec === 'items' && (
              <ItemsModule
                biz={activeBiz}
                onUpdateBiz={updateActiveBiz}
                onNewProductUploaded={(item, notifyFollowers) => {
                  void handleNewProductUploaded(item, notifyFollowers);
                }}
              />
            )}
            {currentSec === 'godown' && (
              <GodownModule biz={activeBiz} onUpdateBiz={updateActiveBiz} />
            )}
            {currentSec === 'parties' && (
              <PartiesModule biz={activeBiz} onUpdateBiz={updateActiveBiz} />
            )}
            {currentSec === 'loyalty' && (
              <LoyaltyModule biz={activeBiz} onUpdateBiz={updateActiveBiz} />
            )}
            {(
              currentSec === 'hr' ||
              currentSec === 'hr_employees' ||
              currentSec === 'hr_masters' ||
              currentSec === 'hr_custom_fields' ||
              currentSec === 'hr_assets' ||
              currentSec === 'hr_payroll'
            ) && (
              <HrPayrollModule
                biz={activeBiz}
                section={currentSec as HrPageSection}
                initialEmployeesTab={hrInitialEmpTab}
                onClearInitialEmployeesTab={() => setHrInitialEmpTab(undefined)}
                onNavigate={(sec) => navigate(sec, 'hr')}
                onOpenEmployeesExpenses={() => {
                  setHrInitialEmpTab('expenses');
                  navigate('hr_employees', 'hr');
                }}
                onOpenHrSettings={() => navigate('settings')}
                onUpdateBiz={updateActiveBiz}
              />
            )}
            {(
              currentSec === 'sales' ||
              currentSec === 'sale_quotation' ||
              currentSec === 'proforma_invoice' ||
              currentSec === 'sale_order' ||
              currentSec === 'delivery_challan' ||
              currentSec === 'sale_return' ||
              currentSec === 'job_work_out'
            ) && (
              <SalesModule
                biz={activeBiz}
                docKind={(currentSec === 'sales' ? 'sale_invoice' : currentSec) as SalesDocKind}
                allowedBusinessUnits={effectiveAllowedBusinessUnits}
                onUpdateBiz={updateActiveBiz}
                onSaveInvoice={handleSaveInvoice}
                onSaveExpense={handleSaveExpenseRecord}
                onPrintInvoice={handlePrintInvoice}
                onOpenSettings={
                  canAccessNav('settings') && !isStaffLinkedMode
                    ? () => navigate('settings')
                    : undefined
                }
                onOpenSoftwareSettings={
                  canAccessNav('settings') && !isStaffLinkedMode
                    ? () => setSoftwareSettingsOverlayOpen(true)
                    : undefined
                }
                onNewProductUploaded={(item, notifyFollowers) => {
                  void handleNewProductUploaded(item, notifyFollowers);
                }}
              />
            )}
            {(
              currentSec === 'purchase' ||
              currentSec === 'purchase_order' ||
              currentSec === 'purchase_return'
            ) && (
              <SalesModule
                biz={activeBiz}
                docKind={
                  (currentSec === 'purchase' ? 'purchase_bill' : currentSec) as SalesDocKind
                }
                allowedBusinessUnits={effectiveAllowedBusinessUnits}
                onUpdateBiz={updateActiveBiz}
                onSaveInvoice={handleSaveInvoice}
                onSaveExpense={handleSaveExpenseRecord}
                onPrintInvoice={handlePrintInvoice}
                onOpenSettings={
                  canAccessNav('settings') && !isStaffLinkedMode
                    ? () => navigate('settings')
                    : undefined
                }
                onOpenSoftwareSettings={
                  canAccessNav('settings') && !isStaffLinkedMode
                    ? () => setSoftwareSettingsOverlayOpen(true)
                    : undefined
                }
                onNewProductUploaded={(item, notifyFollowers) => {
                  void handleNewProductUploaded(item, notifyFollowers);
                }}
              />
            )}
            {currentSec === 'store' && (
              <OnlineStoreModule
                biz={activeBiz}
                onUpdateBiz={updateActiveBiz}
                onSaveInvoice={handleSaveInvoice}
                onSaveSalesDocRecord={handleSaveSalesDocRecord}
                onSaveExpenseRecord={handleSaveExpenseRecord}
                onOpenSettings={
                  canAccessNav('settings') && !isStaffLinkedMode
                    ? () => setSoftwareSettingsOverlayOpen(true)
                    : undefined
                }
                allowedBusinessUnits={effectiveAllowedBusinessUnits}
                onOpenReport={(tab) => {
                  setReportTab(tab);
                  navigate('report');
                }}
                isOwnerCloudSynced={Boolean(
                  firebaseUser?.emailVerified && !isStaffLinkedMode && isCloudLicensed
                )}
                publishedStoreSlug={publishedStoreSlug}
                allBusinessesCount={effectiveDb.businesses.length}
                onEnsureStorePublished={ensurePublicStorePublished}
                onForcePublishStore={forcePublishPublicStore}
                onRefreshOrders={refreshActiveStoreOrdersFromCloud}
                onNewProductUploaded={handleNewProductUploaded}
                onFollowerDeleted={(followerId) => {
                  deletedFollowerIdsRef.current.add(followerId);
                }}
                onOpenInAppPreview={(slug) => setInAppStorePreviewSlug(slug || '__default_shop__')}
                isGoogleOwnerSignedIn={Boolean(firebaseUser?.emailVerified)}
                onConnectOwnerGoogle={() => {
                  void signInWithPopup(auth, googleProvider).catch(() => {});
                }}
                onOpenAiSalesAgent={() => navigate('ai_sales_agent')}
                onOpenBankTransfer={() => navigate('bank_transfer')}
                unreadBankTransferCount={unreadBankTransferCount}
              />
            )}
            {currentSec === 'coupons' && (
              <CouponsModule biz={activeBiz} onUpdateBiz={updateActiveBiz} />
            )}
            {currentSec === 'customer_data' && (
              <CustomerDataModule
                currency={activeBiz.currency || 'PKR'}
                onOpenAdminLogin={() => {
                  setAdminAuthState((prev) => ({
                    ...prev,
                    authenticated: false,
                    role: 'customer',
                    admin: null,
                  }));
                  if (idaiRoute.mode !== 'admin') {
                    window.location.assign('/admin');
                  }
                }}
              />
            )}
            {currentSec === 'ai_sales_agent' && (
              <AiSalesAgentModule biz={activeBiz} />
            )}
            {currentSec === 'bank_transfer' && (
              <BankTransferModule
                biz={activeBiz}
                onUnreadCountChange={setUnreadBankTransferCount}
              />
            )}
            {currentSec === 'delivery_company' && (
              <DeliveryCompanyModule biz={activeBiz} onUpdateBiz={updateActiveBiz} />
            )}
            {currentSec === 'travel' && (
              <TravelModule
                biz={activeBiz}
                onUpdateBiz={updateActiveBiz}
                onSaveInvoice={handleSaveInvoice}
                onPrintInvoice={handlePrintInvoice}
                onOpenReports={(tab) => {
                  setReportTab(tab);
                  navigate('report');
                }}
              />
            )}
            {currentSec === 'expenses' && (
              <ExpensesModule
                biz={activeBiz}
                onUpdateBiz={updateActiveBiz}
                onSaveExpense={handleSaveExpenseRecord}
                onSaveInvoice={handleSaveInvoice}
                onSaveSalesDoc={handleSaveSalesDocRecord}
                onPrintExpense={handlePrintInvoice}
                onOpenSettings={() => setSoftwareSettingsOverlayOpen(true)}
              />
            )}
            {(currentSec === 'payment' || currentSec === 'payment_out') && (
              <PaymentsModule
                biz={activeBiz}
                direction={currentSec === 'payment_out' ? 'out' : 'in'}
                activeUserId={currentActorUserId}
                activeUserName={currentActorName}
                onUpdateBiz={updateActiveBiz}
              />
            )}
            {currentSec === 'report' && (
              <ReportsView
                biz={activeBiz}
                activeTab={reportTab}
                onChangeTab={setReportTab}
                allowedRole={activeRole}
                allowedRoleId={effectiveSessionUser?.roleId}
                allowedBusinessUnits={effectiveAllowedBusinessUnits}
              />
            )}
            {(
              currentSec === 'bank' ||
              currentSec === 'cash_payments' ||
              currentSec === 'cod_account' ||
              currentSec === 'petty_cash' ||
              currentSec === 'cheque' ||
              currentSec === 'loan_account'
            ) && (
              <CashBankModule
                biz={activeBiz}
                section={currentSec as CashBankSection}
                onUpdateBiz={updateActiveBiz}
                onForcePublishStore={forcePublishPublicStore}
                isCloudStoreWritable={Boolean(
                  firebaseUser?.emailVerified && isCloudLicensed
                )}
              />
            )}
            {(
              currentSec === 'utilities' ||
              currentSec === 'import_item' ||
              currentSec === 'import_parties' ||
              currentSec === 'bulk_update_items' ||
              currentSec === 'export_item' ||
              currentSec === 'export_parties' ||
              currentSec === 'recycle_bin' ||
              currentSec === 'purchase_limit' ||
              currentSec === 'close_fy' ||
              currentSec === 'track_salesperson' ||
              currentSec === 'system_audit'
            ) && (
              <UtilitiesModule
                biz={activeBiz}
                section={currentSec as UtilitiesSection}
                onUpdateBiz={updateActiveBiz}
                onNavigate={navigate}
                onOpenTestSandbox={handleOpenTestSandbox}
              />
            )}
            {currentSec === 'backup' && (
              <SyncShareModule
                db={effectiveDb}
                biz={activeBiz}
                loginEmail={firebaseUser?.email || userProfile?.email || ''}
                registeredPhone={
                  customerLicense?.phone ||
                  userProfile?.phone ||
                  userDemo?.phone ||
                  activeBiz.phone ||
                  ''
                }
                licenseLabel={(() => {
                  if (isOwnerSession) return 'License: Lifetime';
                  if (customerLicense && licenseValid) {
                    const info = getLicenseExpiryInfo(customerLicense);
                    if (info.isLifetime) return 'License: Lifetime';
                    return `${isUserLicensed ? 'User ID' : 'License'}: ${info.daysLeft}d left`;
                  }
                  return customerLicense ? 'License: Expired' : 'License: Inactive';
                })()}
                licenseIsActive={isOwnerSession || licenseValid}
                currentDeviceId={currentDeviceId}
                payloadSizeBytes={(() => {
                  if (typeof cloudSyncStatus.bytes === 'number' && cloudSyncStatus.bytes > 0) {
                    return cloudSyncStatus.bytes;
                  }
                  try {
                    return estimateUtf8Bytes(JSON.stringify(effectiveDb));
                  } catch {
                    return 0;
                  }
                })()}
                activeSessionUser={effectiveSessionUser}
                isStaffCloudLinked={isStaffLinkedMode}
                cloudSyncStatus={cloudSyncStatus}
                onPullFromCloud={
                  !isStaffLinkedMode && firebaseUser?.emailVerified && workspaceScope
                    ? async () => {
                        setCloudSyncStatus({ state: 'syncing', message: 'Pulling & merging Cloud data...' });
                        const pullRes = await pullAndMergeWorkspaceFromCloud(
                          firebaseUser,
                          latestDbRef.current
                        );
                        cloudDownloadedScopeRef.current = workspaceScopeKey;
                        setCloudDownloadedScope(workspaceScopeKey);
                        const safePull = mergeWorkspaceDatabases(
                          latestDbRef.current,
                          pullRes.mergedDb
                        );
                        if (safePull.changedFromLocal) {
                          lastAppliedSnapshotRef.current = safePull.merged;
                          saveDatabaseForScope(workspaceScope, safePull.merged);
                          latestDbRef.current = safePull.merged;
                          setDb(safePull.merged);
                        }
                        const appliedTs = Math.max(
                          getLocalWorkspaceTimestamp(workspaceScopeKey),
                          pullRes.clientUpdatedAt || Date.now()
                        );
                        setLocalWorkspaceTimestamp(workspaceScopeKey, appliedTs);
                        lastRemoteClientTsRef.current = Math.max(
                          lastRemoteClientTsRef.current,
                          pullRes.clientUpdatedAt || 0
                        );
                        applyCloudSyncSuccessStatus(appliedTs, pullRes.bytes, pullRes.nearLimit);
                      }
                    : undefined
                }
                onForcePushToCloud={
                  !isStaffLinkedMode && firebaseUser?.emailVerified && workspaceScope
                    ? async () => {
                        if (cloudDownloadedScopeRef.current !== workspaceScopeKey) {
                          const pullRes = await pullAndMergeWorkspaceFromCloud(
                            firebaseUser,
                            latestDbRef.current
                          );
                          cloudDownloadedScopeRef.current = workspaceScopeKey;
                          setCloudDownloadedScope(workspaceScopeKey);
                          const safePull = mergeWorkspaceDatabases(
                            latestDbRef.current,
                            pullRes.mergedDb
                          );
                          if (safePull.changedFromLocal) {
                            lastAppliedSnapshotRef.current = safePull.merged;
                            saveDatabaseForScope(workspaceScope, safePull.merged);
                            latestDbRef.current = safePull.merged;
                            setDb(safePull.merged);
                          }
                        }
                        cloudQuotaBlockedUntilRef.current = 0;
                        setCloudSyncStatus({ state: 'syncing', message: 'Merging & uploading to Cloud...' });
                        const pushTs = Math.max(Date.now(), lastPushedClientTsRef.current + 1);
                        const res = await pushWorkspaceSnapshotToCloud(
                          firebaseUser,
                          workspaceScope.mode,
                          latestDbRef.current,
                          pushTs
                        );
                        if (!res.ok) {
                          if (res.reason === 'quota-exceeded') {
                            applyCloudQuotaExceededStatus(res.bytes);
                            return;
                          }
                          throw new Error(
                            res.reason === 'size-limit'
                              ? 'Workspace exceeds 860KB limit even after media compression.'
                              : res.reason === 'not-hydrated'
                                ? 'Download cloud data first before uploading.'
                                : 'Cloud upload did not complete.'
                          );
                        }
                        if (res.mergedFromCloud && res.mergedDb) {
                          const safeMerge = mergeWorkspaceDatabases(
                            latestDbRef.current,
                            res.mergedDb
                          );
                          if (safeMerge.changedFromLocal) {
                            lastAppliedSnapshotRef.current = safeMerge.merged;
                            saveDatabaseForScope(workspaceScope, safeMerge.merged);
                            latestDbRef.current = safeMerge.merged;
                            setDb(safeMerge.merged);
                          }
                          if (safeMerge.changedFromRemote && !res.skippedNoOp) {
                            cloudPushRunnerRef.current?.();
                          }
                        }
                        const finalTs = res.finalClientUpdatedAt || pushTs;
                        lastPushedClientTsRef.current = Math.max(
                          lastPushedClientTsRef.current,
                          finalTs
                        );
                        lastRemoteClientTsRef.current = Math.max(
                          lastRemoteClientTsRef.current,
                          finalTs
                        );
                        setLocalWorkspaceTimestamp(workspaceScopeKey, finalTs);
                        applyCloudSyncSuccessStatus(finalTs, res.bytes, res.nearLimit);
                      }
                    : undefined
                }
                onUpdateBiz={updateActiveBiz}
                onRestoreDatabase={(nextDb) => {
                  if (!isStaffLinkedMode) setDb(nextDb);
                }}
                onClearDemoData={
                  isStaffLinkedMode || Boolean(effectiveSessionUser) ? undefined : handleClearDemoData
                }
                onExportTransactionsCSV={() => exportTransactionsCSV(activeBiz)}
                onSwitchUserSession={handleSwitchUserSession}
                onSyncStaffUserToCloud={handleSyncStaffUserToCloud}
                onRemoveStaffUserFromCloud={handleRemoveStaffUserFromCloud}
                onSyncAllRolesAndUsersToCloud={handleSyncAllRolesAndUsersToCloud}
                onRemoveDeviceSession={(deviceId) => {
                  urgentCloudPushRef.current = true;
                  updateActiveBiz((b) => ({
                    ...b,
                    deviceSessions: removeDeviceSessionList(b.deviceSessions, deviceId),
                  }));
                }}
                onUpdateCurrentDeviceLocation={(patch) => {
                  updateActiveBiz((b) => ({
                    ...b,
                    deviceSessions: (b.deviceSessions || []).map((d) =>
                      d.id === currentDeviceId
                        ? { ...d, ...patch, updatedAt: Date.now(), lastActiveAt: Date.now() }
                        : d
                    ),
                  }));
                }}
              />
            )}
            {currentSec === 'settings' && !isStaffLinkedMode && (
              <SettingsModule
                key={activeBiz.id}
                db={db}
                biz={activeBiz}
                onSaveSettings={(bizPatch, authPatch) => {
                  if (!canEditCompany) return;
                  setDb((prev) => ({
                    ...prev,
                    auth: authPatch,
                    businesses: prev.businesses.map((b) =>
                      b.id === activeBiz.id ? { ...b, ...bizPatch } : b
                    ),
                  }));
                }}
                onSwitchBiz={(bizId) => setDb((prev) => ({ ...prev, activeBizId: bizId }))}
                onCreateBiz={
                  canCreateNewCompany
                    ? (name) => {
                        const created = createBlankBusiness(name);
                        setDb((prev) => ({
                          ...prev,
                          activeBizId: created.id,
                          businesses: [...prev.businesses, created],
                        }));
                      }
                    : undefined
                }
                onRenameBiz={
                  canEditCompany
                    ? (bizId, newName) => {
                        setDb((prev) => ({
                          ...prev,
                          businesses: prev.businesses.map((b) =>
                            b.id === bizId ? { ...b, name: newName.toUpperCase() } : b
                          ),
                        }));
                      }
                    : undefined
                }
                onDeleteBiz={
                  canEditCompany
                    ? (bizId) => {
                        setDb((prev) => {
                          if (prev.businesses.length <= 1) return prev;
                          const remaining = prev.businesses.filter((b) => b.id !== bizId);
                          return {
                            ...prev,
                            activeBizId:
                              prev.activeBizId === bizId ? remaining[0].id : prev.activeBizId,
                            businesses: remaining,
                          };
                        });
                      }
                    : undefined
                }
                onClose={() => {
                  if (navIdx > 0) handleBack();
                  else navigate('home');
                }}
                onAfterSave={() => {
                  const prevSec = navIdx > 0 ? navHist[navIdx - 1] : null;
                  const invoiceOriginSections: NavSection[] = [
                    'sales',
                    'sale_quotation',
                    'proforma_invoice',
                    'sale_order',
                    'delivery_challan',
                    'sale_return',
                    'job_work_out',
                    'purchase',
                    'purchase_order',
                    'purchase_return',
                  ];
                  if (prevSec && invoiceOriginSections.includes(prevSec)) {
                    handleBack();
                  } else {
                    navigate('home');
                  }
                }}
              />
            )}
            {currentSec === 'edit_company' && canEditCompany && (
              <EditFirmProfileView
                key={activeBiz.id}
                db={db}
                biz={activeBiz}
                onSaveProfile={(bizPatch, authPatch) => {
                  if (!canEditCompany) return;
                  setDb((prev) => ({
                    ...prev,
                    auth: authPatch || prev.auth,
                    businesses: prev.businesses.map((b) =>
                      b.id === activeBiz.id ? { ...b, ...bizPatch } : b
                    ),
                  }));
                }}
                onDeleteFirm={(bizId) => {
                  if (!canEditCompany) return;
                  setDb((prev) => {
                    if (prev.businesses.length <= 1) return prev;
                    const remaining = prev.businesses.filter((b) => b.id !== bizId);
                    return {
                      ...prev,
                      activeBizId:
                        prev.activeBizId === bizId ? remaining[0].id : prev.activeBizId,
                      businesses: remaining,
                    };
                  });
                  navigate('home');
                }}
              />
            )}
          </main>
        </div>
      </div>

      {/* Full-Screen POS Terminal (separate from A4 Sales Invoice Studio) */}
      {currentSec === 'pos' && (
        <PosModule
          biz={activeBiz}
          allowedBusinessUnits={effectiveAllowedBusinessUnits}
          onSaveInvoice={handleSavePosInvoice}
          onSaveQuotation={(doc) =>
            updateActiveBiz((b) => ({
              ...b,
              salesDocs: [...(b.salesDocs || []), doc],
            }))
          }
          onPrintInvoice={handlePrintInvoice}
          onUpdateBiz={updateActiveBiz}
          onNewProductUploaded={(item, notifyFollowers) => {
            void handleNewProductUploaded(item, notifyFollowers);
          }}
          onClose={() => {
            if (navIdx > 0) handleBack();
            else navigate(canAccessNav('sales') ? 'sales' : 'home');
          }}
        />
      )}

      {/* Quick Purchase Bill Modal */}
      {billModalType && (
        <BillingModal
          biz={activeBiz}
          billType={billModalType}
          onClose={() => setBillModalType(null)}
          onSaveInvoice={(inv) => handleSaveInvoice(inv, true)}
        />
      )}

      {/* Full Multi-Tab Sale Invoice Editor (from top + New Sale) */}
      {fullSaleEditorOpen && (
        <SalesDocumentEditor
          biz={activeBiz}
          docKind="sale_invoice"
          allowedBusinessUnits={effectiveAllowedBusinessUnits}
          hideSettingsButton={!canAccessNav('settings') || isStaffLinkedMode}
          onUpdateBiz={updateActiveBiz}
          onNewProductUploaded={(item, notifyFollowers) => {
            void handleNewProductUploaded(item, notifyFollowers);
          }}
          onClose={() => setFullSaleEditorOpen(false)}
          onOpenSettings={
            canAccessNav('settings') && !isStaffLinkedMode
              ? () => setSoftwareSettingsOverlayOpen(true)
              : undefined
          }
          onSaveInvoiceRecord={(inv, printAfter, keepOpen) =>
            handleSaveInvoice(inv, printAfter, keepOpen)
          }
          onSaveSalesDocRecord={(docRec, printAfter, keepOpen) =>
            handleSaveSalesDocRecord(docRec, printAfter, keepOpen)
          }
          onSaveExpenseRecord={(exp, printAfter, keepOpen) =>
            handleSaveExpenseRecord(exp, printAfter, keepOpen)
          }
        />
      )}

      {/* Full Multi-Tab Purchase Bill Editor (from top + New Purchase or Restaurant) */}
      {fullPurchaseEditorOpen && (
        <SalesDocumentEditor
          biz={activeBiz}
          docKind="purchase_bill"
          initialExisting={
            purchaseEditorPreset?.existing
              ? { source: 'invoice', raw: purchaseEditorPreset.existing }
              : null
          }
          defaultBusinessUnit={purchaseEditorPreset?.businessUnit}
          defaultGodown={purchaseEditorPreset?.godown}
          allowedBusinessUnits={effectiveAllowedBusinessUnits}
          hideSettingsButton={!canAccessNav('settings') || isStaffLinkedMode}
          onUpdateBiz={updateActiveBiz}
          onNewProductUploaded={(item, notifyFollowers) => {
            void handleNewProductUploaded(item, notifyFollowers);
          }}
          onClose={() => {
            setFullPurchaseEditorOpen(false);
            setPurchaseEditorPreset(null);
          }}
          onOpenSettings={
            canAccessNav('settings') && !isStaffLinkedMode
              ? () => setSoftwareSettingsOverlayOpen(true)
              : undefined
          }
          onSaveInvoiceRecord={(inv, printAfter, keepOpen) =>
            handleSaveInvoice(inv, printAfter, keepOpen)
          }
          onSaveSalesDocRecord={(docRec, printAfter, keepOpen) =>
            handleSaveSalesDocRecord(docRec, printAfter, keepOpen)
          }
          onSaveExpenseRecord={(exp, printAfter, keepOpen) =>
            handleSaveExpenseRecord(exp, printAfter, keepOpen)
          }
        />
      )}

      {/* Full Multi-Tab Expense Editor (from Sidebar + Add Expense) */}
      {fullExpenseEditorOpen && (
        <SalesDocumentEditor
          biz={activeBiz}
          docKind="expense"
          allowedBusinessUnits={effectiveAllowedBusinessUnits}
          hideSettingsButton={!canAccessNav('settings') || isStaffLinkedMode}
          onUpdateBiz={updateActiveBiz}
          onNewProductUploaded={(item, notifyFollowers) => {
            void handleNewProductUploaded(item, notifyFollowers);
          }}
          onClose={() => setFullExpenseEditorOpen(false)}
          onOpenSettings={
            canAccessNav('settings') && !isStaffLinkedMode
              ? () => setSoftwareSettingsOverlayOpen(true)
              : undefined
          }
          onSaveInvoiceRecord={(inv, printAfter, keepOpen) =>
            handleSaveInvoice(inv, printAfter, keepOpen)
          }
          onSaveSalesDocRecord={(docRec, printAfter, keepOpen) =>
            handleSaveSalesDocRecord(docRec, printAfter, keepOpen)
          }
          onSaveExpenseRecord={(exp, printAfter, keepOpen) =>
            handleSaveExpenseRecord(exp, printAfter, keepOpen)
          }
        />
      )}

      {/* Invoice Preview & Print Studio (Themes + Live Preview + Page Setup) */}
      {previewInv && (
        <InvoicePreviewStudio
          biz={activeBiz}
          invoice={previewInv.invoice}
          docTitle={previewInv.docTitle}
          autoPrint={previewInv.autoPrint}
          autoWhatsApp={previewInv.autoWhatsApp}
          onUpdateBiz={updateActiveBiz}
          onClose={() => setPreviewInv(null)}
        />
      )}

      {/* Add New Business Modal */}
      {newBizOpen && canCreateNewCompany && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateBusiness}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Add New Business</h3>
              <button
                type="button"
                onClick={() => setNewBizOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Business / Shop Name *
                </label>
                <input
                  type="text"
                  required
                  value={newBizName}
                  onChange={(e) => setNewBizName(e.target.value)}
                  placeholder="e.g. Al-Madina Mart"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Country &amp; Currency
                </label>
                <div className="flex items-center gap-2">
                  <select
                    value={newBizCountry}
                    onChange={(e) => setNewBizCountry(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {GLOBAL_COUNTRY_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <span className="px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono-num font-bold text-emerald-700">
                    {getCurrencyForCountry(newBizCountry)}
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Phone Number (Optional)
                </label>
                <input
                  type="text"
                  value={newBizPhone}
                  onChange={(e) => setNewBizPhone(e.target.value)}
                  placeholder="0300-0000000"
                  className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Company User ID
                  </label>
                  <input
                    type="text"
                    value={newBizUserId}
                    onChange={(e) => setNewBizUserId(e.target.value)}
                    placeholder="e.g. store2"
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    value={newBizPassword}
                    onChange={(e) => setNewBizPassword(e.target.value)}
                    placeholder="1234"
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewBizOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded-lg cursor-pointer"
              >
                Create Business
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Software Settings Overlay (when opened from Invoice header Settings icon) */}
      {softwareSettingsOverlayOpen && (
        <div className="no-print fixed inset-0 z-[90] bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-6xl max-h-[92vh] overflow-y-auto rounded-2xl shadow-2xl relative">
            <SettingsModule
              key={`${activeBiz.id}-overlay`}
              db={db}
              biz={activeBiz}
              onSaveSettings={(bizPatch, authPatch) => {
                if (!canEditCompany) return;
                setDb((prev) => ({
                  ...prev,
                  auth: authPatch,
                  businesses: prev.businesses.map((b) =>
                    b.id === activeBiz.id ? { ...b, ...bizPatch } : b
                  ),
                }));
              }}
              onSwitchBiz={(bizId) => setDb((prev) => ({ ...prev, activeBizId: bizId }))}
              onCreateBiz={
                canCreateNewCompany
                  ? (name) => {
                      const created = createBlankBusiness(name);
                      setDb((prev) => ({
                        ...prev,
                        activeBizId: created.id,
                        businesses: [...prev.businesses, created],
                      }));
                    }
                  : undefined
              }
              onRenameBiz={
                canEditCompany
                  ? (bizId, newName) => {
                      setDb((prev) => ({
                        ...prev,
                        businesses: prev.businesses.map((b) =>
                          b.id === bizId ? { ...b, name: newName.toUpperCase() } : b
                        ),
                      }));
                    }
                  : undefined
              }
              onDeleteBiz={
                canEditCompany
                  ? (bizId) => {
                      setDb((prev) => {
                        if (prev.businesses.length <= 1) return prev;
                        const remaining = prev.businesses.filter((b) => b.id !== bizId);
                        return {
                          ...prev,
                          activeBizId:
                            prev.activeBizId === bizId ? remaining[0].id : prev.activeBizId,
                          businesses: remaining,
                        };
                      });
                    }
                  : undefined
              }
              onClose={() => setSoftwareSettingsOverlayOpen(false)}
              onAfterSave={() => setSoftwareSettingsOverlayOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Owner Super-Admin Customer License & Demo Manager Overlay */}
      {licenseManagerOpen && isOwnerSession && (adminAuthState.admin?.email || firebaseUser?.email) && (
        <div className="no-print fixed inset-0 z-[95] bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-6xl max-h-[92vh] overflow-y-auto bg-slate-50 rounded-2xl shadow-2xl p-4 sm:p-6">
            <OwnerLicenseManager
              adminEmail={adminAuthState.role === 'owner' ? (adminAuthState.admin?.email || firebaseUser?.email || '') : (firebaseUser?.email || '')}
              licenses={allLicenses}
              demos={allDemos}
              supportConfig={supportConfig}
              initialTab="licenses"
              onClose={() => setLicenseManagerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* About MBS, Customer Support & Manual Update Check Modal */}
      {aboutModalMode && (
        <AboutUpdatesModal
          mode={aboutModalMode}
          updateState={updateState}
          supportConfig={supportConfig}
          onBeforeUpdateInstall={() => {
            if (workspaceScope) {
              saveDatabaseForScope(workspaceScope, db);
            }
          }}
          onSwitchMode={(m) => setAboutModalMode(m)}
          onClose={() => setAboutModalMode(null)}
        />
      )}

      {/* Calculator Modal */}
      {calcOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Calculator</h3>
              <button
                type="button"
                onClick={() => setCalcOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <input
                type="text"
                readOnly
                value={calcExpr || '0'}
                className="w-full px-3 py-2.5 text-right text-lg font-bold font-mono-num border border-slate-200 rounded-lg bg-slate-50"
              />
              <div className="grid grid-cols-4 gap-1.5">
                {['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', 'C', '0', '.', '+'].map(
                  (key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        key === 'C' ? setCalcExpr('') : setCalcExpr((p) => (p === 'Error' ? key : p + key))
                      }
                      className="py-2.5 text-sm font-bold border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer"
                    >
                      {key}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={evaluateCalc}
                  className="col-span-4 py-2.5 text-sm font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg cursor-pointer"
                >
                  =
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Alerts Modal */}
      {notifOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Alerts &amp; Payment Reminders ({totalAlerts})
              </h3>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[70vh] overflow-y-auto space-y-4 text-xs">
              {totalAlerts === 0 ? (
                <p className="text-center text-slate-400 py-6">No active alerts.</p>
              ) : (
                <>
                  {paymentReminderAlerts.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-indigo-600">
                        Customer Payment Reminders ({paymentReminderAlerts.length})
                      </div>
                      {paymentReminderAlerts.map(({ party, thresholdDays, daysElapsed }) => {
                        const tpl =
                          appSettings.general.paymentReminderTemplate ||
                          'Dear {{customerName}}, a friendly payment reminder of {{amount}} pending for {{days}} days. Please remit at your earliest convenience. - {{businessName}}';
                        const msg = tpl
                          .replace(/\{\{customerName\}\}/g, party.name)
                          .replace(
                            /\{\{amount\}\}/g,
                            formatCurrency(activeBiz.currency, party.balance)
                          )
                          .replace(/\{\{days\}\}/g, String(daysElapsed || thresholdDays))
                          .replace(/\{\{businessName\}\}/g, activeBiz.name);
                        const waUrl = buildWhatsAppChatUrl(
                          party.phone || '',
                          msg,
                          activeBiz.country,
                          true
                        );
                        return (
                          <div
                            key={`rem-${party.id}`}
                            className="p-3 rounded-lg bg-indigo-50/50 border border-indigo-100 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">{party.name}</div>
                              <div className="text-slate-600 mt-0.5">
                                Balance:{' '}
                                <strong className="text-rose-600 font-mono-num">
                                  {formatCurrency(activeBiz.currency, party.balance)}
                                </strong>{' '}
                                · Reminder every {thresholdDays}d ({daysElapsed}d elapsed)
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                title="Copy Reminder Message"
                                onClick={() => navigator.clipboard.writeText(msg).catch(() => {})}
                                className="px-2 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-700 flex items-center gap-1 font-semibold cursor-pointer"
                              >
                                <Copy className="w-3 h-3" /> Copy
                              </button>
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center gap-1 font-bold"
                              >
                                <MessageCircle className="w-3 h-3" /> Send Reminder
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {lowStockAlerts.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-rose-600">
                        Low Stock Alerts ({lowStockAlerts.length})
                      </div>
                      {lowStockAlerts.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between py-2 border-b border-slate-100"
                        >
                          <div>
                            <div className="font-bold text-slate-900">{item.name}</div>
                            <div className="text-slate-500">
                              Low stock: {item.stock} {item.unit} left (min {item.minStock})
                            </div>
                          </div>
                          <span className="font-bold text-red-600">
                            {item.stock <= 0 ? 'Critical' : 'Low'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {expiryAlerts.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-amber-600">
                        Expiring Soon ({expiryAlerts.length})
                      </div>
                      {expiryAlerts.map((item) => (
                        <div
                          key={`exp-${item.id}`}
                          className="flex items-center justify-between py-2 border-b border-slate-100"
                        >
                          <div>
                            <div className="font-bold text-slate-900">{item.name}</div>
                            <div className="text-red-600">Expiry date: {item.expiry}</div>
                          </div>
                          <span className="font-bold text-amber-600">Expiring</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Staff User ID Login & Session Switcher Modal */}
      {staffLoginOpen && (
        <div className="no-print fixed inset-0 z-[92] bg-slate-900/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  Staff User ID &amp; Session Switcher
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setStaffLoginOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-1">
                <div className="text-[11px] font-bold text-emerald-900">
                  Active Operator:{' '}
                  {activeSessionUser
                    ? `${activeSessionUser.name} (${activeSessionUser.userId}) · ${activeSessionUser.roleName}`
                    : `Main Owner (${db.auth.username || firebaseUser?.email || 'Admin'})`}
                </div>
                <p className="text-[11px] text-emerald-800 leading-relaxed">
                  All Sales, Purchases, Payments, and Expenses saved under any Staff User ID are
                  stored directly inside your Main ID database &amp; cloud backup.
                </p>
              </div>

              {staffLoginError && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {staffLoginError}
                </div>
              )}

              {(activeBiz.syncedUsers || []).filter((u) => u.active !== false).length > 0 && (
                <div>
                  <div className="text-[11px] font-semibold text-slate-500 mb-1.5">
                    Configured Staff User IDs (tap to prefill)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(activeBiz.syncedUsers || [])
                      .filter((u) => u.active !== false)
                      .map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setStaffUserIdInput(u.userId);
                            setStaffLoginError('');
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 font-semibold cursor-pointer"
                        >
                          {u.name} ({u.userId})
                        </button>
                      ))}
                  </div>
                </div>
              )}

              <form onSubmit={handleStaffLoginSubmit} className="space-y-2.5">
                <div className="font-bold text-slate-800">Sign in with Staff User ID</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      User ID
                    </label>
                    <input
                      type="text"
                      required
                      value={staffUserIdInput}
                      onChange={(e) => setStaffUserIdInput(e.target.value)}
                      placeholder="e.g. ali01"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      value={staffPasswordInput}
                      onChange={(e) => setStaffPasswordInput(e.target.value)}
                      placeholder="••••"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg cursor-pointer"
                >
                  Switch to Staff User ID
                </button>
              </form>

              {activeSessionUser && (
                <form
                  onSubmit={handleSwitchBackToOwner}
                  className="pt-3 border-t border-slate-200 space-y-2"
                >
                  <div className="font-bold text-slate-800">Return to Main Owner Session</div>
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      required
                      value={ownerReturnPasswordInput}
                      onChange={(e) => setOwnerReturnPasswordInput(e.target.value)}
                      placeholder="Main Admin Password (default 1234)"
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      Unlock Owner
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      <ClearDataSecretModal
        open={clearDataModalOpen}
        scopeKey={workspaceScopeKey || activeBiz.id || 'default'}
        onClose={() => setClearDataModalOpen(false)}
        onExecuteClear={(resetAllCompanies) => executeClearAllData(resetAllCompanies)}
      />

      <OfflineIndicator />
    </>
  );
}
