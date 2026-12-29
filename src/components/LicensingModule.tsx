import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Ban,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  Phone,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Store,
  Tag,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  CustomerLicense,
  deleteCustomerLicense,
  deleteDemoByOwner,
  DemoTrialRecord,
  doPhonesMatch,
  getDemoExpiryInfo,
  getEffectiveLicenseAccountType,
  getLicenseExpiryInfo,
  isLicenseCurrentlyValid,
  isLicenseExpired,
  isMainLicense,
  isParentMainLicenseInvalid,
  isUserLicense,
  isValidInternationalPhone,
  LicenseAccountType,
  LicensePlan,
  LicenseStatus,
  LicensingSupportConfig,
  normalizeEmail,
  OWNER_ADMIN_EMAIL,
  saveCustomerLicense,
  saveSupportConfig,
  syncLinkedUsersParentLicense,
  updateDemoByOwner,
} from '../services/licenseService';
import {
  MarketCustomerAccountType,
  MarketCustomerRecord,
  MarketWholesaleStatus,
  deleteMarketCustomerByOwner,
  generateWholesaleId,
  saveMarketCustomerByOwner,
  subscribeAllMarketCustomers,
} from '../services/marketCustomerService';
import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  LayoutTemplate,
  Sparkles,
} from 'lucide-react';
import {
  buildLiveStoreUrl,
  DEFAULT_MARKET_PAGE_CONFIG,
  fetchFeaturedStoreForLoginPage,
  fetchMarketPageConfig,
  MarketPageConfig,
  MarketPageSlide,
  readCachedPublicStoreMeta,
  sanitizeStoreSlug,
  saveMarketPageConfig,
} from '../services/publicStoreService';
import { offsetDaysStr, todayStr } from '../data/store';
import { readAndCompressImageFile } from '../utils/imageCompress';
import { buildWhatsAppChatUrl } from '../utils/whatsapp';
import { SoftwareLogo } from './SoftwareLogo';
import { PWAInstallButton } from './PWAInstallPrompt';
import { PhoneInputWithCountryCode } from './PhoneInputWithCountryCode';

export type LoginIntentMode = 'customer' | 'demo' | 'owner';

/* =========================================================
   1. REGISTERED EMAIL SIGN-IN, DEMO & COMMERCIAL LICENSE GATE
   ========================================================= */
interface CloudLicenseGateProps {
  authLoading: boolean;
  firebaseUser: User | null;
  licenseLoading: boolean;
  customerLicense: CustomerLicense | null;
  userDemo: DemoTrialRecord | null;
  supportConfig: LicensingSupportConfig;
  authError: string;
  signingIn: boolean;
  loginIntent: LoginIntentMode;
  needsPhoneVerification?: boolean;
  onVerifyPhone?: (phone: string) => void;
  onSelectSignIn: (intent: LoginIntentMode) => void;
  onActivateDemoNow?: () => void;
  onSignOut: () => void;
  onRetryCheck: () => void;
  waitingForMainLink?: boolean;
}

export const CloudLicenseGate: React.FC<CloudLicenseGateProps> = ({
  authLoading,
  firebaseUser,
  licenseLoading,
  customerLicense,
  supportConfig,
  authError,
  signingIn,
  loginIntent,
  needsPhoneVerification = false,
  onVerifyPhone,
  onSelectSignIn,
  onSignOut,
  onRetryCheck,
  waitingForMainLink = false,
}) => {
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [copiedStoreUrl, setCopiedStoreUrl] = useState(false);
  const [verifyPhoneInput, setVerifyPhoneInput] = useState('');
  const [verifyPhoneError, setVerifyPhoneError] = useState('');
  const [featuredStore, setFeaturedStore] = useState<{ storeSlug: string; storeName: string }>(() => {
    const cached = readCachedPublicStoreMeta();
    return cached || { storeSlug: 'mybusiness', storeName: 'Online Store' };
  });
  const [showCustomSlugInput, setShowCustomSlugInput] = useState(false);
  const [customSlugInput, setCustomSlugInput] = useState('');

  useEffect(() => {
    let cancelled = false;
    void fetchFeaturedStoreForLoginPage()
      .then((res) => {
        if (!cancelled && res?.storeSlug) {
          setFeaturedStore({ storeSlug: res.storeSlug, storeName: res.storeName });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const liveStoreUrl = useMemo(
    () => buildLiveStoreUrl(featuredStore.storeSlug),
    [featuredStore.storeSlug]
  );

  const handleCopy = (val: string) => {
    navigator.clipboard.writeText(val).catch(() => {});
    setCopiedEmail(true);
    window.setTimeout(() => setCopiedEmail(false), 1600);
  };

  const handleCopyStoreUrl = () => {
    navigator.clipboard.writeText(liveStoreUrl).catch(() => {});
    setCopiedStoreUrl(true);
    window.setTimeout(() => setCopiedStoreUrl(false), 1600);
  };

  const handleOpenCustomStore = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeStoreSlug(customSlugInput);
    if (!cleaned) return;
    window.location.assign(buildLiveStoreUrl(cleaned));
  };

  if (authLoading || (firebaseUser && licenseLoading)) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#062118] via-[#0a2e22] to-[#041711] flex items-center justify-center p-5">
        <div className="bg-white rounded-2xl shadow-2xl border border-emerald-950/15 w-full max-w-sm p-8 text-center space-y-4">
          <SoftwareLogo variant="login" />
          <div className="flex items-center justify-center gap-2 text-xs font-semibold text-emerald-700 py-2">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Checking License &amp; Access...</span>
          </div>
        </div>
      </div>
    );
  }

  // Demo mode is permanently disabled — only Owner ID and registered licenses can log in.

  // Step 2 for registered customer emails: verify Email + Country Code + Mobile Number match
  if (firebaseUser && needsPhoneVerification && customerLicense) {
    const registeredPhone = (customerLicense.phone || '').trim();
    const hasRegisteredPhone = Boolean(registeredPhone);
    const licInfo = getLicenseExpiryInfo(customerLicense);

    const handlePhoneVerifySubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (!hasRegisteredPhone) {
        setVerifyPhoneError(
          'No mobile number is registered on this license yet. Please contact Admin to add your mobile number.'
        );
        return;
      }
      if (!isValidInternationalPhone(verifyPhoneInput)) {
        setVerifyPhoneError('Please select country code and enter your full registered mobile number.');
        return;
      }
      if (!doPhonesMatch(registeredPhone, verifyPhoneInput)) {
        setVerifyPhoneError(
          'Email aur Mobile Number match nahi huay! Login ki ijazat nahi hai. Sahi registered country code aur mobile number enter karein.'
        );
        return;
      }
      setVerifyPhoneError('');
      onVerifyPhone?.(verifyPhoneInput);
    };

    return (
      <div className="min-h-screen bg-gradient-to-br from-[#062118] via-[#0a2e22] to-[#041711] flex items-center justify-center p-5">
        <div className="bg-white rounded-2xl shadow-2xl border border-emerald-950/15 w-full max-w-md p-7 space-y-5">
          <SoftwareLogo variant="login" />

          <div className="rounded-xl p-4 border bg-emerald-50 border-emerald-200 text-emerald-950 flex items-start gap-3">
            <div className="p-2 rounded-lg bg-white shrink-0">
              <ShieldCheck className="w-5 h-5 text-emerald-700" />
            </div>
            <div className="space-y-1 min-w-0">
              <h2 className="text-sm font-bold">Verify Registered Mobile Number</h2>
              <p className="text-xs leading-relaxed text-emerald-900/85">
                Enter the exact country code and mobile number registered with this email to unlock your synced workspace.
              </p>
            </div>
          </div>

          <form onSubmit={handlePhoneVerifySubmit} className="space-y-3.5 text-xs">
            {verifyPhoneError && (
              <div className="px-3 py-2.5 rounded-xl bg-rose-50 border border-rose-200 font-semibold text-rose-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{verifyPhoneError}</span>
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-700 mb-1">Registered Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  readOnly
                  value={firebaseUser.email || customerLicense.email}
                  className="w-full pl-9 pr-3 py-2.5 border border-slate-200 bg-slate-50 text-slate-800 font-semibold rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Registered Mobile Number *
              </label>
              <PhoneInputWithCountryCode
                required
                disabled={!hasRegisteredPhone}
                value={verifyPhoneInput}
                onChange={(val) => {
                  setVerifyPhoneInput(val);
                  if (verifyPhoneError) setVerifyPhoneError('');
                }}
                placeholder="3001234567"
                selectClassName="py-2.5 rounded-xl"
                inputClassName="py-2.5 rounded-xl"
              />
              {!hasRegisteredPhone && (
                <p className="mt-1.5 text-[11px] font-semibold text-amber-700">
                  Admin has not registered a mobile number for this email yet.
                </p>
              )}
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-600">
                License Plan:{' '}
                <strong className="uppercase text-slate-900">{customerLicense.plan}</strong>
              </span>
              <span className="font-mono-num font-bold text-emerald-700">
                {licInfo.isLifetime ? 'Lifetime' : `${licInfo.daysLeft}d left`}
              </span>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onSignOut}
                className="px-3.5 py-2.5 border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" /> Switch Email
              </button>
              <button
                type="submit"
                disabled={!hasRegisteredPhone}
                className="flex-1 py-2.5 px-4 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] disabled:opacity-50 text-white font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                <KeyRound className="w-4 h-4" />
                <span>Verify &amp; Open Workspace</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Signed in with Google, but unregistered, expired, suspended, parent invalid, or awaiting Main ID link
  if (firebaseUser) {
    const email = firebaseUser.email || '';
    const suspended = customerLicense?.status === 'suspended';
    const expired = customerLicense ? isLicenseExpired(customerLicense) : false;
    const parentInvalid = isParentMainLicenseInvalid(customerLicense);
    const isUserId = isUserLicense(customerLicense);
    const wrongOwnerAttempt = loginIntent === 'owner';

    const whatsappDigits = supportConfig.supportWhatsApp.replace(/[^0-9]/g, '');
    const waText = encodeURIComponent(
      `Hello ${supportConfig.supportName}, please register & activate IDAI STORES 43 license for my email: ${email}`
    );

    const legacyMainBlocked = Boolean(customerLicense && !isUserId);
    const statusTitle = wrongOwnerAttempt
      ? 'Owner Access Restricted'
      : legacyMainBlocked
        ? 'Customer Main IDs Disabled'
        : suspended
          ? 'User ID Suspended'
          : expired
            ? 'User ID Time Limit Expired'
            : parentInvalid === 'suspended'
              ? 'Owner Business Suspended'
              : parentInvalid === 'expired'
                ? 'Owner Business Expired'
                : waitingForMainLink && customerLicense && isUserId
                  ? 'Waiting for Owner Staff Link'
                  : 'Email Not Registered';

    const statusMessage = wrongOwnerAttempt
      ? `Owner Portal can only be opened with the authorized Owner account (${OWNER_ADMIN_EMAIL}).`
      : legacyMainBlocked
        ? `Customer Main IDs and new businesses are disabled. Only Owner (${OWNER_ADMIN_EMAIL}) and linked User IDs can log in.`
        : suspended
          ? `Access for ${customerLicense?.businessName || email} has been suspended by the Owner.`
          : expired
            ? `Your registered User ID expired on ${customerLicense?.expiresAt}. Contact the Owner (${OWNER_ADMIN_EMAIL}) to extend your time limit.`
            : parentInvalid === 'suspended'
              ? `Your linked Owner business (${OWNER_ADMIN_EMAIL}) is currently suspended.`
              : parentInvalid === 'expired'
                ? `Your linked Owner business (${OWNER_ADMIN_EMAIL}) expired on ${customerLicense?.parentExpiresAt}.`
                : waitingForMainLink && customerLicense && isUserId
                  ? `Your User ID license is active under ${OWNER_ADMIN_EMAIL}${customerLicense.expiresAt ? ` (valid until ${customerLicense.expiresAt})` : ''}. Ask the Owner to add ${email} inside Staff Users / Sync settings.`
                  : `This Google email is not registered with an active User ID license. Only Owner (${OWNER_ADMIN_EMAIL}) and Owner-registered User IDs can log in.`;

    return (
      <div className="min-h-screen bg-gradient-to-br from-[#062118] via-[#0a2e22] to-[#041711] relative flex items-center justify-center p-5">
        {/* Subtle Owner Top-Right Button */}
        <button
          type="button"
          onClick={() => onSelectSignIn('owner')}
          title="Owner Access"
          className="absolute top-3 right-4 px-2.5 py-1 rounded-md text-[11px] font-medium text-emerald-200/35 hover:text-emerald-100 hover:bg-white/10 inline-flex items-center gap-1 transition-colors cursor-pointer"
        >
          <Shield className="w-3 h-3" />
          <span>Owner</span>
        </button>

        <div className="bg-white rounded-2xl shadow-2xl border border-emerald-950/15 w-full max-w-md p-7 space-y-5">
          <SoftwareLogo variant="login" />

          <div
            className={`rounded-xl p-4 border flex items-start gap-3 ${
              waitingForMainLink && customerLicense && isUserId
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="p-2 rounded-lg bg-white/80 shrink-0">
              {waitingForMainLink && customerLicense && isUserId ? (
                <Clock className="w-5 h-5 text-emerald-700" />
              ) : (
                <Lock className="w-5 h-5 text-rose-600" />
              )}
            </div>
            <div className="space-y-1 min-w-0">
              <h2 className="text-sm font-bold">{statusTitle}</h2>
              <p className="text-xs leading-relaxed opacity-90">{statusMessage}</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500">Signed-in Google Email</div>
              <div className="font-bold text-slate-900 truncate">{email}</div>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(email)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg font-semibold text-slate-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              {copiedEmail ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copy
                </>
              )}
            </button>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2.5 text-xs">
            <div className="font-bold text-emerald-950 flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-emerald-700" />
              <span>{supportConfig.supportName}</span>
            </div>
            <p className="text-slate-600 leading-relaxed">{supportConfig.pricingNote}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {whatsappDigits && (
                <a
                  href={`https://wa.me/${whatsappDigits}?text=${waText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-w-[140px] px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> Buy / Renew WhatsApp
                </a>
              )}
              <a
                href={`mailto:${supportConfig.supportEmail}?subject=${encodeURIComponent('MBS License Activation Request')}&body=${encodeURIComponent(`Please register and activate MBS (Multiple Business Software) license for email: ${email}`)}`}
                className="flex-1 min-w-[140px] px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Mail className="w-3.5 h-3.5 text-emerald-700" /> {supportConfig.supportEmail}
              </a>
            </div>
          </div>

          {/* Direct IDAI STORES 43 Online Store Access without login */}
          <div className="rounded-xl border border-[#6B8E3D]/30 bg-[#f6f8f1] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#2b3918] min-w-0">
                <ShoppingBag className="w-4 h-4 text-[#6B8E3D] shrink-0" />
                <span className="truncate">IDAI STORES 43 · Online Store</span>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wide text-[#5c7b33] bg-white border border-[#6B8E3D]/25 px-2 py-0.5 rounded-md shrink-0">
                No Login Needed
              </span>
            </div>
            <a
              href={liveStoreUrl}
              className="w-full py-2 px-3 bg-[#6B8E3D] hover:bg-[#5c7b33] text-white text-xs font-bold rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Visit Online Store Website</span>
              <ExternalLink className="w-3 h-3 opacity-80" />
            </a>
            <div className="flex items-center gap-1.5 bg-white border border-emerald-200/80 rounded-lg px-2.5 py-1.5 text-[11px]">
              <a
                href={liveStoreUrl}
                className="truncate flex-1 font-mono text-emerald-800 hover:underline"
                title={featuredStore.storeName}
              >
                Featured: {featuredStore.storeName}
              </a>
              <button
                type="button"
                onClick={handleCopyStoreUrl}
                title="Copy Store Link"
                className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedStoreUrl ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" /> Copy
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onRetryCheck}
              className="flex-1 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh Status
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="flex-1 py-2.5 bg-white border border-slate-300 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-700 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Switch Email
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Not signed in yet -> Clean MBS-style Login with Gmail + subtle Top-Right Owner button
  return (
    <div className="min-h-screen bg-white text-slate-900 relative flex flex-col items-center justify-center px-5 py-10">
      {/* Top-Right Owner Login Button */}
      <button
        type="button"
        disabled={signingIn}
        onClick={() => onSelectSignIn('owner')}
        title="Owner Login (Licenses & Updates)"
        className="absolute top-6 right-6 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
      >
        <Shield className="w-4 h-4 shrink-0" />
        <span>Owner</span>
      </button>

      <div className="w-full max-w-md flex flex-col items-center text-center space-y-6">
        <SoftwareLogo variant="login" />

        <div className="space-y-1.5">
          <h2 className="text-2xl font-bold text-slate-900">
            Sign in to your workspace
          </h2>
          <p className="text-sm text-slate-500 max-w-sm">
            Sign in with your registered Gmail account to sync across devices.
          </p>
        </div>

        {authError && (
          <div className="w-full px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-left text-xs font-semibold text-rose-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{authError}</span>
          </div>
        )}

        <button
          type="button"
          disabled={signingIn}
          onClick={() => onSelectSignIn('customer')}
          className="w-full py-3.5 px-6 bg-[#041f16] hover:bg-[#073123] disabled:opacity-60 text-white text-base font-bold rounded-2xl transition-colors flex items-center justify-center gap-2.5 shadow-lg shadow-emerald-950/15 cursor-pointer"
        >
          {signingIn && loginIntent === 'customer' ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
              <span>Checking Registered Gmail...</span>
            </>
          ) : (
            <>
              <KeyRound className="w-4 h-4 text-emerald-400" />
              <span>Login with Gmail</span>
              <span aria-hidden="true" className="opacity-80">&rarr;</span>
            </>
          )}
        </button>

        <PWAInstallButton variant="login" />
      </div>
    </div>
  );
};

/* =========================================================
   1B. FIRST-TIME BUSINESS ID SETUP (CUSTOMER & DEMO)
   ========================================================= */
interface BusinessIdSetupGateProps {
  firebaseUser: User;
  mode: 'customer' | 'demo';
  demoDays: number;
  businessIdPreview: string;
  lockPhone?: boolean;
  defaultValues?: {
    businessName?: string;
    ownerName?: string;
    phone?: string;
  };
  submitting: boolean;
  error: string;
  onSubmit: (data: { businessName: string; ownerName: string; phone: string }) => void;
  onSignOut: () => void;
}

export const BusinessIdSetupGate: React.FC<BusinessIdSetupGateProps> = ({
  firebaseUser,
  mode,
  demoDays,
  businessIdPreview,
  lockPhone = false,
  defaultValues,
  submitting,
  error,
  onSubmit,
  onSignOut,
}) => {
  const [businessName, setBusinessName] = useState(defaultValues?.businessName || '');
  const [ownerName, setOwnerName] = useState(
    defaultValues?.ownerName || firebaseUser.displayName || ''
  );
  const [phone, setPhone] = useState(defaultValues?.phone || '');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (defaultValues?.businessName && !businessName) {
      setBusinessName(defaultValues.businessName);
    }
    if (defaultValues?.ownerName && !ownerName) {
      setOwnerName(defaultValues.ownerName);
    }
    if (defaultValues?.phone && (lockPhone || !phone)) {
      setPhone(defaultValues.phone);
    }
  }, [defaultValues?.businessName, defaultValues?.ownerName, defaultValues?.phone, lockPhone]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanBiz = businessName.trim();
    const cleanOwner = ownerName.trim();
    const cleanPhone = (lockPhone && defaultValues?.phone ? defaultValues.phone : phone).trim();
    if (!cleanBiz) {
      setLocalError('Please enter your Business Name.');
      return;
    }
    if (!cleanOwner) {
      setLocalError('Please enter Owner Name.');
      return;
    }
    if (!isValidInternationalPhone(cleanPhone)) {
      setLocalError('Please select country code and enter a valid Mobile Number.');
      return;
    }
    setLocalError('');
    onSubmit({ businessName: cleanBiz, ownerName: cleanOwner, phone: cleanPhone });
  };

  const displayErr = localError || error;

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#062118] via-[#0a2e22] to-[#041711] flex items-center justify-center p-5">
      <div className="bg-white rounded-2xl shadow-2xl border border-emerald-950/15 w-full max-w-md p-7 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <SoftwareLogo variant="login" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded-md font-bold text-[11px] ${
                mode === 'demo'
                  ? 'bg-indigo-100 text-indigo-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {mode === 'demo' ? `${demoDays}-Day Free Demo` : 'Licensed Customer'}
            </span>
            <span className="font-semibold text-slate-700">Create Business ID</span>
          </div>
          <span className="font-mono-num font-bold text-slate-900 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
            ID: {businessIdPreview}
          </span>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-3.5 text-xs">
          {displayErr && (
            <div className="px-3 py-2.5 rounded-xl bg-rose-50 border border-rose-200 font-semibold text-rose-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{displayErr}</span>
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1">Business Name *</label>
            <div className="relative">
              <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                maxLength={160}
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g. Al-Madina Super Store"
                className="w-full pl-9 pr-3 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Owner Name *</label>
            <div className="relative">
              <UserCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                maxLength={120}
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="e.g. Muhammad Ali"
                className="w-full pl-9 pr-3 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-bold text-slate-700">Mobile Number *</label>
              {lockPhone && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500">
                  <Lock className="w-3 h-3" /> Locked
                </span>
              )}
            </div>
            <PhoneInputWithCountryCode
              required
              disabled={lockPhone}
              value={phone}
              onChange={setPhone}
              placeholder="3001234567"
              selectClassName="py-2.5 rounded-xl"
              inputClassName="py-2.5 rounded-xl"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              {lockPhone
                ? 'Registered mobile number is locked permanently and cannot be changed.'
                : 'Select country code and enter your mobile number (cannot be changed later).'}
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-bold text-slate-700">Email Address</label>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" /> Google Verified
              </span>
            </div>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                readOnly
                value={firebaseUser.email || ''}
                className="w-full pl-9 pr-3 py-2.5 border border-slate-200 bg-slate-50 text-slate-700 font-semibold rounded-xl"
              />
            </div>
          </div>

          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-[11px] text-emerald-900 leading-relaxed">
            Your workspace starts <strong>100% from Zero</strong> (0 items, 0 bills, 0 bank accounts). Every future login with this email opens your own Business ID automatically.
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onSignOut}
              className="px-3.5 py-2.5 border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Switch Email
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-2.5 px-4 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] disabled:opacity-60 text-white font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              {submitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Creating ID...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" /> Create Business ID &amp; Start
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* =========================================================
   2. OWNER SUPER-ADMIN CUSTOMER & DEMO LICENSE MANAGER
   ========================================================= */
export type OwnerPortalTab =
  | 'licenses'
  | 'demos'
  | 'market_customers'
  | 'market_banners';

interface OwnerLicenseManagerProps {
  adminEmail: string;
  licenses: CustomerLicense[];
  demos: DemoTrialRecord[];
  supportConfig: LicensingSupportConfig;
  initialTab?: OwnerPortalTab;
  onClose?: () => void;
}

export const OwnerLicenseManager: React.FC<OwnerLicenseManagerProps> = ({
  adminEmail,
  licenses,
  demos,
  supportConfig,
  initialTab,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<OwnerPortalTab>(initialTab || 'licenses');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'main' | 'user' | 'active' | 'expiring' | 'expired' | 'suspended'
  >('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingLic, setEditingLic] = useState<CustomerLicense | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [confirmDeleteDemoUid, setConfirmDeleteDemoUid] = useState('');
  const [saving, setSaving] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  // Market Customers & Wholesale Registry
  const [marketCustomers, setMarketCustomers] = useState<MarketCustomerRecord[]>([]);
  const [marketCustFilter, setMarketCustFilter] = useState<
    'all' | 'pending' | 'approved' | 'wholesale' | 'retail'
  >('all');
  const [confirmDeleteCustId, setConfirmDeleteCustId] = useState('');
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [editingCust, setEditingCust] = useState<MarketCustomerRecord | null>(null);
  const [cEmail, setCEmail] = useState('');
  const [cName, setCName] = useState('');
  const [cMobile, setCMobile] = useState('');
  const [cAccountType, setCAccountType] = useState<MarketCustomerAccountType>('wholesale');
  const [cWholesaleId, setCWholesaleId] = useState('');
  const [cWholesaleStatus, setCWholesaleStatus] = useState<MarketWholesaleStatus>('approved');
  const [cDiscountPct, setCDiscountPct] = useState('10');
  const [cShopName, setCShopName] = useState('');
  const [cCity, setCCity] = useState('');
  const [cAddress, setCAddress] = useState('');
  const [cNotes, setCNotes] = useState('');
  const [savingCust, setSavingCust] = useState(false);
  const [custErr, setCustErr] = useState('');

  // Form fields
  const [fEmail, setFEmail] = useState('');
  const [fName, setFName] = useState('');
  const [fBizName, setFBizName] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fPlan, setFPlan] = useState<LicensePlan>('pro');
  const [fStatus, setFStatus] = useState<LicenseStatus>('active');
  const [fExpiresAt, setFExpiresAt] = useState(() => offsetDaysStr(365));
  const [fMaxDevices, setFMaxDevices] = useState('3');
  const [fNotes, setFNotes] = useState('');
  const [fAccountType, setFAccountType] = useState<LicenseAccountType>('user');
  const [fParentMainEmail, setFParentMainEmail] = useState(OWNER_ADMIN_EMAIL);
  const [fRoleLabel, setFRoleLabel] = useState('');

  // Support Config Editor
  const [supName, setSupName] = useState(supportConfig.supportName);
  const [supWa, setSupWa] = useState(supportConfig.supportWhatsApp);
  const [supEmail, setSupEmail] = useState(supportConfig.supportEmail);
  const [supNote, setSupNote] = useState(supportConfig.pricingNote);
  const [supDemoDays, setSupDemoDays] = useState(String(supportConfig.demoDurationDays || 7));
  const [savingSup, setSavingSup] = useState(false);

  // Market Main Page & Slider Editor
  const [marketCfg, setMarketCfg] = useState<MarketPageConfig>(DEFAULT_MARKET_PAGE_CONFIG);
  const [savingMarket, setSavingMarket] = useState(false);

  useEffect(() => {
    setSupName(supportConfig.supportName);
    setSupWa(supportConfig.supportWhatsApp);
    setSupEmail(supportConfig.supportEmail);
    setSupNote(supportConfig.pricingNote);
    setSupDemoDays(String(supportConfig.demoDurationDays || 7));
  }, [supportConfig]);

  useEffect(() => {
    let cancelled = false;
    void fetchMarketPageConfig().then((cfg) => {
      if (!cancelled) setMarketCfg(cfg);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const unsub = subscribeAllMarketCustomers(
      (list) => setMarketCustomers(list),
      (err) => {
        setToastMsg(err.message);
        window.setTimeout(() => setToastMsg(''), 3000);
      }
    );
    return () => unsub();
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 2600);
  };

  const today = todayStr();
  const soonCutoff = offsetDaysStr(30);

  const mainIdLicenses = useMemo(
    () => licenses.filter((l) => isMainLicense(l)),
    [licenses]
  );

  const metrics = useMemo(() => {
    let activeCount = 0;
    let expiringCount = 0;
    let blockedCount = 0;
    let mainCount = 0;
    let userCount = 0;
    licenses.forEach((l) => {
      if (isUserLicense(l)) userCount += 1;
      else mainCount += 1;
      if (isLicenseCurrentlyValid(l)) {
        activeCount += 1;
        if (l.plan !== 'lifetime' && l.expiresAt && l.expiresAt <= soonCutoff) {
          expiringCount += 1;
        }
      } else {
        blockedCount += 1;
      }
    });
    return { total: licenses.length, mainCount, userCount, activeCount, expiringCount, blockedCount };
  }, [licenses, soonCutoff]);

  const filteredLicenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return licenses.filter((l) => {
      const expired = isLicenseExpired(l);
      const valid = isLicenseCurrentlyValid(l);
      const parentInvalid = isParentMainLicenseInvalid(l);
      if (statusFilter === 'main' && !isMainLicense(l)) return false;
      if (statusFilter === 'user' && !isUserLicense(l)) return false;
      if (statusFilter === 'active' && !valid) return false;
      if (
        statusFilter === 'expiring' &&
        !(valid && l.plan !== 'lifetime' && l.expiresAt && l.expiresAt <= soonCutoff)
      ) {
        return false;
      }
      if (
        statusFilter === 'expired' &&
        !(l.status === 'active' && (expired || parentInvalid === 'expired'))
      ) {
        return false;
      }
      if (
        statusFilter === 'suspended' &&
        !(l.status === 'suspended' || parentInvalid === 'suspended')
      ) {
        return false;
      }

      if (!q) return true;
      return (
        l.email.toLowerCase().includes(q) ||
        l.customerName.toLowerCase().includes(q) ||
        l.businessName.toLowerCase().includes(q) ||
        (l.parentMainEmail || '').toLowerCase().includes(q) ||
        (l.roleLabel || '').toLowerCase().includes(q) ||
        (l.phone || '').toLowerCase().includes(q)
      );
    });
  }, [licenses, search, statusFilter, soonCutoff]);

  const filteredDemos = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return demos;
    return demos.filter(
      (d) =>
        d.email.toLowerCase().includes(q) ||
        (d.displayName || '').toLowerCase().includes(q) ||
        (d.ownerName || '').toLowerCase().includes(q) ||
        (d.businessName || '').toLowerCase().includes(q) ||
        (d.businessId || '').toLowerCase().includes(q) ||
        (d.phone || '').toLowerCase().includes(q)
    );
  }, [demos, search]);

  const marketMetrics = useMemo(() => {
    let approvedWholesaleCount = 0;
    let pendingWholesaleCount = 0;
    let retailCount = 0;
    marketCustomers.forEach((c) => {
      if (c.accountType === 'wholesale') {
        if (c.wholesaleStatus === 'approved') approvedWholesaleCount += 1;
        else if (c.wholesaleStatus === 'pending') pendingWholesaleCount += 1;
      } else {
        retailCount += 1;
      }
    });
    return {
      totalMarket: marketCustomers.length,
      approvedWholesaleCount,
      pendingWholesaleCount,
      retailCount,
    };
  }, [marketCustomers]);

  const filteredMarketCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return marketCustomers.filter((c) => {
      if (marketCustFilter === 'pending' && !(c.accountType === 'wholesale' && c.wholesaleStatus === 'pending')) {
        return false;
      }
      if (marketCustFilter === 'approved' && !(c.accountType === 'wholesale' && c.wholesaleStatus === 'approved')) {
        return false;
      }
      if (marketCustFilter === 'wholesale' && c.accountType !== 'wholesale') {
        return false;
      }
      if (marketCustFilter === 'retail' && c.accountType !== 'retail') {
        return false;
      }
      if (!q) return true;
      return (
        c.email.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        (c.wholesaleId || '').toLowerCase().includes(q) ||
        (c.shopName || '').toLowerCase().includes(q) ||
        (c.city || '').toLowerCase().includes(q)
      );
    });
  }, [marketCustomers, marketCustFilter, search]);

  const openAddModal = (prefill?: {
    email?: string;
    name?: string;
    businessName?: string;
    phone?: string;
    accountType?: LicenseAccountType;
    parentMainEmail?: string;
  }) => {
    setEditingLic(null);
    setFEmail(prefill?.email || '');
    setFName(prefill?.name || '');
    setFBizName(prefill?.businessName || '');
    setFPhone(prefill?.phone || '');
    setFPlan('starter');
    setFStatus('active');
    setFExpiresAt(offsetDaysStr(30));
    setFMaxDevices('1');
    setFNotes('');
    setFAccountType('user');
    setFParentMainEmail(OWNER_ADMIN_EMAIL);
    setFRoleLabel('');
    setErrMsg('');
    setFormOpen(true);
  };

  const openEditModal = (lic: CustomerLicense) => {
    setEditingLic(lic);
    setFEmail(lic.email);
    setFName(lic.customerName);
    setFBizName(lic.businessName);
    setFPhone(lic.phone || '');
    setFPlan(lic.plan);
    setFStatus(lic.status);
    setFExpiresAt(lic.expiresAt || '');
    setFMaxDevices(String(lic.maxDevices || 1));
    setFNotes(lic.notes || '');
    setFAccountType('user');
    setFParentMainEmail(OWNER_ADMIN_EMAIL);
    setFRoleLabel(lic.roleLabel || '');
    setErrMsg('');
    setFormOpen(true);
  };

  const handleSaveLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = fEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrMsg('Please enter a valid Google email address.');
      return;
    }
    if (!fName.trim()) {
      setErrMsg('User name is required.');
      return;
    }
    if (cleanEmail === OWNER_ADMIN_EMAIL) {
      setErrMsg(`Owner email (${OWNER_ADMIN_EMAIL}) cannot be registered as a staff User ID.`);
      return;
    }
    if (fPlan !== 'lifetime' && !fExpiresAt.trim()) {
      setErrMsg('Please set an expiry date (time limit) for this User ID.');
      return;
    }
    const existingLockedPhone = (editingLic?.phone || '').trim();
    const effectivePhone = existingLockedPhone || fPhone.trim();
    if (!isValidInternationalPhone(effectivePhone)) {
      setErrMsg('Mobile number with country code is required (e.g. +92 3001234567).');
      return;
    }

    const resolvedExpiresAt = fPlan === 'lifetime' ? '' : fExpiresAt.trim() || offsetDaysStr(30);

    setSaving(true);
    setErrMsg('');
    try {
      await saveCustomerLicense(
        {
          id: editingLic?.id,
          email: cleanEmail,
          customerName: fName,
          businessName: fBizName || 'IDAI STORES 43',
          phone: effectivePhone,
          plan: fPlan,
          status: fStatus,
          expiresAt: resolvedExpiresAt,
          maxDevices: Number(fMaxDevices) || 1,
          notes: fNotes,
          accountType: 'user',
          parentMainEmail: OWNER_ADMIN_EMAIL,
          roleLabel: fRoleLabel,
          parentStatus: 'active',
          parentExpiresAt: '',
        },
        adminEmail
      );
      setFormOpen(false);
      showToast(
        editingLic
          ? `Updated User ID for ${cleanEmail}`
          : `Registered User ID ${cleanEmail}`
      );
    } catch (error) {
      setErrMsg(error instanceof Error ? error.message : 'Failed to save license.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (lic: CustomerLicense) => {
    const nextStatus: LicenseStatus = lic.status === 'active' ? 'suspended' : 'active';
    try {
      await saveCustomerLicense(
        {
          id: lic.id,
          email: lic.email,
          customerName: lic.customerName,
          businessName: lic.businessName,
          phone: lic.phone,
          plan: lic.plan,
          status: nextStatus,
          expiresAt: lic.expiresAt,
          maxDevices: lic.maxDevices,
          notes: lic.notes,
          accountType: getEffectiveLicenseAccountType(lic),
          parentMainEmail: lic.parentMainEmail,
          roleLabel: lic.roleLabel,
          parentStatus: lic.parentStatus,
          parentExpiresAt: lic.parentExpiresAt,
        },
        adminEmail
      );
      if (isMainLicense(lic)) {
        await syncLinkedUsersParentLicense(
          { email: lic.email, status: nextStatus, plan: lic.plan, expiresAt: lic.expiresAt },
          licenses,
          adminEmail
        );
      }
      showToast(`${lic.email} is now ${nextStatus.toUpperCase()}`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to update status.');
    }
  };

  const handleExtendDays = async (lic: CustomerLicense, days: number) => {
    const base =
      lic.expiresAt && lic.expiresAt >= today
        ? new Date(`${lic.expiresAt}T00:00:00`)
        : new Date(`${today}T00:00:00`);
    base.setDate(base.getDate() + days);
    const nextExp = base.toISOString().split('T')[0];
    const nextPlan = lic.plan === 'lifetime' ? 'pro' : lic.plan;

    try {
      await saveCustomerLicense(
        {
          id: lic.id,
          email: lic.email,
          customerName: lic.customerName,
          businessName: lic.businessName,
          phone: lic.phone,
          plan: nextPlan,
          status: 'active',
          expiresAt: nextExp,
          maxDevices: lic.maxDevices,
          notes: lic.notes,
          accountType: getEffectiveLicenseAccountType(lic),
          parentMainEmail: lic.parentMainEmail,
          roleLabel: lic.roleLabel,
          parentStatus: lic.parentStatus,
          parentExpiresAt: lic.parentExpiresAt,
        },
        adminEmail
      );
      if (isMainLicense(lic)) {
        await syncLinkedUsersParentLicense(
          { email: lic.email, status: 'active', plan: nextPlan, expiresAt: nextExp },
          licenses,
          adminEmail
        );
      }
      showToast(`Extended ${lic.email} until ${nextExp}`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to extend expiry.');
    }
  };

  const handleDelete = async (lic: CustomerLicense) => {
    try {
      await deleteCustomerLicense(lic.id);
      if (isMainLicense(lic)) {
        await syncLinkedUsersParentLicense(
          { email: lic.email, status: 'suspended', plan: lic.plan, expiresAt: lic.expiresAt },
          licenses,
          adminEmail
        );
      }
      setConfirmDeleteId('');
      showToast(`Removed license for ${lic.email}`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to delete license.');
    }
  };

  const handleSaveSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSup(true);
    try {
      await saveSupportConfig({
        supportName: supName,
        supportWhatsApp: supWa,
        supportEmail: supEmail || OWNER_ADMIN_EMAIL,
        pricingNote: supNote,
        demoDurationDays: Number(supDemoDays) || 7,
      });
      showToast('Seller contact & demo duration updated.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to save support details.');
    } finally {
      setSavingSup(false);
    }
  };

  const openAddMarketCustModal = (defaultType: MarketCustomerAccountType = 'wholesale') => {
    setEditingCust(null);
    setCEmail('');
    setCName('');
    setCMobile('');
    setCAccountType(defaultType);
    setCWholesaleId(defaultType === 'wholesale' ? generateWholesaleId() : '');
    setCWholesaleStatus(defaultType === 'wholesale' ? 'approved' : 'none');
    setCDiscountPct(defaultType === 'wholesale' ? '10' : '0');
    setCShopName('');
    setCCity('');
    setCAddress('');
    setCNotes('');
    setCustErr('');
    setCustModalOpen(true);
  };

  const openEditMarketCustModal = (cust: MarketCustomerRecord) => {
    setEditingCust(cust);
    setCEmail(cust.email);
    setCName(cust.name);
    setCMobile(cust.mobile);
    setCAccountType(cust.accountType);
    setCWholesaleId(
      cust.wholesaleId || (cust.accountType === 'wholesale' ? generateWholesaleId(cust.email) : '')
    );
    setCWholesaleStatus(
      cust.accountType === 'wholesale'
        ? cust.wholesaleStatus === 'none'
          ? 'approved'
          : cust.wholesaleStatus
        : 'none'
    );
    setCDiscountPct(String(cust.wholesaleDiscountPct || 0));
    setCShopName(cust.shopName || '');
    setCCity(cust.city || '');
    setCAddress(cust.address || '');
    setCNotes(cust.notes || '');
    setCustErr('');
    setCustModalOpen(true);
  };

  const handleSaveMarketCust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCust) return;
    setSavingCust(true);
    setCustErr('');
    try {
      const nextWhsId =
        cAccountType === 'wholesale'
          ? cWholesaleId.trim() || generateWholesaleId(cEmail)
          : cWholesaleId.trim();
      await saveMarketCustomerByOwner({
        customerId: editingCust?.customerId,
        uid: editingCust?.uid,
        email: cEmail,
        name: cName,
        mobile: cMobile,
        accountType: cAccountType,
        wholesaleId: nextWhsId,
        wholesaleStatus: cAccountType === 'wholesale' ? cWholesaleStatus : 'none',
        wholesaleDiscountPct: Number(cDiscountPct) || 0,
        shopName: cShopName,
        city: cCity,
        address: cAddress,
        notes: cNotes,
      });
      setCustModalOpen(false);
      showToast(
        editingCust
          ? `Updated ${cName} (${cAccountType === 'wholesale' ? nextWhsId : 'Retail'})`
          : `Saved Market Customer ${cEmail}`
      );
    } catch (error) {
      setCustErr(error instanceof Error ? error.message : 'Failed to save customer.');
    } finally {
      setSavingCust(false);
    }
  };

  const handleQuickApproveWholesale = async (cust: MarketCustomerRecord) => {
    const nextId = cust.wholesaleId || generateWholesaleId(cust.email);
    const nextDiscount = cust.wholesaleDiscountPct > 0 ? cust.wholesaleDiscountPct : 10;
    try {
      await saveMarketCustomerByOwner({
        customerId: cust.customerId,
        uid: cust.uid,
        email: cust.email,
        name: cust.name,
        mobile: cust.mobile,
        accountType: 'wholesale',
        wholesaleId: nextId,
        wholesaleStatus: 'approved',
        wholesaleDiscountPct: nextDiscount,
        shopName: cust.shopName,
        city: cust.city,
        address: cust.address,
        notes: cust.notes,
      });
      showToast(`Approved Wholesale ID ${nextId} (${nextDiscount}% extra rate discount)`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to approve wholesale.');
    }
  };

  const handleToggleWholesaleSuspend = async (cust: MarketCustomerRecord) => {
    const nextStatus: MarketWholesaleStatus =
      cust.wholesaleStatus === 'approved' ? 'suspended' : 'approved';
    try {
      await saveMarketCustomerByOwner({
        customerId: cust.customerId,
        uid: cust.uid,
        email: cust.email,
        name: cust.name,
        mobile: cust.mobile,
        accountType: 'wholesale',
        wholesaleId: cust.wholesaleId || generateWholesaleId(cust.email),
        wholesaleStatus: nextStatus,
        wholesaleDiscountPct: cust.wholesaleDiscountPct,
        shopName: cust.shopName,
        city: cust.city,
        address: cust.address,
        notes: cust.notes,
      });
      showToast(`${cust.name} wholesale status: ${nextStatus.toUpperCase()}`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to update status.');
    }
  };

  const handleDeleteMarketCust = async (cust: MarketCustomerRecord) => {
    try {
      await deleteMarketCustomerByOwner(cust.customerId);
      setConfirmDeleteCustId('');
      showToast(`Removed market customer ${cust.email}`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to delete customer.');
    }
  };

  return (
    <div className="space-y-4">
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-[110] bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">
              Owner Admin Portal — Registered User IDs
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Single Business Owner:{' '}
            <span className="font-mono-num font-semibold text-slate-700">{OWNER_ADMIN_EMAIL}</span>.
            Only Owner-registered <strong>User IDs</strong> can log in under this single online
            business. Customer Main IDs and new businesses are disabled.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openAddModal({ accountType: 'user' })}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5" /> + User ID
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-indigo-200 rounded-xl p-4">
          <div className="text-xs text-indigo-700 flex items-center gap-1.5 font-medium">
            <UserCheck className="w-3.5 h-3.5" /> Total User IDs
          </div>
          <div className="text-2xl font-bold text-indigo-700 font-mono-num mt-1">
            {metrics.total}
          </div>
        </div>
        <div className="bg-white border border-emerald-200 rounded-xl p-4">
          <div className="text-xs text-emerald-700 flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" /> Active
          </div>
          <div className="text-2xl font-bold text-emerald-700 font-mono-num mt-1">
            {metrics.activeCount}
          </div>
        </div>
        <div className="bg-white border border-amber-200 rounded-xl p-4">
          <div className="text-xs text-amber-700 flex items-center gap-1.5 font-medium">
            <Calendar className="w-3.5 h-3.5" /> Expiring in 30d
          </div>
          <div className="text-2xl font-bold text-amber-700 font-mono-num mt-1">
            {metrics.expiringCount}
          </div>
        </div>
        <div className="bg-white border border-rose-200 rounded-xl p-4">
          <div className="text-xs text-rose-700 flex items-center gap-1.5 font-medium">
            <Ban className="w-3.5 h-3.5" /> Blocked / Expired
          </div>
          <div className="text-2xl font-bold text-rose-700 font-mono-num mt-1">
            {metrics.blockedCount}
          </div>
        </div>
      </div>

      {/* Note: Wholesale & Reseller User ID Record has moved to the Online Store page */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-3.5 py-1.5 rounded-lg font-bold bg-[#6A8D39] text-white">
              Registered Accounts ({licenses.length})
            </span>
            <span className="text-[11px] text-slate-500">
              Wholesale &amp; Reseller IDs are now managed inside the <strong>Online Store</strong> page.
            </span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search email or phone..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#6A8D39]"
            />
          </div>
        </div>

        {activeTab === 'licenses' ? (
          <>
            <div className="px-5 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  { id: 'all', label: 'All User IDs' },
                  { id: 'active', label: 'Active' },
                  { id: 'expiring', label: 'Expiring Soon' },
                  { id: 'expired', label: 'Expired' },
                  { id: 'suspended', label: 'Suspended' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1 rounded-md font-semibold border cursor-pointer transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4 text-left font-semibold">Name &amp; Shop</th>
                    <th className="py-2.5 px-4 text-left font-semibold">ID Type &amp; Parent</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Registered Email</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Plan / Devices</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Time Limit / Expiry</th>
                    <th className="py-2.5 px-4 text-center font-semibold">Status</th>
                    <th className="py-2.5 px-4 text-center font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLicenses.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        No registered User IDs match this filter. Click <strong>+ User ID</strong> to
                        authorize a staff Google account under <strong>{OWNER_ADMIN_EMAIL}</strong>.
                      </td>
                    </tr>
                  ) : (
                    filteredLicenses.map((lic) => {
                      const expired = isLicenseExpired(lic);
                      const isSuspended = lic.status === 'suspended';
                      const isUserId = isUserLicense(lic);
                      const parentInvalid = isParentMainLicenseInvalid(lic);
                      return (
                        <tr key={lic.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{lic.customerName}</div>
                            <div className="text-[11px] text-slate-500">
                              {lic.businessName || (isUserId ? 'Linked Staff User' : 'Clean Start Workspace')}
                              {lic.phone ? ` · ${lic.phone}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            {isUserId ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold text-[10px]">
                                  <UserCheck className="w-3 h-3" />
                                  User ID{lic.roleLabel ? ` · ${lic.roleLabel}` : ''}
                                </span>
                                <div className="text-[10px] font-mono-num text-slate-500 truncate max-w-[180px]">
                                  ↳ {lic.parentMainEmail || 'No parent set'}
                                </div>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[10px]">
                                <Building2 className="w-3 h-3" /> Main ID
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono-num font-semibold text-slate-800">
                            {lic.email}
                          </td>
                          <td className="py-3 px-4">
                            <span className="uppercase font-bold text-indigo-700">{lic.plan}</span>
                            <span className="text-slate-400 ml-1.5 font-mono-num">
                              ({lic.maxDevices} dev)
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono-num text-slate-700">
                            {(() => {
                              const info = getLicenseExpiryInfo(lic);
                              if (info.isLifetime) {
                                return <span className="font-bold text-emerald-700">Lifetime</span>;
                              }
                              return (
                                <div>
                                  <div>{lic.expiresAt}</div>
                                  {!expired && !isSuspended && !parentInvalid && (
                                    <div
                                      className={`text-[10px] font-bold ${
                                        info.daysLeft <= 7
                                          ? 'text-rose-600'
                                          : info.daysLeft <= 30
                                            ? 'text-amber-700'
                                            : 'text-emerald-700'
                                      }`}
                                    >
                                      {info.daysLeft}d left
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {isSuspended ? (
                              <span className="px-2.5 py-0.5 rounded-md bg-rose-100 text-rose-700 font-bold text-[11px]">
                                Suspended
                              </span>
                            ) : expired ? (
                              <span className="px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold text-[11px]">
                                Expired
                              </span>
                            ) : parentInvalid === 'suspended' ? (
                              <span className="px-2.5 py-0.5 rounded-md bg-rose-100 text-rose-700 font-bold text-[11px]">
                                Parent Paused
                              </span>
                            ) : parentInvalid === 'expired' ? (
                              <span className="px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold text-[11px]">
                                Parent Expired
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 font-bold text-[11px]">
                                Active
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {confirmDeleteId === lic.id ? (
                              <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleDelete(lic)}
                                  className="px-2 py-0.5 bg-rose-600 text-white rounded text-[11px] font-bold cursor-pointer"
                                >
                                  Del
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId('')}
                                  className="px-2 py-0.5 bg-white border border-slate-200 rounded text-[11px] cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(lic)}
                                  title="Edit User ID"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleStatus(lic)}
                                  title={isSuspended ? 'Activate License' : 'Suspend License'}
                                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                    isSuspended
                                      ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                      : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                                  }`}
                                >
                                  {isSuspended ? 'Activate' : 'Suspend'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleExtendDays(lic, isUserId ? 30 : 365)}
                                  title={isUserId ? 'Extend +30 Days' : 'Extend +1 Year'}
                                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                                >
                                  {isUserId ? '+30d' : '+1 Yr'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(lic.id)}
                                  title="Delete License"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>

      {/* Add / Edit License Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-[120] bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveLicense}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingLic ? 'Edit User ID License' : 'Register User ID (Staff)'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3.5 text-xs">
              {errMsg && (
                <div className="px-3 py-2 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-semibold">
                  {errMsg}
                </div>
              )}

              {/* Locked Single-Business Owner Link */}
              <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-indigo-950">
                    <UserCheck className="w-3.5 h-3.5 text-indigo-700" />
                    User ID (Single Online Business)
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white border border-indigo-200 text-[10px] font-mono-num font-bold text-indigo-800">
                    {OWNER_ADMIN_EMAIL}
                  </span>
                </div>
                <p className="text-[10px] text-indigo-900/80">
                  Linked directly to Owner ID ({OWNER_ADMIN_EMAIL}). Separate Main IDs and new
                  businesses are disabled.
                </p>
                <div>
                  <label className="block font-bold text-indigo-950 mb-1">
                    Role Label (Optional)
                  </label>
                  <input
                    type="text"
                    value={fRoleLabel}
                    onChange={(e) => setFRoleLabel(e.target.value)}
                    placeholder="e.g. Salesman, Cashier, Manager"
                    className="w-full px-3 py-2 border border-indigo-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  User Google Email *
                </label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editingLic)}
                  value={fEmail}
                  onChange={(e) => setFEmail(e.target.value)}
                  placeholder="staff@gmail.com"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    User Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={fName}
                    onChange={(e) => setFName(e.target.value)}
                    placeholder="e.g. Muhammad Ali"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">Mobile Number / WhatsApp *</label>
                    {Boolean(editingLic?.phone?.trim()) && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500">
                        <Lock className="w-3 h-3" /> Locked (Cannot Change)
                      </span>
                    )}
                  </div>
                  <PhoneInputWithCountryCode
                    required
                    disabled={Boolean(editingLic?.phone?.trim())}
                    value={fPhone}
                    onChange={setFPhone}
                    placeholder="3001234567"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    {editingLic?.phone?.trim()
                      ? 'This mobile number is permanently locked for login verification.'
                      : 'Required for login verification. Select country code first — cannot be changed later.'}
                  </p>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Business / Shop Name</label>
                <input
                  type="text"
                  value={fBizName}
                  onChange={(e) => setFBizName(e.target.value)}
                  placeholder="e.g. Al-Madina Traders"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Plan</label>
                  <select
                    value={fPlan}
                    onChange={(e) => setFPlan(e.target.value as LicensePlan)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="starter">Starter</option>
                    <option value="pro">Pro</option>
                    <option value="enterprise">Enterprise</option>
                    <option value="lifetime">Lifetime</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Status</label>
                  <select
                    value={fStatus}
                    onChange={(e) => setFStatus(e.target.value as LicenseStatus)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Max Devices</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={fMaxDevices}
                    onChange={(e) => setFMaxDevices(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              {fPlan !== 'lifetime' && (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                    <label className="font-bold text-slate-700">
                      {fAccountType === 'user' ? 'User Time Limit (Expiry Date) *' : 'Expiry Date *'}
                    </label>
                    <div className="flex flex-wrap items-center gap-1">
                      {[
                        { label: '7d', days: 7 },
                        { label: '30d', days: 30 },
                        { label: '90d', days: 90 },
                        { label: '1 Yr', days: 365 },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setFExpiresAt(offsetDaysStr(p.days))}
                          className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 rounded text-[10px] font-bold text-slate-700 cursor-pointer"
                        >
                          +{p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="date"
                    required
                    value={fExpiresAt}
                    onChange={(e) => setFExpiresAt(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={fNotes}
                  onChange={(e) => setFNotes(e.target.value)}
                  placeholder="Invoice # / payment received / terms"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 border border-slate-300 bg-white rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white rounded-lg text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingLic ? 'Update License' : 'Save & Activate'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Market Customer & Wholesale ID Modal */}
      {custModalOpen && (
        <div className="fixed inset-0 z-[120] bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveMarketCust}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingCust
                  ? 'Manage Market Customer & Wholesale ID'
                  : 'Pre-Register Wholesale / Market Customer'}
              </h3>
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3.5 text-xs">
              {custErr && (
                <div className="px-3 py-2 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-semibold">
                  {custErr}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Google Email *</label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editingCust)}
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  placeholder="buyer@gmail.com"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Customer Name *</label>
                  <input
                    type="text"
                    required
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    placeholder="e.g. Bilal Ahmed"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mobile / WhatsApp *</label>
                  <input
                    type="text"
                    required
                    value={cMobile}
                    onChange={(e) => setCMobile(e.target.value)}
                    placeholder="0300-1234567"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Account Type</label>
                  <select
                    value={cAccountType}
                    onChange={(e) => {
                      const nextType = e.target.value as MarketCustomerAccountType;
                      setCAccountType(nextType);
                      if (nextType === 'wholesale') {
                        if (!cWholesaleId) setCWholesaleId(generateWholesaleId(cEmail));
                        if (cWholesaleStatus === 'none') setCWholesaleStatus('approved');
                      } else {
                        setCWholesaleStatus('none');
                      }
                    }}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="retail">Retail Buyer</option>
                    <option value="wholesale">Wholesale / Reseller</option>
                  </select>
                </div>

                {cAccountType === 'wholesale' && (
                  <>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Wholesale Status
                      </label>
                      <select
                        value={cWholesaleStatus}
                        onChange={(e) => setCWholesaleStatus(e.target.value as MarketWholesaleStatus)}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="approved">Approved</option>
                        <option value="pending">Pending</option>
                        <option value="suspended">Suspended</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Default Discount % (0-80)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="80"
                        step="1"
                        value={cDiscountPct}
                        onChange={(e) => setCDiscountPct(e.target.value)}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                      />
                    </div>
                  </>
                )}
              </div>

              {cAccountType === 'wholesale' && (
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold text-indigo-950">Wholesale Reseller ID</label>
                    <button
                      type="button"
                      onClick={() => setCWholesaleId(generateWholesaleId(cEmail))}
                      className="text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer"
                    >
                      Generate New ID
                    </button>
                  </div>
                  <input
                    type="text"
                    value={cWholesaleId}
                    onChange={(e) => setCWholesaleId(e.target.value.toUpperCase())}
                    placeholder="WHS-XXXXXX"
                    className="w-full px-3 py-2 border border-indigo-300 bg-white rounded-lg font-mono-num font-bold text-indigo-900"
                  />
                  <p className="text-[11px] text-indigo-800 leading-relaxed">
                    Approved Wholesale buyers automatically see each product&apos;s wholesale rate (or{' '}
                    <strong>{cDiscountPct || 0}%</strong> off retail price if no fixed wholesale rate
                    is set).
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Shop / Business Name</label>
                  <input
                    type="text"
                    value={cShopName}
                    onChange={(e) => setCShopName(e.target.value)}
                    placeholder="e.g. City General Store"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">City</label>
                  <input
                    type="text"
                    value={cCity}
                    onChange={(e) => setCCity(e.target.value)}
                    placeholder="e.g. Lahore"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Delivery Address</label>
                <input
                  type="text"
                  value={cAddress}
                  onChange={(e) => setCAddress(e.target.value)}
                  placeholder="Market / Street / Shop Address"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Owner Notes (Optional)</label>
                <input
                  type="text"
                  value={cNotes}
                  onChange={(e) => setCNotes(e.target.value)}
                  placeholder="Wholesale tier terms / credit limit / dealer notes"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className="px-4 py-2 border border-slate-300 bg-white rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCust}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {savingCust
                  ? 'Saving...'
                  : editingCust
                  ? 'Save Customer Changes'
                  : 'Save & Issue ID'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
