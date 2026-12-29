import React, { useRef, useState } from 'react';
import {
  Building2,
  Camera,
  Check,
  Eye,
  EyeOff,
  FileImage,
  KeyRound,
  Upload,
  X,
} from 'lucide-react';
import { AppDatabase, BusinessProfile } from '../types';
import {
  getCurrencyForCountry,
  GLOBAL_COUNTRY_OPTIONS,
  GLOBAL_CURRENCIES,
} from '../data/currencies';

interface EditFirmProfileViewProps {
  db: AppDatabase;
  biz: BusinessProfile;
  onSaveProfile: (
    bizPatch: Partial<BusinessProfile>,
    authPatch?: { username: string; password: string }
  ) => void;
  onDeleteFirm: (bizId: string) => void;
}

export const EditFirmProfileView: React.FC<EditFirmProfileViewProps> = ({
  db,
  biz,
  onSaveProfile,
  onDeleteFirm,
}) => {
  const [activeTab, setActiveTab] = useState<'general' | 'branding'>('general');

  // General Information State
  const [name, setName] = useState(biz.name || '');
  const [ownerName, setOwnerName] = useState(biz.ownerName || '');
  const [phone, setPhone] = useState(biz.phone || '');
  const [country, setCountry] = useState(biz.country || 'Pakistan');
  const [currency, setCurrency] = useState(
    biz.currency || getCurrencyForCountry(biz.country || 'Pakistan')
  );
  const [address, setAddress] = useState(biz.address || '');
  const [arabicAddress, setArabicAddress] = useState(biz.arabicAddress || '');
  const [gstNumber, setGstNumber] = useState(
    biz.gstNumber || biz.appSettings?.additional?.taxNumber || ''
  );

  // Optional Contact & Localization
  const [email, setEmail] = useState(biz.email || biz.onlineStore?.email || '');
  const [website, setWebsite] = useState(biz.website || '');
  const [bilingualName, setBilingualName] = useState(biz.bilingualName || '');
  const [secondaryFirmName, setSecondaryFirmName] = useState(biz.secondaryFirmName || '');

  // Company User ID & Password
  const resolvedAuth = biz.companyAuth || db.auth;
  const [userId, setUserId] = useState(resolvedAuth.username || 'admin');
  const [password, setPassword] = useState(resolvedAuth.password || '1234');
  const [showPass, setShowPass] = useState(false);

  // Branding State
  const [logoUrl, setLogoUrl] = useState(biz.logoUrl || biz.onlineStore?.logo || '');
  const [signatureUrl, setSignatureUrl] = useState(biz.signatureUrl || '');
  const [bannerUrl, setBannerUrl] = useState(biz.bannerUrl || '');
  const [uploadError, setUploadError] = useState('');

  // UI feedback & Delete Confirmation
  const [savedToast, setSavedToast] = useState('');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const sigInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  const handleImageUpload = (
    file: File | undefined,
    maxBytes: number,
    setter: (val: string) => void
  ) => {
    if (!file) return;
    setUploadError('');
    if (file.size > maxBytes) {
      setUploadError(
        `File "${file.name}" exceeds maximum allowed size (${Math.round(maxBytes / 1024)}KB).`
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setter(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveChanges = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanName = name.trim() || biz.name;
    const cleanUser = userId.trim() || db.auth.username;
    const cleanPass = password || db.auth.password;

    const updatedFirms = (biz.firms || []).map((f) =>
      f.isDefault || f.id === biz.activeFirmId
        ? {
            ...f,
            name: cleanName,
            phone: phone.trim(),
            address: address.trim(),
            taxNumber: gstNumber.trim(),
          }
        : f
    );

    const bizPatch: Partial<BusinessProfile> = {
      name: cleanName,
      ownerName: ownerName.trim(),
      phone: phone.trim(),
      country,
      currency: currency.trim().toUpperCase() || getCurrencyForCountry(country),
      address: address.trim(),
      arabicAddress: arabicAddress.trim(),
      gstNumber: gstNumber.trim(),
      email: email.trim(),
      website: website.trim(),
      bilingualName: bilingualName.trim(),
      secondaryFirmName: secondaryFirmName.trim(),
      logoUrl: logoUrl || undefined,
      signatureUrl: signatureUrl || undefined,
      bannerUrl: bannerUrl || undefined,
      companyAuth: {
        username: cleanUser,
        password: cleanPass,
      },
      firms: updatedFirms.length > 0 ? updatedFirms : biz.firms,
      onlineStore: biz.onlineStore
        ? {
            ...biz.onlineStore,
            phone: phone.trim() || biz.onlineStore.phone,
            email: email.trim() || biz.onlineStore.email,
            address: address.trim() || biz.onlineStore.address,
            gstNumber: gstNumber.trim() || biz.onlineStore.gstNumber,
            logo: logoUrl || '',
          }
        : biz.onlineStore,
      appSettings: biz.appSettings
        ? {
            ...biz.appSettings,
            additional: {
              ...biz.appSettings.additional,
              taxNumber: gstNumber.trim(),
            },
          }
        : biz.appSettings,
    };

    const isPrimaryOrSingle = db.businesses.length === 1 || db.businesses[0]?.id === biz.id;
    onSaveProfile(
      bizPatch,
      isPrimaryOrSingle ? { username: cleanUser, password: cleanPass } : undefined
    );

    setSavedToast('Firm profile & credentials saved.');
    setTimeout(() => setSavedToast(''), 2800);
  };

  const handleConfirmDelete = () => {
    if (db.businesses.length <= 1) {
      setDeleteError('Cannot delete the only business profile.');
      return;
    }
    setDeleteConfirmOpen(false);
    onDeleteFirm(biz.id);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
      {/* Header */}
      <div className="px-6 pt-5 pb-3">
        <h2 className="text-xl font-bold text-slate-900 tracking-tight">Edit Profile</h2>
        <p className="text-xs text-slate-500 mt-1">
          Update your business profile and settings
        </p>
      </div>

      {/* Tabs */}
      <div className="px-6 border-b border-slate-200 flex items-center gap-6">
        <button
          type="button"
          onClick={() => setActiveTab('general')}
          className={`py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
            activeTab === 'general'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          General Information
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('branding')}
          className={`py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
            activeTab === 'branding'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Branding
        </button>
      </div>

      <form onSubmit={handleSaveChanges} className="p-6 space-y-6">
        {savedToast && (
          <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600" />
            <span>{savedToast}</span>
          </div>
        )}

        {uploadError && (
          <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
            {uploadError}
          </div>
        )}

        {activeTab === 'general' && (
          <div className="space-y-6">
            {/* Primary Firm Fields */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Business Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter business name"
                  className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Owner Name
                </label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Enter owner name"
                  className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Phone Number
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0300-0000000"
                  className="w-full px-3.5 py-2 text-xs font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Country
                </label>
                <select
                  value={country}
                  onChange={(e) => {
                    const nextCountry = e.target.value;
                    setCountry(nextCountry);
                    if (nextCountry !== 'Other') {
                      setCurrency(getCurrencyForCountry(nextCountry));
                    }
                  }}
                  className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  {GLOBAL_COUNTRY_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Primary Currency (Auto by Country)
                </label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg bg-white font-semibold focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  {GLOBAL_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  All products, travel packages, tickets, and invoices default to{' '}
                  <strong>{currency}</strong>.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Address
                </label>
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Enter business address"
                  className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Address (Arabic / second language){' '}
                  <span className="font-normal text-slate-400">(Optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={arabicAddress}
                  onChange={(e) => setArabicAddress(e.target.value)}
                  placeholder="Printed on the Arabic side of bilingual invoices. Empty = English address is used."
                  className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  GST No.
                </label>
                <input
                  type="text"
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value)}
                  placeholder="Enter GST Number"
                  className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Optional Contact & Localization Information */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <h3 className="text-sm font-semibold text-slate-800">
                Optional Contact &amp; Localization Information
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Email Address <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="business@example.com"
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Website <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="www.example.com"
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Bilingual Name <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={bilingualName}
                    onChange={(e) => setBilingualName(e.target.value)}
                    placeholder="Secondary / Arabic / Urdu Business Name"
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Secondary Firm Name{' '}
                    <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={secondaryFirmName}
                    onChange={(e) => setSecondaryFirmName(e.target.value)}
                    placeholder="Optional secondary firm / trade name"
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>

            {/* Company User ID & Password */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-semibold text-slate-800">
                  Company User ID &amp; Password
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    User ID
                  </label>
                  <input
                    type="text"
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                    placeholder="admin"
                    className="w-full px-3.5 py-2 text-xs font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full px-3.5 py-2 pr-9 text-xs font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'branding' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Business Logo */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <Camera className="w-4 h-4 text-slate-600" />
                  <span>Business Logo</span>
                </div>
                <div className="relative w-32 h-32 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
                  {logoUrl ? (
                    <>
                      <img
                        src={logoUrl}
                        alt="Business Logo"
                        className="w-full h-full object-contain p-2 bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setLogoUrl('')}
                        title="Remove Logo"
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center shadow hover:bg-rose-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <div className="text-center p-2 text-slate-400">
                      <Building2 className="w-8 h-8 mx-auto mb-1 opacity-50" />
                      <div className="text-[10px]">No Logo Uploaded</div>
                    </div>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Upload your business logo to be displayed on invoices and other documents.
                </p>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml"
                  className="hidden"
                  onChange={(e) =>
                    handleImageUpload(e.target.files?.[0], 300 * 1024, setLogoUrl)
                  }
                />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="px-4 py-2 bg-slate-950 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Logo</span>
                </button>
                <p className="text-[11px] text-slate-500">
                  Supported formats: JPG, PNG, SVG. Max size: 300KB
                </p>
              </div>

              {/* Company Signature */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <Camera className="w-4 h-4 text-slate-600" />
                  <span>Company Signature</span>
                </div>
                <div className="relative w-32 h-32 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
                  {signatureUrl ? (
                    <>
                      <img
                        src={signatureUrl}
                        alt="Company Signature"
                        className="w-full h-full object-contain p-2 bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setSignatureUrl('')}
                        title="Remove Signature"
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center shadow hover:bg-rose-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <div className="text-center p-2 text-slate-400">
                      <Building2 className="w-8 h-8 mx-auto mb-1 opacity-50" />
                      <div className="text-[10px] leading-tight">
                        No Company Signature Uploaded
                      </div>
                    </div>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Upload your Company Signature logo to be displayed on invoices and other documents.
                </p>
                <input
                  ref={sigInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml"
                  className="hidden"
                  onChange={(e) =>
                    handleImageUpload(e.target.files?.[0], 300 * 1024, setSignatureUrl)
                  }
                />
                <button
                  type="button"
                  onClick={() => sigInputRef.current?.click()}
                  className="px-4 py-2 bg-slate-950 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Signature</span>
                </button>
                <p className="text-[11px] text-slate-500">
                  Supported formats: JPG, PNG, SVG. Max size: 300KB
                </p>
              </div>
            </div>

            {/* Business Banner */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <Camera className="w-4 h-4 text-slate-600" />
                <span>Business Banner</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-[1fr_280px] gap-6 items-center">
                <div className="relative h-36 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
                  {bannerUrl ? (
                    <>
                      <img
                        src={bannerUrl}
                        alt="Business Banner"
                        className="w-full h-full object-contain bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setBannerUrl('')}
                        title="Remove Banner"
                        className="absolute top-2 right-2 w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center shadow hover:bg-rose-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <div className="text-center text-slate-400">
                      <FileImage className="w-8 h-8 mx-auto mb-1 opacity-50" />
                      <div className="text-xs">No banner uploaded</div>
                    </div>
                  )}
                </div>

                <div className="space-y-3 text-xs text-slate-500">
                  <p>
                    Upload your business banner to be displayed on invoices and other documents.
                    Required specifications:
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-[11px]">
                    <li>Maximum width: 2000px</li>
                    <li>Maximum height: 150px</li>
                    <li>Maximum file size: 1MB</li>
                    <li>Supported formats: JPG, PNG, SVG.</li>
                  </ul>
                  <input
                    ref={bannerInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/svg+xml"
                    className="hidden"
                    onChange={(e) =>
                      handleImageUpload(e.target.files?.[0], 1024 * 1024, setBannerUrl)
                    }
                  />
                  <button
                    type="button"
                    onClick={() => bannerInputRef.current?.click()}
                    className="px-4 py-2 bg-slate-950 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Banner</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
          {db.businesses.length > 1 ? (
            <button
              type="button"
              onClick={() => {
                setDeleteError('');
                setDeleteConfirmOpen(true);
              }}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Delete Duplicate
            </button>
          ) : (
            <span />
          )}

          <button
            type="submit"
            className="px-5 py-2 bg-slate-950 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            Save Changes
          </button>
        </div>
      </form>

      {/* Delete Firm Confirmation Modal */}
      {deleteConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-sm p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Delete Company / Firm</h3>
              <p className="text-xs text-slate-600 mt-1">
                Are you sure you want to delete{' '}
                <span className="font-semibold text-slate-900">{biz.name}</span>? This cannot be
                undone.
              </p>
              {deleteError && (
                <div className="mt-2 px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {deleteError}
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(false)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
              >
                Delete Firm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
