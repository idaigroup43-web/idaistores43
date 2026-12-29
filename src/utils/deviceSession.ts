import type { DeviceSessionRecord } from '../types';

const DEVICE_ID_STORAGE_KEY = 'idai_device_id_v1';
const MAX_DEVICE_SESSIONS = 24;

export function getOrCreateLocalDeviceId(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
      if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
        return existing;
      }
      const next = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, next);
      return next;
    }
  } catch {
    // ignore storage errors
  }
  return `dev_${Date.now().toString(36)}_tmp`;
}

export function detectCurrentDeviceMeta(): {
  browser: string;
  os: string;
  deviceType: 'desktop' | 'mobile';
  label: string;
} {
  if (typeof navigator === 'undefined') {
    return { browser: 'Browser', os: 'Unknown', deviceType: 'desktop', label: 'Browser' };
  }
  const ua = navigator.userAgent || '';
  const isMobile =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) ||
    (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth <= 768 && 'ontouchstart' in window);

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Device';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return {
    browser,
    os,
    deviceType: isMobile ? 'mobile' : 'desktop',
    label: `${browser} on ${os}`,
  };
}

export function getLocalTimezoneLabel(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz ? tz.replace(/_/g, ' ') : '';
  } catch {
    return '';
  }
}

export async function fetchDeviceLocationHint(): Promise<{
  location: string;
  timezone: string;
}> {
  const tz = getLocalTimezoneLabel();
  try {
    const res = await fetch('/api/device/location', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { location?: string };
      const loc = (data.location || '').trim();
      if (loc) return { location: loc, timezone: tz };
    }
  } catch {
    // ignore network failure
  }
  return { location: tz || '', timezone: tz };
}

export function buildDeviceSessionRecord(
  status: 'active' | 'signed_out',
  existing?: DeviceSessionRecord | null,
  nowTs: number = Date.now(),
  email?: string,
  extra?: { location?: string; timezone?: string; lat?: number; lng?: number }
): DeviceSessionRecord {
  const deviceId = existing?.id || getOrCreateLocalDeviceId();
  const meta = detectCurrentDeviceMeta();
  const safeNow = Math.max(1, Math.floor(nowTs));
  const tz = extra?.timezone || existing?.timezone || getLocalTimezoneLabel();
  return {
    id: deviceId,
    label: meta.label,
    browser: meta.browser,
    os: meta.os,
    deviceType: meta.deviceType,
    status,
    email: email || existing?.email || '',
    location: extra?.location || existing?.location || tz || undefined,
    timezone: tz || undefined,
    lat: typeof extra?.lat === 'number' ? extra.lat : existing?.lat,
    lng: typeof extra?.lng === 'number' ? extra.lng : existing?.lng,
    signedInAt: status === 'active' && existing?.status === 'signed_out'
      ? safeNow
      : existing?.signedInAt || safeNow,
    lastActiveAt: safeNow,
    signedOutAt: status === 'signed_out' ? safeNow : undefined,
    updatedAt: safeNow,
    deleted: status === 'signed_out' ? true : false,
    deletedAt: status === 'signed_out' ? safeNow : undefined,
  };
}

export function upsertDeviceSessionList(
  existingList: readonly DeviceSessionRecord[] | undefined | null,
  nextRec: DeviceSessionRecord
): DeviceSessionRecord[] {
  const map = new Map<string, DeviceSessionRecord>();
  for (const r of existingList || []) {
    if (r?.id) map.set(r.id, r);
  }
  map.set(nextRec.id, nextRec);

  const sorted = Array.from(map.values()).sort((a, b) => {
    if (a.deleted && !b.deleted) return 1;
    if (b.deleted && !a.deleted) return -1;
    if (a.status === 'active' && b.status !== 'active') return -1;
    if (b.status === 'active' && a.status !== 'active') return 1;
    return (b.lastActiveAt || b.updatedAt || 0) - (a.lastActiveAt || a.updatedAt || 0);
  });
  return sorted.slice(0, MAX_DEVICE_SESSIONS);
}

export function removeDeviceSessionList(
  existingList: readonly DeviceSessionRecord[] | undefined | null,
  targetDeviceId: string,
  nowTs: number = Date.now()
): DeviceSessionRecord[] {
  const safeNow = Math.max(1, Math.floor(nowTs));
  const list = existingList || [];
  let found = false;
  const next = list.map((r) => {
    if (r.id !== targetDeviceId) return r;
    found = true;
    return {
      ...r,
      status: 'signed_out' as const,
      signedOutAt: safeNow,
      lastActiveAt: safeNow,
      updatedAt: safeNow,
      deleted: true,
      deletedAt: safeNow,
    };
  });
  if (!found && targetDeviceId) {
    next.push({
      ...buildDeviceSessionRecord('signed_out', null, safeNow),
      id: targetDeviceId,
      deleted: true,
      deletedAt: safeNow,
    });
  }
  return next.slice(0, MAX_DEVICE_SESSIONS);
}

export function formatDeviceLastSeen(
  ts: number | undefined,
  status: 'active' | 'signed_out',
  isCurrentDevice: boolean,
  nowTs: number = Date.now()
): string {
  if (isCurrentDevice && status === 'active') return 'Active now';
  if (!ts || !Number.isFinite(ts)) return status === 'active' ? 'Active' : 'Signed out';
  const diffSec = Math.max(0, Math.floor((nowTs - ts) / 1000));
  if (diffSec < 90) return status === 'active' ? 'Active now' : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}
