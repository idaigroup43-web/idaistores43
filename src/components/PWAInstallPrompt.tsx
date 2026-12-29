import React, { useState } from 'react';
import {
  Smartphone,
  Monitor,
  Download,
  WifiOff,
  Share,
  PlusSquare,
  X,
  ExternalLink,
  CheckCircle2,
  Copy,
  Check,
} from 'lucide-react';
import { usePWAInstall, useOnlineStatus } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'login' | 'sidebar';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, isDesktop, isInIframe, promptInstall } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) return null;

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await promptInstall();
      if (outcome !== 'accepted') {
        setGuideOpen(false);
      }
      return;
    }
    setGuideOpen(true);
  };

  const handleCopyUrl = async () => {
    if (!currentUrl || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <>
      {variant === 'login' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full py-2 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Monitor className="w-4 h-4 text-emerald-600" />
          <span>{isInstallable ? 'Install PC / Mobile Software' : 'Install on PC & Mobile Guide'}</span>
        </button>
      ) : variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleClick}
          title={
            isInstallable
              ? 'Install PC & Mobile Software (1-Click)'
              : 'Install IDAI STORES 43 on Windows / Mac PC & Mobile'
          }
          className="flex-1 px-2 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
        >
          {isDesktop ? (
            <Monitor className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          ) : (
            <Smartphone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          )}
          <span>{isInstallable ? 'Install App' : 'PC / Mobile'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          title={isInstallable ? 'Install PC / Mobile Software' : 'Install on PC & Mobile'}
          className="px-2.5 py-1.5 bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg text-emerald-100 hover:text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Monitor className="w-3.5 h-3.5 text-emerald-300" />
          <span className="hidden xl:inline">{isInstallable ? 'Install App' : 'PC / Mobile'}</span>
        </button>
      )}

      {guideOpen && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 text-slate-800 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/assets/aistudio/IDAI_STORES_43_Logo__removed__background__793919d5.png"
                  alt="IDAI STORES 43"
                  className="w-12 h-12 object-contain shrink-0"
                />
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Install IDAI STORES 43 (PC &amp; Mobile)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Windows / Mac Desktop Software &amp; Android / iPhone App (Offline Ready)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2.5">
                <div className="flex items-start gap-2">
                  <ExternalLink className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Preview frame ke andar browser ka <strong>Install Software</strong> button hidden hota hai. PC ya Mobile par 1-click install karne ke liye software ko direct naye tab me kholen:
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={currentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg text-xs transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Direct Tab to Install
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 font-semibold rounded-lg text-xs cursor-pointer transition-colors"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        URL Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy App URL
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* PC / Windows / Mac Software Installation */}
            <div className="space-y-2 bg-emerald-50/60 border border-emerald-200 rounded-xl p-4 text-xs text-slate-700">
              <div className="font-bold text-emerald-950 flex items-center gap-2">
                <Monitor className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Windows / Mac PC Software (Chrome ya Edge):</span>
              </div>
              <div className="flex items-start gap-2">
                <Download className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  1. Direct Chrome/Edge tab me address bar (URL box) ke right side <strong>Install (Monitor + Arrow)</strong> icon par click karen, ya Chrome Menu (<strong>⋮</strong>) → <strong>Cast, save, and share</strong> → <strong>Install page as app...</strong> par click karen.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  2. Edge me: Menu (<strong>⋯</strong>) → <strong>Apps</strong> → <strong>Install this site as an app</strong>. Desktop &amp; Start Menu me IDAI STORES 43 shortcut ban jayega aur bilkul desktop software ki tarah chalega.
                </span>
              </div>
            </div>

            {isIOS ? (
              <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-700">
                <div className="font-bold text-slate-900 flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>iPhone / iPad (Safari):</span>
                </div>
                <div className="flex items-center gap-2">
                  <Share className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    1. Safari ke niche <strong>Share</strong> button par tap karen.
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <PlusSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    2. Scroll kar ke <strong>&ldquo;Add to Home Screen&rdquo;</strong> select karen.
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>3. Top-right par &ldquo;Add&rdquo; tap karen — App icon home screen par aa jayega.</span>
                </div>
              </div>
            ) : (
              <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-700">
                <div className="font-bold text-slate-900 flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Android Mobile App (Chrome):</span>
                </div>
                <div className="flex items-start gap-2">
                  <Download className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    1. Direct Chrome tab me Menu (<strong>⋮</strong>) par tap karen.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <PlusSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    2. <strong>&ldquo;Install app&rdquo;</strong> / <strong>&ldquo;Add to Home screen&rdquo;</strong> select kar ke confirm karen.
                  </span>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              {isInstallable && (
                <button
                  type="button"
                  onClick={async () => {
                    await promptInstall();
                    setGuideOpen(false);
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl cursor-pointer flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Install PC / Mobile App Now
                </button>
              )}
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-full bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-lg border border-amber-300"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Offline Mode — Local Billing &amp; Khata Active</span>
    </div>
  );
};
