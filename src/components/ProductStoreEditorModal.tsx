import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BellRing,
  FileText,
  Flame,
  GripVertical,
  ImagePlus,
  Save,
  Sparkles,
  Star,
  Video,
  X,
} from 'lucide-react';
import { BusinessProfile, ItemRecord } from '../types';
import { formatCurrency, getBizFirms, getDefaultFirm, todayStr, uid } from '../data/store';
import { uploadImageWithFallback } from '../services/storageUploadService';
import { isSafeHttpUrl, toUrlHandle } from '../utils/sanitizeHtml';
import { RichTextEditor } from './RichTextEditor';
import { computeItemDiscountedPrice } from '../services/publicStoreService';

interface ProductStoreEditorModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialType?: 'product' | 'service';
  initialItem?: ItemRecord | null;
  defaultFirmId?: string;
  biz: BusinessProfile;
  followerCount: number;
  onClose: () => void;
  onSave: (item: ItemRecord, notifyFollowers: boolean) => void | Promise<void>;
}

function buildInitialForm(
  biz: BusinessProfile,
  mode: 'create' | 'edit',
  initialItem?: ItemRecord | null,
  initialType: 'product' | 'service' = 'product',
  defaultFirmId?: string
): Omit<ItemRecord, 'id'> {
  if (mode === 'edit' && initialItem) {
    const imgs =
      Array.isArray(initialItem.images) && initialItem.images.length > 0
        ? initialItem.images
        : initialItem.image
        ? [initialItem.image]
        : [];
    return {
      ...initialItem,
      images: imgs,
      image: imgs[0] || '',
      videos: Array.isArray(initialItem.videos) ? initialItem.videos : [],
      shortDescription: initialItem.shortDescription || '',
      longDescription: initialItem.longDescription || '',
      isNewArrival: Boolean(initialItem.isNewArrival),
      isBestSelling: Boolean(initialItem.isBestSelling),
      isDraft: Boolean(initialItem.isDraft),
      storeVisible: initialItem.storeVisible !== false && !initialItem.isDraft,
      showDescriptionOnOnlineStore:
        typeof initialItem.showDescriptionOnOnlineStore === 'boolean'
          ? initialItem.showDescriptionOnOnlineStore
          : Boolean(
              initialItem.shortDescription ||
                initialItem.longDescription ||
                initialItem.description
            ),
      showDiscountOnOnlineStore: Boolean(initialItem.showDiscountOnOnlineStore),
      urlHandle: initialItem.urlHandle || '',
      brand: initialItem.brand || '',
      weight: initialItem.weight || '',
      dimensions: initialItem.dimensions || '',
      storePrice:
        typeof initialItem.storePrice === 'number'
          ? initialItem.storePrice
          : initialItem.sellPrice,
    };
  }

  const firms = getBizFirms(biz);
  const chosenFirm =
    (defaultFirmId ? firms.find((f) => f.id === defaultFirmId) : undefined) ||
    getDefaultFirm(biz);
  const isService = initialType === 'service';
  return {
    type: initialType,
    serviceGroup: isService ? 'Travel Agency' : undefined,
    name: '',
    code: `${isService ? 'SRV' : 'ITM'}-${101 + biz.items.length}`,
    categoryId: biz.categories[0]?.id || '',
    unit: isService ? 'SRV' : biz.units[0]?.short || 'PCS',
    secUnit: '',
    convRate: 1,
    buyPrice: 0,
    purchaseTaxMode: 'without',
    sellPrice: 0,
    mrp: 0,
    taxMode: 'without',
    itemTaxRate: 0,
    discVal: 0,
    discType: 'pct',
    wholesaleBreaks: [],
    stock: isService ? 0 : 10,
    openingPricePerUnit: 0,
    asOfDate: todayStr(),
    mfgDate: '',
    minStock: 0,
    expiry: '',
    location: '',
    image: '',
    images: [],
    videos: [],
    description: '',
    showDescriptionOnOnlineStore: true,
    showDiscountOnOnlineStore: false,
    shortDescription: '',
    longDescription: '',
    isNewArrival: false,
    isBestSelling: false,
    isDraft: false,
    storeVisible: true,
    storeInStock: true,
    storeInStockManual: false,
    urlHandle: '',
    brand: '',
    weight: '',
    dimensions: '',
    firmId: chosenFirm.id,
    firmName: chosenFirm.name,
  };
}

export const ProductStoreEditorModal: React.FC<ProductStoreEditorModalProps> = ({
  open,
  mode,
  initialType = 'product',
  initialItem,
  defaultFirmId,
  biz,
  followerCount,
  onClose,
  onSave,
}) => {
  const firms = getBizFirms(biz);
  const [form, setForm] = useState<Omit<ItemRecord, 'id'>>(() =>
    buildInitialForm(biz, mode, initialItem, initialType, defaultFirmId)
  );
  const [urlHandleEdited, setUrlHandleEdited] = useState(Boolean(initialItem?.urlHandle));
  const [videoDraftUrl, setVideoDraftUrl] = useState('');
  const [videoUrlError, setVideoUrlError] = useState('');
  const [notifyFollowers, setNotifyFollowers] = useState(mode === 'create');
  const [draggedPhotoIdx, setDraggedPhotoIdx] = useState<number | null>(null);
  const [dragOverPhotoIdx, setDragOverPhotoIdx] = useState<number | null>(null);
  const [fileDropActive, setFileDropActive] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(buildInitialForm(biz, mode, initialItem, initialType, defaultFirmId));
    setUrlHandleEdited(Boolean(mode === 'edit' && initialItem?.urlHandle));
    setVideoDraftUrl('');
    setVideoUrlError('');
    setNotifyFollowers(mode === 'create');
    setDraggedPhotoIdx(null);
    setDragOverPhotoIdx(null);
    setFileDropActive(false);
    // Intentionally re-init only when opening or switching item/mode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, initialItem?.id, initialType]);

  if (!open) return null;

  const processImageFiles = (files: File[]) => {
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;
    const currentCount = (form.images || (form.image ? [form.image] : [])).length;
    const allowed = imageFiles.slice(0, Math.max(0, 8 - currentCount));
    if (allowed.length === 0) return;
    const storeFolder = biz.onlineStore?.slug || biz.id || 'mybusiness';
    void Promise.all(
      allowed.map((file) => uploadImageWithFallback(file, 'products', storeFolder, 115000, 1080))
    ).then((results) => {
      const clean = results.map((r) => r.url).filter((u): u is string => Boolean(u));
      if (clean.length === 0) return;
      setForm((prev) => {
        const existing =
          Array.isArray(prev.images) && prev.images.length > 0
            ? prev.images
            : prev.image
            ? [prev.image]
            : [];
        const next = [...existing, ...clean].slice(0, 8);
        return { ...prev, images: next, image: next[0] || '' };
      });
    });
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    processImageFiles(Array.from(e.target.files || []));
    e.target.value = '';
  };

  const reorderGalleryImage = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    setForm((prev) => {
      const list = [...(prev.images || [])];
      if (fromIndex >= list.length || toIndex >= list.length) return prev;
      const [moved] = list.splice(fromIndex, 1);
      list.splice(toIndex, 0, moved);
      return { ...prev, images: list, image: list[0] || '' };
    });
  };

  const moveGalleryImage = (index: number, direction: -1 | 1) => {
    setForm((prev) => {
      const list = [...(prev.images || [])];
      const target = index + direction;
      if (target < 0 || target >= list.length) return prev;
      [list[index], list[target]] = [list[target], list[index]];
      return { ...prev, images: list, image: list[0] || '' };
    });
  };

  const setGalleryMainImage = (index: number) => {
    setForm((prev) => {
      const list = [...(prev.images || [])];
      if (index <= 0 || index >= list.length) return prev;
      const [picked] = list.splice(index, 1);
      list.unshift(picked);
      return { ...prev, images: list, image: list[0] || '' };
    });
  };

  const removeGalleryImage = (index: number) => {
    setForm((prev) => {
      const list = (prev.images || []).filter((_, i) => i !== index);
      return { ...prev, images: list, image: list[0] || '' };
    });
  };

  const addVideoUrl = () => {
    const trimmed = videoDraftUrl.trim();
    if (!trimmed) return;
    if (!isSafeHttpUrl(trimmed) || !/^https:\/\//i.test(trimmed)) {
      setVideoUrlError('Enter a valid HTTPS video URL (YouTube or MP4).');
      return;
    }
    setForm((prev) => {
      const existing = Array.isArray(prev.videos) ? prev.videos : [];
      if (existing.length >= 4 || existing.includes(trimmed)) return prev;
      return { ...prev, videos: [...existing, trimmed] };
    });
    setVideoDraftUrl('');
    setVideoUrlError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const isService = form.type === 'service';
      const imgs = (form.images || []).filter(Boolean).slice(0, 8);
      const priceVal = Math.max(
        0,
        Number(typeof form.storePrice === 'number' ? form.storePrice : form.sellPrice) || 0
      );
      const sellVal = mode === 'create' ? priceVal : Math.max(0, Number(form.sellPrice) || priceVal);
      const stockQty = isService ? 0 : Math.max(0, Number(form.stock) || 0);
      const cleanHandle = form.urlHandle
        ? toUrlHandle(form.urlHandle)
        : toUrlHandle(form.name);
      const isVisible = !form.isDraft && form.storeVisible !== false;
      const inStockFlag = form.storeInStockManual
        ? Boolean(form.storeInStock)
        : isService || stockQty > 0;

      const finalItem: ItemRecord = {
        ...form,
        id: mode === 'edit' && initialItem ? initialItem.id : uid(),
        name: form.name.trim(),
        code:
          (form.code || '').trim() ||
          `${isService ? 'SRV' : 'ITM'}-${101 + biz.items.length}`,
        unit: form.unit || (isService ? 'SRV' : biz.units[0]?.short || 'PCS'),
        sellPrice: sellVal,
        storePrice: priceVal,
        mrp: mode === 'create' ? sellVal : form.mrp || sellVal,
        storeWholesalePrice:
          typeof form.storeWholesalePrice === 'number' && form.storeWholesalePrice > 0
            ? form.storeWholesalePrice
            : undefined,
        stock: stockQty,
        storeInStock: inStockFlag,
        storeVisible: isVisible,
        showDiscountOnOnlineStore: Boolean(form.showDiscountOnOnlineStore),
        discVal: Math.max(0, Number(form.discVal) || 0),
        discType: form.discType === 'flat' ? 'flat' : 'pct',
        isDraft: Boolean(form.isDraft),
        images: imgs,
        image: imgs[0] || '',
        videos: Array.isArray(form.videos) ? form.videos.slice(0, 4) : [],
        urlHandle: cleanHandle,
        brand: (form.brand || '').trim(),
        weight: (form.weight || '').trim(),
        dimensions: (form.dimensions || '').trim(),
        description: (form.description || '').trim(),
      };
      await onSave(finalItem, notifyFollowers);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Header (matches Items Add/Edit Modal) */}
        <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between bg-white gap-4">
          <div className="flex items-center gap-5 shrink-0">
            <h3 className="text-base font-bold text-slate-900">
              {mode === 'edit' ? 'Edit' : 'Add'}
            </h3>
            <div className="flex items-center gap-2.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, type: 'product' }))}
                className={`cursor-pointer ${
                  form.type === 'product' ? 'text-indigo-600' : 'text-slate-500'
                }`}
              >
                Product
              </button>
              <button
                type="button"
                aria-label="Toggle Product or Service"
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    type: p.type === 'product' ? 'service' : 'product',
                    unit: p.type === 'product' ? 'SRV' : biz.units[0]?.short || 'PCS',
                  }))
                }
                className="w-10 h-5 rounded-full p-0.5 transition-colors cursor-pointer flex items-center bg-indigo-600"
                style={{ justifyContent: form.type === 'service' ? 'flex-end' : 'flex-start' }}
              >
                <span className="w-4 h-4 rounded-full bg-white shadow-xs block" />
              </button>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, type: 'service', unit: 'SRV' }))}
                className={`cursor-pointer ${
                  form.type === 'service' ? 'text-indigo-600' : 'text-slate-500'
                }`}
              >
                Service
              </button>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2 mx-auto">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap">
              Firm / Branch:
            </span>
            <select
              value={form.firmId || getDefaultFirm(biz).id}
              onChange={(e) => {
                const f = firms.find((x) => x.id === e.target.value);
                setForm((p) => ({
                  ...p,
                  firmId: e.target.value,
                  firmName: f?.name || '',
                }));
              }}
              className="px-3 py-1.5 text-xs font-semibold text-slate-800 border border-indigo-200 rounded-lg bg-indigo-50/40 focus:outline-none focus:border-indigo-500 cursor-pointer max-w-[220px]"
            >
              {firms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1 text-xs">
          {/* Item Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Item Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => {
                const nextName = e.target.value;
                setForm((p) => ({
                  ...p,
                  name: nextName,
                  urlHandle: urlHandleEdited ? p.urlHandle : toUrlHandle(nextName),
                }));
              }}
              placeholder="Enter item name"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
            />
          </div>

          {form.type === 'service' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Service Industry / Group
              </label>
              <select
                value={form.serviceGroup || 'Travel Agency'}
                onChange={(e) => setForm((p) => ({ ...p, serviceGroup: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="Travel Agency">Travel Agency</option>
                <option value="Business Service">Other / General Service</option>
              </select>
            </div>
          )}

          {/* Merchandising Toggles */}
          <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <button
              type="button"
              onClick={() => setForm((p) => ({ ...p, isNewArrival: !p.isNewArrival }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                form.isNewArrival
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Mark as New Arrival
            </button>
            <button
              type="button"
              onClick={() => setForm((p) => ({ ...p, isBestSelling: !p.isBestSelling }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                form.isBestSelling
                  ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              Mark as Best Selling
            </button>
            <button
              type="button"
              onClick={() =>
                setForm((p) => ({
                  ...p,
                  isDraft: !p.isDraft,
                  storeVisible: p.isDraft,
                }))
              }
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                form.isDraft
                  ? 'bg-slate-800 text-white border-slate-800 shadow-2xs'
                  : 'bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-50'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              {form.isDraft ? 'Saved as Draft (Hidden)' : 'Live on Store'}
            </button>
          </div>

          {/* Drag-and-Drop Multi-Image Gallery & Video URLs */}
          <div
            onDragOver={(e) => {
              if (Array.from(e.dataTransfer.types || []).includes('Files')) {
                e.preventDefault();
                setFileDropActive(true);
              }
            }}
            onDragLeave={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node)) return;
              setFileDropActive(false);
            }}
            onDrop={(e) => {
              const droppedFiles = Array.from(e.dataTransfer.files || []);
              if (droppedFiles.length > 0) {
                e.preventDefault();
                setFileDropActive(false);
                processImageFiles(droppedFiles);
              }
            }}
            className={`p-3.5 rounded-xl border transition-colors space-y-3 ${
              fileDropActive
                ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/70'
                : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-800">
                  Product Photos ({(form.images || []).length}/8)
                </div>
                <p className="text-[11px] text-slate-500">
                  Drag photos to reorder or drop files here from your computer. First photo is Main.
                </p>
              </div>
              <label className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0">
                <ImagePlus className="w-3.5 h-3.5" /> Add Photos
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleImageUpload}
                />
              </label>
            </div>

            {fileDropActive && (
              <div className="text-center py-2 text-xs font-semibold text-indigo-700">
                Drop image files here to upload
              </div>
            )}

            {(form.images || []).length > 0 ? (
              <div className="flex flex-wrap gap-2.5">
                {(form.images || []).map((imgSrc, idx) => {
                  const isDragging = draggedPhotoIdx === idx;
                  const isDragOver = dragOverPhotoIdx === idx && draggedPhotoIdx !== idx;
                  return (
                    <div
                      key={`${idx}-${imgSrc.slice(-16)}`}
                      draggable
                      onDragStart={(e) => {
                        setDraggedPhotoIdx(idx);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(idx));
                      }}
                      onDragOver={(e) => {
                        if (draggedPhotoIdx !== null) {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverPhotoIdx !== idx) setDragOverPhotoIdx(idx);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverPhotoIdx === idx) setDragOverPhotoIdx(null);
                      }}
                      onDrop={(e) => {
                        if (draggedPhotoIdx !== null) {
                          e.preventDefault();
                          e.stopPropagation();
                          reorderGalleryImage(draggedPhotoIdx, idx);
                          setDraggedPhotoIdx(null);
                          setDragOverPhotoIdx(null);
                        }
                      }}
                      onDragEnd={() => {
                        setDraggedPhotoIdx(null);
                        setDragOverPhotoIdx(null);
                      }}
                      title="Drag to reorder photo"
                      className={`relative w-24 rounded-lg border overflow-hidden bg-slate-50 cursor-grab active:cursor-grabbing transition-all select-none ${
                        isDragging
                          ? 'opacity-40 scale-95 border-indigo-400'
                          : isDragOver
                          ? 'border-2 border-dashed border-amber-500 ring-2 ring-amber-200 scale-105'
                          : idx === 0
                          ? 'border-emerald-500 ring-2 ring-emerald-200'
                          : 'border-slate-200 hover:border-indigo-400'
                      }`}
                    >
                      <img
                        src={imgSrc}
                        alt={`Product ${idx + 1}`}
                        draggable={false}
                        className="w-24 h-20 object-cover pointer-events-none"
                      />
                      {idx === 0 ? (
                        <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold">
                          Main
                        </span>
                      ) : (
                        <span className="absolute top-1 left-1 p-0.5 rounded bg-black/45 text-white">
                          <GripVertical className="w-2.5 h-2.5" />
                        </span>
                      )}
                      <div className="flex items-center justify-between px-1 py-1 bg-white border-t border-slate-100">
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveGalleryImage(idx, -1)}
                            title="Move left"
                            className="p-0.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3 -rotate-90" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === (form.images || []).length - 1}
                            onClick={() => moveGalleryImage(idx, 1)}
                            title="Move right"
                            className="p-0.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3 -rotate-90" />
                          </button>
                          {idx !== 0 && (
                            <button
                              type="button"
                              onClick={() => setGalleryMainImage(idx)}
                              title="Set as main photo"
                              className="p-0.5 text-amber-500 hover:text-amber-600 cursor-pointer"
                            >
                              <Star className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeGalleryImage(idx)}
                          title="Remove photo"
                          className="p-0.5 text-rose-500 hover:text-rose-700 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-[11px] text-slate-400 italic py-4 text-center border border-dashed border-slate-200 rounded-lg">
                No photos added yet. Drag &amp; drop image files here or click Add Photos.
              </div>
            )}

            {/* Video URLs */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Video className="w-3.5 h-3.5 text-slate-500" />
                Product Video URLs (Optional — YouTube or MP4 HTTPS)
              </div>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={videoDraftUrl}
                  onChange={(e) => {
                    setVideoDraftUrl(e.target.value);
                    setVideoUrlError('');
                  }}
                  placeholder="https://youtube.com/watch?v=... or https://.../video.mp4"
                  className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={addVideoUrl}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0"
                >
                  Add Video
                </button>
              </div>
              {videoUrlError && <p className="text-[11px] text-rose-600">{videoUrlError}</p>}
              {(form.videos || []).length > 0 && (
                <div className="space-y-1">
                  {(form.videos || []).map((vUrl, idx) => (
                    <div
                      key={`${vUrl}-${idx}`}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px]"
                    >
                      <span className="truncate text-slate-700">{vUrl}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            videos: (p.videos || []).filter((_, i) => i !== idx),
                          }))
                        }
                        className="text-rose-600 hover:underline shrink-0 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Rich Text Short & Complete Descriptions */}
          <div className="grid grid-cols-1 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Short Description (Product Summary)
              </label>
              <RichTextEditor
                value={form.shortDescription || ''}
                onChange={(html) => setForm((p) => ({ ...p, shortDescription: html }))}
                placeholder="Concise highlight shown beside product price and buttons..."
                maxChars={1500}
                minHeightClass="min-h-[82px]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Complete Description
              </label>
              <RichTextEditor
                value={form.longDescription || ''}
                onChange={(html) => setForm((p) => ({ ...p, longDescription: html }))}
                placeholder="Full product story, specifications, usage tips, and benefits..."
                maxChars={8000}
                minHeightClass="min-h-[120px]"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(form.showDescriptionOnOnlineStore)}
                onChange={(e) =>
                  setForm((p) => ({ ...p, showDescriptionOnOnlineStore: e.target.checked }))
                }
                className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600 cursor-pointer"
              />
              <span>Show Description on Online Store</span>
            </label>
          </div>

          {/* URL Handle & Brand */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                URL handle
              </label>
              <input
                type="text"
                value={form.urlHandle || ''}
                onChange={(e) => {
                  setUrlHandleEdited(true);
                  setForm((p) => ({ ...p, urlHandle: toUrlHandle(e.target.value) }));
                }}
                placeholder="auto-generated-from-title"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500 font-mono"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Leave empty to auto-generate from title
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Brand (Optional)
              </label>
              <input
                type="text"
                value={form.brand || ''}
                onChange={(e) => setForm((p) => ({ ...p, brand: e.target.value }))}
                placeholder="e.g. IDAI, IKEA, Philips"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Weight & Dimensions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Weight (Optional)
              </label>
              <input
                type="text"
                value={form.weight || ''}
                onChange={(e) => setForm((p) => ({ ...p, weight: e.target.value }))}
                placeholder="e.g. 0.5 kg"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Dimensions (Optional)
              </label>
              <input
                type="text"
                value={form.dimensions || ''}
                onChange={(e) => setForm((p) => ({ ...p, dimensions: e.target.value }))}
                placeholder="e.g. 20 × 15 × 10 cm"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Pricing & Stock */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Online Price ({biz.currency}) *
              </label>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={typeof form.storePrice === 'number' ? form.storePrice : form.sellPrice}
                onChange={(e) => {
                  const val = Number(e.target.value) || 0;
                  setForm((p) => ({
                    ...p,
                    storePrice: val,
                    sellPrice: mode === 'create' ? val : p.sellPrice,
                  }));
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Wholesale Rate (Optional)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={
                  typeof form.storeWholesalePrice === 'number' && form.storeWholesalePrice > 0
                    ? form.storeWholesalePrice
                    : ''
                }
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setForm((p) => ({
                    ...p,
                    storeWholesalePrice: val > 0 ? val : undefined,
                  }));
                }}
                placeholder="Reseller price"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
              />
            </div>
            {form.type === 'product' ? (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Stock Quantity</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={form.stock}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, stock: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
                />
              </div>
            ) : (
              <div className="flex flex-col justify-end">
                <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 font-semibold">
                  Always Available (Service)
                </div>
              </div>
            )}
          </div>

          {/* Website Discount Control */}
          <div className="flex flex-wrap items-end gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div className="min-w-[180px]">
              <label className="block font-semibold text-slate-700 mb-1">
                Discount on Sale Price
              </label>
              <div className="flex border border-slate-300 rounded-lg overflow-hidden bg-white">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.discVal || 0}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      discVal: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-24 flex-1 px-3 py-1.5 font-mono-num focus:outline-none"
                />
                <select
                  value={form.discType || 'pct'}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      discType: e.target.value as 'pct' | 'flat',
                    }))
                  }
                  className="px-2.5 py-1.5 bg-slate-50 border-l border-slate-300 text-slate-700 focus:outline-none cursor-pointer"
                >
                  <option value="pct">Percentage</option>
                  <option value="flat">Amount</option>
                </select>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 font-semibold text-emerald-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(form.showDiscountOnOnlineStore)}
                onChange={(e) =>
                  setForm((p) => ({ ...p, showDiscountOnOnlineStore: e.target.checked }))
                }
                className="w-4 h-4 accent-emerald-600 cursor-pointer"
              />
              <span>Show discount on Website</span>
            </label>
            {(() => {
              const base =
                Number(typeof form.storePrice === 'number' ? form.storePrice : form.sellPrice) || 0;
              const preview = computeItemDiscountedPrice(base, form.discVal, form.discType);
              if (!form.showDiscountOnOnlineStore || !preview.hasDiscount) return null;
              return (
                <div className="text-[11px] font-mono-num text-emerald-700 flex items-center gap-2 pb-1">
                  <span>Website:</span>
                  <span className="line-through text-slate-400">
                    {formatCurrency(biz.currency, preview.originalPrice)}
                  </span>
                  <span className="font-bold text-emerald-900">
                    {formatCurrency(biz.currency, preview.finalPrice)}
                  </span>
                  <span className="bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.5 rounded text-[10px]">
                    {preview.discountPct}% OFF
                  </span>
                </div>
              );
            })()}
          </div>

          {/* Category, Unit & Code */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={form.categoryId}
                onChange={(e) => setForm((p) => ({ ...p, categoryId: e.target.value }))}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">General</option>
                {biz.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Unit</label>
              <select
                value={form.unit}
                onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {form.type === 'service' && (
                  <>
                    <option value="SRV">SRV</option>
                    <option value="PKG">PKG</option>
                    <option value="JOB">JOB</option>
                    <option value="SQFT">SQFT</option>
                    <option value="PLATE">PLATE</option>
                  </>
                )}
                {(biz.units.length > 0
                  ? biz.units
                  : [{ id: 'u1', name: 'Pieces', short: 'PCS' }]
                ).map((u) => (
                  <option key={u.id} value={u.short}>
                    {u.short}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Code</label>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
          </div>

          {mode === 'create' && (
            <div className="bg-indigo-50/70 border border-indigo-200 rounded-lg p-3 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-indigo-950 inline-flex items-center gap-1.5">
                  <BellRing className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Notify Store Followers Automatically</span>
                </div>
                <div className="text-[11px] text-indigo-700 mt-0.5">
                  Sends alert to {followerCount} followers on Storefront &amp; connected WhatsApp.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={notifyFollowers}
                onClick={() => setNotifyFollowers((v) => !v)}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full cursor-pointer ${
                  notifyFollowers ? 'bg-indigo-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                    notifyFollowers ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">
            {form.isDraft
              ? 'Saved as draft — hidden from website until set to Live.'
              : 'Live on Store — visible immediately on website.'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
