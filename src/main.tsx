import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { FirebaseErrorBoundary } from './components/FirebaseErrorBoundary.tsx';
import {
  attachServiceWorkerHandlers,
  checkForAppUpdates,
  markServiceWorkerNeedRefresh,
} from './services/appUpdateService.ts';
import './index.css';

// Two-tier Google Maps quota/auth error listener for graceful Demo Key fallback banner
if (typeof window !== 'undefined') {
  const dispatchGmpError = (reason: string) => {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded', { detail: { reason } }));
  };
  (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
    dispatchGmpError('auth_failure');
  };
  const origConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const joined = args.map((a) => (typeof a === 'string' ? a : String(a ?? ''))).join(' ');
    if (/OverQuotaMapError|QuotaExceeded|InvalidKeyMapError|ApiNotActivatedMapError/i.test(joined)) {
      dispatchGmpError(joined.slice(0, 120));
    }
    origConsoleError(...args);
  };
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      // Never auto-reload while customer is working — notify UI so customer chooses when to update
      markServiceWorkerNeedRefresh(updateSW);
    },
    onRegisteredSW(_swUrl, registration) {
      attachServiceWorkerHandlers(registration, updateSW);
      if (registration) {
        window.setInterval(() => {
          void checkForAppUpdates(false);
        }, 90 * 1000);
      }
    },
    onRegisterError() {
      // Gracefully ignore SW registration failures inside restricted contexts
    },
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdates(false);
    }
  });
  window.addEventListener('focus', () => {
    void checkForAppUpdates(false);
  });
  window.addEventListener('online', () => {
    void checkForAppUpdates(false);
  });
}

createRoot(document.getElementById('root')!).render(
  <FirebaseErrorBoundary>
    <App />
  </FirebaseErrorBoundary>
);
