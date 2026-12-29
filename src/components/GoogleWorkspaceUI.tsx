import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, LogOut, X } from 'lucide-react';
import {
  clearWorkspaceToken,
  connectGoogleWorkspace,
  getWorkspaceAuthSnapshot,
  subscribeWorkspaceAuth,
  WorkspaceAuthSnapshot,
} from '../services/googleWorkspaceService';

export function useGoogleWorkspaceAuth(): WorkspaceAuthSnapshot {
  const [snap, setSnap] = useState<WorkspaceAuthSnapshot>(() => getWorkspaceAuthSnapshot());
  useEffect(() => subscribeWorkspaceAuth(setSnap), []);
  return snap;
}

export const GoogleLogoSvg: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

export const GoogleWorkspaceConnectButton: React.FC<{
  compact?: boolean;
  label?: string;
  onConnected?: (snap: WorkspaceAuthSnapshot) => void;
  onError?: (msg: string) => void;
}> = ({ compact = false, label = 'Connect Google', onConnected, onError }) => {
  const authSnap = useGoogleWorkspaceAuth();
  const [busy, setBusy] = useState(false);

  const handleConnect = async () => {
    setBusy(true);
    try {
      const snap = await connectGoogleWorkspace();
      onConnected?.(snap);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed. Please try again.';
      onError?.(msg);
    } finally {
      setBusy(false);
    }
  };

  if (authSnap.connected) {
    return (
      <div
        className={`inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-xs'
        }`}
      >
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span className="font-semibold truncate max-w-[180px]">
          {authSnap.email || 'Google Connected'}
        </span>
        <button
          type="button"
          onClick={() => clearWorkspaceToken()}
          className="ml-1 p-0.5 text-emerald-700 hover:text-rose-600 cursor-pointer"
          title="Disconnect Google Workspace"
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        void handleConnect();
      }}
      className={`inline-flex items-center justify-center gap-2 bg-white text-slate-700 border border-slate-300 rounded-lg font-medium shadow-2xs hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60 ${
        compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2 text-xs'
      }`}
    >
      <GoogleLogoSvg className="w-4 h-4 shrink-0" />
      <span>{busy ? 'Connecting...' : label}</span>
    </button>
  );
};

export const WorkspaceConfirmModal: React.FC<{
  open: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  description,
  details,
  confirmLabel = 'Confirm',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 ${danger ? 'text-rose-600' : 'text-amber-600'}`}
            />
            <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-700 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-3 text-xs text-slate-600">
          <p className="leading-relaxed">{description}</p>
          {details && details.length > 0 && (
            <ul className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 space-y-1 text-slate-700 font-medium">
              {details.map((line, i) => (
                <li key={i}>• {line}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-3.5 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`px-4 py-1.5 text-xs font-bold text-white rounded-lg cursor-pointer disabled:opacity-60 ${
              danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
