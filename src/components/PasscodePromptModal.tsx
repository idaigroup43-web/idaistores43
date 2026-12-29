import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, X } from 'lucide-react';
import { BusinessProfile } from '../types';
import { verifyEditDeletePasscode } from '../utils/transactionLocks';

interface PasscodePromptModalProps {
  open: boolean;
  title?: string;
  description?: string;
  actionLabel?: string;
  biz: BusinessProfile;
  onVerified: () => void;
  onCancel: () => void;
}

export const PasscodePromptModal: React.FC<PasscodePromptModalProps> = ({
  open,
  title = 'Passcode Required',
  description = 'Enter your Edit / Delete passcode configured in Settings to continue.',
  actionLabel = 'Verify & Continue',
  biz,
  onVerified,
  onCancel,
}) => {
  const [input, setInput] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setInput('');
      setShowPass(false);
      setError('');
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = verifyEditDeletePasscode(biz, input);
    if (!res.ok) {
      setError(res.error || 'Incorrect passcode.');
      return;
    }
    setError('');
    onVerified();
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/55 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-[var(--app-border)] shadow-2xl w-full max-w-sm overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-[var(--app-border)] flex items-center justify-between bg-[var(--app-surface-muted)]">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </span>
            <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <p className="text-xs text-slate-600 leading-relaxed">{description}</p>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Enter Passcode
            </label>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                autoFocus
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Enter edit/delete passcode"
                className="w-full px-3 py-2 pr-9 text-sm border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-emerald-600"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[var(--app-border)] bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{actionLabel}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
