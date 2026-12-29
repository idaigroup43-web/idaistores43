import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Mail,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AppUpdateState,
  checkForAppUpdates,
  installPendingAppUpdate,
} from '../services/appUpdateService';
import type { LicensingSupportConfig } from '../services/licenseService';

interface AboutUpdatesModalProps {
  mode: 'about' | 'check_result' | 'support';
  updateState: AppUpdateState;
  supportConfig: LicensingSupportConfig;
  onBeforeUpdateInstall: () => void;
  onClose: () => void;
  onSwitchMode: (mode: 'about' | 'check_result' | 'support') => void;
}

export const AboutUpdatesModal: React.FC<AboutUpdatesModalProps> = ({
  mode,
  updateState,
  supportConfig,
  onBeforeUpdateInstall,
  onClose,
  onSwitchMode,
}) => {
  const [installing, setInstalling] = useState(false);

  const handleCheckClick = async () => {
    onSwitchMode('check_result');
    await checkForAppUpdates(true);
  };

  const handleInstallClick = async () => {
    setInstalling(true);
    await installPendingAppUpdate(onBeforeUpdateInstall);
  };

  const whatsappDigits = supportConfig.supportWhatsApp.replace(/[^0-9]/g, '');

  if (mode === 'support') {
    return (
      <div
        className="no-print fixed inset-0 z-[105] bg-slate-950/55 backdrop-blur-[1px] flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden text-slate-800"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">IDAI STORES 43 Support</h3>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-5 space-y-4 text-xs">
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4 space-y-1.5">
              <div className="font-bold text-emerald-950 text-sm">{supportConfig.supportName}</div>
              <p className="text-slate-600 leading-relaxed">{supportConfig.pricingNote}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {whatsappDigits && (
                <a
                  href={`https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
                    `Hello ${supportConfig.supportName}, I need support for IDAI STORES 43 v${updateState.currentVersion}.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-w-[140px] px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" /> WhatsApp Support
                </a>
              )}
              <a
                href={`mailto:${supportConfig.supportEmail}?subject=${encodeURIComponent(
                  `IDAI STORES 43 v${updateState.currentVersion} Support`
                )}`}
                className="flex-1 min-w-[140px] px-3.5 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-xl font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Mail className="w-4 h-4 text-emerald-700" /> {supportConfig.supportEmail}
              </a>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'check_result') {
    const hasUpdate = updateState.updateAvailable || updateState.swWaiting;
    return (
      <div
        className="no-print fixed inset-0 z-[105] bg-slate-950/55 backdrop-blur-[1px] flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden text-slate-800"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              {updateState.checking
                ? 'Checking for Updates'
                : hasUpdate
                  ? 'New IDAI STORES 43 Update Available'
                  : 'No Updates'}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-6 space-y-5">
            {updateState.checking ? (
              <div className="flex items-center gap-4">
                <div className="w-11 h-11 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <RefreshCw className="w-5 h-5 animate-spin" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Checking for updates...
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Checking latest IDAI STORES 43 release safely.
                  </div>
                </div>
              </div>
            ) : hasUpdate ? (
              <div className="space-y-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <Download className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-slate-900">
                      New version available (v{updateState.latestVersion})
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Install this update when you finish your current bill. Your accounts,
                      invoices, parties, and inventory will be saved before restarting.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-[11px] text-amber-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Safe Manual Update: IDAI STORES 43 never force-restarts while you are entering a bill.
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 rounded-full bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-base font-bold text-sky-700">
                    You&apos;re running the latest version
                  </div>
                  <div className="text-xs text-slate-600 mt-1 font-mono-num">
                    Current version: {updateState.currentVersion}
                  </div>
                  {updateState.lastCheckedAt && (
                    <div className="text-[11px] text-slate-400 mt-1">
                      Last checked at {updateState.lastCheckedAt}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              {hasUpdate && !updateState.checking ? (
                <>
                  <button
                    type="button"
                    disabled={installing}
                    onClick={onClose}
                    className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    Later (Keep Working)
                  </button>
                  <button
                    type="button"
                    disabled={installing}
                    onClick={() => void handleInstallClick()}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    {installing ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Installing...
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" /> Save &amp; Install Update
                      </>
                    )}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  OK
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Default: 'about' dialog (About MBS)
  return (
    <div
      className="no-print fixed inset-0 z-[105] bg-slate-950/55 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden text-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">About IDAI STORES 43</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-start gap-4">
            <img
              src="/assets/aistudio/IDAI_STORES_43_Logo__removed__background__793919d5.png"
              alt="IDAI STORES 43"
              className="w-14 h-14 object-contain shrink-0"
            />
            <div className="space-y-1 min-w-0">
              <h4 className="text-lg font-bold text-[#5f7f35] font-mono-num">
                IDAI STORES 43 v{updateState.currentVersion}
              </h4>
              <div className="text-xs font-semibold text-slate-800">
                Purpose Is More Important Than Need
              </div>
              <p className="text-xs text-slate-500">
                Accounting, Inventory, Billing, HR &amp; Treasury Software
              </p>
            </div>
          </div>

          {updateState.updateAvailable && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900 flex items-center justify-between gap-2">
              <span className="font-semibold">
                New update v{updateState.latestVersion} is ready!
              </span>
              <button
                type="button"
                onClick={() => void handleCheckClick()}
                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold cursor-pointer shrink-0"
              >
                Install Now
              </button>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold rounded-xl cursor-pointer"
            >
              OK
            </button>
            <button
              type="button"
              onClick={() => void handleCheckClick()}
              className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Check for Updates
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
