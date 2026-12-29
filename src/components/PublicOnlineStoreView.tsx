import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Banknote,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Eye,
  Filter,
  Heart,
  ImagePlus,
  Landmark,
  Lightbulb,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Maximize2,
  MessageCircle,
  Minimize2,
  Minus,
  Moon,
  Package,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Sun,
  Tag,
  Trash2,
  Truck,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { AiFormattedText } from './AiFormattedText';
import {
  blobToDataUrl,
  ChatMessageMedia,
  FileAttachButton,
  formatBytesCompact,
  preparePersistentChatFile,
  preparePersistentVoiceNote,
  RecordedVoicePayload,
  VoiceRecorderButton,
} from './ChatMediaControls';
import {
  ClientAiSessionMeta,
  getOrCreateClientAiSessionMeta,
  persistAiSalesTurn,
} from '../services/aiSalesAgentService';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import heroBannerImg from '../assets/images/idai_hero_banner_1798005744723.jpg';
import catBeautyImg from '../assets/images/idai_cat_beauty_1798005745269.jpg';
import catHouseholdImg from '../assets/images/idai_cat_household_1798005745758.jpg';
import catKitchenImg from '../assets/images/idai_cat_kitchen_1798005745511.jpg';
import catHomeDecorImg from '../assets/images/idai_cat_homedecor_1798005748618.jpg';
import catBagsImg from '../assets/images/idai_cat_bags_1798005746422.jpg';
import { formatCurrency, nowTimeStr, todayStr, uid } from '../data/store';
import { auth } from '../firebase';
import {
  fetchMarketCustomerByAuth,
  incrementMarketCustomerOrderCount,
  isApprovedWholesaleCustomer,
  MarketCustomerAccountType,
  MarketCustomerRecord,
  resolveEffectiveCustomerPrice,
  saveSelfMarketCustomerProfile,
  signInMarketCustomerWithGoogle,
  signOutMarketCustomer,
  touchMarketCustomerLogin,
} from '../services/marketCustomerService';
import {
  buildPublicStoreCatalogPayloads,
  buildPublicStoreOnlineBanks,
  createPublicStoreFollowerInCloud,
  createPublicStoreOrderInCloud,
  DEFAULT_MARKET_PAGE_CONFIG,
  fetchPublicStorefront,
  isRemovedBusinessCatalogItem,
  MarketPageConfig,
  markStoreChatRead,
  PublicStoreItemSnapshot,
  PublicStoreOffer,
  PublicStoreSnapshot,
  resolveDefaultStoreSlug,
  sanitizeStoreSlug,
  sendStoreChatMessage,
  StoreChatMessage,
  StoreChatThread,
  subscribeCustomerStoreChatThread,
  subscribeMarketPageConfig,
  subscribePublicStorefrontLive,
  subscribePublicStoreOffers,
  subscribeStoreChatMessages,
} from '../services/publicStoreService';
import { BusinessProfile, DiscountCouponRecord, OnlineStoreConfig, OnlineStoreFollower, OnlineStoreOrder } from '../types';
import { calculateOnlineDeliveryCharge } from './OnlineStoreModule';
import { readAndCompressImageFile } from '../utils/imageCompress';
import {
  uploadFileToFirebaseStorage,
  uploadImageWithFallback,
} from '../services/storageUploadService';
import { buildWhatsAppChatUrl } from '../utils/whatsapp';
import { stripHtmlToPlain } from '../utils/sanitizeHtml';
import { ProductDetailPage } from './ProductDetailPage';
import { StoreCheckoutPage } from './StoreCheckoutPage';
import {
  BankTransferSettings,
  fetchBankTransferSettings,
  submitBankTransferProof,
} from '../services/bankTransferService';
import {
  calculateCartWeightSummary,
  calculateWeightBasedDeliveryFee,
} from '../utils/deliveryWeight';
import {
  loadLocalStoreCoupons,
  upsertLocalStoreOrder,
  validateCouponForSubtotal,
} from '../utils/localStoreOrders';
import {
  AccountTabId,
  SetPasswordModal,
  StoreAccountView,
  StoreCustomerProfile,
} from './StoreAccountView';
import {
  loadLocalStorePreview,
  LOCAL_STORE_PREVIEW_KEY,
} from '../utils/localStorePreview';

interface PublicOnlineStoreViewProps {
  storeSlug: string;
  onBackToSoftware?: () => void;
  localPreviewBiz?: BusinessProfile;
  initialPage?: StorePage;
  initialProductHandle?: string;
  useBrandPrefix?: boolean;
  syncUrlPath?: boolean;
}

interface StoredFollowState {
  followerId: string;
  name: string;
  phone: string;
  email?: string;
  followedAt: string;
}

interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  transcript?: string;
  audioUrl?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentSize?: number;
  orderLookedUp?: boolean;
  sentAt?: string;
  suggestedItems?: { storeSlug: string; itemId: string; reason: string }[];
}

const FOLLOW_STORAGE_KEY = 'idai_followed_stores_v1';
const WISHLIST_STORAGE_KEY = 'idai_wishlist_v1';
const CART_STORAGE_KEY = 'idai_cart_v1';
const LANG_STORAGE_KEY = 'idai_store_lang_v1';
const CHAT_ID_STORAGE_KEY = 'idai_store_chat_id_v1';
const AI_MESSAGES_STORAGE_KEY = 'idai_ai_sales_msgs_v1';

const THEME_STORAGE_KEY = 'idai_store_theme_v1';
const LOGO_URL = '/assets/aistudio/IDAI_STORES_43_Logo__removed__background__793919d5.png';

const HERO_COVER_SLIDES = [
  {
    id: 'cover-1',
    image: '/assets/aistudio/cover_photo_1_383348e6.jpg',
    alt: 'IDAI STORES 43 curated essentials, gifts and home finds',
  },
  {
    id: 'cover-2',
    image: '/assets/aistudio/cover_photo_2_a72410c3.jpg',
    alt: 'IDAI STORES 43 warm boutique interior display',
  },
  {
    id: 'cover-3',
    image: '/assets/aistudio/cover_photo_3_186dd45f.jpg',
    alt: 'IDAI STORES 43 stationery, bags, bottles and gift collection',
  },
];

const ABOUT_BANNER_IMAGE = '/assets/aistudio/cover_photo_1_383348e6.jpg';
const ABOUT_VALUES_IMAGE = '/assets/aistudio/cover_photo_2_a72410c3.jpg';

type StorePage = 'home' | 'shop' | 'offers' | 'about' | 'contact' | 'product' | 'account' | 'checkout';

const SLIDE_IMAGE_MAP: Record<string, string> = {
  'default:market': heroBannerImg,
  'default:beauty': catBeautyImg,
  'default:household': catHouseholdImg,
  'default:kitchen': catKitchenImg,
  'default:homedecor': catHomeDecorImg,
  'default:bags': catBagsImg,
};

function resolveSlideImage(imageUrl?: string): string {
  const raw = String(imageUrl || '').trim();
  if (!raw) return heroBannerImg;
  if (SLIDE_IMAGE_MAP[raw]) return SLIDE_IMAGE_MAP[raw];
  if (raw.startsWith('default:')) return heroBannerImg;
  return raw;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage limits
  }
}

function renderSplitHeadline(headline: string) {
  const clean = headline.trim() || 'Purpose Is More Important Than Need.';
  const words = clean.split(/\s+/);
  if (words.length <= 1) {
    return <span className="italic text-[#DDA93A]">{clean}</span>;
  }
  const last = words.pop() || '';
  return (
    <>
      <span>{words.join(' ')} </span>
      <span className="italic text-[#DDA93A] font-semibold">{last}</span>
    </>
  );
}

interface FeaturedCategoryCard {
  id: string;
  title: string;
  titleUr: string;
  matchTokens: string[];
  image?: string;
}

const FEATURED_CATEGORIES: FeaturedCategoryCard[] = [
  {
    id: 'beauty',
    title: 'Beauty & Personal Care',
    titleUr: 'خوبصورتی اور ذاتی نگہداشت',
    matchTokens: ['beauty', 'personal', 'cosmetic', 'skin', 'mehndi', 'cone', 'care', 'makeup', 'hair'],
    image: catBeautyImg,
  },
  {
    id: 'household',
    title: 'Household & Organizers',
    titleUr: 'گھریلو سامان اور آرگنائزر',
    matchTokens: ['household', 'house', 'rack', 'rak', 'organ', 'storage', 'plastic', 'clean', 'shelf'],
    image: catHouseholdImg,
  },
  {
    id: 'kitchen',
    title: 'Kitchen Items',
    titleUr: 'کچن کا سامان',
    matchTokens: ['kitchen', 'cook', 'jar', 'utensil', 'bottle', 'mug', 'plate', 'cup'],
    image: catKitchenImg,
  },
  {
    id: 'homedecor',
    title: 'Home Decoration',
    titleUr: 'گھر کی سجاوٹ',
    matchTokens: ['decor', 'home', 'gift', 'candle', 'vase', 'cushion', 'lamp', 'clock', 'wall'],
    image: catHomeDecorImg,
  },
  {
    id: 'bags',
    title: 'Bags',
    titleUr: 'بیگز اور اسکول بیگز',
    matchTokens: ['bag', 'backpack', 'school', 'purse', 'tote', 'pouch', 'luggage'],
    image: catBagsImg,
  },
  {
    id: 'fashion',
    title: 'Fashion Accessories',
    titleUr: 'فیشن لوازمات',
    matchTokens: ['fashion', 'watch', 'jewel', 'hair', 'clip', 'scarf', 'cloth', 'access', 'ring', 'ladies'],
  },
];

const COPY = {
  en: {
    searchPlaceholder: 'Search products and brands',
    navHome: 'Home',
    navShop: 'Shop',
    navOffers: 'Offers',
    navAbout: 'About',
    navContact: 'Contact',
    browseCategories: 'Browse categories',
    findYourSomething: 'FIND YOUR SOMETHING',
    shopByCategory: 'Shop by category',
    shopByCategorySub: 'A considered collection for the way you live, work, play and gift.',
    browseAll: 'Browse all',
    viewCollection: 'View collection',
    theIdaiEdit: 'THE IDAI EDIT',
    shopAll: 'Shop all',
    shopAllSub: 'Discover considered pieces for everyday life, selected with purpose.',
    filters: 'Filters',
    clear: 'Clear',
    category: 'Category',
    priceRange: 'Price range (PKR)',
    inStockOnly: 'In stock only',
    products: 'products',
    product: 'product',
    sortBy: 'Sort by',
    newest: 'Newest',
    priceLow: 'Price: Low to High',
    priceHigh: 'Price: High to Low',
    nameAZ: 'Name: A to Z',
    addToCart: 'Add to cart',
    orderNow: 'Order Now',
    outOfStock: 'Pre-Order',
    specialPrice: 'SPECIAL PRICE',
    noProductsFound: 'No matching products found.',
    resetFilters: 'Reset filters',
    ourStoryEyebrow: 'OUR STORY',
    ourStoryTitle: 'Thoughtfully chosen for everyday life',
    contactEyebrow: 'GET IN TOUCH',
    contactTitle: 'We are here to help',
    exploreIdai: 'EXPLORE IDAI',
    categoriesHeading: 'CATEGORIES',
    getInTouch: 'GET IN TOUCH',
    noteHeading: 'A LITTLE NOTE FROM US',
    noteSub: 'Join our list for thoughtful finds and store news.',
    emailPlaceholder: 'Your email address',
    join: 'Join',
    joined: 'Joined!',
    yourCart: 'Your cart',
    deliveryReturns: 'Delivery & returns',
    footerTagline: 'Thoughtfully selected essentials for a home and life that feel like yours.',
    chatWhatsApp: 'Chat with us on WhatsApp',
  },
  ur: {
    searchPlaceholder: 'پروڈکٹس اور برانڈز تلاش کریں',
    navHome: 'ہوم',
    navShop: 'شاپ',
    navOffers: 'آفرز',
    navAbout: 'ہمارے بارے میں',
    navContact: 'رابطہ',
    browseCategories: 'کیٹیگریز دیکھیں',
    findYourSomething: 'اپنی پسند تلاش کریں',
    shopByCategory: 'کیٹیگری کے مطابق خریدیں',
    shopByCategorySub: 'آپ کی روزمرہ زندگی، گھر اور تحائف کے لیے منتخب کردہ اشیاء۔',
    browseAll: 'سب دیکھیں',
    viewCollection: 'کلیکشن دیکھیں',
    theIdaiEdit: 'آئی ڈی اے آئی کلیکشن',
    shopAll: 'تمام پروڈکٹس',
    shopAllSub: 'روزمرہ استعمال کی معیاری اور کارآمد اشیاء ایک ہی جگہ پر۔',
    filters: 'فلٹرز',
    clear: 'صاف کریں',
    category: 'کیٹیگری',
    priceRange: 'قیمت کی حد (PKR)',
    inStockOnly: 'صرف دستیاب اشیاء',
    products: 'پروڈکٹس',
    product: 'پروڈکٹ',
    sortBy: 'ترتیب دیں',
    newest: 'نئی اشیاء',
    priceLow: 'قیمت: کم سے زیادہ',
    priceHigh: 'قیمت: زیادہ سے کم',
    nameAZ: 'نام: A سے Z',
    addToCart: 'کارٹ میں ڈالیں',
    orderNow: 'ابھی آرڈر کریں',
    outOfStock: 'پری آرڈر',
    specialPrice: 'خاص قیمت',
    noProductsFound: 'کوئی پروڈکٹ نہیں ملا۔',
    resetFilters: 'فلٹر صاف کریں',
    ourStoryEyebrow: 'ہماری کہانی',
    ourStoryTitle: 'روزمرہ زندگی کے لیے سوچ سمجھ کر منتخب اشیاء',
    contactEyebrow: 'رابطہ کریں',
    contactTitle: 'ہم آپ کی مدد کے لیے حاضر ہیں',
    exploreIdai: 'ایکسپلور کریں',
    categoriesHeading: 'کیٹیگریز',
    getInTouch: 'رابطہ معلومات',
    noteHeading: 'ہماری طرف سے اپڈیٹس',
    noteSub: 'نئی اشیاء اور اسٹور کی خبروں کے لیے شامل ہوں۔',
    emailPlaceholder: 'اپنا ای میل لکھیں',
    join: 'شامل ہوں',
    joined: 'شامل ہو گئے!',
    yourCart: 'آپ کی کارٹ',
    deliveryReturns: 'ڈلیوری اور واپسی',
    footerTagline: 'آپ کے گھر اور روزمرہ زندگی کے لیے منتخب کردہ معیاری اشیاء۔',
    chatWhatsApp: 'واٹس ایپ پر بات کریں',
  },
};

export const PublicOnlineStoreView: React.FC<PublicOnlineStoreViewProps> = ({
  storeSlug,
  onBackToSoftware,
  localPreviewBiz,
  initialPage,
  initialProductHandle,
  useBrandPrefix = false,
  syncUrlPath = false,
}) => {
  const isDefaultShopRoute = storeSlug === '__default_shop__';
  const [resolvedSlug, setResolvedSlug] = useState<string>(() =>
    isDefaultShopRoute ? '' : sanitizeStoreSlug(storeSlug)
  );
  const safeSlug = useMemo(
    () => (isDefaultShopRoute ? resolvedSlug : sanitizeStoreSlug(storeSlug)),
    [isDefaultShopRoute, resolvedSlug, storeSlug]
  );

  useEffect(() => {
    if (!isDefaultShopRoute) {
      setResolvedSlug(sanitizeStoreSlug(storeSlug));
      return;
    }
    let alive = true;
    void resolveDefaultStoreSlug()
      .then((slug) => {
        if (alive) setResolvedSlug(slug);
      })
      .catch(() => {
        if (alive) setResolvedSlug('mybusiness');
      });
    return () => {
      alive = false;
    };
  }, [isDefaultShopRoute, storeSlug]);

  const [lang, setLang] = useState<'en' | 'ur'>(() =>
    readJson<'en' | 'ur'>(LANG_STORAGE_KEY, 'en')
  );
  const t = COPY[lang];

  useEffect(() => {
    writeJson(LANG_STORAGE_KEY, lang);
  }, [lang]);

  const [syncedLocalBiz, setSyncedLocalBiz] = useState<BusinessProfile | null>(() =>
    localPreviewBiz || loadLocalStorePreview()
  );
  const [serverCatalog, setServerCatalog] = useState<{
    store: PublicStoreSnapshot | null;
    items: PublicStoreItemSnapshot[];
    hiddenIds: string[];
  }>({ store: null, items: [], hiddenIds: [] });

  useEffect(() => {
    let alive = true;
    const fetchServerCatalog = async () => {
      try {
        const res = await fetch('/api/store/catalog');
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          store?: PublicStoreSnapshot | null;
          items?: PublicStoreItemSnapshot[];
          hiddenIds?: string[];
        };
        if (!alive || !data.ok) return;
        setServerCatalog({
          store: data.store || null,
          items: Array.isArray(data.items)
            ? data.items.filter((it) => it && it.itemId && it.visible !== false && !it.isDraft)
            : [],
          hiddenIds: Array.isArray(data.hiddenIds) ? data.hiddenIds : [],
        });
        if (Array.isArray(data.items) && data.items.length > 0) {
          setLoading(false);
        }
      } catch {
        // ignore transient network errors
      }
    };
    void fetchServerCatalog();
    const timer = window.setInterval(() => void fetchServerCatalog(), 15000);
    const onFocus = () => void fetchServerCatalog();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);

  useEffect(() => {
    if (localPreviewBiz) {
      setSyncedLocalBiz(localPreviewBiz);
      return;
    }
    const refresh = () => setSyncedLocalBiz(loadLocalStorePreview());
    refresh();
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === LOCAL_STORE_PREVIEW_KEY) refresh();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [localPreviewBiz]);

  const effectiveLocalBiz = localPreviewBiz || syncedLocalBiz;

  const [loading, setLoading] = useState(!effectiveLocalBiz);
  const [loadError, setLoadError] = useState('');
  const [cloudStore, setStore] = useState<PublicStoreSnapshot | null>(null);
  const [cloudItems, setItems] = useState<PublicStoreItemSnapshot[]>([]);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const localPreviewData = useMemo<{
    store: PublicStoreSnapshot;
    items: PublicStoreItemSnapshot[];
    hiddenIds: Set<string>;
  } | null>(() => {
    if (!effectiveLocalBiz) return null;
    const cfg: OnlineStoreConfig = effectiveLocalBiz.onlineStore || {
      slug: safeSlug || 'mybusiness',
      storeName: effectiveLocalBiz.name || 'IDAI STORES 43',
      description: '',
      address: effectiveLocalBiz.address || '',
      gstNumber: effectiveLocalBiz.gstNumber || '',
      phone: effectiveLocalBiz.phone || '',
      email: effectiveLocalBiz.email || '',
      logo: effectiveLocalBiz.logoUrl || '',
      storeViews: 0,
      deliveryChargesEnabled: true,
      deliveryCharge: 250,
      freeDeliveryMinOrder: 5000,
      allowPickupNoDelivery: true,
      deliveryNote: '',
      followerCount: 0,
      active: true,
    };
    const slug = sanitizeStoreSlug(cfg.slug || safeSlug || 'mybusiness');
    const catalogMap = buildPublicStoreCatalogPayloads(effectiveLocalBiz, cfg, slug);
    const localItems: PublicStoreItemSnapshot[] = [];
    const hiddenIds = new Set<string>();
    for (const payload of catalogMap.values()) {
      if (payload.visible !== false && !payload.isDraft) {
        localItems.push(payload);
      } else {
        hiddenIds.add(payload.itemId);
      }
    }
    const storeSnapshot: PublicStoreSnapshot = {
      storeSlug: slug,
      ownerUid: 'local-preview',
      bizId: effectiveLocalBiz.id || 'b1',
      currency: effectiveLocalBiz.currency || 'PKR',
      storeName: cfg.storeName || effectiveLocalBiz.name || 'IDAI STORES 43',
      description: cfg.description || '',
      address: cfg.address || effectiveLocalBiz.address || '',
      gstNumber: cfg.gstNumber || effectiveLocalBiz.gstNumber || '',
      phone: cfg.phone || effectiveLocalBiz.phone || '',
      email: cfg.email || effectiveLocalBiz.email || '',
      logo: cfg.logo || effectiveLocalBiz.logoUrl || '',
      deliveryChargesEnabled: cfg.deliveryChargesEnabled !== false,
      deliveryCharge: Math.max(0, Number(cfg.deliveryCharge) || 0),
      deliveryRate500g: cfg.deliveryRate500g,
      deliveryRate1kg: cfg.deliveryRate1kg,
      deliveryRateExtraPerKg: cfg.deliveryRateExtraPerKg,
      freeDeliveryMinOrder: Math.max(0, Number(cfg.freeDeliveryMinOrder) || 0),
      allowPickupNoDelivery: cfg.allowPickupNoDelivery !== false,
      deliveryNote: cfg.deliveryNote || '',
      followerCount: (effectiveLocalBiz.onlineFollowers || []).length || cfg.followerCount || 0,
      active: true,
      onlineBanks: buildPublicStoreOnlineBanks(effectiveLocalBiz, cfg.onlineBankIds),
      customWebsiteUrl: cfg.customWebsiteUrl || '',
      marketConnected: cfg.marketConnected,
    };
    return { store: storeSnapshot, items: localItems, hiddenIds };
  }, [effectiveLocalBiz, safeSlug]);

  const store = useMemo<PublicStoreSnapshot | null>(() => {
    const base = cloudStore || serverCatalog.store || null;
    if (localPreviewData) {
      return base
        ? { ...base, ...localPreviewData.store, followerCount: Math.max(base.followerCount || 0, localPreviewData.store.followerCount || 0) }
        : localPreviewData.store;
    }
    if (cloudStore && serverCatalog.store) {
      return { ...cloudStore, ...serverCatalog.store };
    }
    return base;
  }, [cloudStore, localPreviewData, serverCatalog.store]);

  const items = useMemo<PublicStoreItemSnapshot[]>(() => {
    const hiddenSet = new Set<string>(serverCatalog.hiddenIds);
    if (localPreviewData) {
      for (const id of localPreviewData.hiddenIds) hiddenSet.add(id);
    }
    const allowAutoServices = Boolean(effectiveLocalBiz?.onlineStore?.syncServicesToStore === true);
    const isAutoModuleDummy = (it: PublicStoreItemSnapshot) =>
      isRemovedBusinessCatalogItem({
        itemId: it.itemId,
        serviceGroup: it.serviceGroup,
        name: it.name,
      }) ||
      (!allowAutoServices && /^svc_travel_/i.test(String(it.itemId || '')));
    const merged = new Map<string, PublicStoreItemSnapshot>();
    // Start with server catalog, then overlay fresher live Firestore items, then local preview
    for (const sit of serverCatalog.items) {
      if (
        !hiddenSet.has(sit.itemId) &&
        !isAutoModuleDummy(sit) &&
        sit.visible !== false &&
        !sit.isDraft
      ) {
        merged.set(sit.itemId, sit);
      }
    }
    for (const cit of cloudItems) {
      if (cit.visible === false || cit.isDraft) {
        merged.delete(cit.itemId);
        continue;
      }
      if (!hiddenSet.has(cit.itemId) && !isAutoModuleDummy(cit)) {
        merged.set(cit.itemId, cit);
      }
    }
    if (localPreviewData) {
      for (const id of localPreviewData.hiddenIds) {
        merged.delete(id);
      }
      for (const lit of localPreviewData.items) {
        if (!isAutoModuleDummy(lit)) {
          merged.set(lit.itemId, lit);
        }
      }
    }
    return Array.from(merged.values());
  }, [cloudItems, localPreviewData, serverCatalog.items, serverCatalog.hiddenIds, effectiveLocalBiz?.onlineStore?.syncServicesToStore]);

  // Multi-page navigation state & movable header (hide on scroll down, show on scroll up)
  const [activePage, setActivePage] = useState<StorePage>(initialPage || 'home');
  const [headerVisible, setHeaderVisible] = useState(true);
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const currentY = window.scrollY || document.documentElement.scrollTop || 0;
      const delta = currentY - lastScrollYRef.current;
      if (currentY <= 80) {
        setHeaderVisible(true);
      } else if (delta > 6) {
        setHeaderVisible(false);
      } else if (delta < -6) {
        setHeaderVisible(true);
      }
      lastScrollYRef.current = currentY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Contact page form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSending, setContactSending] = useState(false);
  const [contactNotice, setContactNotice] = useState('');
  const [contactError, setContactError] = useState('');

  // Banner CMS (appConfig/marketPage) live subscription
  const [pageConfig, setPageConfig] = useState<MarketPageConfig>(DEFAULT_MARKET_PAGE_CONFIG);
  const [slideIndex, setSlideIndex] = useState(0);
  const [storeOffers, setStoreOffers] = useState<PublicStoreOffer[]>([]);
  const [zoomOfferPoster, setZoomOfferPoster] = useState('');

  useEffect(() => {
    const unsub = subscribeMarketPageConfig((cfg) => {
      setPageConfig(cfg);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    let alive = true;
    const todayIso = new Date().toISOString().split('T')[0];
    const mergeOffers = (incoming: PublicStoreOffer[], prev: PublicStoreOffer[]) => {
      const byId = new Map<string, PublicStoreOffer>();
      for (const o of prev) byId.set(o.offerId, o);
      for (const o of incoming) {
        const prevItem = byId.get(o.offerId);
        if (!prevItem || (o.updatedAt || 0) >= (prevItem.updatedAt || 0)) {
          byId.set(o.offerId, o);
        }
      }
      return Array.from(byId.values())
        .filter((o) => o.active !== false && (!o.expiresAt || o.expiresAt.slice(0, 10) >= todayIso))
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    };
    fetch('/api/store/offers', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { ok?: boolean; offers?: PublicStoreOffer[] };
        if (alive && data.ok && Array.isArray(data.offers)) {
          setStoreOffers((prev) => mergeOffers(data.offers!, prev));
        }
      })
      .catch(() => {});
    const unsubOffers = safeSlug
      ? subscribePublicStoreOffers(
          safeSlug,
          (cloudOffers) => {
            if (alive) setStoreOffers((prev) => mergeOffers(cloudOffers, prev));
          },
          () => {}
        )
      : () => {};
    return () => {
      alive = false;
      unsubOffers();
    };
  }, [safeSlug]);

  // Rotate the 3 hero cover background images smoothly every 5 seconds
  useEffect(() => {
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % HERO_COVER_SLIDES.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const heroSlideCount = HERO_COVER_SLIDES.length;

  // Filters, search & sort
  const [search, setSearch] = useState('');
  const [selectedCats, setSelectedCats] = useState<string[]>([]);
  const [featuredCatFilter, setFeaturedCatFilter] = useState<FeaturedCategoryCard | null>(null);
  const [priceMin, setPriceMin] = useState('');
  const [priceMax, setPriceMax] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'newest' | 'price_asc' | 'price_desc' | 'name_asc'>('newest');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  // Wishlist & Cart
  const [wishlist, setWishlist] = useState<string[]>(() =>
    readJson<string[]>(WISHLIST_STORAGE_KEY, [])
  );
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>(() =>
    readJson<Record<string, number>>(`${CART_STORAGE_KEY}_${storeSlug}`, {})
  );
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<PublicStoreItemSnapshot | null>(null);
  const [storeDark, setStoreDark] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });
  const [customerAccount, setCustomerAccount] = useState<StoreCustomerProfile | null>(null);
  const [customerToken, setCustomerToken] = useState<string>('');
  const [accountTab, setAccountTab] = useState<AccountTabId>('profile');
  const [setPwdModalOpen, setSetPwdModalOpen] = useState(false);
  const [setPwdInfo, setSetPwdInfo] = useState<{ name: string; phone: string }>({ name: '', phone: '' });

  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, storeDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [storeDark]);

  useEffect(() => {
    let active = true;
    fetch('/api/store/customer/me')
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { ok?: boolean; customer?: StoreCustomerProfile };
        if (active && data.ok && data.customer) {
          setCustomerAccount(data.customer);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (customerAccount) {
      if (!custName) setCustName(customerAccount.name || '');
      if (!custPhone) setCustPhone(customerAccount.phone || '');
      const defAddr =
        customerAccount.addresses.find((a) => a.isDefault) || customerAccount.addresses[0];
      if (defAddr && !custAddress) {
        setCustAddress([defAddr.address, defAddr.area, defAddr.city].filter(Boolean).join(', '));
      }
    }
  }, [customerAccount]);

  useEffect(() => {
    writeJson(WISHLIST_STORAGE_KEY, wishlist);
  }, [wishlist]);

  useEffect(() => {
    if (safeSlug) writeJson(`${CART_STORAGE_KEY}_${safeSlug}`, cart);
  }, [cart, safeSlug]);

  // Checkout state
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup'>('delivery');
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custCity, setCustCity] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'bank_transfer'>('cod');
  const [selectedBankId, setSelectedBankId] = useState('');
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentSlip, setPaymentSlip] = useState('');
  const [paymentSlipName, setPaymentSlipName] = useState('');
  const [paymentSlipType, setPaymentSlipType] = useState('');
  const [paymentSlipSize, setPaymentSlipSize] = useState(0);
  const [cmsBankSettings, setCmsBankSettings] = useState<BankTransferSettings | null>(null);
  const [autoFollowOnOrder, setAutoFollowOnOrder] = useState(true);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [placedOrder, setPlacedOrder] = useState<OnlineStoreOrder | null>(null);
  const [copiedBankKey, setCopiedBankKey] = useState('');
  const [weightOverrideKg, setWeightOverrideKg] = useState<number | null>(null);
  const [deliveryFeeOverride, setDeliveryFeeOverride] = useState<number | null>(null);
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<DiscountCouponRecord | null>(null);
  const [couponError, setCouponError] = useState('');
  const [couponApplying, setCouponApplying] = useState(false);
  const paymentSlipInputRef = useRef<HTMLInputElement | null>(null);

  // Newsletter / Follow state
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterSaving, setNewsletterSaving] = useState(false);
  const [newsletterStatus, setNewsletterStatus] = useState('');
  const [, setFollowInfo] = useState<StoredFollowState | null>(() => {
    const map = readJson<Record<string, StoredFollowState>>(FOLLOW_STORAGE_KEY, {});
    return safeSlug ? map[safeSlug] || null : null;
  });

  // Account & Market Customer / Wholesale tracking
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [customerProfile, setCustomerProfile] = useState<MarketCustomerRecord | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [regName, setRegName] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regShopName, setRegShopName] = useState('');
  const [regAccountType, setRegAccountType] = useState<MarketCustomerAccountType>('retail');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState('');

  // Floating Chat (AI Shopping Assistant + Live Storekeeper Chat)
  const DEFAULT_AI_WELCOME: AiChatMessage = {
    id: 'welcome',
    role: 'assistant',
    text: 'Assalam o Alaikum! 😊 Main **IDAI STORES 43** ka *AI Sales Agent* hoon.\n\n- Roman Urdu, اردو ya English mein ==likh kar== ya **voice** bhej kar kuch bhi poochein\n- Koi bhi **image ya document** attach karein — main dekh kar jawab doon ga\n- Apna `Order ID` batayen to foran order status check karoon ga 📦',
    sentAt: new Date().toISOString(),
  };

  const [chatOpen, setChatOpen] = useState(false);
  const [chatMounted, setChatMounted] = useState(false);
  const [chatClosing, setChatClosing] = useState(false);
  const [chatExpanded, setChatExpanded] = useState(false);
  const [chatTab, setChatTab] = useState<'ai' | 'store'>('ai');
  const [aiSessionMeta, setAiSessionMeta] = useState<ClientAiSessionMeta>(() =>
    getOrCreateClientAiSessionMeta(false)
  );
  const [aiMessages, setAiMessages] = useState<AiChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem(AI_MESSAGES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as AiChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(-80);
      }
    } catch {
      // ignore storage errors
    }
    return [DEFAULT_AI_WELCOME];
  });
  const [aiInput, setAiInput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiStatusHint, setAiStatusHint] = useState('Typing reply...');
  const [aiPendingFile, setAiPendingFile] = useState<{
    file: File;
    previewUrl: string;
    name: string;
    mimeType: string;
    size: number;
    isImage: boolean;
  } | null>(null);
  const [liveChatThread, setLiveChatThread] = useState<StoreChatThread | null>(null);
  const [liveChatMessages, setLiveChatMessages] = useState<StoreChatMessage[]>([]);
  const [liveChatInput, setLiveChatInput] = useState('');
  const [liveChatSending, setLiveChatSending] = useState(false);
  const [liveChatUploading, setLiveChatUploading] = useState(false);
  const [clientChatId] = useState<string>(() => {
    const existing = localStorage.getItem(CHAT_ID_STORAGE_KEY);
    if (existing) return existing;
    const created = `cust_${uid()}`;
    try {
      localStorage.setItem(CHAT_ID_STORAGE_KEY, created);
    } catch {
      // ignore
    }
    return created;
  });
  // Restore persisted live chat messages for this visitor session
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`idai_live_chat_msgs_${clientChatId}`);
      if (saved) {
        const parsed = JSON.parse(saved) as StoreChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setLiveChatMessages(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, [clientChatId]);
  // Keep live chat session messages saved whenever updated (so closing box never loses them)
  useEffect(() => {
    if (liveChatMessages.length === 0) return;
    try {
      const compact = liveChatMessages.slice(-80).map((m) => ({
        ...m,
        audioUrl: m.audioUrl && m.audioUrl.length > 160000 ? undefined : m.audioUrl,
        attachmentUrl:
          m.attachmentUrl && m.attachmentUrl.length > 160000 ? undefined : m.attachmentUrl,
      }));
      localStorage.setItem(`idai_live_chat_msgs_${clientChatId}`, JSON.stringify(compact));
    } catch {
      // ignore storage quota errors
    }
  }, [liveChatMessages, clientChatId]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatWindowRef = useRef<HTMLDivElement | null>(null);
  const chatButtonsRef = useRef<HTMLDivElement | null>(null);
  const chatCloseTimerRef = useRef<number | null>(null);

  const openChatSmooth = (tab: 'ai' | 'store') => {
    if (chatCloseTimerRef.current !== null) {
      window.clearTimeout(chatCloseTimerRef.current);
      chatCloseTimerRef.current = null;
    }
    setChatTab(tab);
    setChatClosing(false);
    setChatMounted(true);
    setChatOpen(true);
  };

  const closeChatSmooth = () => {
    if (!chatMounted || chatClosing) return;
    setChatOpen(false);
    setChatClosing(true);
    if (chatCloseTimerRef.current !== null) {
      window.clearTimeout(chatCloseTimerRef.current);
    }
    chatCloseTimerRef.current = window.setTimeout(() => {
      setChatMounted(false);
      setChatClosing(false);
      chatCloseTimerRef.current = null;
    }, 235);
  };

  const handleStartNewAiChat = () => {
    const nextMeta = getOrCreateClientAiSessionMeta(true);
    setAiSessionMeta(nextMeta);
    setAiMessages([
      {
        ...DEFAULT_AI_WELCOME,
        id: `welcome_${uid()}`,
        sentAt: new Date().toISOString(),
      },
    ]);
    setAiPendingFile(null);
    setAiInput('');
    try {
      localStorage.removeItem(AI_MESSAGES_STORAGE_KEY);
    } catch {
      // ignore
    }
    showToast('New AI chat started');
  };

  // Persist current AI session chat in localStorage so closing & reopening keeps conversation intact
  useEffect(() => {
    try {
      const compact = aiMessages.slice(-60).map((m) => ({
        ...m,
        // Avoid blowing localStorage quota with giant base64 strings
        audioUrl: m.audioUrl && m.audioUrl.length > 180000 ? undefined : m.audioUrl,
        attachmentUrl:
          m.attachmentUrl && m.attachmentUrl.length > 180000 ? undefined : m.attachmentUrl,
      }));
      localStorage.setItem(AI_MESSAGES_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // ignore storage quota errors
    }
  }, [aiMessages]);

  // Clean up close timer on unmount
  useEffect(() => {
    return () => {
      if (chatCloseTimerRef.current !== null) {
        window.clearTimeout(chatCloseTimerRef.current);
      }
    };
  }, []);

  // Toast feedback
  const [toast, setToast] = useState('');
  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 3000);
  };

  // Load & subscribe storefront live from Firestore
  useEffect(() => {
    if (!safeSlug) {
      if (localPreviewBiz) setLoading(false);
      return;
    }
    let alive = true;
    if (!localPreviewBiz) setLoading(true);
    setLoadError('');

    fetchPublicStorefront(safeSlug)
      .then((res) => {
        if (!alive) return;
        setStore(res.store);
        setItems(res.items.filter((it) => it.visible !== false && !it.isDraft));
        setLoading(false);
      })
      .catch((err) => {
        if (!alive) return;
        if (!localPreviewBiz) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load store right now.');
        }
        setLoading(false);
      });

    const unsub = subscribePublicStorefrontLive(safeSlug, {
      onStore: (s) => {
        if (!alive) return;
        setStore(s);
        setLoading(false);
      },
      onItems: (list) => {
        if (!alive) return;
        setItems(list.filter((it) => it.visible !== false && !it.isDraft));
        setLoading(false);
      },
      onNotifications: () => {},
      onError: () => {
        if (alive) setLoading(false);
      },
    });

    return () => {
      alive = false;
      unsub();
    };
  }, [safeSlug, localPreviewBiz]);

  // Listen for Google Sign-in & track visiting customer in marketCustomers
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (!user || !user.emailVerified) {
        setCustomerProfile(null);
        return;
      }
      setRegName((prev) => prev || user.displayName || '');
      try {
        const existing = await fetchMarketCustomerByAuth(user.uid, user.email || '');
        if (existing) {
          setCustomerProfile(existing);
          setCustName((prev) => prev || existing.name || user.displayName || '');
          setCustPhone((prev) => prev || existing.mobile || '');
          setRegName(existing.name || user.displayName || '');
          setRegMobile(existing.mobile || '');
          setRegCity(existing.city || '');
          setRegShopName(existing.shopName || '');
          setRegAccountType(existing.accountType || 'retail');
          void touchMarketCustomerLogin(existing, user.uid).catch(() => {});
        } else {
          // Record visitor profile only if they complete quick registration or check out
          setCustName((prev) => prev || user.displayName || '');
        }
      } catch {
        // non-blocking
      }
    });
    return () => unsub();
  }, []);

  // Subscribe & poll live storekeeper chat thread (Firestore + server API so it works in ALL modes)
  const activeChatUid = fbUser?.uid || clientChatId;
  useEffect(() => {
    if (!safeSlug || !activeChatUid) return;
    let alive = true;
    const fetchServerMessages = async () => {
      try {
        const res = await fetch(
          `/api/store/chats/${encodeURIComponent(activeChatUid)}/messages?customerUid=${encodeURIComponent(activeChatUid)}`
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          thread?: StoreChatThread | null;
          messages?: StoreChatMessage[];
        };
        if (!alive || !data.ok) return;
        if (data.thread) {
          setLiveChatThread(data.thread);
        }
        if (Array.isArray(data.messages)) {
          setLiveChatMessages((prev) => {
            const byId = new Map<string, StoreChatMessage>();
            for (const m of prev) byId.set(m.msgId, m);
            for (const m of data.messages!) byId.set(m.msgId, m);
            return Array.from(byId.values()).sort(
              (a, b) => (Date.parse(a.sentAt) || 0) - (Date.parse(b.sentAt) || 0)
            );
          });
          if (chatOpen && chatTab === 'store' && (data.thread?.unreadByCustomer || 0) > 0) {
            void fetch(`/api/store/chats/${encodeURIComponent(activeChatUid)}/read`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ role: 'customer' }),
            }).catch(() => {});
          }
        }
      } catch {
        // non-blocking
      }
    };
    void fetchServerMessages();
    const intervalMs = chatOpen && chatTab === 'store' ? 3000 : 12000;
    const timer = window.setInterval(() => {
      void fetchServerMessages();
    }, intervalMs);

    let unsubThread = () => {};
    let unsubMsgs = () => {};
    if (chatOpen && chatTab === 'store') {
      unsubThread = subscribeCustomerStoreChatThread(safeSlug, activeChatUid, (thread) => {
        if (thread) setLiveChatThread(thread);
      });
      unsubMsgs = subscribeStoreChatMessages(safeSlug, activeChatUid, (msgs) => {
        if (msgs.length > 0) {
          setLiveChatMessages((prev) => {
            const byId = new Map<string, StoreChatMessage>();
            for (const m of prev) byId.set(m.msgId, m);
            for (const m of msgs) byId.set(m.msgId, m);
            return Array.from(byId.values()).sort(
              (a, b) => (Date.parse(a.sentAt) || 0) - (Date.parse(b.sentAt) || 0)
            );
          });
          void markStoreChatRead(safeSlug, activeChatUid, 'customer').catch(() => {});
        }
      });
    }
    return () => {
      alive = false;
      window.clearInterval(timer);
      unsubThread();
      unsubMsgs();
    };
  }, [chatOpen, chatTab, safeSlug, activeChatUid]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [aiMessages.length, aiBusy, liveChatMessages.length, chatTab, chatOpen]);

  // Auto-close chat when clicking outside the chat window (while keeping session chat saved)
  useEffect(() => {
    if (!chatOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      // Ignore clicks inside chat box or floating trigger buttons
      if (chatWindowRef.current?.contains(target)) return;
      if (chatButtonsRef.current?.contains(target)) return;
      // Ignore clicks inside image lightbox previews
      if (
        target instanceof HTMLElement &&
        (target.closest('[data-idai-lightbox="true"]') || target.closest('[role="dialog"]'))
      ) {
        return;
      }
      closeChatSmooth();
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [chatOpen, chatMounted, chatClosing]);

  // Load live CMS Bank Transfer settings whenever store slug changes or checkout opens
  useEffect(() => {
    let alive = true;
    const targetSlug = safeSlug || 'mybusiness';
    void fetchBankTransferSettings(targetSlug).then((res) => {
      if (alive) setCmsBankSettings(res);
    });
    return () => {
      alive = false;
    };
  }, [safeSlug, activePage]);

  // Preselect first online bank when available (CMS Bank Transfer settings take priority)
  const onlineBanks = useMemo(() => {
    const list = [...(store?.onlineBanks || [])];
    if (
      cmsBankSettings &&
      cmsBankSettings.enabled !== false &&
      (cmsBankSettings.bankName.trim() || cmsBankSettings.accountNumber.trim())
    ) {
      const cmsOption = {
        bankId: 'cms_bank_transfer',
        name: cmsBankSettings.bankName.trim() || 'Bank Transfer',
        accountOwner: cmsBankSettings.accountTitle.trim() || store?.storeName || 'IDAI STORES 43',
        accountNumber: cmsBankSettings.accountNumber.trim(),
        iban: cmsBankSettings.iban.trim() || undefined,
        notes: cmsBankSettings.instructions.trim() || undefined,
      };
      return [cmsOption, ...list.filter((b) => b.bankId !== 'cms_bank_transfer')];
    }
    return list;
  }, [store?.onlineBanks, store?.storeName, cmsBankSettings]);

  useEffect(() => {
    if (onlineBanks.length > 0 && !selectedBankId) {
      setSelectedBankId(onlineBanks[0].bankId);
    }
  }, [onlineBanks, selectedBankId]);

  const approvedWholesale = isApprovedWholesaleCustomer(customerProfile);

  // Dynamic live categories from uploaded store products
  const liveCategories = useMemo(() => {
    const map = new Map<string, number>();
    items.forEach((it) => {
      const cat = String(it.categoryName || '').trim();
      if (!cat) return;
      map.set(cat, (map.get(cat) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [items]);

  const getItemPricing = (it: PublicStoreItemSnapshot) => {
    const baseOnlinePrice = Math.max(0, Number(it.price) || 0);
    const webOriginalPrice = Math.max(0, Number(it.originalPrice) || 0);
    const hasWebDiscount = Boolean(
      it.showDiscountOnOnlineStore && webOriginalPrice > baseOnlinePrice
    );
    const res = resolveEffectiveCustomerPrice(
      baseOnlinePrice,
      it.wholesalePrice,
      customerProfile
    );
    const effectiveOriginal = hasWebDiscount ? webOriginalPrice : baseOnlinePrice;
    const isDiscounted = res.finalPrice < effectiveOriginal;
    const savingsPct =
      isDiscounted && effectiveOriginal > 0
        ? Math.max(1, Math.round(((effectiveOriginal - res.finalPrice) / effectiveOriginal) * 100))
        : 0;
    const discountLabel = hasWebDiscount
      ? it.discountType === 'flat' && Number(it.discountVal) > 0
        ? `-${currency} ${Number(it.discountVal).toLocaleString()}`
        : `${savingsPct}% OFF`
      : res.isWholesaleApplied && res.finalPrice < baseOnlinePrice
      ? t.specialPrice
      : '';
    return {
      price: res.finalPrice,
      originalPrice: effectiveOriginal,
      isSpecialPrice: isDiscounted,
      hasWebDiscount,
      savingsPct,
      discountLabel,
    };
  };

  // Filter & sort products
  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minVal = priceMin.trim() === '' ? null : Math.max(0, Number(priceMin) || 0);
    const maxVal = priceMax.trim() === '' ? null : Math.max(0, Number(priceMax) || 0);

    const list = items.filter((it) => {
      if (inStockOnly && !it.inStock) return false;
      const pricing = resolveEffectiveCustomerPrice(it.price, it.wholesalePrice, customerProfile);
      if (minVal !== null && pricing.finalPrice < minVal) return false;
      if (maxVal !== null && maxVal > 0 && pricing.finalPrice > maxVal) return false;
      if (selectedCats.length > 0) {
        const c = String(it.categoryName || '').trim();
        if (!selectedCats.includes(c)) return false;
      }
      if (featuredCatFilter) {
        const hay = `${it.categoryName || ''} ${it.name || ''} ${it.description || ''}`.toLowerCase();
        const matches = featuredCatFilter.matchTokens.some((tok) => hay.includes(tok));
        if (!matches) return false;
      }
      if (q) {
        const hay = `${it.name || ''} ${it.categoryName || ''} ${it.code || ''} ${it.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'price_asc') {
      return [...list].sort((a, b) => getItemPricing(a).price - getItemPricing(b).price);
    }
    if (sortBy === 'price_desc') {
      return [...list].sort((a, b) => getItemPricing(b).price - getItemPricing(a).price);
    }
    if (sortBy === 'name_asc') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    return list;
  }, [items, search, selectedCats, featuredCatFilter, priceMin, priceMax, inStockOnly, sortBy, customerProfile]);

  const wishlistItems = useMemo(
    () => items.filter((it) => wishlist.includes(it.itemId)),
    [items, wishlist]
  );

  const cartEntries = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([itemId, qty]) => {
        const item = items.find((i) => i.itemId === itemId);
        if (!item) return null;
        const pricing = getItemPricing(item);
        return { item, qty, unitPrice: pricing.price, lineTotal: pricing.price * qty };
      })
      .filter(Boolean) as Array<{
      item: PublicStoreItemSnapshot;
      qty: number;
      unitPrice: number;
      lineTotal: number;
    }>;
  }, [cart, items, customerProfile]);

  // Prune stale/deleted cart item IDs once catalog finishes loading so counts never mismatch
  useEffect(() => {
    if (loading || items.length === 0) return;
    const validIds = new Set(items.map((i) => i.itemId));
    setCart((prev) => {
      const keys = Object.keys(prev);
      const hasStale = keys.some((k) => !validIds.has(k) || !(prev[k] > 0));
      if (!hasStale) return prev;
      const next: Record<string, number> = {};
      for (const k of keys) {
        if (validIds.has(k) && prev[k] > 0) next[k] = prev[k];
      }
      return next;
    });
  }, [loading, items]);

  const cartCount = useMemo(() => cartEntries.reduce((sum, e) => sum + e.qty, 0), [cartEntries]);
  const cartSubtotal = useMemo(() => cartEntries.reduce((sum, e) => sum + e.lineTotal, 0), [cartEntries]);

  const storeWeightRates = useMemo(
    () => ({
      rate500g: store?.deliveryRate500g,
      rate1kg: store?.deliveryRate1kg,
      rateExtraPerKg: store?.deliveryRateExtraPerKg,
    }),
    [store?.deliveryRate500g, store?.deliveryRate1kg, store?.deliveryRateExtraPerKg]
  );

  const weightSummary = useMemo(
    () =>
      calculateCartWeightSummary(
        cartEntries.map((e) => ({ weight: e.item.weight, qty: e.qty })),
        storeWeightRates
      ),
    [cartEntries, storeWeightRates]
  );

  const effectiveWeightKg = weightSummary.totalWeightKg;

  const suggestedWeightFee = useMemo(
    () => calculateWeightBasedDeliveryFee(effectiveWeightKg, storeWeightRates),
    [effectiveWeightKg, storeWeightRates]
  );

  const defaultStoreDeliveryFee = useMemo(() => {
    if (!store) return 0;
    return calculateOnlineDeliveryCharge(
      {
        deliveryChargesEnabled: store.deliveryChargesEnabled,
        deliveryCharge: store.deliveryCharge,
        freeDeliveryMinOrder: store.freeDeliveryMinOrder,
        allowPickupNoDelivery: store.allowPickupNoDelivery,
      },
      cartSubtotal,
      deliveryType
    );
  }, [store, cartSubtotal, deliveryType]);

  const deliveryFee = useMemo(() => {
    if (store?.deliveryChargesEnabled === false) return 0;
    if (deliveryType === 'pickup' && store?.allowPickupNoDelivery !== false) return 0;
    if (cartSubtotal <= 0) return 0;
    const freeMin = Math.max(0, Number(store?.freeDeliveryMinOrder) || 0);
    if (freeMin > 0 && cartSubtotal >= freeMin) return 0;
    if (suggestedWeightFee > 0) return suggestedWeightFee;
    return defaultStoreDeliveryFee;
  }, [store, cartSubtotal, deliveryType, suggestedWeightFee, defaultStoreDeliveryFee]);

  const couponDiscountAmount = useMemo(() => {
    if (!appliedCoupon || cartSubtotal <= 0) return 0;
    const minOrder = Math.max(0, Number(appliedCoupon.minOrder) || 0);
    if (minOrder > 0 && cartSubtotal < minOrder) return 0;
    const pct = Math.max(0, Math.min(100, Number(appliedCoupon.discountPct) || 0));
    let amt = Math.round((cartSubtotal * pct) / 100);
    const maxDisc = Math.max(0, Number(appliedCoupon.maxDiscount) || 0);
    if (maxDisc > 0 && amt > maxDisc) amt = maxDisc;
    return Math.min(cartSubtotal, Math.max(0, amt));
  }, [appliedCoupon, cartSubtotal]);

  const grandTotal = Math.max(0, cartSubtotal - couponDiscountAmount + deliveryFee);

  const handleApplyCoupon = async () => {
    const clean = couponCodeInput.trim().toUpperCase();
    if (!clean) {
      setCouponError('Please enter a promo code.');
      return;
    }
    setCouponApplying(true);
    setCouponError('');
    try {
      // 1. Validate against server coupon API
      const res = await fetch(
        `/api/store/coupons?code=${encodeURIComponent(clean)}&subtotal=${encodeURIComponent(String(cartSubtotal))}`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          coupon?: DiscountCouponRecord;
          error?: string;
        };
        if (data.ok && data.coupon) {
          setAppliedCoupon(data.coupon);
          setCouponError('');
          showToast(`Coupon ${data.coupon.code} (${data.coupon.discountPct}% OFF) applied!`);
          return;
        }
      }
      // 2. Fallback to same-browser localStorage preview coupons if server doesn't have it yet
      const localList = [
        ...loadLocalStoreCoupons(),
        ...(loadLocalStorePreview()?.discountCoupons || []),
      ];
      const check = validateCouponForSubtotal(clean, cartSubtotal, localList);
      if (check.ok && check.coupon) {
        setAppliedCoupon(check.coupon);
        setCouponError('');
        showToast(`Coupon ${check.coupon.code} (${check.coupon.discountPct}% OFF) applied!`);
        return;
      }
      setAppliedCoupon(null);
      if (res.status >= 400 && res.status < 500) {
        try {
          const errData = (await res.json()) as { error?: string };
          setCouponError(errData.error || check.error || 'Invalid promo code.');
          return;
        } catch {
          // fall through
        }
      }
      setCouponError(check.error || 'Invalid promo code.');
    } catch {
      const localList = [
        ...loadLocalStoreCoupons(),
        ...(loadLocalStorePreview()?.discountCoupons || []),
      ];
      const check = validateCouponForSubtotal(clean, cartSubtotal, localList);
      if (check.ok && check.coupon) {
        setAppliedCoupon(check.coupon);
        setCouponError('');
        showToast(`Coupon ${check.coupon.code} (${check.coupon.discountPct}% OFF) applied!`);
      } else {
        setAppliedCoupon(null);
        setCouponError(check.error || 'Unable to verify promo code.');
      }
    } finally {
      setCouponApplying(false);
    }
  };

  const storePhone = store?.phone || '+92 3006314343';
  const contactPhoneDisplay = (() => {
    const digits = storePhone.replace(/\D/g, '');
    if (digits === '923006314343' || digits === '03006314343' || digits === '3006314343') {
      return '+92 3006314343';
    }
    return storePhone;
  })();
  const waNumber = (() => {
    const digits = storePhone.replace(/[^\d]/g, '');
    if (!digits) return '923006314343';
    if (digits.startsWith('0') && digits.length === 11) return `92${digits.slice(1)}`;
    return digits;
  })();
  const storeEmail = (store?.email || '').trim() || 'idaistores43@gmail.com';
  const storeAddress = store?.address || 'Serving customers across Pakistan';
  const contactVisitAddress =
    store?.address && store.address.trim() && store.address.trim() !== 'Serving customers across Pakistan'
      ? store.address.trim()
      : 'Kundan Sian, Daska, Punjab, Pakistan';
  const contactMapQuery = encodeURIComponent(contactVisitAddress);
  const storeName = store?.storeName || 'IDAI STORES 43';
  const currency = store?.currency || 'PKR';

  const routePrefix = useBrandPrefix ? '/idaistores43' : '';

  const pushStoreUrl = (page: StorePage, productHandle?: string) => {
    if (!syncUrlPath || typeof window === 'undefined') return;
    let nextPath = `${routePrefix}/home`;
    if (page === 'shop') nextPath = `${routePrefix}/shop`;
    else if (page === 'offers') nextPath = `${routePrefix}/offers`;
    else if (page === 'about') nextPath = `${routePrefix}/about`;
    else if (page === 'contact') nextPath = `${routePrefix}/contact`;
    else if (page === 'account') nextPath = `${routePrefix}/account`;
    else if (page === 'checkout') nextPath = `${routePrefix}/checkout`;
    else if (page === 'product' && productHandle) {
      nextPath = `${routePrefix}/product/${encodeURIComponent(productHandle)}`;
    }
    if (window.location.pathname !== nextPath) {
      window.history.pushState({ page, productHandle }, '', nextPath);
    }
  };

  useEffect(() => {
    if (!initialProductHandle || items.length === 0) return;
    const target = items.find(
      (it) =>
        (it.urlHandle || '').toLowerCase() === initialProductHandle.toLowerCase() ||
        it.itemId.toLowerCase() === initialProductHandle.toLowerCase()
    );
    if (target) {
      setSelectedProduct(target);
      setActivePage('product');
    }
  }, [initialProductHandle, items]);

  useEffect(() => {
    if (!syncUrlPath || typeof window === 'undefined') return;
    const onPop = () => {
      const p = (window.location.pathname || '').replace(/^\/idaistores43/i, '').replace(/\/+$/, '').toLowerCase();
      if (p === '/shop') setActivePage('shop');
      else if (p === '/offers') setActivePage('offers');
      else if (p === '/about') setActivePage('about');
      else if (p === '/contact') setActivePage('contact');
      else if (p === '/account') setActivePage('account');
      else if (p === '/checkout') setActivePage('checkout');
      else if (!p.startsWith('/product/')) setActivePage('home');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [syncUrlPath]);

  const navigateToPage = (page: StorePage, targetAnchor?: string, productHandle?: string) => {
    setActivePage(page);
    setHeaderVisible(true);
    pushStoreUrl(page, productHandle);
    if (targetAnchor) {
      window.setTimeout(() => {
        const el = document.getElementById(targetAnchor);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const openProductPage = (item: PublicStoreItemSnapshot) => {
    setSelectedProduct(item);
    navigateToPage('product', undefined, item.urlHandle || item.itemId);
  };

  const newArrivalItems = useMemo(
    () => items.filter((it) => it.isNewArrival === true),
    [items]
  );

  const bestSellingItems = useMemo(
    () => items.filter((it) => it.isBestSelling === true),
    [items]
  );

  // Only display products explicitly marked as New Arrival or Best Selling in Trending Now.
  const trendingItems = useMemo(
    () => items.filter((it) => it.isBestSelling || it.isNewArrival).slice(0, 12),
    [items]
  );

  const scrollTo = (id: string) => {
    if (id === 'shop') {
      navigateToPage('shop');
      return;
    }
    if (id === 'about') {
      navigateToPage('about');
      return;
    }
    if (id === 'contact') {
      navigateToPage('contact');
      return;
    }
    if (activePage !== 'home') {
      navigateToPage('home', id);
      return;
    }
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError('');
    setContactNotice('');
    const name = contactName.trim();
    const email = contactEmail.trim();
    const message = contactMessage.trim();
    if (!name || name.length < 2) {
      setContactError('Please enter your name.');
      return;
    }
    if (!email || !email.includes('@')) {
      setContactError('Please enter a valid email address.');
      return;
    }
    if (!message || message.length < 5) {
      setContactError('Please write how we can help you.');
      return;
    }
    setContactSending(true);
    try {
      const chatPayload = {
        chatId: fbUser?.uid || clientChatId,
        storeSlug: safeSlug || 'mybusiness',
        storeName,
        customerUid: fbUser?.uid || clientChatId,
        customerName: name,
        customerEmail: email,
        customerPhone: customerProfile?.mobile || undefined,
        senderUid: fbUser?.uid || clientChatId,
        senderRole: 'customer' as const,
        senderName: name,
        text: `[Contact Form - ${email}]\n${message}`,
      };
      await fetch('/api/store/chats/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(chatPayload),
      });
      if (safeSlug) {
        void sendStoreChatMessage(chatPayload).catch(() => {});
      }
      setContactName('');
      setContactEmail('');
      setContactMessage('');
      setContactNotice('Message sent! Our team will reply in Live Chat soon.');
      showToast('Message sent to IDAI STORES 43!');
    } catch {
      setContactError('Could not send message right now. Please try Live Chat.');
    } finally {
      setContactSending(false);
    }
  };

  const clearAllFilters = () => {
    setSelectedCats([]);
    setFeaturedCatFilter(null);
    setPriceMin('');
    setPriceMax('');
    setInStockOnly(false);
    setSearch('');
  };

  const handleToggleCategory = (catName: string) => {
    setFeaturedCatFilter(null);
    setSelectedCats((prev) =>
      prev.includes(catName) ? prev.filter((c) => c !== catName) : [...prev, catName]
    );
  };

  const handleFeaturedCategoryClick = (cat: FeaturedCategoryCard) => {
    setSelectedCats([]);
    setFeaturedCatFilter(cat);
    navigateToPage('shop');
  };

  const handleSlideCta = () => {
    clearAllFilters();
    navigateToPage('shop');
  };

  const toggleWishlist = (itemId: string) => {
    setWishlist((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  };

  const addToCart = (item: PublicStoreItemSnapshot, qty = 1, goToCheckout = false) => {
    setCart((prev) => ({ ...prev, [item.itemId]: (prev[item.itemId] || 0) + qty }));
    if (goToCheckout) {
      setPlacedOrder(null);
      setOrderError('');
      setCartOpen(false);
      navigateToPage('checkout');
    } else {
      showToast(
        item.inStock
          ? `${item.name} added to cart`
          : `${item.name} added to cart (Pre-Order)`
      );
    }
  };

  const updateCartQty = (itemId: string, delta: number) => {
    setCart((prev) => {
      const nextQty = (prev[itemId] || 0) + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: nextQty };
    });
  };

  const handlePaymentSlipChange = async (file?: File) => {
    if (!file) return;
    setOrderError('');
    try {
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      if (isPdf) {
        if (file.size > 5 * 1024 * 1024) {
          setOrderError('PDF receipt is too large (max 5 MB).');
          return;
        }
        try {
          const uploaded = await uploadFileToFirebaseStorage(
            file,
            'receipts',
            safeSlug || 'mybusiness',
            { compress: false }
          );
          setPaymentSlip(uploaded.url);
          setPaymentSlipName(file.name || 'payment-receipt.pdf');
          setPaymentSlipType('application/pdf');
          setPaymentSlipSize(uploaded.size);
          showToast('Payment receipt attached');
          return;
        } catch {
          if (file.size > 320 * 1024) {
            setOrderError('PDF receipt is too large (max 320 KB). Please upload a screenshot image instead.');
            return;
          }
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('read_failed'));
            reader.readAsDataURL(file);
          });
          setPaymentSlip(dataUrl);
          setPaymentSlipName(file.name || 'payment-receipt.pdf');
          setPaymentSlipType('application/pdf');
          setPaymentSlipSize(file.size);
          showToast('Payment receipt attached');
          return;
        }
      }
      const res = await uploadImageWithFallback(
        file,
        'receipts',
        safeSlug || 'mybusiness',
        72000,
        960
      );
      setPaymentSlip(res.url);
      setPaymentSlipName(file.name || 'payment-screenshot.jpg');
      setPaymentSlipType(res.contentType || file.type || 'image/jpeg');
      setPaymentSlipSize(res.size || file.size);
      showToast('Payment screenshot attached');
    } catch {
      setOrderError('Could not read payment slip file. Please try another screenshot.');
    }
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrderError('');
    if (!store || !safeSlug) {
      setOrderError('Store is still loading. Please try again.');
      return;
    }
    if (cartEntries.length === 0) {
      setOrderError('Your cart is empty.');
      return;
    }
    const cleanName = custName.trim();
    const cleanPhone = custPhone.trim();
    const cleanCity = custCity.trim();
    const rawAddr = custAddress.trim();
    const cleanAddr =
      deliveryType === 'pickup'
        ? 'Store Pickup'
        : cleanCity && !rawAddr.toLowerCase().includes(cleanCity.toLowerCase())
        ? `${rawAddr}, ${cleanCity}`
        : rawAddr;
    if (!cleanName || cleanName.length < 2) {
      setOrderError('Please enter your full name.');
      return;
    }
    if (!cleanPhone || cleanPhone.length < 6) {
      setOrderError('Please enter a valid mobile/WhatsApp number.');
      return;
    }
    if (deliveryType === 'delivery' && rawAddr.length < 4) {
      setOrderError('Please enter your delivery address.');
      return;
    }

    const chosenBank =
      paymentMethod === 'bank_transfer'
        ? onlineBanks.find((b) => b.bankId === selectedBankId) || onlineBanks[0]
        : undefined;

    if (paymentMethod === 'bank_transfer' && !chosenBank && !paymentSlip && !paymentRef.trim()) {
      setOrderError('Please attach your bank transfer screenshot or enter a payment note.');
      return;
    }

    setPlacingOrder(true);
    try {
      const orderId = `ord_${uid()}`;
      const orderNo = `ONL-${Date.now().toString().slice(-6)}`;
      const nowMs = Date.now();
      const orderObj: OnlineStoreOrder = {
        id: orderId,
        orderNo,
        orderRefId: orderId,
        placedAt: `${todayStr()} ${nowTimeStr()}`,
        date: todayStr(),
        status: 'Open',
        customerName: cleanName,
        address: cleanAddr,
        phone: cleanPhone,
        deliveryType,
        items: cartEntries.map((entry) => ({
          itemId: entry.item.itemId,
          name: entry.item.name,
          qty: entry.qty,
          price: entry.unitPrice,
          total: entry.lineTotal,
          image: entry.item.images?.[0] || entry.item.image || undefined,
        })),
        subtotal: cartSubtotal,
        discount: couponDiscountAmount,
        otherCharges: deliveryFee,
        total: grandTotal,
        customerEmail: custEmail.trim() || fbUser?.email || customerProfile?.email || undefined,
        customerUid: fbUser?.uid || undefined,
        customerType: approvedWholesale ? 'wholesale' : 'retail',
        wholesaleId: approvedWholesale ? customerProfile?.wholesaleId : undefined,
        paymentMethod,
        paymentBankId: chosenBank?.bankId,
        paymentBankName: chosenBank?.name,
        paymentBankTitle: chosenBank?.accountOwner,
        paymentBankAccountNo: chosenBank?.accountNumber,
        paymentBankIban: chosenBank?.iban,
        paymentRef: paymentRef.trim() || undefined,
        paymentSlip: paymentSlip || undefined,
        totalWeightKg: weightSummary.totalWeightKg,
        weightEdited: false,
        deliveryChargeEdited: false,
        deliverySuggestedFee: suggestedWeightFee,
        couponCode: appliedCoupon?.code || undefined,
        couponDiscountPct: appliedCoupon?.discountPct || undefined,
        updatedAt: nowMs,
      };

      // 1. ALWAYS save immediately into same-browser localStorage queue + shared server orders API
      //    so CMS ALWAYS receives every order in both /admin email+password mode and cloud mode.
      upsertLocalStoreOrder(orderObj);
      try {
        await fetch('/api/store/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ storeSlug: safeSlug, order: orderObj }),
        });
      } catch {
        // non-blocking; localStorage mirror already holds the order
      }

      // 2. Best-effort Firestore cloud order write (never blocks checkout if store doc isn't published)
      try {
        await createPublicStoreOrderInCloud(safeSlug, orderObj);
      } catch {
        // server & local queues already captured this order
      }

      // 2b. If customer selected Bank Transfer, save proof + note + exact order number/ID to CMS Bank Transfer page
      if (paymentMethod === 'bank_transfer') {
        try {
          await submitBankTransferProof({
            storeSlug: safeSlug,
            orderId,
            orderNo,
            customerName: cleanName,
            customerPhone: cleanPhone,
            customerEmail: custEmail.trim() || fbUser?.email || customerProfile?.email || '',
            amount: grandTotal,
            bankName: chosenBank?.name || cmsBankSettings?.bankName || 'Bank Transfer',
            accountTitle: chosenBank?.accountOwner || cmsBankSettings?.accountTitle || '',
            accountNumber: chosenBank?.accountNumber || cmsBankSettings?.accountNumber || '',
            iban: chosenBank?.iban || cmsBankSettings?.iban || '',
            note: paymentRef.trim(),
            attachmentUrl: paymentSlip || '',
            attachmentName: paymentSlipName || (paymentSlip ? `order-${orderNo}-slip.jpg` : ''),
            attachmentType: paymentSlipType || '',
            attachmentSize: paymentSlipSize || 0,
          });
        } catch {
          // non-blocking; order record already saved
        }
        setPaymentSlip('');
        setPaymentSlipName('');
        setPaymentSlipType('');
        setPaymentSlipSize(0);
        setPaymentRef('');
      }

      // Keep Market Customers & Wholesales updated automatically for signed-in shoppers
      if (fbUser?.uid && fbUser.emailVerified) {
        try {
          let activeProf = customerProfile;
          if (!activeProf) {
            const saved = await saveSelfMarketCustomerProfile({
              uid: fbUser.uid,
              email: fbUser.email || '',
              name: cleanName,
              mobile: cleanPhone,
              city: cleanAddr,
              accountType: 'retail',
              existing: null,
            });
            setCustomerProfile(saved);
            activeProf = saved;
          }
          await incrementMarketCustomerOrderCount(activeProf, 1);
        } catch {
          // non-blocking
        }
      }

      if (autoFollowOnOrder) {
        const folId = `fol_${cleanPhone.replace(/\D/g, '').slice(-10) || uid()}`;
        const follower: OnlineStoreFollower = {
          id: folId,
          name: cleanName,
          phone: cleanPhone,
          email: fbUser?.email || undefined,
          followedAt: `${todayStr()} ${nowTimeStr()}`,
          date: todayStr(),
          notifyWhatsApp: true,
          notifyBrowser: true,
          active: true,
        };
        void createPublicStoreFollowerInCloud(safeSlug, follower)
          .then(() => {
            const map = readJson<Record<string, StoredFollowState>>(FOLLOW_STORAGE_KEY, {});
            const entry: StoredFollowState = {
              followerId: folId,
              name: cleanName,
              phone: cleanPhone,
              email: fbUser?.email || undefined,
              followedAt: follower.followedAt,
            };
            map[safeSlug] = entry;
            writeJson(FOLLOW_STORAGE_KEY, map);
            setFollowInfo(entry);
          })
          .catch(() => {});
      }

      // Auto-create / link customer account for phone+password login & order tracking
      try {
        const syncHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
        if (customerToken) syncHeaders.Authorization = `Bearer ${customerToken}`;
        const syncRes = await fetch('/api/store/customer/checkout-sync', {
          method: 'POST',
          headers: syncHeaders,
          body: JSON.stringify({
            name: cleanName,
            phone: cleanPhone,
            email: fbUser?.email || customerAccount?.email || '',
            address: cleanAddr,
            city: '',
            order: {
              id: orderNo,
              storeSlug: safeSlug,
              date: todayStr(),
              createdAt: new Date().toISOString(),
              status: 'Pending',
              paymentMethod: paymentMethod === 'bank_transfer' ? 'Bank Transfer' : 'Cash on Delivery',
              customerName: cleanName,
              phone: cleanPhone,
              email: fbUser?.email || customerAccount?.email || '',
              address: cleanAddr,
              subtotal: cartSubtotal,
              deliveryFee,
              total: grandTotal,
              items: cartEntries.map((entry) => ({
                itemId: entry.item.itemId,
                name: entry.item.name,
                qty: entry.qty,
                unit: entry.item.unit || 'PCS',
                price: entry.unitPrice,
                image: entry.item.image || '',
                brand: entry.item.brand || '',
              })),
            },
          }),
        });
        if (syncRes.ok) {
          const syncData = (await syncRes.json()) as {
            ok?: boolean;
            token?: string;
            needsPasswordSetup?: boolean;
            customer?: StoreCustomerProfile;
          };
          if (syncData.ok && syncData.customer) {
            setCustomerAccount(syncData.customer);
            if (syncData.token) setCustomerToken(syncData.token);
            if (syncData.needsPasswordSetup) {
              setSetPwdInfo({ name: cleanName, phone: cleanPhone });
              setSetPwdModalOpen(true);
            }
          }
        }
      } catch {
        // non-blocking
      }

      setPlacedOrder(orderObj);
      setCart({});
      setPaymentRef('');
      setPaymentSlip('');
      setAppliedCoupon(null);
      setCouponCodeInput('');
      setCouponError('');
      setWeightOverrideKg(null);
      setDeliveryFeeOverride(null);
      showToast(`Order ${orderNo} placed successfully!`);
    } catch (err) {
      setOrderError(
        err instanceof Error ? err.message : 'Failed to place order. Please try again.'
      );
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleNewsletterJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = newsletterEmail.trim();
    if (!email || !email.includes('@')) {
      setNewsletterStatus('Please enter a valid email address.');
      return;
    }
    if (!safeSlug) return;
    setNewsletterSaving(true);
    setNewsletterStatus('');
    try {
      const folId = `news_${uid()}`;
      await createPublicStoreFollowerInCloud(safeSlug, {
        id: folId,
        name: email.split('@')[0] || 'Subscriber',
        phone: '000',
        email,
        followedAt: `${todayStr()} ${nowTimeStr()}`,
        date: todayStr(),
        notifyWhatsApp: false,
        notifyBrowser: true,
        active: true,
      });
      setNewsletterEmail('');
      setNewsletterStatus(t.joined);
      showToast('Thank you for joining our list!');
    } catch {
      setNewsletterStatus('Could not subscribe right now.');
    } finally {
      setNewsletterSaving(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      const user = await signInMarketCustomerWithGoogle();
      setFbUser(user);
      const existing = await fetchMarketCustomerByAuth(user.uid, user.email || '');
      if (existing) {
        setCustomerProfile(existing);
        setCustName(existing.name || user.displayName || '');
        setCustPhone(existing.mobile || '');
        setRegName(existing.name || user.displayName || '');
        setRegMobile(existing.mobile || '');
        setRegCity(existing.city || '');
        setRegShopName(existing.shopName || '');
        setRegAccountType(existing.accountType || 'retail');
        await touchMarketCustomerLogin(existing, user.uid).catch(() => {});
        showToast(`Welcome back, ${existing.name || user.displayName || 'Customer'}!`);
      } else {
        setRegName(user.displayName || '');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveCustomerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbUser) return;
    setAuthError('');
    setProfileNotice('');
    if (!regName.trim() || !regMobile.trim()) {
      setAuthError('Please enter your Name and Mobile number.');
      return;
    }
    setSavingProfile(true);
    try {
      const saved = await saveSelfMarketCustomerProfile({
        uid: fbUser.uid,
        email: fbUser.email || '',
        name: regName.trim(),
        mobile: regMobile.trim(),
        city: regCity.trim(),
        shopName: regShopName.trim(),
        accountType: regAccountType,
        existing: customerProfile,
      });
      setCustomerProfile(saved);
      setCustName(saved.name);
      setCustPhone(saved.mobile);
      setProfileNotice(
        regAccountType === 'wholesale' && saved.wholesaleStatus !== 'approved'
          ? 'Profile saved! Your Wholesale Reseller ID request is pending approval.'
          : 'Customer profile saved!'
      );
      showToast('Profile saved');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAiFileSelected = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      showToast('File size must be under 5 MB.');
      return;
    }
    try {
      const isImage = Boolean(file.type && file.type.startsWith('image/'));
      let previewUrl = '';
      let mimeType = (file.type || 'application/octet-stream').split(';')[0].trim().toLowerCase();
      if (isImage) {
        previewUrl = await readAndCompressImageFile(file, 210000, 1180);
        mimeType = 'image/jpeg';
      } else {
        previewUrl = await blobToDataUrl(file);
      }
      setAiPendingFile({
        file,
        previewUrl,
        name: file.name || 'attachment',
        mimeType,
        size: file.size,
        isImage,
      });
    } catch {
      showToast('Could not read the selected file.');
    }
  };

  const submitAiQuery = async (opts: {
    text?: string;
    voice?: RecordedVoicePayload;
  }) => {
    const text = (opts.text || '').trim();
    const pendingFile = aiPendingFile;
    if ((!text && !opts.voice && !pendingFile) || aiBusy) return;

    const userSentAt = new Date().toISOString();
    const userMsgId = `u_${uid()}`;
    const userMsg: AiChatMessage = {
      id: userMsgId,
      role: 'user',
      text: text || (opts.voice ? 'Voice message' : pendingFile ? `Sent: ${pendingFile.name}` : ''),
      audioUrl: opts.voice?.dataUrl,
      attachmentUrl: pendingFile?.previewUrl,
      attachmentName: pendingFile?.name,
      attachmentType: pendingFile?.mimeType,
      attachmentSize: pendingFile?.size,
      sentAt: userSentAt,
    };

    const hadOnlyWelcome = aiMessages.filter((m) => m.id !== 'welcome' && !m.id.startsWith('welcome_')).length === 0;
    const nextMessageCount = aiMessages.length + 2;

    setAiMessages((prev) => [...prev, userMsg]);
    if (text) setAiInput('');
    if (pendingFile) setAiPendingFile(null);
    setAiStatusHint(
      opts.voice
        ? 'Listening to voice...'
        : pendingFile?.isImage
          ? 'Inspecting image...'
          : pendingFile
            ? 'Reading document...'
            : /order|ord|status|track|invoice|inv|#\d/i.test(text)
              ? 'Checking order status...'
              : 'Typing reply...'
    );
    setAiBusy(true);

    try {
      const res = await fetch('/api/market/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          audioBase64: opts.voice ? opts.voice.dataUrl : undefined,
          audioMimeType: opts.voice ? opts.voice.mimeType : undefined,
          attachmentBase64: pendingFile ? pendingFile.previewUrl : undefined,
          attachmentMimeType: pendingFile ? pendingFile.mimeType : undefined,
          attachmentName: pendingFile ? pendingFile.name : undefined,
          activeStoreName: storeName,
          history: aiMessages.slice(-8).map((m) => ({
            role: m.role,
            text: m.transcript || m.text,
          })),
          offers: storeOffers.slice(0, 25).map((o) => ({
            title: o.title,
            discountText: o.discountText,
            description: o.description,
            expiresAt: o.expiresAt,
            active: o.active,
          })),
          products: items.slice(0, 240).map((it) => {
            const pInfo = getItemPricing(it);
            return {
              itemId: it.itemId,
              name: it.name,
              categoryName: it.categoryName,
              price: pInfo.price,
              originalPrice: pInfo.isSpecialPrice ? pInfo.originalPrice : undefined,
              discountVal: it.showDiscountOnOnlineStore ? it.discountVal : undefined,
              discountType: it.showDiscountOnOnlineStore ? it.discountType : undefined,
              showDiscountOnOnlineStore: Boolean(it.showDiscountOnOnlineStore),
              wholesalePrice: it.wholesalePrice,
              currency: store?.currency || 'PKR',
              unit: it.unit || 'PCS',
              inStock: it.inStock,
              code: it.code,
              brand: it.brand,
              weight: it.weight,
              shortDescription: it.shortDescription,
              description: it.description,
              isNewArrival: Boolean(it.isNewArrival),
              isBestSelling: Boolean(it.isBestSelling),
              itemType: it.itemType || 'product',
              storeName,
              storeSlug: safeSlug || 'mybusiness',
            };
          }),
          stores: [
            {
              storeName,
              storeSlug: safeSlug || 'mybusiness',
              phone: storePhone,
              address: storeAddress,
              deliveryCharge: Number(store?.deliveryCharge || 0),
              deliveryRate500g: store?.deliveryRate500g ?? 300,
              deliveryRate1kg: store?.deliveryRate1kg ?? 350,
              deliveryRateExtraPerKg: store?.deliveryRateExtraPerKg ?? 100,
              freeDeliveryMinOrder: Number(store?.freeDeliveryMinOrder || 0),
              allowPickupNoDelivery: store?.allowPickupNoDelivery !== false,
            },
          ],
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        reply?: string;
        transcript?: string;
        orderLookedUp?: boolean;
        suggestedItems?: { storeSlug: string; itemId: string; reason: string }[];
        error?: string;
      };
      const aiSentAt = new Date().toISOString();
      const replyText =
        data.reply ||
        data.error ||
        'Sorry, I could not answer right now. Please open Live Chat to message our store team.';
      const aiMsgId = `a_${uid()}`;
      const aiMsg: AiChatMessage = {
        id: aiMsgId,
        role: 'assistant',
        text: replyText,
        orderLookedUp: Boolean(data.orderLookedUp),
        sentAt: aiSentAt,
        suggestedItems: Array.isArray(data.suggestedItems) ? data.suggestedItems : [],
      };
      if (data.transcript) {
        setAiMessages((prev) =>
          prev.map((m) => (m.id === userMsgId ? { ...m, transcript: data.transcript } : m))
        );
      }
      setAiMessages((prev) => [...prev, aiMsg]);

      // Permanently log every conversation turn to the CMS "AI Sales Agent" page
      void persistAiSalesTurn({
        storeSlug: safeSlug || 'mybusiness',
        sessionMeta: aiSessionMeta,
        customerName: customerProfile?.name || custName || fbUser?.displayName || 'Website Visitor',
        customerEmail: fbUser?.email || customerProfile?.email || '',
        customerPhone: customerProfile?.mobile || custPhone || '',
        customerUid: fbUser?.uid || '',
        isFirstTurn: hadOnlyWelcome,
        messageCountAfter: nextMessageCount,
        hasOrderLookup: Boolean(data.orderLookedUp),
        userMsg: {
          msgId: userMsgId,
          role: 'user',
          text: userMsg.text,
          transcript: data.transcript || undefined,
          audioUrl: userMsg.audioUrl,
          attachmentUrl: userMsg.attachmentUrl,
          attachmentName: userMsg.attachmentName,
          attachmentType: userMsg.attachmentType,
          attachmentSize: userMsg.attachmentSize,
          sentAt: userSentAt,
        },
        assistantMsg: {
          msgId: aiMsgId,
          role: 'assistant',
          text: replyText,
          orderLookedUp: Boolean(data.orderLookedUp),
          sentAt: aiSentAt,
        },
      });
    } catch {
      const errMsg = 'Network issue. Aap Live Chat tab se humari store team se seedha rabta kar sakte hain.';
      setAiMessages((prev) => [
        ...prev,
        {
          id: `a_${uid()}`,
          role: 'assistant',
          text: errMsg,
          sentAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setAiBusy(false);
    }
  };

  const handleSendAiMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitAiQuery({ text: aiInput });
  };

  const sendLiveChatPayload = async (opts: {
    text?: string;
    audioUrl?: string;
    audioDuration?: number;
    attachmentUrl?: string;
    attachmentName?: string;
    attachmentType?: string;
    attachmentSize?: number;
  }) => {
    const text = (opts.text || '').trim();
    if ((!text && !opts.audioUrl && !opts.attachmentUrl) || liveChatSending) return;
    setLiveChatSending(true);
    try {
      const visitorName = customerProfile?.name || custName || fbUser?.displayName || 'Store Visitor';
      const payload = {
        chatId: activeChatUid,
        storeSlug: safeSlug || 'mybusiness',
        storeName,
        customerUid: activeChatUid,
        customerName: visitorName,
        customerEmail: fbUser?.email || customerProfile?.email || undefined,
        customerPhone: customerProfile?.mobile || custPhone || undefined,
        senderUid: activeChatUid,
        senderRole: 'customer' as const,
        senderName: visitorName,
        text,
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
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        thread?: StoreChatThread;
        message?: StoreChatMessage;
      };
      if (data.ok && data.message) {
        setLiveChatMessages((prev) =>
          prev.some((m) => m.msgId === data.message!.msgId) ? prev : [...prev, data.message!]
        );
        if (data.thread) setLiveChatThread(data.thread);
      }
      if (safeSlug) {
        void sendStoreChatMessage(payload).catch(() => {});
      }
      if (text) setLiveChatInput('');
    } catch {
      showToast('Could not send message right now.');
    } finally {
      setLiveChatSending(false);
    }
  };

  const handleSendLiveChat = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendLiveChatPayload({ text: liveChatInput });
  };

  const handleCustomerVoiceRecorded = async (voice: RecordedVoicePayload) => {
    setLiveChatUploading(true);
    try {
      const prepared = await preparePersistentVoiceNote(voice, 'customer');
      await sendLiveChatPayload({
        audioUrl: prepared.url,
        audioDuration: prepared.durationSec,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send voice message.');
    } finally {
      setLiveChatUploading(false);
    }
  };

  const handleCustomerFileSelected = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      showToast('File must be under 5 MB.');
      return;
    }
    setLiveChatUploading(true);
    try {
      const uploaded = await preparePersistentChatFile(file, 'customer', safeSlug || 'mybusiness');
      await sendLiveChatPayload({
        text: liveChatInput.trim(),
        attachmentUrl: uploaded.url,
        attachmentName: uploaded.filename,
        attachmentType: uploaded.mimeType,
        attachmentSize: uploaded.size,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not upload file.');
    } finally {
      setLiveChatUploading(false);
    }
  };

  return (
    <div
      dir={lang === 'ur' ? 'rtl' : 'ltr'}
      className={`idai-store-root min-h-screen bg-white text-[#1f2419] flex flex-col font-sans transition-colors duration-300 ${
        storeDark ? 'idai-dark' : ''
      }`}
    >
      {/* Toast */}
      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[120] bg-[#1c1c1a] text-white text-xs font-semibold px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#DDA93A]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Preview Mode Return Bar */}
      {onBackToSoftware && (
        <div className="bg-[#1c1c1a] text-white px-4 py-2 flex items-center justify-between gap-3 text-xs border-b border-white/10">
          <button
            type="button"
            onClick={onBackToSoftware}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#6B8E3D] hover:bg-[#5c7b33] text-white font-semibold transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Software</span>
          </button>
          <span className="text-[11px] text-white/75 truncate">
            IDAI STORES 43 · Live Website Preview
          </span>
        </div>
      )}

      {/* ───────── MOVABLE HEADER (Hide on scroll down, show on scroll up) ───────── */}
      <header
        className={`sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#ecebe6] shadow-2xs transform transition-transform duration-300 ease-in-out will-change-transform ${
          headerVisible ? 'translate-y-0' : '-translate-y-full'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-3 pb-2.5">
          {/* Row 1 */}
          <div className="flex items-center justify-between gap-3 sm:gap-6">
            {/* Logo */}
            <button
              type="button"
              onClick={() => {
                clearAllFilters();
                navigateToPage('home');
              }}
              className="flex items-center gap-2 shrink-0 cursor-pointer"
              aria-label="IDAI STORES 43 Home"
            >
              <img
                src={LOGO_URL}
                alt="IDAI STORES 43"
                className="h-10 sm:h-11 w-auto object-contain rounded-md"
              />
            </button>

            {/* Pill Search */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                scrollTo('shop');
              }}
              className="hidden md:flex flex-1 max-w-2xl relative"
            >
              <Search className="w-4 h-4 text-[#6B8E3D] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full h-11 pl-11 pr-4 rounded-full border border-[#dfd8c8] bg-white text-sm text-[#1f2419] placeholder:text-[#8c8a80] focus:outline-none focus:border-[#6B8E3D] focus:ring-2 focus:ring-[#6B8E3D]/15 transition-all"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8c8a80] hover:text-[#1f2419] cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </form>

            {/* Right Controls */}
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              {/* Language Switch Pill */}
              <div className="inline-flex items-center p-0.5 rounded-full border border-[#dfd8c8] bg-white text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`px-2.5 sm:px-3 py-1 rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                    lang === 'en' ? 'bg-[#6B8E3D] text-white' : 'text-[#3a3f34] hover:text-[#6B8E3D]'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setLang('ur')}
                  className={`px-2.5 sm:px-3 py-1 rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                    lang === 'ur' ? 'bg-[#6B8E3D] text-white' : 'text-[#3a3f34] hover:text-[#6B8E3D]'
                  }`}
                >
                  اردو
                </button>
              </div>

              {/* Dark / Light Mode Toggle (Per Browser) */}
              <button
                type="button"
                onClick={() => setStoreDark((d) => !d)}
                className="w-9 h-9 rounded-full border border-[#dfd8c8] bg-white hover:bg-[#f4f7ee] text-[#22251d] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title={storeDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label={storeDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                {storeDark ? (
                  <Sun className="w-4 h-4 text-[#DDA93A]" />
                ) : (
                  <Moon className="w-4 h-4 text-[#3a3f34]" />
                )}
              </button>

              {/* Account Icon -> Opens Separate Account Page */}
              <button
                type="button"
                onClick={() => {
                  setAccountTab('profile');
                  navigateToPage('account');
                }}
                className="relative p-2 rounded-full hover:bg-[#f4f7ee] text-[#22251d] cursor-pointer"
                title={customerAccount ? customerAccount.name : 'My Account'}
                aria-label="Account"
              >
                {customerAccount ? (
                  <UserCheck className="w-5 h-5 text-[#6B8E3D]" />
                ) : (
                  <User className="w-5 h-5" />
                )}
              </button>

              {/* Wishlist Icon */}
              <button
                type="button"
                onClick={() => setWishlistOpen(true)}
                className="relative p-2 rounded-full hover:bg-[#f4f7ee] text-[#22251d] cursor-pointer"
                title="Wishlist"
                aria-label="Wishlist"
              >
                <Heart className="w-5 h-5" />
                {wishlist.length > 0 && (
                  <span className="absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DDA93A] text-[#1c1c1a] text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {wishlist.length}
                  </span>
                )}
              </button>

              {/* Cart Icon */}
              <button
                type="button"
                onClick={() => {
                  setPlacedOrder(null);
                  setOrderError('');
                  setCartOpen(true);
                }}
                className="relative p-2 rounded-full hover:bg-[#f4f7ee] text-[#22251d] cursor-pointer"
                title={t.yourCart}
                aria-label="Cart"
              >
                <ShoppingBag className="w-5 h-5" />
                <span className="absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#6B8E3D] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              </button>
            </div>
          </div>

          {/* Mobile Search */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              scrollTo('shop');
            }}
            className="flex md:hidden relative mt-2.5"
          >
            <Search className="w-4 h-4 text-[#6B8E3D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full h-10 pl-10 pr-4 rounded-full border border-[#dfd8c8] bg-white text-sm text-[#1f2419] placeholder:text-[#8c8a80] focus:outline-none focus:border-[#6B8E3D]"
            />
          </form>

          {/* Row 2: Centered Navigation Links (Separate Pages) */}
          <nav className="flex items-center justify-center gap-6 sm:gap-9 mt-2.5 text-sm font-medium text-[#2c3125]">
            {(
              [
                { key: 'home', label: t.navHome },
                { key: 'shop', label: t.navShop },
                { key: 'offers', label: t.navOffers },
                { key: 'about', label: t.navAbout },
                { key: 'contact', label: t.navContact },
              ] as const
            ).map((navItem) => {
              const isActive = activePage === navItem.key;
              return (
                <button
                  key={navItem.key}
                  type="button"
                  onClick={() => navigateToPage(navItem.key)}
                  className={`relative pb-1 transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'text-[#191d14] font-semibold'
                      : 'text-[#3c4234] hover:text-[#6B8E3D]'
                  }`}
                >
                  <span>{navItem.label}</span>
                  <span
                    className={`absolute left-0 right-0 -bottom-0.5 h-[2.5px] rounded-full bg-[#DDA93A] transition-all duration-300 ${
                      isActive ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0'
                    }`}
                  />
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* ───────── HOME PAGE ───────── */}
      {activePage === 'home' && (
        <div key="page-home" className="idai-page-enter">
          {/* HERO BANNER — 5s Smooth Crossfade Slideshow (3 Attached Cover Images) */}
          <section className="relative w-full h-[520px] sm:h-[580px] lg:h-[620px] bg-[#242c1d] overflow-hidden">
            {HERO_COVER_SLIDES.map((slide, idx) => (
              <img
                key={slide.id}
                src={slide.image}
                alt={slide.alt}
                loading={idx === 0 ? 'eager' : 'lazy'}
                decoding="async"
                fetchPriority={idx === 0 ? 'high' : 'low'}
                referrerPolicy="no-referrer"
                className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-1000 ease-in-out ${
                  idx === slideIndex ? 'opacity-100 z-0' : 'opacity-0 z-0 pointer-events-none'
                }`}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = heroBannerImg;
                }}
              />
            ))}

            {/* Moody olive/dark scrim for crisp left typography */}
            <div
              className={`absolute inset-0 z-[1] ${
                lang === 'ur'
                  ? 'bg-gradient-to-l from-[#181f12]/90 via-[#1c2315]/58 to-[#1c2315]/15'
                  : 'bg-gradient-to-r from-[#181f12]/90 via-[#1c2315]/58 to-[#1c2315]/15'
              }`}
            />

            <div className="relative z-10 max-w-7xl mx-auto h-full px-5 sm:px-8 flex flex-col justify-center">
              <div className="max-w-xl space-y-5">
                {/* Eyebrow badge */}
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-sm border border-white/25 text-[11px] font-bold tracking-[0.14em] uppercase text-white">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#DDA93A]" />
                  <span>MADE FOR EVERYDAY MOMENTS</span>
                </div>

                {/* Exact Requested Serif Headline */}
                <h1 className="font-['Playfair_Display',Georgia,serif] text-4xl sm:text-5xl lg:text-[62px] font-bold text-white leading-[1.05] tracking-tight">
                  {renderSplitHeadline('Purpose Is More Important Than Need.')}
                </h1>

                {/* Subheadline & description */}
                <div className="space-y-2.5 text-white/95">
                  <p className="text-xl sm:text-2xl font-bold tracking-tight">
                    One Store, Many Choices.
                  </p>
                  <p className="text-sm sm:text-base text-white/85 leading-relaxed max-w-md">
                    Discover stationery, gifts, home essentials, and useful little finds for everyday life.
                  </p>
                </div>

                {/* CTAs */}
                <div className="flex flex-wrap items-center gap-5 pt-2">
                  <button
                    type="button"
                    onClick={handleSlideCta}
                    className="px-6 py-3.5 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white text-sm font-bold inline-flex items-center gap-2.5 shadow-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>Explore the collection</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollTo('categories')}
                    className="text-sm font-semibold text-white underline underline-offset-4 hover:text-[#DDA93A] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {t.browseCategories}
                  </button>
                </div>
              </div>

              {/* Bottom left note */}
              <div className="absolute bottom-6 left-5 sm:left-8 text-xs font-medium text-white/85">
                Cash on Delivery · Delivery estimate
              </div>

              {/* Bottom-right slide controls (matches screenshot) */}
              <div className="absolute bottom-5 right-5 sm:right-8 z-20 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setSlideIndex((prev) => (prev === 0 ? heroSlideCount - 1 : prev - 1))
                  }
                  aria-label="Previous slide"
                  className="w-9 h-9 rounded-full bg-black/25 hover:bg-black/45 border border-white/30 backdrop-blur-xs text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-1.5 px-1">
                  {HERO_COVER_SLIDES.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSlideIndex(idx)}
                      aria-label={`Slide ${idx + 1}`}
                      className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                        idx === slideIndex ? 'w-7 bg-[#DDA93A]' : 'w-2 bg-white/55 hover:bg-white/85'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setSlideIndex((prev) => (prev + 1) % heroSlideCount)}
                  aria-label="Next slide"
                  className="w-9 h-9 rounded-full bg-black/25 hover:bg-black/45 border border-white/30 backdrop-blur-xs text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </section>

          {/* SHOP BY CATEGORY — Circular Round Cards with Animated Movable Borders */}
          <section id="categories" className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-16 pb-20">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-12">
              <div>
                <div className="text-[11px] font-bold tracking-[0.16em] uppercase text-[#6B8E3D] mb-2">
                  {t.findYourSomething}
                </div>
                <h2 className="font-['Playfair_Display',Georgia,serif] text-3xl sm:text-4xl font-bold text-[#191d14] tracking-tight">
                  {t.shopByCategory}
                </h2>
                <p className="text-sm text-[#606459] mt-2">{t.shopByCategorySub}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearAllFilters();
                  navigateToPage('shop');
                }}
                className="text-sm font-bold text-[#5c7b33] hover:text-[#3e5520] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <span>{t.browseAll}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-5 gap-y-9">
              {FEATURED_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleFeaturedCategoryClick(cat)}
                  className="idai-cat-ring-wrap group flex flex-col items-center text-center cursor-pointer focus:outline-none"
                >
                  {/* Animated rotating gradient border ring */}
                  <div className="relative w-36 h-36 sm:w-40 sm:h-40 xl:w-[172px] xl:h-[172px] rounded-full p-[3.5px] overflow-hidden shadow-xs group-hover:shadow-lg transition-all duration-300 group-hover:-translate-y-1">
                    <div className="idai-cat-ring absolute inset-[-20%] rounded-full" />
                    <div className="relative z-10 w-full h-full rounded-full bg-white p-[3px] overflow-hidden">
                      <div className="w-full h-full rounded-full overflow-hidden bg-gradient-to-br from-[#ede9de] via-[#e2e7d8] to-[#d9d2bf] relative">
                        {cat.image ? (
                          <img
                            src={cat.image}
                            alt={cat.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-[#2d3426] via-[#4a5738] to-[#b58a34] flex items-center justify-center relative overflow-hidden">
                            <div className="w-24 h-24 rounded-full border-2 border-[#DDA93A]/50 absolute -top-5 -right-5" />
                            <div className="w-16 h-16 rounded-full border border-white/25 absolute -bottom-4 -left-4" />
                            <div className="text-center px-3 relative z-10">
                              <Sparkles className="w-7 h-7 text-[#DDA93A] mx-auto mb-1" />
                              <div className="font-['Playfair_Display',Georgia,serif] text-xs font-bold text-white leading-tight">
                                Watches · Jewelry · Style
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 text-sm font-bold text-[#1d2118] group-hover:text-[#5c7b33] transition-colors leading-snug max-w-[175px]">
                    {lang === 'ur' ? cat.titleUr : cat.title}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-[#6B8E3D] inline-flex items-center gap-1">
                    <span>{t.viewCollection}</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* ───────── NEW ARRIVAL (4-Column Wrapped Grid — NO Horizontal Scroll) ───────── */}
          <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 pb-16">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
              <div>
                <div className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#6B8E3D] mb-1.5">
                  {lang === 'ur' ? 'نئی آمد' : 'FRESHLY ADDED'}
                </div>
                <h2 className="font-['Playfair_Display',Georgia,serif] text-3xl sm:text-4xl font-bold text-[#191d14] tracking-tight">
                  {lang === 'ur' ? 'نیو ارائیول' : 'New Arrival'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearAllFilters();
                  navigateToPage('shop');
                }}
                className="text-sm font-bold text-[#5c7b33] hover:text-[#3e5520] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <span>{lang === 'ur' ? 'سب دیکھیں' : 'Shop all'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {newArrivalItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#dfd8c8] bg-[#faf9f5] py-10 px-6 text-center text-sm text-[#606459]">
                {lang === 'ur'
                  ? 'نئے پروڈکٹس جلد شامل ہوں گے۔ سی ایم ایس میں کسی آئٹم پر "Mark as New Arrival" آن کریں۔'
                  : 'Products marked as "New Arrival" in CMS Items will appear here.'}
              </div>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                {newArrivalItems.map((it) => {
                  const pricing = getItemPricing(it);
                  const isWished = wishlist.includes(it.itemId);
                  const cardImg = it.images?.[0] || it.image || '';
                  const showImg = Boolean(cardImg && !failedImages[it.itemId]);
                  const shortPlain = stripHtmlToPlain(it.shortDescription || '');
                  return (
                    <article
                      key={`na-${it.itemId}`}
                      className="idai-card-lift flex flex-col bg-white rounded-none border border-[#e5e2d8] overflow-hidden group"
                    >
                      <div className="relative aspect-square w-full bg-white border-b border-[#eceae2] overflow-hidden">
                        <button
                          type="button"
                          onClick={() => openProductPage(it)}
                          className="w-full h-full block cursor-pointer"
                        >
                          {showImg ? (
                            <img
                              src={cardImg}
                              alt={it.name}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedImages((prev) => ({ ...prev, [it.itemId]: true }))
                              }
                              className="w-full h-full object-contain bg-white group-hover:scale-105 transition-transform duration-500"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-[#f8f7f2] text-[#9aa08f]">
                              <Package className="w-10 h-10 opacity-60" />
                            </div>
                          )}
                        </button>
                        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1">
                          <span className="px-2.5 py-0.5 rounded-full bg-[#6B8E3D] text-white text-[10px] font-bold uppercase tracking-wider shadow-xs">
                            New
                          </span>
                          {pricing.isSpecialPrice && pricing.discountLabel && (
                            <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold uppercase tracking-wider shadow-xs">
                              {pricing.discountLabel}
                            </span>
                          )}
                          {!it.inStock && (
                            <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300/80 text-[10px] font-bold uppercase tracking-wider shadow-xs">
                              {t.outOfStock}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleWishlist(it.itemId)}
                          aria-label="Wishlist"
                          className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-white/95 shadow-xs flex items-center justify-center cursor-pointer"
                        >
                          <Heart
                            className={`w-4 h-4 ${
                              isWished ? 'fill-rose-500 text-rose-500' : 'text-[#2c3125]'
                            }`}
                          />
                        </button>
                      </div>
                      <div className="p-3.5 flex-1 flex flex-col">
                        {it.brand && it.brand.trim() && (
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#6B8E3D] truncate">
                            {it.brand}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => openProductPage(it)}
                          className="text-left text-sm font-semibold text-[#191d14] hover:text-[#5c7b33] line-clamp-2 mt-0.5 cursor-pointer"
                        >
                          {it.name}
                        </button>
                        {shortPlain && (
                          <p className="text-[11px] text-[#606459] line-clamp-1 mt-0.5">{shortPlain}</p>
                        )}
                        <div className="mt-auto pt-3 space-y-2.5">
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="text-sm font-extrabold text-[#191d14] tabular-nums">
                              {currency} {pricing.price.toLocaleString()}
                            </span>
                            {pricing.isSpecialPrice && (
                              <span className="text-xs text-[#8c8a80] line-through tabular-nums">
                                {currency} {pricing.originalPrice.toLocaleString()}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => addToCart(it, 1, false)}
                              className="h-9 rounded-full border border-[#dfd8c8] hover:border-[#6B8E3D] text-[#1f2419] text-[11px] font-semibold cursor-pointer"
                            >
                              {it.inStock ? t.addToCart : t.outOfStock}
                            </button>
                            <button
                              type="button"
                              onClick={() => addToCart(it, 1, true)}
                              className="h-9 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              {t.orderNow}
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* ───────── BEST SELLING (4-Column Wrapped Grid — NO Horizontal Scroll) ───────── */}
          <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-2 pb-16">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
              <div>
                <div className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#c2912b] mb-1.5">
                  {lang === 'ur' ? 'خریداروں کی پسند' : 'CUSTOMER FAVORITES'}
                </div>
                <h2 className="font-['Playfair_Display',Georgia,serif] text-3xl sm:text-4xl font-bold text-[#191d14] tracking-tight">
                  {lang === 'ur' ? 'بیسٹ سیلنگ' : 'Best Selling'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearAllFilters();
                  navigateToPage('shop');
                }}
                className="text-sm font-bold text-[#5c7b33] hover:text-[#3e5520] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <span>{lang === 'ur' ? 'سب دیکھیں' : 'Shop all'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {bestSellingItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#dfd8c8] bg-[#faf9f5] py-10 px-6 text-center text-sm text-[#606459]">
                {lang === 'ur'
                  ? 'بیسٹ سیلنگ پروڈکٹس جلد شامل ہوں گے۔ سی ایم ایس میں کسی آئٹم پر "Mark as Best Selling" آن کریں۔'
                  : 'Products marked as "Best Selling" in CMS Items will appear here.'}
              </div>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                {bestSellingItems.map((it) => {
                  const pricing = getItemPricing(it);
                  const isWished = wishlist.includes(it.itemId);
                  const cardImg = it.images?.[0] || it.image || '';
                  const showImg = Boolean(cardImg && !failedImages[it.itemId]);
                  const shortPlain = stripHtmlToPlain(it.shortDescription || '');
                  return (
                    <article
                      key={`bs-${it.itemId}`}
                      className="idai-card-lift flex flex-col bg-white rounded-none border border-[#e5e2d8] overflow-hidden group"
                    >
                      <div className="relative aspect-square w-full bg-white border-b border-[#eceae2] overflow-hidden">
                        <button
                          type="button"
                          onClick={() => openProductPage(it)}
                          className="w-full h-full block cursor-pointer"
                        >
                          {showImg ? (
                            <img
                              src={cardImg}
                              alt={it.name}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedImages((prev) => ({ ...prev, [it.itemId]: true }))
                              }
                              className="w-full h-full object-contain bg-white group-hover:scale-105 transition-transform duration-500"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-[#f8f7f2] text-[#9aa08f]">
                              <Package className="w-10 h-10 opacity-60" />
                            </div>
                          )}
                        </button>
                        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1">
                          <span className="px-2.5 py-0.5 rounded-full bg-[#DDA93A] text-[#1c1c1a] text-[10px] font-bold uppercase tracking-wider shadow-xs">
                            Best Seller
                          </span>
                          {pricing.isSpecialPrice && pricing.discountLabel && (
                            <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold uppercase tracking-wider shadow-xs">
                              {pricing.discountLabel}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleWishlist(it.itemId)}
                          aria-label="Wishlist"
                          className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-white/95 shadow-xs flex items-center justify-center cursor-pointer"
                        >
                          <Heart
                            className={`w-4 h-4 ${
                              isWished ? 'fill-rose-500 text-rose-500' : 'text-[#2c3125]'
                            }`}
                          />
                        </button>
                      </div>
                      <div className="p-3.5 flex-1 flex flex-col">
                        {it.brand && it.brand.trim() && (
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#6B8E3D] truncate">
                            {it.brand}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => openProductPage(it)}
                          className="text-left text-sm font-semibold text-[#191d14] hover:text-[#5c7b33] line-clamp-2 mt-0.5 cursor-pointer"
                        >
                          {it.name}
                        </button>
                        {shortPlain && (
                          <p className="text-[11px] text-[#606459] line-clamp-1 mt-0.5">{shortPlain}</p>
                        )}
                        <div className="mt-auto pt-3 space-y-2.5">
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="text-sm font-extrabold text-[#191d14] tabular-nums">
                              {currency} {pricing.price.toLocaleString()}
                            </span>
                            {pricing.isSpecialPrice && (
                              <span className="text-xs text-[#8c8a80] line-through tabular-nums">
                                {currency} {pricing.originalPrice.toLocaleString()}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => addToCart(it, 1, false)}
                              className="h-9 rounded-full border border-[#dfd8c8] hover:border-[#6B8E3D] text-[#1f2419] text-[11px] font-semibold cursor-pointer"
                            >
                              {it.inStock ? t.addToCart : t.outOfStock}
                            </button>
                            <button
                              type="button"
                              onClick={() => addToCart(it, 1, true)}
                              className="h-9 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              {t.orderNow}
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* ───────── TRENDING NOW + ANIMATED WHY CHOOSE IDAI (Reference Image 3) ───────── */}
          <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-2 pb-16 space-y-12">
            <div>
              <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
                <div>
                  <div className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#6B8E3D] mb-1.5">
                    {lang === 'ur' ? 'سوچ سمجھ کر منتخب' : 'THOUGHTFULLY SELECTED'}
                  </div>
                  <h2 className="font-['Playfair_Display',Georgia,serif] text-3xl sm:text-4xl font-bold text-[#191d14] tracking-tight">
                    {lang === 'ur' ? 'ٹرینڈنگ ناؤ' : 'Trending now'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    clearAllFilters();
                    navigateToPage('shop');
                  }}
                  className="text-sm font-bold text-[#5c7b33] hover:text-[#3e5520] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <span>{lang === 'ur' ? 'سب دیکھیں' : 'Browse all'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
              {trendingItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#dfd8c8] bg-[#faf9f5] py-10 px-6 text-center text-sm text-[#606459]">
                  {lang === 'ur'
                    ? 'کوئی ٹرینڈنگ پروڈکٹ ابھی مارک نہیں ہے۔ سی ایم ایس میں آئٹم پر "New Arrival" یا "Best Selling" آن کریں۔'
                    : 'No trending products marked yet. Mark an item as "New Arrival" or "Best Selling" in CMS Items to feature it here.'}
                </div>
              ) : (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                  {trendingItems.map((it) => {
                    const pricing = getItemPricing(it);
                    const cardImg = it.images?.[0] || it.image || '';
                    const showImg = Boolean(cardImg && !failedImages[it.itemId]);
                    return (
                      <article
                        key={`tr-${it.itemId}`}
                        onClick={() => openProductPage(it)}
                        className="idai-card-lift bg-white rounded-none border border-[#e5e2d8] overflow-hidden cursor-pointer group"
                      >
                        <div className="aspect-square w-full bg-white border-b border-[#eceae2] overflow-hidden">
                          {showImg ? (
                            <img
                              src={cardImg}
                              alt={it.name}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-contain bg-white group-hover:scale-105 transition-transform duration-500"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-[#f8f7f2] text-[#9aa08f]">
                              <Package className="w-9 h-9 opacity-60" />
                            </div>
                          )}
                        </div>
                        <div className="p-3.5 space-y-1">
                          {it.brand && it.brand.trim() && (
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[#6B8E3D] truncate">
                              {it.brand}
                            </div>
                          )}
                          <div className="text-sm font-semibold text-[#191d14] truncate">{it.name}</div>
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="text-sm font-bold text-[#191d14] tabular-nums">
                              {currency} {pricing.price.toLocaleString()}
                            </span>
                            {pricing.isSpecialPrice && (
                              <span className="text-xs text-[#8c8a80] line-through tabular-nums">
                                {currency} {pricing.originalPrice.toLocaleString()}
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Enhanced Animated Why Choose IDAI Dark Charcoal Block */}
            <div className="rounded-3xl bg-gradient-to-br from-[#181915] via-[#1f211b] to-[#131411] text-white p-6 sm:p-10 lg:p-12 shadow-xl relative overflow-hidden">
              <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#DDA93A]/10 blur-3xl pointer-events-none" />
              <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-[#6B8E3D]/15 blur-3xl pointer-events-none" />

              <div className="relative z-10 text-center max-w-2xl mx-auto mb-10">
                <div className="text-[11px] font-bold tracking-[0.22em] uppercase text-[#DDA93A] mb-2">
                  {lang === 'ur' ? 'آئی ڈائی کیوں' : 'THE IDAI PROMISE'}
                </div>
                <h3 className="font-['Playfair_Display',Georgia,serif] text-3xl sm:text-4xl font-bold text-white">
                  {lang === 'ur' ? 'آئی ڈائی اسٹورز 43 کیوں منتخب کریں' : 'Why Choose IDAI'}
                </h3>
                <p className="text-sm text-white/70 mt-2">
                  {lang === 'ur'
                    ? 'معیاری اشیاء، تیز ترسیل، اور قابل اعتماد کسٹمر سروس۔'
                    : 'Every order is packed with care and backed by our promise of honest quality.'}
                </p>
              </div>

              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                {[
                  {
                    icon: ShieldCheck,
                    title: lang === 'ur' ? '100٪ اوریجنل پروڈکٹس' : '100% Original Products',
                    desc: lang === 'ur'
                      ? 'ہر پروڈکٹ کی کوالٹی اور اصالت کی مکمل ضمانت۔'
                      : 'Handpicked, quality-checked items sourced with care.',
                  },
                  {
                    icon: Truck,
                    title: lang === 'ur' ? 'تیز ڈیلیوری' : 'Delivery estimate',
                    desc: lang === 'ur'
                      ? 'پورے پاکستان میں بروقت اور محفوظ ترسیل۔'
                      : 'Prompt nationwide shipping tailored to weight & city.',
                  },
                  {
                    icon: RotateCcw,
                    title: lang === 'ur' ? '15 دن آسان واپسی' : '15-Day Easy Returns',
                    desc: lang === 'ur'
                      ? 'پریشانی کے بغیر آسان واپسی اور تبدیلی پالیسی۔'
                      : 'Hassle-free returns and exchanges if anything feels off.',
                  },
                  {
                    icon: Banknote,
                    title: lang === 'ur' ? 'کیش آن ڈیلیوری' : 'Cash on Delivery',
                    desc: lang === 'ur'
                      ? 'سامان وصول کرتے وقت ادائیگی کی مکمل سہولت۔'
                      : 'Pay safely when your thoughtful pick arrives at your door.',
                  },
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <div
                      key={card.title}
                      className="group rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-[#DDA93A]/45 p-6 transition-all duration-300 hover:-translate-y-1.5"
                    >
                      <div className="w-12 h-12 rounded-2xl bg-[#DDA93A]/15 border border-[#DDA93A]/35 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform duration-300">
                        <Icon className="w-6 h-6 text-[#DDA93A]" />
                      </div>
                      <h4 className="font-semibold text-base text-white mb-1.5">{card.title}</h4>
                      <p className="text-xs text-white/65 leading-relaxed">{card.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* ───────── BRAND STORY SPLIT + DARK BOTTOM CTA BANNER (Reference Image 4) ───────── */}
          <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 pb-20 space-y-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              {/* Left Text Column */}
              <div className="lg:col-span-6 space-y-5">
                <div className="inline-flex items-center gap-2.5 text-[11px] font-bold tracking-[0.2em] uppercase text-[#c2912b]">
                  <span className="w-8 h-[2px] bg-[#DDA93A]" />
                  <span>{lang === 'ur' ? 'ہمارے بارے میں' : 'A LITTLE ABOUT US'}</span>
                </div>
                <p className="font-['Playfair_Display',Georgia,serif] italic text-xl sm:text-2xl text-[#6B8E3D]">
                  Purpose is at the heart of every pick.
                </p>
                <h2 className="font-['Playfair_Display',Georgia,serif] text-3xl sm:text-5xl font-bold text-[#191d14] leading-[1.12]">
                  {lang === 'ur' ? (
                    'روزمرہ زندگی کے لیے منتخب کردہ خوبصورت اشیاء'
                  ) : (
                    <>
                      Elegant home decoration accessories selected by{' '}
                      <span className="italic text-[#6B8E3D]">IDAI STORES 43</span>
                    </>
                  )}
                </h2>
                <p className="text-sm sm:text-base text-[#5c6154] leading-relaxed max-w-xl">
                  {lang === 'ur'
                    ? 'آئی ڈائی اسٹورز 43 پر ہم صرف وہی اشیاء شامل کرتے ہیں جو آپ کے گھر اور زندگی میں سکون، خوبصورتی اور حقیقی افادیت لائیں۔'
                    : 'Every piece in our collection is chosen with purpose — practical, warm, and made to elevate everyday corners of your home without unnecessary clutter.'}
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => navigateToPage('about')}
                    className="px-6 py-3.5 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white text-sm font-bold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                  >
                    <span>{lang === 'ur' ? 'ہماری کہانی جانیں' : 'Discover our story'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Right Circular Image + Animated Ring + Floating Logo Badge */}
              <div className="lg:col-span-6 flex items-center justify-center">
                <div className="relative w-72 h-72 sm:w-96 sm:h-96">
                  <div className="absolute inset-0 rounded-full p-[4px] overflow-hidden shadow-2xl">
                    <div className="idai-cat-ring absolute inset-[-20%] rounded-full" />
                    <div className="relative z-10 w-full h-full rounded-full bg-white p-1.5 overflow-hidden">
                      <img
                        src={ABOUT_VALUES_IMAGE}
                        alt="IDAI STORES 43 curated boutique"
                        className="w-full h-full object-cover rounded-full"
                      />
                    </div>
                  </div>
                  <div className="idai-brand-badge idai-float-slow absolute -bottom-3 -left-3 sm:-bottom-4 sm:-left-4 z-20 w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-white shadow-xl border border-[#eceae2] flex items-center justify-center p-3">
                    <img
                      src={LOGO_URL}
                      alt="IDAI STORES 43"
                      className="w-full h-full object-contain"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Dark Bottom CTA Banner */}
            <div className="rounded-3xl bg-[#141512] text-white px-6 py-12 sm:px-12 sm:py-16 text-center relative overflow-hidden shadow-xl">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(221,169,58,0.16),transparent_60%)] pointer-events-none" />
              <div className="relative z-10 max-w-2xl mx-auto space-y-4">
                <div className="text-[11px] font-bold tracking-[0.24em] uppercase text-[#DDA93A]">
                  {lang === 'ur' ? 'سوچ سمجھ کر منتخب' : 'THOUGHTFULLY SELECTED'}
                </div>
                <h2 className="font-['Playfair_Display',Georgia,serif] text-3xl sm:text-5xl font-bold text-white leading-tight">
                  {lang === 'ur'
                    ? 'اپنی اگلی پسندیدہ چیز تلاش کریں۔'
                    : 'Find your next thoughtful pick.'}
                </h2>
                <p className="text-sm sm:text-base text-white/70">
                  {lang === 'ur'
                    ? 'گھریلو سجاوٹ، کچن اور روزمرہ استعمال کی بہترین اشیاء دیکھیں۔'
                    : 'Explore a considered collection of non-food essentials.'}
                </p>
                <div className="pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      clearAllFilters();
                      navigateToPage('shop');
                    }}
                    className="px-7 py-3.5 rounded-full bg-[#DDA93A] hover:bg-[#c8962c] text-[#141512] text-sm font-bold inline-flex items-center gap-2 shadow-lg transition-colors cursor-pointer"
                  >
                    <span>{lang === 'ur' ? 'کولیکشن دیکھیں' : 'Explore the collection'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ───────── SEPARATE SHOP PAGE ───────── */}
      {activePage === 'shop' && (
        <section
          key="page-shop"
          id="shop"
          className="idai-page-enter max-w-7xl w-full mx-auto px-4 sm:px-6 pt-10 pb-20"
        >
          <div className="border-b border-[#eceae2] pb-6 mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-[11px] font-bold tracking-[0.16em] uppercase text-[#6B8E3D] mb-2">
                {t.theIdaiEdit}
              </div>
              <h1 className="font-['Playfair_Display',Georgia,serif] text-3xl sm:text-5xl font-bold text-[#191d14] tracking-tight">
                {pageConfig.featuredSectionTitle &&
                pageConfig.featuredSectionTitle !== 'Live Catalog & Business Services'
                  ? pageConfig.featuredSectionTitle
                  : t.shopAll}
              </h1>
              <p className="text-sm text-[#606459] mt-2">{t.shopAllSub}</p>
            </div>

            {approvedWholesale && (
              <div className="px-3.5 py-2 rounded-xl bg-[#f4f7ee] border border-[#6B8E3D]/30 text-xs font-semibold text-[#3f5522] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#6B8E3D]" />
                <span>Wholesale Active ({customerProfile?.wholesaleId})</span>
              </div>
            )}
          </div>

          {/* Mobile filter toggle */}
          <div className="flex lg:hidden items-center justify-between gap-3 mb-4">
            <button
              type="button"
              onClick={() => setMobileFilterOpen((v) => !v)}
              className="px-3.5 py-2 rounded-xl border border-[#dfd8c8] bg-white text-xs font-bold text-[#1f2419] inline-flex items-center gap-2 cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5 text-[#6B8E3D]" />
              <span>{t.filters}</span>
            </button>
            <span className="text-xs text-[#606459] tabular-nums">
              {filteredItems.length} {filteredItems.length === 1 ? t.product : t.products}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-8 items-start">
            {/* Left Filters Sidebar */}
            <aside
              className={`${
                mobileFilterOpen ? 'block' : 'hidden'
              } lg:block lg:sticky lg:top-24 bg-white border border-[#eceae2] rounded-2xl p-5 space-y-6`}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#191d14]">{t.filters}</h3>
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="text-xs font-semibold text-[#5c7b33] hover:underline cursor-pointer"
                >
                  {t.clear}
                </button>
              </div>

              {featuredCatFilter && (
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#f4f7ee] text-xs font-semibold text-[#3f5522]">
                  <span className="truncate">
                    {lang === 'ur' ? featuredCatFilter.titleUr : featuredCatFilter.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFeaturedCatFilter(null)}
                    className="cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Category Checkboxes */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-[#1f2419]">{t.category}</div>
                {liveCategories.length === 0 ? (
                  <div className="text-xs text-[#8c8a80]">
                    {loading ? 'Loading...' : 'No categories yet.'}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {liveCategories.map((cat) => {
                      const checked = selectedCats.includes(cat.name);
                      return (
                        <label
                          key={cat.name}
                          className="flex items-center justify-between gap-2 text-xs text-[#383d32] hover:text-[#191d14] cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleCategory(cat.name)}
                              className="w-4 h-4 rounded border-[#b8c4a8] text-[#6B8E3D] focus:ring-[#6B8E3D] accent-[#6B8E3D]"
                            />
                            <span className="truncate">{cat.name}</span>
                          </span>
                          <span className="text-[11px] text-[#8c8a80] tabular-nums shrink-0">
                            {cat.count}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Price Range */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-[#1f2419]">{t.priceRange}</div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={0}
                    value={priceMin}
                    onChange={(e) => setPriceMin(e.target.value)}
                    placeholder="Min"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#dfd8c8] focus:outline-none focus:border-[#6B8E3D] tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    value={priceMax}
                    onChange={(e) => setPriceMax(e.target.value)}
                    placeholder="Max"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#dfd8c8] focus:outline-none focus:border-[#6B8E3D] tabular-nums"
                  />
                </div>
              </div>

              {/* Availability */}
              <label className="flex items-center gap-2 text-xs font-semibold text-[#383d32] cursor-pointer pt-1 border-t border-[#f0eee6]">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#6B8E3D]"
                />
                <span>{t.inStockOnly}</span>
              </label>
            </aside>

            {/* Right Product Grid */}
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-[#606459] tabular-nums">
                  {filteredItems.length} {filteredItems.length === 1 ? t.product : t.products}
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-xs text-[#606459]">{t.sortBy}</span>
                  <select
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(e.target.value as 'newest' | 'price_asc' | 'price_desc' | 'name_asc')
                    }
                    className="px-3.5 py-2 rounded-xl border border-[#dfd8c8] bg-white text-xs font-semibold text-[#1f2419] focus:outline-none focus:border-[#6B8E3D] cursor-pointer"
                  >
                    <option value="newest">{t.newest}</option>
                    <option value="price_asc">{t.priceLow}</option>
                    <option value="price_desc">{t.priceHigh}</option>
                    <option value="name_asc">{t.nameAZ}</option>
                  </select>
                </div>
              </div>

              {loading ? (
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-5">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div
                      key={i}
                      className="rounded-2xl border border-[#eceae2] overflow-hidden animate-pulse"
                    >
                      <div className="aspect-square bg-[#efede6]" />
                      <div className="p-3.5 space-y-2">
                        <div className="h-3 w-16 bg-[#efede6] rounded" />
                        <div className="h-4 w-3/4 bg-[#efede6] rounded" />
                        <div className="h-4 w-20 bg-[#efede6] rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : loadError ? (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center text-sm text-rose-700">
                  {loadError}
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="rounded-2xl border border-[#eceae2] bg-[#faf9f6] p-12 text-center space-y-3">
                  <Package className="w-10 h-10 text-[#9aa08f] mx-auto" />
                  <div className="text-sm font-semibold text-[#383d32]">{t.noProductsFound}</div>
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="px-4 py-2 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white text-xs font-bold cursor-pointer"
                  >
                    {t.resetFilters}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
                  {filteredItems.map((it) => {
                    const pricing = getItemPricing(it);
                    const isWished = wishlist.includes(it.itemId);
                    const imgFailed = failedImages[it.itemId];
                    const cardImg = it.images?.[0] || it.image || '';
                    const showImg = Boolean(cardImg && !imgFailed);
                    return (
                      <article
                        key={it.itemId}
                        className="idai-card-lift flex flex-col bg-white rounded-none border border-[#e5e2d8] overflow-hidden group"
                      >
                        {/* Fixed 1:1 Square Product Photo (no cropping, sharp box corners) */}
                        <div className="relative aspect-square w-full rounded-none overflow-hidden bg-white border-b border-[#eceae2]">
                          <button
                            type="button"
                            onClick={() => openProductPage(it)}
                            className="w-full h-full block cursor-pointer"
                          >
                            {showImg ? (
                              <img
                                src={cardImg}
                                alt={it.name}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedImages((prev) => ({ ...prev, [it.itemId]: true }))
                                }
                                className="w-full h-full object-contain bg-white group-hover:scale-105 transition-transform duration-500"
                              />
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center bg-[#f8f7f2] text-[#8f9683] p-4">
                                <Package className="w-10 h-10 mb-1.5 opacity-60" />
                                <span className="text-[11px] font-medium text-center line-clamp-2">
                                  {it.name}
                                </span>
                              </div>
                            )}
                          </button>

                          <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 items-start">
                            {pricing.isSpecialPrice && (
                              <span
                                className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold tracking-wide uppercase ${
                                  pricing.hasWebDiscount
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-[#DDA93A] text-[#1c1c1a]'
                                }`}
                              >
                                {pricing.discountLabel || t.specialPrice}
                              </span>
                            )}
                            {!it.inStock && (
                              <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300/80 text-[10px] font-extrabold tracking-wide uppercase">
                                {t.outOfStock}
                              </span>
                            )}
                          </div>

                          {/* Quick-view & Wishlist action stack (matches Shop screenshot) */}
                          <div className="absolute top-2.5 right-2.5 flex flex-col gap-2">
                            <button
                              type="button"
                              onClick={() => openProductPage(it)}
                              aria-label="View product"
                              className="w-9 h-9 rounded-full bg-white/95 hover:bg-white shadow-sm flex items-center justify-center cursor-pointer transition-all opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100"
                            >
                              <Eye className="w-4 h-4 text-[#2c3125]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleWishlist(it.itemId)}
                              aria-label={isWished ? 'Remove from wishlist' : 'Add to wishlist'}
                              className="w-9 h-9 rounded-full bg-white/95 hover:bg-white shadow-sm flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                            >
                              <Heart
                                className={`w-4 h-4 ${
                                  isWished ? 'fill-rose-500 text-rose-500' : 'text-[#2c3125]'
                                }`}
                              />
                            </button>
                          </div>
                        </div>

                        {/* Product Info (padded inside sharp box so buttons & text never clip) */}
                        <div className="p-3.5 flex-1 flex flex-col">
                          {it.brand && it.brand.trim() && (
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[#6B8E3D] truncate">
                              {it.brand}
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => openProductPage(it)}
                            className="text-left text-sm font-semibold text-[#191d14] hover:text-[#5c7b33] line-clamp-2 mt-0.5 leading-snug cursor-pointer"
                          >
                            {it.name}
                          </button>

                          <div className="mt-auto pt-2.5 space-y-2.5">
                            <div className="flex items-baseline gap-2 flex-wrap">
                              <span className="text-sm font-extrabold text-[#191d14] tabular-nums">
                                {currency} {pricing.price.toLocaleString()}
                              </span>
                              {pricing.isSpecialPrice && (
                                <span className="text-xs text-[#8c8a80] line-through tabular-nums">
                                  {currency} {pricing.originalPrice.toLocaleString()}
                                </span>
                              )}
                            </div>

                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() => addToCart(it, 1, false)}
                                className="h-9 px-2 rounded-sm border border-[#d6d0c0] bg-white hover:bg-[#f4f7ee] hover:border-[#6B8E3D] text-[#1f2419] cursor-pointer text-[11px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap truncate transition-colors"
                              >
                                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  {it.inStock ? t.addToCart : t.outOfStock}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => addToCart(it, 1, true)}
                                className="h-9 px-2 rounded-sm text-[11px] font-bold inline-flex items-center justify-center whitespace-nowrap truncate transition-colors bg-[#6B8E3D] hover:bg-[#5c7b33] text-white cursor-pointer"
                              >
                                {it.inStock ? t.orderNow : t.outOfStock}
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ───────── SEPARATE PRODUCT DETAIL PAGE ───────── */}
      {activePage === 'product' && selectedProduct && (
        <div key={`page-product-${selectedProduct.itemId}`} className="idai-page-enter">
          <ProductDetailPage
            storeSlug={safeSlug}
            currency={currency}
            item={selectedProduct}
            isUr={lang === 'ur'}
            isWishlisted={wishlist.includes(selectedProduct.itemId)}
            deliveryNote={store?.deliveryNote}
            customerDefaultName={customerAccount?.name}
            relatedItems={items.filter(
              (x) =>
                x.itemId !== selectedProduct.itemId &&
                (!selectedProduct.categoryName || x.categoryName === selectedProduct.categoryName)
            )}
            formatPrice={formatCurrency}
            onNavigateHome={() => navigateToPage('home')}
            onNavigateShop={(cat) => {
              if (cat) {
                setSelectedCats([cat]);
              } else {
                clearAllFilters();
              }
              navigateToPage('shop');
            }}
            onSelectProduct={(p) => openProductPage(p)}
            onToggleWishlist={toggleWishlist}
            onAddToCart={(p, q) => addToCart(p, q, false)}
            onOrderNow={(p, q) => addToCart(p, q, true)}
          />
        </div>
      )}

      {/* ───────── SEPARATE OFFERS & POSTERS PAGE ───────── */}
      {activePage === 'offers' && (
        <div key="page-offers" className="idai-page-enter max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#eceae2] pb-6">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#6B8E3D]">
                {lang === 'ur' ? 'خصوصی آفرز اور پوسٹرز' : 'SPECIAL DEALS & PROMOTIONS'}
              </div>
              <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#191d14] mt-1">
                {lang === 'ur' ? 'موجودہ آفرز' : 'Latest Offers'}
              </h1>
              <p className="text-sm text-[#606459] mt-1">
                {lang === 'ur'
                  ? 'ہماری تازہ ترین سیل، ڈسکاؤنٹ پوسٹرز اور آفرز یہاں دیکھیں۔'
                  : 'Browse active store promotions, discount posters and limited-time deals.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                clearAllFilters();
                navigateToPage('shop');
              }}
              className="px-5 py-2.5 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>{lang === 'ur' ? 'شاپنگ کریں' : 'Shop all products'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {storeOffers.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#dfd8c8] bg-[#faf9f5] py-16 px-6 text-center space-y-3">
              <Tag className="w-10 h-10 text-[#9aa08f] mx-auto" />
              <h3 className="font-serif text-xl font-semibold text-[#191d14]">
                {lang === 'ur' ? 'ابھی کوئی آفر لائیو نہیں ہے' : 'No active offers right now'}
              </h3>
              <p className="text-xs text-[#606459] max-w-md mx-auto">
                {lang === 'ur'
                  ? 'نئی سیلز اور پوسٹرز جلد یہاں اپ لوڈ ہوں گے۔ تمام دستیاب پروڈکٹس کے لیے شاپ دیکھیں۔'
                  : 'New promotional posters and deals will appear here as soon as they are published.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {storeOffers.map((offer) => (
                <article
                  key={offer.offerId}
                  className="bg-white rounded-3xl border border-[#eceae2] overflow-hidden shadow-xs hover:shadow-md transition-shadow flex flex-col"
                >
                  <div className="relative aspect-[4/3] bg-[#f8f7f2] overflow-hidden">
                    {offer.posterUrl ? (
                      <img
                        src={offer.posterUrl}
                        alt={offer.title}
                        onClick={() => setZoomOfferPoster(offer.posterUrl)}
                        className="w-full h-full object-cover cursor-zoom-in hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#9aa08f]">
                        <Tag className="w-12 h-12 opacity-60" />
                      </div>
                    )}
                    {offer.discountText && (
                      <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-[#DDA93A] text-[#1c1c1a] text-xs font-extrabold uppercase tracking-wide shadow">
                        {offer.discountText}
                      </span>
                    )}
                  </div>
                  <div className="p-5 flex-1 flex flex-col gap-2">
                    <h2 className="font-serif text-xl font-semibold text-[#191d14] leading-snug">
                      {offer.title}
                    </h2>
                    {offer.description && (
                      <p className="text-xs sm:text-sm text-[#4e5347] leading-relaxed whitespace-pre-line">
                        {offer.description}
                      </p>
                    )}
                    {offer.expiresAt && (
                      <div className="text-[11px] font-semibold text-[#6B8E3D] pt-1">
                        {lang === 'ur' ? `آخری تاریخ: ${offer.expiresAt}` : `Valid until ${offer.expiresAt}`}
                      </div>
                    )}
                    <div className="mt-auto pt-3 flex items-center gap-2">
                      {offer.posterUrl && (
                        <button
                          type="button"
                          onClick={() => setZoomOfferPoster(offer.posterUrl)}
                          className="flex-1 py-2 rounded-full border border-[#d6d0c0] bg-white hover:bg-[#f4f7ee] text-[#1f2419] text-xs font-bold cursor-pointer"
                        >
                          {lang === 'ur' ? 'پوسٹر دیکھیں' : 'View Poster'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          clearAllFilters();
                          navigateToPage('shop');
                        }}
                        className="flex-1 py-2 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white text-xs font-bold cursor-pointer"
                      >
                        {lang === 'ur' ? 'ابھی خریدیں' : 'Shop Now'}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {zoomOfferPoster && (
            <div
              className="fixed inset-0 z-[130] bg-black/85 flex items-center justify-center p-4"
              onClick={() => setZoomOfferPoster('')}
            >
              <button
                type="button"
                onClick={() => setZoomOfferPoster('')}
                className="fixed top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                aria-label="Close poster"
              >
                <X className="w-5 h-5" />
              </button>
              <img
                src={zoomOfferPoster}
                alt="Offer poster full view"
                className="max-w-full max-h-[90vh] rounded-2xl object-contain"
              />
            </div>
          )}
        </div>
      )}

      {/* ───────── SEPARATE CUSTOMER ACCOUNT PAGE ───────── */}
      {activePage === 'account' && (
        <div key="page-account" className="idai-page-enter">
          <StoreAccountView
            customer={customerAccount}
            authToken={customerToken}
            currency={currency}
            isUr={lang === 'ur'}
            initialTab={accountTab}
            formatPrice={formatCurrency}
            onAuthChange={(nextCustomer, nextToken) => {
              setCustomerAccount(nextCustomer);
              if (typeof nextToken === 'string') setCustomerToken(nextToken);
            }}
            onNavigateShop={() => {
              clearAllFilters();
              navigateToPage('shop');
            }}
          />
        </div>
      )}

      {/* ───────── SEPARATE CHECKOUT PAGE ───────── */}
      {activePage === 'checkout' && (
        <div key="page-checkout" className="idai-page-enter">
          <StoreCheckoutPage
            storeName={storeName}
            currency={currency}
            waNumber={waNumber}
            isUr={lang === 'ur'}
            cartEntries={cartEntries}
            cartCount={cartCount}
            cartSubtotal={cartSubtotal}
            autoWeightKg={weightSummary.totalWeightKg}
            itemsWithoutWeight={weightSummary.itemsWithoutWeight}
            effectiveWeightKg={effectiveWeightKg}
            weightEdited={weightOverrideKg !== null}
            suggestedWeightFee={suggestedWeightFee}
            deliveryFee={deliveryFee}
            deliveryChargeEdited={deliveryFeeOverride !== null}
            appliedCoupon={appliedCoupon}
            couponDiscountAmount={couponDiscountAmount}
            couponCodeInput={couponCodeInput}
            couponError={couponError}
            couponApplying={couponApplying}
            grandTotal={grandTotal}
            deliveryType={deliveryType}
            custName={custName}
            custPhone={custPhone}
            custEmail={custEmail}
            custCity={custCity}
            custAddress={custAddress}
            paymentMethod={paymentMethod}
            onlineBanks={onlineBanks}
            selectedBankId={selectedBankId}
            paymentRef={paymentRef}
            paymentSlip={paymentSlip}
            paymentSlipName={paymentSlipName}
            paymentSlipType={paymentSlipType}
            copiedBankKey={copiedBankKey}
            autoFollowOnOrder={autoFollowOnOrder}
            placingOrder={placingOrder}
            orderError={orderError}
            placedOrder={placedOrder}
            paymentSlipInputRef={paymentSlipInputRef}
            onBackToShop={() => navigateToPage('shop')}
            onTrackOrder={() => {
              setPlacedOrder(null);
              setAccountTab('orders');
              navigateToPage('account');
            }}
            onResetPlacedOrder={() => setPlacedOrder(null)}
            onUpdateCartQty={updateCartQty}
            onChangeDeliveryType={(val) => {
              setDeliveryType(val);
              setDeliveryFeeOverride(null);
            }}
            onChangeCustName={setCustName}
            onChangeCustPhone={setCustPhone}
            onChangeCustEmail={setCustEmail}
            onChangeCustCity={setCustCity}
            onChangeCustAddress={setCustAddress}
            onChangePaymentMethod={setPaymentMethod}
            onChangeSelectedBankId={setSelectedBankId}
            onCopyBankAccount={(bk) => {
              void navigator.clipboard
                .writeText(bk.accountNumber || bk.iban || '')
                .then(() => {
                  setCopiedBankKey(bk.bankId);
                  window.setTimeout(() => setCopiedBankKey(''), 1500);
                });
            }}
            onChangePaymentRef={setPaymentRef}
            onPaymentSlipFile={(file) => void handlePaymentSlipChange(file)}
            onClearPaymentSlip={() => {
              setPaymentSlip('');
              setPaymentSlipName('');
              setPaymentSlipType('');
              setPaymentSlipSize(0);
            }}
            onChangeAutoFollow={setAutoFollowOnOrder}
            onChangeCouponInput={setCouponCodeInput}
            onApplyCoupon={() => void handleApplyCoupon()}
            onRemoveCoupon={() => {
              setAppliedCoupon(null);
              setCouponError('');
            }}
            onChangeWeightKg={(val) => {
              setWeightOverrideKg(val);
              setDeliveryFeeOverride(null);
            }}
            onChangeDeliveryFeeOverride={setDeliveryFeeOverride}
            onSubmitOrder={(e) => void handlePlaceOrder(e)}
          />
        </div>
      )}

      {/* ───────── SEPARATE ABOUT PAGE (Matches Screenshots 8 & 9) ───────── */}
      {activePage === 'about' && (
        <div key="page-about" id="about" className="idai-page-enter">
          {/* About Banner */}
          <section className="relative w-full h-[290px] sm:h-[330px] bg-[#242c1d] overflow-hidden">
            <img
              src={ABOUT_BANNER_IMAGE}
              alt="About IDAI STORES 43"
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#171d12]/88 via-[#1d2416]/62 to-[#1d2416]/25" />
            <div className="relative z-10 max-w-6xl mx-auto h-full px-5 sm:px-8 flex flex-col justify-center">
              <div className="max-w-xl space-y-3">
                <div className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#DDA93A]">
                  THE IDAI STORY
                </div>
                <h1 className="font-['Playfair_Display',Georgia,serif] text-3xl sm:text-5xl font-bold text-white leading-[1.1] tracking-tight">
                  Purpose is more important than need.
                </h1>
                <p className="text-sm sm:text-base text-white/85 leading-relaxed">
                  A thoughtful mix of everyday essentials and delightful finds, selected with care.
                </p>
              </div>
            </div>
          </section>

          {/* Story / Mission / Vision Cards */}
          <section className="bg-white py-16 px-4 sm:px-6">
            <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  icon: Heart,
                  title: 'Our Story',
                  body: 'We believe a store can be more than a place to shop. IDAI is built around the small details that make a home, a school day, or a thoughtful gift feel just right.',
                },
                {
                  icon: Lightbulb,
                  title: 'Our Mission',
                  body: 'To make useful, well-chosen non-food products easy to discover, with warm service and convenient delivery across Pakistan.',
                },
                {
                  icon: Compass,
                  title: 'Our Vision',
                  body: 'To be a trusted destination where thoughtful choices, dependable service, and everyday inspiration come together.',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.title}
                    className="bg-white border border-[#ecebe6] rounded-3xl p-7 shadow-xs hover:shadow-md transition-shadow"
                  >
                    <div className="w-11 h-11 rounded-full bg-[#f1f4ea] text-[#6B8E3D] flex items-center justify-center mb-5">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h2 className="font-['Playfair_Display',Georgia,serif] text-xl font-bold text-[#191d14] mb-3">
                      {card.title}
                    </h2>
                    <p className="text-sm text-[#5f6358] leading-relaxed">{card.body}</p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Our Values Section */}
          <section className="bg-[#f8f9f5] border-t border-[#ecebe6] py-16 px-4 sm:px-6">
            <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
              {/* Left Rounded Image with Pill & Gold Ring Accent */}
              <div className="relative">
                <div className="rounded-3xl overflow-hidden shadow-md border border-[#e7e5dc] aspect-[4/3] bg-[#eae8df] relative">
                  <img
                    src={ABOUT_VALUES_IMAGE}
                    alt="Thoughtfully selected everyday essentials"
                    className="w-full h-full object-cover"
                  />
                  {/* Decorative gold ring accent at top-right */}
                  <div className="w-16 h-16 rounded-full border-[5px] border-[#DDA93A] absolute -top-3 -right-3 pointer-events-none" />
                  {/* Floating white pill badge */}
                  <div className="absolute bottom-4 left-4 bg-white/95 backdrop-blur-xs text-[#191d14] text-xs font-bold px-4 py-2 rounded-full shadow-sm">
                    Thoughtfully selected, every day
                  </div>
                </div>
              </div>

              {/* Right Stacked Values */}
              <div className="space-y-5">
                <div>
                  <div className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#6B8E3D] mb-2">
                    WHAT MATTERS TO US
                  </div>
                  <h2 className="font-['Playfair_Display',Georgia,serif] text-3xl sm:text-4xl font-bold text-[#191d14]">
                    Our Values
                  </h2>
                </div>

                <div className="space-y-3.5">
                  {[
                    {
                      icon: Heart,
                      title: 'Thoughtful choices',
                      body: 'We look for useful, joyful finds that make everyday routines feel a little more special.',
                    },
                    {
                      icon: ShieldCheck,
                      title: 'Care you can trust',
                      body: 'Clear product information, attentive support, and Cash on Delivery for added peace of mind.',
                    },
                    {
                      icon: Compass,
                      title: 'Purpose in every pick',
                      body: 'Our collection is focused on stationery, toys, gifts, kitchenware, bags, and home essentials.',
                    },
                  ].map((val) => {
                    const Icon = val.icon;
                    return (
                      <div
                        key={val.title}
                        className="bg-white border border-[#ecebe6] rounded-2xl p-4 sm:p-5 flex items-start gap-4 shadow-2xs"
                      >
                        <div className="w-9 h-9 rounded-full bg-[#f1f4ea] text-[#6B8E3D] flex items-center justify-center shrink-0 mt-0.5">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-[#191d14]">{val.title}</h3>
                          <p className="text-xs sm:text-[13px] text-[#5f6358] mt-1 leading-relaxed">
                            {val.body}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      clearAllFilters();
                      navigateToPage('shop');
                    }}
                    className="px-6 py-3 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white text-sm font-bold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                  >
                    <span>Explore the collection</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ───────── SEPARATE CONTACT PAGE (Matches Screenshots 10 & 11) ───────── */}
      {activePage === 'contact' && (
        <div key="page-contact" id="contact" className="idai-page-enter">
          {/* Contact Banner */}
          <section className="relative w-full h-[290px] sm:h-[320px] bg-[#242c1d] overflow-hidden">
            <img
              src={ABOUT_BANNER_IMAGE}
              alt="Contact IDAI STORES 43"
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#171d12]/88 via-[#1d2416]/62 to-[#1d2416]/25" />
            <div className="relative z-10 max-w-6xl mx-auto h-full px-5 sm:px-8 flex flex-col justify-center">
              <div className="max-w-xl space-y-3">
                <div className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#DDA93A]">
                  WE ARE HERE TO HELP
                </div>
                <h1 className="font-['Playfair_Display',Georgia,serif] text-3xl sm:text-5xl font-bold text-white leading-[1.1] tracking-tight">
                  Contact Us
                </h1>
                <p className="text-sm sm:text-base text-white/85 leading-relaxed">
                  Questions about an order or looking for a thoughtful find? Send us a message or talk with our team.
                </p>
              </div>
            </div>
          </section>

          {/* 2-Column Contact Content */}
          <section className="bg-[#faf9f5] py-14 px-4 sm:px-6">
            <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-7 items-start">
              {/* Left Column: Dark Get in touch Card + Map */}
              <div className="space-y-5">
                <div className="bg-[#191917] text-white rounded-3xl p-7 shadow-lg space-y-6">
                  <h2 className="font-['Playfair_Display',Georgia,serif] text-2xl font-bold">
                    Get in touch
                  </h2>

                  <div className="space-y-5 text-sm">
                    <div className="flex items-start gap-3">
                      <MapPin className="w-4 h-4 text-[#DDA93A] shrink-0 mt-1" />
                      <div>
                        <div className="text-xs font-bold text-white">Visit us</div>
                        <div className="text-xs text-[#c7c5bc] mt-0.5 leading-relaxed">
                          {contactVisitAddress}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <Phone className="w-4 h-4 text-[#DDA93A] shrink-0 mt-1" />
                      <div>
                        <div className="text-xs font-bold text-white">Call us</div>
                        <a
                          href={`tel:${storePhone}`}
                          className="text-xs text-[#c7c5bc] hover:text-white mt-0.5 block tabular-nums"
                        >
                          {contactPhoneDisplay}
                        </a>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <Mail className="w-4 h-4 text-[#DDA93A] shrink-0 mt-1" />
                      <div>
                        <div className="text-xs font-bold text-white">Email</div>
                        <a
                          href={`mailto:${storeEmail}`}
                          className="text-xs text-[#c7c5bc] hover:text-white mt-0.5 block leading-relaxed break-all"
                        >
                          {storeEmail}
                        </a>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 pt-1">
                    <button
                      type="button"
                      onClick={() => openChatSmooth('ai')}
                      className="w-full h-11 rounded-full bg-[#DDA93A] hover:bg-[#cc992d] text-[#191917] text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Talk to our AI Agent</span>
                    </button>

                    <a
                      href={buildWhatsAppChatUrl(
                        waNumber,
                        `Assalam o Alaikum ${storeName}! I have a question.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-11 rounded-full border border-white/25 hover:border-white/50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Message us on WhatsApp</span>
                    </a>
                  </div>
                </div>

                {/* Location Map Card */}
                <div className="bg-white rounded-3xl border border-[#ecebe6] overflow-hidden shadow-xs">
                  <div className="h-[220px] w-full bg-[#ebeae3]">
                    <iframe
                      title={`${storeName} Location Map`}
                      src={`https://maps.google.com/maps?q=${contactMapQuery}&t=&z=15&ie=UTF8&iwloc=&output=embed`}
                      loading="lazy"
                      referrerPolicy="no-referrer-when-downgrade"
                      className="w-full h-full border-0"
                    />
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#5f6358] truncate">
                      IDAI Stores 43 · Kundan Sian, Daska
                    </span>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${contactMapQuery}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-[#6B8E3D] hover:underline whitespace-nowrap shrink-0"
                    >
                      Open map
                    </a>
                  </div>
                </div>
              </div>

              {/* Right Column: White Send us a message Form Card */}
              <div className="bg-white border border-[#ecebe6] rounded-3xl p-7 sm:p-9 shadow-xs">
                <h2 className="font-['Playfair_Display',Georgia,serif] text-2xl sm:text-3xl font-bold text-[#191d14]">
                  Send us a message
                </h2>
                <p className="text-sm text-[#606459] mt-1.5">
                  Our team will get back to you as soon as possible.
                </p>

                <form onSubmit={handleContactSubmit} className="space-y-5 mt-6">
                  <div>
                    <label className="block text-xs font-bold text-[#2c3125] mb-1.5">
                      Your name
                    </label>
                    <input
                      type="text"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      required
                      className="w-full h-11 px-4 rounded-xl border border-[#dfd8c8] bg-white text-sm text-[#191d14] focus:outline-none focus:border-[#6B8E3D] focus:ring-2 focus:ring-[#6B8E3D]/15"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#2c3125] mb-1.5">
                      Email address
                    </label>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      required
                      className="w-full h-11 px-4 rounded-xl border border-[#dfd8c8] bg-white text-sm text-[#191d14] focus:outline-none focus:border-[#6B8E3D] focus:ring-2 focus:ring-[#6B8E3D]/15"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#2c3125] mb-1.5">
                      How can we help?
                    </label>
                    <textarea
                      rows={5}
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                      required
                      className="w-full px-4 py-3 rounded-xl border border-[#dfd8c8] bg-white text-sm text-[#191d14] focus:outline-none focus:border-[#6B8E3D] focus:ring-2 focus:ring-[#6B8E3D]/15 resize-y"
                    />
                  </div>

                  {contactError && (
                    <div className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                      {contactError}
                    </div>
                  )}

                  {contactNotice && (
                    <div className="text-xs font-semibold text-[#3f5522] bg-[#f4f7ee] border border-[#6B8E3D]/30 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#6B8E3D] shrink-0" />
                      <span>{contactNotice}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={contactSending}
                    className="w-full h-12 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
                  >
                    {contactSending ? 'Sending...' : 'Send message'}
                  </button>
                </form>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ───────── FOOTER (Matches Screenshot 4) ───────── */}
      <footer className="mt-auto bg-[#1c1c1a] text-[#d6d4cc]">
        {/* Thin Announcement Strip */}
        <div className="bg-[#232320] border-b border-white/10 py-2.5 px-4 text-center text-[11px] sm:text-xs font-medium text-[#e5e3db]">
          {pageConfig.promoBanner ||
            'Thoughtful finds, delivered to your door · Delivery charges vary based on weight, dimensions, and location.'}
        </div>

        {/* 5-Column Main Footer */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-10 text-sm">
          {/* Col 1: Brand */}
          <div className="space-y-4">
            <div className="inline-flex bg-white/95 p-2 rounded-xl">
              <img
                src={LOGO_URL}
                alt="IDAI STORES 43"
                className="h-12 w-auto object-contain"
              />
            </div>
            <p className="text-xs leading-relaxed text-[#b9b6ac]">{t.footerTagline}</p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {['f', 'ig', 'tt', 'wa'].map((soc) => (
                <a
                  key={soc}
                  href={
                    soc === 'wa'
                      ? buildWhatsAppChatUrl(waNumber, `Assalam o Alaikum ${storeName}!`)
                      : '#contact'
                  }
                  target={soc === 'wa' ? '_blank' : undefined}
                  rel={soc === 'wa' ? 'noopener noreferrer' : undefined}
                  className="w-9 h-9 rounded-full border border-white/20 hover:border-[#DDA93A] hover:text-[#DDA93A] flex items-center justify-center text-xs font-bold uppercase transition-colors"
                >
                  {soc === 'ig' ? 'in' : soc}
                </a>
              ))}
            </div>
          </div>

          {/* Col 2: Explore IDAI */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold tracking-[0.14em] uppercase text-[#DDA93A]">
              {t.exploreIdai}
            </h4>
            <ul className="space-y-2.5 text-xs">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    clearAllFilters();
                    navigateToPage('shop');
                  }}
                  className="hover:text-white cursor-pointer"
                >
                  {t.shopAll}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateToPage('about')}
                  className="hover:text-white cursor-pointer"
                >
                  Our story
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateToPage('contact')}
                  className="hover:text-white cursor-pointer"
                >
                  {t.navContact}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateToPage('about')}
                  className="hover:text-white cursor-pointer"
                >
                  {t.deliveryReturns}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setCartOpen(true)}
                  className="hover:text-white cursor-pointer"
                >
                  {t.yourCart}
                </button>
              </li>
            </ul>
          </div>

          {/* Col 3: Live Categories */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold tracking-[0.14em] uppercase text-[#DDA93A]">
              {t.categoriesHeading}
            </h4>
            <ul className="space-y-2.5 text-xs">
              {(liveCategories.length > 0
                ? liveCategories.slice(0, 7).map((c) => c.name)
                : FEATURED_CATEGORIES.map((c) => c.title)
              ).map((name) => (
                <li key={name}>
                  <button
                    type="button"
                    onClick={() => {
                      const matched = FEATURED_CATEGORIES.find((f) => f.title === name);
                      if (matched) {
                        handleFeaturedCategoryClick(matched);
                      } else {
                        setFeaturedCatFilter(null);
                        setSelectedCats([name]);
                        navigateToPage('shop');
                      }
                    }}
                    className="hover:text-white text-left cursor-pointer"
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 4: Get in Touch */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold tracking-[0.14em] uppercase text-[#DDA93A]">
              {t.getInTouch}
            </h4>
            <ul className="space-y-3 text-xs">
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#DDA93A] shrink-0 mt-0.5" />
                <span>{storeAddress}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#DDA93A] shrink-0" />
                <a href={`tel:${contactPhoneDisplay}`} className="hover:text-white tabular-nums">
                  {contactPhoneDisplay}
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#DDA93A] shrink-0" />
                <a href={`mailto:${storeEmail}`} className="hover:text-white break-all">
                  {storeEmail}
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <MessageCircle className="w-4 h-4 text-[#DDA93A] shrink-0" />
                <a
                  href={buildWhatsAppChatUrl(waNumber, `Assalam o Alaikum ${storeName}!`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white"
                >
                  {t.chatWhatsApp}
                </a>
              </li>
            </ul>
          </div>

          {/* Col 5: Newsletter Join */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold tracking-[0.14em] uppercase text-[#DDA93A]">
              {t.noteHeading}
            </h4>
            <p className="text-xs text-[#b9b6ac] leading-relaxed">{t.noteSub}</p>
            <form onSubmit={handleNewsletterJoin} className="flex items-center gap-2">
              <input
                type="email"
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder={t.emailPlaceholder}
                className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-[#2a2a27] border border-white/15 text-xs text-white placeholder:text-[#8c8980] focus:outline-none focus:border-[#DDA93A]"
              />
              <button
                type="submit"
                disabled={newsletterSaving}
                className="h-10 px-4 rounded-lg bg-[#DDA93A] hover:bg-[#c9962b] disabled:opacity-60 text-[#1c1c1a] text-xs font-bold shrink-0 cursor-pointer"
              >
                {t.join}
              </button>
            </form>
            {newsletterStatus && (
              <div className="text-[11px] font-medium text-[#DDA93A]">{newsletterStatus}</div>
            )}
          </div>
        </div>

        <div className="border-t border-white/10 py-4 px-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-[#9b988e]">
          <span>© {new Date().getFullYear()} {storeName}. Purpose Is More Important Than Need.</span>
          <a
            href={useBrandPrefix ? '/idaistores43/admin' : '/admin'}
            className="text-[#DDA93A] hover:underline font-semibold"
          >
            CMS Admin
          </a>
        </div>
      </footer>

      {/* ───────── FLOATING ACTION BUTTONS (Separate AI Assistant & Live Store Chat; WhatsApp removed) ───────── */}
      <div ref={chatButtonsRef} className="fixed bottom-5 right-5 z-40 flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll to top"
          className="w-11 h-11 rounded-full bg-white/90 hover:bg-white border border-[#dfd8c8] shadow-md text-[#1f2419] flex items-center justify-center cursor-pointer transition-transform hover:-translate-y-0.5"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            if (chatOpen && chatTab === 'ai') {
              closeChatSmooth();
            } else {
              openChatSmooth('ai');
            }
          }}
          aria-label="AI Product Assistant"
          title="AI Assistant — Product Guide"
          className="group relative w-12 h-12 rounded-full bg-[#1c1c1a] hover:bg-[#31332d] border border-[#DDA93A]/60 shadow-lg text-[#DDA93A] flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
        >
          <Sparkles className="w-5 h-5" />
          <span className="pointer-events-none hidden sm:block absolute right-14 px-2.5 py-1 rounded-lg bg-[#1c1c1a] text-white text-[11px] font-semibold whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity shadow-md">
            AI Assistant
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            if (chatOpen && chatTab === 'store') {
              closeChatSmooth();
            } else {
              openChatSmooth('store');
            }
          }}
          aria-label="Live Store Chat"
          title="Live Chat with Store"
          className="group relative w-12 h-12 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] shadow-lg text-white flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
        >
          <MessageCircle className="w-5 h-5" />
          {(liveChatThread?.unreadByCustomer || 0) > 0 && !(chatOpen && chatTab === 'store') && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow">
              {liveChatThread!.unreadByCustomer}
            </span>
          )}
          <span className="pointer-events-none hidden sm:block absolute right-14 px-2.5 py-1 rounded-lg bg-[#1c1c1a] text-white text-[11px] font-semibold whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity shadow-md">
            Live Chat
          </span>
        </button>
      </div>

      {/* ───────── SET PASSWORD POPUP (Auto-Signup After Checkout) ───────── */}
      <SetPasswordModal
        open={setPwdModalOpen}
        customerName={setPwdInfo.name}
        phone={setPwdInfo.phone}
        authToken={customerToken}
        isUr={lang === 'ur'}
        onClose={() => setSetPwdModalOpen(false)}
        onSaved={(updatedCustomer) => {
          setCustomerAccount(updatedCustomer);
          showToast(lang === 'ur' ? 'پاس ورڈ محفوظ ہو گیا!' : 'Password saved successfully!');
        }}
      />

      {/* ───────── WISHLIST DRAWER ───────── */}
      {wishlistOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex justify-end"
          onClick={() => setWishlistOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#eceae2] flex items-center justify-between">
              <h3 className="font-['Playfair_Display',Georgia,serif] text-xl font-bold text-[#191d14]">
                Wishlist ({wishlistItems.length})
              </h3>
              <button
                type="button"
                onClick={() => setWishlistOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#f4f7ee] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {wishlistItems.length === 0 ? (
                <div className="py-16 text-center text-sm text-[#8c8a80]">
                  Your wishlist is empty.
                </div>
              ) : (
                wishlistItems.map((it) => (
                  <div
                    key={it.itemId}
                    className="flex items-center gap-3 border border-[#e5e2d8] rounded-none p-2.5"
                  >
                    <div className="w-16 h-16 aspect-square rounded-none bg-white border border-[#eceae2] overflow-hidden shrink-0">
                      {it.image && (
                        <img
                          src={it.image}
                          alt={it.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain bg-white"
                        />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-[#191d14] truncate">{it.name}</div>
                      <div className="flex items-baseline gap-2 flex-wrap text-xs tabular-nums">
                        <span className="font-semibold text-[#5c7b33]">
                          {currency} {getItemPricing(it).price.toLocaleString()}
                        </span>
                        {getItemPricing(it).isSpecialPrice && (
                          <span className="text-[11px] text-[#8c8a80] line-through">
                            {currency} {getItemPricing(it).originalPrice.toLocaleString()}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          addToCart(it, 1, true);
                          setWishlistOpen(false);
                        }}
                        className="mt-1.5 px-3 py-1 rounded-full bg-[#6B8E3D] text-white text-[11px] font-bold cursor-pointer"
                      >
                        {it.inStock ? t.orderNow : t.outOfStock}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleWishlist(it.itemId)}
                      className="p-1.5 text-[#8c8a80] hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ───────── SIMPLIFIED CART SIDEBAR (Proceed to Checkout -> /checkout) ───────── */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex justify-end"
          onClick={() => setCartOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#eceae2] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-[#6B8E3D]" />
                <h3 className="font-['Playfair_Display',Georgia,serif] text-xl font-bold text-[#191d14]">
                  {t.yourCart} ({cartCount})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Close cart"
                className="p-1.5 rounded-full hover:bg-[#f4f7ee] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {cartEntries.length === 0 ? (
                <div className="py-20 text-center space-y-3">
                  <ShoppingBag className="w-12 h-12 text-[#c8c4b8] mx-auto" />
                  <div className="text-sm font-semibold text-[#606459]">Your cart is empty.</div>
                  <button
                    type="button"
                    onClick={() => {
                      setCartOpen(false);
                      navigateToPage('shop');
                    }}
                    className="px-5 py-2.5 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white text-xs font-bold cursor-pointer transition-all active:scale-[0.98]"
                  >
                    {t.browseAll}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {cartEntries.map(({ item, qty, unitPrice, lineTotal }) => {
                    const thumb = item.images?.[0] || item.image || '';
                    return (
                      <div
                        key={item.itemId}
                        className="flex items-center gap-3 border border-[#eceae2] rounded-xl p-2.5 bg-[#fcfcf9]"
                      >
                        <div className="w-16 h-16 rounded-lg bg-[#f4f2ec] overflow-hidden shrink-0 flex items-center justify-center">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={item.name}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Package className="w-6 h-6 text-[#9aa08f]" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              setCartOpen(false);
                              openProductPage(item);
                            }}
                            className="text-left text-xs font-bold text-[#191d14] hover:text-[#5c7b33] truncate block w-full cursor-pointer"
                          >
                            {item.name}
                          </button>
                          <div className="text-[11px] text-[#606459] tabular-nums mt-0.5">
                            {formatCurrency(currency, unitPrice)} × {qty}
                          </div>
                          <div className="flex items-center gap-2 mt-1.5">
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.itemId, -1)}
                              aria-label="Decrease quantity"
                              className="w-6 h-6 rounded border border-[#dfd8c8] bg-white hover:bg-[#f4f7ee] flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="text-xs font-bold min-w-[20px] text-center tabular-nums">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.itemId, 1)}
                              aria-label="Increase quantity"
                              className="w-6 h-6 rounded border border-[#dfd8c8] bg-white hover:bg-[#f4f7ee] flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-extrabold text-[#191d14] tabular-nums">
                            {formatCurrency(currency, lineTotal)}
                          </div>
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.itemId, -qty)}
                            aria-label="Remove item"
                            className="text-[#8c8a80] hover:text-rose-500 mt-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {cartEntries.length > 0 && (
              <div className="p-5 border-t border-[#eceae2] bg-[#faf9f6] space-y-3">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-[#606459]">
                    Subtotal ({cartCount} {cartCount === 1 ? 'item' : 'items'})
                  </span>
                  <span className="text-lg font-extrabold text-[#191d14] tabular-nums">
                    {formatCurrency(currency, cartSubtotal)}
                  </span>
                </div>
                <p className="text-[11px] text-[#7a7d72]">
                  Promo codes &amp; weight-based delivery are calculated at checkout.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPlacedOrder(null);
                    setOrderError('');
                    setCartOpen(false);
                    navigateToPage('checkout');
                  }}
                  className="w-full py-3.5 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white text-sm font-bold shadow-md inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                >
                  <span>{lang === 'ur' ? 'چیک آؤٹ پر جائیں' : 'Proceed to Checkout'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ───────── CUSTOMER ACCOUNT & WHOLESALE MODAL ───────── */}
      {accountOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setAccountOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 relative max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setAccountOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-[#f4f7ee] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-3">
              <img src={LOGO_URL} alt="IDAI STORES 43" className="h-10 w-auto object-contain" />
              <div>
                <h3 className="font-['Playfair_Display',Georgia,serif] text-xl font-bold text-[#191d14]">
                  Customer Account
                </h3>
                <p className="text-[11px] text-[#606459]">Retail &amp; Wholesale Reseller Portal</p>
              </div>
            </div>

            {!fbUser ? (
              <div className="space-y-3 pt-2">
                <p className="text-xs text-[#54584e] leading-relaxed">
                  Sign in with Google to save your details, track orders, or apply for a Wholesale
                  Reseller ID with special pricing on {storeName}.
                </p>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleGoogleSignIn()}
                  className="w-full py-2.5 px-4 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{authBusy ? 'Signing in...' : 'Continue with Google'}</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleSaveCustomerProfile} className="space-y-3 text-xs">
                <div className="p-3 rounded-xl bg-[#f4f7ee] border border-[#6B8E3D]/25 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-[#191d14] truncate">{fbUser.email}</div>
                    {approvedWholesale && (
                      <div className="text-[11px] font-bold text-[#5c7b33]">
                        Approved Wholesale · {customerProfile?.wholesaleId}
                      </div>
                    )}
                    {customerProfile?.accountType === 'wholesale' &&
                      customerProfile?.wholesaleStatus === 'pending' && (
                        <div className="text-[11px] font-semibold text-amber-700">
                          Wholesale ID Pending Approval
                        </div>
                      )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void signOutMarketCustomer();
                      setCustomerProfile(null);
                      setFbUser(null);
                    }}
                    className="p-1.5 text-[#606459] hover:text-rose-600 cursor-pointer shrink-0"
                    title="Sign Out"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>

                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Full Name *"
                  className="w-full px-3 py-2 rounded-xl border border-[#dfd8c8]"
                />
                <input
                  type="tel"
                  required
                  value={regMobile}
                  onChange={(e) => setRegMobile(e.target.value)}
                  placeholder="Mobile / WhatsApp Number *"
                  className="w-full px-3 py-2 rounded-xl border border-[#dfd8c8] tabular-nums"
                />
                <input
                  type="text"
                  value={regCity}
                  onChange={(e) => setRegCity(e.target.value)}
                  placeholder="City"
                  className="w-full px-3 py-2 rounded-xl border border-[#dfd8c8]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRegAccountType('retail')}
                    className={`py-2 rounded-xl border font-bold cursor-pointer ${
                      regAccountType === 'retail'
                        ? 'bg-[#f4f7ee] border-[#6B8E3D] text-[#3f5522]'
                        : 'border-[#dfd8c8] text-[#606459]'
                    }`}
                  >
                    Retail Customer
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegAccountType('wholesale')}
                    className={`py-2 rounded-xl border font-bold cursor-pointer ${
                      regAccountType === 'wholesale'
                        ? 'bg-[#f4f7ee] border-[#6B8E3D] text-[#3f5522]'
                        : 'border-[#dfd8c8] text-[#606459]'
                    }`}
                  >
                    Wholesale Reseller
                  </button>
                </div>
                {regAccountType === 'wholesale' && (
                  <input
                    type="text"
                    value={regShopName}
                    onChange={(e) => setRegShopName(e.target.value)}
                    placeholder="Shop / Business Name"
                    className="w-full px-3 py-2 rounded-xl border border-[#dfd8c8]"
                  />
                )}
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="w-full py-2.5 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {savingProfile ? 'Saving...' : 'Save Profile'}
                </button>
              </form>
            )}

            {profileNotice && (
              <div className="p-2.5 rounded-lg bg-[#f4f7ee] border border-[#6B8E3D]/30 text-xs text-[#3f5522] font-medium">
                {profileNotice}
              </div>
            )}
            {authError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                {authError}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ───────── AI ASSISTANT & LIVE STORE CHAT MODAL (Smooth animations, Expand/Restore, Outside-click close) ───────── */}
      {chatMounted && (
        <>
          <div
            aria-hidden="true"
            className={`fixed inset-0 z-40 bg-black/20 backdrop-blur-[1px] ${
              chatClosing ? 'idai-chat-backdrop-exit' : 'idai-chat-backdrop-enter'
            }`}
          />
          <div
            ref={chatWindowRef}
            className={`idai-chat-window fixed z-50 bg-white border border-[#dfd8c8] shadow-2xl flex flex-col overflow-hidden ${
              chatExpanded
                ? 'inset-2 sm:inset-5 w-auto h-auto rounded-2xl'
                : 'bottom-20 right-4 sm:right-6 w-[calc(100vw-2rem)] max-w-[400px] h-[540px] max-h-[calc(100vh-7rem)] rounded-2xl'
            } ${chatClosing ? 'idai-chat-exit' : 'idai-chat-enter'}`}
          >
            <div className="px-4 py-3 bg-[#1c1c1a] text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                    chatTab === 'ai'
                      ? 'bg-[#DDA93A]/20 border border-[#DDA93A]/50 text-[#DDA93A]'
                      : 'bg-[#6B8E3D]/25 border border-[#8BB354]/50 text-[#8BB354]'
                  }`}
                >
                  {chatTab === 'ai' ? (
                    <Sparkles className={`w-4 h-4 ${aiBusy ? 'idai-sparkle-pulse' : ''}`} />
                  ) : (
                    <MessageCircle className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate flex items-center gap-1.5">
                    <span>
                      {chatTab === 'ai' ? `${storeName} AI Sales Agent` : `Live Chat — ${storeName}`}
                    </span>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  </div>
                  <div className="text-[10px] text-[#c7c3b7] truncate">
                    {chatTab === 'ai'
                      ? `Urdu • English • Voice • Images/Docs • ${items.length} products`
                      : 'Messages go directly to our Online Store team'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {chatTab === 'ai' && (
                  <button
                    type="button"
                    onClick={handleStartNewAiChat}
                    title="Start a new AI chat"
                    aria-label="New chat"
                    className="p-1.5 rounded-full hover:bg-white/15 text-[#d9d5c8] hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setChatExpanded((prev) => !prev)}
                  title={chatExpanded ? 'Restore window size' : 'Expand to full screen'}
                  aria-label={chatExpanded ? 'Restore window size' : 'Expand to full screen'}
                  className="p-1.5 rounded-full hover:bg-white/15 text-[#d9d5c8] hover:text-white cursor-pointer"
                >
                  {chatExpanded ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={closeChatSmooth}
                  className="p-1.5 rounded-full hover:bg-white/15 text-[#d9d5c8] hover:text-white cursor-pointer"
                  aria-label="Close chat"
                  title="Close (chat stays saved)"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {chatTab === 'ai' ? (
              <>
                <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#faf9f6] text-xs">
                  {aiMessages.map((m) => {
                    const isUser = m.role === 'user';
                    const timeStr = m.sentAt
                      ? new Date(m.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      : '';
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${
                          isUser ? 'items-end idai-msg-user' : 'items-start idai-msg-ai'
                        }`}
                      >
                        <div className={`flex items-end gap-1.5 ${chatExpanded ? 'max-w-[72%]' : 'max-w-[90%]'}`}>
                          {!isUser && (
                            <div className="w-6 h-6 rounded-full bg-[#1c1c1a] text-[#DDA93A] flex items-center justify-center shrink-0 mb-0.5 shadow-sm">
                              <Sparkles className="w-3 h-3" />
                            </div>
                          )}
                          <div
                            className={`px-3.5 py-2.5 rounded-2xl leading-relaxed space-y-1.5 shadow-sm ${
                              isUser
                                ? 'bg-[#6B8E3D] text-white rounded-br-sm'
                                : 'bg-white border border-[#e6e2d6] text-[#1f2419] rounded-bl-sm'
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
                              <div className="text-[11px] italic opacity-95">
                                &ldquo;{m.transcript}&rdquo;
                              </div>
                            ) : (
                              m.text && <AiFormattedText text={m.text} isUser={isUser} />
                            )}
                            {!isUser && m.orderLookedUp && (
                              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#eef4e4] border border-[#cbdcb0] text-[10px] font-semibold text-[#3f5522]">
                                <Package className="w-3 h-3" />
                                Live CMS Order Status Checked
                              </div>
                            )}
                            {!isUser && m.suggestedItems && m.suggestedItems.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#eceae2]">
                                {m.suggestedItems.map((si) => {
                                  const found = items.find((it) => it.itemId === si.itemId);
                                  if (!found) return null;
                                  const pInfo = getItemPricing(found);
                                  return (
                                    <button
                                      key={`${si.storeSlug}-${si.itemId}`}
                                      type="button"
                                      onClick={() => {
                                        openProductPage(found);
                                        closeChatSmooth();
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg bg-[#f4f7ee] hover:bg-[#e4eed4] border border-[#cbdcb0] text-[10.5px] font-bold text-[#2f4018] cursor-pointer text-left transition-colors"
                                    >
                                      {found.name} · {currency} {pInfo.price.toLocaleString()}
                                      {pInfo.isSpecialPrice
                                        ? ` (was ${currency} ${pInfo.originalPrice.toLocaleString()})`
                                        : ''}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                        {timeStr && (
                          <span
                            className={`text-[9.5px] text-[#969285] mt-1 ${
                              isUser ? 'pr-1' : 'pl-8'
                            }`}
                          >
                            {timeStr}
                          </span>
                        )}
                      </div>
                    );
                  })}

                  {aiBusy && (
                    <div className="flex items-end gap-1.5 idai-msg-ai">
                      <div className="w-6 h-6 rounded-full bg-[#1c1c1a] text-[#DDA93A] flex items-center justify-center shrink-0 mb-0.5 shadow-sm">
                        <Sparkles className="w-3 h-3 idai-sparkle-pulse" />
                      </div>
                      <div className="px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-white border border-[#e6e2d6] shadow-sm flex items-center gap-2.5">
                        <div className="flex items-center gap-1" aria-label="AI is typing">
                          <span className="w-2 h-2 rounded-full bg-[#6B8E3D] idai-typing-dot" />
                          <span className="w-2 h-2 rounded-full bg-[#DDA93A] idai-typing-dot" />
                          <span className="w-2 h-2 rounded-full bg-[#6B8E3D] idai-typing-dot" />
                        </div>
                        <span className="text-[11px] font-medium text-[#5c6154]">
                          {aiStatusHint}
                        </span>
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {aiPendingFile && (
                  <div className="px-3 py-2 bg-[#f4f7ee] border-t border-[#dde5cf] flex items-center gap-2.5 shrink-0">
                    {aiPendingFile.isImage ? (
                      <img
                        src={aiPendingFile.previewUrl}
                        alt={aiPendingFile.name}
                        className="w-10 h-10 object-cover rounded border border-[#cbdcb0] bg-white shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded border border-[#cbdcb0] bg-white flex items-center justify-center text-[#5c7b33] shrink-0">
                        <Package className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold text-[#2f4018] truncate">
                        {aiPendingFile.name}
                      </div>
                      <div className="text-[10px] text-[#606459]">
                        {formatBytesCompact(aiPendingFile.size)} · Ready to analyze
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAiPendingFile(null)}
                      className="p-1 rounded-full hover:bg-[#e1e8d3] text-[#455a26] cursor-pointer"
                      aria-label="Remove attachment"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <form
                  onSubmit={handleSendAiMessage}
                  className="p-2.5 border-t border-[#eceae2] flex items-center gap-1.5 bg-white shrink-0"
                >
                  <FileAttachButton
                    disabled={aiBusy}
                    uploading={false}
                    onSelectFile={(f) => void handleAiFileSelected(f)}
                  />
                  <VoiceRecorderButton
                    disabled={aiBusy}
                    onRecorded={(voice) => void submitAiQuery({ voice })}
                    onError={(msg) => showToast(msg)}
                  />
                  <input
                    type="text"
                    value={aiInput}
                    onChange={(e) => setAiInput(e.target.value)}
                    placeholder={
                      aiPendingFile
                        ? 'Ask about this image/file (optional)...'
                        : 'Urdu, English, Order ID...'
                    }
                    className="flex-1 h-9 px-3 rounded-full border border-[#dfd8c8] text-xs focus:outline-none focus:border-[#6B8E3D] min-w-0"
                  />
                  <button
                    type="submit"
                    disabled={aiBusy || (!aiInput.trim() && !aiPendingFile)}
                    className="w-9 h-9 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                    aria-label="Send message"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#faf9f6] text-xs">
                  {liveChatMessages.length === 0 ? (
                    <div className="py-12 text-center text-[#8c8a80]">
                      Send a message, voice note, or file directly to the {storeName} team.
                      {liveChatThread && liveChatThread.lastMessage ? ` (${liveChatThread.storeName})` : ''}
                    </div>
                  ) : (
                    liveChatMessages.map((m) => (
                      <div
                        key={m.msgId}
                        className={`flex ${
                          m.senderRole === 'customer'
                            ? 'justify-end idai-msg-user'
                            : 'justify-start idai-msg-ai'
                        }`}
                      >
                        <div
                          className={`max-w-[85%] px-3 py-2 rounded-2xl leading-relaxed shadow-sm ${
                            m.senderRole === 'customer'
                              ? 'bg-[#6B8E3D] text-white rounded-br-sm'
                              : 'bg-white border border-[#e6e2d6] text-[#1f2419] rounded-bl-sm'
                          }`}
                        >
                          <ChatMessageMedia msg={m} isMine={m.senderRole === 'customer'} />
                          {m.text && <div>{m.text}</div>}
                        </div>
                      </div>
                    ))
                  )}
                  <div ref={chatEndRef} />
                </div>
                <form
                  onSubmit={handleSendLiveChat}
                  className="p-2.5 border-t border-[#eceae2] flex items-center gap-1.5 bg-white shrink-0"
                >
                  <FileAttachButton
                    disabled={liveChatSending}
                    uploading={liveChatUploading}
                    onSelectFile={(f) => void handleCustomerFileSelected(f)}
                  />
                  <VoiceRecorderButton
                    disabled={liveChatSending || liveChatUploading}
                    onRecorded={(voice) => void handleCustomerVoiceRecorded(voice)}
                    onError={(msg) => showToast(msg)}
                  />
                  <input
                    type="text"
                    value={liveChatInput}
                    onChange={(e) => setLiveChatInput(e.target.value)}
                    placeholder="Write message..."
                    className="flex-1 h-9 px-3 rounded-full border border-[#dfd8c8] text-xs focus:outline-none focus:border-[#6B8E3D] min-w-0"
                  />
                  <button
                    type="submit"
                    disabled={liveChatSending || liveChatUploading || !liveChatInput.trim()}
                    className="w-9 h-9 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
};
