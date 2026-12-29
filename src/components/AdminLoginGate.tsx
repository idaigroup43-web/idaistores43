import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  KeyRound,
  RefreshCw,
  Shield,
} from 'lucide-react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';

export type AdminRole = 'owner' | 'customer' | 'staff';

export interface AdminUserInfo {
  email: string;
  name: string;
  updatedAt?: string;
  role?: AdminRole;
}

export interface ServerStaffUserPayload {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  roleId: string;
  roleName: string;
  bizId: string;
  mainBusinessName: string;
  allowedBizMode: 'all' | 'specific';
  allowedBizIds: string[];
  firmMode: 'all' | 'specific';
  allowedFirmIds: string[];
  businessMode: 'all' | 'specific';
  allowedBusinessUnits: string[];
  godownMode: 'all' | 'specific';
  godown: string;
  godowns: string[];
  active: boolean;
}

interface AdminLoginGateProps {
  configured: boolean;
  onAuthenticated: (
    admin: AdminUserInfo,
    role: AdminRole,
    staffUser?: ServerStaffUserPayload | null
  ) => void;
  onBackToWebsite: () => void;
}

const LOGO_URL = '/assets/aistudio/IDAI_STORES_43_Logo__removed__background__793919d5.png';

export const AdminLoginGate: React.FC<AdminLoginGateProps> = ({
  onAuthenticated,
  onBackToWebsite,
}) => {
  const [busyMode, setBusyMode] = useState<'none' | 'gmail' | 'owner'>('none');
  const [error, setError] = useState('');

  const handleGmailLogin = async () => {
    setError('');
    setBusyMode('gmail');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken(true);
      const res = await fetch('/api/admin/google-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ idToken }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        role?: AdminRole;
        admin?: AdminUserInfo;
        staffUser?: ServerStaffUserPayload | null;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.admin) {
        await signOut(auth).catch(() => {});
        setError(
          data.error ||
            'Only registered Gmail accounts with an active license can log in.'
        );
        return;
      }
      const resolvedRole: AdminRole =
        data.role === 'owner' || data.admin.role === 'owner'
          ? 'owner'
          : data.role === 'staff' || data.admin.role === 'staff'
            ? 'staff'
            : 'customer';
      onAuthenticated(
        { ...data.admin, role: resolvedRole },
        resolvedRole,
        data.staffUser || null
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setError('Google sign-in popup was closed. Please try again.');
      } else {
        setError('Unable to sign in with Gmail right now. Please allow popups and try again.');
      }
    } finally {
      setBusyMode('none');
    }
  };

  const handleOwnerLogin = async () => {
    setError('');
    setBusyMode('owner');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken(true);
      const res = await fetch('/api/admin/owner-google-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ idToken }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        role?: AdminRole;
        admin?: AdminUserInfo;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.admin) {
        await signOut(auth).catch(() => {});
        setError(
          data.error ||
            'Only the authorized Software Owner Gmail ID can sign in here.'
        );
        return;
      }
      onAuthenticated({ ...data.admin, role: 'owner' }, 'owner', null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setError('Google sign-in popup was closed. Please try again.');
      } else {
        setError('Unable to sign in with Owner ID right now. Please allow popups and try again.');
      }
    } finally {
      setBusyMode('none');
    }
  };

  const busy = busyMode !== 'none';

  return (
    <div className="min-h-screen bg-white text-slate-900 relative flex flex-col items-center justify-center px-5 py-10">
      {/* Subtle Top-Right Owner Button */}
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleOwnerLogin()}
        title="Software Owner Login (Licenses & Updates)"
        className="absolute top-6 right-6 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
      >
        <Shield className="w-4 h-4 shrink-0" />
        <span>{busyMode === 'owner' ? 'Opening...' : 'Owner'}</span>
      </button>

      <div className="w-full max-w-md flex flex-col items-center text-center space-y-6">
        {/* Brand Logo & Title */}
        <div className="flex flex-col items-center gap-3">
          <div className="w-24 h-24 rounded-3xl bg-white shadow-[0_8px_30px_rgb(0,0,0,0.08)] border border-slate-100 p-2.5 flex items-center justify-center">
            <img
              src={LOGO_URL}
              alt="IDAI STORES 43"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              IDAI STORES 43
            </h1>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">
              Business &amp; Online Store Suite
            </p>
          </div>
        </div>

        {/* Heading */}
        <div className="space-y-1.5">
          <h2 className="text-2xl font-bold text-slate-900">
            Sign in to your workspace
          </h2>
          <p className="text-sm text-slate-500 max-w-sm">
            Sign in with your registered Gmail account to sync across devices.
          </p>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="w-full rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-left text-xs font-semibold text-rose-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Single Login with Gmail Button */}
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleGmailLogin()}
          className="w-full py-3.5 px-6 rounded-2xl bg-[#041f16] hover:bg-[#073123] disabled:opacity-60 text-white text-base font-bold shadow-lg shadow-emerald-950/15 inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
        >
          {busyMode === 'gmail' ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
              <span>Checking Registered Gmail...</span>
            </>
          ) : (
            <>
              <KeyRound className="w-4 h-4 text-emerald-400" />
              <span>Login with Gmail</span>
              <ArrowRight className="w-4 h-4 opacity-80" />
            </>
          )}
        </button>

        {/* Subtle Back to Store Link */}
        <button
          type="button"
          onClick={onBackToWebsite}
          className="text-xs font-semibold text-slate-500 hover:text-slate-900 inline-flex items-center gap-1.5 pt-2 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Online Store Website</span>
        </button>
      </div>
    </div>
  );
};
