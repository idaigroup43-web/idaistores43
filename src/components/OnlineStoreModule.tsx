import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  Bell,
  BellRing,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Heart,
  ImagePlus,
  Landmark,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Share2,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  Tag,
  Trash2,
  TrendingUp,
  Truck,
  Upload,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { StoreOffersManager } from './StoreOffersManager';
import {
  ChatMessageMedia,
  FileAttachButton,
  preparePersistentChatFile,
  preparePersistentVoiceNote,
  RecordedVoicePayload,
  VoiceRecorderButton,
} from './ChatMediaControls';
import {
  BusinessProfile,
  BusinessUnitTag,
  ExpenseRecord,
  InvoiceRecord,
  ItemRecord,
  OnlineStoreConfig,
  OnlineStoreFollower,
  OnlineStoreOrder,
  ReportTab,
  SalesDocumentRecord,
} from '../types';
import {
  formatCurrency,
  getBizFirms,
  getDefaultFirm,
  getNextFormattedInvoiceNo,
  matchesFirmFilter,
  nowTimeStr,
  todayStr,
  uid,
} from '../data/store';
import { auth } from '../firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  buildLiveStoreUrl,
  computeItemDiscountedPrice,
  createPublicStoreFollowerInCloud,
  deletePublicStoreFollowerInCloud,
  markStoreChatRead,
  normalizeWebsiteUrl,
  sanitizeStoreSlug,
  sendStoreChatMessage,
  StoreChatMessage,
  StoreChatThread,
  subscribeOwnerStoreChats,
  subscribeStoreChatMessages,
  updatePublicStoreOrderInCloud,
} from '../services/publicStoreService';
import { buildWhatsAppChatUrl } from '../utils/whatsapp';
import { uploadImageWithFallback } from '../services/storageUploadService';
import { applyOnlineOrderStockDelta } from '../utils/onlineOrderStock';
import {
  calculateCartWeightSummary,
  calculateWeightBasedDeliveryFee,
  formatWeightKg,
  resolveWeightDeliveryRates,
} from '../utils/deliveryWeight';
import { upsertLocalStoreOrder } from '../utils/localStoreOrders';
import { createDefaultTravelPackages } from '../data/travelDefaults';
import { SalesDocumentEditor } from './SalesDocumentEditor';
import { ProductStoreEditorModal } from './ProductStoreEditorModal';
import { WholesaleResellersPanel } from './WholesaleResellersPanel';

interface OnlineStoreModuleProps {
  biz: BusinessProfile;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onSaveInvoice: (inv: InvoiceRecord, printAfter?: boolean, keepOpen?: boolean) => void;
  onSaveSalesDocRecord?: (doc: SalesDocumentRecord, printAfter?: boolean, keepOpen?: boolean) => void;
  onSaveExpenseRecord?: (exp: ExpenseRecord, printAfter?: boolean, keepOpen?: boolean) => void;
  onOpenSettings?: () => void;
  allowedBusinessUnits?: BusinessUnitTag[] | null;
  onOpenReport: (tab: ReportTab) => void;
  isOwnerCloudSynced?: boolean;
  publishedStoreSlug?: string;
  allBusinessesCount?: number;
  onEnsureStorePublished?: () => Promise<string>;
  onForcePublishStore?: () => Promise<string>;
  onRefreshOrders?: () => Promise<number>;
  onNewProductUploaded?: (item: ItemRecord, notifyFollowers: boolean) => Promise<void> | void;
  onFollowerDeleted?: (followerId: string) => void;
  onOpenInAppPreview?: (storeSlug: string) => void;
  isGoogleOwnerSignedIn?: boolean;
  onConnectOwnerGoogle?: () => void;
  onOpenAiSalesAgent?: () => void;
  onOpenBankTransfer?: () => void;
  unreadBankTransferCount?: number;
}

type StoreSubView = 'dashboard' | 'items' | 'orders' | 'followers' | 'resellers' | 'offers';
type OrderStatusTab = 'All' | 'Open' | 'Delivered' | 'Returned' | 'Cancelled';

function getResolvedStoreConfig(biz: BusinessProfile): OnlineStoreConfig {
  const slugBase =
    biz.onlineStore?.slug ||
    biz.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 24) ||
    'mystore';
  return {
    slug: slugBase,
    storeName: biz.onlineStore?.storeName || biz.name,
    description:
      biz.onlineStore?.description ||
      'SCHOOL | BEAUTY | GIFT | TOYS | HOUSE HOLD | PLASTIC | MORE',
    address: biz.onlineStore?.address ?? biz.address ?? '',
    gstNumber: biz.onlineStore?.gstNumber || biz.appSettings?.additional?.taxNumber || '',
    phone: biz.onlineStore?.phone ?? biz.phone ?? '',
    email: biz.onlineStore?.email || '',
    logo: biz.onlineStore?.logo || '',
    storeViews: biz.onlineStore?.storeViews ?? 0,
    deliveryChargesEnabled: biz.onlineStore?.deliveryChargesEnabled ?? true,
    deliveryCharge: Math.max(0, Number(biz.onlineStore?.deliveryCharge ?? 0) || 0),
    deliveryRate500g: resolveWeightDeliveryRates({
      rate500g: biz.onlineStore?.deliveryRate500g,
    }).rate500g,
    deliveryRate1kg: resolveWeightDeliveryRates({
      rate1kg: biz.onlineStore?.deliveryRate1kg,
    }).rate1kg,
    deliveryRateExtraPerKg: resolveWeightDeliveryRates({
      rateExtraPerKg: biz.onlineStore?.deliveryRateExtraPerKg,
    }).rateExtraPerKg,
    freeDeliveryMinOrder: Math.max(0, Number(biz.onlineStore?.freeDeliveryMinOrder ?? 0) || 0),
    allowPickupNoDelivery: biz.onlineStore?.allowPickupNoDelivery ?? true,
    deliveryNote: biz.onlineStore?.deliveryNote || '',
    active: biz.onlineStore?.active !== false,
    syncServicesToStore: biz.onlineStore?.syncServicesToStore === true,
    onlineBankIds: Array.from(
      new Set([
        ...(Array.isArray(biz.onlineStore?.onlineBankIds) ? biz.onlineStore.onlineBankIds : []),
        ...(biz.banks || []).filter((bk) => bk.showOnOnlineStore).map((bk) => bk.id),
      ])
    ).filter((id) => (biz.banks || []).some((bk) => bk.id === id)),
    customWebsiteUrl: (() => {
      const normalized = normalizeWebsiteUrl(biz.onlineStore?.customWebsiteUrl);
      return /idaistores43\.onrender\.com/i.test(normalized) ? '' : normalized;
    })(),
    marketConnected: false,
  };
}

export function calculateOnlineDeliveryCharge(
  config: Pick<
    OnlineStoreConfig,
    'deliveryChargesEnabled' | 'deliveryCharge' | 'freeDeliveryMinOrder' | 'allowPickupNoDelivery'
  >,
  subtotal: number,
  deliveryType: 'delivery' | 'pickup' = 'delivery'
): number {
  if (config.deliveryChargesEnabled === false) return 0;
  if (deliveryType === 'pickup' && config.allowPickupNoDelivery !== false) return 0;
  const baseFee = Math.max(0, Number(config.deliveryCharge) || 0);
  if (baseFee <= 0 || subtotal <= 0) return 0;
  const freeMin = Math.max(0, Number(config.freeDeliveryMinOrder) || 0);
  if (freeMin > 0 && subtotal >= freeMin) return 0;
  return baseFee;
}

function getStoreItemPrice(item: ItemRecord): number {
  return typeof item.storePrice === 'number' ? item.storePrice : item.sellPrice;
}

function isStoreItemInStock(item: ItemRecord): boolean {
  if (item.storeInStockManual) return Boolean(item.storeInStock);
  return item.type === 'service' || Number(item.stock) > 0;
}

function isStoreItemVisible(item: ItemRecord): boolean {
  return item.storeVisible !== false && !item.isDraft;
}

export const OnlineStoreModule: React.FC<OnlineStoreModuleProps> = ({
  biz,
  onUpdateBiz,
  onSaveInvoice,
  onSaveSalesDocRecord,
  onSaveExpenseRecord,
  onOpenSettings,
  allowedBusinessUnits = null,
  onOpenReport,
  isOwnerCloudSynced = false,
  publishedStoreSlug,
  allBusinessesCount = 1,
  onEnsureStorePublished,
  onForcePublishStore,
  onRefreshOrders,
  onNewProductUploaded,
  onFollowerDeleted,
  onOpenInAppPreview,
  isGoogleOwnerSignedIn = false,
  onConnectOwnerGoogle,
  onOpenAiSalesAgent,
  onOpenBankTransfer,
  unreadBankTransferCount = 0,
}) => {
  const firms = useMemo(() => getBizFirms(biz), [biz]);
  const [firmFilter, setFirmFilter] = useState<string>('all');
  const [subView, setSubView] = useState<StoreSubView>('dashboard');
  const [toast, setToast] = useState<string>('');
  const [publishingStore, setPublishingStore] = useState(false);
  const [refreshingOrders, setRefreshingOrders] = useState(false);
  const [convertingOrderState, setConvertingOrderState] = useState<{
    order: OnlineStoreOrder;
    draftInv: InvoiceRecord;
  } | null>(null);

  // Store Info Modal & Delivery Charges Modal
  const [editStoreOpen, setEditStoreOpen] = useState(false);
  const [storeForm, setStoreForm] = useState<OnlineStoreConfig>(() => getResolvedStoreConfig(biz));
  const [deliveryModalOpen, setDeliveryModalOpen] = useState(false);
  const [deliveryForm, setDeliveryForm] = useState<{
    deliveryChargesEnabled: boolean;
    deliveryRate500g: string;
    deliveryRate1kg: string;
    deliveryRateExtraPerKg: string;
    freeDeliveryMinOrder: string;
    allowPickupNoDelivery: boolean;
    deliveryNote: string;
  }>(() => {
    const resolved = getResolvedStoreConfig(biz);
    return {
      deliveryChargesEnabled: resolved.deliveryChargesEnabled !== false,
      deliveryRate500g: String(resolved.deliveryRate500g ?? 300),
      deliveryRate1kg: String(resolved.deliveryRate1kg ?? 350),
      deliveryRateExtraPerKg: String(resolved.deliveryRateExtraPerKg ?? 100),
      freeDeliveryMinOrder: String(resolved.freeDeliveryMinOrder ?? 0),
      allowPickupNoDelivery: resolved.allowPickupNoDelivery !== false,
      deliveryNote: resolved.deliveryNote || '',
    };
  });
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Upload / Edit Store Product or Service Modal (matches CMS Items modal)
  const [uploadProductOpen, setUploadProductOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<'create' | 'edit'>('create');
  const [editingStoreRecord, setEditingStoreRecord] = useState<ItemRecord | null>(null);
  const [newProdType, setNewProdType] = useState<'product' | 'service'>('product');

  // Followers & Notifications state
  const [followerSearch, setFollowerSearch] = useState('');
  const [addFollowerOpen, setAddFollowerOpen] = useState(false);
  const [newFollowerName, setNewFollowerName] = useState('');
  const [newFollowerPhone, setNewFollowerPhone] = useState('');
  const [newFollowerEmail, setNewFollowerEmail] = useState('');
  const [newFollowerWhatsApp, setNewFollowerWhatsApp] = useState(true);

  // Manage Store Items state
  const [itemSearch, setItemSearch] = useState('');
  const [itemCategoryTab, setItemCategoryTab] = useState<string>('All');
  const [itemTypeFilter, setItemTypeFilter] = useState<'all' | 'product' | 'service'>('all');
  const itemRowImageInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingRowItemId, setUploadingRowItemId] = useState<string>('');

  // Manage Orders state
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusTab, setOrderStatusTab] = useState<OrderStatusTab>('All');
  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    () => (biz.onlineOrders || [])[0]?.id || ''
  );
  const [orderChargeDraft, setOrderChargeDraft] = useState<{
    orderId: string;
    value: string;
  } | null>(null);
  const [orderWeightDraft, setOrderWeightDraft] = useState<{
    orderId: string;
    value: string;
  } | null>(null);

  // Customer Storefront Preview Modal
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewSearch, setPreviewSearch] = useState('');
  const [previewCat, setPreviewCat] = useState('All');
  const [previewCart, setPreviewCart] = useState<Record<string, number>>({});
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custFirmId, setCustFirmId] = useState(() => getDefaultFirm(biz).id);
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup'>('delivery');
  const [previewPaymentMethod, setPreviewPaymentMethod] = useState<'cod' | 'bank_transfer'>('cod');
  const [previewSelectedBankId, setPreviewSelectedBankId] = useState('');
  const [previewPaymentRef, setPreviewPaymentRef] = useState('');
  const [previewPaymentSlip, setPreviewPaymentSlip] = useState('');
  const previewSlipInputRef = useRef<HTMLInputElement | null>(null);

  const store = useMemo(() => getResolvedStoreConfig(biz), [biz]);
  const liveSlug = publishedStoreSlug || store.slug;
  const websiteUrl = normalizeWebsiteUrl(store.customWebsiteUrl) || buildLiveStoreUrl(liveSlug);
  const storeUrl = buildLiveStoreUrl(liveSlug, store.customWebsiteUrl);

  const activeStoreBanks = useMemo(() => {
    const idSet = new Set(store.onlineBankIds || []);
    return (biz.banks || []).filter((bk) => bk.showOnOnlineStore || idSet.has(bk.id));
  }, [biz.banks, store.onlineBankIds]);

  // Live Customer Support Chat Inbox state (smooth animated open/close + outside-click close)
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [chatDrawerMounted, setChatDrawerMounted] = useState(false);
  const [chatDrawerClosing, setChatDrawerClosing] = useState(false);
  const chatDrawerTimerRef = useRef<number | null>(null);
  const [chatThreads, setChatThreads] = useState<StoreChatThread[]>([]);
  const [activeChatId, setActiveChatId] = useState<string>('');
  const [chatMessages, setChatMessages] = useState<StoreChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const openChatDrawerSmooth = () => {
    if (chatDrawerTimerRef.current !== null) {
      window.clearTimeout(chatDrawerTimerRef.current);
      chatDrawerTimerRef.current = null;
    }
    setChatDrawerClosing(false);
    setChatDrawerMounted(true);
    setChatDrawerOpen(true);
  };

  const closeChatDrawerSmooth = () => {
    if (!chatDrawerMounted || chatDrawerClosing) return;
    setChatDrawerOpen(false);
    setChatDrawerClosing(true);
    if (chatDrawerTimerRef.current !== null) {
      window.clearTimeout(chatDrawerTimerRef.current);
    }
    chatDrawerTimerRef.current = window.setTimeout(() => {
      setChatDrawerMounted(false);
      setChatDrawerClosing(false);
      chatDrawerTimerRef.current = null;
    }, 235);
  };

  useEffect(() => {
    return () => {
      if (chatDrawerTimerRef.current !== null) {
        window.clearTimeout(chatDrawerTimerRef.current);
      }
    };
  }, []);

  const [confirmOrderModalTarget, setConfirmOrderModalTarget] = useState<OnlineStoreOrder | null>(null);
  const [confirmOrderNote, setConfirmOrderNote] = useState('');

  const [viewingPaymentSlip, setViewingPaymentSlip] = useState<{
    orderNo: string;
    url: string;
    bankName?: string;
    paymentRef?: string;
  } | null>(null);

  useEffect(() => {
    if (!isOwnerCloudSynced || !onRefreshOrders) return;
    if (subView === 'orders' || subView === 'dashboard') {
      void onRefreshOrders().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwnerCloudSynced, publishedStoreSlug, subView, biz.id]);

  // Merge Firestore live chats + server-backed /api/store/chats so Chat button ALWAYS works
  useEffect(() => {
    let alive = true;
    const fetchServerChats = async () => {
      try {
        const res = await fetch('/api/store/chats', { credentials: 'same-origin' });
        if (!res.ok) return;
        const data = (await res.json()) as { ok?: boolean; threads?: StoreChatThread[] };
        if (!alive || !data.ok || !Array.isArray(data.threads)) return;
        setChatThreads((prev) => {
          const byId = new Map<string, StoreChatThread>();
          for (const t of prev) byId.set(t.chatId, t);
          for (const t of data.threads!) {
            const existing = byId.get(t.chatId);
            if (!existing || (t.updatedAtMs || 0) >= (existing.updatedAtMs || 0)) {
              byId.set(t.chatId, t);
            }
          }
          const merged = Array.from(byId.values()).sort(
            (a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
          );
          setActiveChatId((cur) => {
            if (cur && merged.some((t) => t.chatId === cur)) return cur;
            return merged[0]?.chatId || '';
          });
          return merged;
        });
      } catch {
        // non-blocking
      }
    };
    void fetchServerChats();
    const timer = window.setInterval(() => {
      void fetchServerChats();
    }, 4000);

    let unsub = () => {};
    if (isOwnerCloudSynced && publishedStoreSlug && auth.currentUser) {
      unsub = subscribeOwnerStoreChats(
        publishedStoreSlug,
        (threads) => {
          setChatThreads((prev) => {
            const byId = new Map<string, StoreChatThread>();
            for (const t of prev) byId.set(t.chatId, t);
            for (const t of threads) {
              const existing = byId.get(t.chatId);
              if (!existing || (t.updatedAtMs || 0) >= (existing.updatedAtMs || 0)) {
                byId.set(t.chatId, t);
              }
            }
            const merged = Array.from(byId.values()).sort(
              (a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
            );
            setActiveChatId((cur) => {
              if (cur && merged.some((t) => t.chatId === cur)) return cur;
              return merged[0]?.chatId || '';
            });
            return merged;
          });
        },
        () => {}
      );
    }
    return () => {
      alive = false;
      window.clearInterval(timer);
      unsub();
    };
  }, [isOwnerCloudSynced, publishedStoreSlug]);

  useEffect(() => {
    if (!chatDrawerOpen || !activeChatId) {
      setChatMessages([]);
      return;
    }
    let alive = true;
    const fetchMsgs = async () => {
      try {
        const res = await fetch(
          `/api/store/chats/${encodeURIComponent(activeChatId)}/messages`,
          { credentials: 'same-origin' }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          messages?: StoreChatMessage[];
          thread?: StoreChatThread | null;
        };
        if (!alive || !data.ok) return;
        if (Array.isArray(data.messages)) {
          setChatMessages((prev) => {
            const byId = new Map<string, StoreChatMessage>();
            for (const m of prev) byId.set(m.msgId, m);
            for (const m of data.messages!) byId.set(m.msgId, m);
            return Array.from(byId.values()).sort(
              (a, b) => (Date.parse(a.sentAt) || 0) - (Date.parse(b.sentAt) || 0)
            );
          });
          window.setTimeout(() => {
            chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
          }, 40);
        }
        if (data.thread && data.thread.unreadByOwner > 0) {
          void fetch(`/api/store/chats/${encodeURIComponent(activeChatId)}/read`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ role: 'owner' }),
          }).catch(() => {});
          setChatThreads((prev) =>
            prev.map((t) => (t.chatId === activeChatId ? { ...t, unreadByOwner: 0 } : t))
          );
        }
      } catch {
        // non-blocking
      }
    };
    void fetchMsgs();
    const timer = window.setInterval(() => {
      void fetchMsgs();
    }, 3000);

    let unsub = () => {};
    if (liveSlug && auth.currentUser) {
      unsub = subscribeStoreChatMessages(
        liveSlug,
        activeChatId,
        (msgs) => {
          setChatMessages((prev) => {
            const byId = new Map<string, StoreChatMessage>();
            for (const m of prev) byId.set(m.msgId, m);
            for (const m of msgs) byId.set(m.msgId, m);
            return Array.from(byId.values()).sort(
              (a, b) => (Date.parse(a.sentAt) || 0) - (Date.parse(b.sentAt) || 0)
            );
          });
          window.setTimeout(() => {
            chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
          }, 40);
        },
        () => {}
      );
      const activeThread = chatThreads.find((t) => t.chatId === activeChatId);
      if (activeThread && activeThread.unreadByOwner > 0) {
        void markStoreChatRead(liveSlug, activeChatId, 'owner').catch(() => {});
      }
    }
    return () => {
      alive = false;
      window.clearInterval(timer);
      unsub();
    };
  }, [chatDrawerOpen, liveSlug, activeChatId]);

  const unreadChatCount = useMemo(
    () => chatThreads.reduce((s, t) => s + (Number(t.unreadByOwner) || 0), 0),
    [chatThreads]
  );

  const activeChatThread = useMemo(
    () => chatThreads.find((t) => t.chatId === activeChatId) || null,
    [chatThreads, activeChatId]
  );

  const [chatUploading, setChatUploading] = useState(false);

  const sendOwnerChatPayload = async (opts: {
    text?: string;
    audioUrl?: string;
    audioDuration?: number;
    attachmentUrl?: string;
    attachmentName?: string;
    attachmentType?: string;
    attachmentSize?: number;
  }) => {
    if (!activeChatThread || chatSending) return;
    const text = (opts.text || '').trim();
    if (!text && !opts.audioUrl && !opts.attachmentUrl) return;
    setChatSending(true);
    try {
      const senderUid = auth.currentUser?.uid || 'owner';
      const payload = {
        chatId: activeChatThread.chatId,
        storeSlug: liveSlug || activeChatThread.storeSlug || 'mybusiness',
        storeName: store.storeName || biz.name || 'IDAI STORES 43',
        customerUid: activeChatThread.customerUid,
        customerName: activeChatThread.customerName,
        customerPhone: activeChatThread.customerPhone,
        customerEmail: activeChatThread.customerEmail,
        senderUid,
        senderRole: 'owner' as const,
        senderName: store.storeName || biz.name || 'Storekeeper',
        text,
        orderNo: activeChatThread.orderNo,
        ...(opts.audioUrl ? { audioUrl: opts.audioUrl, audioDuration: opts.audioDuration } : {}),
        ...(opts.attachmentUrl
          ? {
              attachmentUrl: opts.attachmentUrl,
              attachmentName: opts.attachmentName,
              attachmentType: opts.attachmentType,
              attachmentSize: opts.attachmentSize,
            }
          : {}),
      };
      const res = await fetch('/api/store/chats/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: StoreChatMessage;
        thread?: StoreChatThread;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Unable to send chat reply.');
      }
      if (data.message) {
        setChatMessages((prev) =>
          prev.some((m) => m.msgId === data.message!.msgId) ? prev : [...prev, data.message!]
        );
      }
      if (data.thread) {
        setChatThreads((prev) =>
          prev.map((t) => (t.chatId === data.thread!.chatId ? data.thread! : t))
        );
      }
      if (liveSlug && auth.currentUser?.uid) {
        void sendStoreChatMessage(payload).catch(() => {});
        void markStoreChatRead(liveSlug, activeChatThread.chatId, 'owner').catch(() => {});
      }
      if (text) setChatInput('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send chat reply.');
    } finally {
      setChatSending(false);
    }
  };

  const handleSendOwnerChat = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendOwnerChatPayload({ text: chatInput });
  };

  const handleOwnerVoiceRecorded = async (voice: RecordedVoicePayload) => {
    if (!activeChatThread) return;
    setChatUploading(true);
    try {
      const prepared = await preparePersistentVoiceNote(voice, 'owner');
      await sendOwnerChatPayload({
        audioUrl: prepared.url,
        audioDuration: prepared.durationSec,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send voice note.');
    } finally {
      setChatUploading(false);
    }
  };

  const handleOwnerFileSelected = async (file: File) => {
    if (!activeChatThread) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('File must be under 5 MB.');
      return;
    }
    setChatUploading(true);
    try {
      const uploaded = await preparePersistentChatFile(file, 'owner', store.slug || biz.id);
      await sendOwnerChatPayload({
        text: chatInput.trim(),
        attachmentUrl: uploaded.url,
        attachmentName: uploaded.filename,
        attachmentType: uploaded.mimeType,
        attachmentSize: uploaded.size,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not attach file.');
    } finally {
      setChatUploading(false);
    }
  };

  const handleOpenCustomerChat = (targetOrder?: OnlineStoreOrder) => {
    if (targetOrder) {
      const targetPhone = (targetOrder.phone || '').replace(/\D+/g, '');
      const matched = chatThreads.find(
        (t) =>
          (targetOrder.customerUid &&
            (t.customerUid === targetOrder.customerUid || t.chatId === targetOrder.customerUid)) ||
          (targetPhone && (t.customerPhone || '').replace(/\D+/g, '') === targetPhone) ||
          (targetOrder.customerName &&
            t.customerName.trim().toLowerCase() === targetOrder.customerName.trim().toLowerCase())
      );
      if (matched) {
        setActiveChatId(matched.chatId);
      }
    } else if (!activeChatId && chatThreads[0]) {
      setActiveChatId(chatThreads[0].chatId);
    }
    openChatDrawerSmooth();
  };

  const allFollowers = useMemo(
    () => (biz.onlineFollowers || []).filter((f) => f.active !== false),
    [biz.onlineFollowers]
  );
  const storeNotifications = useMemo(
    () => biz.onlineStoreNotifications || [],
    [biz.onlineStoreNotifications]
  );
  const filteredFollowers = useMemo(() => {
    const q = followerSearch.trim().toLowerCase();
    if (!q) return allFollowers;
    return allFollowers.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.phone.toLowerCase().includes(q) ||
        (f.email || '').toLowerCase().includes(q)
    );
  }, [allFollowers, followerSearch]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  const allOrders = useMemo(() => biz.onlineOrders || [], [biz.onlineOrders]);

  const firmOrders = useMemo(() => {
    if (!firmFilter || firmFilter === 'all') return allOrders;
    return allOrders.filter((o) => {
      if (o.firmId) return o.firmId === firmFilter;
      const matchedNamedFirm = firms.find(
        (f) => f.name.trim().toLowerCase() === (o.firmName || '').trim().toLowerCase()
      );
      if (matchedNamedFirm) return matchedNamedFirm.id === firmFilter;
      // Store-level online orders (tagged with storefront name) remain visible
      return true;
    });
  }, [allOrders, firmFilter, firms]);

  const firmItems = useMemo(
    () => biz.items.filter((it) => matchesFirmFilter(it, firmFilter, firms)),
    [biz.items, firmFilter, firms]
  );

  const metrics = useMemo(() => {
    const activeOrders = firmOrders.filter((o) => o.status !== 'Cancelled');
    const openOrders = firmOrders.filter((o) => o.status === 'Open');
    const deliveredOrders = firmOrders.filter((o) => o.status === 'Delivered');
    const receivedValue = activeOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const convertedValue = activeOrders
      .filter((o) => o.convertedToSale)
      .reduce((s, o) => s + (Number(o.total) || 0), 0);
    return {
      receivedValue,
      convertedValue,
      openCount: openOrders.length,
      deliveredCount: deliveredOrders.length,
      totalCount: firmOrders.length,
    };
  }, [firmOrders]);

  const getCategoryName = (catId: string): string => {
    if (!catId) return '-';
    return biz.categories.find((c) => c.id === catId)?.name || '-';
  };

  const topCategories = useMemo(() => {
    const cats = biz.categories.filter((c) => !c.parentId).map((c) => c.name);
    if (cats.length > 0) return ['All', ...cats.slice(0, 6)];
    return ['All'];
  }, [biz.categories]);

  const serviceDirectoryStats = useMemo(() => {
    const gen = biz.appSettings?.general;
    const travelSource =
      biz.travelPackages && biz.travelPackages.length > 0
        ? biz.travelPackages
        : gen?.travelButton
        ? createDefaultTravelPackages(biz.currency)
        : [];
    const travelCount = travelSource.length;
    const customServiceCount = (biz.items || []).filter(
      (it) =>
        it.type === 'service' &&
        it.storeVisible !== false &&
        !/^(printing press|pizza shop|pharmacy|restaurant)$/i.test(String(it.serviceGroup || ''))
    ).length;
    const totalServices = travelCount + customServiceCount;
    return {
      travelCount,
      customServiceCount,
      totalServices,
    };
  }, [biz.appSettings?.general, biz.currency, biz.travelPackages, biz.items]);

  const filteredStoreItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return firmItems.filter((it) => {
      if (
        /^(printing press|pizza shop|pharmacy|restaurant)$/i.test(String(it.serviceGroup || '')) ||
        /^(pizza kitchen|kitchen store)$/i.test(String(it.location || ''))
      ) {
        return false;
      }
      if (itemTypeFilter === 'product' && it.type === 'service') return false;
      if (itemTypeFilter === 'service' && it.type !== 'service') return false;
      if (itemCategoryTab !== 'All') {
        const cat = biz.categories.find((c) => c.id === it.categoryId);
        const parentCat = cat?.parentId
          ? biz.categories.find((p) => p.id === cat.parentId)
          : cat;
        const catName = parentCat?.name || cat?.name || '';
        if (catName.toUpperCase() !== itemCategoryTab.toUpperCase()) return false;
      }
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.code.toLowerCase().includes(q) ||
        (it.serviceGroup || '').toLowerCase().includes(q) ||
        getCategoryName(it.categoryId).toLowerCase().includes(q)
      );
    });
  }, [firmItems, itemTypeFilter, itemCategoryTab, itemSearch, biz.categories]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return firmOrders.filter((o) => {
      if (orderStatusTab !== 'All' && o.status !== orderStatusTab) return false;
      if (!q) return true;
      return (
        o.orderNo.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.phone.toLowerCase().includes(q) ||
        o.orderRefId.toLowerCase().includes(q)
      );
    });
  }, [firmOrders, orderStatusTab, orderSearch]);

  const selectedOrder =
    filteredOrders.find((o) => o.id === selectedOrderId) || filteredOrders[0] || null;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(websiteUrl);
      showToast('Website link copied to clipboard.');
    } catch {
      showToast(`Website URL: ${websiteUrl}`);
    }
  };

  const handleOpenEditStore = () => {
    setStoreForm(getResolvedStoreConfig(biz));
    setEditStoreOpen(true);
  };

  const handleOpenDeliverySettings = () => {
    const resolved = getResolvedStoreConfig(biz);
    setDeliveryForm({
      deliveryChargesEnabled: resolved.deliveryChargesEnabled !== false,
      deliveryRate500g: String(resolved.deliveryRate500g ?? 300),
      deliveryRate1kg: String(resolved.deliveryRate1kg ?? 350),
      deliveryRateExtraPerKg: String(resolved.deliveryRateExtraPerKg ?? 100),
      freeDeliveryMinOrder: String(resolved.freeDeliveryMinOrder ?? 0),
      allowPickupNoDelivery: resolved.allowPickupNoDelivery !== false,
      deliveryNote: resolved.deliveryNote || '',
    });
    setDeliveryModalOpen(true);
  };

  const handleSaveDeliverySettings = (e: React.FormEvent) => {
    e.preventDefault();
    const rate500g = Math.max(0, Number(deliveryForm.deliveryRate500g) || 0);
    const rate1kg = Math.max(0, Number(deliveryForm.deliveryRate1kg) || 0);
    const rateExtraPerKg = Math.max(0, Number(deliveryForm.deliveryRateExtraPerKg) || 0);
    const parsedFreeMin = Math.max(0, Number(deliveryForm.freeDeliveryMinOrder) || 0);
    onUpdateBiz((b) => ({
      ...b,
      onlineStore: {
        ...getResolvedStoreConfig(b),
        deliveryChargesEnabled: deliveryForm.deliveryChargesEnabled,
        deliveryCharge: rate500g,
        deliveryRate500g: rate500g,
        deliveryRate1kg: rate1kg,
        deliveryRateExtraPerKg: rateExtraPerKg,
        freeDeliveryMinOrder: parsedFreeMin,
        allowPickupNoDelivery: deliveryForm.allowPickupNoDelivery,
        deliveryNote: deliveryForm.deliveryNote.trim(),
      },
    }));
    setDeliveryModalOpen(false);
    showToast('Weight-based delivery rates saved.');
  };

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void uploadImageWithFallback(file, 'branding', store.slug || biz.id || 'mybusiness', 48000, 512).then(
      (res) => {
        if (!res.url) {
          showToast('Could not process logo image. Please choose a smaller PNG/JPG.');
          return;
        }
        setStoreForm((prev) => ({ ...prev, logo: res.url }));
      }
    );
    e.target.value = '';
  };

  const handleForceSaveAndPublish = async () => {
    if (publishingStore) return;
    setPublishingStore(true);
    try {
      const slug = onForcePublishStore
        ? await onForcePublishStore()
        : onEnsureStorePublished
        ? await onEnsureStorePublished()
        : liveSlug;
      showToast(`Store "${store.storeName}" (${slug || liveSlug}) saved & published live!`);
    } catch {
      showToast('Could not publish store to cloud. Check your internet connection.');
    } finally {
      setPublishingStore(false);
    }
  };

  const handleSaveStoreInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = storeForm.storeName.trim() || biz.name;
    const slug = sanitizeStoreSlug(storeForm.slug || cleanName || store.slug);
    const chosenBankIds = new Set(storeForm.onlineBankIds || []);
    onUpdateBiz((b) => ({
      ...b,
      banks: (b.banks || []).map((bk) => ({
        ...bk,
        showOnOnlineStore: chosenBankIds.has(bk.id),
      })),
      onlineStore: {
        ...storeForm,
        storeName: cleanName,
        slug,
        deliveryChargesEnabled: getResolvedStoreConfig(b).deliveryChargesEnabled,
        deliveryCharge: getResolvedStoreConfig(b).deliveryCharge,
        deliveryRate500g: getResolvedStoreConfig(b).deliveryRate500g,
        deliveryRate1kg: getResolvedStoreConfig(b).deliveryRate1kg,
        deliveryRateExtraPerKg: getResolvedStoreConfig(b).deliveryRateExtraPerKg,
        freeDeliveryMinOrder: getResolvedStoreConfig(b).freeDeliveryMinOrder,
        allowPickupNoDelivery: getResolvedStoreConfig(b).allowPickupNoDelivery,
        deliveryNote: getResolvedStoreConfig(b).deliveryNote,
        onlineBankIds: Array.from(chosenBankIds),
        customWebsiteUrl: (() => {
          const normalized = normalizeWebsiteUrl(storeForm.customWebsiteUrl);
          return /idaistores43\.onrender\.com/i.test(normalized) ? '' : normalized;
        })(),
        marketConnected: false,
      },
    }));
    setEditStoreOpen(false);
    if (onForcePublishStore) {
      setPublishingStore(true);
      try {
        await onForcePublishStore();
        showToast('Store settings & products published live to your website!');
        return;
      } catch {
        // fallback toast below
      } finally {
        setPublishingStore(false);
      }
    }
    showToast('Store details updated.');
  };

  const handleOpenUploadProduct = (initialType: 'product' | 'service' = 'product') => {
    setEditorMode('create');
    setEditingStoreRecord(null);
    setNewProdType(initialType);
    setUploadProductOpen(true);
  };

  const handleSaveStoreProductModal = async (savedItem: ItemRecord, notifyFollowers: boolean) => {
    if (editorMode === 'edit') {
      onUpdateBiz((b) => ({
        ...b,
        items: b.items.map((it) => (it.id === savedItem.id ? savedItem : it)),
      }));
      setUploadProductOpen(false);
      setEditingStoreRecord(null);
      showToast(`"${savedItem.name}" updated.`);
      return;
    }

    onUpdateBiz((b) => ({
      ...b,
      items: [savedItem, ...b.items],
    }));

    setUploadProductOpen(false);
    setEditingStoreRecord(null);
    if (onNewProductUploaded) {
      await onNewProductUploaded(savedItem, notifyFollowers);
    }
    const isService = savedItem.type === 'service';
    showToast(
      notifyFollowers && allFollowers.length > 0
        ? `${isService ? 'Service' : 'Product'} "${savedItem.name}" uploaded & ${allFollowers.length} followers notified!`
        : `${isService ? 'Service' : 'Product'} "${savedItem.name}" uploaded to Online Store.`
    );
  };

  const handleAddManualFollower = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newFollowerName.trim();
    const cleanPhone = newFollowerPhone.trim();
    if (!cleanName || cleanPhone.length < 3) {
      showToast('Enter follower name and at least 3-digit phone number.');
      return;
    }
    const follower: OnlineStoreFollower = {
      id: `fol_${uid()}`,
      name: cleanName,
      phone: cleanPhone,
      email: newFollowerEmail.trim() || undefined,
      followedAt: `${todayStr()} · ${nowTimeStr()}`,
      date: todayStr(),
      notifyWhatsApp: newFollowerWhatsApp,
      notifyBrowser: true,
      active: true,
      source: 'manual',
    };

    onUpdateBiz((b) => ({
      ...b,
      onlineFollowers: [follower, ...(b.onlineFollowers || [])],
      onlineStore: {
        ...getResolvedStoreConfig(b),
        followerCount: (b.onlineFollowers || []).filter((f) => f.active !== false).length + 1,
      },
    }));

    setAddFollowerOpen(false);
    setNewFollowerName('');
    setNewFollowerPhone('');
    setNewFollowerEmail('');
    setNewFollowerWhatsApp(true);
    showToast(`Follower "${follower.name}" added.`);

    if (isOwnerCloudSynced) {
      try {
        const targetSlug = onEnsureStorePublished
          ? await onEnsureStorePublished()
          : liveSlug;
        await createPublicStoreFollowerInCloud(targetSlug || liveSlug, follower);
      } catch {
        // non-blocking cloud sync fallback
      }
    }
  };

  const handleRemoveFollower = (followerId: string) => {
    onFollowerDeleted?.(followerId);
    onUpdateBiz((b) => {
      const remaining = (b.onlineFollowers || []).filter((f) => f.id !== followerId);
      return {
        ...b,
        onlineFollowers: remaining,
        onlineStore: {
          ...getResolvedStoreConfig(b),
          followerCount: remaining.filter((f) => f.active !== false).length,
        },
      };
    });
    if (isOwnerCloudSynced) {
      void deletePublicStoreFollowerInCloud(liveSlug, followerId).catch(() => {});
    }
    showToast('Follower removed.');
  };

  const handleOpenPreview = () => {
    onUpdateBiz((b) => {
      const cur = getResolvedStoreConfig(b);
      return {
        ...b,
        onlineStore: { ...cur, storeViews: (cur.storeViews || 0) + 1 },
      };
    });
    setPreviewOpen(true);
  };

  const toggleItemStock = (itemId: string) => {
    onUpdateBiz((b) => ({
      ...b,
      items: b.items.map((it) =>
        it.id === itemId
          ? { ...it, storeInStock: !isStoreItemInStock(it), storeInStockManual: true }
          : it
      ),
    }));
  };

  const toggleItemVisibility = (itemId: string) => {
    onUpdateBiz((b) => ({
      ...b,
      items: b.items.map((it) => {
        if (it.id !== itemId) return it;
        const nextVisible = !isStoreItemVisible(it);
        return { ...it, storeVisible: nextVisible, isDraft: !nextVisible };
      }),
    }));
  };

  const handleRowImageSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadingRowItemId) return;
    const targetId = uploadingRowItemId;
    void uploadImageWithFallback(file, 'products', store.slug || biz.id || 'mybusiness', 34000, 1080).then(
      (res) => {
        setUploadingRowItemId('');
        if (!res.url) {
          showToast('Could not process item image. Try a PNG/JPG photo.');
          return;
        }
        onUpdateBiz((b) => ({
          ...b,
          items: b.items.map((it) => (it.id === targetId ? { ...it, image: res.url } : it)),
        }));
        showToast(res.uploadedToStorage ? 'Item image uploaded to Cloud Storage.' : 'Item image updated.');
      }
    );
    e.target.value = '';
  };



  const handleAddOrderParty = (order: OnlineStoreOrder) => {
    const existing = biz.parties.find(
      (p) =>
        p.id === order.partyId ||
        p.name.trim().toLowerCase() === order.customerName.trim().toLowerCase()
    );
    if (existing) {
      onUpdateBiz((b) => ({
        ...b,
        onlineOrders: (b.onlineOrders || []).map((o) =>
          o.id === order.id ? { ...o, partyId: existing.id } : o
        ),
      }));
      showToast(`Linked existing party "${existing.name}".`);
      return;
    }

    const newPartyId = uid();
    const defaultFirm = getDefaultFirm(biz);
    onUpdateBiz((b) => ({
      ...b,
      parties: [
        ...b.parties,
        {
          id: newPartyId,
          name: order.customerName.trim().toUpperCase(),
          type: 'customer',
          phone: order.phone.trim(),
          balance: 0,
          billingAddress: order.address.trim(),
          firmId: order.firmId || defaultFirm.id,
          firmName: order.firmName || defaultFirm.name,
        },
      ],
      onlineOrders: (b.onlineOrders || []).map((o) =>
        o.id === order.id ? { ...o, partyId: newPartyId } : o
      ),
    }));
    showToast(`Customer "${order.customerName}" added to Parties.`);
  };

  const handleUpdateOrderStatus = (
    orderId: string,
    status: OnlineStoreOrder['status']
  ) => {
    const existing = allOrders.find((o) => o.id === orderId);
    const shouldRestoreStock =
      status === 'Cancelled' &&
      Boolean(existing?.stockDeducted) &&
      !existing?.convertedToSale;

    onUpdateBiz((b) => {
      const target = (b.onlineOrders || []).find((o) => o.id === orderId);
      const nextItems =
        status === 'Cancelled' && target?.stockDeducted && !target.convertedToSale
          ? applyOnlineOrderStockDelta(b.items, target, 'restore')
          : b.items;
      return {
        ...b,
        items: nextItems,
        onlineOrders: (b.onlineOrders || []).map((o) =>
          o.id === orderId
            ? {
                ...o,
                status,
                ...(status === 'Cancelled' && o.stockDeducted && !o.convertedToSale
                  ? { stockDeducted: false }
                  : {}),
              }
            : o
        ),
      };
    });
    if (existing) {
      const nextOrder: OnlineStoreOrder = {
        ...existing,
        status,
        ...(status === 'Cancelled' && existing.stockDeducted && !existing.convertedToSale
          ? { stockDeducted: false }
          : {}),
        updatedAt: Date.now(),
      };
      upsertLocalStoreOrder(nextOrder);
      void fetch(`/api/store/orders/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ status }),
      }).catch(() => {});
      if (isOwnerCloudSynced) {
        void updatePublicStoreOrderInCloud(liveSlug, nextOrder).catch(() => {});
      }
    }
    showToast(
      shouldRestoreStock
        ? 'Order cancelled & stock restored (+).'
        : `Order marked as ${status}.`
    );
  };

  const handleSetOrderConfirmed = (
    order: OnlineStoreOrder,
    confirmed: boolean,
    note = ''
  ) => {
    const confirmedAt = confirmed ? `${todayStr()} ${nowTimeStr()}` : '';
    const cleanNote = confirmed ? note.trim().slice(0, 300) : '';
    const nextOrder: OnlineStoreOrder = {
      ...order,
      orderConfirmed: confirmed,
      orderConfirmedAt: confirmedAt,
      orderConfirmedNote: cleanNote,
      updatedAt: Date.now(),
    };
    onUpdateBiz((b) => ({
      ...b,
      onlineOrders: (b.onlineOrders || []).map((o) =>
        o.id === order.id ? nextOrder : o
      ),
    }));
    upsertLocalStoreOrder(nextOrder);
    void fetch(`/api/store/orders/${encodeURIComponent(order.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        orderConfirmed: confirmed,
        orderConfirmedAt: confirmedAt,
        orderConfirmedNote: cleanNote,
      }),
    }).catch(() => {});
    if (isOwnerCloudSynced) {
      void updatePublicStoreOrderInCloud(liveSlug, nextOrder).catch(() => {});
    }
    setConfirmOrderModalTarget(null);
    setConfirmOrderNote('');
    showToast(
      confirmed
        ? `Order #${order.orderNo} confirmed as valid!`
        : `Order #${order.orderNo} confirmation removed.`
    );
  };

  const handleUpdateOrderDeliveryCharge = (order: OnlineStoreOrder, rawVal: number) => {
    const cleanCharge = Math.max(0, Number(rawVal) || 0);
    const updatedTotal = Math.max(0, order.subtotal - (Number(order.discount) || 0) + cleanCharge);
    const now = Date.now();
    const updatedOrder: OnlineStoreOrder = {
      ...order,
      otherCharges: cleanCharge,
      deliveryChargeEdited: true,
      total: updatedTotal,
      updatedAt: now,
    };
    onUpdateBiz((b) => ({
      ...b,
      onlineOrders: (b.onlineOrders || []).map((o) =>
        o.id === order.id ? updatedOrder : o
      ),
    }));
    upsertLocalStoreOrder(updatedOrder);
    void fetch(`/api/store/orders/${encodeURIComponent(order.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        otherCharges: cleanCharge,
        deliveryChargeEdited: true,
        total: updatedTotal,
      }),
    }).catch(() => {});
    if (isOwnerCloudSynced) {
      void updatePublicStoreOrderInCloud(liveSlug, updatedOrder).catch(() => {});
    }
    setOrderChargeDraft(null);
    showToast(`Delivery charges updated to ${formatCurrency(biz.currency, cleanCharge)}.`);
  };

  const handleUpdateOrderWeight = (
    order: OnlineStoreOrder,
    rawWeightKg: number,
    alsoApplySuggestedFee = false
  ) => {
    const cleanKg = Math.max(0, Math.round((Number(rawWeightKg) || 0) * 1000) / 1000);
    const suggestedFee = calculateWeightBasedDeliveryFee(cleanKg, {
      rate500g: store.deliveryRate500g,
      rate1kg: store.deliveryRate1kg,
      rateExtraPerKg: store.deliveryRateExtraPerKg,
    });
    const nextCharge = alsoApplySuggestedFee ? suggestedFee : Number(order.otherCharges) || 0;
    const updatedTotal = Math.max(0, order.subtotal - (Number(order.discount) || 0) + nextCharge);
    const now = Date.now();
    const updatedOrder: OnlineStoreOrder = {
      ...order,
      totalWeightKg: cleanKg,
      weightEdited: true,
      deliverySuggestedFee: suggestedFee,
      otherCharges: nextCharge,
      ...(alsoApplySuggestedFee ? { deliveryChargeEdited: false } : {}),
      total: updatedTotal,
      updatedAt: now,
    };
    onUpdateBiz((b) => ({
      ...b,
      onlineOrders: (b.onlineOrders || []).map((o) =>
        o.id === order.id ? updatedOrder : o
      ),
    }));
    upsertLocalStoreOrder(updatedOrder);
    void fetch(`/api/store/orders/${encodeURIComponent(order.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        totalWeightKg: cleanKg,
        weightEdited: true,
        otherCharges: nextCharge,
        total: updatedTotal,
      }),
    }).catch(() => {});
    setOrderWeightDraft(null);
    showToast(
      alsoApplySuggestedFee
        ? `Weight saved (${formatWeightKg(cleanKg)}) & delivery set to ${formatCurrency(biz.currency, nextCharge)}.`
        : `Parcel weight updated to ${formatWeightKg(cleanKg)}.`
    );
  };

  const handleRefreshOrdersClick = async () => {
    if (!onRefreshOrders || refreshingOrders) return;
    setRefreshingOrders(true);
    try {
      const added = await onRefreshOrders();
      showToast(
        added > 0
          ? `Synced ${added} new ${added === 1 ? 'order' : 'orders'} from live store.`
          : 'Orders are up to date with live store.'
      );
    } catch {
      showToast('Could not refresh orders right now.');
    } finally {
      setRefreshingOrders(false);
    }
  };

  const handleConvertOrderToSale = (order: OnlineStoreOrder) => {
    if (order.convertedToSale) return;
    const defaultFirm = getDefaultFirm(biz);
    const chosenFirm =
      firms.find((f) => f.id === order.firmId) ||
      (firmFilter !== 'all' ? firms.find((f) => f.id === firmFilter) : undefined) ||
      defaultFirm;

    const cleanPhone = (order.phone || '').replace(/\D+/g, '');
    const matchedParty =
      (order.partyId ? biz.parties.find((p) => p.id === order.partyId) : undefined) ||
      (cleanPhone.length >= 7
        ? biz.parties.find((p) => (p.phone || '').replace(/\D+/g, '').endsWith(cleanPhone.slice(-8)))
        : undefined);

    const isBankTransfer = order.paymentMethod === 'bank_transfer';
    const matchedBank = isBankTransfer
      ? (biz.banks || []).find(
          (b) =>
            (order.paymentBankId && b.id === order.paymentBankId) ||
            (order.paymentBankName &&
              b.name.trim().toLowerCase() === order.paymentBankName.trim().toLowerCase())
        )
      : undefined;
    const bankMethodLabel = isBankTransfer
      ? matchedBank?.name || order.paymentBankName || biz.banks?.[0]?.name || 'Cash'
      : 'COD';

    const invNo = getNextFormattedInvoiceNo(biz, 'sale');
    const draftInv: InvoiceRecord = {
      id: uid(),
      invNo,
      type: 'sale',
      date: todayStr(),
      time: nowTimeStr(),
      firmId: chosenFirm.id,
      firmName: chosenFirm.name,
      partyId: matchedParty?.id || order.partyId || '',
      partyName: matchedParty?.name || order.customerName,
      phone: order.phone,
      billingAddress: order.address,
      deliveryLocation: order.address,
      deliveryCompanyId: order.deliveryCompanyId,
      deliveryCompanyName: order.deliveryCompanyName,
      deliveryPaymentMode: isBankTransfer ? 'Online' : 'COD',
      payMode: 'cash',
      paymentSplits: [
        {
          id: uid(),
          method: bankMethodLabel,
          amount: order.total,
        },
      ],
      lines: order.items.map((it) => {
        const meta = biz.items.find((x) => x.id === it.itemId);
        return {
          itemId: it.itemId,
          name: it.name,
          qty: it.qty,
          unit: meta?.unit || 'PCS',
          secUnit: meta?.secUnit,
          convRate: meta?.convRate,
          price: it.price,
          taxRate: meta?.itemTaxRate || 0,
          taxType: meta?.taxMode || 'without',
          total: it.total,
        };
      }),
      subtotal: order.subtotal,
      discount: order.discount,
      additionalDiscAmt: order.discount || 0,
      tax: 0,
      shipping: order.otherCharges,
      grandTotal: order.total,
      paidAmount: isBankTransfer ? order.total : 0,
      status: isBankTransfer ? 'Paid' : 'Unpaid',
      notes: `Online Store Order #${order.orderNo}${
        isBankTransfer
          ? ` · Bank Transfer (${bankMethodLabel}${
              order.paymentRef ? ` · Ref: ${order.paymentRef}` : ''
            })`
          : ' · Cash on Delivery (COD)'
      }${
        order.couponCode
          ? ` · Coupon: ${order.couponCode}${
              order.couponDiscountPct ? ` (${order.couponDiscountPct}% OFF)` : ''
            }`
          : ''
      }${
        Number(order.totalWeightKg) > 0
          ? ` · Parcel Weight: ${formatWeightKg(order.totalWeightKg)}`
          : ''
      }${
        order.customerType === 'wholesale'
          ? ` (Wholesale Reseller${order.wholesaleId ? ` · ${order.wholesaleId}` : ''})`
          : ''
      }`,
    };

    // Open full invoice editor so user can add/edit items, extra charges, discounts or payment splits before saving
    setConvertingOrderState({ order, draftInv });
  };

  const previewVisibleItems = useMemo(() => {
    const q = previewSearch.trim().toLowerCase();
    return biz.items.filter((it) => {
      if (!isStoreItemVisible(it) || !isStoreItemInStock(it)) return false;
      if (previewCat !== 'All') {
        const cat = biz.categories.find((c) => c.id === it.categoryId);
        const parentCat = cat?.parentId
          ? biz.categories.find((p) => p.id === cat.parentId)
          : cat;
        const catName = parentCat?.name || cat?.name || '';
        if (catName.toUpperCase() !== previewCat.toUpperCase()) return false;
      }
      if (!q) return true;
      return it.name.toLowerCase().includes(q) || it.code.toLowerCase().includes(q);
    });
  }, [biz.items, biz.categories, previewCat, previewSearch]);

  const previewCartLines = useMemo(() => {
    return Object.entries(previewCart)
      .filter(([, qty]) => qty > 0)
      .map(([itemId, qty]) => {
        const item = biz.items.find((x) => x.id === itemId);
        if (!item) return null;
        const price = getStoreItemPrice(item);
        return {
          itemId: item.id,
          name: item.name,
          qty,
          price,
          total: qty * price,
          image: item.image || undefined,
          weight: item.weight,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [previewCart, biz.items]);

  const previewCartSubtotal = previewCartLines.reduce((s, l) => s + l.total, 0);
  const previewWeightSummary = useMemo(
    () =>
      calculateCartWeightSummary(
        previewCartLines.map((l) => ({ weight: l.weight, qty: l.qty })),
        {
          rate500g: store.deliveryRate500g,
          rate1kg: store.deliveryRate1kg,
          rateExtraPerKg: store.deliveryRateExtraPerKg,
        }
      ),
    [previewCartLines, store.deliveryRate500g, store.deliveryRate1kg, store.deliveryRateExtraPerKg]
  );
  const previewDeliveryCharge = (() => {
    if (store.deliveryChargesEnabled === false) return 0;
    if (deliveryType === 'pickup' && store.allowPickupNoDelivery !== false) return 0;
    if (previewCartSubtotal <= 0) return 0;
    const freeMin = Math.max(0, Number(store.freeDeliveryMinOrder) || 0);
    if (freeMin > 0 && previewCartSubtotal >= freeMin) return 0;
    if (previewWeightSummary.suggestedFee > 0) return previewWeightSummary.suggestedFee;
    return calculateOnlineDeliveryCharge(store, previewCartSubtotal, deliveryType);
  })();
  const previewGrandTotal = previewCartSubtotal + previewDeliveryCharge;

  const handlePreviewSlipUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void uploadImageWithFallback(file, 'receipts', store.slug || biz.id || 'mybusiness', 68000, 960).then(
      (res) => {
        if (!res.url) {
          showToast('Could not process payment slip image. Select a JPG/PNG photo.');
          return;
        }
        setPreviewPaymentSlip(res.url);
      }
    );
    e.target.value = '';
  };

  const handlePlaceCustomerOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (previewCartLines.length === 0 || !custName.trim() || !custPhone.trim()) return;
    if (deliveryType === 'delivery' && !custAddress.trim()) {
      showToast('Please enter a delivery address for home delivery.');
      return;
    }
    if (previewPaymentMethod === 'bank_transfer' && activeStoreBanks.length === 0) {
      showToast('Enable at least one Bank Account for Online Store first or select COD.');
      return;
    }
    const chosenBank =
      previewPaymentMethod === 'bank_transfer' && activeStoreBanks.length > 0
        ? activeStoreBanks.find((bk) => bk.id === previewSelectedBankId) || activeStoreBanks[0]
        : undefined;
    const orderNo = String(2020 + allOrders.length + 1);
    const chosenFirm = firms.find((f) => f.id === custFirmId) || getDefaultFirm(biz);
    const now = new Date();
    const placedAt = `${todayStr()} · ${now.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    const appliedDeliveryFee = previewDeliveryCharge;
    const finalTotal = previewCartSubtotal + appliedDeliveryFee;
    const newOrder: OnlineStoreOrder = {
      id: uid(),
      orderNo,
      orderRefId: `ODEONGR${Date.now().toString().slice(-10)}${orderNo}`,
      placedAt,
      date: todayStr(),
      status: 'Open',
      customerName: custName.trim(),
      address:
        deliveryType === 'pickup'
          ? custAddress.trim() || 'Counter Pickup'
          : custAddress.trim(),
      phone: custPhone.trim(),
      firmId: chosenFirm.id,
      firmName: chosenFirm.name,
      deliveryType,
      paymentMethod: previewPaymentMethod,
      ...(previewPaymentMethod === 'bank_transfer'
        ? {
            paymentBankId: chosenBank?.id,
            paymentBankName: chosenBank?.name,
            paymentBankTitle: chosenBank?.accountOwner,
            paymentBankAccountNo: chosenBank?.accountNumber,
            paymentBankIban: chosenBank?.iban,
            paymentRef: previewPaymentRef.trim() || undefined,
            paymentSlip: previewPaymentSlip || undefined,
          }
        : {}),
      items: previewCartLines,
      subtotal: previewCartSubtotal,
      discount: 0,
      otherCharges: appliedDeliveryFee,
      total: finalTotal,
      stockDeducted: true,
    };

    onUpdateBiz((b) => ({
      ...b,
      items: applyOnlineOrderStockDelta(b.items, newOrder, 'deduct'),
      onlineOrders: [newOrder, ...(b.onlineOrders || [])],
    }));

    setPreviewCart({});
    setCheckoutOpen(false);
    setPreviewOpen(false);
    setCustName('');
    setCustPhone('');
    setCustAddress('');
    setDeliveryType('delivery');
    setPreviewPaymentMethod('cod');
    setPreviewPaymentRef('');
    setPreviewPaymentSlip('');
    setSelectedOrderId(newOrder.id);
    setSubView('orders');
    showToast(`New Store Order #${orderNo} received & stock updated (-).`);
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div className="fixed top-14 right-5 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-lg flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* ==================== DASHBOARD VIEW ==================== */}
      {subView === 'dashboard' && (
        <div className="space-y-5">
          {/* Store Header Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 overflow-hidden">
            <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                {store.logo ? (
                  <img
                    src={store.logo}
                    alt={store.storeName}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Store className="w-7 h-7 text-indigo-600" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
                  {store.storeName}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 truncate max-w-2xl">
                  {store.description}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 mt-1.5">
                  <div className="flex items-center gap-1.5 min-w-0 max-w-full">
                    <a
                      href={websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={websiteUrl}
                      className="text-xs font-medium text-emerald-700 hover:underline truncate inline-flex items-center gap-1 text-left max-w-[240px] sm:max-w-sm"
                    >
                      <span className="truncate">{websiteUrl}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      title="Copy Website Link"
                      className="p-1 text-slate-400 hover:text-emerald-700 rounded cursor-pointer shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenDeliverySettings}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-md bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 cursor-pointer transition-colors"
                  >
                    <Truck className="w-3 h-3 text-indigo-600 shrink-0" />
                    <span className="truncate">
                      {store.deliveryChargesEnabled !== false && (store.deliveryCharge || 0) > 0
                        ? `Delivery: ${formatCurrency(biz.currency, store.deliveryCharge || 0)}${
                            (store.freeDeliveryMinOrder || 0) > 0
                              ? ` (Free ≥ ${formatCurrency(
                                  biz.currency,
                                  store.freeDeliveryMinOrder || 0
                                )})`
                              : ''
                          }`
                        : 'Delivery: Free (Click to set)'}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:flex lg:flex-wrap lg:items-center lg:justify-end gap-2 w-full lg:w-auto lg:max-w-[54%]">
              {firms.length > 1 && (
                <select
                  value={firmFilter}
                  onChange={(e) => setFirmFilter(e.target.value)}
                  className="col-span-2 sm:col-span-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer w-full lg:w-auto lg:max-w-[170px]"
                  title="Filter Online Store by Firm"
                >
                  <option value="all">All Firms</option>
                  {firms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={handleForceSaveAndPublish}
                disabled={publishingStore}
                className="px-3 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                title="Publish all store settings, products, and stock live to your website immediately"
              >
                {publishingStore ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                )}
                <span className="truncate">{publishingStore ? 'Publishing...' : 'Publish Live'}</span>
              </button>

              <a
                href={websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
                title={`Open ${websiteUrl}`}
              >
                <ExternalLink className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="truncate">Open Website</span>
              </a>

              <button
                type="button"
                onClick={handleOpenDeliverySettings}
                className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span className="truncate">Delivery</span>
              </button>

              <button
                type="button"
                onClick={handleOpenEditStore}
                className={`px-3 py-2 border rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeStoreBanks.length > 0
                    ? 'bg-emerald-50/70 hover:bg-emerald-100 border-emerald-200 text-emerald-900'
                    : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800'
                }`}
              >
                <Landmark className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="truncate">Banks ({activeStoreBanks.length})</span>
              </button>

              <button
                type="button"
                onClick={() => handleOpenCustomerChat()}
                className="relative px-3 py-2 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg text-xs font-bold text-emerald-900 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                title="Live chat with Online Store & Website customers"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="truncate">Chat</span>
                {unreadChatCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold bg-rose-600 text-white rounded-full font-mono-num">
                    {unreadChatCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setSubView('offers')}
                className="px-3 py-2 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg text-xs font-bold text-amber-900 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                title="Upload promotional offer posters shown on the Website Offers page"
              >
                <ImagePlus className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span className="truncate">Offers</span>
              </button>

              {onOpenAiSalesAgent && (
                <button
                  type="button"
                  onClick={onOpenAiSalesAgent}
                  className="px-3 py-2 bg-[#1c1c1a] hover:bg-[#31332d] border border-[#DDA93A]/50 rounded-lg text-xs font-bold text-[#DDA93A] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  title="View all website AI chatbot conversations"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">AI Sales Agent</span>
                </button>
              )}

              {onOpenBankTransfer && (
                <button
                  type="button"
                  onClick={onOpenBankTransfer}
                  className="relative px-3 py-2 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg text-xs font-bold text-indigo-900 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  title="Manage live bank transfer account & verify customer payment screenshots"
                >
                  <Landmark className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                  <span className="truncate">Bank Transfer</span>
                  {unreadBankTransferCount > 0 && (
                    <span className="min-w-4.5 h-4.5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center animate-pulse">
                      {unreadBankTransferCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setSubView('resellers')}
                className="px-3 py-2 bg-[#f3f7ec] hover:bg-[#e4eed4] border border-[#cbdcb0] rounded-lg text-xs font-bold text-[#3d5220] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                title="Manage Wholesale & Reseller User ID Records"
              >
                <Tag className="w-3.5 h-3.5 text-[#56742d] shrink-0" />
                <span className="truncate">Wholesale &amp; Reseller IDs</span>
              </button>

              <button
                type="button"
                onClick={handleOpenEditStore}
                className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                <span className="truncate">Store Info</span>
              </button>

              <button
                type="button"
                onClick={handleOpenPreview}
                className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                <span className="truncate">Preview</span>
              </button>
            </div>
          </div>

          {/* 5 Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
            <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-4 flex flex-col justify-between">
              <div className="w-7 h-7 rounded-md bg-emerald-100 text-emerald-700 flex items-center justify-center mb-2">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div className="text-xl font-bold text-slate-900 font-mono-num">
                {formatCurrency(biz.currency, metrics.receivedValue)}
              </div>
              <div className="text-xs font-semibold text-slate-700 mt-1">Order Value Received</div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
                Converted to Sale: {formatCurrency(biz.currency, metrics.convertedValue)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setOrderStatusTab('Open');
                setSubView('orders');
              }}
              className="text-left bg-white border border-slate-200 hover:border-indigo-300 rounded-xl p-4 flex items-center justify-between cursor-pointer transition-colors"
            >
              <div>
                <div className="text-xl font-bold text-slate-900 font-mono-num">
                  {metrics.openCount}
                </div>
                <div className="text-xs font-medium text-slate-600 mt-1">Open Orders</div>
              </div>
              <ShoppingCart className="w-10 h-10 text-slate-300 stroke-[1.5]" />
            </button>

            <button
              type="button"
              onClick={() => setSubView('followers')}
              className="text-left bg-indigo-50/60 border border-indigo-200/80 hover:border-indigo-400 rounded-xl p-4 flex flex-col justify-between cursor-pointer transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xl font-bold text-indigo-950 font-mono-num">
                    {allFollowers.length}
                  </div>
                  <div className="text-xs font-semibold text-indigo-800 mt-1">
                    Store Followers
                  </div>
                </div>
                <Users className="w-9 h-9 text-indigo-400 stroke-[1.6]" />
              </div>
              <div className="text-[11px] font-medium text-indigo-700 mt-2 font-mono-num">
                {storeNotifications.length} Product Alerts Sent
              </div>
            </button>

            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
              <div>
                <div className="text-xl font-bold text-slate-900 font-mono-num">
                  {store.storeViews}
                </div>
                <div className="text-xs font-medium text-slate-600 mt-1">Store Views</div>
              </div>
              <button
                type="button"
                onClick={handleCopyLink}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer w-fit"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Copy Store Link</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setOrderStatusTab('All');
                setSubView('orders');
              }}
              className="text-left bg-white border border-slate-200 hover:border-indigo-300 rounded-xl p-4 flex flex-col justify-between cursor-pointer transition-colors"
            >
              <div>
                <div className="text-xl font-bold text-slate-900 font-mono-num">
                  {metrics.totalCount}
                </div>
                <div className="text-xs font-medium text-slate-600 mt-1">Total Orders</div>
              </div>
              <div className="text-xs font-medium text-rose-600 mt-2 font-mono-num">
                Orders delivered: {metrics.deliveredCount}{' '}
                {metrics.deliveredCount === 1 ? 'Order' : 'Orders'}
              </div>
            </button>
          </div>

          {/* Quick Overview */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Quick Overview</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {/* Card 1: Manage Items */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
                <div className="p-4 space-y-4">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-800">
                    <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                      <Package className="w-4 h-4" />
                    </span>
                    <span>Manage Items</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <svg className="w-12 h-12 shrink-0" viewBox="0 0 36 36">
                      <circle
                        cx="18"
                        cy="18"
                        r="13"
                        fill="none"
                        stroke="#e2e8f0"
                        strokeWidth="6"
                      />
                      <circle
                        cx="18"
                        cy="18"
                        r="13"
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth="6"
                        strokeDasharray="68 82"
                        strokeDashoffset="15"
                      />
                    </svg>
                    <div>
                      <div className="text-lg font-bold text-slate-900 font-mono-num">
                        {firmItems.length}
                      </div>
                      <div className="text-xs text-slate-500">Total Items</div>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubView('items')}
                  className="w-full px-4 py-2.5 bg-blue-50/70 hover:bg-blue-100/70 border-t border-blue-100 text-xs font-semibold text-blue-700 flex items-center justify-between cursor-pointer transition-colors"
                >
                  <span>Manage Items</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Card 2: Manage Orders */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
                <div className="p-4 space-y-4">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-800">
                    <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                      <ShoppingBag className="w-4 h-4" />
                    </span>
                    <span>Manage Orders</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="flex items-end gap-1.5 h-12 px-1 shrink-0">
                      <div className="w-4 h-11 rounded-sm bg-amber-500" />
                      <div className="w-4 h-6 rounded-sm bg-emerald-600" />
                    </div>
                    <div>
                      <div className="text-lg font-bold text-slate-900 font-mono-num">
                        {metrics.totalCount}
                      </div>
                      <div className="text-xs text-slate-500 font-mono-num">
                        Open: {metrics.openCount} | Delivered: {metrics.deliveredCount}
                      </div>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubView('orders')}
                  className="w-full px-4 py-2.5 bg-emerald-50/70 hover:bg-emerald-100/70 border-t border-emerald-100 text-xs font-semibold text-emerald-700 flex items-center justify-between cursor-pointer transition-colors"
                >
                  <span>Manage Orders</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Card 3: Followers & Alerts */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
                <div className="p-4 space-y-4">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-800">
                    <span className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                      <BellRing className="w-4 h-4" />
                    </span>
                    <span>Followers &amp; Alerts</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
                      <Heart className="w-6 h-6 text-indigo-600" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-lg font-bold text-slate-900 font-mono-num">
                        {allFollowers.length}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {storeNotifications[0]
                          ? `Last Alert: ${storeNotifications[0].productName}`
                          : 'Auto-alerts on new product'}
                      </div>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubView('followers')}
                  className="w-full px-4 py-2.5 bg-indigo-50/70 hover:bg-indigo-100/70 border-t border-indigo-100 text-xs font-semibold text-indigo-700 flex items-center justify-between cursor-pointer transition-colors"
                >
                  <span>Manage Followers</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Card 4: Store Reports */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
                <div className="p-4 space-y-4">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-800">
                    <span className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                      <TrendingUp className="w-4 h-4" />
                    </span>
                    <span>Store Reports</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <svg className="w-12 h-12 shrink-0" viewBox="0 0 48 48">
                      <polyline
                        points="4,40 18,28 30,20 44,8"
                        fill="none"
                        stroke="#e11d48"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <div>
                      <div className="text-lg font-bold text-slate-900 font-mono-num">
                        {formatCurrency(biz.currency, metrics.receivedValue)}
                      </div>
                      <div className="text-xs text-slate-500">Total Revenue</div>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenReport('sales')}
                  className="w-full px-4 py-2.5 bg-rose-50/70 hover:bg-rose-100/70 border-t border-rose-100 text-xs font-semibold text-rose-700 flex items-center justify-between cursor-pointer transition-colors"
                >
                  <span>View Reports</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MANAGE STORE ITEMS VIEW ==================== */}
      {subView === 'items' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSubView('dashboard')}
                className="p-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-700 cursor-pointer"
                title="Back to Online Store"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h2 className="text-base font-bold text-slate-900">
                Manage Store Items{' '}
                <span className="text-xs font-normal text-slate-500 font-mono-num">
                  ({filteredStoreItems.length} / {biz.items.length} loaded)
                </span>
              </h2>
            </div>

            <div className="flex items-center gap-2">
              {firms.length > 1 && (
                <select
                  value={firmFilter}
                  onChange={(e) => setFirmFilter(e.target.value)}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
                >
                  <option value="all">All Firms</option>
                  {firms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => handleOpenUploadProduct('product')}
                className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Product / Service
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Search & Category Tabs Bar */}
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="Search products or services..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'product', label: 'Products' },
                      { id: 'service', label: 'Services' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setItemTypeFilter(t.id)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                        itemTypeFilter === t.id
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1 bg-slate-100/80 p-1 rounded-lg">
                {topCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setItemCategoryTab(cat)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                      itemCategoryTab === cat
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <input
              ref={itemRowImageInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleRowImageSelected}
            />

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4 text-left font-semibold w-16">Image</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Product Name</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Category</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Store Price</th>
                    <th className="py-2.5 px-4 text-center font-semibold">Stock</th>
                    <th className="py-2.5 px-4 text-center font-semibold">Visible</th>
                    <th className="py-2.5 px-4 text-center font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStoreItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        No items match this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredStoreItems.map((it) => {
                      const inStock = isStoreItemInStock(it);
                      const visible = isStoreItemVisible(it);
                      const storePrice = getStoreItemPrice(it);
                      return (
                        <tr key={it.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4">
                            <button
                              type="button"
                              onClick={() => {
                                setUploadingRowItemId(it.id);
                                itemRowImageInputRef.current?.click();
                              }}
                              title="Upload Item Image"
                              className="w-10 h-10 rounded-lg border border-slate-200 bg-slate-50 hover:border-indigo-400 flex items-center justify-center overflow-hidden cursor-pointer"
                            >
                              {it.image ? (
                                <img
                                  src={it.image}
                                  alt={it.name}
                                  className="w-full h-full object-cover"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <ImagePlus className="w-4 h-4 text-slate-400" />
                              )}
                            </button>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-bold text-slate-900">
                              {it.name}{' '}
                              <span className="font-normal text-slate-400">({it.unit})</span>
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono-num">
                              {it.type === 'service'
                                ? `Service · ${it.serviceGroup || getCategoryName(it.categoryId)}`
                                : 'Product'}
                              {it.code ? ` · ${it.code}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-slate-600">
                            {it.serviceGroup || getCategoryName(it.categoryId)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num font-bold text-slate-900">
                            {(() => {
                              const disc = it.showDiscountOnOnlineStore
                                ? computeItemDiscountedPrice(storePrice, it.discVal, it.discType)
                                : null;
                              if (disc && disc.hasDiscount) {
                                return (
                                  <div className="flex flex-col items-end leading-tight">
                                    <span className="text-emerald-700">
                                      {formatCurrency(biz.currency, disc.finalPrice)}
                                    </span>
                                    <span className="text-[10px] font-normal text-slate-400 line-through">
                                      {formatCurrency(biz.currency, disc.originalPrice)}
                                    </span>
                                    <span className="text-[10px] font-semibold text-emerald-700">
                                      {disc.discountPct}% OFF
                                    </span>
                                  </div>
                                );
                              }
                              return formatCurrency(biz.currency, storePrice);
                            })()}
                          </td>
                          <td className="py-2.5 px-4 text-center">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={inStock}
                              onClick={() => toggleItemStock(it.id)}
                              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                                inStock ? 'bg-emerald-600' : 'bg-slate-300'
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                                  inStock ? 'translate-x-4.5' : 'translate-x-1'
                                }`}
                              />
                            </button>
                          </td>
                          <td className="py-2.5 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => toggleItemVisibility(it.id)}
                              title={visible ? 'Visible in Online Store' : 'Hidden from Store'}
                              className={`p-1.5 rounded-lg cursor-pointer ${
                                visible
                                  ? 'text-indigo-600 hover:bg-indigo-50'
                                  : 'text-slate-400 hover:bg-slate-100'
                              }`}
                            >
                              {visible ? (
                                <Eye className="w-4 h-4" />
                              ) : (
                                <EyeOff className="w-4 h-4" />
                              )}
                            </button>
                          </td>
                          <td className="py-2.5 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setEditorMode('edit');
                                setEditingStoreRecord(it);
                                setNewProdType(it.type === 'service' ? 'service' : 'product');
                                setUploadProductOpen(true);
                              }}
                              title="Edit Store Item"
                              className="p-1.5 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MANAGE ORDERS VIEW ==================== */}
      {subView === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSubView('dashboard')}
                className="p-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-700 cursor-pointer"
                title="Back to Online Store"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h2 className="text-base font-bold text-slate-900">Manage Orders</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {firms.length > 1 && (
                <select
                  value={firmFilter}
                  onChange={(e) => setFirmFilter(e.target.value)}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
                >
                  <option value="all">All Firms</option>
                  {firms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              )}
              {isOwnerCloudSynced && onRefreshOrders && (
                <button
                  type="button"
                  onClick={() => void handleRefreshOrdersClick()}
                  disabled={refreshingOrders}
                  className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  title="Fetch latest customer & reseller orders from cloud store"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-indigo-600 ${refreshingOrders ? 'animate-spin' : ''}`} />
                  <span>{refreshingOrders ? 'Syncing...' : 'Refresh Orders'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleOpenCustomerChat()}
                className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                <span>Customer Chat</span>
                {unreadChatCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold bg-rose-600 text-white rounded-full font-mono-num">
                    {unreadChatCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={handleOpenPreview}
                className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> New Customer Order
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[330px_1fr] gap-4 items-start">
            {/* Left Orders List */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-3 border-b border-slate-200 space-y-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search Order"
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg overflow-x-auto">
                  {(['All', 'Open', 'Delivered', 'Returned', 'Cancelled'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setOrderStatusTab(tab)}
                      className={`flex-1 px-1.5 py-1.5 text-[11px] font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                        orderStatusTab === tab
                          ? 'bg-indigo-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab === 'Open' ? 'Active' : tab === 'Returned' ? 'Return' : tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
                {filteredOrders.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-400">
                    No orders found. Place an order from Store Preview to see it here.
                  </div>
                ) : (
                  filteredOrders.map((ord) => {
                    const isSelected = selectedOrder?.id === ord.id;
                    return (
                      <button
                        key={ord.id}
                        type="button"
                        onClick={() => setSelectedOrderId(ord.id)}
                        className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                          isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-bold text-slate-900 font-mono-num">
                              Order #{ord.orderNo}
                            </span>
                            <span
                              className={`text-[10px] font-bold uppercase ${
                                ord.status === 'Delivered'
                                  ? 'text-emerald-700'
                                  : ord.status === 'Cancelled'
                                    ? 'text-rose-600'
                                    : ord.status === 'Returned'
                                      ? 'text-purple-700'
                                      : ord.convertedToSale
                                        ? 'text-indigo-700'
                                        : 'text-amber-700'
                              }`}
                            >
                              {ord.status === 'Open'
                                ? ord.convertedToSale
                                  ? 'Active'
                                  : 'Pending'
                                : ord.status === 'Returned'
                                  ? 'Return'
                                  : ord.status}
                            </span>
                            {ord.orderConfirmed ? (
                              <span
                                className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-bold uppercase shrink-0"
                                title="Order confirmed by owner"
                              >
                                Confirmed
                              </span>
                            ) : ord.status !== 'Cancelled' ? (
                              <span
                                className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold uppercase shrink-0"
                                title="Pending owner confirmation"
                              >
                                Unconfirmed
                              </span>
                            ) : null}
                          </div>
                          <span className="text-[11px] text-slate-400 font-mono-num shrink-0">
                            {ord.placedAt}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1.5">
                          <div className="text-xs font-medium text-slate-700 truncate">
                            {ord.customerName}
                            <span className="block text-[11px] text-slate-400 font-mono-num">
                              {ord.items.length} {ord.items.length === 1 ? 'Item' : 'Items'}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-slate-900 font-mono-num shrink-0">
                            {formatCurrency(biz.currency, ord.total)}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Selected Order Details */}
            {!selectedOrder ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-slate-400 text-xs">
                Select an order from the left panel to view details and process it.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500 font-mono-num">
                        Order placed on {selectedOrder.placedAt}
                      </div>
                      <div className="flex items-center gap-3 mt-1">
                        <h3 className="text-lg font-bold text-slate-900 font-mono-num">
                          Order #{selectedOrder.orderNo}
                        </h3>
                        <span
                          className={`text-xs font-bold uppercase ${
                            selectedOrder.status === 'Delivered'
                              ? 'text-emerald-700'
                              : selectedOrder.status === 'Cancelled'
                                ? 'text-rose-600'
                                : selectedOrder.status === 'Returned'
                                  ? 'text-purple-700'
                                  : selectedOrder.convertedToSale
                                    ? 'text-indigo-700'
                                    : 'text-amber-700'
                          }`}
                        >
                          {selectedOrder.status === 'Open'
                            ? selectedOrder.convertedToSale
                              ? 'Active'
                              : 'Pending'
                            : selectedOrder.status === 'Returned'
                              ? 'Return'
                              : selectedOrder.status}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          {selectedOrder.deliveryType === 'pickup'
                            ? 'Counter Pickup'
                            : 'Home Delivery'}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                            selectedOrder.paymentMethod === 'bank_transfer'
                              ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {selectedOrder.paymentMethod === 'bank_transfer'
                            ? `Bank Transfer${
                                selectedOrder.paymentBankName
                                  ? ` · ${selectedOrder.paymentBankName}`
                                  : ''
                              }`
                            : 'COD (Cash on Delivery)'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono-num mt-0.5 flex flex-wrap items-center gap-2">
                        <span>Order ID: {selectedOrder.orderRefId}</span>
                        {selectedOrder.convertedInvNo && (
                          <span>· Invoice #{selectedOrder.convertedInvNo}</span>
                        )}
                        {selectedOrder.convertedToSale ? (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-sans font-semibold text-[10px]">
                            Stock Invoiced (-)
                          </span>
                        ) : selectedOrder.status === 'Cancelled' ? (
                          <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-sans font-semibold text-[10px]">
                            Stock Restored (+)
                          </span>
                        ) : selectedOrder.stockDeducted ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-sans font-semibold text-[10px]">
                            Stock Deducted (-)
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedOrder.status !== 'Cancelled' && (
                        selectedOrder.orderConfirmed ? (
                          <button
                            type="button"
                            onClick={() => handleSetOrderConfirmed(selectedOrder, false)}
                            title="Click to undo order confirmation"
                            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Order Confirmed</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmOrderModalTarget(selectedOrder);
                              setConfirmOrderNote('');
                            }}
                            className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Confirm Order</span>
                          </button>
                        )
                      )}
                      {!selectedOrder.convertedToSale &&
                        selectedOrder.status !== 'Cancelled' && (
                          <button
                            type="button"
                            onClick={() => handleConvertOrderToSale(selectedOrder)}
                            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Convert to Sale Invoice
                          </button>
                        )}
                      {(selectedOrder.status === 'Open' || selectedOrder.status === 'Delivered') && (
                        <>
                          {selectedOrder.status === 'Open' && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateOrderStatus(selectedOrder.id, 'Delivered')
                              }
                              className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold rounded-lg cursor-pointer"
                            >
                              Mark Delivered
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateOrderStatus(selectedOrder.id, 'Returned')
                            }
                            className="px-3 py-2 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Mark Return
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateOrderStatus(selectedOrder.id, 'Cancelled')
                            }
                            className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Cancel Order
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {selectedOrder.orderConfirmed && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-900">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Valid order confirmed
                        {selectedOrder.orderConfirmedAt ? ` on ${selectedOrder.orderConfirmedAt}` : ''}
                        {selectedOrder.orderConfirmedNote ? ` — "${selectedOrder.orderConfirmedNote}"` : ''}
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-100 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-400 font-semibold uppercase">Name</div>
                      <div className="mt-1 flex items-center gap-1.5 font-semibold text-slate-900">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        <span>{selectedOrder.customerName}</span>
                      </div>
                      {selectedOrder.customerEmail && (
                        <div className="text-[11px] text-slate-500 font-mono-num mt-0.5 truncate">
                          {selectedOrder.customerEmail}
                        </div>
                      )}
                      {selectedOrder.customerType === 'wholesale' && (
                        <div className="text-[11px] font-bold text-indigo-700 font-mono-num mt-0.5">
                          Wholesale Reseller
                          {selectedOrder.wholesaleId ? ` · ${selectedOrder.wholesaleId}` : ''}
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400 font-semibold uppercase">
                        Address
                      </div>
                      <div className="mt-1 flex items-start gap-1.5 text-slate-700 leading-relaxed">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span>{selectedOrder.address || '—'}</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400 font-semibold uppercase">
                        Contact No
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-slate-800 font-mono-num">
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        <span>{selectedOrder.phone || '—'}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenCustomerChat(selectedOrder)}
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>Live Chat with Customer</span>
                      </button>
                    </div>
                  </div>

                  {selectedOrder.paymentMethod === 'bank_transfer' && (
                    <div className="mt-3 rounded-lg bg-indigo-50/70 border border-indigo-200 px-3.5 py-2.5 text-xs text-indigo-950 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="font-bold flex items-center gap-1.5 text-indigo-900">
                            <Landmark className="w-3.5 h-3.5 text-indigo-600" />
                            <span>
                              Bank Transfer Selected:{' '}
                              {selectedOrder.paymentBankName || 'Store Bank Account'}
                            </span>
                          </div>
                          <div className="text-[11px] text-indigo-800 font-mono-num flex flex-wrap gap-x-3">
                            {selectedOrder.paymentBankTitle && (
                              <span>Title: {selectedOrder.paymentBankTitle}</span>
                            )}
                            {selectedOrder.paymentBankAccountNo && (
                              <span>A/C: {selectedOrder.paymentBankAccountNo}</span>
                            )}
                            {selectedOrder.paymentBankIban && (
                              <span>IBAN: {selectedOrder.paymentBankIban}</span>
                            )}
                          </div>
                        </div>
                        {selectedOrder.paymentRef && (
                          <div className="px-2.5 py-1 rounded bg-white border border-indigo-200 text-[11px] font-mono-num font-bold text-indigo-900">
                            Txn Ref: {selectedOrder.paymentRef}
                          </div>
                        )}
                      </div>

                      {selectedOrder.paymentSlip && (
                        <div className="pt-2 border-t border-indigo-200/70 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={selectedOrder.paymentSlip}
                              alt={`Order #${selectedOrder.orderNo} payment slip`}
                              className="w-12 h-12 rounded-lg border border-indigo-200 object-cover bg-white shrink-0"
                            />
                            <div>
                              <div className="font-bold text-indigo-950">
                                Customer Payment Slip Attached
                              </div>
                              <div className="text-[11px] text-indigo-700">
                                Verify bank transfer receipt before confirming order
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setViewingPaymentSlip({
                                orderNo: selectedOrder.orderNo,
                                url: selectedOrder.paymentSlip || '',
                                bankName: selectedOrder.paymentBankName,
                                paymentRef: selectedOrder.paymentRef,
                              })
                            }
                            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View Slip</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => handleAddOrderParty(selectedOrder)}
                      className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5 text-slate-600" />
                      <span>
                        {selectedOrder.partyId ? 'Party Linked' : '+ Add Party'}
                      </span>
                    </button>

                    {(biz.deliveryCompanies || []).length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 text-slate-500 font-semibold">
                          <Truck className="w-3.5 h-3.5 text-slate-400" />
                          <span>Delivery Partner:</span>
                        </span>
                        <select
                          value={selectedOrder.deliveryCompanyId || ''}
                          onChange={(e) => {
                            const companyId = e.target.value;
                            const chosen = (biz.deliveryCompanies || []).find(
                              (c) => c.id === companyId
                            );
                            onUpdateBiz((b) => ({
                              ...b,
                              onlineOrders: (b.onlineOrders || []).map((o) =>
                                o.id === selectedOrder.id
                                  ? {
                                      ...o,
                                      deliveryCompanyId: companyId || undefined,
                                      deliveryCompanyName: chosen?.companyName || undefined,
                                    }
                                  : o
                              ),
                            }));
                            if (chosen) {
                              showToast(`Assigned ${chosen.companyName} to order.`);
                            }
                          }}
                          className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 cursor-pointer"
                        >
                          <option value="">Select Delivery Company</option>
                          {(biz.deliveryCompanies || [])
                            .filter((c) => c.active !== false || c.id === selectedOrder.deliveryCompanyId)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.companyName} ({formatCurrency(biz.currency, c.serviceRate)})
                              </option>
                            ))}
                        </select>
                        {(() => {
                          const assigned = (biz.deliveryCompanies || []).find(
                            (c) => c.id === selectedOrder.deliveryCompanyId
                          );
                          if (!assigned?.trackingUrl) return null;
                          const href = /^https?:\/\//i.test(assigned.trackingUrl)
                            ? assigned.trackingUrl
                            : `https://${assigned.trackingUrl}`;
                          return (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-semibold hover:underline"
                            >
                              <span>Track</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                </div>

                {/* Order Summary + Price Details */}
                <div className="grid grid-cols-1 xl:grid-cols-[1.35fr_1fr] gap-4 items-start">
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-slate-900">Order Summary</h4>
                      <span className="text-xs text-slate-500 font-mono-num">
                        {selectedOrder.items.length}{' '}
                        {selectedOrder.items.length === 1 ? 'Item' : 'Items'}
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {selectedOrder.items.map((line, i) => {
                        const meta = biz.items.find((x) => x.id === line.itemId);
                        const thumb = line.image || meta?.image || '';
                        return (
                          <div
                            key={`${line.itemId}-${i}`}
                            className="py-3 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                                {thumb ? (
                                  <img
                                    src={thumb}
                                    alt={line.name}
                                    className="w-full h-full object-cover"
                                    referrerPolicy="no-referrer"
                                  />
                                ) : (
                                  <Package className="w-4 h-4 text-slate-400" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 truncate">{line.name}</div>
                                <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                                  {line.qty} × {formatCurrency(biz.currency, line.price)}
                                </div>
                              </div>
                            </div>
                            <span className="font-bold text-slate-900 font-mono-num shrink-0">
                              {formatCurrency(biz.currency, line.total)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
                    <h4 className="text-sm font-bold text-slate-900">Price Details</h4>
                    <div className="space-y-2.5 text-slate-600">
                      <div className="flex justify-between">
                        <span>Sub Total</span>
                        <span className="font-mono-num font-semibold text-slate-900">
                          {formatCurrency(biz.currency, selectedOrder.subtotal)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>
                          Discounts
                          {selectedOrder.couponCode ? (
                            <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-[#6B8E3D]/15 text-[#4e6a29] text-[10px] font-bold">
                              {selectedOrder.couponCode}
                              {selectedOrder.couponDiscountPct
                                ? ` · ${selectedOrder.couponDiscountPct}%`
                                : ''}
                            </span>
                          ) : null}
                        </span>
                        <span className="font-mono-num text-rose-600">
                          - {formatCurrency(biz.currency, selectedOrder.discount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm">Parcel Weight (kg)</span>
                        {!selectedOrder.convertedToSale && selectedOrder.status !== 'Cancelled' ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min="0"
                              step="0.1"
                              value={
                                orderWeightDraft?.orderId === selectedOrder.id
                                  ? orderWeightDraft.value
                                  : String(selectedOrder.totalWeightKg ?? 0)
                              }
                              onChange={(e) =>
                                setOrderWeightDraft({
                                  orderId: selectedOrder.id,
                                  value: e.target.value,
                                })
                              }
                              className="w-20 px-2 py-1 text-right border border-slate-300 rounded-md font-mono-num font-semibold text-slate-900 focus:outline-none focus:border-[#6B8E3D]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const rawKg =
                                  orderWeightDraft?.orderId === selectedOrder.id
                                    ? Number(orderWeightDraft.value)
                                    : Number(selectedOrder.totalWeightKg) || 0;
                                handleUpdateOrderWeight(selectedOrder, rawKg, false);
                              }}
                              className="px-2 py-1 bg-[#6B8E3D] hover:bg-[#5B7A31] text-white text-xs font-semibold rounded-md cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono-num font-semibold text-slate-900">
                            {formatWeightKg(selectedOrder.totalWeightKg)}
                          </span>
                        )}
                      </div>
                      {!selectedOrder.convertedToSale &&
                        selectedOrder.status !== 'Cancelled' &&
                        (() => {
                          const draftKg =
                            orderWeightDraft?.orderId === selectedOrder.id
                              ? Number(orderWeightDraft.value)
                              : Number(selectedOrder.totalWeightKg) || 0;
                          if (!(draftKg > 0)) return null;
                          const suggested = calculateWeightBasedDeliveryFee(draftKg, {
                            rate500g: store.deliveryRate500g,
                            rate1kg: store.deliveryRate1kg,
                            rateExtraPerKg: store.deliveryRateExtraPerKg,
                          });
                          return (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => handleUpdateOrderWeight(selectedOrder, draftKg, true)}
                                className="text-[11px] font-semibold text-[#5B7A31] hover:underline cursor-pointer"
                              >
                                Apply approx rate for {formatWeightKg(draftKg)} (
                                {formatCurrency(biz.currency, suggested)})
                              </button>
                            </div>
                          );
                        })()}
                      <div className="flex items-center justify-between gap-2">
                        <span>Delivery Charges</span>
                        {!selectedOrder.convertedToSale && selectedOrder.status !== 'Cancelled' ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={
                                orderChargeDraft?.orderId === selectedOrder.id
                                  ? orderChargeDraft.value
                                  : String(selectedOrder.otherCharges ?? 0)
                              }
                              onChange={(e) =>
                                setOrderChargeDraft({
                                  orderId: selectedOrder.id,
                                  value: e.target.value,
                                })
                              }
                              className="w-24 px-2 py-1 text-right border border-slate-300 rounded-md font-mono-num font-semibold text-slate-900 focus:outline-none focus:border-indigo-500"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const raw =
                                  orderChargeDraft?.orderId === selectedOrder.id
                                    ? Number(orderChargeDraft.value)
                                    : selectedOrder.otherCharges;
                                handleUpdateOrderDeliveryCharge(selectedOrder, raw);
                              }}
                              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-md cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono-num font-semibold text-slate-900">
                            {formatCurrency(biz.currency, selectedOrder.otherCharges)}
                          </span>
                        )}
                      </div>
                      {!selectedOrder.convertedToSale &&
                        selectedOrder.status !== 'Cancelled' &&
                        (() => {
                          const partner = (biz.deliveryCompanies || []).find(
                            (c) => c.id === selectedOrder.deliveryCompanyId
                          );
                          if (!partner || !(partner.serviceRate > 0)) return null;
                          return (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateOrderDeliveryCharge(
                                    selectedOrder,
                                    partner.serviceRate
                                  )
                                }
                                className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                              >
                                Apply {partner.companyName} Rate (
                                {formatCurrency(biz.currency, partner.serviceRate)})
                              </button>
                            </div>
                          );
                        })()}
                    </div>
                    <div className="pt-3 border-t border-slate-200 flex justify-between items-center text-sm font-bold text-slate-900">
                      <span>Total</span>
                      <span className="font-mono-num">
                        {formatCurrency(biz.currency, selectedOrder.total)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== UPDATE STORE MODAL ==================== */}
      {editStoreOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveStoreInfo}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Update Store</h3>
              <button
                type="button"
                onClick={() => setEditStoreOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 grid grid-cols-1 md:grid-cols-[1.6fr_1fr] gap-6 items-start max-h-[76vh] overflow-y-auto">
              <div className="space-y-3.5 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Business Name</label>
                  <input
                    type="text"
                    required
                    value={storeForm.storeName}
                    onChange={(e) => setStoreForm((f) => ({ ...f, storeName: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Custom Website URL
                  </label>
                  <input
                    type="text"
                    value={storeForm.customWebsiteUrl || ''}
                    onChange={(e) =>
                      setStoreForm((f) => ({
                        ...f,
                        customWebsiteUrl: e.target.value,
                      }))
                    }
                    placeholder="Leave blank for built-in IDAI STORES 43 website"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-emerald-600"
                  />
                  <div className="text-[11px] text-slate-500 mt-1">
                    Leave empty to use your built-in IDAI STORES 43 Online Store automatically.
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Live Store URL Link Slug
                  </label>
                  <input
                    type="text"
                    required
                    value={storeForm.slug}
                    onChange={(e) =>
                      setStoreForm((f) => ({
                        ...f,
                        slug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''),
                      }))
                    }
                    placeholder="mybusiness"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
                  />
                  <div className="text-[11px] text-emerald-700 mt-1 truncate">
                    Synced Storefront:{' '}
                    {buildLiveStoreUrl(
                      storeForm.slug || storeForm.storeName,
                      storeForm.customWebsiteUrl
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-900">
                      External /shop Website Sync
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const slug = sanitizeStoreSlug(storeForm.slug || storeForm.storeName || store.slug);
                        const projId = firebaseConfig.projectId;
                        const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
                        const snippet = [
                          `<!-- MBS Accounts Live /shop Sync -->`,
                          `<div id="mbs-shop-products" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px;"></div>`,
                          `<script>`,
                          `(async function(){`,
                          `  const PROJECT_ID = ${JSON.stringify(projId)};`,
                          `  const DATABASE_ID = ${JSON.stringify(dbId)};`,
                          `  const STORE_SLUG = ${JSON.stringify(slug)};`,
                          `  const queryUrl = "https://firestore.googleapis.com/v1/projects/" + PROJECT_ID + "/databases/" + encodeURIComponent(DATABASE_ID) + "/documents/publicStores/" + encodeURIComponent(STORE_SLUG) + ":runQuery";`,
                          `  const res = await fetch(queryUrl, {`,
                          `    method: "POST",`,
                          `    headers: { "Content-Type": "application/json" },`,
                          `    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "items" }], where: { fieldFilter: { field: { fieldPath: "visible" }, op: "EQUAL", value: { booleanValue: true } } }, limit: 200 } })`,
                          `  });`,
                          `  const rows = await res.json();`,
                          `  const el = document.getElementById("mbs-shop-products");`,
                          `  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;","'":"&#39;" }[c]));`,
                          `  el.innerHTML = (Array.isArray(rows) ? rows : []).filter((r) => r.document && r.document.fields).map((r) => {`,
                          `    const f = r.document.fields;`,
                          `    const name = f.name?.stringValue || "";`,
                          `    const price = Number(f.price?.doubleValue ?? f.price?.integerValue ?? 0);`,
                          `    const img = f.image?.stringValue || "";`,
                          `    const desc = f.showDescriptionOnOnlineStore?.booleanValue ? (f.description?.stringValue || "") : "";`,
                          `    const inStock = Boolean(f.inStock?.booleanValue);`,
                          `    const stockQty = Number(f.stockQty?.doubleValue ?? f.stockQty?.integerValue ?? 0);`,
                          `    return '<div style="border:1px solid #e2e8f0;border-radius:12px;padding:12px;background:#fff">' +`,
                          `      (img ? '<img src="' + esc(img) + '" style="width:100%;height:150px;object-fit:cover;border-radius:8px;margin-bottom:8px;" />' : '') +`,
                          `      '<div style="font-weight:700;font-size:14px">' + esc(name) + '</div>' +`,
                          `      (desc ? '<div style="font-size:12px;color:#64748b;margin-top:4px">' + esc(desc) + '</div>' : '') +`,
                          `      '<div style="margin-top:8px;display:flex;justify-content:space-between;align-items:center">' +`,
                          `        '<strong style="color:#047857">' + esc(${JSON.stringify(biz.currency || 'PKR')}) + ' ' + price.toLocaleString() + '</strong>' +`,
                          `        '<span style="font-size:11px;color:' + (inStock ? '#059669' : '#b45309') + '">' + (inStock ? ('In Stock: ' + stockQty) : 'Pre-Order') + '</span>' +`,
                          `      '</div></div>';`,
                          `  }).join("");`,
                          `})();`,
                          `</script>`,
                        ].join('\n');
                        void navigator.clipboard?.writeText(snippet);
                        showToast('Live /shop embed snippet copied!');
                      }}
                      className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copy /shop Code</span>
                    </button>
                  </div>
                  <div className="text-[11px] text-emerald-800 space-y-0.5 font-mono-num">
                    <div>Store Slug: {sanitizeStoreSlug(storeForm.slug || storeForm.storeName || store.slug)}</div>
                    <div className="truncate">Database: {firebaseConfig.firestoreDatabaseId}</div>
                    <div>Project: {firebaseConfig.projectId}</div>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Business Description
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={storeForm.description}
                    onChange={(e) => setStoreForm((f) => ({ ...f, description: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                  <div className="text-right text-[11px] text-slate-400 mt-0.5 font-mono-num">
                    {storeForm.description.length}/160
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Business Address
                  </label>
                  <input
                    type="text"
                    value={storeForm.address}
                    onChange={(e) => setStoreForm((f) => ({ ...f, address: e.target.value }))}
                    placeholder="Enter shop / warehouse address"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    GST Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={storeForm.gstNumber || ''}
                    onChange={(e) => setStoreForm((f) => ({ ...f, gstNumber: e.target.value }))}
                    placeholder="Enter GST Number"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Contact Number</label>
                  <input
                    type="text"
                    maxLength={30}
                    value={storeForm.phone}
                    onChange={(e) => setStoreForm((f) => ({ ...f, phone: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
                  />
                  <div className="text-right text-[11px] text-slate-400 mt-0.5 font-mono-num">
                    {storeForm.phone.length}/30
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email ID</label>
                  <input
                    type="email"
                    value={storeForm.email}
                    onChange={(e) => setStoreForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="store@email.com"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="pt-3 mt-2 border-t border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                        <Store className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Store Live on Website</span>
                      </span>
                      <div className="text-[11px] text-slate-500">
                        Sync products, prices &amp; stock to your live website storefront
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={storeForm.active !== false}
                      onClick={() =>
                        setStoreForm((f) => ({
                          ...f,
                          active: f.active === false,
                        }))
                      }
                      className={`relative inline-flex h-5 w-9 items-center rounded-full cursor-pointer ${
                        storeForm.active !== false ? 'bg-emerald-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                          storeForm.active !== false ? 'translate-x-4.5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Bank Accounts Shown on Online Checkout */}
                  <div className="pt-3 mt-2 border-t border-slate-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                          <Landmark className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Online Order Bank Accounts (Bank Transfer)</span>
                        </span>
                        <div className="text-[11px] text-slate-500">
                          Select which bank account(s) customers see with full details when ordering online.
                        </div>
                      </div>
                      <span className="text-[11px] font-bold font-mono-num text-emerald-700">
                        {(storeForm.onlineBankIds || []).length} Selected
                      </span>
                    </div>

                    {(biz.banks || []).length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-[11px] text-slate-500">
                        No bank accounts found yet. Add a bank account under{' '}
                        <strong>Cash &amp; Bank</strong> first, then select it here for Online Store Bank Transfer.
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                        {(biz.banks || []).map((bank) => {
                          const checked = (storeForm.onlineBankIds || []).includes(bank.id);
                          return (
                            <label
                              key={bank.id}
                              className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-emerald-50/70 border-emerald-300'
                                  : 'bg-white border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setStoreForm((f) => {
                                    const cur = new Set(f.onlineBankIds || []);
                                    if (cur.has(bank.id)) cur.delete(bank.id);
                                    else cur.add(bank.id);
                                    return { ...f, onlineBankIds: Array.from(cur) };
                                  })
                                }
                                className="mt-0.5 rounded border-slate-300 text-emerald-600"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="font-bold text-slate-900 flex items-center justify-between gap-2">
                                  <span className="truncate">{bank.name}</span>
                                  {bank.qrUrl && (
                                    <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                                      QR Attached
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-600 font-mono-num truncate">
                                  {bank.accountOwner ? `${bank.accountOwner} · ` : ''}
                                  {bank.accountNumber || 'No Account #'}
                                  {bank.iban ? ` · IBAN: ${bank.iban}` : ''}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center pt-4">
                <div className="relative">
                  <div className="w-28 h-28 rounded-full border-2 border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
                    {storeForm.logo ? (
                      <img
                        src={storeForm.logo}
                        alt="Store Logo"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <Store className="w-10 h-10 text-indigo-600" />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    title="Upload Store Logo"
                    className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-white border border-slate-200 shadow flex items-center justify-center text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleLogoFileChange}
                />

                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="mt-3 text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  Edit Logo
                </button>
                {storeForm.logo && (
                  <button
                    type="button"
                    onClick={() => setStoreForm((f) => ({ ...f, logo: '' }))}
                    className="mt-1 text-[11px] text-rose-600 hover:underline cursor-pointer"
                  >
                    Remove Logo
                  </button>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditStoreOpen(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700 cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={publishingStore}
                className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg cursor-pointer inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{publishingStore ? 'Publishing...' : 'Save & Publish Live'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== DELIVERY CHARGES SETTINGS MODAL ==================== */}
      {deliveryModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveDeliverySettings}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Weight-Based Delivery Rates
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeliveryModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              <div className="flex items-center justify-between py-1">
                <div>
                  <div className="font-semibold text-slate-800">Enable Delivery Charges</div>
                  <div className="text-[11px] text-slate-500">
                    Auto-calculate delivery fee by product weight and add to customer total bill
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={deliveryForm.deliveryChargesEnabled}
                  onClick={() =>
                    setDeliveryForm((f) => ({
                      ...f,
                      deliveryChargesEnabled: !f.deliveryChargesEnabled,
                    }))
                  }
                  className={`relative inline-flex h-5 w-9 items-center rounded-full cursor-pointer ${
                    deliveryForm.deliveryChargesEnabled ? 'bg-indigo-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                      deliveryForm.deliveryChargesEnabled ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    0.500 gm (up to 0.5 kg) Rate ({biz.currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    disabled={!deliveryForm.deliveryChargesEnabled}
                    value={deliveryForm.deliveryRate500g}
                    onChange={(e) =>
                      setDeliveryForm((f) => ({ ...f, deliveryRate500g: e.target.value }))
                    }
                    placeholder="e.g. 300"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num disabled:bg-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    1 kg (0.501 – 1 kg) Rate ({biz.currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    disabled={!deliveryForm.deliveryChargesEnabled}
                    value={deliveryForm.deliveryRate1kg}
                    onChange={(e) =>
                      setDeliveryForm((f) => ({ ...f, deliveryRate1kg: e.target.value }))
                    }
                    placeholder="e.g. 350"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num disabled:bg-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Each Extra 1 kg (above 1 kg) ({biz.currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    disabled={!deliveryForm.deliveryChargesEnabled}
                    value={deliveryForm.deliveryRateExtraPerKg}
                    onChange={(e) =>
                      setDeliveryForm((f) => ({ ...f, deliveryRateExtraPerKg: e.target.value }))
                    }
                    placeholder="e.g. 100"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num disabled:bg-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                  <div className="text-[11px] text-slate-400 mt-1">
                    Added for every extra 1 kg above 1 kg.
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Free Delivery Minimum Order ({biz.currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    disabled={!deliveryForm.deliveryChargesEnabled}
                    value={deliveryForm.freeDeliveryMinOrder}
                    onChange={(e) =>
                      setDeliveryForm((f) => ({ ...f, freeDeliveryMinOrder: e.target.value }))
                    }
                    placeholder="0 = Always charge"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num disabled:bg-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                  <div className="text-[11px] text-slate-400 mt-1">
                    0 = always charge delivery fee.
                  </div>
                </div>
              </div>

              {deliveryForm.deliveryChargesEnabled && (() => {
                const previewRates = {
                  rate500g: Math.max(0, Number(deliveryForm.deliveryRate500g) || 0),
                  rate1kg: Math.max(0, Number(deliveryForm.deliveryRate1kg) || 0),
                  rateExtraPerKg: Math.max(0, Number(deliveryForm.deliveryRateExtraPerKg) || 0),
                };
                return (
                  <div className="rounded-lg border border-indigo-100 bg-indigo-50/70 p-3 space-y-1.5">
                    <div className="font-semibold text-indigo-900">
                      Auto Calculation Preview (Added to Customer Bill)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono-num text-indigo-800">
                      <div className="bg-white rounded-md border border-indigo-100 px-2 py-1">
                        0.4 kg: <strong>{formatCurrency(biz.currency, calculateWeightBasedDeliveryFee(0.4, previewRates))}</strong>
                      </div>
                      <div className="bg-white rounded-md border border-indigo-100 px-2 py-1">
                        1.0 kg: <strong>{formatCurrency(biz.currency, calculateWeightBasedDeliveryFee(1.0, previewRates))}</strong>
                      </div>
                      <div className="bg-white rounded-md border border-indigo-100 px-2 py-1">
                        2.0 kg: <strong>{formatCurrency(biz.currency, calculateWeightBasedDeliveryFee(2.0, previewRates))}</strong>
                      </div>
                      <div className="bg-white rounded-md border border-indigo-100 px-2 py-1">
                        2.3 kg: <strong>{formatCurrency(biz.currency, calculateWeightBasedDeliveryFee(2.3, previewRates))}</strong>
                      </div>
                    </div>
                    <div className="text-[11px] text-indigo-700/90">
                      Example: Item {formatCurrency(biz.currency, 1000)} + Delivery{' '}
                      {formatCurrency(biz.currency, previewRates.rate500g)} ={' '}
                      <strong>
                        {formatCurrency(biz.currency, 1000 + previewRates.rate500g)} Total Bill
                      </strong>
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-center justify-between py-1">
                <div>
                  <div className="font-semibold text-slate-800">Allow Counter Pickup (Free)</div>
                  <div className="text-[11px] text-slate-500">
                    Customers picking up from shop pay 0 delivery fee
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={deliveryForm.allowPickupNoDelivery}
                  onClick={() =>
                    setDeliveryForm((f) => ({
                      ...f,
                      allowPickupNoDelivery: !f.allowPickupNoDelivery,
                    }))
                  }
                  className={`relative inline-flex h-5 w-9 items-center rounded-full cursor-pointer ${
                    deliveryForm.allowPickupNoDelivery ? 'bg-emerald-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                      deliveryForm.allowPickupNoDelivery ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Delivery Note for Customers (Optional)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={deliveryForm.deliveryNote}
                  onChange={(e) =>
                    setDeliveryForm((f) => ({ ...f, deliveryNote: e.target.value }))
                  }
                  placeholder="e.g. Same day local delivery"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeliveryModalOpen(false)}
                className="px-3.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg cursor-pointer"
              >
                Save Delivery Rates
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== ADD / EDIT STORE ITEM MODAL (SHARED FULL EDITOR) ==================== */}
      <ProductStoreEditorModal
        open={uploadProductOpen}
        mode={editorMode}
        initialType={newProdType}
        initialItem={editingStoreRecord}
        defaultFirmId={firmFilter !== 'all' ? firmFilter : undefined}
        biz={biz}
        followerCount={allFollowers.length}
        onClose={() => {
          setUploadProductOpen(false);
          setEditingStoreRecord(null);
        }}
        onSave={handleSaveStoreProductModal}
      />

      {/* ==================== CUSTOMER STOREFRONT PREVIEW MODAL ==================== */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-slate-50 rounded-xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Storefront Header */}
            <div className="bg-white border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                  {store.logo ? (
                    <img
                      src={store.logo}
                      alt={store.storeName}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <Store className="w-5 h-5 text-indigo-600" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">{store.storeName}</div>
                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                    {store.phone && (
                      <span className="inline-flex items-center gap-1 font-mono-num">
                        <Phone className="w-3 h-3" /> {store.phone}
                      </span>
                    )}
                    {store.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3 h-3" /> {store.email}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCheckoutOpen((v) => !v)}
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>
                    Cart ({previewCartLines.reduce((s, l) => s + l.qty, 0)}) ·{' '}
                    {formatCurrency(
                      biz.currency,
                      previewCartLines.length > 0 ? previewGrandTotal : 0
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Storefront Delivery Charges Info Strip */}
            <div className="bg-indigo-50/80 border-b border-indigo-100 px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-900">
              <div className="flex flex-wrap items-center gap-2 font-medium">
                <Truck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>
                  {store.deliveryChargesEnabled !== false
                    ? `Delivery: 0.5kg ${formatCurrency(biz.currency, store.deliveryRate500g ?? 300)} · 1kg ${formatCurrency(biz.currency, store.deliveryRate1kg ?? 350)} · +${formatCurrency(biz.currency, store.deliveryRateExtraPerKg ?? 100)}/kg`
                    : 'Free Home Delivery'}
                </span>
                {store.deliveryChargesEnabled !== false &&
                  (store.freeDeliveryMinOrder || 0) > 0 && (
                    <span className="text-emerald-700 font-semibold">
                      · Free on orders above{' '}
                      {formatCurrency(biz.currency, store.freeDeliveryMinOrder || 0)}
                    </span>
                  )}
                {store.deliveryNote && (
                  <span className="text-slate-600">· {store.deliveryNote}</span>
                )}
              </div>
              {store.allowPickupNoDelivery !== false && (
                <span className="text-[11px] font-semibold text-indigo-700">
                  Counter Pickup: Free
                </span>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5 items-start">
              {/* Product Grid */}
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={previewSearch}
                      onChange={(e) => setPreviewSearch(e.target.value)}
                      placeholder="Search store catalog..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {topCategories.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setPreviewCat(c)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                          previewCat === c
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {previewVisibleItems.map((it) => {
                    const price = getStoreItemPrice(it);
                    const qty = previewCart[it.id] || 0;
                    return (
                      <div
                        key={it.id}
                        className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-12 h-12 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                            {it.image ? (
                              <img
                                src={it.image}
                                alt={it.name}
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <Package className="w-5 h-5 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 line-clamp-2">
                              {it.name}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {getCategoryName(it.categoryId)} · {it.unit}
                            </div>
                            {it.showDescriptionOnOnlineStore && it.description?.trim() && (
                              <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed whitespace-pre-line line-clamp-3">
                                {it.description.trim()}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                          <span className="text-sm font-bold text-indigo-700 font-mono-num">
                            {formatCurrency(biz.currency, price)}
                          </span>
                          {qty === 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewCart((p) => ({ ...p, [it.id]: 1 }))
                              }
                              className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                            >
                              + Add
                            </button>
                          ) : (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewCart((p) => ({
                                    ...p,
                                    [it.id]: Math.max(0, (p[it.id] || 0) - 1),
                                  }))
                                }
                                className="w-6 h-6 rounded border border-slate-200 text-xs font-bold cursor-pointer"
                              >
                                -
                              </button>
                              <span className="text-xs font-bold font-mono-num">{qty}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewCart((p) => ({
                                    ...p,
                                    [it.id]: (p[it.id] || 0) + 1,
                                  }))
                                }
                                className="w-6 h-6 rounded border border-slate-200 text-xs font-bold cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Cart & Order Checkout Panel */}
              <form
                onSubmit={handlePlaceCustomerOrder}
                className={`bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs ${
                  checkoutOpen ? 'ring-2 ring-indigo-500' : ''
                }`}
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                  <h4 className="font-bold text-slate-900 text-sm">Your Order</h4>
                  <span className="font-mono-num font-bold text-indigo-700">
                    {formatCurrency(
                      biz.currency,
                      previewCartLines.length > 0 ? previewGrandTotal : 0
                    )}
                  </span>
                </div>

                {previewCartLines.length === 0 ? (
                  <p className="text-slate-400 py-4 text-center">
                    Add items from the catalog to place a store order.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto divide-y divide-slate-100">
                    {previewCartLines.map((l) => (
                      <div key={l.itemId} className="pt-1.5 flex justify-between gap-2">
                        <span className="truncate text-slate-700">
                          {l.qty}× {l.name}
                        </span>
                        <span className="font-mono-num font-semibold shrink-0">
                          {formatCurrency(biz.currency, l.total)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {store.allowPickupNoDelivery !== false && (
                  <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setDeliveryType('delivery')}
                      className={`py-1.5 px-2 rounded-md font-semibold text-[11px] cursor-pointer transition-colors ${
                        deliveryType === 'delivery'
                          ? 'bg-white text-indigo-700 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Home Delivery
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeliveryType('pickup')}
                      className={`py-1.5 px-2 rounded-md font-semibold text-[11px] cursor-pointer transition-colors ${
                        deliveryType === 'pickup'
                          ? 'bg-white text-emerald-700 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Counter Pickup
                    </button>
                  </div>
                )}

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1.5">
                  <div className="flex justify-between text-slate-600">
                    <span>Items Subtotal</span>
                    <span className="font-mono-num font-semibold text-slate-900">
                      {formatCurrency(biz.currency, previewCartSubtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <Truck className="w-3 h-3 text-indigo-600" />
                      <span>Delivery Charges</span>
                    </span>
                    <span
                      className={`font-mono-num font-semibold ${
                        previewDeliveryCharge === 0 ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {previewCartLines.length === 0
                        ? deliveryType === 'pickup' ||
                          store.deliveryChargesEnabled === false ||
                          (store.deliveryCharge || 0) <= 0
                          ? 'FREE'
                          : formatCurrency(biz.currency, store.deliveryCharge || 0)
                        : previewDeliveryCharge > 0
                          ? formatCurrency(biz.currency, previewDeliveryCharge)
                          : 'FREE'}
                    </span>
                  </div>
                  {deliveryType === 'delivery' &&
                    store.deliveryChargesEnabled !== false &&
                    (store.deliveryCharge || 0) > 0 &&
                    (store.freeDeliveryMinOrder || 0) > 0 &&
                    previewCartSubtotal > 0 &&
                    previewCartSubtotal < (store.freeDeliveryMinOrder || 0) && (
                      <div className="text-[11px] text-indigo-700 font-medium">
                        Add{' '}
                        {formatCurrency(
                          biz.currency,
                          (store.freeDeliveryMinOrder || 0) - previewCartSubtotal
                        )}{' '}
                        more for FREE delivery
                      </div>
                    )}
                  <div className="pt-1.5 border-t border-slate-200 flex justify-between font-bold text-slate-900">
                    <span>Total Payable</span>
                    <span className="font-mono-num text-indigo-700">
                      {formatCurrency(biz.currency, previewGrandTotal)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-200">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Customer Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={custName}
                      onChange={(e) => setCustName(e.target.value)}
                      placeholder="Full Name"
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Phone Number *
                    </label>
                    <input
                      type="text"
                      required
                      value={custPhone}
                      onChange={(e) => setCustPhone(e.target.value)}
                      placeholder="0300-0000000"
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {deliveryType === 'pickup' ? 'Pickup Note (Optional)' : 'Delivery Address *'}
                    </label>
                    <input
                      type="text"
                      required={deliveryType === 'delivery'}
                      value={custAddress}
                      onChange={(e) => setCustAddress(e.target.value)}
                      placeholder={
                        deliveryType === 'pickup'
                          ? 'Optional note or pickup time'
                          : 'Street / Shop / City'
                      }
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                    />
                  </div>
                  {firms.length > 1 && (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Branch / Firm
                      </label>
                      <select
                        value={custFirmId}
                        onChange={(e) => setCustFirmId(e.target.value)}
                        className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        {firms.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <label className="block font-semibold text-slate-700">Payment Method *</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewPaymentMethod('cod')}
                        className={`p-2 rounded-lg border text-left cursor-pointer ${
                          previewPaymentMethod === 'cod'
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-1 font-bold text-[11px]">
                          <Banknote className="w-3.5 h-3.5 text-emerald-600" />
                          <span>COD</span>
                        </div>
                        <div className="text-[10px] text-slate-500">Cash on Delivery</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewPaymentMethod('bank_transfer')}
                        className={`p-2 rounded-lg border text-left cursor-pointer ${
                          previewPaymentMethod === 'bank_transfer'
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-950'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-1 font-bold text-[11px]">
                          <Landmark className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Bank Transfer</span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {activeStoreBanks.length > 0
                            ? `${activeStoreBanks.length} Active`
                            : 'No Bank Enabled'}
                        </div>
                      </button>
                    </div>

                    {previewPaymentMethod === 'bank_transfer' &&
                      (activeStoreBanks.length === 0 ? (
                        <div className="rounded-lg bg-rose-50 border border-rose-200 p-2 text-[11px] text-rose-700">
                          Enable &quot;Show on Online Store&quot; on any Bank Account first or select COD.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {activeStoreBanks.map((bk) => {
                            const activeId = previewSelectedBankId || activeStoreBanks[0]?.id || '';
                            const isPicked = activeId === bk.id;
                            return (
                              <div
                                key={bk.id}
                                onClick={() => setPreviewSelectedBankId(bk.id)}
                                className={`rounded-lg border p-2 cursor-pointer ${
                                  isPicked
                                    ? 'bg-indigo-50/60 border-indigo-500'
                                    : 'bg-slate-50 border-slate-200'
                                }`}
                              >
                                <div className="flex items-center gap-1.5 font-bold text-slate-900">
                                  <input
                                    type="radio"
                                    name="preview_bank_pick"
                                    checked={isPicked}
                                    onChange={() => setPreviewSelectedBankId(bk.id)}
                                  />
                                  <span>{bk.name}</span>
                                </div>
                                <div className="pl-5 text-[10.5px] font-mono-num text-slate-700 space-y-0.5 mt-0.5">
                                  {bk.accountOwner && <div>Title: {bk.accountOwner}</div>}
                                  {bk.accountNumber && <div>A/C: {bk.accountNumber}</div>}
                                  {bk.iban && <div>IBAN: {bk.iban}</div>}
                                </div>
                              </div>
                            );
                          })}
                          <input
                            type="text"
                            value={previewPaymentRef}
                            onChange={(e) => setPreviewPaymentRef(e.target.value)}
                            placeholder="Transaction Ref / TID (optional)"
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <input
                              ref={previewSlipInputRef}
                              type="file"
                              accept="image/*"
                              onChange={handlePreviewSlipUpload}
                              className="hidden"
                            />
                            <button
                              type="button"
                              onClick={() => previewSlipInputRef.current?.click()}
                              className="px-2.5 py-1.5 bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-700 font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Upload className="w-3 h-3" />
                              <span>{previewPaymentSlip ? 'Change Slip' : 'Attach Payment Slip'}</span>
                            </button>
                            {previewPaymentSlip && (
                              <span className="text-[10px] font-bold text-emerald-700">
                                Slip Attached
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={previewCartLines.length === 0}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-semibold rounded-lg cursor-pointer"
                >
                  Place Store Order · {formatCurrency(biz.currency, previewGrandTotal)}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ==================== FOLLOWERS & PRODUCT ALERTS VIEW ==================== */}
      {subView === 'followers' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSubView('dashboard')}
                className="p-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-700 cursor-pointer"
                title="Back to Online Store"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Store Followers &amp; Product Alerts
                </h2>
                <p className="text-xs text-slate-500">
                  Customers who follow your store automatically receive alerts whenever you upload
                  a new product.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={storeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5 text-indigo-600" />
                <span>Open Storefront</span>
              </a>
              <button
                type="button"
                onClick={() => handleOpenUploadProduct('product')}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Upload Product / Service &amp; Notify</span>
              </button>
              <button
                type="button"
                onClick={() => setAddFollowerOpen(true)}
                className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add Follower</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-[1.25fr_1fr] gap-4 items-start">
            {/* Followers Table Card */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Store Followers ({allFollowers.length})
                  </h3>
                </div>
                <div className="relative min-w-[200px] flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={followerSearch}
                    onChange={(e) => setFollowerSearch(e.target.value)}
                    placeholder="Search follower name or phone..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-4 text-left font-semibold">Follower</th>
                      <th className="py-2.5 px-4 text-left font-semibold">WhatsApp / Phone</th>
                      <th className="py-2.5 px-4 text-left font-semibold">Followed On</th>
                      <th className="py-2.5 px-4 text-center font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredFollowers.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-12 text-center text-slate-400">
                          No store followers yet. Share your live store link so customers can click
                          Follow Store.
                        </td>
                      </tr>
                    ) : (
                      filteredFollowers.map((fol) => {
                        const latestNotif = storeNotifications[0];
                        const waMsg = latestNotif
                          ? `Hello ${fol.name}, *${latestNotif.title}*\n${latestNotif.message}`
                          : `Hello ${fol.name}, visit our online store for latest products & offers: ${storeUrl}`;
                        const waHref = buildWhatsAppChatUrl(fol.phone, waMsg, biz.country || 'Pakistan');
                        return (
                          <tr key={fol.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4">
                              <div className="font-bold text-slate-900">{fol.name}</div>
                              {fol.email && (
                                <div className="text-[11px] text-slate-500">{fol.email}</div>
                              )}
                            </td>
                            <td className="py-2.5 px-4 font-mono-num text-slate-700">
                              <div>{fol.phone}</div>
                              <div className="text-[10px] text-emerald-700 font-sans">
                                {fol.notifyWhatsApp !== false ? 'WhatsApp Alerts ON' : 'Storefront Alerts'}
                              </div>
                            </td>
                            <td className="py-2.5 px-4 text-slate-500 font-mono-num">
                              <div>{fol.date || '-'}</div>
                              <div className="text-[10px] text-slate-400 uppercase font-sans">
                                {fol.source === 'manual' ? 'Added by Store' : 'Online Storefront'}
                              </div>
                            </td>
                            <td className="py-2.5 px-4 text-center">
                              <div className="inline-flex items-center gap-1.5">
                                {waHref && (
                                  <a
                                    href={waHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Send WhatsApp Alert"
                                    className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg"
                                  >
                                    <MessageCircle className="w-4 h-4" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveFollower(fol.id)}
                                  title="Remove Follower"
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Sent Product Notifications Feed */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    New Product Notifications ({storeNotifications.length})
                  </h3>
                </div>
              </div>

              <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
                {storeNotifications.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-400">
                    No product alerts sent yet. Upload a new product to automatically notify your
                    followers.
                  </div>
                ) : (
                  storeNotifications.map((ntf) => (
                    <div key={ntf.id} className="p-4 flex items-start gap-3 text-xs">
                      <div className="w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                        {ntf.productImage ? (
                          <img
                            src={ntf.productImage}
                            alt={ntf.productName}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <Package className="w-5 h-5 text-indigo-500" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 truncate">{ntf.title}</span>
                          <span className="font-mono-num font-bold text-indigo-700 shrink-0">
                            {formatCurrency(biz.currency, ntf.productPrice)}
                          </span>
                        </div>
                        <p className="text-slate-600 leading-relaxed">{ntf.message}</p>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 font-mono-num pt-0.5">
                          <span>{ntf.sentAt}</span>
                          <span className="text-indigo-700 font-sans font-semibold">
                            {ntf.followerCount} Followers Notified
                          </span>
                          {(ntf.whatsappSentCount || 0) > 0 && (
                            <span className="text-emerald-700 font-sans font-semibold">
                              · {ntf.whatsappSentCount} WhatsApp Sent
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}



      {/* ==================== ADD STORE FOLLOWER MODAL ==================== */}
      {addFollowerOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddManualFollower}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Add Store Follower</h3>
              <button
                type="button"
                onClick={() => setAddFollowerOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Customer Name *</label>
                <input
                  type="text"
                  required
                  value={newFollowerName}
                  onChange={(e) => setNewFollowerName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  WhatsApp / Mobile Number *
                </label>
                <input
                  type="text"
                  required
                  value={newFollowerPhone}
                  onChange={(e) => setNewFollowerPhone(e.target.value)}
                  placeholder="0300-0000000"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Email (Optional)
                </label>
                <input
                  type="email"
                  value={newFollowerEmail}
                  onChange={(e) => setNewFollowerEmail(e.target.value)}
                  placeholder="customer@email.com"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newFollowerWhatsApp}
                  onChange={(e) => setNewFollowerWhatsApp(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Send WhatsApp alerts when new products are uploaded</span>
              </label>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddFollowerOpen(false)}
                className="px-3.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg cursor-pointer"
              >
                Save Follower
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== WHOLESALE & RESELLER USER ID RECORD VIEW ==================== */}
      {subView === 'resellers' && (
        <WholesaleResellersPanel
          onBack={() => setSubView('dashboard')}
          showToast={showToast}
          isGoogleOwnerSignedIn={isGoogleOwnerSignedIn}
          onConnectOwnerGoogle={onConnectOwnerGoogle}
        />
      )}

      {/* ==================== OFFERS & POSTERS MANAGER VIEW ==================== */}
      {subView === 'offers' && (
        <StoreOffersManager
          storeSlug={liveSlug}
          onBack={() => setSubView('dashboard')}
          showToast={showToast}
        />
      )}

      {/* ==================== CONFIRM ORDER VERIFICATION MODAL ==================== */}
      {confirmOrderModalTarget && (
        <div
          className="fixed inset-0 z-[65] bg-slate-900/55 flex items-center justify-center p-4 idai-chat-backdrop-enter"
          onClick={() => setConfirmOrderModalTarget(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 idai-chat-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  Confirm Order #{confirmOrderModalTarget.orderNo}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Verify customer details below to mark this order as valid &amp; confirmed.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOrderModalTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
              <div><span className="font-semibold text-slate-500">Customer:</span> <span className="font-bold text-slate-900">{confirmOrderModalTarget.customerName}</span></div>
              <div><span className="font-semibold text-slate-500">Phone:</span> <span className="font-mono font-semibold text-slate-800">{confirmOrderModalTarget.phone}</span></div>
              <div><span className="font-semibold text-slate-500">Address:</span> <span className="text-slate-800">{confirmOrderModalTarget.address || 'Counter Pickup'}</span></div>
              <div><span className="font-semibold text-slate-500">Total:</span> <span className="font-mono font-bold text-emerald-700">{formatCurrency(biz.currency, confirmOrderModalTarget.total)}</span></div>
              <div><span className="font-semibold text-slate-500">Payment:</span> <span className="font-semibold text-slate-800">{confirmOrderModalTarget.paymentMethod === 'bank_transfer' ? 'Bank Transfer' : 'Cash on Delivery (COD)'}</span></div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Verification Note (optional)
              </label>
              <input
                type="text"
                value={confirmOrderNote}
                onChange={(e) => setConfirmOrderNote(e.target.value)}
                placeholder="e.g. Confirmed via call / WhatsApp"
                className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmOrderModalTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  handleSetOrderConfirmed(confirmOrderModalTarget, true, confirmOrderNote)
                }
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Yes, Confirm Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== LIVE CUSTOMER SUPPORT CHAT INBOX DRAWER ==================== */}
      {chatDrawerMounted && (
        <div
          className={`fixed inset-0 z-50 bg-slate-900/50 flex justify-end ${
            chatDrawerClosing ? 'idai-chat-backdrop-exit' : 'idai-chat-backdrop-enter'
          }`}
          onClick={() => closeChatDrawerSmooth()}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`idai-chat-window bg-white w-full max-w-3xl h-full shadow-2xl flex flex-col overflow-hidden border-l border-slate-200 ${
              chatDrawerClosing ? 'idai-chat-exit' : 'idai-chat-enter'
            }`}
          >
            <div className="px-5 py-3.5 bg-[#062118] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-emerald-500 text-[#062118] flex items-center justify-center shrink-0">
                  <MessageCircle className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">
                    Live Customer Support Chat — {store.storeName}
                  </div>
                  <div className="text-[11px] text-emerald-200/90 truncate">
                    Receive direct messages from Online Store customers and reply in real time
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => closeChatDrawerSmooth()}
                className="p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close Customer Chat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 grid grid-cols-1 md:grid-cols-[260px_1fr] overflow-hidden">
              {/* Left Threads List */}
              <div className="border-r border-slate-200 bg-slate-50/70 overflow-y-auto divide-y divide-slate-200/80">
                {chatThreads.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    No customer messages yet. Customers can start a live chat directly from your IDAI STORES 43 Online Store.
                  </div>
                ) : (
                  chatThreads.map((thread) => {
                    const isActive = thread.chatId === activeChatId;
                    return (
                      <button
                        key={thread.chatId}
                        type="button"
                        onClick={() => {
                          setActiveChatId(thread.chatId);
                          if (thread.unreadByOwner > 0) {
                            setChatThreads((prev) =>
                              prev.map((t) =>
                                t.chatId === thread.chatId ? { ...t, unreadByOwner: 0 } : t
                              )
                            );
                            void fetch(`/api/store/chats/${encodeURIComponent(thread.chatId)}/read`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              credentials: 'same-origin',
                              body: JSON.stringify({ role: 'owner' }),
                            }).catch(() => {});
                            if (liveSlug && auth.currentUser) {
                              void markStoreChatRead(liveSlug, thread.chatId, 'owner').catch(() => {});
                            }
                          }
                        }}
                        className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                          isActive ? 'bg-white border-l-4 border-l-emerald-600' : 'hover:bg-white/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {thread.customerName}
                          </span>
                          {thread.unreadByOwner > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold font-mono-num shrink-0">
                              {thread.unreadByOwner}
                            </span>
                          )}
                        </div>
                        {thread.customerPhone && (
                          <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                            {thread.customerPhone}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-600 truncate mt-1">
                          {thread.lastMessage || 'New conversation'}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Right Active Conversation */}
              <div className="flex flex-col h-full overflow-hidden bg-white">
                {!activeChatThread ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-slate-400">
                    <MessageCircle className="w-8 h-8 text-slate-300 mb-2" />
                    <div className="font-semibold text-slate-700">
                      Select a customer conversation to reply live
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {activeChatThread.customerName}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num truncate">
                          {activeChatThread.customerPhone || 'No phone'}
                          {activeChatThread.customerEmail ? ` · ${activeChatThread.customerEmail}` : ''}
                          {activeChatThread.orderNo ? ` · Order #${activeChatThread.orderNo}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-[#f7faf8]">
                      {chatMessages.length === 0 ? (
                        <div className="text-center text-xs text-slate-400 py-8">
                          No messages in this thread yet.
                        </div>
                      ) : (
                        chatMessages.map((msg) => {
                          const isOwner = msg.senderRole === 'owner';
                          return (
                            <div
                              key={msg.msgId}
                              className={`flex flex-col ${isOwner ? 'items-end' : 'items-start'}`}
                            >
                              <div
                                className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                                  isOwner
                                    ? 'bg-emerald-700 text-white rounded-br-sm'
                                    : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm shadow-2xs'
                                }`}
                              >
                                <ChatMessageMedia msg={msg} isMine={isOwner} />
                                {msg.text && <div>{msg.text}</div>}
                              </div>
                              <div className="text-[10px] text-slate-400 mt-0.5 px-1">
                                {isOwner ? 'Storekeeper' : msg.senderName}
                              </div>
                            </div>
                          );
                        })
                      )}
                      <div ref={chatEndRef} />
                    </div>

                    <form
                      onSubmit={handleSendOwnerChat}
                      className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
                    >
                      <FileAttachButton
                        disabled={chatSending}
                        uploading={chatUploading}
                        onSelectFile={(f) => void handleOwnerFileSelected(f)}
                      />
                      <VoiceRecorderButton
                        disabled={chatSending || chatUploading}
                        onRecorded={(v) => void handleOwnerVoiceRecorded(v)}
                        onError={(msg) => showToast(msg)}
                      />
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder={`Reply to ${activeChatThread.customerName}...`}
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600 min-w-0"
                      />
                      <button
                        type="submit"
                        disabled={chatSending || chatUploading || !chatInput.trim()}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{chatSending ? 'Sending...' : 'Reply'}</span>
                      </button>
                    </form>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== REVIEW & EDIT INVOICE BEFORE SAVING ==================== */}
      {convertingOrderState && (
        <SalesDocumentEditor
          biz={biz}
          docKind="sale_invoice"
          initialExisting={{
            source: 'invoice',
            raw: convertingOrderState.draftInv,
            asNewClone: true,
          }}
          defaultFirmId={convertingOrderState.draftInv.firmId}
          allowedBusinessUnits={allowedBusinessUnits}
          hideSettingsButton={!onOpenSettings}
          onUpdateBiz={onUpdateBiz}
          onOpenSettings={onOpenSettings}
          onClose={() => setConvertingOrderState(null)}
          onSaveInvoiceRecord={(savedInv, printAfter, keepOpen) => {
            const targetOrder = convertingOrderState.order;
            if (targetOrder.stockDeducted && !targetOrder.convertedToSale) {
              // Release order's reserved stock right before Sale Invoice applies its own stock deduction
              // so final invoice quantities are deducted accurately with zero double-deduction.
              onUpdateBiz((b) => ({
                ...b,
                items: applyOnlineOrderStockDelta(b.items, targetOrder, 'restore'),
              }));
            }
            onSaveInvoice(savedInv, printAfter, keepOpen);
            const updatedConvertedOrder: OnlineStoreOrder = {
              ...targetOrder,
              status: 'Open',
              convertedToSale: true,
              convertedInvNo: savedInv.invNo,
              stockDeducted: false,
              updatedAt: Date.now(),
            };
            onUpdateBiz((b) => ({
              ...b,
              onlineOrders: (b.onlineOrders || []).map((o) =>
                o.id === targetOrder.id ? updatedConvertedOrder : o
              ),
            }));
            upsertLocalStoreOrder(updatedConvertedOrder);
            void fetch(`/api/store/orders/${encodeURIComponent(targetOrder.id)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({
                status: 'Open',
                convertedToSale: true,
                convertedInvNo: savedInv.invNo,
              }),
            }).catch(() => {});
            if (auth.currentUser && liveSlug) {
              void updatePublicStoreOrderInCloud(liveSlug, updatedConvertedOrder).catch(() => {});
            }
            setConvertingOrderState(null);
            showToast(
              `Order #${targetOrder.orderNo} saved as Sale Invoice #${savedInv.invNo} (Order stays Active until Delivered).`
            );
          }}
          onSaveSalesDocRecord={(docRec, printAfter, keepOpen) => {
            if (onSaveSalesDocRecord) {
              onSaveSalesDocRecord(docRec, printAfter, keepOpen);
            } else {
              onUpdateBiz((b) => ({
                ...b,
                salesDocs: [...(b.salesDocs || []).filter((d) => d.id !== docRec.id), docRec],
              }));
            }
            if (!keepOpen) {
              setConvertingOrderState(null);
            }
          }}
          onSaveExpenseRecord={onSaveExpenseRecord}
          onNewProductUploaded={(item, notifyFollowers) => {
            if (onNewProductUploaded) {
              void onNewProductUploaded(item, notifyFollowers);
            }
          }}
        />
      )}
      {viewingPaymentSlip && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
          onClick={() => setViewingPaymentSlip(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold font-mono-num">
                  Payment Slip · Order #{viewingPaymentSlip.orderNo}
                </h3>
                {(viewingPaymentSlip.bankName || viewingPaymentSlip.paymentRef) && (
                  <div className="text-[11px] text-slate-300">
                    {viewingPaymentSlip.bankName || ''}
                    {viewingPaymentSlip.paymentRef
                      ? ` · Ref: ${viewingPaymentSlip.paymentRef}`
                      : ''}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setViewingPaymentSlip(null)}
                className="text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close Payment Slip"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={viewingPaymentSlip.url}
                alt={`Payment slip for Order #${viewingPaymentSlip.orderNo}`}
                className="max-w-full max-h-[68vh] rounded-lg border border-slate-200 object-contain bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
