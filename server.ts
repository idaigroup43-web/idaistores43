import express from 'express';
import type { Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import zlib from 'zlib';
import pino from 'pino';
import { GoogleGenAI } from '@google/genai';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  isJidBroadcast,
  makeCacheableSignalKeyStore,
  proto,
  useMultiFileAuthState,
  type CacheStore,
} from '@whiskeysockets/baileys';

type WaConnStatus = 'disconnected' | 'connecting' | 'qr' | 'connected';

function createMemoryCacheStore(ttlMs: number, maxEntries = 2000): CacheStore {
  const store = new Map<string, { value: unknown; expiresAt: number }>();

  const prune = () => {
    const now = Date.now();
    for (const [k, entry] of store.entries()) {
      if (entry.expiresAt <= now) {
        store.delete(k);
      }
    }
    while (store.size > maxEntries) {
      const oldestKey = store.keys().next().value;
      if (oldestKey === undefined) break;
      store.delete(oldestKey);
    }
  };

  return {
    get<T>(key: string): T | undefined {
      const entry = store.get(key);
      if (!entry) return undefined;
      if (entry.expiresAt <= Date.now()) {
        store.delete(key);
        return undefined;
      }
      return entry.value as T;
    },
    set<T>(key: string, value: T): void {
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
      if (store.size > maxEntries) {
        prune();
      }
    },
    del(key: string): void {
      store.delete(key);
    },
    flushAll(): void {
      store.clear();
    },
  };
}

interface WaSessionHolder {
  bizId: string;
  status: WaConnStatus;
  qr: string | null;
  phone: string | null;
  name: string | null;
  lastError: string | null;
  connectedAt: string | null;
  sock: ReturnType<typeof makeWASocket> | null;
  connectingPromise: Promise<void> | null;
  messageStore: Map<string, Uint8Array>;
  messageAckMap: Map<string, number>;
  msgRetryCounterCache: CacheStore;
  userDevicesCache: CacheStore;
  mediaCache: CacheStore;
  placeholderResendCache: CacheStore;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
}

const sessions = new Map<string, WaSessionHolder>();
const SESSION_ROOT = path.resolve(process.cwd(), '.wa-sessions');
const waLogger = pino({ level: 'silent' });

const COUNTRY_CALLING_CODES: Record<string, string> = {
  pakistan: '92',
  oman: '968',
  uae: '971',
  'united arab emirates': '971',
  'saudi arabia': '966',
  ksa: '966',
  qatar: '974',
  kuwait: '965',
  bahrain: '973',
  india: '91',
  bangladesh: '880',
  uk: '44',
  'united kingdom': '44',
  usa: '1',
  'united states': '1',
  canada: '1',
  malaysia: '60',
  indonesia: '62',
  turkey: '90',
};

function sanitizeBizId(raw: string): string {
  return (raw || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'default';
}

function sanitizePdfFilename(raw: string): string {
  const base = path.basename(String(raw || 'Invoice.pdf'))
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 96);
  const nonEmpty = base || 'Invoice.pdf';
  return nonEmpty.toLowerCase().endsWith('.pdf') ? nonEmpty : `${nonEmpty}.pdf`;
}

function normalizeWhatsAppPhone(rawPhone: string, country?: string): string {
  let digits = (rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  const code = COUNTRY_CALLING_CODES[(country || 'Pakistan').trim().toLowerCase()] || '92';
  if (digits.startsWith('0')) {
    digits = code + digits.slice(1);
  } else if (
    code === '92' &&
    digits.length === 10 &&
    digits.startsWith('3')
  ) {
    digits = '92' + digits;
  } else if (
    code === '968' &&
    digits.length === 8
  ) {
    digits = '968' + digits;
  }
  return digits;
}

function getAuthDir(bizId: string): string {
  const safeId = sanitizeBizId(bizId);
  const resolved = path.resolve(SESSION_ROOT, safeId);
  if (!resolved.startsWith(SESSION_ROOT + path.sep)) {
    throw new Error('Invalid session path');
  }
  return resolved;
}

function cacheSentMessage(holder: WaSessionHolder, messageId: string | null | undefined, message: proto.IMessage | null | undefined) {
  if (!messageId || !message) return;
  try {
    const encoded = proto.Message.encode(proto.Message.fromObject(message)).finish();
    holder.messageStore.set(messageId, encoded);
    while (holder.messageStore.size > 500) {
      const oldest = holder.messageStore.keys().next().value;
      if (oldest === undefined) break;
      holder.messageStore.delete(oldest);
    }
  } catch {
    // ignore serialization edge cases
  }
}

function getCachedMessage(holder: WaSessionHolder, messageId: string | null | undefined): proto.IMessage | undefined {
  if (!messageId) return undefined;
  const bytes = holder.messageStore.get(messageId);
  if (!bytes) return undefined;
  try {
    return proto.Message.decode(bytes);
  } catch {
    return undefined;
  }
}

function getOrCreateHolder(rawBizId: string): WaSessionHolder {
  const bizId = sanitizeBizId(rawBizId);
  let holder = sessions.get(bizId);
  if (!holder) {
    holder = {
      bizId,
      status: 'disconnected',
      qr: null,
      phone: null,
      name: null,
      lastError: null,
      connectedAt: null,
      sock: null,
      connectingPromise: null,
      messageStore: new Map(),
      messageAckMap: new Map(),
      msgRetryCounterCache: createMemoryCacheStore(60 * 60 * 1000, 2000),
      userDevicesCache: createMemoryCacheStore(5 * 60 * 1000, 1000),
      mediaCache: createMemoryCacheStore(10 * 60 * 1000, 200),
      placeholderResendCache: createMemoryCacheStore(60 * 60 * 1000, 1000),
      reconnectTimer: null,
    };
    sessions.set(bizId, holder);
  }
  return holder;
}

async function resolveTargetJid(holder: WaSessionHolder, normalizedPhone: string): Promise<string> {
  const sock = holder.sock;
  if (!sock) {
    return `${normalizedPhone}@s.whatsapp.net`;
  }
  let jid = `${normalizedPhone}@s.whatsapp.net`;
  try {
    const lookup = await sock.onWhatsApp(normalizedPhone);
    if (Array.isArray(lookup) && lookup.length > 0) {
      if (lookup[0]?.exists === false) {
        throw new Error(`+${normalizedPhone} is not registered on WhatsApp.`);
      }
      if (lookup[0]?.jid) {
        jid = lookup[0].jid;
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('not registered on WhatsApp')) {
      throw err;
    }
    // Proceed with standard phone JID if onWhatsApp query temporarily fails
  }

  return jid;
}

async function waitForMessageAck(holder: WaSessionHolder, messageId: string | null | undefined, timeoutMs = 2500): Promise<number | null> {
  if (!messageId) return null;
  const existing = holder.messageAckMap.get(messageId);
  if (typeof existing === 'number' && existing >= 2) {
    return existing;
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 120));
    const current = holder.messageAckMap.get(messageId);
    if (typeof current === 'number' && current >= 2) {
      return current;
    }
  }
  return holder.messageAckMap.get(messageId) ?? null;
}

async function startWhatsAppSocket(rawBizId: string, forceReset = false): Promise<WaSessionHolder> {
  const holder = getOrCreateHolder(rawBizId);
  const authDir = getAuthDir(holder.bizId);

  if (holder.reconnectTimer) {
    clearTimeout(holder.reconnectTimer);
    holder.reconnectTimer = null;
  }

  if (forceReset) {
    try {
      holder.sock?.end(undefined);
    } catch {
      // ignore socket end error
    }
    holder.sock = null;
    holder.connectingPromise = null;
    holder.qr = null;
    holder.phone = null;
    holder.name = null;
    holder.lastError = null;
    holder.status = 'disconnected';
    holder.messageStore.clear();
    holder.messageAckMap.clear();
    holder.msgRetryCounterCache.flushAll();
    holder.userDevicesCache.flushAll();
    holder.mediaCache.flushAll();
    holder.placeholderResendCache.flushAll();
    if (fs.existsSync(authDir)) {
      fs.rmSync(authDir, { recursive: true, force: true });
    }
  }

  if (holder.status === 'connected' && holder.sock) {
    return holder;
  }

  if (holder.connectingPromise) {
    await holder.connectingPromise;
    return holder;
  }

  holder.status = 'connecting';
  holder.lastError = null;

  holder.connectingPromise = (async () => {
    try {
      fs.mkdirSync(authDir, { recursive: true });
      const { state, saveCreds } = await useMultiFileAuthState(authDir);
      let version: [number, number, number] | undefined;
      try {
        const latest = await fetchLatestBaileysVersion();
        version = latest.version;
      } catch {
        // Fallback to bundled Baileys version if version endpoint times out
      }

      const createSocket =
        (makeWASocket as unknown as { default?: typeof makeWASocket }).default || makeWASocket;
      const sock = createSocket({
        ...(version ? { version } : {}),
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, waLogger),
        },
        logger: waLogger,
        printQRInTerminal: false,
        browser: Browsers.ubuntu('Chrome'),
        syncFullHistory: false,
        markOnlineOnConnect: true,
        emitOwnEvents: true,
        generateHighQualityLinkPreview: false,
        msgRetryCounterCache: holder.msgRetryCounterCache,
        userDevicesCache: holder.userDevicesCache,
        mediaCache: holder.mediaCache,
        placeholderResendCache: holder.placeholderResendCache,
        shouldIgnoreJid: (jid) => isJidBroadcast(jid),
        getMessage: async (key) => getCachedMessage(holder, key?.id),
      });

      holder.sock = sock;
      sock.ev.on('creds.update', saveCreds);

      sock.ev.on('messages.upsert', ({ messages }) => {
        for (const msg of messages) {
          if (msg.key?.id && msg.message) {
            cacheSentMessage(holder, msg.key.id, msg.message);
          }
        }
      });

      sock.ev.on('messages.update', (updates) => {
        for (const item of updates) {
          const msgId = item.key?.id;
          const status = item.update?.status;
          if (msgId && typeof status === 'number') {
            holder.messageAckMap.set(msgId, status);
            while (holder.messageAckMap.size > 500) {
              const oldest = holder.messageAckMap.keys().next().value;
              if (oldest === undefined) break;
              holder.messageAckMap.delete(oldest);
            }
          }
        }
      });

      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        };

        const timer = setTimeout(() => finish(), 9000);

        sock.ev.on('connection.update', (update) => {
          const { connection, lastDisconnect, qr } = update;

          if (qr) {
            holder.qr = qr;
            holder.status = 'qr';
            holder.lastError = null;
            clearTimeout(timer);
            finish();
          }

          if (connection === 'open') {
            const rawId = sock.user?.id || '';
            const cleanPhone = rawId.split(':')[0]?.split('@')[0] || '';
            holder.status = 'connected';
            holder.qr = null;
            holder.phone = cleanPhone ? `+${cleanPhone}` : 'Connected';
            holder.name = sock.user?.name || 'WhatsApp Linked Device';
            holder.connectedAt = new Date().toLocaleString();
            holder.lastError = null;
            clearTimeout(timer);
            finish();
          }

          if (connection === 'close') {
            const statusCode =
              (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output
                ?.statusCode || 0;
            const shouldReconnect =
              statusCode === DisconnectReason.restartRequired ||
              statusCode === DisconnectReason.connectionLost ||
              statusCode === DisconnectReason.timedOut;

            if (statusCode === DisconnectReason.loggedOut) {
              holder.status = 'disconnected';
              holder.qr = null;
              holder.phone = null;
              holder.name = null;
              holder.sock = null;
              holder.lastError = 'WhatsApp logged out from phone. Please scan QR again.';
              holder.messageStore.clear();
              holder.messageAckMap.clear();
              holder.msgRetryCounterCache.flushAll();
              holder.userDevicesCache.flushAll();
              if (fs.existsSync(authDir)) {
                fs.rmSync(authDir, { recursive: true, force: true });
              }
              clearTimeout(timer);
              finish();
            } else if (shouldReconnect) {
              try {
                sock.end(undefined);
              } catch {
                // ignore socket close cleanup
              }
              holder.sock = null;
              holder.connectingPromise = null;
              holder.status = 'connecting';
              if (holder.reconnectTimer) {
                clearTimeout(holder.reconnectTimer);
              }
              holder.reconnectTimer = setTimeout(() => {
                holder.reconnectTimer = null;
                startWhatsAppSocket(holder.bizId, false).catch(() => {});
              }, 800);
              clearTimeout(timer);
              finish();
            } else {
              holder.status = 'disconnected';
              holder.qr = null;
              holder.sock = null;
              holder.lastError =
                (lastDisconnect?.error as Error | undefined)?.message ||
                'WhatsApp connection closed. Click Retry QR.';
              clearTimeout(timer);
              finish();
            }
          }
        });
      });
    } catch (err) {
      holder.status = 'disconnected';
      holder.lastError = err instanceof Error ? err.message : 'Failed to initialize WhatsApp.';
    } finally {
      holder.connectingPromise = null;
    }
  })();

  await holder.connectingPromise;
  return holder;
}

function serializeHolder(holder: WaSessionHolder) {
  return {
    bizId: holder.bizId,
    status: holder.status,
    qr: holder.qr,
    phone: holder.phone,
    name: holder.name,
    connectedAt: holder.connectedAt,
    lastError: holder.lastError,
  };
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/whatsapp/health', (_req: Request, res: Response) => {
    res.json({ ok: true, engine: 'baileys' });
  });

  app.get('/api/whatsapp/status', async (req: Request, res: Response) => {
    const bizId = sanitizeBizId(String(req.query.bizId || 'default'));
    const holder = getOrCreateHolder(bizId);
    const credsPath = path.join(getAuthDir(bizId), 'creds.json');
    if (holder.status === 'disconnected' && !holder.sock && fs.existsSync(credsPath)) {
      await startWhatsAppSocket(bizId, false);
    }
    res.json(serializeHolder(getOrCreateHolder(bizId)));
  });

  app.post('/api/whatsapp/connect', async (req: Request, res: Response) => {
    const bizId = sanitizeBizId(String(req.body?.bizId || 'default'));
    const forceReset = Boolean(req.body?.reset);
    const holder = await startWhatsAppSocket(bizId, forceReset);
    res.json(serializeHolder(holder));
  });

  app.post('/api/whatsapp/disconnect', async (req: Request, res: Response) => {
    const bizId = sanitizeBizId(String(req.body?.bizId || 'default'));
    const holder = getOrCreateHolder(bizId);
    if (holder.reconnectTimer) {
      clearTimeout(holder.reconnectTimer);
      holder.reconnectTimer = null;
    }
    try {
      await holder.sock?.logout();
    } catch {
      // ignore if already closed
    }
    try {
      holder.sock?.end(undefined);
    } catch {
      // ignore
    }
    holder.sock = null;
    holder.status = 'disconnected';
    holder.qr = null;
    holder.phone = null;
    holder.name = null;
    holder.connectedAt = null;
    holder.lastError = null;
    holder.messageStore.clear();
    holder.messageAckMap.clear();
    holder.msgRetryCounterCache.flushAll();
    holder.userDevicesCache.flushAll();
    holder.mediaCache.flushAll();
    holder.placeholderResendCache.flushAll();
    const authDir = getAuthDir(bizId);
    if (fs.existsSync(authDir)) {
      fs.rmSync(authDir, { recursive: true, force: true });
    }
    res.json(serializeHolder(holder));
  });

  app.post('/api/whatsapp/send-pdf', async (req: Request, res: Response) => {
    const bizId = sanitizeBizId(String(req.body?.bizId || 'default'));
    const rawPhone = String(req.body?.phone || '');
    const country = String(req.body?.country || 'Pakistan');
    const safeFilename = sanitizePdfFilename(String(req.body?.filename || 'Invoice.pdf'));
    const pdfBase64 = String(req.body?.pdfBase64 || '');
    const caption = String(req.body?.caption || '').trim().slice(0, 1024);

    const holder = getOrCreateHolder(bizId);
    if (holder.status !== 'connected' || !holder.sock) {
      res.status(400).json({
        ok: false,
        error: 'WhatsApp is not connected. Please scan the QR code under Linked Devices first.',
      });
      return;
    }

    const normalized = normalizeWhatsAppPhone(rawPhone, country);
    if (!normalized || normalized.length < 8) {
      res.status(400).json({
        ok: false,
        error: 'Please enter a valid customer WhatsApp number with country code (e.g. 923001234567 or 03001234567).',
      });
      return;
    }

    if (!pdfBase64) {
      res.status(400).json({ ok: false, error: 'PDF data is missing.' });
      return;
    }

    try {
      const cleanB64 = pdfBase64.replace(/^data:application\/pdf[^,]*,/, '');
      const buffer = Buffer.from(cleanB64, 'base64');
      if (!buffer.length || buffer.length > 15 * 1024 * 1024) {
        res.status(400).json({ ok: false, error: 'Generated PDF is empty or exceeds 15 MB.' });
        return;
      }

      const jid = await resolveTargetJid(holder, normalized);
      const sent = await holder.sock.sendMessage(jid, {
        document: buffer,
        mimetype: 'application/pdf',
        fileName: safeFilename,
        ...(caption ? { caption } : {}),
      });

      cacheSentMessage(holder, sent?.key?.id, sent?.message);
      const ackStatus = await waitForMessageAck(holder, sent?.key?.id, 2500);

      res.json({
        ok: true,
        jid,
        normalizedPhone: normalized,
        messageId: sent?.key?.id || null,
        ackStatus,
      });
    } catch (err) {
      console.error('[WA send-pdf]', err);
      const msg = err instanceof Error ? err.message : 'Failed to send PDF via WhatsApp.';
      res.status(500).json({
        ok: false,
        error: msg,
      });
    }
  });

  app.post('/api/whatsapp/send-text', async (req: Request, res: Response) => {
    const bizId = sanitizeBizId(String(req.body?.bizId || 'default'));
    const rawPhone = String(req.body?.phone || '');
    const country = String(req.body?.country || 'Pakistan');
    const text = String(req.body?.text || '').trim();

    const holder = getOrCreateHolder(bizId);
    if (holder.status !== 'connected' || !holder.sock) {
      res.status(400).json({
        ok: false,
        error: 'WhatsApp is not connected.',
      });
      return;
    }

    const normalized = normalizeWhatsAppPhone(rawPhone, country);
    if (!normalized || normalized.length < 8) {
      res.status(400).json({ ok: false, error: 'Invalid customer phone number.' });
      return;
    }

    if (!text) {
      res.status(400).json({ ok: false, error: 'Message text is empty.' });
      return;
    }

    try {
      const jid = await resolveTargetJid(holder, normalized);
      const sent = await holder.sock.sendMessage(jid, { text });
      cacheSentMessage(holder, sent?.key?.id, sent?.message);
      const ackStatus = await waitForMessageAck(holder, sent?.key?.id, 2500);

      res.json({
        ok: true,
        jid,
        messageId: sent?.key?.id || null,
        ackStatus,
      });
    } catch (err) {
      console.error('[WA send-text]', err);
      const msg = err instanceof Error ? err.message : 'Failed to send WhatsApp message.';
      res.status(500).json({
        ok: false,
        error: msg,
      });
    }
  });

  interface ServerKdsKotItem {
    orderItemId?: string;
    name: string;
    variantName?: string;
    station?: string;
    qty: number;
    prepMinutes?: number;
    note?: string;
    isAddon?: boolean;
    done?: boolean;
  }

  interface ServerKdsKot {
    id: string;
    kotNo: string;
    orderId: string;
    kitchenStation: string;
    tableName: string;
    cookName?: string;
    status: 'pending' | 'preparing' | 'ready' | 'served';
    startedAt?: string;
    readyAt?: string;
    servedAt?: string;
    items: ServerKdsKotItem[];
    [key: string]: unknown;
  }

  interface ServerKdsAction {
    seq: number;
    id: string;
    type: 'kot_status' | 'kot_item_done' | 'kitchen_message';
    kotId?: string;
    status?: 'pending' | 'preparing' | 'ready' | 'served';
    cookName?: string;
    itemIndex?: number;
    done?: boolean;
    station?: string;
    tableName?: string;
    kotNo?: string;
    message?: string;
    createdAt: string;
    timestamp: number;
  }

  interface ServerKdsBizState {
    bizId: string;
    bizName: string;
    kitchenStations: string[];
    cooks: string[];
    soundAlerts: boolean;
    kots: ServerKdsKot[];
    updatedAt: number;
    nextSeq: number;
    actions: ServerKdsAction[];
  }

  const kdsStore = new Map<string, ServerKdsBizState>();

  const getOrCreateKdsState = (rawBizId: string): ServerKdsBizState => {
    const bizId = sanitizeBizId(rawBizId);
    let st = kdsStore.get(bizId);
    if (!st) {
      st = {
        bizId,
        bizName: 'Restaurant Kitchen',
        kitchenStations: ['Main Kitchen', 'BBQ & Grill', 'Tandoor', 'Fast Food', 'Beverages & Bar'],
        cooks: ['Chef Hamza', 'BBQ Master Bilal', 'Tandoor Ustad Tariq', 'Fast Food Ali', 'Drinks Barista'],
        soundAlerts: true,
        kots: [],
        updatedAt: Date.now(),
        nextSeq: 1,
        actions: [],
      };
      kdsStore.set(bizId, st);
    }
    return st;
  };

  const applyActionToServerKots = (kots: ServerKdsKot[], act: ServerKdsAction): ServerKdsKot[] => {
    const nowTime = act.createdAt || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (act.type === 'kot_status' && act.kotId && act.status) {
      return kots.map((k) =>
        k.id === act.kotId
          ? {
              ...k,
              status: act.status!,
              cookName: act.cookName || k.cookName,
              startedAt: act.status === 'preparing' ? k.startedAt || nowTime : k.startedAt,
              readyAt: act.status === 'ready' ? nowTime : k.readyAt,
              servedAt: act.status === 'served' ? nowTime : k.servedAt,
              items:
                act.status === 'ready' || act.status === 'served'
                  ? k.items.map((it) => ({ ...it, done: true }))
                  : k.items,
            }
          : k
      );
    }
    if (act.type === 'kot_item_done' && act.kotId && typeof act.itemIndex === 'number') {
      return kots.map((k) => {
        if (k.id !== act.kotId) return k;
        const nextItems = k.items.map((it, idx) =>
          idx === act.itemIndex ? { ...it, done: typeof act.done === 'boolean' ? act.done : !it.done } : it
        );
        return {
          ...k,
          cookName: act.cookName || k.cookName,
          items: nextItems,
        };
      });
    }
    return kots;
  };

  app.put('/api/kds/:bizId/state', (req: Request, res: Response) => {
    const st = getOrCreateKdsState(String(req.params.bizId || 'default'));
    const body = (req.body || {}) as {
      bizName?: string;
      kitchenStations?: string[];
      cooks?: string[];
      soundAlerts?: boolean;
      kots?: ServerKdsKot[];
      ackSeq?: number;
    };
    if (typeof body.bizName === 'string' && body.bizName.trim()) {
      st.bizName = body.bizName.trim().slice(0, 120);
    }
    if (Array.isArray(body.kitchenStations) && body.kitchenStations.length > 0) {
      st.kitchenStations = body.kitchenStations.map((x) => String(x)).slice(0, 30);
    }
    if (Array.isArray(body.cooks) && body.cooks.length > 0) {
      st.cooks = body.cooks.map((x) => String(x)).slice(0, 40);
    }
    if (typeof body.soundAlerts === 'boolean') {
      st.soundAlerts = body.soundAlerts;
    }
    if (Array.isArray(body.kots)) {
      const ackSeq = typeof body.ackSeq === 'number' ? body.ackSeq : 0;
      let mergedKots = body.kots.slice(0, 200);
      const pendingActs = st.actions.filter((a) => a.seq > ackSeq);
      for (const act of pendingActs) {
        mergedKots = applyActionToServerKots(mergedKots, act);
      }
      st.kots = mergedKots;
    }
    st.updatedAt = Date.now();
    res.json({
      ok: true,
      updatedAt: st.updatedAt,
      latestSeq: st.nextSeq - 1,
    });
  });

  app.get('/api/kds/:bizId/state', (req: Request, res: Response) => {
    const st = getOrCreateKdsState(String(req.params.bizId || 'default'));
    const recentMessages = st.actions
      .filter((a) => a.type === 'kitchen_message')
      .slice(-15);
    res.json({
      ok: true,
      bizId: st.bizId,
      bizName: st.bizName,
      kitchenStations: st.kitchenStations,
      cooks: st.cooks,
      soundAlerts: st.soundAlerts,
      kots: st.kots,
      updatedAt: st.updatedAt,
      latestSeq: st.nextSeq - 1,
      recentMessages,
    });
  });

  app.post('/api/kds/:bizId/action', (req: Request, res: Response) => {
    const st = getOrCreateKdsState(String(req.params.bizId || 'default'));
    const body = (req.body || {}) as Partial<ServerKdsAction>;
    if (!body.type) {
      res.status(400).json({ ok: false, error: 'Missing action type.' });
      return;
    }
    const act: ServerKdsAction = {
      seq: st.nextSeq++,
      id: String(body.id || `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
      type: body.type,
      kotId: body.kotId ? String(body.kotId) : undefined,
      status: body.status,
      cookName: body.cookName ? String(body.cookName).slice(0, 60) : undefined,
      itemIndex: typeof body.itemIndex === 'number' ? body.itemIndex : undefined,
      done: typeof body.done === 'boolean' ? body.done : undefined,
      station: body.station ? String(body.station).slice(0, 60) : undefined,
      tableName: body.tableName ? String(body.tableName).slice(0, 60) : undefined,
      kotNo: body.kotNo ? String(body.kotNo).slice(0, 40) : undefined,
      message: body.message ? String(body.message).slice(0, 200) : undefined,
      createdAt: String(
        body.createdAt ||
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      ),
      timestamp: typeof body.timestamp === 'number' ? body.timestamp : Date.now(),
    };

    st.actions.push(act);
    if (st.actions.length > 250) {
      st.actions = st.actions.slice(-250);
    }
    st.kots = applyActionToServerKots(st.kots, act);
    st.updatedAt = Date.now();

    res.json({
      ok: true,
      action: act,
      latestSeq: st.nextSeq - 1,
      kots: st.kots,
    });
  });

  app.get('/api/kds/:bizId/actions', (req: Request, res: Response) => {
    const st = getOrCreateKdsState(String(req.params.bizId || 'default'));
    const since = Number(req.query.since || 0);
    const actions = st.actions.filter((a) => a.seq > since);
    res.json({
      ok: true,
      latestSeq: st.nextSeq - 1,
      actions,
    });
  });

  app.get('/api/app-version', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const distVersionPath = path.resolve(process.cwd(), 'dist', 'version.json');
    if (process.env.NODE_ENV === 'production' && fs.existsSync(distVersionPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(distVersionPath, 'utf-8'));
        res.json(parsed);
        return;
      } catch {
        // fallback below
      }
    }
    let pkgVersion = '2.0.0';
    try {
      const pkg = JSON.parse(
        fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf-8')
      ) as { version?: string };
      if (pkg.version) pkgVersion = pkg.version;
    } catch {
      // ignore read failure
    }
    const isDev = process.env.NODE_ENV !== 'production';
    const stableBuildId =
      process.env.MBS_DEV_BUILD_ID || `mbs-${pkgVersion}`;
    res.json({
      appName: 'IDAI STORES 43',
      version: pkgVersion,
      buildId: isDev ? `mbs-${pkgVersion}-dev` : stableBuildId,
      devMode: isDev,
      releasedAt: new Date().toISOString(),
    });
  });

  app.post('/api/market/chat', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      message?: string;
      audioBase64?: string;
      audioMimeType?: string;
      attachmentBase64?: string;
      attachmentMimeType?: string;
      attachmentName?: string;
      history?: { role?: string; text?: string }[];
      activeStoreName?: string;
      offers?: {
        title?: string;
        description?: string;
        discountText?: string;
        expiresAt?: string;
        active?: boolean;
      }[];
      stores?: {
        storeSlug?: string;
        storeName?: string;
        phone?: string;
        address?: string;
        deliveryCharge?: number;
        deliveryRate500g?: number;
        deliveryRate1kg?: number;
        deliveryRateExtraPerKg?: number;
        freeDeliveryMinOrder?: number;
        allowPickupNoDelivery?: boolean;
      }[];
      products?: {
        itemId?: string;
        storeSlug?: string;
        storeName?: string;
        name?: string;
        category?: string;
        categoryName?: string;
        price?: number;
        originalPrice?: number;
        discountVal?: number;
        discountType?: 'pct' | 'flat';
        showDiscountOnOnlineStore?: boolean;
        wholesalePrice?: number;
        currency?: string;
        unit?: string;
        inStock?: boolean;
        code?: string;
        brand?: string;
        weight?: number | string;
        shortDescription?: string;
        description?: string;
        isNewArrival?: boolean;
        isBestSelling?: boolean;
        itemType?: 'product' | 'service';
        serviceGroup?: string;
      }[];
    };

    const userMessage = String(body.message || '').trim().slice(0, 2000);
    const rawAudioBase64 = String(body.audioBase64 || '').trim().replace(/^data:[^;]+;base64,/, '');
    const hasAudio = rawAudioBase64.length > 0;
    const allowedAudioMimes = new Set([
      'audio/webm',
      'audio/ogg',
      'audio/mp4',
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/x-m4a',
      'audio/aac',
    ]);
    const cleanAudioMime = String(body.audioMimeType || 'audio/webm')
      .split(';')[0]
      .trim()
      .toLowerCase();
    const safeAudioMime = allowedAudioMimes.has(cleanAudioMime) ? cleanAudioMime : 'audio/webm';

    if (hasAudio && rawAudioBase64.length > 5_600_000) {
      res.status(413).json({ ok: false, error: 'Voice message is too long. Please keep it under 30 seconds.' });
      return;
    }

    const rawAttachBase64 = String(body.attachmentBase64 || '').trim().replace(/^data:[^;]+;base64,/, '');
    const hasAttachment = rawAttachBase64.length > 0;
    const attachName = String(body.attachmentName || 'attachment').trim().slice(0, 180);
    const attachExt = path.extname(attachName).toLowerCase();
    const cleanAttachMime = String(body.attachmentMimeType || '').split(';')[0].trim().toLowerCase();

    if (hasAttachment && rawAttachBase64.length > 8_000_000) {
      res.status(413).json({ ok: false, error: 'Attached file is too large. Please keep it under 5 MB.' });
      return;
    }

    if (!userMessage && !hasAudio && !hasAttachment) {
      res.status(400).json({ ok: false, error: 'Please type a question, record a voice message, or attach an image/document.' });
      return;
    }

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        ok: false,
        error: 'AI Shopping Assistant is not configured yet. Please check GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    // Load live server-synced catalog & merge with request products so AI sees ALL live items
    const diskCatalog = readJsonFile<{
      store?: Record<string, unknown> | null;
      items?: Record<string, unknown>[];
    }>(path.resolve(process.cwd(), '.data', 'store-catalog.json'), {});
    const diskStore = (diskCatalog.store || {}) as Record<string, unknown>;
    const defaultSlug = String(diskStore.storeSlug || body.stores?.[0]?.storeSlug || 'mybusiness').slice(0, 64);
    const defaultStoreName = String(
      diskStore.storeName || body.stores?.[0]?.storeName || body.activeStoreName || 'IDAI STORES 43'
    ).slice(0, 120);

    const diskItemsNormalized = Array.isArray(diskCatalog.items)
      ? diskCatalog.items.map((it) => ({
          itemId: String(it.itemId || it.id || ''),
          storeSlug: String(it.storeSlug || defaultSlug),
          storeName: String(it.storeName || defaultStoreName),
          name: String(it.name || ''),
          categoryName: String(it.categoryName || 'General'),
          price: Number(it.onlinePrice ?? it.salePrice ?? it.price) || 0,
          originalPrice: Number(it.originalPrice) || undefined,
          discountVal: Number(it.discountVal) || undefined,
          discountType: it.discountType === 'flat' ? 'flat' : 'pct',
          showDiscountOnOnlineStore: Boolean(it.showDiscountOnOnlineStore),
          wholesalePrice: Number(it.wholesalePrice) || undefined,
          currency: String(it.currency || diskStore.currency || 'PKR'),
          unit: String(it.unit || 'PCS'),
          inStock: it.inStock !== undefined ? Boolean(it.inStock) : Number(it.stock ?? 0) > 0,
          code: String(it.code || ''),
          brand: String(it.brand || ''),
          weight: it.weight as number | string | undefined,
          shortDescription: String(it.shortDescription || ''),
          description: String(it.description || ''),
          isNewArrival: Boolean(it.isNewArrival),
          isBestSelling: Boolean(it.isBestSelling),
          itemType: (it.itemType === 'service' ? 'service' : 'product') as 'product' | 'service',
          serviceGroup: String(it.serviceGroup || ''),
        }))
      : [];

    const mergedProdMap = new Map<string, typeof diskItemsNormalized[number]>();
    for (const d of diskItemsNormalized) {
      if (d.itemId && d.name) mergedProdMap.set(d.itemId, d);
    }
    if (Array.isArray(body.products)) {
      for (const p of body.products) {
        const id = String(p.itemId || '').trim();
        const name = String(p.name || '').trim();
        if (!id || !name) continue;
        mergedProdMap.set(id, {
          itemId: id,
          storeSlug: String(p.storeSlug || defaultSlug),
          storeName: String(p.storeName || defaultStoreName),
          name,
          categoryName: String(p.categoryName || ('category' in p ? p.category : '') || 'General'),
          price: Number(p.price) || 0,
          originalPrice: Number(p.originalPrice) || undefined,
          discountVal: Number(p.discountVal) || undefined,
          discountType: p.discountType === 'flat' ? 'flat' : 'pct',
          showDiscountOnOnlineStore: Boolean(p.showDiscountOnOnlineStore),
          wholesalePrice: Number(p.wholesalePrice) || undefined,
          currency: String(p.currency || diskStore.currency || 'PKR'),
          unit: String(p.unit || 'PCS'),
          inStock: Boolean(p.inStock),
          code: String(p.code || ''),
          brand: String(p.brand || ''),
          weight: p.weight,
          shortDescription: String(p.shortDescription || ''),
          description: String(p.description || ''),
          isNewArrival: Boolean(p.isNewArrival),
          isBestSelling: Boolean(p.isBestSelling),
          itemType: p.itemType === 'service' ? 'service' : 'product',
          serviceGroup: String(p.serviceGroup || ''),
        });
      }
    }

    const catalogProducts = Array.from(mergedProdMap.values())
      .slice(0, 260)
      .map((p, idx) => ({
        itemId: String(p.itemId || `item_${idx + 1}`).slice(0, 128),
        storeSlug: String(p.storeSlug || defaultSlug).slice(0, 64),
        storeName: String(p.storeName || defaultStoreName).slice(0, 120),
        name: String(p.name || '').trim().slice(0, 160),
        categoryName: String(p.categoryName || 'General').slice(0, 80),
        price: Number(p.price) || 0,
        originalPrice:
          p.showDiscountOnOnlineStore && Number(p.originalPrice) > Number(p.price)
            ? Number(p.originalPrice)
            : undefined,
        discount:
          p.showDiscountOnOnlineStore && Number(p.discountVal) > 0
            ? p.discountType === 'flat'
              ? `${Number(p.discountVal)} ${String(p.currency || diskStore.currency || 'PKR')} OFF`
              : `${Number(p.discountVal)}% OFF`
            : undefined,
        wholesalePrice: p.wholesalePrice ? Number(p.wholesalePrice) : undefined,
        currency: String(p.currency || diskStore.currency || 'PKR').slice(0, 12),
        unit: String(p.unit || 'PCS').slice(0, 24),
        inStock: Boolean(p.inStock),
        availability: p.inStock ? 'In Stock' : 'Available on Pre-Order',
        isNewArrival: Boolean(p.isNewArrival),
        isBestSelling: Boolean(p.isBestSelling),
        code: String(p.code || '').slice(0, 40),
        brand: String(p.brand || '').slice(0, 60),
        weight: p.weight ? String(p.weight).slice(0, 40) : undefined,
        description: String(p.shortDescription || p.description || '').replace(/\s+/g, ' ').trim().slice(0, 220),
        itemType: p.itemType === 'service' ? 'service' : 'product',
      }))
      .filter((p) => p.itemId && p.storeSlug && p.name);

    // Load active store offers so AI can tell customers about running offers/discounts
    const todayIso = new Date().toISOString().split('T')[0];
    const diskOffersRaw = readJsonFile<{ offers?: Record<string, unknown>[] }>(
      path.resolve(process.cwd(), '.data', 'store-offers.json'),
      {}
    );
    const combinedOffers = [
      ...(Array.isArray(body.offers) ? body.offers : []),
      ...(Array.isArray(diskOffersRaw.offers) ? diskOffersRaw.offers : []),
    ]
      .filter((o) => o && (o as { active?: boolean }).active !== false)
      .filter((o) => {
        const exp = String((o as { expiresAt?: string }).expiresAt || '').trim();
        return !exp || exp.slice(0, 10) >= todayIso;
      });
    const seenOfferTitles = new Set<string>();
    const activeOffers = combinedOffers
      .map((o) => {
        const obj = o as Record<string, unknown>;
        return {
          title: String(obj.title || '').trim().slice(0, 160),
          discountText: String(obj.discountText || '').trim().slice(0, 60),
          description: String(obj.description || '').trim().slice(0, 300),
          expiresAt: String(obj.expiresAt || '').trim().slice(0, 20),
        };
      })
      .filter((o) => {
        if (!o.title) return false;
        const k = o.title.toLowerCase();
        if (seenOfferTitles.has(k)) return false;
        seenOfferTitles.add(k);
        return true;
      })
      .slice(0, 30);

    const catalogStores = (
      Array.isArray(body.stores) && body.stores.length > 0
        ? body.stores
        : [
            {
              storeSlug: defaultSlug,
              storeName: defaultStoreName,
              phone: String(diskStore.phone || ''),
              address: String(diskStore.address || ''),
              deliveryCharge: Number(diskStore.deliveryCharge) || 0,
              deliveryRate500g: Number(diskStore.deliveryRate500g ?? 300),
              deliveryRate1kg: Number(diskStore.deliveryRate1kg ?? 350),
              deliveryRateExtraPerKg: Number(diskStore.deliveryRateExtraPerKg ?? 100),
              freeDeliveryMinOrder: Number(diskStore.freeDeliveryMinOrder) || 0,
              allowPickupNoDelivery: diskStore.allowPickupNoDelivery !== false,
            },
          ]
    )
      .slice(0, 20)
      .map((s) => ({
        storeSlug: String(s.storeSlug || defaultSlug).slice(0, 64),
        storeName: String(s.storeName || defaultStoreName).slice(0, 120),
        phone: String(s.phone || diskStore.phone || '').slice(0, 40),
        address: String(s.address || diskStore.address || '').slice(0, 180),
        deliveryRate500g: Number(s.deliveryRate500g ?? diskStore.deliveryRate500g ?? 300),
        deliveryRate1kg: Number(s.deliveryRate1kg ?? diskStore.deliveryRate1kg ?? 350),
        deliveryRateExtraPerKg: Number(
          s.deliveryRateExtraPerKg ?? diskStore.deliveryRateExtraPerKg ?? 100
        ),
        freeDeliveryMinOrder: Number(s.freeDeliveryMinOrder ?? diskStore.freeDeliveryMinOrder ?? 0),
        allowPickupNoDelivery: s.allowPickupNoDelivery !== false,
      }))
      .filter((s) => s.storeSlug && s.storeName);

    const recentHistory = (Array.isArray(body.history) ? body.history : [])
      .slice(-8)
      .map((h) => `${h.role === 'assistant' ? 'Assistant' : 'Customer'}: ${String(h.text || '').slice(0, 400)}`)
      .join('\n');

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    // Extract readable text from OOXML Office zip files (.docx/.xlsx/.pptx) with zero external packages
    const extractOfficeZipText = (buf: Buffer, ext: string): string => {
      try {
        const entries: { name: string; content: string }[] = [];
        let offset = 0;
        while (offset + 30 < buf.length && entries.length < 30) {
          if (buf.readUInt32LE(offset) !== 0x04034b50) break;
          const method = buf.readUInt16LE(offset + 8);
          const compSize = buf.readUInt32LE(offset + 18);
          const nameLen = buf.readUInt16LE(offset + 26);
          const extraLen = buf.readUInt16LE(offset + 28);
          const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
          const dataStart = offset + 30 + nameLen + extraLen;
          const dataEnd = dataStart + compSize;
          if (compSize > 0 && dataEnd <= buf.length) {
            const want =
              (ext === '.docx' && /^word\/document\.xml$/i.test(name)) ||
              (ext === '.xlsx' && /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/i.test(name)) ||
              (ext === '.pptx' && /^ppt\/slides\/slide\d+\.xml$/i.test(name));
            if (want) {
              const rawChunk = buf.subarray(dataStart, dataEnd);
              const inflated =
                method === 0
                  ? rawChunk
                  : method === 8
                    ? zlib.inflateRawSync(rawChunk, { maxOutputLength: 500_000 })
                    : null;
              if (inflated) {
                const xml = inflated.toString('utf8');
                const stripped = xml
                  .replace(/<\/(?:w:p|row|si|a:p)>/gi, '\n')
                  .replace(/<[^>]+>/g, ' ')
                  .replace(/&amp;/g, '&')
                  .replace(/&lt;/g, '<')
                  .replace(/&gt;/g, '>')
                  .replace(/&quot;/g, '"')
                  .replace(/[ \t]+/g, ' ')
                  .replace(/\n\s+/g, '\n')
                  .trim();
                if (stripped) entries.push({ name, content: stripped });
              }
            }
          }
          offset = dataEnd > offset ? dataEnd : offset + 1;
          if (compSize === 0) break;
        }
        return entries
          .map((e) => `[${e.name}]\n${e.content}`)
          .join('\n\n')
          .slice(0, 12000);
      } catch {
        return '';
      }
    };

    // Prepare multimodal attachment block for Gemini
    const imageMimes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
    let attachmentBlock: { type: 'image' | 'document'; mime_type: string; data: string } | null = null;
    let extractedDocText = '';
    if (hasAttachment) {
      if (imageMimes.has(cleanAttachMime) || /\.(jpg|jpeg|png|webp|gif)$/i.test(attachName)) {
        const imgMime =
          cleanAttachMime === 'image/jpg'
            ? 'image/jpeg'
            : imageMimes.has(cleanAttachMime)
              ? cleanAttachMime
              : attachExt === '.png'
                ? 'image/png'
                : attachExt === '.webp'
                  ? 'image/webp'
                  : attachExt === '.gif'
                    ? 'image/gif'
                    : 'image/jpeg';
        attachmentBlock = { type: 'image', mime_type: imgMime, data: rawAttachBase64 };
      } else if (cleanAttachMime === 'application/pdf' || attachExt === '.pdf') {
        attachmentBlock = { type: 'document', mime_type: 'application/pdf', data: rawAttachBase64 };
      } else if (
        cleanAttachMime.startsWith('text/') ||
        cleanAttachMime === 'application/json' ||
        cleanAttachMime === 'application/csv' ||
        /\.(txt|csv|json|md|xml|log)$/i.test(attachName)
      ) {
        try {
          extractedDocText = Buffer.from(rawAttachBase64, 'base64').toString('utf8').slice(0, 12000);
        } catch {
          extractedDocText = '';
        }
      } else if (/\.(docx|xlsx|pptx)$/i.test(attachName)) {
        try {
          extractedDocText = extractOfficeZipText(Buffer.from(rawAttachBase64, 'base64'), attachExt);
        } catch {
          extractedDocText = '';
        }
      }
    }

    const systemInstruction = [
      `You are the smart, friendly, expressive AI Sales Agent for ${defaultStoreName} (IDAI STORES 43).`,
      'LANGUAGE RULE: You understand ALL languages — especially Roman Urdu, Urdu (اردو), English, Punjabi, Arabic, and mixed Urdu/English — in TEXT, VOICE AUDIO, IMAGES, and DOCUMENTS. ALWAYS reply in the EXACT SAME language/script the customer used (friendly Roman Urdu if they wrote/spoke Roman Urdu; Urdu script if Urdu; English if English).',
      'FLEXIBLE EXPRESSIVE FORMATTING: Write naturally and engagingly like a top sales agent! You are encouraged to use:\n- **Bold** for product names, prices, and key points\n- *Italic / tilted* wording for subtle tips or warm notes\n- ==Highlighted text== for big discounts, offers, order statuses, or important alerts\n- ### or ## Headings for slightly larger titles when structured answers help\n- -# Small note lines for disclaimers/extra hints\n- `code pills` for Order IDs or SKUs\n- Bullet lists (`- item`) and tasteful emojis (😊, 🛍️, 🎉, 📦, 🚚, ✨, ✅, ❤️) where natural.',
      'PRODUCTS RULE: Inspect ALL items in LIVE_MARKET_PRODUCTS. Share exact Name, Price (and Original Price + Discounted Sale Price + discount %/amt if discounted, plus Wholesale price if present), Availability (if inStock=false, say "Available on Pre-Order" — never say unavailable), Category/Brand/Weight if relevant, and matching offers from ACTIVE_STORE_OFFERS.',
      'OFFERS RULE: Check ACTIVE_STORE_OFFERS on every question. When relevant, highlight active offers, discounts, descriptions, and expiry dates, and mention the Offers page for posters.',
      'DELIVERY RULE: Explain weight-based delivery accurately from LIVE_STORES (0.5 kg, 1 kg, extra per kg, free delivery threshold if > 0, and store pickup option if enabled).',
      'ORDER STATUS TOOL RULE: You have a `lookupOrderStatus` tool that checks ONLY order status in CMS. ONLY call `lookupOrderStatus` when the customer EXPLICITLY asks about their order status or gives an Order ID / Order Number / Invoice No. For ALL normal product, offer, delivery, greeting, image, or document questions, DO NOT call `lookupOrderStatus` — answer immediately and fast! Never leak or guess any private customer data (emails, phones, addresses). If an order is not found, politely ask them to double-check the Order ID.',
      'IMAGES & DOCUMENTS RULE: When the customer attaches an image or document (bill, screenshot, product photo, Excel/Word/PDF list, etc.), carefully inspect/read everything inside it and give a clear, accurate, helpful response based on what you actually see.',
      'VOICE RULE: If the customer sent a voice audio message, start your VERY FIRST line with `[[TRANSCRIPT: exact transcription of what they spoke]]` followed by a newline and your helpful reply.',
      'SUGGESTED PRODUCTS RULE: Only when recommending specific live store products, append at the very end of your reply a block:\n```suggested_items\n[{"storeSlug":"...","itemId":"...","reason":"..."}]\n```\n(up to 4 valid items using EXACT storeSlug and itemId from LIVE_MARKET_PRODUCTS). Do NOT mention this block in prose.',
      'STRICT ACCURACY: Only cite products in LIVE_MARKET_PRODUCTS and offers in ACTIVE_STORE_OFFERS. Never invent fake items, prices, or order statuses.',
      'If the customer wants human help or wants to place a custom request, warmly mention the Live Chat tab.',
    ].join('\n');

    const promptText = [
      body.activeStoreName ? `CUSTOMER_VIEWING_STORE: ${String(body.activeStoreName).slice(0, 120)}` : '',
      `TOTAL_LIVE_PRODUCTS: ${catalogProducts.length}`,
      `TOTAL_ACTIVE_OFFERS: ${activeOffers.length}`,
      `LIVE_STORES: ${JSON.stringify(catalogStores)}`,
      `ACTIVE_STORE_OFFERS: ${JSON.stringify(activeOffers)}`,
      `LIVE_MARKET_PRODUCTS: ${JSON.stringify(catalogProducts)}`,
      recentHistory ? `RECENT_CONVERSATION:\n${recentHistory}` : '',
      hasAttachment && extractedDocText
        ? `ATTACHED_DOCUMENT_CONTENT (${attachName}):\n"""\n${extractedDocText}\n"""`
        : hasAttachment && !attachmentBlock
          ? `ATTACHED_FILE_NOTE: Customer attached "${attachName}" (${cleanAttachMime || 'binary'}). Readable text could not be extracted automatically; politely let them know you received the file name and suggest sending a screenshot, PDF, TXT, CSV, DOCX, or XLSX if they want you to read its exact content.`
          : hasAttachment && attachmentBlock
            ? `ATTACHED_MEDIA: Customer attached "${attachName}" (${attachmentBlock.mime_type}). Inspect it carefully and respond helpfully.`
            : '',
      hasAudio
        ? `CUSTOMER_AUDIO_MESSAGE: Listen carefully to the attached voice audio (Urdu, Roman Urdu, English, etc.). Start with [[TRANSCRIPT: ...]] and then reply in the same language.${userMessage ? ` Extra text note: ${userMessage}` : ''}`
        : `CUSTOMER_MESSAGE: ${userMessage || (hasAttachment ? `Please inspect this attached file "${attachName}" and help me.` : '')}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const contentBlocks: Array<
      | { type: 'text'; text: string }
      | { type: 'audio'; mime_type: string; data: string }
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'document'; mime_type: string; data: string }
    > = [];
    if (hasAudio) {
      contentBlocks.push({ type: 'audio', mime_type: safeAudioMime, data: rawAudioBase64 });
    }
    if (attachmentBlock) {
      contentBlocks.push(attachmentBlock);
    }
    contentBlocks.push({ type: 'text', text: promptText });

    const tools = [
      {
        type: 'function' as const,
        name: 'lookupOrderStatus',
        description:
          'Read ONLY the safe order status (status, websiteStatus, convertedToSale, trackingNumber, itemCount, updatedAt) from CMS for a specific Order ID or Order Number. Call ONLY when the customer explicitly asks to check an order status or provides an order ID/number.',
        parameters: {
          type: 'object',
          properties: {
            orderQuery: {
              type: 'string',
              description: 'Exact Order ID, Order Number, or Invoice Number provided by the customer (e.g. ORD-1024, IDAI-12, 1005).',
            },
          },
          required: ['orderQuery'],
        },
      },
    ];

    const safeLookupOrderStatus = (orderQueryRaw: string) => {
      const q = String(orderQueryRaw || '').trim().toLowerCase().replace(/^#/, '');
      const qDigits = q.replace(/[^a-z0-9]/g, '');
      if (!q || q.length < 2) {
        return { found: false, message: 'Please provide a valid Order ID or Order Number.' };
      }
      const allOrders = loadStoreOrders();
      const matched = allOrders.find((o) => {
        const candidates = [o.id, o.orderNo, o.orderRefId, o.convertedInvNo]
          .map((v) => String(v || '').trim().toLowerCase())
          .filter(Boolean);
        return candidates.some(
          (c) =>
            c === q ||
            c.replace(/^#/, '') === q ||
            (qDigits.length >= 3 && c.replace(/[^a-z0-9]/g, '') === qDigits) ||
            (qDigits.length >= 4 && c.replace(/[^a-z0-9]/g, '').endsWith(qDigits))
        );
      });
      if (!matched) {
        return {
          found: false,
          queried: String(orderQueryRaw).slice(0, 60),
          message: 'No order found matching this Order ID/Number in CMS.',
        };
      }
      const webStatus = computeWebsiteOrderStatus(matched);
      const itemCount = Array.isArray(matched.items) ? matched.items.length : 0;
      const updatedMs = Number(matched.updatedAt) || 0;
      return {
        found: true,
        orderNo: String(matched.orderNo || matched.orderRefId || matched.id || '').slice(0, 60),
        websiteStatus: webStatus,
        rawStatus: String(matched.status || 'Open').slice(0, 40),
        convertedToSale: Boolean(matched.convertedToSale),
        convertedInvNo: matched.convertedInvNo ? String(matched.convertedInvNo).slice(0, 40) : '',
        trackingNumber: matched.trackingNumber ? String(matched.trackingNumber).slice(0, 60) : '',
        itemCount,
        updatedAt: updatedMs ? new Date(updatedMs).toISOString() : '',
      };
    };

    try {
      const turnInput = contentBlocks.length === 1 && contentBlocks[0].type === 'text'
        ? contentBlocks[0].text
        : contentBlocks;

      let finalInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: turnInput,
        tools,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      let orderLookedUp = false;
      let orderLookupResult: ReturnType<typeof safeLookupOrderStatus> | null = null;

      const functionCalls = (finalInteraction.steps ?? []).filter(
        (step): step is Extract<typeof step, { type: 'function_call' }> =>
          step.type === 'function_call'
      );

      if (functionCalls.length > 0) {
        const resultSteps = functionCalls.map((call) => {
          if (call.name === 'lookupOrderStatus') {
            orderLookedUp = true;
            const args = (call.arguments || {}) as { orderQuery?: string };
            const output = safeLookupOrderStatus(String(args.orderQuery || userMessage));
            orderLookupResult = output;
            return {
              type: 'function_result' as const,
              call_id: call.id,
              name: call.name,
              result: JSON.stringify(output),
            };
          }
          return {
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify({ error: `Unsupported tool: ${call.name}` }),
          };
        });

        finalInteraction = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: systemInstruction,
          input: [
            { type: 'user_input' as const, content: contentBlocks },
            ...(finalInteraction.steps ?? []),
            ...resultSteps,
          ],
          tools,
          generation_config: { thinking_level: 'low' },
          store: false,
        });
      }

      let rawReply = (finalInteraction.output_text || '').trim();
      if (!rawReply) {
        rawReply = 'Assalam o Alaikum! 😊 Main madad karne ke liye hazir hoon. Kripya apna sawal dobara poochein.';
      }

      // Extract optional voice transcript tag
      let transcript = '';
      const trMatch = rawReply.match(/^\[\[TRANSCRIPT:\s*([\s\S]*?)\]\]\s*/i);
      if (trMatch) {
        transcript = trMatch[1].trim().slice(0, 600);
        rawReply = rawReply.slice(trMatch[0].length).trim();
      }

      // Extract & strip optional ```suggested_items [...]``` block
      const validItemKeys = new Set(catalogProducts.map((p) => `${p.storeSlug}::${p.itemId}`));
      let safeSuggestions: { storeSlug: string; itemId: string; reason: string }[] = [];
      const sugMatch = rawReply.match(/```suggested_items\s*([\s\S]*?)\s*```/i);
      if (sugMatch) {
        try {
          const arr = JSON.parse(sugMatch[1]) as { storeSlug?: string; itemId?: string; reason?: string }[];
          if (Array.isArray(arr)) {
            safeSuggestions = arr
              .filter((s) => s?.storeSlug && s?.itemId && validItemKeys.has(`${s.storeSlug}::${s.itemId}`))
              .slice(0, 4)
              .map((s) => ({
                storeSlug: String(s.storeSlug),
                itemId: String(s.itemId),
                reason: String(s.reason || '').slice(0, 140),
              }));
          }
        } catch {
          safeSuggestions = [];
        }
        rawReply = rawReply.replace(sugMatch[0], '').trim();
      }

      res.json({
        ok: true,
        reply: rawReply,
        transcript,
        suggestedItems: safeSuggestions,
        orderLookedUp,
        orderStatus: orderLookupResult,
        productCount: catalogProducts.length,
        offerCount: activeOffers.length,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach AI assistant right now.';
      const statusCode = /403|PERMISSION_DENIED|API_KEY_INVALID|400/i.test(message)
        ? 403
        : /429|RESOURCE_EXHAUSTED/i.test(message)
          ? 429
          : 502;
      res.status(statusCode).json({
        ok: false,
        error: message,
      });
    }
  });

  // =========================================================================
  // IDAI STORES 43 — Storefront Customer Accounts & Product Reviews API
  // =========================================================================
  const STORE_DATA_ROOT = path.resolve(process.cwd(), '.data');
  const CUSTOMER_DB_FILE = path.resolve(STORE_DATA_ROOT, 'store-customers.json');
  const REVIEWS_DB_FILE = path.resolve(STORE_DATA_ROOT, 'store-reviews.json');
  const SESSION_COOKIE_NAME = 'idai_cust_session';
  const SESSION_SECRET =
    process.env.CUSTOMER_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

  const resolveSafeDataFile = (filePath: string): string => {
    const resolved = path.resolve(filePath);
    if (!resolved.startsWith(STORE_DATA_ROOT + path.sep)) {
      throw new Error('Invalid data path');
    }
    return resolved;
  };

  interface StoredAddress {
    id: string;
    label: string;
    name: string;
    phone: string;
    city: string;
    address: string;
    area: string;
    isDefault: boolean;
  }

  interface StoredOrderItem {
    itemId: string;
    name: string;
    qty: number;
    unit: string;
    price: number;
    image?: string;
    brand?: string;
  }

  interface StoredCustomerOrder {
    id: string;
    storeSlug: string;
    date: string;
    createdAt: string;
    status: string;
    paymentMethod: string;
    customerName: string;
    phone: string;
    email?: string;
    address: string;
    city?: string;
    subtotal: number;
    deliveryFee: number;
    total: number;
    items: StoredOrderItem[];
  }

  interface StoredCustomer {
    id: string;
    phoneKey: string;
    phoneDisplay: string;
    name: string;
    email: string;
    passwordHash?: string;
    passwordSalt?: string;
    addresses: StoredAddress[];
    orders: StoredCustomerOrder[];
    createdAt: string;
    updatedAt: string;
  }

  interface StoredReview {
    id: string;
    storeSlug: string;
    itemId: string;
    author: string;
    rating: number;
    comment: string;
    createdAt: string;
  }

  const readJsonFile = <T>(filePath: string, fallback: T): T => {
    try {
      const safe = resolveSafeDataFile(filePath);
      if (!fs.existsSync(safe)) return fallback;
      const raw = fs.readFileSync(safe, 'utf8');
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  };

  const writeJsonFile = <T>(filePath: string, data: T): void => {
    const safe = resolveSafeDataFile(filePath);
    fs.mkdirSync(STORE_DATA_ROOT, { recursive: true });
    fs.writeFileSync(safe, JSON.stringify(data, null, 2), 'utf8');
  };

  const normalizePhoneKey = (raw: string): string => {
    const digits = String(raw || '').replace(/\D+/g, '');
    if (!digits) return '';
    if (digits.startsWith('0092') && digits.length >= 14) return digits.slice(2);
    if (digits.startsWith('0') && digits.length === 11) return `92${digits.slice(1)}`;
    return digits;
  };

  const hashPassword = (password: string, saltHex?: string): { salt: string; hash: string } => {
    const salt = saltHex || crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return { salt, hash: derived };
  };

  const verifyPassword = (password: string, saltHex: string, storedHashHex: string): boolean => {
    try {
      const computed = crypto.scryptSync(password, saltHex, 64);
      const expected = Buffer.from(storedHashHex, 'hex');
      if (computed.length !== expected.length) return false;
      return crypto.timingSafeEqual(computed, expected);
    } catch {
      return false;
    }
  };

  const signSessionToken = (customerId: string): string => {
    const payload = Buffer.from(
      JSON.stringify({ cid: customerId, exp: Date.now() + 30 * 24 * 60 * 60 * 1000 })
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  };

  const verifySessionToken = (token: string): string | null => {
    try {
      const [payload, sig] = String(token || '').split('.');
      if (!payload || !sig) return null;
      const expectedSig = crypto
        .createHmac('sha256', SESSION_SECRET)
        .update(payload)
        .digest('base64url');
      const sigBuf = Buffer.from(sig);
      const expBuf = Buffer.from(expectedSig);
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return null;
      }
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        cid?: string;
        exp?: number;
      };
      if (!decoded.cid || !decoded.exp || decoded.exp < Date.now()) return null;
      return decoded.cid;
    } catch {
      return null;
    }
  };

  const parseCookies = (header?: string): Record<string, string> => {
    const out: Record<string, string> = {};
    if (!header) return out;
    for (const part of header.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k) out[k] = decodeURIComponent(v);
    }
    return out;
  };

  const setSessionCookie = (res: Response, token: string): void => {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=${30 * 24 * 60 * 60}`
    );
  };

  const clearSessionCookie = (res: Response): void => {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=0`
    );
  };

  const extractSessionCustomerId = (req: Request): string | null => {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const verified = verifySessionToken(authHeader.slice(7).trim());
      if (verified) return verified;
    }
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) {
      return verifySessionToken(cookies[SESSION_COOKIE_NAME]);
    }
    return null;
  };

  const computeWebsiteOrderStatus = (liveOrder?: Record<string, unknown>): string => {
    if (!liveOrder) return 'Pending';
    const raw = String(liveOrder.status || 'Open');
    if (raw === 'Cancelled') return 'Cancelled';
    if (raw === 'Delivered') return 'Delivered';
    if (raw === 'Returned') return 'Returned';
    if (liveOrder.convertedToSale === true) return 'Active';
    return 'Pending';
  };

  const sanitizePublicCustomer = (c: StoredCustomer) => {
    const liveOrders = readJsonFile<{ orders?: Record<string, unknown>[] }>(
      path.resolve(STORE_DATA_ROOT, 'store-orders.json'),
      {}
    ).orders;
    const liveList = Array.isArray(liveOrders) ? liveOrders : [];
    const byKey = new Map<string, Record<string, unknown>>();
    for (const lo of liveList) {
      const k1 = String(lo.id || '').trim().toLowerCase();
      const k2 = String(lo.orderNo || '').trim().toLowerCase();
      const k3 = String(lo.orderRefId || '').trim().toLowerCase();
      if (k1) byKey.set(k1, lo);
      if (k2) byKey.set(k2, lo);
      if (k3) byKey.set(k3, lo);
    }
    const mergedOrders = Array.isArray(c.orders)
      ? [...c.orders]
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
          .map((ord) => {
            const matched = byKey.get(String(ord.id || '').trim().toLowerCase());
            if (!matched) return ord;
            return {
              ...ord,
              status: computeWebsiteOrderStatus(matched),
              deliveryFee:
                matched.otherCharges !== undefined
                  ? Math.max(0, Number(matched.otherCharges) || 0)
                  : ord.deliveryFee,
              total:
                matched.total !== undefined
                  ? Math.max(0, Number(matched.total) || 0)
                  : ord.total,
            };
          })
      : [];
    return {
      id: c.id,
      name: c.name,
      email: c.email,
      phone: c.phoneDisplay,
      hasPassword: Boolean(c.passwordHash && c.passwordSalt),
      addresses: Array.isArray(c.addresses) ? c.addresses : [],
      orders: mergedOrders,
      createdAt: c.createdAt,
    };
  };

  const loadCustomers = (): StoredCustomer[] => {
    const data = readJsonFile<{ customers?: StoredCustomer[] }>(CUSTOMER_DB_FILE, {});
    return Array.isArray(data.customers) ? data.customers : [];
  };

  const saveCustomers = (customers: StoredCustomer[]): void => {
    writeJsonFile(CUSTOMER_DB_FILE, { customers });
  };

  const sanitizeAddressList = (raw: unknown): StoredAddress[] => {
    if (!Array.isArray(raw)) return [];
    const cleaned = raw.slice(0, 12).map((a, idx) => {
      const obj = (a || {}) as Partial<StoredAddress>;
      return {
        id: String(obj.id || `addr_${Date.now()}_${idx}`).slice(0, 64),
        label: String(obj.label || 'Home').trim().slice(0, 40) || 'Home',
        name: String(obj.name || '').trim().slice(0, 80),
        phone: String(obj.phone || '').trim().slice(0, 30),
        city: String(obj.city || '').trim().slice(0, 60),
        address: String(obj.address || '').trim().slice(0, 260),
        area: String(obj.area || '').trim().slice(0, 120),
        isDefault: Boolean(obj.isDefault),
      };
    });
    if (cleaned.length > 0 && !cleaned.some((a) => a.isDefault)) {
      cleaned[0].isDefault = true;
    }
    return cleaned;
  };

  const sanitizeOrderSnapshot = (raw: unknown): StoredCustomerOrder | null => {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Partial<StoredCustomerOrder>;
    const id = String(o.id || '').trim().slice(0, 80);
    if (!id) return null;
    const rawItems = Array.isArray(o.items) ? o.items : [];
    const items: StoredOrderItem[] = rawItems.slice(0, 50).map((it) => {
      const itemObj = (it || {}) as Partial<StoredOrderItem>;
      const img = String(itemObj.image || '').trim();
      return {
        itemId: String(itemObj.itemId || '').slice(0, 100),
        name: String(itemObj.name || 'Product').trim().slice(0, 160),
        qty: Math.max(1, Math.min(9999, Number(itemObj.qty) || 1)),
        unit: String(itemObj.unit || 'PCS').trim().slice(0, 24),
        price: Math.max(0, Number(itemObj.price) || 0),
        image: img.length <= 40000 ? img : '',
        brand: String(itemObj.brand || '').trim().slice(0, 80),
      };
    });
    return {
      id,
      storeSlug: String(o.storeSlug || 'mybusiness').trim().slice(0, 64),
      date: String(o.date || new Date().toISOString().split('T')[0]).slice(0, 24),
      createdAt: String(o.createdAt || new Date().toISOString()).slice(0, 40),
      status: String(o.status || 'Pending').trim().slice(0, 40),
      paymentMethod: String(o.paymentMethod || 'Cash on Delivery').trim().slice(0, 60),
      customerName: String(o.customerName || '').trim().slice(0, 100),
      phone: String(o.phone || '').trim().slice(0, 40),
      email: String(o.email || '').trim().slice(0, 120),
      address: String(o.address || '').trim().slice(0, 300),
      city: String(o.city || '').trim().slice(0, 80),
      subtotal: Math.max(0, Number(o.subtotal) || 0),
      deliveryFee: Math.max(0, Number(o.deliveryFee) || 0),
      total: Math.max(0, Number(o.total) || 0),
      items,
    };
  };

  app.post('/api/store/customer/register', (req: Request, res: Response) => {
    try {
      const name = String(req.body?.name || '').trim().slice(0, 100);
      const phone = String(req.body?.phone || '').trim().slice(0, 40);
      const email = String(req.body?.email || '').trim().slice(0, 120);
      const password = String(req.body?.password || '');
      const phoneKey = normalizePhoneKey(phone);

      if (!name) {
        res.status(400).json({ ok: false, error: 'Please enter your full name.' });
        return;
      }
      if (!phoneKey || phoneKey.length < 7) {
        res.status(400).json({ ok: false, error: 'Please enter a valid phone number.' });
        return;
      }
      if (password && password.length < 4) {
        res.status(400).json({ ok: false, error: 'Password must be at least 4 characters.' });
        return;
      }

      const customers = loadCustomers();
      const existing = customers.find((c) => c.phoneKey === phoneKey);
      if (existing) {
        res.status(409).json({
          ok: false,
          error: 'An account with this phone number already exists. Please sign in.',
        });
        return;
      }

      const now = new Date().toISOString();
      const creds = password ? hashPassword(password) : null;
      const customer: StoredCustomer = {
        id: `cust_${crypto.randomBytes(8).toString('hex')}`,
        phoneKey,
        phoneDisplay: phone,
        name,
        email,
        passwordHash: creds?.hash,
        passwordSalt: creds?.salt,
        addresses: [],
        orders: [],
        createdAt: now,
        updatedAt: now,
      };
      customers.push(customer);
      saveCustomers(customers);

      const token = signSessionToken(customer.id);
      setSessionCookie(res, token);
      res.status(201).json({
        ok: true,
        token,
        customer: sanitizePublicCustomer(customer),
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to create account right now.' });
    }
  });

  app.post('/api/store/customer/login', (req: Request, res: Response) => {
    try {
      const phone = String(req.body?.phone || '').trim();
      const password = String(req.body?.password || '');
      const phoneKey = normalizePhoneKey(phone);

      if (!phoneKey || !password) {
        res.status(400).json({ ok: false, error: 'Enter your phone number and password.' });
        return;
      }

      const customers = loadCustomers();
      const customer = customers.find((c) => c.phoneKey === phoneKey);
      if (!customer) {
        res.status(401).json({ ok: false, error: 'No account found for this phone number.' });
        return;
      }
      if (!customer.passwordHash || !customer.passwordSalt) {
        res.status(401).json({
          ok: false,
          error: 'No password is set yet for this number. Please complete checkout or create a new password.',
        });
        return;
      }
      if (!verifyPassword(password, customer.passwordSalt, customer.passwordHash)) {
        res.status(401).json({ ok: false, error: 'Incorrect phone number or password.' });
        return;
      }

      const token = signSessionToken(customer.id);
      setSessionCookie(res, token);
      res.json({
        ok: true,
        token,
        customer: sanitizePublicCustomer(customer),
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Sign in failed. Please try again.' });
    }
  });

  app.post('/api/store/customer/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/store/customer/me', (req: Request, res: Response) => {
    const cid = extractSessionCustomerId(req);
    if (!cid) {
      res.status(401).json({ ok: false, error: 'Not signed in.' });
      return;
    }
    const customers = loadCustomers();
    const customer = customers.find((c) => c.id === cid);
    if (!customer) {
      clearSessionCookie(res);
      res.status(401).json({ ok: false, error: 'Account not found.' });
      return;
    }
    res.json({ ok: true, customer: sanitizePublicCustomer(customer) });
  });

  app.put('/api/store/customer/profile', (req: Request, res: Response) => {
    const cid = extractSessionCustomerId(req);
    if (!cid) {
      res.status(401).json({ ok: false, error: 'Please sign in first.' });
      return;
    }
    const customers = loadCustomers();
    const customer = customers.find((c) => c.id === cid);
    if (!customer) {
      res.status(404).json({ ok: false, error: 'Account not found.' });
      return;
    }

    const name = String(req.body?.name ?? customer.name).trim().slice(0, 100);
    const email = String(req.body?.email ?? customer.email).trim().slice(0, 120);
    const phone = String(req.body?.phone ?? customer.phoneDisplay).trim().slice(0, 40);
    const phoneKey = normalizePhoneKey(phone);
    if (!name) {
      res.status(400).json({ ok: false, error: 'Full name is required.' });
      return;
    }
    if (!phoneKey || phoneKey.length < 7) {
      res.status(400).json({ ok: false, error: 'Valid phone number is required.' });
      return;
    }
    const conflict = customers.find((c) => c.id !== customer.id && c.phoneKey === phoneKey);
    if (conflict) {
      res.status(409).json({ ok: false, error: 'That phone number is already used by another account.' });
      return;
    }

    const newPassword = String(req.body?.newPassword || '');
    const currentPassword = String(req.body?.currentPassword || '');
    if (newPassword) {
      if (newPassword.length < 4) {
        res.status(400).json({ ok: false, error: 'New password must be at least 4 characters.' });
        return;
      }
      if (customer.passwordHash && customer.passwordSalt) {
        if (!currentPassword || !verifyPassword(currentPassword, customer.passwordSalt, customer.passwordHash)) {
          res.status(400).json({ ok: false, error: 'Current password is incorrect.' });
          return;
        }
      }
      const next = hashPassword(newPassword);
      customer.passwordHash = next.hash;
      customer.passwordSalt = next.salt;
    }

    customer.name = name;
    customer.email = email;
    customer.phoneDisplay = phone;
    customer.phoneKey = phoneKey;
    customer.updatedAt = new Date().toISOString();
    saveCustomers(customers);
    res.json({ ok: true, customer: sanitizePublicCustomer(customer) });
  });

  app.put('/api/store/customer/addresses', (req: Request, res: Response) => {
    const cid = extractSessionCustomerId(req);
    if (!cid) {
      res.status(401).json({ ok: false, error: 'Please sign in first.' });
      return;
    }
    const customers = loadCustomers();
    const customer = customers.find((c) => c.id === cid);
    if (!customer) {
      res.status(404).json({ ok: false, error: 'Account not found.' });
      return;
    }
    customer.addresses = sanitizeAddressList(req.body?.addresses);
    customer.updatedAt = new Date().toISOString();
    saveCustomers(customers);
    res.json({ ok: true, customer: sanitizePublicCustomer(customer) });
  });

  app.post('/api/store/customer/set-password', (req: Request, res: Response) => {
    const cid = extractSessionCustomerId(req);
    if (!cid) {
      res.status(401).json({ ok: false, error: 'Please sign in first.' });
      return;
    }
    const newPassword = String(req.body?.password || '');
    const currentPassword = String(req.body?.currentPassword || '');
    if (newPassword.length < 4) {
      res.status(400).json({ ok: false, error: 'Password must be at least 4 characters.' });
      return;
    }
    const customers = loadCustomers();
    const customer = customers.find((c) => c.id === cid);
    if (!customer) {
      res.status(404).json({ ok: false, error: 'Account not found.' });
      return;
    }
    if (customer.passwordHash && customer.passwordSalt) {
      if (!currentPassword || !verifyPassword(currentPassword, customer.passwordSalt, customer.passwordHash)) {
        res.status(400).json({ ok: false, error: 'Current password is incorrect.' });
        return;
      }
    }
    const next = hashPassword(newPassword);
    customer.passwordHash = next.hash;
    customer.passwordSalt = next.salt;
    customer.updatedAt = new Date().toISOString();
    saveCustomers(customers);
    res.json({ ok: true, customer: sanitizePublicCustomer(customer) });
  });

  app.post('/api/store/customer/remove-password', (req: Request, res: Response) => {
    const cid = extractSessionCustomerId(req);
    if (!cid) {
      res.status(401).json({ ok: false, error: 'Please sign in first.' });
      return;
    }
    const customers = loadCustomers();
    const customer = customers.find((c) => c.id === cid);
    if (!customer) {
      res.status(404).json({ ok: false, error: 'Account not found.' });
      return;
    }
    delete customer.passwordHash;
    delete customer.passwordSalt;
    customer.updatedAt = new Date().toISOString();
    saveCustomers(customers);
    res.json({ ok: true, customer: sanitizePublicCustomer(customer) });
  });

  app.post('/api/store/customer/checkout-sync', (req: Request, res: Response) => {
    try {
      const order = sanitizeOrderSnapshot(req.body?.order);
      if (!order) {
        res.status(400).json({ ok: false, error: 'Invalid order details.' });
        return;
      }
      const phone = String(req.body?.phone || order.phone || '').trim().slice(0, 40);
      const name = String(req.body?.name || order.customerName || 'Customer').trim().slice(0, 100);
      const email = String(req.body?.email || order.email || '').trim().slice(0, 120);
      const city = String(req.body?.city || order.city || '').trim().slice(0, 80);
      const address = String(req.body?.address || order.address || '').trim().slice(0, 260);
      const phoneKey = normalizePhoneKey(phone);
      if (!phoneKey || phoneKey.length < 7) {
        res.status(400).json({ ok: false, error: 'Valid phone number required.' });
        return;
      }

      const customers = loadCustomers();
      const sessionCid = extractSessionCustomerId(req);
      let customer = sessionCid ? customers.find((c) => c.id === sessionCid) : undefined;
      let needsPasswordSetup = false;
      let createdNew = false;

      if (!customer) {
        const byPhone = customers.find((c) => c.phoneKey === phoneKey);
        if (!byPhone) {
          const now = new Date().toISOString();
          customer = {
            id: `cust_${crypto.randomBytes(8).toString('hex')}`,
            phoneKey,
            phoneDisplay: phone,
            name,
            email,
            addresses: address
              ? [
                  {
                    id: `addr_${crypto.randomBytes(4).toString('hex')}`,
                    label: 'Home',
                    name,
                    phone,
                    city,
                    address,
                    area: '',
                    isDefault: true,
                  },
                ]
              : [],
            orders: [order],
            createdAt: now,
            updatedAt: now,
          };
          customers.push(customer);
          saveCustomers(customers);
          needsPasswordSetup = true;
          createdNew = true;
        } else if (!byPhone.passwordHash) {
          // Account has no password yet — attach order and prompt to set password
          if (!byPhone.orders.some((x) => x.id === order.id)) {
            byPhone.orders.unshift(order);
          }
          if (address && !byPhone.addresses.some((a) => a.address.toLowerCase() === address.toLowerCase())) {
            byPhone.addresses.push({
              id: `addr_${crypto.randomBytes(4).toString('hex')}`,
              label: byPhone.addresses.length === 0 ? 'Home' : 'Delivery',
              name,
              phone,
              city,
              address,
              area: '',
              isDefault: byPhone.addresses.length === 0,
            });
          }
          byPhone.updatedAt = new Date().toISOString();
          saveCustomers(customers);
          customer = byPhone;
          needsPasswordSetup = true;
        } else {
          // Existing password-protected account: attach order privately without signing in or leaking data
          if (!byPhone.orders.some((x) => x.id === order.id)) {
            byPhone.orders.unshift(order);
            byPhone.updatedAt = new Date().toISOString();
            saveCustomers(customers);
          }
          res.json({
            ok: true,
            attachedToExistingProtectedAccount: true,
            needsPasswordSetup: false,
            requiresSignIn: true,
          });
          return;
        }
      } else {
        if (!customer.orders.some((x) => x.id === order.id)) {
          customer.orders.unshift(order);
        }
        if (address && !customer.addresses.some((a) => a.address.toLowerCase() === address.toLowerCase())) {
          customer.addresses.push({
            id: `addr_${crypto.randomBytes(4).toString('hex')}`,
            label: customer.addresses.length === 0 ? 'Home' : 'Delivery',
            name,
            phone,
            city,
            address,
            area: '',
            isDefault: customer.addresses.length === 0,
          });
        }
        customer.updatedAt = new Date().toISOString();
        saveCustomers(customers);
        needsPasswordSetup = !customer.passwordHash;
      }

      const token = signSessionToken(customer.id);
      setSessionCookie(res, token);
      res.json({
        ok: true,
        token,
        createdNew,
        needsPasswordSetup,
        customer: sanitizePublicCustomer(customer),
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to sync order to account.' });
    }
  });

  app.get('/api/store/reviews', (req: Request, res: Response) => {
    const storeSlug = String(req.query.storeSlug || '').trim().toLowerCase().slice(0, 64);
    const itemId = String(req.query.itemId || '').trim().slice(0, 120);
    const data = readJsonFile<{ reviews?: StoredReview[] }>(REVIEWS_DB_FILE, {});
    const all = Array.isArray(data.reviews) ? data.reviews : [];
    const filtered = all
      .filter(
        (r) =>
          (!storeSlug || r.storeSlug === storeSlug) &&
          (!itemId || r.itemId === itemId)
      )
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    res.json({ ok: true, reviews: filtered });
  });

  app.post('/api/store/reviews', (req: Request, res: Response) => {
    try {
      const storeSlug = String(req.body?.storeSlug || '').trim().toLowerCase().slice(0, 64);
      const itemId = String(req.body?.itemId || '').trim().slice(0, 120);
      const author = String(req.body?.author || 'Verified Shopper').trim().slice(0, 80) || 'Verified Shopper';
      const rating = Math.max(1, Math.min(5, Math.round(Number(req.body?.rating) || 5)));
      const comment = String(req.body?.comment || '').trim().slice(0, 1000);

      if (!storeSlug || !itemId || comment.length < 2) {
        res.status(400).json({ ok: false, error: 'Please write a short review before submitting.' });
        return;
      }

      const data = readJsonFile<{ reviews?: StoredReview[] }>(REVIEWS_DB_FILE, {});
      const reviews = Array.isArray(data.reviews) ? data.reviews : [];
      const created: StoredReview = {
        id: `rev_${crypto.randomBytes(6).toString('hex')}`,
        storeSlug,
        itemId,
        author,
        rating,
        comment,
        createdAt: new Date().toISOString(),
      };
      reviews.unshift(created);
      writeJsonFile(REVIEWS_DB_FILE, { reviews: reviews.slice(0, 2000) });
      res.status(201).json({ ok: true, review: created });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to submit review right now.' });
    }
  });

  // ─── CMS Admin Auth (Email + Password, salted scrypt + HttpOnly cookie) ───
  const ADMIN_DB_FILE = path.resolve(STORE_DATA_ROOT, 'cms-admin.json');
  const ADMIN_COOKIE_NAME = 'idai_admin_session';
  const ADMIN_SESSION_SECRET =
    process.env.ADMIN_SESSION_SECRET || SESSION_SECRET;

  type AdminSessionRole = 'owner' | 'customer' | 'staff';
  const OWNER_ADMIN_EMAIL = 'idaistores43@gmail.com';
  const STAFF_USERS_DB_FILE = path.resolve(STORE_DATA_ROOT, 'staff-users.json');

  interface StoredAdmin {
    email: string;
    name: string;
    passwordSalt: string;
    passwordHash: string;
    createdAt: string;
    updatedAt: string;
  }

  interface StoredStaffUser {
    id: string;
    userId: string;
    name: string;
    email: string;
    phone: string;
    passwordSalt: string;
    passwordHash: string;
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
    updatedAt: string;
  }

  interface AuthenticatedAdminSession {
    email: string;
    name: string;
    updatedAt: string;
    role: AdminSessionRole;
    record: StoredAdmin | null;
    staffUser?: Omit<StoredStaffUser, 'passwordSalt' | 'passwordHash'>;
  }

  const adminLoginAttempts = new Map<string, { count: number; resetAt: number }>();

  const loadAdmin = (): StoredAdmin | null => {
    const data = readJsonFile<{ admin?: StoredAdmin | null }>(ADMIN_DB_FILE, {});
    const a = data.admin;
    if (!a || !a.email || !a.passwordHash || !a.passwordSalt) return null;
    return a;
  };

  const saveAdmin = (admin: StoredAdmin): void => {
    writeJsonFile(ADMIN_DB_FILE, { admin });
  };

  const loadStaffUsers = (): StoredStaffUser[] => {
    const data = readJsonFile<{ staff?: StoredStaffUser[] }>(STAFF_USERS_DB_FILE, {});
    return Array.isArray(data.staff) ? data.staff : [];
  };

  const saveStaffUsers = (staff: StoredStaffUser[]): void => {
    writeJsonFile(STAFF_USERS_DB_FILE, { staff });
  };

  const toPublicStaffUser = (
    u: StoredStaffUser
  ): Omit<StoredStaffUser, 'passwordSalt' | 'passwordHash'> => {
    const { passwordSalt: _s, passwordHash: _h, ...rest } = u;
    return rest;
  };

  const signAdminToken = (
    email: string,
    role: AdminSessionRole = 'customer',
    extra?: { licensed?: boolean; name?: string }
  ): string => {
    const payload = Buffer.from(
      JSON.stringify({
        adm: email.toLowerCase(),
        role,
        ...(extra?.licensed ? { lic: true } : {}),
        ...(extra?.name ? { nm: String(extra.name).slice(0, 80) } : {}),
        exp: Date.now() + 14 * 24 * 60 * 60 * 1000,
      })
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', ADMIN_SESSION_SECRET)
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  };

  const verifyAdminToken = (
    token: string
  ): { email: string; role: AdminSessionRole; licensed?: boolean; name?: string } | null => {
    try {
      const [payload, sig] = String(token || '').split('.');
      if (!payload || !sig) return null;
      const expected = crypto
        .createHmac('sha256', ADMIN_SESSION_SECRET)
        .update(payload)
        .digest('base64url');
      const sigBuf = Buffer.from(sig);
      const expBuf = Buffer.from(expected);
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return null;
      }
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        adm?: string;
        role?: string;
        lic?: boolean;
        nm?: string;
        exp?: number;
      };
      if (!decoded.adm || !decoded.exp || decoded.exp < Date.now()) return null;
      const role: AdminSessionRole =
        decoded.role === 'owner' ? 'owner' : decoded.role === 'staff' ? 'staff' : 'customer';
      return {
        email: decoded.adm.toLowerCase(),
        role,
        licensed: decoded.lic === true,
        name: typeof decoded.nm === 'string' ? decoded.nm : undefined,
      };
    } catch {
      return null;
    }
  };

  const setAdminCookie = (res: Response, token: string): void => {
    res.setHeader(
      'Set-Cookie',
      `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=${14 * 24 * 60 * 60}`
    );
  };

  const clearAdminCookie = (res: Response): void => {
    res.setHeader(
      'Set-Cookie',
      `${ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=0`
    );
  };

  const getAuthenticatedAdmin = (req: Request): AuthenticatedAdminSession | null => {
    const cookies = parseCookies(req.headers.cookie);
    const tok = cookies[ADMIN_COOKIE_NAME];
    if (!tok) return null;
    const verified = verifyAdminToken(tok);
    if (!verified) return null;
    if (verified.role === 'owner') {
      if (verified.email !== OWNER_ADMIN_EMAIL) return null;
      return {
        email: OWNER_ADMIN_EMAIL,
        name: 'Software Owner',
        updatedAt: '',
        role: 'owner',
        record: null,
      };
    }
    if (verified.role === 'staff') {
      const match = loadStaffUsers().find(
        (u) => u.active !== false && u.email.toLowerCase() === verified.email
      );
      if (!match) return null;
      return {
        email: match.email,
        name: match.name,
        updatedAt: match.updatedAt,
        role: 'staff',
        record: null,
        staffUser: toPublicStaffUser(match),
      };
    }
    const admin = loadAdmin();
    if (verified.licensed === true) {
      return {
        email: verified.email,
        name: verified.name || verified.email,
        updatedAt: admin?.updatedAt || '',
        role: 'customer',
        record: admin,
      };
    }
    if (!admin || verified.email !== admin.email.toLowerCase()) {
      return null;
    }
    return {
      email: admin.email,
      name: admin.name,
      updatedAt: admin.updatedAt,
      role: 'customer',
      record: admin,
    };
  };

  const requireAdminSession = (
    req: Request,
    res: Response
  ): AuthenticatedAdminSession | null => {
    const admin = getAuthenticatedAdmin(req);
    if (!admin) {
      res.status(401).json({ ok: false, error: 'Admin login required.' });
      return null;
    }
    return admin;
  };

  app.get('/api/admin/me', (req: Request, res: Response) => {
    const admin = loadAdmin();
    const authed = getAuthenticatedAdmin(req);
    if (!authed) {
      res.json({ ok: true, configured: Boolean(admin), authenticated: false });
      return;
    }
    res.json({
      ok: true,
      configured: Boolean(admin),
      authenticated: true,
      role: authed.role,
      admin: {
        email: authed.email,
        name: authed.name,
        updatedAt: authed.updatedAt,
        role: authed.role,
      },
      staffUser: authed.staffUser || null,
    });
  });

  app.post('/api/admin/setup', (req: Request, res: Response) => {
    try {
      if (loadAdmin()) {
        res.status(409).json({ ok: false, error: 'Admin account is already configured.' });
        return;
      }
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const name = String(req.body?.name || 'Store Admin').trim().slice(0, 80) || 'Store Admin';
      if (!email || !email.includes('@')) {
        res.status(400).json({ ok: false, error: 'Please provide a valid email address.' });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ ok: false, error: 'Password must be at least 6 characters.' });
        return;
      }
      const creds = hashPassword(password);
      const now = new Date().toISOString();
      const record: StoredAdmin = {
        email,
        name,
        passwordSalt: creds.salt,
        passwordHash: creds.hash,
        createdAt: now,
        updatedAt: now,
      };
      saveAdmin(record);
      setAdminCookie(res, signAdminToken(record.email, 'customer'));
      res.json({
        ok: true,
        role: 'customer',
        admin: { email: record.email, name: record.name, updatedAt: record.updatedAt, role: 'customer' },
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to create admin account.' });
    }
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    try {
      const admin = loadAdmin();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const key = `${req.ip || 'local'}:${email}`;
      const nowMs = Date.now();
      const attempt = adminLoginAttempts.get(key);
      if (attempt && attempt.resetAt > nowMs && attempt.count >= 8) {
        res.status(429).json({
          ok: false,
          error: 'Too many failed attempts. Please wait a few minutes and try again.',
        });
        return;
      }

      // 1) Check Main Store Admin credentials
      if (admin && email === admin.email.toLowerCase()) {
        if (verifyPassword(password, admin.passwordSalt, admin.passwordHash)) {
          adminLoginAttempts.delete(key);
          setAdminCookie(res, signAdminToken(admin.email, 'customer'));
          res.json({
            ok: true,
            role: 'customer',
            admin: { email: admin.email, name: admin.name, updatedAt: admin.updatedAt, role: 'customer' },
          });
          return;
        }
      }

      // 2) Check registered Staff User accounts synced by the Main Owner
      const staffMatch = loadStaffUsers().find(
        (u) =>
          (u.email && u.email.toLowerCase() === email) ||
          (u.userId && u.userId.toLowerCase() === email)
      );
      if (staffMatch) {
        if (staffMatch.active === false) {
          res.status(403).json({
            ok: false,
            error: `Staff account "${staffMatch.name}" is currently paused by the Main Owner.`,
          });
          return;
        }
        if (verifyPassword(password, staffMatch.passwordSalt, staffMatch.passwordHash)) {
          adminLoginAttempts.delete(key);
          const pubStaff = toPublicStaffUser(staffMatch);
          setAdminCookie(res, signAdminToken(staffMatch.email || staffMatch.userId, 'staff'));
          res.json({
            ok: true,
            role: 'staff',
            admin: {
              email: staffMatch.email || staffMatch.userId,
              name: staffMatch.name,
              updatedAt: staffMatch.updatedAt,
              role: 'staff',
            },
            staffUser: pubStaff,
          });
          return;
        }
      }

      if (!admin && loadStaffUsers().length === 0) {
        res.status(400).json({ ok: false, error: 'Admin account not set up yet.' });
        return;
      }

      const nextCount = attempt && attempt.resetAt > nowMs ? attempt.count + 1 : 1;
      adminLoginAttempts.set(key, { count: nextCount, resetAt: nowMs + 10 * 60 * 1000 });
      res.status(401).json({ ok: false, error: 'Invalid email or password.' });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to sign in right now.' });
    }
  });

  app.post('/api/admin/logout', (_req: Request, res: Response) => {
    clearAdminCookie(res);
    res.json({ ok: true });
  });

  // ─── Device Location Hint (proxy geo headers, no mock data) ───
  app.get('/api/device/location', (req: Request, res: Response) => {
    const city = String(
      req.headers['x-appengine-city'] ||
        req.headers['cf-ipcity'] ||
        req.headers['x-vercel-ip-city'] ||
        ''
    ).trim();
    const region = String(
      req.headers['x-appengine-region'] ||
        req.headers['cf-region'] ||
        req.headers['x-vercel-ip-country-region'] ||
        ''
    ).trim();
    const country = String(
      req.headers['x-appengine-country'] ||
        req.headers['cf-ipcountry'] ||
        req.headers['x-vercel-ip-country'] ||
        ''
    ).trim();
    const parts = [city, region, country].filter((p) => p && p.toLowerCase() !== 'zz' && p !== '?');
    res.json({ ok: true, location: parts.join(', ') });
  });

  // ─── Shopkeeper Clear Business Data Secret Password (salted scrypt) ───
  const SECURITY_FILE = path.join(STORE_DATA_ROOT, 'security.json');
  const clearPwdAttempts = new Map<string, { count: number; resetAt: number }>();

  const loadClearSecurity = (): Record<
    string,
    { passwordSalt: string; passwordHash: string; updatedAt: number }
  > => {
    try {
      if (fs.existsSync(SECURITY_FILE)) {
        const raw = JSON.parse(fs.readFileSync(SECURITY_FILE, 'utf8'));
        if (raw && typeof raw === 'object') return raw;
      }
    } catch {
      // ignore read errors
    }
    return {};
  };

  const saveClearSecurity = (
    data: Record<string, { passwordSalt: string; passwordHash: string; updatedAt: number }>
  ) => {
    fs.mkdirSync(STORE_DATA_ROOT, { recursive: true });
    fs.writeFileSync(SECURITY_FILE, JSON.stringify(data, null, 2), 'utf8');
  };

  const resolveSecurityScope = (req: Request): string => {
    const raw = String(req.query.scopeKey || req.body?.scopeKey || 'default').trim();
    return raw.replace(/[^a-zA-Z0-9._:@-]/g, '_').slice(0, 80) || 'default';
  };

  app.get('/api/security/clear-data-password/status', (req: Request, res: Response) => {
    const scope = resolveSecurityScope(req);
    const all = loadClearSecurity();
    const rec = all[scope] || all.default;
    res.json({
      ok: true,
      configured: Boolean(rec?.passwordHash && rec?.passwordSalt),
      updatedAt: rec?.updatedAt || null,
    });
  });

  app.post('/api/security/clear-data-password/set', (req: Request, res: Response) => {
    try {
      const scope = resolveSecurityScope(req);
      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');
      if (newPassword.length < 6) {
        res.status(400).json({ ok: false, error: 'Secret password must be at least 6 characters.' });
        return;
      }
      const all = loadClearSecurity();
      const existing = all[scope] || all.default;
      if (existing?.passwordHash && existing?.passwordSalt) {
        if (!currentPassword || !verifyPassword(currentPassword, existing.passwordSalt, existing.passwordHash)) {
          res.status(401).json({ ok: false, error: 'Current secret password is incorrect.' });
          return;
        }
      }
      const hashed = hashPassword(newPassword);
      all[scope] = {
        passwordSalt: hashed.salt,
        passwordHash: hashed.hash,
        updatedAt: Date.now(),
      };
      saveClearSecurity(all);
      res.json({ ok: true, configured: true, updatedAt: all[scope].updatedAt });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to save secret password right now.' });
    }
  });

  app.post('/api/security/clear-data-password/verify', (req: Request, res: Response) => {
    try {
      const scope = resolveSecurityScope(req);
      const ipKey = `${req.ip || 'local'}:${scope}`;
      const nowMs = Date.now();
      const attempt = clearPwdAttempts.get(ipKey);
      if (attempt && attempt.resetAt > nowMs && attempt.count >= 8) {
        res.status(429).json({ ok: false, error: 'Too many wrong attempts. Please wait a few minutes.' });
        return;
      }

      const password = String(req.body?.password || '');
      const all = loadClearSecurity();
      const rec = all[scope] || all.default;
      if (!rec?.passwordHash || !rec?.passwordSalt) {
        res.status(400).json({ ok: false, error: 'Shopkeeper secret password is not set yet.' });
        return;
      }
      if (!password || !verifyPassword(password, rec.passwordSalt, rec.passwordHash)) {
        const nextCount = attempt && attempt.resetAt > nowMs ? attempt.count + 1 : 1;
        clearPwdAttempts.set(ipKey, { count: nextCount, resetAt: nowMs + 10 * 60 * 1000 });
        res.status(401).json({ ok: false, error: 'Galat password! Sirf shopkeeper ka khaas password dalein.' });
        return;
      }
      clearPwdAttempts.delete(ipKey);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to verify secret password right now.' });
    }
  });

  app.post('/api/admin/reset-with-google', async (req: Request, res: Response) => {
    try {
      const currentAdmin = loadAdmin();
      if (!currentAdmin) {
        res.status(400).json({ ok: false, error: 'Admin account not set up yet. Please create one now.' });
        return;
      }
      const idToken = String(req.body?.idToken || '').trim();
      const newPassword = String(req.body?.newPassword || '');
      if (!idToken) {
        res.status(400).json({ ok: false, error: 'Please verify your Google account first.' });
        return;
      }
      if (newPassword.length < 6) {
        res.status(400).json({ ok: false, error: 'New password must be at least 6 characters.' });
        return;
      }

      const firebaseCfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (!fs.existsSync(firebaseCfgPath)) {
        res.status(503).json({ ok: false, error: 'Google verification is not configured on this server.' });
        return;
      }
      const firebaseCfg = JSON.parse(fs.readFileSync(firebaseCfgPath, 'utf8')) as { apiKey?: string };
      const apiKey = String(firebaseCfg.apiKey || '').trim();
      if (!apiKey) {
        res.status(503).json({ ok: false, error: 'Google verification key is missing.' });
        return;
      }

      const verifyRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!verifyRes.ok) {
        res.status(401).json({ ok: false, error: 'Google verification failed or expired. Please try again.' });
        return;
      }
      const verifyData = (await verifyRes.json()) as {
        users?: Array<{ email?: string; emailVerified?: boolean }>;
      };
      const googleUser = verifyData.users?.[0];
      const verifiedEmail = String(googleUser?.email || '').trim().toLowerCase();
      if (!verifiedEmail || googleUser?.emailVerified !== true) {
        res.status(401).json({ ok: false, error: 'Please use a verified Google email account.' });
        return;
      }
      if (verifiedEmail !== currentAdmin.email.toLowerCase()) {
        res.status(403).json({
          ok: false,
          error: 'This Google account does not match the registered CMS admin email.',
        });
        return;
      }

      const hashed = hashPassword(newPassword);
      const updated: StoredAdmin = {
        ...currentAdmin,
        passwordSalt: hashed.salt,
        passwordHash: hashed.hash,
        updatedAt: new Date().toISOString(),
      };
      saveAdmin(updated);
      adminLoginAttempts.clear();
      setAdminCookie(res, signAdminToken(updated.email, 'customer'));
      res.json({
        ok: true,
        role: 'customer',
        admin: { email: updated.email, name: updated.name, updatedAt: updated.updatedAt, role: 'customer' },
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to reset admin password right now.' });
    }
  });

  // Owner ID Google Sign-In strictly for Software Owner (Licenses & Software Updates).
  // Never creates or overwrites the customer store admin credentials file.
  app.post('/api/admin/owner-google-login', async (req: Request, res: Response) => {
    try {
      const idToken = String(req.body?.idToken || '').trim();
      if (!idToken) {
        res.status(400).json({ ok: false, error: 'Google sign-in token is missing.' });
        return;
      }

      const firebaseCfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (!fs.existsSync(firebaseCfgPath)) {
        res.status(503).json({ ok: false, error: 'Google verification is not configured.' });
        return;
      }
      const firebaseCfg = JSON.parse(fs.readFileSync(firebaseCfgPath, 'utf8')) as { apiKey?: string };
      const apiKey = String(firebaseCfg.apiKey || '').trim();
      if (!apiKey) {
        res.status(503).json({ ok: false, error: 'Google verification key is missing.' });
        return;
      }

      const verifyRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!verifyRes.ok) {
        res.status(401).json({ ok: false, error: 'Google verification failed. Please try again.' });
        return;
      }
      const verifyData = (await verifyRes.json()) as {
        users?: Array<{ email?: string; emailVerified?: boolean; displayName?: string }>;
      };
      const googleUser = verifyData.users?.[0];
      const verifiedEmail = String(googleUser?.email || '').trim().toLowerCase();
      if (!verifiedEmail || googleUser?.emailVerified !== true) {
        res.status(401).json({ ok: false, error: 'Please use a verified Google account.' });
        return;
      }

      if (verifiedEmail !== OWNER_ADMIN_EMAIL) {
        res.status(403).json({
          ok: false,
          error: 'Only the authorized Software Owner Google ID can sign in here.',
        });
        return;
      }

      const ownerName = String(googleUser?.displayName || 'Software Owner').trim().slice(0, 80);
      adminLoginAttempts.clear();
      setAdminCookie(res, signAdminToken(OWNER_ADMIN_EMAIL, 'owner'));
      res.json({
        ok: true,
        role: 'owner',
        ownerEmail: OWNER_ADMIN_EMAIL,
        admin: {
          email: OWNER_ADMIN_EMAIL,
          name: ownerName,
          updatedAt: new Date().toISOString(),
          role: 'owner',
        },
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to sign in with Owner ID right now.' });
    }
  });

  // Unified Gmail-only Login for Owner ID, Licensed Main IDs, and Licensed User IDs.
  // Verifies the Google ID token AND checks the user's Firestore license document server-side
  // using the user's own verified Bearer token.
  app.post('/api/admin/google-login', async (req: Request, res: Response) => {
    try {
      const idToken = String(req.body?.idToken || '').trim();
      if (!idToken) {
        res.status(400).json({ ok: false, error: 'Google sign-in token is missing.' });
        return;
      }

      const firebaseCfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (!fs.existsSync(firebaseCfgPath)) {
        res.status(503).json({ ok: false, error: 'Google verification is not configured.' });
        return;
      }
      const firebaseCfg = JSON.parse(fs.readFileSync(firebaseCfgPath, 'utf8')) as {
        apiKey?: string;
        projectId?: string;
        firestoreDatabaseId?: string;
      };
      const apiKey = String(firebaseCfg.apiKey || '').trim();
      const projectId = String(firebaseCfg.projectId || '').trim();
      const databaseId = String(firebaseCfg.firestoreDatabaseId || '(default)').trim() || '(default)';
      if (!apiKey || !projectId) {
        res.status(503).json({ ok: false, error: 'Firebase configuration is incomplete.' });
        return;
      }

      const verifyRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!verifyRes.ok) {
        res.status(401).json({ ok: false, error: 'Google verification failed. Please try again.' });
        return;
      }
      const verifyData = (await verifyRes.json()) as {
        users?: Array<{ email?: string; emailVerified?: boolean; displayName?: string }>;
      };
      const googleUser = verifyData.users?.[0];
      const verifiedEmail = String(googleUser?.email || '').trim().toLowerCase();
      if (!verifiedEmail || googleUser?.emailVerified !== true) {
        res.status(401).json({ ok: false, error: 'Please sign in with a verified Gmail account.' });
        return;
      }

      // Software Owner ID always enters Owner mode
      if (verifiedEmail === OWNER_ADMIN_EMAIL) {
        const ownerName = String(googleUser?.displayName || 'Software Owner').trim().slice(0, 80);
        adminLoginAttempts.clear();
        setAdminCookie(res, signAdminToken(OWNER_ADMIN_EMAIL, 'owner'));
        res.json({
          ok: true,
          role: 'owner',
          admin: {
            email: OWNER_ADMIN_EMAIL,
            name: ownerName,
            updatedAt: new Date().toISOString(),
            role: 'owner',
          },
        });
        return;
      }

      // Verify license record in Firestore directly using the caller's verified Google Bearer token
      const b64url = Buffer.from(verifiedEmail, 'utf8').toString('base64url');
      const docId = `lic_${b64url}`.slice(0, 128);
      const licUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${encodeURIComponent(databaseId)}/documents/licenses/${encodeURIComponent(docId)}`;

      const licRes = await fetch(licUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (licRes.status === 404) {
        res.status(403).json({
          ok: false,
          error: `Email "${verifiedEmail}" is not registered. Only Owner-registered Gmail accounts can log in.`,
        });
        return;
      }
      if (!licRes.ok) {
        res.status(403).json({
          ok: false,
          error: 'Could not verify license status for this Gmail account. Please try again.',
        });
        return;
      }
      const licDoc = (await licRes.json()) as {
        fields?: Record<string, { stringValue?: string }>;
      };
      const fields = licDoc.fields || {};
      const status = String(fields.status?.stringValue || '').toLowerCase();
      const expiresAt = String(fields.expiresAt?.stringValue || '').trim();
      const accountType = String(fields.accountType?.stringValue || 'main').toLowerCase();
      const parentMainEmail = String(fields.parentMainEmail?.stringValue || '').trim().toLowerCase();
      const parentStatus = String(fields.parentStatus?.stringValue || 'active').toLowerCase();
      const parentExpiresAt = String(fields.parentExpiresAt?.stringValue || '').trim();
      const customerName =
        String(fields.customerName?.stringValue || googleUser?.displayName || verifiedEmail)
          .trim()
          .slice(0, 80) || verifiedEmail;
      const isUserAccount = accountType === 'user';
      const todayIso = new Date().toISOString().slice(0, 10);

      if (status === 'suspended') {
        res.status(403).json({
          ok: false,
          error: `Your ${isUserAccount ? 'User ID' : 'Main ID'} license has been suspended by the Owner.`,
        });
        return;
      }
      if (expiresAt && expiresAt < todayIso) {
        res.status(403).json({
          ok: false,
          error: `Your ${isUserAccount ? 'User ID' : 'Main ID'} license expired on ${expiresAt}. Contact the Owner to renew.`,
        });
        return;
      }

      // Customer Main IDs are permanently disabled — single Owner ID + User IDs only.
      if (!isUserAccount) {
        res.status(403).json({
          ok: false,
          error: `Customer Main IDs are disabled. Only Owner (${OWNER_ADMIN_EMAIL}) and Owner-registered User IDs can log in.`,
        });
        return;
      }

      if (parentStatus === 'suspended') {
        res.status(403).json({
          ok: false,
          error: `Your linked Owner business (${parentMainEmail || OWNER_ADMIN_EMAIL}) is currently suspended.`,
        });
        return;
      }
      if (parentExpiresAt && parentExpiresAt < todayIso) {
        res.status(403).json({
          ok: false,
          error: `Your linked Owner business (${parentMainEmail || OWNER_ADMIN_EMAIL}) expired on ${parentExpiresAt}.`,
        });
        return;
      }
      const match = loadStaffUsers().find((u) => u.email.toLowerCase() === verifiedEmail);
      if (!match) {
        res.status(403).json({
          ok: false,
          error: `Your User ID license is active! Ask the Owner (${OWNER_ADMIN_EMAIL}) to add this Gmail in Staff Users / Sync settings.`,
        });
        return;
      }
      if (match.active === false) {
        res.status(403).json({
          ok: false,
          error: `Staff account "${match.name}" is currently paused by the Owner.`,
        });
        return;
      }
      const pubStaff = toPublicStaffUser(match);
      setAdminCookie(res, signAdminToken(match.email, 'staff'));
      res.json({
        ok: true,
        role: 'staff',
        admin: {
          email: match.email,
          name: match.name,
          updatedAt: match.updatedAt,
          role: 'staff',
        },
        staffUser: pubStaff,
      });
      return;
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to sign in with Gmail right now.' });
    }
  });

  app.post('/api/admin/change-credentials', (req: Request, res: Response) => {
    try {
      const session = requireAdminSession(req, res);
      if (!session) return;
      if (session.role === 'staff') {
        res.status(403).json({ ok: false, error: 'Staff users cannot change main admin credentials.' });
        return;
      }
      const currentAdmin = session.record || loadAdmin();
      if (!currentAdmin) {
        res.status(400).json({ ok: false, error: 'Store admin credentials are not configured yet.' });
        return;
      }
      const currentPassword = String(req.body?.currentPassword || '');
      if (!verifyPassword(currentPassword, currentAdmin.passwordSalt, currentAdmin.passwordHash)) {
        res.status(401).json({ ok: false, error: 'Current password is incorrect.' });
        return;
      }
      const nextEmail = String(req.body?.email || currentAdmin.email).trim().toLowerCase();
      const nextName = String(req.body?.name || currentAdmin.name).trim().slice(0, 80) || currentAdmin.name;
      const nextPassword = String(req.body?.newPassword || '');
      if (!nextEmail || !nextEmail.includes('@')) {
        res.status(400).json({ ok: false, error: 'Please provide a valid email address.' });
        return;
      }
      let nextSalt = currentAdmin.passwordSalt;
      let nextHash = currentAdmin.passwordHash;
      if (nextPassword) {
        if (nextPassword.length < 6) {
          res.status(400).json({ ok: false, error: 'New password must be at least 6 characters.' });
          return;
        }
        const hashed = hashPassword(nextPassword);
        nextSalt = hashed.salt;
        nextHash = hashed.hash;
      }
      const updated: StoredAdmin = {
        ...currentAdmin,
        email: nextEmail,
        name: nextName,
        passwordSalt: nextSalt,
        passwordHash: nextHash,
        updatedAt: new Date().toISOString(),
      };
      saveAdmin(updated);
      setAdminCookie(res, signAdminToken(updated.email, 'customer'));
      res.json({
        ok: true,
        role: 'customer',
        admin: { email: updated.email, name: updated.name, updatedAt: updated.updatedAt, role: 'customer' },
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to update admin credentials.' });
    }
  });

  // CMS Customer Data Directory (protected by admin session, never exposes raw hashes/plaintext)
  app.get('/api/store/customers', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const customers = loadCustomers()
        .map((c) => sanitizePublicCustomer(c))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      res.json({ ok: true, customers });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to load customer directory.' });
    }
  });

  app.post('/api/store/customers/:id/reset-password', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const targetId = String(req.params.id || '').trim();
      const newPassword = String(req.body?.password || '');
      if (!targetId) {
        res.status(400).json({ ok: false, error: 'Missing customer ID.' });
        return;
      }
      if (newPassword.length < 4) {
        res.status(400).json({ ok: false, error: 'New password must be at least 4 characters.' });
        return;
      }
      const customers = loadCustomers();
      const customer = customers.find((c) => c.id === targetId);
      if (!customer) {
        res.status(404).json({ ok: false, error: 'Customer not found.' });
        return;
      }
      const next = hashPassword(newPassword);
      customer.passwordHash = next.hash;
      customer.passwordSalt = next.salt;
      customer.updatedAt = new Date().toISOString();
      saveCustomers(customers);
      res.json({ ok: true, customer: sanitizePublicCustomer(customer) });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to reset customer password.' });
    }
  });

  // ─── Storefront Shared Orders Queue & Percentage Discount Coupons ───
  const STORE_ORDERS_DB_FILE = path.resolve(STORE_DATA_ROOT, 'store-orders.json');
  const STORE_COUPONS_DB_FILE = path.resolve(STORE_DATA_ROOT, 'store-coupons.json');

  interface StoredCoupon {
    id: string;
    code: string;
    discountPct: number;
    active: boolean;
    minOrder?: number;
    maxDiscount?: number;
    expiresAt?: string;
    usageCount?: number;
    note?: string;
    createdAt: string;
    updatedAt: number;
  }

  const loadStoreOrders = (): Record<string, unknown>[] => {
    const data = readJsonFile<{ orders?: Record<string, unknown>[] }>(STORE_ORDERS_DB_FILE, {});
    return Array.isArray(data.orders) ? data.orders : [];
  };

  const saveStoreOrders = (orders: Record<string, unknown>[]): void => {
    writeJsonFile(STORE_ORDERS_DB_FILE, { orders: orders.slice(0, 1000) });
  };

  const loadStoreCoupons = (): StoredCoupon[] => {
    const data = readJsonFile<{ coupons?: StoredCoupon[] }>(STORE_COUPONS_DB_FILE, {});
    return Array.isArray(data.coupons) ? data.coupons : [];
  };

  const saveStoreCoupons = (coupons: StoredCoupon[]): void => {
    writeJsonFile(STORE_COUPONS_DB_FILE, { coupons: coupons.slice(0, 300) });
  };

  const sanitizeServerOrder = (raw: unknown): Record<string, unknown> | null => {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    const id = String(o.id || '').trim().slice(0, 120);
    if (!id) return null;
    const rawItems = Array.isArray(o.items) ? o.items : [];
    const items = rawItems.slice(0, 100).map((it) => {
      const line = (it || {}) as Record<string, unknown>;
      const img = String(line.image || '').trim();
      return {
        itemId: String(line.itemId || '').trim().slice(0, 128),
        name: String(line.name || 'Product').trim().slice(0, 160),
        qty: Math.max(0, Math.min(9999, Number(line.qty) || 0)),
        price: Math.max(0, Number(line.price) || 0),
        total: Math.max(0, Number(line.total) || 0),
        image: img.length <= 180000 ? img : '',
      };
    });
    if (items.length === 0) return null;

    const subtotal = Math.max(0, Number(o.subtotal) || 0);
    const discount = Math.max(0, Number(o.discount) || 0);
    const otherCharges = Math.max(0, Number(o.otherCharges) || 0);
    const computedTotal = Math.max(0, Math.round((subtotal - discount + otherCharges) * 100) / 100);
    const rawSlip = String(o.paymentSlip || '').trim();
    const statusRaw = String(o.status || 'Open');
    const status =
      statusRaw === 'Delivered' || statusRaw === 'Cancelled' || statusRaw === 'Returned'
        ? statusRaw
        : 'Open';
    const deliveryType = o.deliveryType === 'pickup' ? 'pickup' : 'delivery';
    const totalWeightKg = Number.isFinite(Number(o.totalWeightKg))
      ? Math.max(0, Math.round(Number(o.totalWeightKg) * 1000) / 1000)
      : 0;

    return {
      id,
      storeSlug: String(o.storeSlug || 'idaistores43').trim().toLowerCase().slice(0, 64),
      orderNo: String(o.orderNo || id.slice(-6)).trim().slice(0, 40),
      orderRefId: String(o.orderRefId || id).trim().slice(0, 80),
      placedAt: String(o.placedAt || new Date().toLocaleString()).trim().slice(0, 60),
      date: String(o.date || new Date().toISOString().split('T')[0]).trim().slice(0, 20),
      status,
      customerName: String(o.customerName || 'Customer').trim().slice(0, 120),
      phone: String(o.phone || '').trim().slice(0, 40),
      customerEmail: String(o.customerEmail || '').trim().slice(0, 120),
      address: String(o.address || '').trim().slice(0, 300),
      deliveryType,
      firmId: String(o.firmId || '').trim().slice(0, 64),
      firmName: String(o.firmName || '').trim().slice(0, 160),
      items,
      subtotal,
      discount,
      otherCharges,
      total: Number.isFinite(Number(o.total)) && Number(o.total) >= 0 ? Number(o.total) : computedTotal,
      convertedToSale: Boolean(o.convertedToSale),
      convertedInvNo: String(o.convertedInvNo || '').trim().slice(0, 60),
      paymentMethod: o.paymentMethod === 'bank_transfer' ? 'bank_transfer' : 'cod',
      paymentBankId: String(o.paymentBankId || '').trim().slice(0, 64),
      paymentBankName: String(o.paymentBankName || '').trim().slice(0, 120),
      paymentBankTitle: String(o.paymentBankTitle || '').trim().slice(0, 120),
      paymentBankAccountNo: String(o.paymentBankAccountNo || '').trim().slice(0, 80),
      paymentBankIban: String(o.paymentBankIban || '').trim().slice(0, 80),
      paymentRef: String(o.paymentRef || '').trim().slice(0, 120),
      paymentSlip: rawSlip.length <= 240000 ? rawSlip : '',
      totalWeightKg,
      weightEdited: Boolean(o.weightEdited),
      deliveryChargeEdited: Boolean(o.deliveryChargeEdited),
      deliverySuggestedFee: Math.max(0, Number(o.deliverySuggestedFee) || 0),
      couponCode: String(o.couponCode || '').trim().toUpperCase().slice(0, 40),
      couponDiscountPct: Math.max(0, Math.min(100, Number(o.couponDiscountPct) || 0)),
      trackingNumber: String(o.trackingNumber || '').trim().slice(0, 80),
      orderConfirmed: Boolean(o.orderConfirmed),
      orderConfirmedAt: String(o.orderConfirmedAt || '').trim().slice(0, 60),
      orderConfirmedNote: String(o.orderConfirmedNote || '').trim().slice(0, 300),
      updatedAt: Date.now(),
    };
  };

  app.post('/api/store/orders', (req: Request, res: Response) => {
    try {
      const cleaned = sanitizeServerOrder(req.body?.order || req.body);
      if (!cleaned) {
        res.status(400).json({ ok: false, error: 'Order data is incomplete or has no items.' });
        return;
      }
      if (!String(cleaned.phone || '').trim()) {
        res.status(400).json({ ok: false, error: 'Customer phone number is required.' });
        return;
      }

      const orders = loadStoreOrders();
      const idx = orders.findIndex((o) => String(o.id) === String(cleaned.id));
      if (idx >= 0) {
        orders[idx] = { ...orders[idx], ...cleaned };
      } else {
        orders.unshift(cleaned);
        const appliedCode = String(cleaned.couponCode || '').trim().toUpperCase();
        if (appliedCode) {
          const coupons = loadStoreCoupons();
          const cIdx = coupons.findIndex((c) => c.code.toUpperCase() === appliedCode);
          if (cIdx >= 0) {
            coupons[cIdx] = {
              ...coupons[cIdx],
              usageCount: (Number(coupons[cIdx].usageCount) || 0) + 1,
              updatedAt: Date.now(),
            };
            saveStoreCoupons(coupons);
          }
        }
      }
      saveStoreOrders(orders);
      res.status(201).json({ ok: true, order: cleaned });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to save order right now.' });
    }
  });

  app.get('/api/store/orders', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const orders = loadStoreOrders().sort(
        (a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0)
      );
      res.json({ ok: true, orders });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to load store orders.' });
    }
  });

  app.patch('/api/store/orders/:id', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const targetId = String(req.params.id || '').trim();
      if (!targetId) {
        res.status(400).json({ ok: false, error: 'Missing order ID.' });
        return;
      }
      const orders = loadStoreOrders();
      const idx = orders.findIndex((o) => String(o.id) === targetId);
      if (idx < 0) {
        res.status(404).json({ ok: false, error: 'Order not found.' });
        return;
      }
      const current = orders[idx];
      const patch = (req.body || {}) as Record<string, unknown>;
      const nextStatus =
        patch.status === 'Delivered' ||
        patch.status === 'Cancelled' ||
        patch.status === 'Returned' ||
        patch.status === 'Open'
          ? patch.status
          : current.status;
      const nextSubtotal = Math.max(0, Number(current.subtotal) || 0);
      const nextDiscount =
        patch.discount !== undefined ? Math.max(0, Number(patch.discount) || 0) : Math.max(0, Number(current.discount) || 0);
      const nextOtherCharges =
        patch.otherCharges !== undefined
          ? Math.max(0, Number(patch.otherCharges) || 0)
          : Math.max(0, Number(current.otherCharges) || 0);
      const nextWeightKg =
        patch.totalWeightKg !== undefined
          ? Math.max(0, Math.round((Number(patch.totalWeightKg) || 0) * 1000) / 1000)
          : Number(current.totalWeightKg) || 0;
      const nextTotal =
        patch.total !== undefined
          ? Math.max(0, Number(patch.total) || 0)
          : Math.max(0, Math.round((nextSubtotal - nextDiscount + nextOtherCharges) * 100) / 100);

      const updated: Record<string, unknown> = {
        ...current,
        status: nextStatus,
        discount: nextDiscount,
        otherCharges: nextOtherCharges,
        totalWeightKg: nextWeightKg,
        weightEdited:
          patch.weightEdited !== undefined ? Boolean(patch.weightEdited) : current.weightEdited,
        deliveryChargeEdited:
          patch.deliveryChargeEdited !== undefined
            ? Boolean(patch.deliveryChargeEdited)
            : current.deliveryChargeEdited,
        total: nextTotal,
        ...(patch.trackingNumber !== undefined
          ? { trackingNumber: String(patch.trackingNumber || '').trim().slice(0, 80) }
          : {}),
        ...(patch.convertedToSale !== undefined
          ? { convertedToSale: Boolean(patch.convertedToSale) }
          : {}),
        ...(patch.convertedInvNo !== undefined
          ? { convertedInvNo: String(patch.convertedInvNo || '').trim().slice(0, 60) }
          : {}),
        ...(patch.orderConfirmed !== undefined
          ? { orderConfirmed: Boolean(patch.orderConfirmed) }
          : {}),
        ...(patch.orderConfirmedAt !== undefined
          ? { orderConfirmedAt: String(patch.orderConfirmedAt || '').trim().slice(0, 60) }
          : {}),
        ...(patch.orderConfirmedNote !== undefined
          ? { orderConfirmedNote: String(patch.orderConfirmedNote || '').trim().slice(0, 300) }
          : {}),
        updatedAt: Date.now(),
      };
      orders[idx] = updated;
      saveStoreOrders(orders);
      res.json({ ok: true, order: updated, websiteStatus: computeWebsiteOrderStatus(updated) });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to update order.' });
    }
  });

  app.get('/api/store/orders/track', (req: Request, res: Response) => {
    try {
      const idsParam = String(req.query.ids || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 50);
      if (idsParam.length === 0) {
        res.json({ ok: true, statuses: {} });
        return;
      }
      const wanted = new Set(idsParam);
      const orders = loadStoreOrders();
      const statuses: Record<
        string,
        {
          status: string;
          rawStatus: string;
          convertedToSale: boolean;
          convertedInvNo: string;
          trackingNumber: string;
          updatedAt: number;
        }
      > = {};
      for (const o of orders) {
        const keys = [o.id, o.orderNo, o.orderRefId]
          .map((k) => String(k || '').trim().toLowerCase())
          .filter(Boolean);
        for (const k of keys) {
          if (wanted.has(k)) {
            statuses[k] = {
              status: computeWebsiteOrderStatus(o),
              rawStatus: String(o.status || 'Open'),
              convertedToSale: Boolean(o.convertedToSale),
              convertedInvNo: String(o.convertedInvNo || ''),
              trackingNumber: String(o.trackingNumber || ''),
              updatedAt: Number(o.updatedAt) || 0,
            };
          }
        }
      }
      res.json({ ok: true, statuses });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to check order statuses.' });
    }
  });

  // Public coupon listing & validation
  app.get('/api/store/coupons', (req: Request, res: Response) => {
    try {
      const coupons = loadStoreCoupons();
      const codeQuery = String(req.query.code || '').trim().toUpperCase();
      const today = new Date().toISOString().split('T')[0];

      if (codeQuery) {
        const subtotal = Math.max(0, Number(req.query.subtotal) || 0);
        const match = coupons.find((c) => c.code.toUpperCase() === codeQuery);
        if (!match) {
          res.status(404).json({ ok: false, error: 'Invalid promo code.' });
          return;
        }
        if (!match.active) {
          res.status(400).json({ ok: false, error: 'This coupon is currently inactive.' });
          return;
        }
        if (match.expiresAt && match.expiresAt.slice(0, 10) < today) {
          res.status(400).json({ ok: false, error: 'This coupon has expired.' });
          return;
        }
        const minOrder = Math.max(0, Number(match.minOrder) || 0);
        if (minOrder > 0 && subtotal < minOrder) {
          res.status(400).json({
            ok: false,
            error: `Minimum order of PKR ${minOrder.toLocaleString()} required for ${codeQuery}.`,
          });
          return;
        }
        const pct = Math.max(0, Math.min(100, Number(match.discountPct) || 0));
        let discountAmount = Math.round((subtotal * pct) / 100);
        const maxDiscount = Math.max(0, Number(match.maxDiscount) || 0);
        if (maxDiscount > 0 && discountAmount > maxDiscount) discountAmount = maxDiscount;
        discountAmount = Math.min(subtotal, Math.max(0, discountAmount));
        res.json({
          ok: true,
          coupon: {
            id: match.id,
            code: match.code,
            discountPct: match.discountPct,
            minOrder: match.minOrder || 0,
            maxDiscount: match.maxDiscount || 0,
            expiresAt: match.expiresAt || '',
            note: match.note || '',
          },
          discountAmount,
        });
        return;
      }

      const activeList = coupons
        .filter((c) => c.active && (!c.expiresAt || c.expiresAt.slice(0, 10) >= today))
        .map((c) => ({
          id: c.id,
          code: c.code,
          discountPct: c.discountPct,
          active: c.active,
          minOrder: c.minOrder || 0,
          maxDiscount: c.maxDiscount || 0,
          expiresAt: c.expiresAt || '',
          note: c.note || '',
        }));
      res.json({ ok: true, coupons: activeList });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to load coupons.' });
    }
  });

  // Admin coupon CRUD (protected by admin session)
  app.get('/api/store/admin/coupons', (req: Request, res: Response) => {
    if (!requireAdminSession(req, res)) return;
    const coupons = loadStoreCoupons().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    res.json({ ok: true, coupons });
  });

  app.post('/api/store/admin/coupons', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const body = (req.body || {}) as Partial<StoredCoupon>;
      const code = String(body.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
      const discountPct = Number(body.discountPct);
      if (!code || code.length < 2) {
        res.status(400).json({ ok: false, error: 'Please enter a valid coupon code (letters/numbers).' });
        return;
      }
      if (!Number.isFinite(discountPct) || discountPct <= 0 || discountPct > 100) {
        res.status(400).json({ ok: false, error: 'Discount percentage must be between 1 and 100.' });
        return;
      }
      const coupons = loadStoreCoupons();
      const existingIdx = coupons.findIndex((c) => c.code.toUpperCase() === code && c.id !== body.id);
      if (existingIdx >= 0) {
        res.status(409).json({ ok: false, error: `Coupon code "${code}" already exists.` });
        return;
      }
      const nowIso = new Date().toISOString();
      const record: StoredCoupon = {
        id: String(body.id || `cpn_${crypto.randomBytes(5).toString('hex')}`).slice(0, 64),
        code,
        discountPct: Math.round(discountPct * 100) / 100,
        active: body.active !== false,
        minOrder: Math.max(0, Number(body.minOrder) || 0),
        maxDiscount: Math.max(0, Number(body.maxDiscount) || 0),
        expiresAt: String(body.expiresAt || '').trim().slice(0, 20),
        usageCount: Math.max(0, Number(body.usageCount) || 0),
        note: String(body.note || '').trim().slice(0, 180),
        createdAt: String(body.createdAt || nowIso).slice(0, 40),
        updatedAt: Date.now(),
      };
      const matchIdx = coupons.findIndex((c) => c.id === record.id);
      if (matchIdx >= 0) coupons[matchIdx] = record;
      else coupons.unshift(record);
      saveStoreCoupons(coupons);
      res.status(201).json({ ok: true, coupon: record });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to save coupon.' });
    }
  });

  app.put('/api/store/admin/coupons/:id', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const targetId = String(req.params.id || '').trim();
      const coupons = loadStoreCoupons();
      const idx = coupons.findIndex((c) => c.id === targetId);
      if (idx < 0) {
        res.status(404).json({ ok: false, error: 'Coupon not found.' });
        return;
      }
      const body = (req.body || {}) as Partial<StoredCoupon>;
      const nextCode =
        body.code !== undefined
          ? String(body.code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32)
          : coupons[idx].code;
      const nextPct =
        body.discountPct !== undefined ? Number(body.discountPct) : coupons[idx].discountPct;
      if (!nextCode || nextCode.length < 2) {
        res.status(400).json({ ok: false, error: 'Invalid coupon code.' });
        return;
      }
      if (!Number.isFinite(nextPct) || nextPct <= 0 || nextPct > 100) {
        res.status(400).json({ ok: false, error: 'Discount percentage must be between 1 and 100.' });
        return;
      }
      const conflict = coupons.find((c) => c.id !== targetId && c.code.toUpperCase() === nextCode);
      if (conflict) {
        res.status(409).json({ ok: false, error: `Coupon code "${nextCode}" already exists.` });
        return;
      }
      const updated: StoredCoupon = {
        ...coupons[idx],
        code: nextCode,
        discountPct: Math.round(nextPct * 100) / 100,
        active: body.active !== undefined ? Boolean(body.active) : coupons[idx].active,
        minOrder: body.minOrder !== undefined ? Math.max(0, Number(body.minOrder) || 0) : coupons[idx].minOrder,
        maxDiscount:
          body.maxDiscount !== undefined ? Math.max(0, Number(body.maxDiscount) || 0) : coupons[idx].maxDiscount,
        expiresAt:
          body.expiresAt !== undefined ? String(body.expiresAt || '').trim().slice(0, 20) : coupons[idx].expiresAt,
        note: body.note !== undefined ? String(body.note || '').trim().slice(0, 180) : coupons[idx].note,
        updatedAt: Date.now(),
      };
      coupons[idx] = updated;
      saveStoreCoupons(coupons);
      res.json({ ok: true, coupon: updated });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to update coupon.' });
    }
  });

  app.delete('/api/store/admin/coupons/:id', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const targetId = String(req.params.id || '').trim();
      const coupons = loadStoreCoupons();
      const filtered = coupons.filter((c) => c.id !== targetId);
      saveStoreCoupons(filtered);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to delete coupon.' });
    }
  });

  app.post('/api/store/admin/coupons/sync', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const rawList = Array.isArray(req.body?.coupons) ? req.body.coupons : [];
      const sanitized: StoredCoupon[] = rawList
        .slice(0, 300)
        .map((c: Partial<StoredCoupon>) => ({
          id: String(c.id || `cpn_${crypto.randomBytes(4).toString('hex')}`).slice(0, 64),
          code: String(c.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32),
          discountPct: Math.max(0, Math.min(100, Number(c.discountPct) || 0)),
          active: c.active !== false,
          minOrder: Math.max(0, Number(c.minOrder) || 0),
          maxDiscount: Math.max(0, Number(c.maxDiscount) || 0),
          expiresAt: String(c.expiresAt || '').trim().slice(0, 20),
          usageCount: Math.max(0, Number(c.usageCount) || 0),
          note: String(c.note || '').trim().slice(0, 180),
          createdAt: String(c.createdAt || new Date().toISOString()).slice(0, 40),
          updatedAt: Number(c.updatedAt) || Date.now(),
        }))
        .filter((c: StoredCoupon) => c.code.length >= 2 && c.discountPct > 0);
      saveStoreCoupons(sanitized);
      res.json({ ok: true, count: sanitized.length });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to sync coupons.' });
    }
  });

  // Public + Admin Server-Side Product Catalog Sync (ensures ALL uploaded products always appear on Online Store)
  const STORE_CATALOG_DB_FILE = path.resolve(STORE_DATA_ROOT, 'store-catalog.json');

  app.get('/api/store/catalog', (_req: Request, res: Response) => {
    try {
      const data = readJsonFile<{
        store?: Record<string, unknown> | null;
        items?: Record<string, unknown>[];
        hiddenIds?: string[];
        updatedAt?: number;
      }>(STORE_CATALOG_DB_FILE, {});
      res.json({
        ok: true,
        store: data.store || null,
        items: Array.isArray(data.items) ? data.items : [],
        hiddenIds: Array.isArray(data.hiddenIds) ? data.hiddenIds : [],
        updatedAt: Number(data.updatedAt) || 0,
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to load store catalog.' });
    }
  });

  app.post('/api/store/catalog/sync', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const store =
        req.body?.store && typeof req.body.store === 'object'
          ? (req.body.store as Record<string, unknown>)
          : null;
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      const rawHidden = Array.isArray(req.body?.hiddenIds) ? req.body.hiddenIds : [];
      const cleanItems = rawItems
        .filter((it: unknown) => it && typeof it === 'object' && (it as { itemId?: string }).itemId)
        .slice(0, 600);
      const cleanHidden = rawHidden
        .map((id: unknown) => String(id || '').trim())
        .filter(Boolean)
        .slice(0, 600);
      const updatedAt = Date.now();
      writeJsonFile(STORE_CATALOG_DB_FILE, {
        store,
        items: cleanItems,
        hiddenIds: cleanHidden,
        updatedAt,
      });
      res.json({ ok: true, count: cleanItems.length, updatedAt });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to sync store catalog.' });
    }
  });

  // ─── Store Offers & Promotional Posters API ───
  const STORE_OFFERS_DB_FILE = path.resolve(STORE_DATA_ROOT, 'store-offers.json');
  const STORE_OFFERS_UPLOAD_DIR = path.resolve(STORE_DATA_ROOT, 'uploads', 'offers');
  const STORE_CHAT_UPLOAD_DIR = path.resolve(STORE_DATA_ROOT, 'uploads', 'chat');

  const MIME_EXT_MAP: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'audio/webm': '.webm',
    'audio/ogg': '.ogg',
    'audio/mp4': '.m4a',
    'audio/x-m4a': '.m4a',
    'audio/mpeg': '.mp3',
    'audio/mp3': '.mp3',
    'audio/wav': '.wav',
    'audio/aac': '.aac',
    'application/pdf': '.pdf',
    'text/plain': '.txt',
    'application/msword': '.doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'application/vnd.ms-excel': '.xls',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  };

  const EXT_MIME_MAP: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.webm': 'audio/webm',
    '.ogg': 'audio/ogg',
    '.m4a': 'audio/mp4',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.aac': 'audio/aac',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain; charset=utf-8',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };

  const saveSafeUploadedFile = (
    dirPath: string,
    dataUrl: string,
    allowedMimes: Set<string>,
    maxBytes: number,
    fallbackMime?: string
  ): { filename: string; mimeType: string; size: number } => {
    const match = /^data:([^;,]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
    if (!match) {
      throw new Error('Invalid file format.');
    }
    const rawMime = (match[1] || fallbackMime || '').split(';')[0].trim().toLowerCase();
    if (!allowedMimes.has(rawMime)) {
      throw new Error(`Unsupported file type: ${rawMime || 'unknown'}`);
    }
    const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    if (buf.length === 0 || buf.length > maxBytes) {
      throw new Error(`File size must be under ${Math.round(maxBytes / (1024 * 1024))} MB.`);
    }
    const ext = MIME_EXT_MAP[rawMime] || '.bin';
    const filename = `${Date.now().toString(36)}_${crypto.randomBytes(8).toString('hex')}${ext}`;
    fs.mkdirSync(dirPath, { recursive: true });
    const target = path.resolve(dirPath, filename);
    if (!target.startsWith(dirPath + path.sep)) {
      throw new Error('Invalid upload path.');
    }
    fs.writeFileSync(target, buf);
    return { filename, mimeType: rawMime, size: buf.length };
  };

  const serveSafeUploadedFile = (dirPath: string, rawFilename: string, res: Response): void => {
    const safeName = String(rawFilename || '').trim();
    if (!/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]{2,5}$/.test(safeName)) {
      res.status(400).json({ ok: false, error: 'Invalid filename.' });
      return;
    }
    const resolved = path.resolve(dirPath, safeName);
    if (!resolved.startsWith(dirPath + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ ok: false, error: 'File not found.' });
      return;
    }
    const ext = path.extname(safeName).toLowerCase();
    const mime = EXT_MIME_MAP[ext] || 'application/octet-stream';
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    res.sendFile(resolved);
  };

  const OFFER_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
  const CHAT_ALLOWED_MIMES = new Set(Object.keys(MIME_EXT_MAP));

  interface StoredOffer {
    offerId: string;
    storeSlug: string;
    title: string;
    description: string;
    discountText: string;
    posterUrl: string;
    expiresAt: string;
    active: boolean;
    createdAt: number;
    updatedAt: number;
  }

  const loadStoreOffers = (): StoredOffer[] => {
    const raw = readJsonFile<{ offers?: StoredOffer[] }>(STORE_OFFERS_DB_FILE, {});
    return Array.isArray(raw.offers) ? raw.offers : [];
  };

  const saveStoreOffers = (offers: StoredOffer[]): void => {
    writeJsonFile(STORE_OFFERS_DB_FILE, { offers });
  };

  app.get('/api/store/offers/file/:filename', (req: Request, res: Response) => {
    serveSafeUploadedFile(STORE_OFFERS_UPLOAD_DIR, String(req.params.filename || ''), res);
  });

  app.get('/api/store/offers', (req: Request, res: Response) => {
    try {
      const wantAll = String(req.query.all || '') === '1';
      const isAdmin = Boolean(getAuthenticatedAdmin(req));
      const today = new Date().toISOString().split('T')[0];
      let offers = loadStoreOffers().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      if (!(wantAll && isAdmin)) {
        offers = offers.filter(
          (o) => o.active !== false && (!o.expiresAt || o.expiresAt.slice(0, 10) >= today)
        );
      }
      res.json({ ok: true, offers });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to load store offers.' });
    }
  });

  app.post('/api/store/offers', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const body = (req.body || {}) as {
        offerId?: string;
        storeSlug?: string;
        title?: string;
        description?: string;
        discountText?: string;
        posterUrl?: string;
        posterDataUrl?: string;
        expiresAt?: string;
        active?: boolean;
      };
      const title = String(body.title || '').trim().slice(0, 160);
      if (!title) {
        res.status(400).json({ ok: false, error: 'Offer title is required.' });
        return;
      }
      let posterUrl = String(body.posterUrl || '').trim().slice(0, 240000);
      if (body.posterDataUrl && body.posterDataUrl.startsWith('data:')) {
        const saved = saveSafeUploadedFile(
          STORE_OFFERS_UPLOAD_DIR,
          body.posterDataUrl,
          OFFER_IMAGE_MIMES,
          5 * 1024 * 1024
        );
        posterUrl = `/api/store/offers/file/${saved.filename}`;
      }
      const now = Date.now();
      const offer: StoredOffer = {
        offerId:
          String(body.offerId || '')
            .replace(/[^a-zA-Z0-9_-]/g, '_')
            .slice(0, 80) || `off_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        storeSlug: String(body.storeSlug || 'mybusiness').trim().toLowerCase().slice(0, 64),
        title,
        description: String(body.description || '').trim().slice(0, 1000),
        discountText: String(body.discountText || '').trim().slice(0, 60),
        posterUrl,
        expiresAt: String(body.expiresAt || '').trim().slice(0, 24),
        active: body.active !== false,
        createdAt: now,
        updatedAt: now,
      };
      const offers = loadStoreOffers();
      const idx = offers.findIndex((o) => o.offerId === offer.offerId);
      if (idx >= 0) {
        offers[idx] = { ...offers[idx], ...offer, createdAt: offers[idx].createdAt || now };
      } else {
        offers.unshift(offer);
      }
      saveStoreOffers(offers);
      res.status(201).json({ ok: true, offer });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to save offer.',
      });
    }
  });

  app.patch('/api/store/offers/:id', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const targetId = String(req.params.id || '').trim();
      const offers = loadStoreOffers();
      const idx = offers.findIndex((o) => o.offerId === targetId);
      if (idx < 0) {
        res.status(404).json({ ok: false, error: 'Offer not found.' });
        return;
      }
      const patch = (req.body || {}) as Record<string, unknown>;
      let nextPoster = offers[idx].posterUrl;
      if (typeof patch.posterDataUrl === 'string' && patch.posterDataUrl.startsWith('data:')) {
        const saved = saveSafeUploadedFile(
          STORE_OFFERS_UPLOAD_DIR,
          patch.posterDataUrl,
          OFFER_IMAGE_MIMES,
          5 * 1024 * 1024
        );
        nextPoster = `/api/store/offers/file/${saved.filename}`;
      } else if (typeof patch.posterUrl === 'string') {
        nextPoster = patch.posterUrl.trim().slice(0, 240000);
      }
      const updated: StoredOffer = {
        ...offers[idx],
        title:
          patch.title !== undefined
            ? String(patch.title || '').trim().slice(0, 160) || offers[idx].title
            : offers[idx].title,
        description:
          patch.description !== undefined
            ? String(patch.description || '').trim().slice(0, 1000)
            : offers[idx].description,
        discountText:
          patch.discountText !== undefined
            ? String(patch.discountText || '').trim().slice(0, 60)
            : offers[idx].discountText,
        expiresAt:
          patch.expiresAt !== undefined
            ? String(patch.expiresAt || '').trim().slice(0, 24)
            : offers[idx].expiresAt,
        active: patch.active !== undefined ? Boolean(patch.active) : offers[idx].active,
        posterUrl: nextPoster,
        updatedAt: Date.now(),
      };
      offers[idx] = updated;
      saveStoreOffers(offers);
      res.json({ ok: true, offer: updated });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to update offer.',
      });
    }
  });

  app.delete('/api/store/offers/:id', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const targetId = String(req.params.id || '').trim();
      const offers = loadStoreOffers();
      const target = offers.find((o) => o.offerId === targetId);
      if (target && target.posterUrl.startsWith('/api/store/offers/file/')) {
        const fname = path.basename(target.posterUrl);
        const fpath = path.resolve(STORE_OFFERS_UPLOAD_DIR, fname);
        if (fpath.startsWith(STORE_OFFERS_UPLOAD_DIR + path.sep) && fs.existsSync(fpath)) {
          try {
            fs.unlinkSync(fpath);
          } catch {
            // ignore unlink errors
          }
        }
      }
      saveStoreOffers(offers.filter((o) => o.offerId !== targetId));
      res.json({ ok: true });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to delete offer.' });
    }
  });

  // ─── Server-Backed Live Store Chat (Voice + Files + Text) ───
  const STORE_CHATS_DB_FILE = path.resolve(STORE_DATA_ROOT, 'store-chats.json');

  interface StoredChatMessage {
    msgId: string;
    chatId: string;
    storeSlug: string;
    senderUid: string;
    senderRole: 'customer' | 'owner';
    senderName: string;
    text: string;
    orderNo: string;
    sentAt: string;
    createdAt: number;
    audioUrl?: string;
    audioDuration?: number;
    attachmentUrl?: string;
    attachmentName?: string;
    attachmentType?: string;
    attachmentSize?: number;
  }

  interface StoredChatThread {
    chatId: string;
    storeSlug: string;
    storeName: string;
    customerUid: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    orderNo: string;
    lastMessage: string;
    lastSender: 'customer' | 'owner';
    lastSenderRole: 'customer' | 'owner';
    unreadByOwner: number;
    unreadByCustomer: number;
    updatedAt: number;
    updatedAtMs: number;
    createdAt: number;
  }

  interface StoreChatsFile {
    threads: Record<string, StoredChatThread>;
    messages: Record<string, StoredChatMessage[]>;
  }

  const loadStoreChats = (): StoreChatsFile => {
    const raw = readJsonFile<Partial<StoreChatsFile>>(STORE_CHATS_DB_FILE, {});
    return {
      threads: raw.threads && typeof raw.threads === 'object' ? raw.threads : {},
      messages: raw.messages && typeof raw.messages === 'object' ? raw.messages : {},
    };
  };

  app.get('/api/store/chats/file/:filename', (req: Request, res: Response) => {
    serveSafeUploadedFile(STORE_CHAT_UPLOAD_DIR, String(req.params.filename || ''), res);
  });

  app.post('/api/store/chats/upload', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        dataUrl?: string;
        filename?: string;
        mimeType?: string;
        senderRole?: 'customer' | 'owner';
      };
      if (body.senderRole === 'owner') {
        if (!requireAdminSession(req, res)) return;
      }
      const dataUrl = String(body.dataUrl || '').trim();
      if (!dataUrl.startsWith('data:')) {
        res.status(400).json({ ok: false, error: 'Missing uploaded file data.' });
        return;
      }
      const saved = saveSafeUploadedFile(
        STORE_CHAT_UPLOAD_DIR,
        dataUrl,
        CHAT_ALLOWED_MIMES,
        5 * 1024 * 1024,
        body.mimeType
      );
      const cleanName = path
        .basename(String(body.filename || saved.filename))
        .replace(/[^\w.\- ()]/g, '_')
        .slice(0, 120);
      res.status(201).json({
        ok: true,
        url: `/api/store/chats/file/${saved.filename}`,
        filename: cleanName || saved.filename,
        mimeType: saved.mimeType,
        size: saved.size,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to upload file.',
      });
    }
  });

  app.get('/api/store/chats', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const data = loadStoreChats();
      const threads = Object.values(data.threads).sort(
        (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
      );
      res.json({ ok: true, threads });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to load live chats.' });
    }
  });

  app.get('/api/store/chats/:chatId/messages', (req: Request, res: Response) => {
    try {
      const chatId = String(req.params.chatId || '').trim().slice(0, 128);
      if (!chatId) {
        res.status(400).json({ ok: false, error: 'Missing chatId.' });
        return;
      }
      const admin = getAuthenticatedAdmin(req);
      const customerUid = String(req.query.customerUid || '').trim();
      const data = loadStoreChats();
      const thread = data.threads[chatId] || null;
      if (!admin && (!customerUid || customerUid !== chatId)) {
        res.status(403).json({ ok: false, error: 'Not authorized to read this chat.' });
        return;
      }
      const msgs = Array.isArray(data.messages[chatId]) ? data.messages[chatId] : [];
      res.json({ ok: true, thread, messages: msgs });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to load chat messages.' });
    }
  });

  app.post('/api/store/chats/message', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        chatId?: string;
        storeSlug?: string;
        storeName?: string;
        customerUid?: string;
        customerName?: string;
        customerEmail?: string;
        customerPhone?: string;
        senderUid?: string;
        senderRole?: 'customer' | 'owner';
        senderName?: string;
        text?: string;
        orderNo?: string;
        audioUrl?: string;
        audioDuration?: number;
        attachmentUrl?: string;
        attachmentName?: string;
        attachmentType?: string;
        attachmentSize?: number;
      };
      const senderRole: 'customer' | 'owner' = body.senderRole === 'owner' ? 'owner' : 'customer';
      if (senderRole === 'owner') {
        if (!requireAdminSession(req, res)) return;
      }
      const text = String(body.text || '').trim().slice(0, 1500);
      const audioUrl = String(body.audioUrl || '').trim().slice(0, 750000);
      const attachmentUrl = String(body.attachmentUrl || '').trim().slice(0, 750000);
      const chatId = String(body.chatId || body.customerUid || '').trim().slice(0, 128);
      if (!chatId || (!text && !audioUrl && !attachmentUrl)) {
        res.status(400).json({ ok: false, error: 'Chat ID and message, voice note, or file are required.' });
        return;
      }
      const storeSlug = String(body.storeSlug || 'mybusiness').trim().slice(0, 64);
      const storeName = String(body.storeName || 'IDAI STORES 43').trim().slice(0, 120);
      const now = Date.now();
      const orderNoClean = body.orderNo ? String(body.orderNo).trim().slice(0, 40) : '';
      const attachmentName = body.attachmentName ? String(body.attachmentName).trim().slice(0, 200) : '';
      const msg: StoredChatMessage = {
        msgId: `m_${now.toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
        chatId,
        storeSlug,
        senderUid: String(body.senderUid || (senderRole === 'owner' ? 'owner' : chatId)).slice(0, 128),
        senderRole,
        senderName: String(
          body.senderName || (senderRole === 'owner' ? storeName : body.customerName || 'Store Visitor')
        ).slice(0, 80),
        text,
        orderNo: orderNoClean,
        sentAt: new Date(now).toISOString(),
        createdAt: now,
        ...(audioUrl
          ? {
              audioUrl,
              ...(typeof body.audioDuration === 'number'
                ? { audioDuration: Math.max(0, Math.min(600, Math.round(body.audioDuration))) }
                : {}),
            }
          : {}),
        ...(attachmentUrl
          ? {
              attachmentUrl,
              ...(attachmentName ? { attachmentName } : {}),
              ...(body.attachmentType
                ? { attachmentType: String(body.attachmentType).trim().slice(0, 120) }
                : {}),
              ...(typeof body.attachmentSize === 'number'
                ? { attachmentSize: Math.max(0, Math.min(10485760, Math.round(body.attachmentSize))) }
                : {}),
            }
          : {}),
      };
      const previewLabel =
        text || (audioUrl ? 'Voice message' : `File: ${attachmentName || 'Attachment'}`);
      const data = loadStoreChats();
      const prev = data.threads[chatId];
      const thread: StoredChatThread = {
        chatId,
        storeSlug,
        storeName,
        customerUid: String(body.customerUid || prev?.customerUid || chatId).slice(0, 128),
        customerName: String(body.customerName || prev?.customerName || 'Store Visitor').slice(0, 80),
        customerEmail: body.customerEmail
          ? String(body.customerEmail).trim().slice(0, 120)
          : prev?.customerEmail || '',
        customerPhone: body.customerPhone
          ? String(body.customerPhone).trim().slice(0, 40)
          : prev?.customerPhone || '',
        orderNo: orderNoClean || prev?.orderNo || '',
        lastMessage: previewLabel.slice(0, 200),
        lastSender: senderRole,
        lastSenderRole: senderRole,
        unreadByOwner: senderRole === 'customer' ? (prev?.unreadByOwner || 0) + 1 : 0,
        unreadByCustomer: senderRole === 'owner' ? (prev?.unreadByCustomer || 0) + 1 : 0,
        updatedAt: now,
        updatedAtMs: now,
        createdAt: prev?.createdAt || now,
      };
      data.threads[chatId] = thread;
      const list = Array.isArray(data.messages[chatId]) ? data.messages[chatId] : [];
      data.messages[chatId] = [...list.slice(-199), msg];
      writeJsonFile(STORE_CHATS_DB_FILE, data);
      res.json({ ok: true, thread, message: msg });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to send chat message.' });
    }
  });

  app.post('/api/store/chats/:chatId/read', (req: Request, res: Response) => {
    try {
      const chatId = String(req.params.chatId || '').trim().slice(0, 128);
      const role = req.body?.role === 'owner' ? 'owner' : 'customer';
      if (role === 'owner' && !requireAdminSession(req, res)) return;
      const data = loadStoreChats();
      const thread = data.threads[chatId];
      if (!thread) {
        res.json({ ok: true });
        return;
      }
      if (role === 'owner') {
        thread.unreadByOwner = 0;
      } else {
        thread.unreadByCustomer = 0;
      }
      data.threads[chatId] = thread;
      writeJsonFile(STORE_CHATS_DB_FILE, data);
      res.json({ ok: true, thread });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to mark chat as read.' });
    }
  });

  // ─── AI Sales Agent Persistent Conversation Logs (Mirror Queue) ───
  const AI_SESSIONS_DB_FILE = path.resolve(STORE_DATA_ROOT, 'ai-sales-sessions.json');

  interface StoredAiSalesMsg {
    msgId: string;
    sessionId: string;
    storeSlug: string;
    role: 'user' | 'assistant';
    text: string;
    transcript?: string;
    audioUrl?: string;
    attachmentUrl?: string;
    attachmentName?: string;
    attachmentType?: string;
    attachmentSize?: number;
    orderLookedUp?: boolean;
    sentAt: string;
  }

  interface StoredAiSalesSession {
    sessionId: string;
    storeSlug: string;
    sessionToken: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    customerUid: string;
    lastMessage: string;
    messageCount: number;
    hasOrderLookup: boolean;
    startedAt: string;
    lastMessageAt: string;
    messages: StoredAiSalesMsg[];
  }

  const loadAiSalesSessions = (): Record<string, StoredAiSalesSession> =>
    readJsonFile<{ sessions?: Record<string, StoredAiSalesSession> }>(AI_SESSIONS_DB_FILE, {})
      .sessions || {};

  const saveAiSalesSessions = (sessions: Record<string, StoredAiSalesSession>) => {
    const entries = Object.entries(sessions)
      .sort((a, b) => String(b[1].lastMessageAt || '').localeCompare(String(a[1].lastMessageAt || '')))
      .slice(0, 400);
    writeJsonFile(AI_SESSIONS_DB_FILE, { sessions: Object.fromEntries(entries) });
  };

  app.post('/api/store/ai-sessions/save', (req: Request, res: Response) => {
    try {
      const b = (req.body || {}) as Partial<StoredAiSalesSession> & { messages?: StoredAiSalesMsg[] };
      const sessionId = String(b.sessionId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
      const sessionToken = String(b.sessionToken || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
      if (!sessionId || sessionToken.length < 20) {
        res.status(400).json({ ok: false, error: 'Invalid session credentials.' });
        return;
      }
      const sessions = loadAiSalesSessions();
      const existing = sessions[sessionId];
      if (existing && existing.sessionToken && existing.sessionToken !== sessionToken) {
        res.status(403).json({ ok: false, error: 'Session token mismatch.' });
        return;
      }

      const incomingMsgs = Array.isArray(b.messages) ? b.messages : [];
      const mergedMap = new Map<string, StoredAiSalesMsg>();
      for (const m of existing?.messages || []) {
        if (m?.msgId) mergedMap.set(m.msgId, m);
      }
      for (const m of incomingMsgs) {
        if (!m?.msgId) continue;
        const cleanMsgId = String(m.msgId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
        if (!cleanMsgId) continue;
        mergedMap.set(cleanMsgId, {
          msgId: cleanMsgId,
          sessionId,
          storeSlug: String(b.storeSlug || existing?.storeSlug || 'mybusiness').slice(0, 64),
          role: m.role === 'user' ? 'user' : 'assistant',
          text: String(m.text || '').slice(0, 8000),
          ...(m.transcript ? { transcript: String(m.transcript).slice(0, 1000) } : {}),
          ...(typeof m.audioUrl === 'string' && m.audioUrl.length <= 450000
            ? { audioUrl: m.audioUrl }
            : {}),
          ...(typeof m.attachmentUrl === 'string' && m.attachmentUrl.length <= 450000
            ? { attachmentUrl: m.attachmentUrl }
            : {}),
          ...(m.attachmentName ? { attachmentName: String(m.attachmentName).slice(0, 200) } : {}),
          ...(m.attachmentType ? { attachmentType: String(m.attachmentType).slice(0, 120) } : {}),
          ...(typeof m.attachmentSize === 'number'
            ? { attachmentSize: Math.max(0, Math.min(10485760, m.attachmentSize)) }
            : {}),
          ...(m.orderLookedUp ? { orderLookedUp: true } : {}),
          sentAt: String(m.sentAt || new Date().toISOString()).slice(0, 60),
        });
      }
      const messages = Array.from(mergedMap.values())
        .sort((x, y) => String(x.sentAt || '').localeCompare(String(y.sentAt || '')))
        .slice(-200);

      sessions[sessionId] = {
        sessionId,
        storeSlug: String(b.storeSlug || existing?.storeSlug || 'mybusiness').slice(0, 64),
        sessionToken: existing?.sessionToken || sessionToken,
        customerName:
          String(b.customerName || existing?.customerName || 'Website Visitor').trim().slice(0, 120) ||
          'Website Visitor',
        customerEmail: String(b.customerEmail || existing?.customerEmail || '').trim().toLowerCase().slice(0, 120),
        customerPhone: String(b.customerPhone || existing?.customerPhone || '').trim().slice(0, 40),
        customerUid: String(b.customerUid || existing?.customerUid || '').trim().slice(0, 128),
        lastMessage: String(b.lastMessage || existing?.lastMessage || '').slice(0, 500),
        messageCount: Math.max(existing?.messageCount || 0, Number(b.messageCount) || 0, messages.length),
        hasOrderLookup: Boolean(existing?.hasOrderLookup || b.hasOrderLookup),
        startedAt: existing?.startedAt || String(b.startedAt || new Date().toISOString()).slice(0, 60),
        lastMessageAt: String(b.lastMessageAt || new Date().toISOString()).slice(0, 60),
        messages,
      };
      saveAiSalesSessions(sessions);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to save AI session.' });
    }
  });

  app.get('/api/store/ai-sessions', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const sessionsMap = loadAiSalesSessions();
      const sessions = Object.values(sessionsMap)
        .map(({ sessionToken: _omit, ...rest }) => rest)
        .sort((a, b) => String(b.lastMessageAt || '').localeCompare(String(a.lastMessageAt || '')));
      res.json({ ok: true, sessions });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to load AI sessions.' });
    }
  });

  app.delete('/api/store/ai-sessions/:sessionId', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const sid = String(req.params.sessionId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
      const sessions = loadAiSalesSessions();
      if (sid && sessions[sid]) {
        delete sessions[sid];
        saveAiSalesSessions(sessions);
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to delete AI session.' });
    }
  });

  app.post('/api/store/ai-sessions/bulk-delete', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const ids = Array.isArray(req.body?.sessionIds) ? (req.body.sessionIds as string[]) : [];
      const sessions = loadAiSalesSessions();
      let deleted = 0;
      for (const rawId of ids) {
        const sid = String(rawId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
        if (sid && sessions[sid]) {
          delete sessions[sid];
          deleted += 1;
        }
      }
      saveAiSalesSessions(sessions);
      res.json({ ok: true, deleted });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to delete selected AI sessions.' });
    }
  });

  // ── Bank Transfer Settings & Payment Proofs API ──
  const BANK_SETTINGS_DB_FILE = path.resolve(STORE_DATA_ROOT, 'bank-transfer-settings.json');
  const BANK_TRANSFERS_DB_FILE = path.resolve(STORE_DATA_ROOT, 'bank-transfer-proofs.json');

  interface StoredBankSettings {
    storeSlug: string;
    enabled: boolean;
    bankName: string;
    accountTitle: string;
    accountNumber: string;
    iban: string;
    instructions: string;
    updatedAt: number;
  }

  interface StoredBankProof {
    transferId: string;
    storeSlug: string;
    orderId: string;
    orderNo: string;
    customerName: string;
    customerPhone: string;
    customerEmail: string;
    amount: number;
    bankName: string;
    accountTitle: string;
    accountNumber: string;
    iban: string;
    note: string;
    attachmentUrl: string;
    attachmentName: string;
    attachmentType: string;
    attachmentSize: number;
    status: 'pending' | 'verified' | 'rejected';
    seenByOwner: boolean;
    ownerNote: string;
    reviewedAt: string;
    submittedAt: string;
  }

  const loadBankSettings = (): StoredBankSettings => {
    const data = readJsonFile<{ settings?: Partial<StoredBankSettings> }>(BANK_SETTINGS_DB_FILE, {});
    const s = data.settings || {};
    return {
      storeSlug: String(s.storeSlug || 'mybusiness').trim().toLowerCase().slice(0, 64) || 'mybusiness',
      enabled: s.enabled !== false,
      bankName: String(s.bankName || '').trim().slice(0, 120),
      accountTitle: String(s.accountTitle || 'IDAI STORES 43').trim().slice(0, 120),
      accountNumber: String(s.accountNumber || '').trim().slice(0, 80),
      iban: String(s.iban || '').trim().slice(0, 80),
      instructions:
        String(
          s.instructions ||
            'Transfer the exact order amount to the account above, upload your payment screenshot below, and add any note if needed.'
        )
          .trim()
          .slice(0, 500),
      updatedAt: Number(s.updatedAt) || 0,
    };
  };

  const saveBankSettings = (settings: StoredBankSettings) => {
    writeJsonFile(BANK_SETTINGS_DB_FILE, { settings });
  };

  const loadBankTransfers = (): StoredBankProof[] => {
    const data = readJsonFile<{ transfers?: StoredBankProof[] }>(BANK_TRANSFERS_DB_FILE, {});
    return Array.isArray(data.transfers) ? data.transfers : [];
  };

  const saveBankTransfers = (transfers: StoredBankProof[]) => {
    writeJsonFile(BANK_TRANSFERS_DB_FILE, { transfers: transfers.slice(0, 500) });
  };

  app.get('/api/store/bank-settings', (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, settings: loadBankSettings() });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to load bank settings.' });
    }
  });

  app.put('/api/store/bank-settings', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const b = (req.body || {}) as Partial<StoredBankSettings>;
      const next: StoredBankSettings = {
        storeSlug: String(b.storeSlug || 'mybusiness').trim().toLowerCase().slice(0, 64) || 'mybusiness',
        enabled: b.enabled !== false,
        bankName: String(b.bankName || '').trim().slice(0, 120),
        accountTitle: String(b.accountTitle || '').trim().slice(0, 120),
        accountNumber: String(b.accountNumber || '').trim().slice(0, 80),
        iban: String(b.iban || '').trim().slice(0, 80),
        instructions: String(b.instructions || '').trim().slice(0, 500),
        updatedAt: Date.now(),
      };
      saveBankSettings(next);
      res.json({ ok: true, settings: next });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to save bank settings.' });
    }
  });

  app.post('/api/store/bank-transfers', (req: Request, res: Response) => {
    try {
      const b = (req.body || {}) as Partial<StoredBankProof>;
      const transferId = String(b.transferId || `bt_${Date.now()}`)
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 100);
      const orderId = String(b.orderId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
      const orderNo = String(b.orderNo || '').trim().slice(0, 40);
      if (!transferId || !orderNo) {
        res.status(400).json({ ok: false, error: 'Order number is required for bank transfer proof.' });
        return;
      }
      const rawUrl = String(b.attachmentUrl || '').trim();
      const safeUrl =
        rawUrl.length <= 450000 &&
        /^data:(image\/[a-zA-Z0-9.+\-]+|application\/pdf);base64,[A-Za-z0-9+/=\s]+$|^https:\/\//.test(rawUrl)
          ? rawUrl
          : '';
      const entry: StoredBankProof = {
        transferId,
        storeSlug: String(b.storeSlug || 'mybusiness').trim().toLowerCase().slice(0, 64) || 'mybusiness',
        orderId: orderId || transferId,
        orderNo,
        customerName: String(b.customerName || 'Customer').trim().slice(0, 120) || 'Customer',
        customerPhone: String(b.customerPhone || '').trim().slice(0, 40),
        customerEmail: String(b.customerEmail || '').trim().toLowerCase().slice(0, 120),
        amount: Math.max(0, Number(b.amount) || 0),
        bankName: String(b.bankName || '').trim().slice(0, 120),
        accountTitle: String(b.accountTitle || '').trim().slice(0, 120),
        accountNumber: String(b.accountNumber || '').trim().slice(0, 80),
        iban: String(b.iban || '').trim().slice(0, 80),
        note: String(b.note || '').trim().slice(0, 1000),
        attachmentUrl: safeUrl,
        attachmentName: String(b.attachmentName || '').trim().slice(0, 200),
        attachmentType: String(b.attachmentType || '').trim().slice(0, 120),
        attachmentSize: Math.max(0, Math.min(10485760, Number(b.attachmentSize) || 0)),
        status: 'pending',
        seenByOwner: false,
        ownerNote: '',
        reviewedAt: '',
        submittedAt: String(b.submittedAt || new Date().toISOString()).slice(0, 60),
      };
      const list = loadBankTransfers().filter((t) => t.transferId !== transferId);
      list.unshift(entry);
      saveBankTransfers(list);
      res.status(201).json({ ok: true, transfer: entry });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to save bank transfer proof.' });
    }
  });

  app.get('/api/store/bank-transfers', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const transfers = loadBankTransfers().sort((a, b) =>
        String(b.submittedAt || '').localeCompare(String(a.submittedAt || ''))
      );
      res.json({ ok: true, transfers });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to load bank transfers.' });
    }
  });

  app.patch('/api/store/bank-transfers/:id', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const tid = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
      const list = loadBankTransfers();
      const idx = list.findIndex((t) => t.transferId === tid);
      if (idx < 0) {
        res.status(404).json({ ok: false, error: 'Transfer record not found.' });
        return;
      }
      const patch = (req.body || {}) as Record<string, unknown>;
      const nextStatus =
        patch.status === 'verified' || patch.status === 'rejected' || patch.status === 'pending'
          ? patch.status
          : list[idx].status;
      list[idx] = {
        ...list[idx],
        status: nextStatus,
        seenByOwner: patch.seenByOwner !== undefined ? Boolean(patch.seenByOwner) : list[idx].seenByOwner,
        ownerNote: patch.ownerNote !== undefined ? String(patch.ownerNote || '').slice(0, 500) : list[idx].ownerNote,
        reviewedAt: patch.reviewedAt !== undefined ? String(patch.reviewedAt || '').slice(0, 60) : list[idx].reviewedAt,
      };
      saveBankTransfers(list);
      res.json({ ok: true, transfer: list[idx] });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to update bank transfer proof.' });
    }
  });

  app.delete('/api/store/bank-transfers/:id', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const tid = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
      const list = loadBankTransfers().filter((t) => t.transferId !== tid);
      saveBankTransfers(list);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to delete bank transfer proof.' });
    }
  });

  // ─── Salesperson GPS Check-In Locations ───
  const SALESPERSON_LOC_DB_FILE = path.resolve(STORE_DATA_ROOT, 'salesperson-locations.json');

  interface StoredSalespersonLoc {
    id: string;
    salespersonName: string;
    salespersonEmail?: string;
    employeeId?: string;
    lat: number;
    lng: number;
    accuracy?: number;
    note?: string;
    invoiceNo?: string;
    createdAt: string;
    updatedAt: number;
  }

  app.get('/api/salesperson/locations', (req: Request, res: Response) => {
    try {
      if (!requireAdminSession(req, res)) return;
      const data = readJsonFile<{ locations?: StoredSalespersonLoc[] }>(SALESPERSON_LOC_DB_FILE, {});
      const locations = Array.isArray(data.locations)
        ? [...data.locations].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
        : [];
      res.json({ ok: true, locations });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to load salesperson locations.' });
    }
  });

  app.post('/api/salesperson/locations', (req: Request, res: Response) => {
    try {
      const session = requireAdminSession(req, res);
      if (!session) return;
      const lat = Number(req.body?.lat);
      const lng = Number(req.body?.lng);
      const salespersonName = String(req.body?.salespersonName || session.name || 'Salesperson')
        .trim()
        .slice(0, 80);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        res.status(400).json({ ok: false, error: 'Valid GPS latitude and longitude are required.' });
        return;
      }
      const now = Date.now();
      const entry: StoredSalespersonLoc = {
        id: String(req.body?.id || `loc_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`).slice(0, 80),
        salespersonName,
        salespersonEmail: String(req.body?.salespersonEmail || session.email || '').trim().slice(0, 120) || undefined,
        employeeId: req.body?.employeeId ? String(req.body.employeeId).slice(0, 80) : undefined,
        lat,
        lng,
        accuracy: Number.isFinite(Number(req.body?.accuracy)) ? Math.round(Number(req.body?.accuracy)) : undefined,
        note: req.body?.note ? String(req.body.note).trim().slice(0, 200) : undefined,
        invoiceNo: req.body?.invoiceNo ? String(req.body.invoiceNo).trim().slice(0, 60) : undefined,
        createdAt: String(req.body?.createdAt || new Date(now).toISOString()),
        updatedAt: now,
      };
      const data = readJsonFile<{ locations?: StoredSalespersonLoc[] }>(SALESPERSON_LOC_DB_FILE, {});
      const prev = Array.isArray(data.locations) ? data.locations : [];
      const next = [entry, ...prev.filter((x) => x.id !== entry.id)].slice(0, 300);
      writeJsonFile(SALESPERSON_LOC_DB_FILE, { locations: next });
      res.json({ ok: true, location: entry, locations: next });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to save salesperson location.' });
    }
  });

  // ─── Staff User Sync & Main-Owner Server Workspace Sync ───
  const MAIN_WORKSPACE_DB_FILE = path.resolve(STORE_DATA_ROOT, 'main-workspace.json');

  app.post('/api/admin/staff/sync', (req: Request, res: Response) => {
    try {
      const session = requireAdminSession(req, res);
      if (!session) return;
      if (session.role === 'staff') {
        res.status(403).json({ ok: false, error: 'Only the Main Owner can manage staff accounts.' });
        return;
      }
      const rawUsers = Array.isArray(req.body?.users) ? req.body.users : [];
      const bizId = String(req.body?.bizId || 'b1').slice(0, 80);
      const mainBusinessName = String(req.body?.mainBusinessName || 'IDAI STORES 43').slice(0, 120);
      const existingById = new Map(loadStaffUsers().map((u) => [u.id, u]));
      const nowIso = new Date().toISOString();
      const nextUsers: StoredStaffUser[] = [];

      for (const raw of rawUsers.slice(0, 120)) {
        if (!raw || typeof raw !== 'object') continue;
        const r = raw as Record<string, unknown>;
        if (r.deleted === true) continue;
        const id = String(r.id || '').trim().slice(0, 80);
        const email = String(r.email || '').trim().toLowerCase().slice(0, 120);
        const userId = String(r.userId || '').trim().slice(0, 80);
        if (!id || (!email && !userId)) continue;
        const prev = existingById.get(id);
        const plainPassword = String(r.password || '').trim();
        let passwordSalt = prev?.passwordSalt || '';
        let passwordHash = prev?.passwordHash || '';
        if (plainPassword && plainPassword !== '••••••') {
          const hashed = hashPassword(plainPassword);
          passwordSalt = hashed.salt;
          passwordHash = hashed.hash;
        } else if (!passwordHash) {
          const hashed = hashPassword('1234');
          passwordSalt = hashed.salt;
          passwordHash = hashed.hash;
        }
        nextUsers.push({
          id,
          userId,
          name: String(r.name || 'Staff Member').trim().slice(0, 80),
          email,
          phone: String(r.phone || '').trim().slice(0, 40),
          passwordSalt,
          passwordHash,
          roleId: String(r.roleId || 'builtin-salesman').slice(0, 80),
          roleName: String(r.roleName || 'Salesman').slice(0, 80),
          bizId: String(r.bizId || bizId).slice(0, 80),
          mainBusinessName,
          allowedBizMode: r.allowedBizMode === 'specific' ? 'specific' : 'all',
          allowedBizIds: Array.isArray(r.allowedBizIds)
            ? r.allowedBizIds.map((x) => String(x)).slice(0, 50)
            : [],
          firmMode: r.firmMode === 'specific' ? 'specific' : 'all',
          allowedFirmIds: Array.isArray(r.allowedFirmIds)
            ? r.allowedFirmIds.map((x) => String(x)).slice(0, 50)
            : [],
          businessMode: r.businessMode === 'specific' ? 'specific' : 'all',
          allowedBusinessUnits: Array.isArray(r.allowedBusinessUnits)
            ? r.allowedBusinessUnits.map((x) => String(x)).slice(0, 20)
            : [],
          godownMode: r.godownMode === 'specific' ? 'specific' : 'all',
          godown: String(r.godown || 'All Godowns').slice(0, 120),
          godowns: Array.isArray(r.godowns)
            ? r.godowns.map((x) => String(x)).slice(0, 50)
            : [],
          active: r.active !== false,
          updatedAt: nowIso,
        });
      }

      saveStaffUsers(nextUsers);
      res.json({ ok: true, count: nextUsers.length });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to sync staff users.' });
    }
  });

  app.post('/api/admin/staff-google-login', async (req: Request, res: Response) => {
    try {
      const idToken = String(req.body?.idToken || '').trim();
      if (!idToken) {
        res.status(400).json({ ok: false, error: 'Google sign-in token is missing.' });
        return;
      }
      const firebaseCfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (!fs.existsSync(firebaseCfgPath)) {
        res.status(503).json({ ok: false, error: 'Google verification is not configured.' });
        return;
      }
      const firebaseCfg = JSON.parse(fs.readFileSync(firebaseCfgPath, 'utf8')) as { apiKey?: string };
      const apiKey = String(firebaseCfg.apiKey || '').trim();
      if (!apiKey) {
        res.status(503).json({ ok: false, error: 'Google verification key is missing.' });
        return;
      }
      const verifyRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!verifyRes.ok) {
        res.status(401).json({ ok: false, error: 'Google verification failed.' });
        return;
      }
      const verifyData = (await verifyRes.json()) as {
        users?: Array<{ email?: string; emailVerified?: boolean }>;
      };
      const googleUser = verifyData.users?.[0];
      const verifiedEmail = String(googleUser?.email || '').trim().toLowerCase();
      if (!verifiedEmail || googleUser?.emailVerified !== true) {
        res.status(401).json({ ok: false, error: 'Please use a verified Google account.' });
        return;
      }
      const match = loadStaffUsers().find((u) => u.email.toLowerCase() === verifiedEmail);
      if (!match) {
        res.status(404).json({
          ok: false,
          error: `Email "${verifiedEmail}" is not registered as a staff user in this business.`,
        });
        return;
      }
      if (match.active === false) {
        res.status(403).json({
          ok: false,
          error: `Staff account "${match.name}" is currently paused by the Main Owner.`,
        });
        return;
      }
      const pubStaff = toPublicStaffUser(match);
      setAdminCookie(res, signAdminToken(match.email, 'staff'));
      res.json({
        ok: true,
        role: 'staff',
        admin: {
          email: match.email,
          name: match.name,
          updatedAt: match.updatedAt,
          role: 'staff',
        },
        staffUser: pubStaff,
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to sign in staff account right now.' });
    }
  });

  app.get('/api/workspace/main', (req: Request, res: Response) => {
    try {
      const session = requireAdminSession(req, res);
      if (!session) return;
      const data = readJsonFile<{ db?: Record<string, unknown> | null; updatedAt?: number; pendingEvents?: Array<{ eventId: string; bizId: string; payloadJson: string; staffEmail: string; staffName: string; createdAt: number }> }>(
        MAIN_WORKSPACE_DB_FILE,
        {}
      );
      res.json({
        ok: true,
        db: data.db || null,
        updatedAt: Number(data.updatedAt) || 0,
        pendingEvents: Array.isArray(data.pendingEvents) ? data.pendingEvents : [],
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to load main workspace.' });
    }
  });

  app.post('/api/workspace/main', (req: Request, res: Response) => {
    try {
      const session = requireAdminSession(req, res);
      if (!session) return;
      if (session.role === 'staff') {
        res.status(403).json({ ok: false, error: 'Staff users must use delta sync into the main account.' });
        return;
      }
      const nextDb = req.body?.db;
      if (!nextDb || typeof nextDb !== 'object') {
        res.status(400).json({ ok: false, error: 'Invalid workspace payload.' });
        return;
      }
      const ackEventIds = Array.isArray(req.body?.ackEventIds)
        ? new Set(req.body.ackEventIds.map((id: unknown) => String(id)))
        : new Set<string>();
      const existing = readJsonFile<{ pendingEvents?: Array<{ eventId: string; bizId: string; payloadJson: string; staffEmail: string; staffName: string; createdAt: number }> }>(
        MAIN_WORKSPACE_DB_FILE,
        {}
      );
      const remainingEvents = (Array.isArray(existing.pendingEvents) ? existing.pendingEvents : []).filter(
        (ev) => !ackEventIds.has(ev.eventId)
      );
      const updatedAt = Date.now();
      writeJsonFile(MAIN_WORKSPACE_DB_FILE, {
        db: nextDb,
        updatedAt,
        pendingEvents: remainingEvents,
      });
      res.json({ ok: true, updatedAt, remainingCount: remainingEvents.length });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to save main workspace.' });
    }
  });

  app.post('/api/workspace/staff-delta', (req: Request, res: Response) => {
    try {
      const session = requireAdminSession(req, res);
      if (!session) return;
      const eventId = String(req.body?.eventId || '').trim().slice(0, 100);
      const bizId = String(req.body?.bizId || '').trim().slice(0, 80);
      const payloadJson = String(req.body?.payloadJson || '');
      if (!eventId || !bizId || !payloadJson) {
        res.status(400).json({ ok: false, error: 'eventId, bizId, and payloadJson are required.' });
        return;
      }
      const existing = readJsonFile<{
        db?: Record<string, unknown> | null;
        updatedAt?: number;
        pendingEvents?: Array<{ eventId: string; bizId: string; payloadJson: string; staffEmail: string; staffName: string; createdAt: number }>;
      }>(MAIN_WORKSPACE_DB_FILE, {});
      const list = Array.isArray(existing.pendingEvents) ? existing.pendingEvents : [];
      if (!list.some((ev) => ev.eventId === eventId)) {
        list.push({
          eventId,
          bizId,
          payloadJson,
          staffEmail: session.email,
          staffName: session.name,
          createdAt: Date.now(),
        });
      }
      writeJsonFile(MAIN_WORKSPACE_DB_FILE, {
        db: existing.db || null,
        updatedAt: Date.now(),
        pendingEvents: list.slice(-250),
      });
      res.json({ ok: true, eventId, queued: list.length });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to push staff delta.' });
    }
  });

  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    if (!process.env.MBS_DEV_BUILD_ID) {
      let pkgVersion = '2.0.1';
      try {
        const pkg = JSON.parse(
          fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf-8')
        ) as { version?: string };
        if (pkg.version) pkgVersion = pkg.version;
      } catch {
        // ignore
      }
      process.env.MBS_DEV_BUILD_ID = `mbs-${pkgVersion}-dev`;
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr:
          process.env.DISABLE_HMR === 'true'
            ? false
            : { server: httpServer },
      },
      appType: 'spa',
    });
    if (process.env.DISABLE_HMR === 'true') {
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const parsed = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (parsed.search ? '&' + parsed.search.slice(1) : '') + (parsed.hash || '');
}
export class ErrorOverlay {}
`);
      });
    }
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

createApp().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
