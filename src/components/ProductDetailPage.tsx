import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Heart,
  Minus,
  Package,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PublicStoreItemSnapshot } from '../services/publicStoreService';
import {
  isSafeHttpUrl,
  sanitizeRichHtml,
  stripHtmlToPlain,
  toYouTubeEmbedUrl,
} from '../utils/sanitizeHtml';

interface ProductReview {
  id: string;
  storeSlug: string;
  itemId: string;
  author: string;
  rating: number;
  comment: string;
  createdAt: string;
}

interface ProductDetailPageProps {
  storeSlug: string;
  currency: string;
  item: PublicStoreItemSnapshot;
  isUr: boolean;
  isWishlisted: boolean;
  deliveryNote?: string;
  customerDefaultName?: string;
  relatedItems: PublicStoreItemSnapshot[];
  formatPrice: (currency: string, amount: number) => string;
  onNavigateHome: () => void;
  onNavigateShop: (category?: string) => void;
  onSelectProduct: (item: PublicStoreItemSnapshot) => void;
  onToggleWishlist: (itemId: string) => void;
  onAddToCart: (item: PublicStoreItemSnapshot, qty: number) => void;
  onOrderNow: (item: PublicStoreItemSnapshot, qty: number) => void;
}

type MediaEntry =
  | { type: 'image'; url: string }
  | { type: 'video'; url: string; youtubeEmbed: string | null };

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  storeSlug,
  currency,
  item,
  isUr,
  isWishlisted,
  deliveryNote,
  customerDefaultName,
  relatedItems,
  formatPrice,
  onNavigateHome,
  onNavigateShop,
  onSelectProduct,
  onToggleWishlist,
  onAddToCart,
  onOrderNow,
}) => {
  const mediaEntries = useMemo<MediaEntry[]>(() => {
    const imgs: string[] = [];
    if (Array.isArray(item.images)) {
      for (const u of item.images) {
        if (u && !imgs.includes(u)) imgs.push(u);
      }
    }
    if (item.image && !imgs.includes(item.image)) {
      imgs.unshift(item.image);
    }
    const list: MediaEntry[] = imgs.map((url) => ({ type: 'image', url }));
    if (Array.isArray(item.videos)) {
      for (const v of item.videos) {
        if (v && isSafeHttpUrl(v)) {
          list.push({ type: 'video', url: v, youtubeEmbed: toYouTubeEmbedUrl(v) });
        }
      }
    }
    return list;
  }, [item.image, item.images, item.videos]);

  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [activeTab, setActiveTab] = useState<'description' | 'details'>('description');
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewAuthor, setReviewAuthor] = useState(customerDefaultName || '');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewSubmittedMsg, setReviewSubmittedMsg] = useState('');

  // Main image zoom & free-hand pan state
  const [zoomScale, setZoomScale] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isDraggingImg, setIsDraggingImg] = useState(false);
  const dragOriginRef = React.useRef<{ x: number; y: number; startX: number; startY: number } | null>(null);
  const viewerBoxRef = React.useRef<HTMLDivElement | null>(null);

  const clampPan = (x: number, y: number, scale: number) => {
    const box = viewerBoxRef.current;
    const maxX = box ? ((box.clientWidth || 400) * (scale - 1)) / 2 : 200;
    const maxY = box ? ((box.clientHeight || 400) * (scale - 1)) / 2 : 200;
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const resetZoom = () => {
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    setIsDraggingImg(false);
    dragOriginRef.current = null;
  };

  const adjustZoom = (delta: number) => {
    setZoomScale((prev) => {
      const next = Math.max(1, Math.min(4, Number((prev + delta).toFixed(2))));
      if (next <= 1) {
        setPanOffset({ x: 0, y: 0 });
      } else {
        setPanOffset((cur) => clampPan(cur.x, cur.y, next));
      }
      return next;
    });
  };

  useEffect(() => {
    resetZoom();
  }, [activeMediaIdx, item.itemId]);

  useEffect(() => {
    setActiveMediaIdx(0);
    setQty(1);
    setActiveTab('description');
    setReviewSubmittedMsg('');
    setReviewError('');
    resetZoom();
  }, [item.itemId]);

  // Dynamic SEO title & Schema.org Product JSON-LD for Google & AI Search Engines
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const prevTitle = document.title;
    document.title = `${item.name} | IDAI STORES 43`;
    const scriptId = 'idai-product-ld';
    let scriptEl = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = scriptId;
      scriptEl.type = 'application/ld+json';
      document.head.appendChild(scriptEl);
    }
    const primaryImg = item.images?.[0] || item.image || '';
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: item.name,
      description: stripHtmlToPlain(item.shortDescription || item.longDescription || item.description || item.name).slice(0, 400),
      sku: item.code || item.itemId,
      brand: {
        '@type': 'Brand',
        name: item.brand?.trim() || 'IDAI STORES 43',
      },
      ...(primaryImg && /^https?:\/\//i.test(primaryImg) ? { image: [primaryImg] } : {}),
      offers: {
        '@type': 'Offer',
        priceCurrency: currency || 'PKR',
        price: Number(item.price) || 0,
        availability: item.inStock
          ? 'https://schema.org/InStock'
          : 'https://schema.org/PreOrder',
        url: typeof window !== 'undefined' ? window.location.href : '',
      },
    };
    scriptEl.textContent = JSON.stringify(jsonLd);
    return () => {
      document.title = prevTitle;
      const el = document.getElementById(scriptId);
      if (el) el.remove();
    };
  }, [item, currency]);

  useEffect(() => {
    if (customerDefaultName && !reviewAuthor) {
      setReviewAuthor(customerDefaultName);
    }
  }, [customerDefaultName, reviewAuthor]);

  useEffect(() => {
    let active = true;
    const loadReviews = async () => {
      setLoadingReviews(true);
      try {
        const res = await fetch(
          `/api/store/reviews?storeSlug=${encodeURIComponent(storeSlug)}&itemId=${encodeURIComponent(item.itemId)}`
        );
        if (!res.ok) return;
        const data = (await res.json()) as { ok?: boolean; reviews?: ProductReview[] };
        if (active && data.ok && Array.isArray(data.reviews)) {
          setReviews(data.reviews);
        }
      } catch {
        // leave empty gracefully
      } finally {
        if (active) setLoadingReviews(false);
      }
    };
    void loadReviews();
    return () => {
      active = false;
    };
  }, [storeSlug, item.itemId]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError('');
    setReviewSubmittedMsg('');
    if (reviewComment.trim().length < 2) {
      setReviewError(isUr ? 'براہ کرم اپنی رائے لکھیں۔' : 'Please write a short review before submitting.');
      return;
    }
    setReviewSubmitting(true);
    try {
      const res = await fetch('/api/store/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeSlug,
          itemId: item.itemId,
          author: reviewAuthor.trim() || 'Shopper',
          rating: reviewRating,
          comment: reviewComment.trim(),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; review?: ProductReview; error?: string };
      if (!res.ok || !data.ok || !data.review) {
        setReviewError(data.error || 'Could not submit review.');
        return;
      }
      setReviews((prev) => [data.review!, ...prev]);
      setReviewComment('');
      setReviewSubmittedMsg(isUr ? 'آپ کی رائے محفوظ ہو گئی۔ شکریہ!' : 'Thank you! Your review has been posted.');
    } catch {
      setReviewError('Network error while submitting review.');
    } finally {
      setReviewSubmitting(false);
    }
  };

  const activeMedia = mediaEntries[activeMediaIdx] || null;
  const avgRating = useMemo(() => {
    if (reviews.length === 0) return 0;
    return reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
  }, [reviews]);

  const sanitizedShort = useMemo(
    () =>
      item.showDescriptionOnOnlineStore !== false && item.shortDescription
        ? sanitizeRichHtml(item.shortDescription)
        : '',
    [item.shortDescription, item.showDescriptionOnOnlineStore]
  );

  const sanitizedLong = useMemo(() => {
    if (item.showDescriptionOnOnlineStore === false) return '';
    const source = item.longDescription || item.description || '';
    return source ? sanitizeRichHtml(source) : '';
  }, [item.longDescription, item.description, item.showDescriptionOnOnlineStore]);

  const hasBrand = Boolean(item.brand && item.brand.trim());
  const detailRows = useMemo(
    () =>
      [
        hasBrand ? { label: isUr ? 'برانڈ' : 'Brand', value: item.brand!.trim() } : null,
        item.categoryName ? { label: isUr ? 'کیٹیگری' : 'Category', value: item.categoryName } : null,
        item.code ? { label: isUr ? 'پروڈکٹ کوڈ / SKU' : 'Product Code / SKU', value: item.code } : null,
        item.unit ? { label: isUr ? 'یونٹ' : 'Unit', value: item.unit } : null,
        item.weight ? { label: isUr ? 'وزن' : 'Weight', value: item.weight } : null,
        item.dimensions ? { label: isUr ? 'سائز / پیمائش' : 'Dimensions', value: item.dimensions } : null,
      ].filter((r): r is { label: string; value: string } => Boolean(r)),
    [hasBrand, item.brand, item.categoryName, item.code, item.unit, item.weight, item.dimensions, isUr]
  );

  const showPrevMedia = () => {
    if (mediaEntries.length < 2) return;
    setActiveMediaIdx((i) => (i - 1 + mediaEntries.length) % mediaEntries.length);
  };
  const showNextMedia = () => {
    if (mediaEntries.length < 2) return;
    setActiveMediaIdx((i) => (i + 1) % mediaEntries.length);
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      {/* Breadcrumb */}
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500 mb-6">
        <button
          type="button"
          onClick={onNavigateHome}
          className="hover:text-[#5e7a2b] transition-colors cursor-pointer"
        >
          {isUr ? 'ہوم' : 'Home'}
        </button>
        <span>/</span>
        <button
          type="button"
          onClick={() => onNavigateShop()}
          className="hover:text-[#5e7a2b] transition-colors cursor-pointer"
        >
          {isUr ? 'شاپ' : 'Shop'}
        </button>
        {item.categoryName && (
          <>
            <span>/</span>
            <button
              type="button"
              onClick={() => onNavigateShop(item.categoryName)}
              className="hover:text-[#5e7a2b] transition-colors cursor-pointer"
            >
              {item.categoryName}
            </button>
          </>
        )}
        <span>/</span>
        <span className="text-stone-800 font-medium truncate max-w-[260px]">{item.name}</span>
      </nav>

      {/* Main Product Grid (Matches reference Images 5 & 6) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left: Vertical Thumbnails + Main Viewer */}
        <div className="lg:col-span-7 flex flex-col-reverse sm:flex-row gap-3.5">
          {mediaEntries.length > 1 && (
            <div className="flex sm:flex-col gap-2.5 overflow-x-auto sm:overflow-y-auto sm:max-h-[540px] pb-1 sm:pb-0 sm:w-20 shrink-0">
              {mediaEntries.map((m, idx) => (
                <button
                  key={`${m.type}-${idx}`}
                  type="button"
                  onClick={() => setActiveMediaIdx(idx)}
                  className={`relative w-16 h-16 sm:w-20 sm:h-20 aspect-square rounded-none overflow-hidden border-2 shrink-0 transition-all cursor-pointer bg-white ${
                    idx === activeMediaIdx
                      ? 'border-[#6f8f34] ring-2 ring-[#6f8f34]/20'
                      : 'border-stone-200 hover:border-stone-400'
                  }`}
                >
                  {m.type === 'image' ? (
                    <img src={m.url} alt={`${item.name} ${idx + 1}`} className="w-full h-full object-contain bg-white" />
                  ) : (
                    <div className="w-full h-full bg-stone-900 flex flex-col items-center justify-center text-white gap-1">
                      <Play className="w-5 h-5 fill-white" />
                      <span className="text-[9px] font-semibold uppercase tracking-wide">Video</span>
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}

          <div
            ref={viewerBoxRef}
            onWheel={(e) => {
              if (!activeMedia || activeMedia.type !== 'image') return;
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                adjustZoom(e.deltaY < 0 ? 0.35 : -0.35);
              }
            }}
            onPointerDown={(e) => {
              if (!activeMedia || activeMedia.type !== 'image' || zoomScale <= 1) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              setIsDraggingImg(true);
              dragOriginRef.current = {
                x: e.clientX,
                y: e.clientY,
                startX: panOffset.x,
                startY: panOffset.y,
              };
            }}
            onPointerMove={(e) => {
              if (!isDraggingImg || !dragOriginRef.current || zoomScale <= 1) return;
              const dx = e.clientX - dragOriginRef.current.x;
              const dy = e.clientY - dragOriginRef.current.y;
              setPanOffset(clampPan(dragOriginRef.current.startX + dx, dragOriginRef.current.startY + dy, zoomScale));
            }}
            onPointerUp={() => {
              setIsDraggingImg(false);
              dragOriginRef.current = null;
            }}
            onPointerCancel={() => {
              setIsDraggingImg(false);
              dragOriginRef.current = null;
            }}
            onDoubleClick={() => {
              if (!activeMedia || activeMedia.type !== 'image') return;
              if (zoomScale > 1) resetZoom();
              else setZoomScale(2.2);
            }}
            className={`relative flex-1 w-full aspect-square rounded-none overflow-hidden bg-white border border-stone-200 flex items-center justify-center group select-none ${
              activeMedia?.type === 'image' && zoomScale > 1
                ? isDraggingImg
                  ? 'cursor-grabbing touch-none'
                  : 'cursor-grab touch-none'
                : activeMedia?.type === 'image'
                ? 'cursor-zoom-in'
                : ''
            }`}
          >
            {activeMedia ? (
              activeMedia.type === 'image' ? (
                <img
                  src={activeMedia.url}
                  alt={item.name}
                  draggable={false}
                  style={{
                    transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoomScale})`,
                    transition: isDraggingImg ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  className="w-full h-full object-contain bg-white will-change-transform"
                />
              ) : activeMedia.youtubeEmbed ? (
                <iframe
                  src={activeMedia.youtubeEmbed}
                  title={item.name}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <video
                  src={activeMedia.url}
                  controls
                  className="w-full h-full object-contain bg-black"
                />
              )
            ) : (
              <div className="flex flex-col items-center justify-center text-stone-400 gap-2">
                <Package className="w-12 h-12" />
                <span className="text-xs">{isUr ? 'تصویر دستیاب نہیں' : 'No image available'}</span>
              </div>
            )}

            {/* Badges */}
            <div className="absolute top-3.5 left-3.5 flex flex-wrap gap-1.5 pointer-events-none">
              {item.isNewArrival && (
                <span className="px-2.5 py-1 rounded-full bg-[#6f8f34] text-white text-[10px] font-bold uppercase tracking-wider shadow-sm">
                  New Arrival
                </span>
              )}
              {item.isBestSelling && (
                <span className="px-2.5 py-1 rounded-full bg-[#d4a53d] text-stone-950 text-[10px] font-bold uppercase tracking-wider shadow-sm">
                  Best Selling
                </span>
              )}
            </div>

            {/* Wishlist button */}
            <button
              type="button"
              onClick={() => onToggleWishlist(item.itemId)}
              aria-label="Toggle wishlist"
              className={`absolute top-3.5 right-3.5 w-10 h-10 rounded-full flex items-center justify-center shadow-md border transition-colors cursor-pointer ${
                isWishlisted
                  ? 'bg-rose-50 border-rose-200 text-rose-600'
                  : 'bg-white/95 border-stone-200 text-stone-600 hover:text-rose-500'
              }`}
            >
              <Heart className={`w-4.5 h-4.5 ${isWishlisted ? 'fill-rose-500' : ''}`} />
            </button>

            {/* Gallery Prev/Next Arrows */}
            {mediaEntries.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={showPrevMedia}
                  aria-label="Previous image"
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 hover:bg-white border border-stone-200 text-stone-800 shadow-sm flex items-center justify-center transition-opacity cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={showNextMedia}
                  aria-label="Next image"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 hover:bg-white border border-stone-200 text-stone-800 shadow-sm flex items-center justify-center transition-opacity cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            {/* Interactive Zoom & Free-Hand Pan Controls */}
            {activeMedia?.type === 'image' && (
              <div
                className="absolute bottom-3.5 right-3.5 z-10 flex items-center gap-1 rounded-full bg-white/95 backdrop-blur-xs border border-stone-200 shadow-md px-1.5 py-1"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => adjustZoom(-0.5)}
                  disabled={zoomScale <= 1}
                  title="Zoom out"
                  aria-label="Zoom out"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-stone-700 hover:bg-stone-100 disabled:opacity-35 cursor-pointer"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-[11px] font-bold text-stone-700 tabular-nums min-w-[38px] text-center">
                  {Math.round(zoomScale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => adjustZoom(0.5)}
                  disabled={zoomScale >= 4}
                  title="Zoom in"
                  aria-label="Zoom in"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-stone-700 hover:bg-stone-100 disabled:opacity-35 cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                {zoomScale > 1 && (
                  <button
                    type="button"
                    onClick={resetZoom}
                    title="Reset zoom"
                    aria-label="Reset zoom"
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[#5e7a2b] hover:bg-[#f4f7ee] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
            {activeMedia?.type === 'image' && zoomScale > 1 && (
              <div className="absolute bottom-3.5 left-3.5 z-10 pointer-events-none px-2.5 py-1 rounded-full bg-stone-900/70 text-white text-[10px] font-medium">
                {isUr ? 'تصویر گھمانے کے لیے ڈریگ کریں' : 'Drag to pan freely'}
              </div>
            )}
          </div>
        </div>

        {/* Right: Product Info & Purchase Controls */}
        <div className="lg:col-span-5 space-y-5">
          <div className="space-y-2">
            {/* ONLY render brand when provided — never show placeholder */}
            {hasBrand && (
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#6f8f34]">
                {item.brand}
              </div>
            )}
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-stone-900 leading-tight">
              {item.name}
            </h1>

            {/* Rating summary */}
            <div className="flex items-center gap-2 pt-0.5">
              <div className="flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={`w-4 h-4 ${
                      n <= Math.round(avgRating)
                        ? 'text-[#d4a53d] fill-[#d4a53d]'
                        : 'text-stone-300'
                    }`}
                  />
                ))}
              </div>
              <span className="text-xs text-stone-500">
                {reviews.length > 0
                  ? `${avgRating.toFixed(1)} (${reviews.length} ${reviews.length === 1 ? 'review' : 'reviews'})`
                  : isUr
                  ? 'ابھی کوئی ریویو نہیں'
                  : 'No reviews yet'}
              </span>
            </div>
          </div>

          {/* Short Description (Rich HTML sanitized) */}
          {sanitizedShort && (
            <div
              className="idai-prose text-sm text-stone-600 leading-relaxed"
              dangerouslySetInnerHTML={{ __html: sanitizedShort }}
            />
          )}

          {/* Price Block */}
          {(() => {
            const hasDisc = Boolean(
              item.showDiscountOnOnlineStore &&
                Number(item.originalPrice) > Number(item.price)
            );
            const orig = Math.max(0, Number(item.originalPrice) || 0);
            const savePct =
              hasDisc && orig > 0
                ? Math.max(1, Math.round(((orig - Number(item.price || 0)) / orig) * 100))
                : 0;
            const discBadge = hasDisc
              ? item.discountType === 'flat' && Number(item.discountVal) > 0
                ? `-${formatPrice(currency, Number(item.discountVal))}`
                : `${savePct}% OFF`
              : '';
            return (
              <div className="flex flex-wrap items-baseline gap-3 pt-1">
                <span className="text-3xl font-bold text-stone-900 tabular-nums">
                  {formatPrice(currency, item.price)}
                </span>
                {hasDisc && (
                  <>
                    <span className="text-lg text-stone-400 line-through tabular-nums">
                      {formatPrice(currency, orig)}
                    </span>
                    <span className="text-xs font-bold text-white bg-rose-600 px-2.5 py-1 rounded-full">
                      {discBadge}
                    </span>
                  </>
                )}
                {Boolean(item.wholesalePrice && item.wholesalePrice > 0 && item.wholesalePrice < item.price) && (
                  <span className="text-xs font-semibold text-[#5e7a2b] bg-[#f1f6e6] border border-[#dce8c4] px-2.5 py-1 rounded-sm">
                    {isUr ? 'ہول سیل' : 'Wholesale'}: {formatPrice(currency, item.wholesalePrice!)}
                  </span>
                )}
              </div>
            );
          })()}

          {/* Stock Status (Out of Stock shown as Pre-Order) */}
          <div className="flex flex-wrap items-center gap-2">
            {item.inStock ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {isUr ? 'دستیاب ہے' : 'In Stock'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full">
                <Package className="w-3.5 h-3.5" />
                {isUr ? 'پری آرڈر دستیاب' : 'Pre-Order'}
              </span>
            )}
            {item.code && (
              <span className="text-xs text-stone-400 font-mono">SKU: {item.code}</span>
            )}
          </div>
          {!item.inStock && (
            <p className="text-xs text-amber-800 bg-amber-50/70 border border-amber-200/70 rounded-xl px-3.5 py-2">
              {isUr
                ? 'یہ پروڈکٹ پری آرڈر پر دستیاب ہے — آپ ابھی آرڈر کر سکتے ہیں، ہم آپ کے لیے منگوا کر ڈیلیور کر دیں گے۔'
                : 'Available for Pre-Order — place your order now and we will arrange and deliver it for you.'}
            </p>
          )}

          {/* Quantity & Actions */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                {isUr ? 'تعداد' : 'Quantity'}
              </span>
              <div className="inline-flex items-center border border-stone-300 rounded-xl bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="w-9 h-9 flex items-center justify-center text-stone-700 hover:bg-stone-100 cursor-pointer"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-11 text-center text-sm font-semibold tabular-nums text-stone-900">
                  {qty}
                </span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(999, q + 1))}
                  className="w-9 h-9 flex items-center justify-center text-stone-700 hover:bg-stone-100 cursor-pointer"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => onAddToCart(item, qty)}
                className="h-12 px-5 rounded-xl border-2 border-[#6f8f34] text-[#567126] hover:bg-[#f2f6e9] font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                {item.inStock
                  ? isUr ? 'کارٹ میں شامل کریں' : 'Add to Cart'
                  : isUr ? 'پری آرڈر کارٹ' : 'Pre-Order'}
              </button>
              <button
                type="button"
                onClick={() => onOrderNow(item, qty)}
                className="h-12 px-5 rounded-xl bg-[#6f8f34] hover:bg-[#5c782a] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                {item.inStock
                  ? isUr ? 'ابھی آرڈر کریں' : 'Order Now'
                  : isUr ? 'ابھی پری آرڈر کریں' : 'Pre-Order Now'}
              </button>
            </div>
          </div>

          {/* Delivery & Trust Box */}
          <div className="p-4 rounded-2xl bg-[#f7f6f2] border border-stone-200/80 space-y-2.5 text-xs text-stone-600">
            <div className="flex items-start gap-2.5">
              <Truck className="w-4 h-4 text-[#6f8f34] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-stone-800">
                  {isUr ? 'ڈیلیوری کی تفصیل' : 'Delivery estimate'}
                </div>
                <p>
                  {deliveryNote ||
                    (isUr
                      ? 'پورے پاکستان میں تیز رفتار ڈیلیوری۔ چارجز وزن اور شہر کے مطابق۔'
                      : 'Fast nationwide delivery across Pakistan. Charges vary by weight, dimensions, and location.')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 pt-2 border-t border-stone-200/70">
              <ShieldCheck className="w-4 h-4 text-[#6f8f34] shrink-0" />
              <span>{isUr ? '100٪ اوریجنل پروڈکٹ گارنٹی' : '100% Original Products · Cash on Delivery'}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <RotateCcw className="w-4 h-4 text-[#6f8f34] shrink-0" />
              <span>{isUr ? '15 دن کی آسان واپسی پالیسی' : '15-Day Easy Returns'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs: Description / Product details (Matches Image 6) */}
      <div className="mt-12 border-t border-stone-200 pt-6">
        <div className="flex items-center gap-6 border-b border-stone-200">
          <button
            type="button"
            onClick={() => setActiveTab('description')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'description'
                ? 'border-[#6f8f34] text-stone-900'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            {isUr ? 'تفصیل' : 'Description'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('details')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'details'
                ? 'border-[#6f8f34] text-stone-900'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            {isUr ? 'پروڈکٹ کی تفصیلات' : 'Product details'}
          </button>
        </div>

        <div className="py-6">
          {activeTab === 'description' ? (
            sanitizedLong ? (
              <div
                className="idai-prose max-w-3xl text-sm text-stone-700 leading-relaxed"
                dangerouslySetInnerHTML={{ __html: sanitizedLong }}
              />
            ) : (
              <p className="text-sm text-stone-500 italic">
                {isUr
                  ? 'اس پروڈکٹ کی مزید تفصیل جلد شامل کی جائے گی۔'
                  : 'Detailed description will be updated soon.'}
              </p>
            )
          ) : (
            <div className="max-w-xl divide-y divide-stone-200 border border-stone-200 rounded-xl overflow-hidden bg-white">
              {detailRows.map((row) => (
                <div key={row.label} className="grid grid-cols-2 px-4 py-3 text-xs sm:text-sm">
                  <span className="font-semibold text-stone-500">{row.label}</span>
                  <span className="text-stone-900 font-medium">{row.value}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Customer Reviews Section */}
      <div className="mt-8 border-t border-stone-200 pt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5">
          <h2 className="font-serif text-2xl font-semibold text-stone-900 mb-1">
            {isUr ? 'کسٹمر ریویوز' : 'Customer reviews'}
          </h2>
          <p className="text-xs text-stone-500 mb-5">
            {isUr
              ? 'اس پروڈکٹ کے بارے میں اپنا تجربہ شیئر کریں۔'
              : 'Share your experience with this product.'}
          </p>

          <form
            onSubmit={handleSubmitReview}
            className="p-5 rounded-2xl bg-[#f8f7f3] border border-stone-200 space-y-4"
          >
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                {isUr ? 'آپ کی ریٹنگ' : 'Your rating'}
              </label>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((starVal) => (
                  <button
                    key={starVal}
                    type="button"
                    onClick={() => setReviewRating(starVal)}
                    className="p-1 cursor-pointer hover:scale-110 transition-transform"
                    aria-label={`Rate ${starVal} stars`}
                  >
                    <Star
                      className={`w-6 h-6 ${
                        starVal <= reviewRating
                          ? 'text-[#d4a53d] fill-[#d4a53d]'
                          : 'text-stone-300'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                {isUr ? 'آپ کا نام' : 'Your name'}
              </label>
              <input
                type="text"
                value={reviewAuthor}
                onChange={(e) => setReviewAuthor(e.target.value)}
                placeholder={isUr ? 'نام درج کریں' : 'e.g. Ayesha K.'}
                className="w-full px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white focus:outline-none focus:border-[#6f8f34]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                {isUr ? 'آپ کی رائے' : 'Your review'}
              </label>
              <textarea
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder={
                  isUr
                    ? 'پروڈکٹ کی کوالٹی، پیکنگ اور ڈیلیوری کے بارے میں لکھیں...'
                    : 'Tell others what you liked about the quality, finish, or delivery...'
                }
                className="w-full px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white focus:outline-none focus:border-[#6f8f34] resize-y"
              />
            </div>

            {reviewError && <p className="text-xs text-rose-600 font-medium">{reviewError}</p>}
            {reviewSubmittedMsg && (
              <p className="text-xs text-emerald-700 font-medium">{reviewSubmittedMsg}</p>
            )}

            <button
              type="submit"
              disabled={reviewSubmitting}
              className="px-5 py-2.5 rounded-full bg-[#6f8f34] hover:bg-[#5c782a] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              {reviewSubmitting
                ? isUr
                  ? 'محفوظ ہو رہا ہے...'
                  : 'Submitting...'
                : isUr
                ? 'ریویو جمع کروائیں'
                : 'Submit review'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 space-y-3">
          {loadingReviews ? (
            <div className="text-xs text-stone-400 py-8">Loading reviews...</div>
          ) : reviews.length === 0 ? (
            <div className="p-8 rounded-2xl border border-dashed border-stone-300 text-center text-sm text-stone-500">
              {isUr
                ? 'ابھی کوئی ریویو موجود نہیں۔ پہلے خریدار بنیں جو رائے دیں!'
                : 'No reviews yet. Be the first to review this product!'}
            </div>
          ) : (
            reviews.map((rev) => (
              <div
                key={rev.id}
                className="p-4 rounded-2xl bg-white border border-stone-200 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-stone-900">{rev.author}</span>
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`w-3.5 h-3.5 ${
                            n <= rev.rating
                              ? 'text-[#d4a53d] fill-[#d4a53d]'
                              : 'text-stone-300'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <span className="text-[11px] text-stone-400">
                    {rev.createdAt ? new Date(rev.createdAt).toLocaleDateString() : ''}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">{rev.comment}</p>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Related Products */}
      {relatedItems.length > 0 && (
        <div className="mt-14 border-t border-stone-200 pt-10">
          <div className="flex items-end justify-between mb-6">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#6f8f34]">
                {isUr ? 'آپ کو یہ بھی پسند آ سکتے ہیں' : 'YOU MAY ALSO LIKE'}
              </div>
              <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-stone-900 mt-1">
                {isUr ? 'مزید مصنوعات' : 'Related picks'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateShop()}
              className="text-xs font-semibold text-[#5e7a2b] hover:underline cursor-pointer"
            >
              {isUr ? 'سب دیکھیں ←' : 'Browse all →'}
            </button>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            {relatedItems.slice(0, 4).map((rel) => {
              const snippet = stripHtmlToPlain(rel.shortDescription || '');
              return (
                <div
                  key={rel.itemId}
                  onClick={() => onSelectProduct(rel)}
                  className="idai-card-lift bg-white rounded-none border border-stone-200 overflow-hidden cursor-pointer group"
                >
                  <div className="aspect-square bg-white border-b border-stone-100 overflow-hidden">
                    {rel.image ? (
                      <img
                        src={rel.image}
                        alt={rel.name}
                        className="w-full h-full object-contain bg-white group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-stone-300">
                        <Package className="w-8 h-8" />
                      </div>
                    )}
                  </div>
                  <div className="p-3.5 space-y-1">
                    {rel.brand && rel.brand.trim() && (
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#6f8f34]">
                        {rel.brand}
                      </div>
                    )}
                    <div className="text-sm font-semibold text-stone-900 truncate">{rel.name}</div>
                    {snippet && (
                      <p className="text-[11px] text-stone-500 line-clamp-1">{snippet}</p>
                    )}
                    <div className="flex items-baseline gap-2 flex-wrap pt-1 tabular-nums">
                      <span className="text-sm font-bold text-stone-900">
                        {formatPrice(currency, rel.price)}
                      </span>
                      {rel.showDiscountOnOnlineStore && Number(rel.originalPrice) > Number(rel.price) && (
                        <span className="text-xs text-stone-400 line-through">
                          {formatPrice(currency, Number(rel.originalPrice))}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
