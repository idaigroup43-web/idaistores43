import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';

export interface AiSalesMessage {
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

export interface AiSalesSession {
  sessionId: string;
  storeSlug: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerUid: string;
  lastMessage: string;
  messageCount: number;
  hasOrderLookup: boolean;
  startedAt: string;
  lastMessageAt: string;
  messages?: AiSalesMessage[];
  source?: 'firestore' | 'server' | 'both';
}

const MAX_FIRESTORE_ATTACHMENT_CHARS = 430000;
const sanitizeId = (raw: string): string =>
  String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 100);

const randomToken = (len = 28): string => {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-';
  const arr = new Uint8Array(len);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < len; i += 1) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr, (b) => chars[b % chars.length]).join('');
};

const SESSION_META_KEY = 'idai_ai_sales_session_meta_v1';

export interface ClientAiSessionMeta {
  sessionId: string;
  sessionToken: string;
  startedAt: string;
}

export function getOrCreateClientAiSessionMeta(forceNew = false): ClientAiSessionMeta {
  if (!forceNew) {
    try {
      const raw = localStorage.getItem(SESSION_META_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ClientAiSessionMeta>;
        if (parsed.sessionId && parsed.sessionToken && parsed.sessionToken.length >= 20) {
          return {
            sessionId: sanitizeId(parsed.sessionId),
            sessionToken: sanitizeId(parsed.sessionToken).slice(0, 100),
            startedAt: parsed.startedAt || new Date().toISOString(),
          };
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  const created: ClientAiSessionMeta = {
    sessionId: `ai_${Date.now()}_${randomToken(10)}`,
    sessionToken: `tok_${randomToken(28)}`,
    startedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(SESSION_META_KEY, JSON.stringify(created));
  } catch {
    // ignore storage errors
  }
  return created;
}

/**
 * Extracts a likely email or Pakistan/international phone number from free-form text
 * so guest conversations can still be identified cleanly in the CMS AI Sales Agent page.
 */
export function extractContactHintsFromText(text: string): { email?: string; phone?: string } {
  const s = String(text || '');
  const emailMatch = s.match(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = s.match(/(?:\+?92[\s\-]?|0)3\d{2}[\s\-]?\d{7}|\+?\d{10,13}/);
  return {
    email: emailMatch ? emailMatch[0].toLowerCase().slice(0, 120) : undefined,
    phone: phoneMatch ? phoneMatch[0].replace(/\s+/g, '').slice(0, 40) : undefined,
  };
}

/**
 * Persists a single AI Sales Agent turn (user message + AI reply) to both:
 * 1. Firestore (permanent across container restarts/redeploys)
 * 2. Server queue (/api/store/ai-sessions/save) as an instant fallback mirror
 */
export async function persistAiSalesTurn(params: {
  storeSlug: string;
  sessionMeta: ClientAiSessionMeta;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerUid?: string;
  isFirstTurn: boolean;
  messageCountAfter: number;
  hasOrderLookup: boolean;
  userMsg: Omit<AiSalesMessage, 'sessionId' | 'storeSlug'>;
  assistantMsg: Omit<AiSalesMessage, 'sessionId' | 'storeSlug'>;
}): Promise<void> {
  const slug = sanitizeId(params.storeSlug || 'mybusiness') || 'mybusiness';
  const sessionId = sanitizeId(params.sessionMeta.sessionId);
  const sessionToken = sanitizeId(params.sessionMeta.sessionToken);
  if (!sessionId || sessionToken.length < 20) return;

  const detectedFromUser = extractContactHintsFromText(
    `${params.userMsg.text} ${params.userMsg.transcript || ''}`
  );
  const customerName = String(params.customerName || 'Website Visitor').trim().slice(0, 120) || 'Website Visitor';
  const customerEmail = String(params.customerEmail || detectedFromUser.email || '').trim().toLowerCase().slice(0, 120);
  const customerPhone = String(params.customerPhone || detectedFromUser.phone || '').trim().slice(0, 40);
  const customerUid = String(params.customerUid || '').trim().slice(0, 128);

  const clipMediaUrl = (url?: string, expectedKind?: 'audio' | 'attachment'): string | undefined => {
    if (!url || typeof url !== 'string') return undefined;
    const trimmed = url.trim();
    if (!trimmed || trimmed.length > MAX_FIRESTORE_ATTACHMENT_CHARS) return undefined;
    if (expectedKind === 'audio') {
      return /^data:audio\/[a-zA-Z0-9.+\-]+;base64,|^https:\/\//.test(trimmed) ? trimmed : undefined;
    }
    return /^data:(image|audio|application|text)\/[a-zA-Z0-9.+\-]+;base64,|^https:\/\//.test(trimmed)
      ? trimmed
      : undefined;
  };

  const buildSafeMsgPayload = (m: Omit<AiSalesMessage, 'sessionId' | 'storeSlug'>) => {
    const cleanAudio = clipMediaUrl(m.audioUrl, 'audio');
    const cleanAttach = clipMediaUrl(m.attachmentUrl, 'attachment');
    return {
      msgId: sanitizeId(m.msgId) || `m_${Date.now()}_${randomToken(6)}`,
      sessionId,
      storeSlug: slug,
      sessionToken,
      role: m.role,
      text: String(m.text || '').slice(0, 8000),
      ...(m.transcript ? { transcript: String(m.transcript).slice(0, 1000) } : {}),
      ...(cleanAudio ? { audioUrl: cleanAudio } : {}),
      ...(cleanAttach ? { attachmentUrl: cleanAttach } : {}),
      ...(m.attachmentName ? { attachmentName: String(m.attachmentName).slice(0, 200) } : {}),
      ...(m.attachmentType ? { attachmentType: String(m.attachmentType).slice(0, 120) } : {}),
      ...(typeof m.attachmentSize === 'number' && m.attachmentSize >= 0
        ? { attachmentSize: Math.min(10485760, m.attachmentSize) }
        : {}),
      ...(m.orderLookedUp ? { orderLookedUp: true } : {}),
      sentAt: m.sentAt || new Date().toISOString(),
    };
  };

  const userPayload = buildSafeMsgPayload(params.userMsg);
  const aiPayload = buildSafeMsgPayload(params.assistantMsg);
  const lastPreview = String(aiPayload.text || userPayload.text || '').replace(/\s+/g, ' ').trim().slice(0, 480);
  const lastMessageAt = aiPayload.sentAt;

  // 1) Mirror to server endpoint (non-blocking backup)
  void fetch('/api/store/ai-sessions/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      storeSlug: slug,
      sessionId,
      sessionToken,
      customerName,
      customerEmail,
      customerPhone,
      customerUid,
      lastMessage: lastPreview,
      messageCount: Math.max(2, params.messageCountAfter),
      hasOrderLookup: Boolean(params.hasOrderLookup),
      startedAt: params.sessionMeta.startedAt,
      lastMessageAt,
      messages: [
        {
          msgId: userPayload.msgId,
          sessionId,
          storeSlug: slug,
          role: userPayload.role,
          text: userPayload.text,
          transcript: userPayload.transcript,
          audioUrl: userPayload.audioUrl,
          attachmentUrl: userPayload.attachmentUrl,
          attachmentName: userPayload.attachmentName,
          attachmentType: userPayload.attachmentType,
          attachmentSize: userPayload.attachmentSize,
          sentAt: userPayload.sentAt,
        },
        {
          msgId: aiPayload.msgId,
          sessionId,
          storeSlug: slug,
          role: aiPayload.role,
          text: aiPayload.text,
          orderLookedUp: aiPayload.orderLookedUp,
          sentAt: aiPayload.sentAt,
        },
      ],
    }),
  }).catch(() => {});

  // 2) Permanent save in Firestore
  try {
    const sessionRef = doc(db, 'publicStores', slug, 'aiChatSessions', sessionId);
    const baseSessionData = {
      customerName,
      customerEmail,
      customerPhone,
      customerUid,
      lastMessage: lastPreview,
      messageCount: Math.min(5000, Math.max(0, params.messageCountAfter)),
      hasOrderLookup: Boolean(params.hasOrderLookup),
      lastMessageAt,
      updatedAt: serverTimestamp(),
    };

    if (params.isFirstTurn) {
      await setDoc(sessionRef, {
        sessionId,
        storeSlug: slug,
        sessionToken,
        startedAt: params.sessionMeta.startedAt,
        createdAt: serverTimestamp(),
        ...baseSessionData,
      });
    } else {
      try {
        await updateDoc(sessionRef, {
          ...baseSessionData,
          sessionToken,
        });
      } catch {
        // Session doc didn't exist yet (e.g., refreshed storage) — create cleanly
        await setDoc(sessionRef, {
          sessionId,
          storeSlug: slug,
          sessionToken,
          startedAt: params.sessionMeta.startedAt,
          createdAt: serverTimestamp(),
          ...baseSessionData,
        });
      }
    }

    const userMsgRef = doc(db, 'publicStores', slug, 'aiChatSessions', sessionId, 'messages', userPayload.msgId);
    const aiMsgRef = doc(db, 'publicStores', slug, 'aiChatSessions', sessionId, 'messages', aiPayload.msgId);
    await Promise.all([
      setDoc(userMsgRef, { ...userPayload, createdAt: serverTimestamp() }),
      setDoc(aiMsgRef, { ...aiPayload, createdAt: serverTimestamp() }),
    ]);
  } catch (err) {
    console.warn('Firestore AI session save skipped/failed:', err);
  }
}

export async function fetchAiSalesSessionsForCms(storeSlug: string): Promise<AiSalesSession[]> {
  const slug = sanitizeId(storeSlug || 'mybusiness') || 'mybusiness';
  const merged = new Map<string, AiSalesSession>();

  // Load Firestore (permanent)
  try {
    const q = query(
      collection(db, 'publicStores', slug, 'aiChatSessions'),
      orderBy('lastMessageAt', 'desc'),
      limit(200)
    );
    const snap = await getDocs(q);
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const s: AiSalesSession = {
        sessionId: String(d.sessionId || docSnap.id),
        storeSlug: String(d.storeSlug || slug),
        customerName: String(d.customerName || 'Website Visitor'),
        customerEmail: String(d.customerEmail || ''),
        customerPhone: String(d.customerPhone || ''),
        customerUid: String(d.customerUid || ''),
        lastMessage: String(d.lastMessage || ''),
        messageCount: Number(d.messageCount) || 0,
        hasOrderLookup: Boolean(d.hasOrderLookup),
        startedAt: String(d.startedAt || ''),
        lastMessageAt: String(d.lastMessageAt || d.startedAt || ''),
        source: 'firestore',
      };
      merged.set(s.sessionId, s);
    });
  } catch (err) {
    console.warn('Could not fetch Firestore AI chat sessions:', err);
  }

  // Merge server queue mirror (catches sessions from offline/blocked clients)
  try {
    const res = await fetch('/api/store/ai-sessions', { credentials: 'same-origin' });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; sessions?: AiSalesSession[] };
      for (const s of data.sessions || []) {
        if (!s?.sessionId) continue;
        const existing = merged.get(s.sessionId);
        if (!existing) {
          merged.set(s.sessionId, { ...s, source: 'server' });
        } else {
          const newer = (s.lastMessageAt || '') > (existing.lastMessageAt || '');
          merged.set(s.sessionId, {
            ...(newer ? s : existing),
            customerEmail: existing.customerEmail || s.customerEmail || '',
            customerPhone: existing.customerPhone || s.customerPhone || '',
            customerName:
              existing.customerName && existing.customerName !== 'Website Visitor'
                ? existing.customerName
                : s.customerName || existing.customerName,
            messageCount: Math.max(existing.messageCount || 0, s.messageCount || 0),
            hasOrderLookup: Boolean(existing.hasOrderLookup || s.hasOrderLookup),
            messages: s.messages && s.messages.length > 0 ? s.messages : existing.messages,
            source: 'both',
          });
        }
      }
    }
  } catch {
    // ignore server mirror fetch failures
  }

  return Array.from(merged.values()).sort((a, b) =>
    String(b.lastMessageAt || b.startedAt).localeCompare(String(a.lastMessageAt || a.startedAt))
  );
}

export async function fetchAiSalesSessionMessages(
  storeSlug: string,
  session: AiSalesSession
): Promise<AiSalesMessage[]> {
  const slug = sanitizeId(storeSlug || session.storeSlug || 'mybusiness') || 'mybusiness';
  const byId = new Map<string, AiSalesMessage>();

  // Seed with server-mirrored messages if present
  for (const m of session.messages || []) {
    if (m?.msgId) byId.set(m.msgId, m);
  }

  try {
    const q = query(
      collection(db, 'publicStores', slug, 'aiChatSessions', session.sessionId, 'messages'),
      orderBy('sentAt', 'asc'),
      limit(300)
    );
    const snap = await getDocs(q);
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      byId.set(String(d.msgId || docSnap.id), {
        msgId: String(d.msgId || docSnap.id),
        sessionId: String(d.sessionId || session.sessionId),
        storeSlug: String(d.storeSlug || slug),
        role: d.role === 'user' ? 'user' : 'assistant',
        text: String(d.text || ''),
        transcript: d.transcript ? String(d.transcript) : undefined,
        audioUrl: d.audioUrl ? String(d.audioUrl) : undefined,
        attachmentUrl: d.attachmentUrl ? String(d.attachmentUrl) : undefined,
        attachmentName: d.attachmentName ? String(d.attachmentName) : undefined,
        attachmentType: d.attachmentType ? String(d.attachmentType) : undefined,
        attachmentSize: typeof d.attachmentSize === 'number' ? d.attachmentSize : undefined,
        orderLookedUp: Boolean(d.orderLookedUp),
        sentAt: String(d.sentAt || ''),
      });
    });
  } catch (err) {
    console.warn('Could not load AI chat messages from Firestore:', err);
  }

  return Array.from(byId.values()).sort((a, b) =>
    String(a.sentAt || '').localeCompare(String(b.sentAt || ''))
  );
}

export async function deleteAiSalesSession(storeSlug: string, sessionId: string): Promise<void> {
  const slug = sanitizeId(storeSlug || 'mybusiness') || 'mybusiness';
  const sid = sanitizeId(sessionId);
  if (!sid) return;

  // Delete Firestore subcollection messages + parent doc
  try {
    const msgSnap = await getDocs(
      query(collection(db, 'publicStores', slug, 'aiChatSessions', sid, 'messages'), limit(300))
    );
    if (!msgSnap.empty) {
      const batch = writeBatch(db);
      msgSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'publicStores', slug, 'aiChatSessions', sid));
  } catch (err) {
    console.warn('Firestore AI session delete error:', err);
  }

  // Delete from server mirror
  await fetch(`/api/store/ai-sessions/${encodeURIComponent(sid)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  }).catch(() => {});
}

export async function bulkDeleteAiSalesSessions(
  storeSlug: string,
  sessionIds: string[]
): Promise<void> {
  const cleanIds = Array.from(new Set(sessionIds.map(sanitizeId).filter(Boolean)));
  if (cleanIds.length === 0) return;

  const slug = sanitizeId(storeSlug || 'mybusiness') || 'mybusiness';
  for (const sid of cleanIds) {
    try {
      const msgSnap = await getDocs(
        query(collection(db, 'publicStores', slug, 'aiChatSessions', sid, 'messages'), limit(300))
      );
      if (!msgSnap.empty) {
        const batch = writeBatch(db);
        msgSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      await deleteDoc(doc(db, 'publicStores', slug, 'aiChatSessions', sid));
    } catch (err) {
      console.warn(`Firestore bulk delete failed for ${sid}:`, err);
    }
  }

  await fetch('/api/store/ai-sessions/bulk-delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ sessionIds: cleanIds }),
  }).catch(() => {});
}
