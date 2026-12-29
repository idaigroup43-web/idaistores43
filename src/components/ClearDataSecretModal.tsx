import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, ShieldAlert, X } from 'lucide-react';

export const ClearDataSecretModal: React.FC<{
  open: boolean;
  scopeKey: string;
  onClose: () => void;
  onExecuteClear: (resetAllCompanies: boolean) => void;
}> = ({ open, scopeKey, onClose, onExecuteClear }) => {
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(false);
  const [mode, setMode] = useState<'verify' | 'setup' | 'change'>('verify');
  const [verified, setVerified] = useState(false);

  const [passwordInput, setPasswordInput] = useState('');
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setVerified(false);
    setPasswordInput('');
    setCurrentPwd('');
    setNewPwd('');
    setConfirmPwd('');
    setErrorMsg('');
    setSuccessMsg('');
    setLoading(true);
    fetch(`/api/security/clear-data-password/status?scopeKey=${encodeURIComponent(scopeKey || 'default')}`, {
      cache: 'no-store',
    })
      .then((r) => r.json())
      .then((d: { configured?: boolean }) => {
        const isSet = Boolean(d?.configured);
        setConfigured(isSet);
        setMode(isSet ? 'verify' : 'setup');
      })
      .catch(() => {
        setConfigured(false);
        setMode('setup');
      })
      .finally(() => setLoading(false));
  }, [open, scopeKey]);

  if (!open) return null;

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (newPwd.length < 6) {
      setErrorMsg('Secret password kam az kam 6 characters ka hona chahiye.');
      return;
    }
    if (newPwd !== confirmPwd) {
      setErrorMsg('Dono password match nahi kar rahe.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/security/clear-data-password/set', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scopeKey: scopeKey || 'default',
          currentPassword: mode === 'change' ? currentPwd : '',
          newPassword: newPwd,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Could not save secret password.');
        return;
      }
      setConfigured(true);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setMode('verify');
      setSuccessMsg(
        'Shopkeeper secret password saved! Ab data clear karne ke liye yehi password enter karein.'
      );
    } catch {
      setErrorMsg('Server se rabta nahi ho saka. Dobara koshish karein.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!passwordInput) {
      setErrorMsg('Shopkeeper ka khaas password dalein.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/security/clear-data-password/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scopeKey: scopeKey || 'default',
          password: passwordInput,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Galat password! Sirf shopkeeper ka khaas password dalein.');
        return;
      }
      setVerified(true);
      setSuccessMsg('Password verified. Ab neeche se Clear option select karein.');
    } catch {
      setErrorMsg('Verification error. Dobara koshish karein.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 text-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
              {verified ? <ShieldAlert className="w-4.5 h-4.5" /> : <Lock className="w-4.5 h-4.5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-rose-700">Clear Business Data</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Protected by Shopkeeper Secret Password
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-slate-400">Checking security status...</div>
        ) : verified ? (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
              <div className="font-bold">Warning: Ye action undo nahi ho sakta.</div>
              <div>
                Tamam Sale, Purchase, Parties, Items, Banks, Expenses aur sector entries clear ho jayengi aur Cloud par save ho jayegi.
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => onExecuteClear(false)}
                className="w-full py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                Clear Current Business Data (Keep Staff &amp; Roles)
              </button>
              <button
                type="button"
                onClick={() => onExecuteClear(true)}
                className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                Full Software Reset (All Companies, Banks &amp; Users Clear)
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : mode === 'setup' || mode === 'change' ? (
          <form onSubmit={(e) => void handleSetPassword(e)} className="space-y-3">
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {mode === 'setup'
                ? 'Pehli dafa apna khaas Shopkeeper Secret Password set karein. Is password ke baghair koi bhi business data clear nahi kar sakega.'
                : 'Purana secret password verify kar ke naya password set karein.'}
            </div>

            {mode === 'change' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Current Secret Password *
                </label>
                <input
                  type="password"
                  required
                  value={currentPwd}
                  onChange={(e) => setCurrentPwd(e.target.value)}
                  placeholder="Enter current secret password"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-rose-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                New Secret Password (min 6 chars) *
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="Shopkeeper only secret password"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Confirm Secret Password *
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                placeholder="Re-enter secret password"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-rose-500"
              />
            </div>

            {errorMsg && (
              <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                {errorMsg}
              </div>
            )}
            {successMsg && (
              <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
                {successMsg}
              </div>
            )}

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {busy ? 'Saving...' : mode === 'setup' ? 'Save Secret Password' : 'Update Secret Password'}
              </button>
              <button
                type="button"
                onClick={() => (mode === 'change' ? setMode('verify') : onClose())}
                className="w-full py-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
              >
                {mode === 'change' ? 'Back' : 'Cancel'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void handleVerifyPassword(e)} className="space-y-3">
            <p className="text-xs text-slate-600">
              Ye action bohat aham hai. Sirf <strong>Shopkeeper ka khaas secret password</strong> enter karein tab hi Clear options khulenge.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Shopkeeper Secret Password *
              </label>
              <input
                type="password"
                required
                autoFocus
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter secret password"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-rose-500"
              />
            </div>

            {errorMsg && (
              <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                {errorMsg}
              </div>
            )}
            {successMsg && (
              <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
                {successMsg}
              </div>
            )}

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                {busy ? 'Verifying...' : 'Verify Secret Password'}
              </button>
              <div className="flex items-center justify-between gap-2 pt-1">
                {configured && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setSuccessMsg('');
                      setMode('change');
                    }}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                  >
                    Change Secret Password
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="ml-auto px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
