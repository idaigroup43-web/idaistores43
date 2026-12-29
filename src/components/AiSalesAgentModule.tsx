import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  Clock,
  Loader2,
  Mail,
  MessageSquare,
  Package,
  Phone,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { BusinessProfile } from '../types';
import { AiFormattedText } from './AiFormattedText';
import { ChatMessageMedia } from './ChatMediaControls';
import {
  AiSalesMessage,
  AiSalesSession,
  bulkDeleteAiSalesSessions,
  deleteAiSalesSession,
  fetchAiSalesSessionMessages,
  fetchAiSalesSessionsForCms,
} from '../services/aiSalesAgentService';

interface AiSalesAgentModuleProps {
  biz: BusinessProfile;
}

function formatDateTime(iso?: string): { date: string; time: string } {
  if (!iso) return { date: '—', time: '' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: iso.slice(0, 10), time: '' };
  return {
    date: d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }),
    time: d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
  };
}

export const AiSalesAgentModule: React.FC<AiSalesAgentModuleProps> = ({ biz }) => {
  const storeSlug =
    biz.onlineStore?.slug ||
    biz.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 24) ||
    'mybusiness';

  const [sessions, setSessions] = useState<AiSalesSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [messages, setMessages] = useState<AiSalesMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState<
    { mode: 'single'; id: string; label: string } | { mode: 'bulk'; ids: string[] } | null
  >(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? '' : prev)), 3000);
  };

  const loadSessions = async () => {
    setLoading(true);
    try {
      const list = await fetchAiSalesSessionsForCms(storeSlug);
      setSessions(list);
      setSelectedSessionId((prev) =>
        prev && list.some((s) => s.sessionId === prev) ? prev : list[0]?.sessionId || ''
      );
      setCheckedIds((prev) => {
        const valid = new Set(list.map((s) => s.sessionId));
        return new Set(Array.from(prev).filter((id) => valid.has(id)));
      });
    } catch {
      showToast('Could not load AI Sales Agent sessions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSessions();
  }, [storeSlug]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.sessionId === selectedSessionId) || null,
    [sessions, selectedSessionId]
  );

  useEffect(() => {
    if (!activeSession) {
      setMessages([]);
      return;
    }
    let alive = true;
    setLoadingMsgs(true);
    fetchAiSalesSessionMessages(storeSlug, activeSession)
      .then((list) => {
        if (alive) setMessages(list);
      })
      .catch(() => {
        if (alive) setMessages([]);
      })
      .finally(() => {
        if (alive) setLoadingMsgs(false);
      });
    return () => {
      alive = false;
    };
  }, [storeSlug, activeSession?.sessionId]);

  const filteredSessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.customerName.toLowerCase().includes(q) ||
        s.customerEmail.toLowerCase().includes(q) ||
        s.customerPhone.toLowerCase().includes(q) ||
        s.lastMessage.toLowerCase().includes(q) ||
        s.sessionId.toLowerCase().includes(q)
    );
  }, [sessions, search]);

  const totalMessages = useMemo(
    () => sessions.reduce((acc, s) => acc + (Number(s.messageCount) || 0), 0),
    [sessions]
  );
  const orderCheckSessions = useMemo(
    () => sessions.filter((s) => s.hasOrderLookup).length,
    [sessions]
  );

  const allVisibleChecked =
    filteredSessions.length > 0 && filteredSessions.every((s) => checkedIds.has(s.sessionId));

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleCheckAllVisible = () => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleChecked) {
        filteredSessions.forEach((s) => next.delete(s.sessionId));
      } else {
        filteredSessions.forEach((s) => next.add(s.sessionId));
      }
      return next;
    });
  };

  const executeConfirmedDelete = async () => {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    try {
      if (confirmDelete.mode === 'single') {
        await deleteAiSalesSession(storeSlug, confirmDelete.id);
        setSessions((prev) => prev.filter((s) => s.sessionId !== confirmDelete.id));
        setCheckedIds((prev) => {
          const next = new Set(prev);
          next.delete(confirmDelete.id);
          return next;
        });
        if (selectedSessionId === confirmDelete.id) {
          setSelectedSessionId('');
          setMessages([]);
        }
        showToast('Session deleted permanently.');
      } else {
        await bulkDeleteAiSalesSessions(storeSlug, confirmDelete.ids);
        const delSet = new Set(confirmDelete.ids);
        setSessions((prev) => prev.filter((s) => !delSet.has(s.sessionId)));
        setCheckedIds(new Set());
        if (delSet.has(selectedSessionId)) {
          setSelectedSessionId('');
          setMessages([]);
        }
        showToast(`${confirmDelete.ids.length} sessions deleted permanently.`);
      }
      setConfirmDelete(null);
    } catch {
      showToast('Delete failed. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1c1c1a] text-[#DDA93A] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">AI Sales Agent</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Every website AI chatbot conversation saved with date, time, customer email/phone, voice notes &amp; attachments.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <span className="text-slate-500">Sessions:</span>{' '}
            <strong className="font-mono-num text-slate-900">{sessions.length}</strong>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <span className="text-slate-500">Messages:</span>{' '}
            <strong className="font-mono-num text-slate-900">{totalMessages}</strong>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            <span>Order Checks:</span>{' '}
            <strong className="font-mono-num">{orderCheckSessions}</strong>
          </div>
          <button
            type="button"
            onClick={() => void loadSessions()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {toast && (
        <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          {toast}
        </div>
      )}

      {/* Split Sessions + Conversation View */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[580px]">
        {/* Left: Sessions List */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
          <div className="p-3 border-b border-slate-200 space-y-2.5 bg-slate-50/70">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, phone, message..."
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={toggleCheckAllVisible}
                disabled={filteredSessions.length === 0}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 hover:text-slate-900 cursor-pointer disabled:opacity-50"
              >
                {allVisibleChecked ? (
                  <CheckSquare className="w-4 h-4 text-emerald-700" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400" />
                )}
                Select all ({filteredSessions.length})
              </button>

              {checkedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDelete({ mode: 'bulk', ids: Array.from(checkedIds) })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete ({checkedIds.size})
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[540px] lg:max-h-[620px]">
            {loading ? (
              <div className="p-10 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-emerald-700" />
                Loading AI chat sessions...
              </div>
            ) : filteredSessions.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 space-y-1.5">
                <MessageSquare className="w-7 h-7 text-slate-300 mx-auto" />
                <div className="font-semibold text-slate-700">No AI conversations yet</div>
                <p>Website visitors chatting with the AI chatbot will automatically appear here.</p>
              </div>
            ) : (
              filteredSessions.map((s) => {
                const isSelected = s.sessionId === selectedSessionId;
                const isChecked = checkedIds.has(s.sessionId);
                const lastDt = formatDateTime(s.lastMessageAt || s.startedAt);
                const contactText = s.customerEmail || s.customerPhone || 'Guest visitor';
                return (
                  <div
                    key={s.sessionId}
                    className={`group flex items-start gap-2.5 p-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50/75 border-l-4 border-l-emerald-700'
                        : 'hover:bg-slate-50 border-l-4 border-l-transparent'
                    }`}
                    onClick={() => setSelectedSessionId(s.sessionId)}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCheck(s.sessionId);
                      }}
                      className="mt-0.5 text-slate-400 hover:text-emerald-700 cursor-pointer shrink-0"
                      aria-label={`Select session ${s.customerName}`}
                    >
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4 text-emerald-700" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {s.customerName || 'Website Visitor'}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDelete({
                              mode: 'single',
                              id: s.sessionId,
                              label: `${s.customerName} (${contactText})`,
                            });
                          }}
                          title="Delete this session"
                          className="p-1 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-slate-600">
                        {s.customerEmail && (
                          <span className="inline-flex items-center gap-1 truncate max-w-[190px]">
                            <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                            {s.customerEmail}
                          </span>
                        )}
                        {s.customerPhone && (
                          <span className="inline-flex items-center gap-1 font-mono-num">
                            <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                            {s.customerPhone}
                          </span>
                        )}
                        {!s.customerEmail && !s.customerPhone && (
                          <span className="inline-flex items-center gap-1 text-slate-400 italic">
                            <User className="w-3 h-3 shrink-0" />
                            Guest (no email/phone shared)
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-slate-500 line-clamp-2">{s.lastMessage || '—'}</p>

                      <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {lastDt.date} {lastDt.time}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {s.hasOrderLookup && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                              Order
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono-num font-semibold">
                            {s.messageCount} msgs
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Active Conversation Transcript */}
        <div className="lg:col-span-8 flex flex-col bg-[#faf9f6]">
          {!activeSession ? (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-slate-500 gap-2">
              <Sparkles className="w-8 h-8 text-slate-300" />
              <div className="text-sm font-semibold text-slate-700">
                Select a conversation session
              </div>
              <p className="text-xs max-w-sm">
                View every message, voice note, image/document attachment, date, time, and customer contact details here.
              </p>
            </div>
          ) : (
            <>
              <div className="p-4 bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold text-slate-900">
                      {activeSession.customerName || 'Website Visitor'}
                    </h2>
                    {activeSession.hasOrderLookup && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-900">
                        <Package className="w-3 h-3" /> Order Status Checked
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                    {activeSession.customerEmail && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5 text-emerald-700" />
                        {activeSession.customerEmail}
                      </span>
                    )}
                    {activeSession.customerPhone && (
                      <span className="inline-flex items-center gap-1 font-mono-num">
                        <Phone className="w-3.5 h-3.5 text-emerald-700" />
                        {activeSession.customerPhone}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Clock className="w-3.5 h-3.5" />
                      Started: {formatDateTime(activeSession.startedAt).date}{' '}
                      {formatDateTime(activeSession.startedAt).time}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setConfirmDelete({
                      mode: 'single',
                      id: activeSession.sessionId,
                      label: `${activeSession.customerName} (${activeSession.customerEmail || activeSession.customerPhone || 'Guest'})`,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold cursor-pointer self-start sm:self-center shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Session
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[560px]">
                {loadingMsgs ? (
                  <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                    Loading messages...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No message history found for this session.
                  </div>
                ) : (
                  messages.map((m) => {
                    const isUser = m.role === 'user';
                    const dt = formatDateTime(m.sentAt);
                    return (
                      <div
                        key={m.msgId}
                        className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                      >
                        <div className="text-[10px] font-semibold text-slate-500 mb-1 px-1 flex items-center gap-2">
                          <span>{isUser ? activeSession.customerName || 'User' : 'AI Sales Agent'}</span>
                          <span className="font-normal text-slate-400">
                            {dt.date} · {dt.time}
                          </span>
                        </div>
                        <div
                          className={`max-w-[85%] sm:max-w-[75%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed shadow-sm space-y-1.5 ${
                            isUser
                              ? 'bg-[#6B8E3D] text-white rounded-br-sm'
                              : 'bg-white border border-slate-200 text-slate-900 rounded-bl-sm'
                          }`}
                        >
                          {(m.audioUrl || m.attachmentUrl) && (
                            <ChatMessageMedia
                              msg={{
                                audioUrl: m.audioUrl,
                                attachmentUrl: m.attachmentUrl,
                                attachmentName: m.attachmentName,
                                attachmentType: m.attachmentType,
                                attachmentSize: m.attachmentSize,
                              }}
                              isMine={isUser}
                            />
                          )}
                          {m.transcript ? (
                            <div className="italic opacity-95">
                              Voice transcript: &ldquo;{m.transcript}&rdquo;
                            </div>
                          ) : (
                            <AiFormattedText text={m.text} isUser={isUser} />
                          )}
                          {!isUser && m.orderLookedUp && (
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-800">
                              <Package className="w-3 h-3" /> Checked CMS Order Status
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Delete Confirmation Modal (No browser window.confirm) */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => !deleting && setConfirmDelete(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {confirmDelete.mode === 'single'
                    ? 'Delete AI Chat Session?'
                    : `Delete ${confirmDelete.ids.length} Selected Sessions?`}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {confirmDelete.mode === 'single'
                    ? `This will permanently remove the conversation with ${confirmDelete.label}.`
                    : 'All selected conversations and their messages will be permanently deleted.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !deleting && setConfirmDelete(null)}
                className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void executeConfirmedDelete()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
