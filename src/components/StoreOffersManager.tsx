import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Plus,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  deletePublicStoreOfferInCloud,
  PublicStoreOffer,
  subscribePublicStoreOffers,
  upsertPublicStoreOfferInCloud,
} from '../services/publicStoreService';
import { blobToDataUrl } from './ChatMediaControls';
import { uploadDataUrlToFirebaseStorage } from '../services/storageUploadService';

interface StoreOffersManagerProps {
  storeSlug: string;
  onBack: () => void;
  showToast: (msg: string) => void;
}

export const StoreOffersManager: React.FC<StoreOffersManagerProps> = ({
  storeSlug,
  onBack,
  showToast,
}) => {
  const [offers, setOffers] = useState<PublicStoreOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [discountText, setDiscountText] = useState('');
  const [description, setDescription] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [posterPreview, setPosterPreview] = useState('');
  const [active, setActive] = useState(true);
  const [zoomPoster, setZoomPoster] = useState<string>('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const mergeOffers = (incoming: PublicStoreOffer[], prev: PublicStoreOffer[]) => {
    const byId = new Map<string, PublicStoreOffer>();
    for (const o of prev) byId.set(o.offerId, o);
    for (const o of incoming) {
      const existing = byId.get(o.offerId);
      if (!existing || (o.updatedAt || 0) >= (existing.updatedAt || 0)) {
        byId.set(o.offerId, o);
      }
    }
    return Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  };

  useEffect(() => {
    let alive = true;
    const loadServerOffers = async () => {
      try {
        const res = await fetch('/api/store/offers?all=1', { credentials: 'same-origin' });
        if (!res.ok) return;
        const data = (await res.json()) as { ok?: boolean; offers?: PublicStoreOffer[] };
        if (alive && data.ok && Array.isArray(data.offers)) {
          setOffers((prev) => mergeOffers(data.offers!, prev));
        }
      } catch {
        // ignore transient errors
      } finally {
        if (alive) setLoading(false);
      }
    };
    void loadServerOffers();

    const unsub = storeSlug
      ? subscribePublicStoreOffers(
          storeSlug,
          (cloudOffers) => {
            if (alive) {
              setOffers((prev) => mergeOffers(cloudOffers, prev));
              setLoading(false);
            }
          },
          () => {}
        )
      : () => {};

    return () => {
      alive = false;
      unsub();
    };
  }, [storeSlug]);

  const handlePickPoster = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      showToast('Please select an image file (JPG, PNG, WEBP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Poster image must be under 5 MB.');
      return;
    }
    try {
      const dataUrl = await blobToDataUrl(file);
      setPosterPreview(dataUrl);
    } catch {
      showToast('Could not read poster image.');
    }
  };

  const resetForm = () => {
    setTitle('');
    setDiscountText('');
    setDescription('');
    setExpiresAt('');
    setPosterPreview('');
    setActive(true);
  };

  const handleCreateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showToast('Please enter an offer title.');
      return;
    }
    setSaving(true);
    const now = Date.now();
    const offerId = `off_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    let finalPosterUrl = posterPreview;
    try {
      if (posterPreview.startsWith('data:')) {
        const storageUrl = await uploadDataUrlToFirebaseStorage(
          posterPreview,
          'offers',
          storeSlug || 'mybusiness',
          `offer_${offerId}.webp`
        );
        if (storageUrl) {
          finalPosterUrl = storageUrl;
        }
      }

      let savedOffer: PublicStoreOffer = {
        offerId,
        storeSlug: storeSlug || 'mybusiness',
        title: cleanTitle,
        description: description.trim(),
        discountText: discountText.trim(),
        posterUrl: finalPosterUrl,
        expiresAt: expiresAt.trim(),
        active,
        createdAt: now,
        updatedAt: now,
      };

      const res = await fetch('/api/store/offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          offerId,
          storeSlug: storeSlug || 'mybusiness',
          title: savedOffer.title,
          description: savedOffer.description,
          discountText: savedOffer.discountText,
          expiresAt: savedOffer.expiresAt,
          active: savedOffer.active,
          posterDataUrl: finalPosterUrl.startsWith('data:') ? finalPosterUrl : undefined,
          posterUrl: !finalPosterUrl.startsWith('data:') ? finalPosterUrl : '',
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; offer?: PublicStoreOffer };
        if (data.ok && data.offer) {
          savedOffer = data.offer;
          finalPosterUrl = data.offer.posterUrl;
        }
      } else if (!auth.currentUser) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Could not save offer.');
      }

      if (auth.currentUser && storeSlug) {
        await upsertPublicStoreOfferInCloud(storeSlug, {
          ...savedOffer,
          posterUrl: finalPosterUrl || posterPreview,
        }).catch(() => {});
      }

      setOffers((prev) => mergeOffers([savedOffer], prev));
      resetForm();
      showToast('Offer published to website!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to publish offer.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (offer: PublicStoreOffer) => {
    const nextActive = !offer.active;
    const updated: PublicStoreOffer = { ...offer, active: nextActive, updatedAt: Date.now() };
    setOffers((prev) => prev.map((o) => (o.offerId === offer.offerId ? updated : o)));
    void fetch(`/api/store/offers/${encodeURIComponent(offer.offerId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ active: nextActive }),
    }).catch(() => {});
    if (auth.currentUser && storeSlug) {
      void upsertPublicStoreOfferInCloud(storeSlug, updated).catch(() => {});
    }
    showToast(nextActive ? 'Offer is now Live on Website.' : 'Offer hidden from Website.');
  };

  const handleDeleteOffer = async (offer: PublicStoreOffer) => {
    setOffers((prev) => prev.filter((o) => o.offerId !== offer.offerId));
    void fetch(`/api/store/offers/${encodeURIComponent(offer.offerId)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    }).catch(() => {});
    if (auth.currentUser && storeSlug) {
      void deletePublicStoreOfferInCloud(storeSlug, offer.offerId).catch(() => {});
    }
    showToast('Offer deleted.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="p-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-700 cursor-pointer"
            title="Back to Online Store"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="text-base font-bold text-slate-900">Offers &amp; Promotional Posters</h2>
            <p className="text-xs text-slate-500">
              Upload posters and special deals — customers see them live on your Website Offers page and AI Assistant.
            </p>
          </div>
        </div>
      </div>

      {/* Upload Form */}
      <form
        onSubmit={handleCreateOffer}
        className="bg-white border border-slate-200 rounded-2xl p-5 grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-5"
      >
        <div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handlePickPoster(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="w-full h-56 rounded-xl border-2 border-dashed border-slate-300 hover:border-emerald-500 bg-slate-50 flex flex-col items-center justify-center overflow-hidden cursor-pointer relative group"
          >
            {posterPreview ? (
              <>
                <img
                  src={posterPreview}
                  alt="Offer poster preview"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold">
                  Change Poster
                </div>
              </>
            ) : (
              <div className="text-center px-4 space-y-1.5 text-slate-500">
                <ImagePlus className="w-8 h-8 mx-auto text-emerald-600" />
                <div className="text-xs font-bold text-slate-700">Upload Offer Poster</div>
                <div className="text-[11px]">JPG, PNG or WEBP (max 5 MB)</div>
              </div>
            )}
          </button>
          {posterPreview && (
            <button
              type="button"
              onClick={() => setPosterPreview('')}
              className="mt-2 w-full text-center text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
            >
              Remove Poster
            </button>
          )}
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Offer Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Weekend Mega Sale"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Discount Badge (optional)
              </label>
              <input
                type="text"
                value={discountText}
                onChange={(e) => setDiscountText(e.target.value)}
                placeholder="e.g. 20% OFF / Flat 500 Off"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Write offer details so customers and the AI Assistant can explain it..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="w-48">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Valid Until (optional)
              </label>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-emerald-600"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pb-2">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              Show Live on Website
            </label>

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{saving ? 'Publishing...' : 'Publish Offer Poster'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Existing Offers Grid */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-slate-900">
          Published Offers ({offers.length})
        </h3>
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-400">
            Loading offers...
          </div>
        ) : offers.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center text-xs text-slate-500">
            No offers uploaded yet. Upload your first offer poster above!
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {offers.map((offer) => (
              <div
                key={offer.offerId}
                className={`bg-white border rounded-2xl overflow-hidden flex flex-col ${
                  offer.active ? 'border-emerald-200' : 'border-slate-200 opacity-75'
                }`}
              >
                <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                  {offer.posterUrl ? (
                    <img
                      src={offer.posterUrl}
                      alt={offer.title}
                      onClick={() => setZoomPoster(offer.posterUrl)}
                      className="w-full h-full object-cover cursor-zoom-in"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-300">
                      <Tag className="w-10 h-10" />
                    </div>
                  )}
                  {offer.discountText && (
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-amber-500 text-white text-[10px] font-bold uppercase shadow">
                      {offer.discountText}
                    </span>
                  )}
                  <span
                    className={`absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      offer.active ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-white'
                    }`}
                  >
                    {offer.active ? 'LIVE' : 'HIDDEN'}
                  </span>
                </div>
                <div className="p-4 flex-1 flex flex-col gap-2">
                  <div className="text-sm font-bold text-slate-900">{offer.title}</div>
                  {offer.description && (
                    <p className="text-xs text-slate-600 line-clamp-3">{offer.description}</p>
                  )}
                  {offer.expiresAt && (
                    <div className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" /> Valid until {offer.expiresAt}
                    </div>
                  )}
                  <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(offer)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {offer.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {offer.active ? 'Hide' : 'Show Live'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteOffer(offer)}
                      className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-semibold text-rose-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {zoomPoster && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setZoomPoster('')}
        >
          <button
            type="button"
            onClick={() => setZoomPoster('')}
            className="fixed top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomPoster}
            alt="Offer poster full view"
            className="max-w-full max-h-[88vh] rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
};
