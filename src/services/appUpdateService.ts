export interface AppUpdateState {
  currentVersion: string;
  currentBuildId: string;
  latestVersion: string;
  latestBuildId: string;
  updateAvailable: boolean;
  swWaiting: boolean;
  checking: boolean;
  lastCheckedAt: string;
  checkMessage: string;
}

const CURRENT_VERSION =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '2.0.0';
const CURRENT_BUILD_ID =
  typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : `mbs-${CURRENT_VERSION}`;

let swRegistration: ServiceWorkerRegistration | null = null;
let swUpdateRunner: ((reloadPage?: boolean) => Promise<void>) | null = null;

let state: AppUpdateState = {
  currentVersion: CURRENT_VERSION,
  currentBuildId: CURRENT_BUILD_ID,
  latestVersion: CURRENT_VERSION,
  latestBuildId: CURRENT_BUILD_ID,
  updateAvailable: false,
  swWaiting: false,
  checking: false,
  lastCheckedAt: '',
  checkMessage: '',
};

const listeners = new Set<(next: AppUpdateState) => void>();

function emitState(patch: Partial<AppUpdateState>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn(state));
}

export function getAppUpdateState(): AppUpdateState {
  return state;
}

export function subscribeAppUpdate(listener: (next: AppUpdateState) => void): () => void {
  listeners.add(listener);
  listener(state);
  return () => {
    listeners.delete(listener);
  };
}

export function attachServiceWorkerHandlers(
  reg: ServiceWorkerRegistration | undefined,
  updateFn: (reloadPage?: boolean) => Promise<void>
): void {
  if (reg) {
    swRegistration = reg;
  }
  swUpdateRunner = updateFn;
}

export function markServiceWorkerNeedRefresh(
  updateFn: (reloadPage?: boolean) => Promise<void>
): void {
  swUpdateRunner = updateFn;
  emitState({
    swWaiting: true,
    updateAvailable: true,
    checkMessage: 'A new update is ready to install.',
  });
}

let lastAutoCheckTs = 0;

async function fetchRemoteVersionMeta(): Promise<{ version?: string; buildId?: string } | null> {
  const endpoints = [`/api/app-version?_t=${Date.now()}`, `/version.json?_t=${Date.now()}`];
  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) continue;
      const data = (await res.json()) as { version?: string; buildId?: string };
      if (data && (data.version || data.buildId)) {
        return data;
      }
    } catch {
      // try next endpoint
    }
  }
  return null;
}

export async function checkForAppUpdates(manual = false): Promise<AppUpdateState> {
  const now = Date.now();
  if (!manual && (state.checking || now - lastAutoCheckTs < 15000)) {
    return state;
  }
  if (!manual) {
    lastAutoCheckTs = now;
  }

  emitState({ checking: true, checkMessage: manual ? 'Checking for updates...' : state.checkMessage });

  try {
    if (swRegistration) {
      await swRegistration.update().catch(() => {});
      if (swRegistration.waiting) {
        emitState({
          swWaiting: true,
          updateAvailable: true,
        });
      }
    }

    const data = await fetchRemoteVersionMeta();
    if (data) {
      const remoteVersion = data.version || CURRENT_VERSION;
      const remoteBuild = data.buildId || CURRENT_BUILD_ID;
      let ackBuild = '';
      try {
        ackBuild = localStorage.getItem('idai_ack_build_id_v1') || '';
      } catch {
        // ignore storage errors
      }
      const isDevServer =
        (data as { devMode?: boolean }).devMode === true ||
        remoteBuild.endsWith('-dev');
      const isAcknowledged = Boolean(
        ackBuild && (ackBuild === remoteBuild || ackBuild === remoteVersion)
      );
      const versionChanged =
        !isAcknowledged &&
        !isDevServer &&
        remoteVersion !== CURRENT_VERSION;

      const hasUpdate = Boolean(
        (state.swWaiting || swRegistration?.waiting) && !isAcknowledged
      ) || versionChanged;
      emitState({
        latestVersion: remoteVersion,
        latestBuildId: remoteBuild,
        updateAvailable: hasUpdate,
        checking: false,
        lastCheckedAt: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        checkMessage: hasUpdate
          ? `New version (v${remoteVersion}) is available to install.`
          : `You're running the latest version (v${CURRENT_VERSION}).`,
      });
      return state;
    }
  } catch {
    // Offline or unreachable — preserve existing swWaiting status cleanly
  }

  const hasSwUpdate = Boolean(state.swWaiting || swRegistration?.waiting);
  emitState({
    checking: false,
    lastCheckedAt: new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
    checkMessage: hasSwUpdate
      ? 'A new update is ready to install.'
      : `You're running the latest version (v${CURRENT_VERSION}).`,
  });
  return state;
}

export async function installPendingAppUpdate(onBeforeReload?: () => void): Promise<void> {
  try {
    if (state.latestBuildId) {
      localStorage.setItem('idai_ack_build_id_v1', state.latestBuildId);
    }
  } catch {
    // ignore storage errors
  }

  if (onBeforeReload) {
    onBeforeReload();
  }

  emitState({ checking: true, updateAvailable: false, checkMessage: 'Installing update...' });

  if (swRegistration?.waiting) {
    try {
      swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    } catch {
      // ignore message failure
    }
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        regs.map(async (r) => {
          try {
            if (r.waiting) {
              r.waiting.postMessage({ type: 'SKIP_WAITING' });
            }
            await r.unregister();
          } catch {
            // ignore SW unregister error
          }
        })
      );
    } catch {
      // ignore SW enumeration error
    }
  }

  if (typeof caches !== 'undefined') {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {
      // ignore cache cleanup error
    }
  }

  try {
    const url = new URL(window.location.href);
    url.searchParams.set('_updated', String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}
