import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  MapPin,
  Package,
  Plus,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';

export interface StoreCustomerAddress {
  id: string;
  label: string;
  name: string;
  phone: string;
  city: string;
  address: string;
  area: string;
  isDefault: boolean;
}

export interface StoreCustomerOrderItem {
  itemId: string;
  name: string;
  qty: number;
  unit: string;
  price: number;
  image?: string;
  brand?: string;
}

export interface StoreCustomerOrder {
  id: string;
  storeSlug: string;
  date: string;
  createdAt: string;
  status: string;
  paymentMethod: string;
  customerName: string;
  phone: string;
  email?: string;
  address: string;
  city?: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  items: StoreCustomerOrderItem[];
}

export interface StoreCustomerProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  hasPassword: boolean;
  addresses: StoreCustomerAddress[];
  orders: StoreCustomerOrder[];
  createdAt: string;
}

export function generateFriendlyPassword(): string {
  const words = ['Idai', 'Home', 'Star', 'Gold', 'Pure', 'Leaf', 'Care', 'Shop'];
  const w1 = words[Math.floor(Math.random() * words.length)];
  const num = 1000 + Math.floor(Math.random() * 9000);
  const w2 = words[Math.floor(Math.random() * words.length)];
  return `${w1}-${num}-${w2}`;
}

interface SetPasswordModalProps {
  open: boolean;
  customerName: string;
  phone: string;
  authToken: string;
  isUr: boolean;
  onClose: () => void;
  onSaved: (customer: StoreCustomerProfile) => void;
}

export const SetPasswordModal: React.FC<SetPasswordModalProps> = ({
  open,
  customerName,
  phone,
  authToken,
  isUr,
  onClose,
  onSaved,
}) => {
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setPassword('');
      setError('');
      setCopied(false);
    }
  }, [open]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 4) {
      setError(
        isUr
          ? 'پاس ورڈ کم از کم 4 حروف کا ہونا چاہیے۔'
          : 'Password must be at least 4 characters.'
      );
      return;
    }
    setSaving(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/store/customer/set-password', {
        method: 'POST',
        headers,
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        customer?: StoreCustomerProfile;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.customer) {
        setError(data.error || 'Could not save password.');
        return;
      }
      onSaved(data.customer);
      onClose();
    } catch {
      setError('Network error while saving password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-stone-200 overflow-hidden">
        <div className="px-6 py-5 border-b border-stone-100 flex items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#6f8f34]">
              {isUr ? 'اکاؤنٹ بن گیا' : 'ACCOUNT CREATED'}
            </div>
            <h3 className="font-serif text-2xl font-semibold text-stone-900 mt-0.5">
              {isUr ? 'اپنا پاس ورڈ سیٹ کریں' : 'Set your password'}
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              {isUr
                ? `${customerName}، اگلی بار اپنے نمبر (${phone}) اور پاس ورڈ سے آرڈرز دیکھیں۔`
                : `${customerName}, use your phone (${phone}) and this password to track orders anytime.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-stone-100 text-stone-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-stone-700">
                {isUr ? 'نیا پاس ورڈ' : 'Create password'}
              </label>
              <button
                type="button"
                onClick={() => {
                  const gen = generateFriendlyPassword();
                  setPassword(gen);
                  setShowPwd(true);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5e7a2b] hover:underline cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                {isUr ? 'پاس ورڈ بنائیں' : 'Generate Password'}
              </button>
            </div>
            <div className="relative flex items-center">
              <input
                type={showPwd ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isUr ? 'آسان پاس ورڈ (کم از کم 4 حروف)' : 'Simple password (min 4 chars)'}
                className="w-full pl-3.5 pr-20 py-2.5 text-sm rounded-xl border border-stone-300 focus:outline-none focus:border-[#6f8f34]"
              />
              <div className="absolute right-2 flex items-center gap-1">
                {password && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(password);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                    className="p-1.5 text-stone-500 hover:text-stone-800 cursor-pointer"
                    title="Copy password"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="p-1.5 text-stone-500 hover:text-stone-800 cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-full text-xs font-semibold text-stone-600 hover:bg-stone-100 cursor-pointer"
            >
              {isUr ? 'ابھی نہیں' : 'Skip for now'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-full bg-[#6f8f34] hover:bg-[#5c782a] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              {saving
                ? isUr
                  ? 'محفوظ ہو رہا ہے...'
                  : 'Saving...'
                : isUr
                ? 'پاس ورڈ محفوظ کریں'
                : 'Save Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export type AccountTabId = 'profile' | 'orders' | 'addresses';

interface StoreAccountViewProps {
  customer: StoreCustomerProfile | null;
  authToken: string;
  currency: string;
  isUr: boolean;
  initialTab?: AccountTabId;
  formatPrice: (currency: string, amount: number) => string;
  onAuthChange: (customer: StoreCustomerProfile | null, token?: string) => void;
  onNavigateShop: () => void;
}

export const StoreAccountView: React.FC<StoreAccountViewProps> = ({
  customer,
  authToken,
  currency,
  isUr,
  initialTab = 'profile',
  formatPrice,
  onAuthChange,
  onNavigateShop,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showAuthPwd, setShowAuthPwd] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<AccountTabId>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Profile form state
  const [profName, setProfName] = useState(customer?.name || '');
  const [profEmail, setProfEmail] = useState(customer?.email || '');
  const [profPhone, setProfPhone] = useState(customer?.phone || '');
  const [newPassword, setNewPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [profMsg, setProfMsg] = useState('');
  const [profErr, setProfErr] = useState('');
  const [profSaving, setProfSaving] = useState(false);

  // Orders state
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  // Addresses state
  const [addresses, setAddresses] = useState<StoreCustomerAddress[]>(customer?.addresses || []);
  const [addrSaving, setAddrSaving] = useState(false);
  const [addrMsg, setAddrMsg] = useState('');

  useEffect(() => {
    if (customer) {
      setProfName(customer.name || '');
      setProfEmail(customer.email || '');
      setProfPhone(customer.phone || '');
      setAddresses(Array.isArray(customer.addresses) ? customer.addresses : []);
      if (customer.orders.length > 0 && !expandedOrderId) {
        setExpandedOrderId(customer.orders[0].id);
      }
    }
  }, [customer]);

  const [refreshingOrders, setRefreshingOrders] = useState(false);

  const refreshLiveCustomerOrders = async (silent = false) => {
    if (!customer) return;
    if (!silent) setRefreshingOrders(true);
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/store/customer/me', { headers, cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; customer?: StoreCustomerProfile };
      if (data.ok && data.customer) {
        onAuthChange(data.customer, authToken);
      }
    } catch {
      // ignore transient network error
    } finally {
      if (!silent) setRefreshingOrders(false);
    }
  };

  useEffect(() => {
    if (!customer || activeTab !== 'orders') return;
    void refreshLiveCustomerOrders(true);
    const timer = window.setInterval(() => {
      void refreshLiveCustomerOrders(true);
    }, 10000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer?.id, activeTab, authToken]);

  const authHeaders = () => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await fetch('/api/store/customer/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: loginPhone, password: loginPassword }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        customer?: StoreCustomerProfile;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.customer) {
        setAuthError(data.error || 'Unable to sign in.');
        return;
      }
      onAuthChange(data.customer, data.token || '');
    } catch {
      setAuthError('Network error while signing in.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await fetch('/api/store/customer/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: regName,
          phone: regPhone,
          email: regEmail,
          password: regPassword,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        customer?: StoreCustomerProfile;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.customer) {
        setAuthError(data.error || 'Unable to create account.');
        return;
      }
      onAuthChange(data.customer, data.token || '');
    } catch {
      setAuthError('Network error while creating account.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/store/customer/logout', { method: 'POST', headers: authHeaders() });
    } catch {
      // ignore
    }
    onAuthChange(null, '');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfMsg('');
    setProfErr('');
    setProfSaving(true);
    try {
      const res = await fetch('/api/store/customer/profile', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          name: profName,
          email: profEmail,
          phone: profPhone,
          newPassword: newPassword || undefined,
          currentPassword: currentPassword || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        customer?: StoreCustomerProfile;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.customer) {
        setProfErr(data.error || 'Failed to update profile.');
        return;
      }
      onAuthChange(data.customer, authToken);
      setNewPassword('');
      setCurrentPassword('');
      setProfMsg(isUr ? 'پروفائل محفوظ ہو گیا۔' : 'Changes saved successfully.');
    } catch {
      setProfErr('Network error while saving profile.');
    } finally {
      setProfSaving(false);
    }
  };

  const handleRemovePassword = async () => {
    setProfMsg('');
    setProfErr('');
    try {
      const res = await fetch('/api/store/customer/remove-password', {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        customer?: StoreCustomerProfile;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.customer) {
        setProfErr(data.error || 'Could not remove password.');
        return;
      }
      onAuthChange(data.customer, authToken);
      setProfMsg(isUr ? 'پاس ورڈ ہٹا دیا گیا۔' : 'Password removed.');
    } catch {
      setProfErr('Network error.');
    }
  };

  const addNewAddress = () => {
    setAddresses((prev) => [
      ...prev,
      {
        id: `addr_${Date.now()}`,
        label: prev.length === 0 ? 'Home' : 'Office',
        name: customer?.name || '',
        phone: customer?.phone || '',
        city: '',
        address: '',
        area: '',
        isDefault: prev.length === 0,
      },
    ]);
  };

  const updateAddress = (id: string, patch: Partial<StoreCustomerAddress>) => {
    setAddresses((prev) =>
      prev.map((a) => {
        if (patch.isDefault) {
          return a.id === id ? { ...a, ...patch, isDefault: true } : { ...a, isDefault: false };
        }
        return a.id === id ? { ...a, ...patch } : a;
      })
    );
  };

  const removeAddress = (id: string) => {
    setAddresses((prev) => {
      const next = prev.filter((a) => a.id !== id);
      if (next.length > 0 && !next.some((a) => a.isDefault)) {
        next[0] = { ...next[0], isDefault: true };
      }
      return next;
    });
  };

  const handleSaveAddresses = async () => {
    setAddrMsg('');
    setAddrSaving(true);
    try {
      const res = await fetch('/api/store/customer/addresses', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ addresses }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        customer?: StoreCustomerProfile;
      };
      if (res.ok && data.ok && data.customer) {
        onAuthChange(data.customer, authToken);
        setAddrMsg(isUr ? 'پتے محفوظ ہو گئے۔' : 'Addresses saved.');
      }
    } catch {
      // ignore
    } finally {
      setAddrSaving(false);
    }
  };

  // --- Signed Out View ---
  if (!customer) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12 sm:py-16">
        <div className="bg-white rounded-3xl border border-stone-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#6f8f34]">
              {isUr ? 'آئی ڈائی اکاؤنٹ' : 'YOUR IDAI ACCOUNT'}
            </div>
            <h1 className="font-serif text-3xl font-semibold text-stone-900">
              {authMode === 'login'
                ? isUr
                  ? 'لاگ ان کریں'
                  : 'Welcome back'
                : isUr
                ? 'نیا اکاؤنٹ بنائیں'
                : 'Create your account'}
            </h1>
            <p className="text-xs text-stone-500">
              {isUr
                ? 'اپنے موبائل نمبر اور پاس ورڈ سے آرڈرز اور پتے دیکھیں۔'
                : 'Track orders and save addresses with your phone number and password.'}
            </p>
          </div>

          <div className="grid grid-cols-2 p-1 rounded-full bg-stone-100 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
              }}
              className={`py-2 rounded-full transition-colors cursor-pointer ${
                authMode === 'login' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500'
              }`}
            >
              {isUr ? 'سائن ان' : 'Sign in'}
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setAuthError('');
              }}
              className={`py-2 rounded-full transition-colors cursor-pointer ${
                authMode === 'register' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500'
              }`}
            >
              {isUr ? 'نیا اکاؤنٹ' : 'Create account'}
            </button>
          </div>

          {authMode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  {isUr ? 'موبائل نمبر' : 'Phone number'}
                </label>
                <input
                  type="tel"
                  required
                  value={loginPhone}
                  onChange={(e) => setLoginPhone(e.target.value)}
                  placeholder="03XX XXXXXXX"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-stone-300 focus:outline-none focus:border-[#6f8f34]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  {isUr ? 'پاس ورڈ' : 'Password'}
                </label>
                <div className="relative">
                  <input
                    type={showAuthPwd ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-xl border border-stone-300 focus:outline-none focus:border-[#6f8f34]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAuthPwd((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-500 cursor-pointer"
                  >
                    {showAuthPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              {authError && <p className="text-xs text-rose-600 font-medium">{authError}</p>}
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 rounded-full bg-[#6f8f34] hover:bg-[#5c782a] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer transition-colors"
              >
                {authLoading ? 'Signing in...' : isUr ? 'سائن ان کریں' : 'Sign in'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  {isUr ? 'پورا نام' : 'Full name'}
                </label>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g. Muhammad Ali"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-stone-300 focus:outline-none focus:border-[#6f8f34]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  {isUr ? 'موبائل نمبر' : 'Phone number'} *
                </label>
                <input
                  type="tel"
                  required
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="03XX XXXXXXX"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-stone-300 focus:outline-none focus:border-[#6f8f34]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  {isUr ? 'ای میل (اختیاری)' : 'Email (optional)'}
                </label>
                <input
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-stone-300 focus:outline-none focus:border-[#6f8f34]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-stone-700">
                    {isUr ? 'پاس ورڈ' : 'Password'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setRegPassword(generateFriendlyPassword());
                      setShowAuthPwd(true);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5e7a2b] hover:underline cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" /> Generate Password
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showAuthPwd ? 'text' : 'password'}
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Simple password (min 4 chars)"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-xl border border-stone-300 focus:outline-none focus:border-[#6f8f34]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAuthPwd((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-500 cursor-pointer"
                  >
                    {showAuthPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              {authError && <p className="text-xs text-rose-600 font-medium">{authError}</p>}
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 rounded-full bg-[#6f8f34] hover:bg-[#5c782a] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer transition-colors"
              >
                {authLoading ? 'Creating account...' : isUr ? 'اکاؤنٹ بنائیں' : 'Create account'}
              </button>
            </form>
          )}

          <p className="text-[11px] text-center text-stone-500 bg-stone-50 rounded-xl p-3 border border-stone-200/70">
            {isUr
              ? 'نوٹ: جب آپ پہلی بار آرڈر دیتے ہیں تو آپ کے نمبر پر اکاؤنٹ خود بخود بن جاتا ہے۔'
              : 'Tip: New shoppers automatically get an account at checkout — no signup required first.'}
          </p>
        </div>
      </div>
    );
  }

  // --- Signed In Dashboard (Matches Images 9, 10, 11) ---
  return (
    <div className="max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      {/* Top Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-8 border-b border-stone-200">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#6f8f34]">
            {isUr ? 'آپ کا آئی ڈائی اکاؤنٹ' : 'YOUR IDAI ACCOUNT'}
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-stone-900 mt-1">
            {isUr ? `خوش آمدید، ${customer.name}` : `Welcome, ${customer.name}`}
          </h1>
          <p className="text-sm text-stone-500 mt-1">
            {isUr
              ? 'آپ کی تفصیلات، آرڈرز اور محفوظ پتے ایک ہی جگہ پر۔'
              : 'Your details and orders, all in one place.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="px-4 py-2 rounded-full border border-stone-300 hover:bg-stone-100 text-xs font-semibold text-stone-700 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          {isUr ? 'سائن آؤٹ' : 'Sign out'}
        </button>
      </div>

      {/* Main Split */}
      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Sidebar Navigation */}
        <aside className="lg:col-span-3 space-y-1.5">
          {(
            [
              { id: 'profile', label: isUr ? 'پروفائل' : 'Profile', icon: User },
              {
                id: 'orders',
                label: isUr ? `میرے آرڈرز (${customer.orders.length})` : `My orders (${customer.orders.length})`,
                icon: Package,
              },
              {
                id: 'addresses',
                label: isUr ? 'پتے' : 'Addresses',
                icon: MapPin,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`w-full px-4 py-3 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#6f8f34]/12 text-[#4c6421] border border-[#6f8f34]/30'
                    : 'text-stone-600 hover:bg-stone-100 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Right Panel Content */}
        <div className="lg:col-span-9">
          {/* PROFILE TAB (Image 9) */}
          {activeTab === 'profile' && (
            <form
              onSubmit={handleSaveProfile}
              className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 space-y-6"
            >
              <div>
                <h2 className="font-serif text-2xl font-semibold text-stone-900">
                  {isUr ? 'پروفائل کی تفصیلات' : 'Profile details'}
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  {isUr ? 'اپنا نام، نمبر اور پاس ورڈ اپڈیٹ کریں۔' : 'Keep your contact details and password up to date.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    {isUr ? 'پورا نام' : 'Full name'} *
                  </label>
                  <input
                    type="text"
                    required
                    value={profName}
                    onChange={(e) => setProfName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-stone-300 focus:outline-none focus:border-[#6f8f34]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    {isUr ? 'ای میل' : 'Email'}
                  </label>
                  <input
                    type="email"
                    value={profEmail}
                    onChange={(e) => setProfEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-stone-300 focus:outline-none focus:border-[#6f8f34]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    {isUr ? 'موبائل نمبر' : 'Phone number'} *
                  </label>
                  <input
                    type="tel"
                    required
                    value={profPhone}
                    onChange={(e) => setProfPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-stone-300 focus:outline-none focus:border-[#6f8f34]"
                  />
                </div>
              </div>

              {/* Change Password Section */}
              <div className="pt-5 border-t border-stone-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                    <KeyRound className="w-4 h-4 text-[#6f8f34]" />
                    {customer.hasPassword
                      ? isUr
                        ? 'پاس ورڈ تبدیل کریں'
                        : 'Change password'
                      : isUr
                      ? 'پاس ورڈ سیٹ کریں'
                      : 'Set a password'}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNewPassword(generateFriendlyPassword());
                      setShowNewPwd(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#5e7a2b] hover:underline cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Generate Password
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {customer.hasPassword && (
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                        {isUr ? 'موجودہ پاس ورڈ' : 'Current password'}
                      </label>
                      <input
                        type="password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Required to change password"
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-stone-300 focus:outline-none focus:border-[#6f8f34]"
                      />
                    </div>
                  )}
                  <div className={customer.hasPassword ? '' : 'sm:col-span-2'}>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                      {isUr ? 'نیا پاس ورڈ' : 'New password'}
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPwd ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Leave empty to keep current"
                        className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-xl border border-stone-300 focus:outline-none focus:border-[#6f8f34]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPwd((s) => !s)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-500 cursor-pointer"
                      >
                        {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {profErr && <p className="text-xs text-rose-600 font-medium">{profErr}</p>}
              {profMsg && <p className="text-xs text-emerald-700 font-medium">{profMsg}</p>}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={profSaving}
                  className="px-6 py-2.5 rounded-full bg-[#6f8f34] hover:bg-[#5c782a] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {profSaving ? 'Saving...' : isUr ? 'تبدیلیاں محفوظ کریں' : 'Save Changes'}
                </button>
                {customer.hasPassword && (
                  <button
                    type="button"
                    onClick={() => void handleRemovePassword()}
                    className="px-4 py-2.5 rounded-full border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                  >
                    {isUr ? 'پاس ورڈ ہٹائیں' : 'Remove password'}
                  </button>
                )}
              </div>
            </form>
          )}

          {/* MY ORDERS TAB (Image 10) */}
          {activeTab === 'orders' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif text-xl font-semibold text-stone-900">
                  {isUr ? 'میرے آرڈرز (لائیو اسٹیٹس)' : 'My orders (live status)'}
                </h2>
                <button
                  type="button"
                  onClick={() => void refreshLiveCustomerOrders(false)}
                  disabled={refreshingOrders}
                  className="px-3 py-1.5 rounded-full border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-700 cursor-pointer disabled:opacity-60"
                >
                  {refreshingOrders
                    ? isUr
                      ? 'اپڈیٹ ہو رہا ہے...'
                      : 'Refreshing...'
                    : isUr
                      ? 'اسٹیٹس تازہ کریں'
                      : 'Refresh status'}
                </button>
              </div>
              {customer.orders.length === 0 ? (
                <div className="bg-white rounded-3xl border border-stone-200 p-10 text-center space-y-3">
                  <Package className="w-10 h-10 text-stone-300 mx-auto" />
                  <h3 className="font-serif text-xl font-semibold text-stone-900">
                    {isUr ? 'ابھی تک کوئی آرڈر نہیں' : 'No orders yet'}
                  </h3>
                  <p className="text-xs text-stone-500">
                    {isUr
                      ? 'جب آپ آرڈر دیں گے تو اس کی مکمل تفصیل یہاں نظر آئے گی۔'
                      : 'Orders you place with this phone number will appear here automatically.'}
                  </p>
                  <button
                    type="button"
                    onClick={onNavigateShop}
                    className="px-5 py-2.5 rounded-full bg-[#6f8f34] text-white text-xs font-semibold cursor-pointer"
                  >
                    {isUr ? 'شاپنگ شروع کریں' : 'Explore the collection'}
                  </button>
                </div>
              ) : (
                customer.orders.map((ord) => {
                  const isOpen = expandedOrderId === ord.id;
                  const itemCount = ord.items.reduce((s, it) => s + (Number(it.qty) || 1), 0);
                  const normStatus = String(ord.status || 'Pending').trim().toLowerCase();
                  const statusLabel =
                    normStatus === 'delivered'
                      ? isUr
                        ? 'ڈیلیورڈ'
                        : 'Delivered'
                      : normStatus === 'cancelled'
                        ? isUr
                          ? 'کینسل'
                          : 'Cancelled'
                        : normStatus === 'returned'
                          ? isUr
                            ? 'واپس (Return)'
                            : 'Return'
                          : normStatus === 'active'
                            ? isUr
                              ? 'ایکٹو'
                              : 'Active'
                            : isUr
                              ? 'پینڈنگ'
                              : 'Pending';
                  const statusBadgeCls =
                    normStatus === 'delivered'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : normStatus === 'cancelled'
                        ? 'bg-rose-50 border-rose-200 text-rose-700'
                        : normStatus === 'returned'
                          ? 'bg-purple-50 border-purple-200 text-purple-800'
                          : normStatus === 'active'
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                            : 'bg-amber-50 border-amber-200 text-amber-800';
                  return (
                    <div
                      key={ord.id}
                      className="bg-white rounded-2xl border border-stone-200 overflow-hidden"
                    >
                      <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-stone-900">
                              {ord.id}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(ord.id);
                                setCopiedOrderId(ord.id);
                                setTimeout(() => setCopiedOrderId(null), 1800);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-stone-200 hover:bg-stone-50 text-[10px] font-semibold text-stone-600 cursor-pointer"
                            >
                              {copiedOrderId === ord.id ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-600" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" /> Copy Order ID
                                </>
                              )}
                            </button>
                            <span
                              className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider ${statusBadgeCls}`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          <div className="text-xs text-stone-500">
                            {ord.date} · {itemCount} {itemCount === 1 ? 'item' : 'items'} · {ord.paymentMethod}
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-base font-bold text-stone-900 tabular-nums">
                            {formatPrice(currency, ord.total)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setExpandedOrderId(isOpen ? null : ord.id)}
                            className="p-2 rounded-full hover:bg-stone-100 text-stone-600 cursor-pointer"
                            aria-label="Toggle order details"
                          >
                            {isOpen ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="border-t border-stone-100 bg-[#faf9f6] p-4 sm:p-5 space-y-4">
                          <div className="space-y-2.5">
                            {ord.items.map((it, idx) => (
                              <div
                                key={`${it.itemId}-${idx}`}
                                className="flex items-center justify-between gap-3 bg-white rounded-xl border border-stone-200/80 p-2.5"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-12 h-12 rounded-lg overflow-hidden bg-stone-100 border border-stone-200 shrink-0">
                                    {it.image ? (
                                      <img
                                        src={it.image}
                                        alt={it.name}
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center text-stone-300">
                                        <Package className="w-5 h-5" />
                                      </div>
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-xs sm:text-sm font-semibold text-stone-900 truncate">
                                      {it.name}
                                    </div>
                                    <div className="text-[11px] text-stone-500 tabular-nums">
                                      {it.qty} × {formatPrice(currency, it.price)}
                                    </div>
                                  </div>
                                </div>
                                <div className="text-xs sm:text-sm font-bold text-stone-900 tabular-nums shrink-0">
                                  {formatPrice(currency, it.price * it.qty)}
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-stone-600 pt-2 border-t border-stone-200/80">
                            <div>
                              <div className="font-semibold text-stone-800 mb-0.5">
                                {isUr ? 'ڈیلیوری پتہ' : 'Delivery address'}
                              </div>
                              <p>{ord.address || '—'}{ord.city ? `, ${ord.city}` : ''}</p>
                            </div>
                            <div className="sm:text-right space-y-0.5 tabular-nums">
                              <div>Subtotal: {formatPrice(currency, ord.subtotal)}</div>
                              <div>Delivery: {formatPrice(currency, ord.deliveryFee)}</div>
                              <div className="font-bold text-stone-900 text-sm">
                                Total: {formatPrice(currency, ord.total)}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* ADDRESSES TAB (Image 11) */}
          {activeTab === 'addresses' && (
            <div className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif text-2xl font-semibold text-stone-900">
                    {isUr ? 'محفوظ پتے' : 'Saved addresses'}
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    {isUr
                      ? 'تیز چیک آؤٹ کے لیے اپنے ڈیلیوری پتے محفوظ رکھیں۔'
                      : 'Keep delivery addresses ready for faster checkout.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addNewAddress}
                  className="px-4 py-2 rounded-full border border-[#6f8f34] text-[#567126] hover:bg-[#f2f6e9] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {isUr ? 'نیا پتہ شامل کریں' : 'Add new address'}
                </button>
              </div>

              {addresses.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-stone-300 text-center text-xs text-stone-500">
                  {isUr ? 'ابھی کوئی پتہ محفوظ نہیں ہے۔' : 'No saved addresses yet. Click "+ Add new address".'}
                </div>
              ) : (
                <div className="space-y-4">
                  {addresses.map((addr) => (
                    <div
                      key={addr.id}
                      className={`p-4 rounded-2xl border space-y-3 ${
                        addr.isDefault
                          ? 'border-[#6f8f34]/50 bg-[#f9fbf4]'
                          : 'border-stone-200 bg-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <input
                          type="text"
                          value={addr.label}
                          onChange={(e) => updateAddress(addr.id, { label: e.target.value })}
                          placeholder="Label (Home / Office)"
                          className="px-2.5 py-1 text-xs font-bold rounded-lg border border-stone-300 bg-white w-32"
                        />
                        <div className="flex items-center gap-3">
                          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={addr.isDefault}
                              onChange={() => updateAddress(addr.id, { isDefault: true })}
                              className="w-3.5 h-3.5 accent-[#6f8f34]"
                            />
                            {isUr ? 'ڈیفالٹ پتہ' : 'Default address'}
                          </label>
                          <button
                            type="button"
                            onClick={() => removeAddress(addr.id)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Remove
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={addr.name}
                          onChange={(e) => updateAddress(addr.id, { name: e.target.value })}
                          placeholder="Recipient name"
                          className="px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white"
                        />
                        <input
                          type="tel"
                          value={addr.phone}
                          onChange={(e) => updateAddress(addr.id, { phone: e.target.value })}
                          placeholder="Phone number"
                          className="px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white"
                        />
                        <input
                          type="text"
                          value={addr.city}
                          onChange={(e) => updateAddress(addr.id, { city: e.target.value })}
                          placeholder="City"
                          className="px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white"
                        />
                        <input
                          type="text"
                          value={addr.area}
                          onChange={(e) => updateAddress(addr.id, { area: e.target.value })}
                          placeholder="Area / Sector"
                          className="px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white"
                        />
                        <input
                          type="text"
                          value={addr.address}
                          onChange={(e) => updateAddress(addr.id, { address: e.target.value })}
                          placeholder="House / Street / Full address"
                          className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {addrMsg && <p className="text-xs text-emerald-700 font-medium">{addrMsg}</p>}

              <div className="pt-2">
                <button
                  type="button"
                  disabled={addrSaving}
                  onClick={() => void handleSaveAddresses()}
                  className="px-6 py-2.5 rounded-full bg-[#6f8f34] hover:bg-[#5c782a] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {addrSaving ? 'Saving...' : isUr ? 'پتے محفوظ کریں' : 'Save Addresses'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
