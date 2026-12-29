import React, { useEffect, useState } from 'react';
import { Camera, Plus, Save, Trash2, X } from 'lucide-react';
import { BusinessProfile, ItemRecord } from '../types';
import { formatCurrency, getBizFirms, getDefaultFirm, todayStr, uid } from '../data/store';
import { CameraBarcodeScannerModal } from './CameraBarcodeScannerModal';
import { uploadImageWithFallback } from '../services/storageUploadService';
import { computeItemDiscountedPrice } from '../services/publicStoreService';

interface QuickItemSetupModalProps {
  open: boolean;
  biz: BusinessProfile;
  initialName?: string;
  initialCode?: string;
  defaultFirmId?: string;
  defaultGodown?: string;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onSaved: (item: ItemRecord) => void;
  onNewProductUploaded?: (item: ItemRecord, notifyFollowers: boolean) => void;
  onClose: () => void;
}

function createInitialItemForm(
  biz: BusinessProfile,
  initialName = '',
  initialCode = '',
  defaultFirmId?: string,
  defaultGodown?: string
): Omit<ItemRecord, 'id'> {
  const firms = getBizFirms(biz);
  const defFirm = firms.find((f) => f.id === defaultFirmId) || getDefaultFirm(biz);
  return {
    type: 'product',
    name: initialName,
    code: initialCode,
    categoryId: '',
    unit: biz.units[0]?.short || 'PCS',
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
    showDiscountOnOnlineStore: false,
    wholesaleBreaks: [],
    stock: 0,
    openingPricePerUnit: 0,
    asOfDate: todayStr(),
    mfgDate: '',
    minStock: 0,
    expiry: '',
    location: defaultGodown || biz.godowns?.[0] || 'Main Godown',
    image: '',
    firmId: defFirm.id,
    firmName: defFirm.name,
  };
}

export const QuickItemSetupModal: React.FC<QuickItemSetupModalProps> = ({
  open,
  biz,
  initialName = '',
  initialCode = '',
  defaultFirmId,
  defaultGodown,
  onUpdateBiz,
  onSaved,
  onNewProductUploaded,
  onClose,
}) => {
  const firms = getBizFirms(biz);
  const [itemForm, setItemForm] = useState<Omit<ItemRecord, 'id'>>(() =>
    createInitialItemForm(biz, initialName, initialCode, defaultFirmId, defaultGodown)
  );
  const [itemModalTab, setItemModalTab] = useState<'pricing' | 'stock'>('pricing');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [notifyFollowers, setNotifyFollowers] = useState(true);

  // Quick inline Category / Unit sub-modals
  const [quickCatOpen, setQuickCatOpen] = useState(false);
  const [quickCatName, setQuickCatName] = useState('');
  const [quickUnitTarget, setQuickUnitTarget] = useState<'primary' | 'secondary' | null>(null);
  const [quickUnitName, setQuickUnitName] = useState('');
  const [quickUnitShort, setQuickUnitShort] = useState('');

  useEffect(() => {
    if (open) {
      setItemForm(createInitialItemForm(biz, initialName, initialCode, defaultFirmId, defaultGodown));
      setItemModalTab('pricing');
      setNotifyFollowers(true);
      setQuickCatOpen(false);
      setQuickUnitTarget(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialName, initialCode, defaultFirmId, defaultGodown]);

  if (!open) return null;

  const handleAssignCode = () => {
    const prefix = itemForm.type === 'service' ? 'SRV-' : 'ITM-';
    const nextNum = 101 + biz.items.length + Math.floor(Math.random() * 80);
    setItemForm((prev) => ({ ...prev, code: `${prefix}${nextNum}` }));
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const storeFolder = biz.onlineStore?.slug || biz.id || 'mybusiness';
    void uploadImageWithFallback(file, 'products', storeFolder, 115000, 1080).then((res) => {
      if (!res.url) return;
      setItemForm((prev) => ({ ...prev, image: res.url }));
    });
    e.target.value = '';
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemForm.name.trim()) return;
    const buyVal = Number(itemForm.buyPrice) || Number(itemForm.openingPricePerUnit) || 0;
    const defFirm = getDefaultFirm(biz);
    const chosenFirmId = itemForm.firmId || defFirm.id;
    const chosenFirmName =
      firms.find((f) => f.id === chosenFirmId)?.name || itemForm.firmName || defFirm.name;

    const stockQty = itemForm.type === 'service' ? 0 : Number(itemForm.stock) || 0;
    const sellVal = Number(itemForm.sellPrice) || 0;
    const finalItem: ItemRecord = {
      ...itemForm,
      id: uid(),
      name: itemForm.name.trim(),
      code: itemForm.code.trim() || `ITM-${101 + biz.items.length}`,
      unit: itemForm.unit || biz.units[0]?.short || 'PCS',
      convRate: Number(itemForm.convRate) || 1,
      buyPrice: buyVal,
      purchaseTaxMode: itemForm.purchaseTaxMode || 'without',
      sellPrice: sellVal,
      mrp: Number(itemForm.mrp) || 0,
      itemTaxRate: Number(itemForm.itemTaxRate) || 0,
      discVal: Number(itemForm.discVal) || 0,
      wholesaleBreaks: (itemForm.wholesaleBreaks || []).filter(
        (wb) => wb.minQty > 0 || wb.price > 0
      ),
      stock: stockQty,
      openingPricePerUnit: Number(itemForm.openingPricePerUnit) || buyVal,
      asOfDate: itemForm.asOfDate || todayStr(),
      mfgDate: itemForm.mfgDate || '',
      minStock: itemForm.type === 'service' ? 0 : Number(itemForm.minStock) || 0,
      firmId: chosenFirmId,
      firmName: chosenFirmName,
      storePrice: sellVal,
      showDiscountOnOnlineStore: Boolean(itemForm.showDiscountOnOnlineStore),
      storeVisible: itemForm.type === 'product',
      storeInStock: itemForm.type === 'service' || stockQty > 0,
      storeInStockManual: false,
    };

    onUpdateBiz((b) => ({
      ...b,
      items: [...b.items, finalItem],
    }));

    if (finalItem.type === 'product' && finalItem.storeVisible !== false && onNewProductUploaded) {
      onNewProductUploaded(finalItem, notifyFollowers);
    }
    onSaved(finalItem);
    onClose();
  };

  const handleSaveQuickCat = () => {
    if (!quickCatName.trim()) return;
    const newCatId = uid();
    onUpdateBiz((b) => ({
      ...b,
      categories: [
        ...b.categories,
        { id: newCatId, name: quickCatName.trim(), parentId: '', description: '' },
      ],
    }));
    setItemForm((p) => ({ ...p, categoryId: newCatId }));
    setQuickCatName('');
    setQuickCatOpen(false);
  };

  const handleSaveQuickUnit = () => {
    if (!quickUnitName.trim() || !quickUnitShort.trim()) return;
    const shortUpper = quickUnitShort.trim().toUpperCase();
    onUpdateBiz((b) => ({
      ...b,
      units: b.units.some((u) => u.short.toUpperCase() === shortUpper)
        ? b.units
        : [...b.units, { id: uid(), name: quickUnitName.trim(), short: shortUpper }],
    }));
    if (quickUnitTarget === 'primary') {
      setItemForm((p) => ({ ...p, unit: shortUpper }));
    } else if (quickUnitTarget === 'secondary') {
      setItemForm((p) => ({ ...p, secUnit: shortUpper }));
    }
    setQuickUnitName('');
    setQuickUnitShort('');
    setQuickUnitTarget(null);
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3">
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Top Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-4">
            <h3 className="text-base font-bold text-slate-900">Add New Item</h3>
            <div className="flex items-center gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setItemForm((p) => ({ ...p, type: 'product' }))}
                className={`cursor-pointer ${
                  itemForm.type === 'product' ? 'text-indigo-600' : 'text-slate-500'
                }`}
              >
                Product
              </button>
              <button
                type="button"
                onClick={() =>
                  setItemForm((p) => ({
                    ...p,
                    type: p.type === 'product' ? 'service' : 'product',
                  }))
                }
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                  itemForm.type === 'service' ? 'bg-indigo-600' : 'bg-indigo-200'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    itemForm.type === 'service' ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={() => setItemForm((p) => ({ ...p, type: 'service' }))}
                className={`cursor-pointer ${
                  itemForm.type === 'service' ? 'text-indigo-600' : 'text-slate-500'
                }`}
              >
                Service
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 hidden sm:inline">
              Firm / Branch:
            </span>
            <select
              value={itemForm.firmId || getDefaultFirm(biz).id}
              onChange={(e) => {
                const f = firms.find((x) => x.id === e.target.value);
                setItemForm((p) => ({
                  ...p,
                  firmId: e.target.value,
                  firmName: f?.name || '',
                }));
              }}
              className="px-2.5 py-1.5 text-xs font-semibold text-slate-800 border border-indigo-200 rounded-lg bg-indigo-50/40 focus:outline-none max-w-[190px]"
            >
              {firms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Image + Item Name */}
          <div className="flex flex-col sm:flex-row gap-4 items-start">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Image</label>
              <label className="w-16 h-16 rounded-lg border border-slate-200 bg-slate-100 hover:bg-slate-200/70 flex flex-col items-center justify-center cursor-pointer overflow-hidden">
                {itemForm.image ? (
                  <img src={itemForm.image} alt="Item" className="w-full h-full object-cover" />
                ) : (
                  <Plus className="w-4 h-4 text-slate-500" />
                )}
                <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
              </label>
            </div>

            <div className="flex-1 w-full">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Item Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                autoFocus
                value={itemForm.name}
                onChange={(e) => setItemForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Enter item name"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500 font-semibold"
              />
            </div>
          </div>

          {/* Units */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
              <select
                value={itemForm.unit}
                onChange={(e) => setItemForm((p) => ({ ...p, unit: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="">Select unit</option>
                {biz.units.map((u) => (
                  <option key={u.id} value={u.short}>
                    {u.name} ({u.short})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setQuickUnitTarget('primary');
                  setQuickUnitName('');
                  setQuickUnitShort('');
                }}
                className="mt-1 text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
              >
                + Add New Primary Unit
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Secondary Unit (Optional)
              </label>
              <select
                value={itemForm.secUnit}
                onChange={(e) => setItemForm((p) => ({ ...p, secUnit: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="">Select unit</option>
                {biz.units
                  .filter((u) => u.short !== itemForm.unit)
                  .map((u) => (
                    <option key={u.id} value={u.short}>
                      {u.name} ({u.short})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setQuickUnitTarget('secondary');
                  setQuickUnitName('');
                  setQuickUnitShort('');
                }}
                className="mt-1 text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
              >
                + Add New Secondary Unit
              </button>
            </div>
          </div>

          {quickUnitTarget && (
            <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-50/50 flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[140px]">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Unit Full Name
                </label>
                <input
                  type="text"
                  value={quickUnitName}
                  onChange={(e) => setQuickUnitName(e.target.value)}
                  placeholder="e.g. Carton"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                />
              </div>
              <div className="w-28">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Short Code
                </label>
                <input
                  type="text"
                  value={quickUnitShort}
                  onChange={(e) => setQuickUnitShort(e.target.value)}
                  placeholder="CTN"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white uppercase font-mono-num"
                />
              </div>
              <button
                type="button"
                onClick={handleSaveQuickUnit}
                className="px-3 py-1.5 rounded bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                Add Unit
              </button>
              <button
                type="button"
                onClick={() => setQuickUnitTarget(null)}
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          {itemForm.secUnit && (
            <div className="bg-indigo-50/60 border border-indigo-100 rounded-lg p-3 flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-indigo-900">Conversion Rate:</span>
              <span className="font-mono-num">1 {itemForm.unit || 'Primary'} =</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={itemForm.convRate}
                onChange={(e) =>
                  setItemForm((p) => ({ ...p, convRate: Number(e.target.value) || 1 }))
                }
                className="w-24 px-2.5 py-1 border border-indigo-200 rounded bg-white font-mono-num"
              />
              <span className="font-mono-num">{itemForm.secUnit}</span>
            </div>
          )}

          {/* Category + Item Code / Barcode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">Category</label>
                <button
                  type="button"
                  onClick={() => setQuickCatOpen((v) => !v)}
                  className="text-[11px] font-semibold text-indigo-600 hover:underline flex items-center gap-0.5 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add
                </button>
              </div>
              <select
                value={itemForm.categoryId}
                onChange={(e) => setItemForm((p) => ({ ...p, categoryId: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="">None (No Category)</option>
                {biz.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.parentId ? `↳ ${c.name}` : c.name}
                  </option>
                ))}
              </select>
              {quickCatOpen && (
                <div className="mt-2 flex gap-1.5">
                  <input
                    type="text"
                    value={quickCatName}
                    onChange={(e) => setQuickCatName(e.target.value)}
                    placeholder="New category name"
                    className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                  />
                  <button
                    type="button"
                    onClick={handleSaveQuickCat}
                    className="px-3 py-1.5 rounded bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Item Code / Barcode
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={itemForm.code}
                  onChange={(e) => setItemForm((p) => ({ ...p, code: e.target.value }))}
                  placeholder="Barcode or code"
                  className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  title="Scan Barcode via Camera"
                  className="px-2.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleAssignCode}
                  className="px-3 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Assign
                </button>
              </div>
            </div>
          </div>

          {/* Pricing / Stock Tabs */}
          <div className="bg-indigo-50/70 p-1 rounded-lg grid grid-cols-2 sm:inline-grid sm:w-72">
            <button
              type="button"
              onClick={() => setItemModalTab('pricing')}
              className={`py-1.5 px-4 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                itemModalTab === 'pricing'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pricing
            </button>
            <button
              type="button"
              onClick={() => setItemModalTab('stock')}
              className={`py-1.5 px-4 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                itemModalTab === 'stock'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Stock
            </button>
          </div>

          {itemModalTab === 'pricing' ? (
            <div className="space-y-4">
              <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                <h4 className="text-xs font-bold text-slate-800">Pricing &amp; Discounts</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Sale Price
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={itemForm.sellPrice || ''}
                      placeholder="0.00"
                      onChange={(e) =>
                        setItemForm((p) => ({ ...p, sellPrice: Number(e.target.value) }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Tax</label>
                    <select
                      value={itemForm.taxMode}
                      onChange={(e) =>
                        setItemForm((p) => ({
                          ...p,
                          taxMode: e.target.value as 'without' | 'with',
                        }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="without">Without Tax</option>
                      <option value="with">With Tax</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Disc. On Sale Price
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex flex-1 min-w-[130px] border border-slate-300 rounded-lg overflow-hidden">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={itemForm.discVal}
                          onChange={(e) =>
                            setItemForm((p) => ({
                              ...p,
                              discVal: Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                          className="w-16 flex-1 px-3 py-2 text-xs font-mono-num focus:outline-none"
                        />
                        <select
                          value={itemForm.discType}
                          onChange={(e) =>
                            setItemForm((p) => ({
                              ...p,
                              discType: e.target.value as 'pct' | 'flat',
                            }))
                          }
                          className="px-2 py-2 text-xs bg-slate-50 border-l border-slate-300 text-slate-700"
                        >
                          <option value="pct">%</option>
                          <option value="flat">Amt</option>
                        </select>
                      </div>
                      <label className="inline-flex items-center gap-1 px-2 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800 whitespace-nowrap cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(itemForm.showDiscountOnOnlineStore)}
                          onChange={(e) =>
                            setItemForm((p) => ({
                              ...p,
                              showDiscountOnOnlineStore: e.target.checked,
                            }))
                          }
                          className="w-3.5 h-3.5 accent-emerald-600 cursor-pointer"
                        />
                        <span>Web</span>
                      </label>
                    </div>
                    {(() => {
                      const preview = computeItemDiscountedPrice(
                        Number(itemForm.sellPrice) || 0,
                        itemForm.discVal,
                        itemForm.discType
                      );
                      if (!itemForm.showDiscountOnOnlineStore || !preview.hasDiscount) return null;
                      return (
                        <div className="mt-1 text-[10px] font-mono-num text-emerald-700 flex items-center gap-1.5 flex-wrap">
                          <span>Web:</span>
                          <span className="line-through text-slate-400">
                            {formatCurrency(biz.currency, preview.originalPrice)}
                          </span>
                          <span className="font-bold">
                            {formatCurrency(biz.currency, preview.finalPrice)}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Purchase Price
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        step="0.01"
                        value={itemForm.buyPrice || ''}
                        placeholder="0.00"
                        onChange={(e) =>
                          setItemForm((p) => ({ ...p, buyPrice: Number(e.target.value) }))
                        }
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                      />
                      <select
                        value={itemForm.purchaseTaxMode || 'without'}
                        onChange={(e) =>
                          setItemForm((p) => ({
                            ...p,
                            purchaseTaxMode: e.target.value as 'without' | 'with',
                          }))
                        }
                        className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="without">Without Tax</option>
                        <option value="with">With Tax</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">MRP</label>
                      <input
                        type="number"
                        step="0.01"
                        value={itemForm.mrp || ''}
                        placeholder="0.00"
                        onChange={(e) =>
                          setItemForm((p) => ({ ...p, mrp: Number(e.target.value) }))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Tax Rate
                      </label>
                      <select
                        value={itemForm.itemTaxRate ?? 0}
                        onChange={(e) =>
                          setItemForm((p) => ({ ...p, itemTaxRate: Number(e.target.value) }))
                        }
                        className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value={0}>None</option>
                        <option value={5}>GST 5%</option>
                        <option value={12}>GST 12%</option>
                        <option value={15}>VAT 15%</option>
                        <option value={17}>GST 17%</option>
                        <option value={18}>GST 18%</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Wholesale Breaks */}
                <div className="pt-1 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      Wholesale Price Breaks
                    </span>
                    {(itemForm.wholesaleBreaks?.length || 0) < 3 && (
                      <button
                        type="button"
                        onClick={() =>
                          setItemForm((p) => ({
                            ...p,
                            wholesaleBreaks: [
                              ...(p.wholesaleBreaks || []),
                              { minQty: 10, price: p.sellPrice || 0 },
                            ],
                          }))
                        }
                        className="text-[11px] font-semibold text-indigo-600 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Add Break
                      </button>
                    )}
                  </div>
                  {(itemForm.wholesaleBreaks || []).map((wb, idx) => (
                    <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
                      <input
                        type="number"
                        min="1"
                        placeholder="Min Qty"
                        value={wb.minQty || ''}
                        onChange={(e) => {
                          const next = [...(itemForm.wholesaleBreaks || [])];
                          next[idx] = { ...next[idx], minQty: Number(e.target.value) };
                          setItemForm((p) => ({ ...p, wholesaleBreaks: next }));
                        }}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded font-mono-num"
                      />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Wholesale Price"
                        value={wb.price || ''}
                        onChange={(e) => {
                          const next = [...(itemForm.wholesaleBreaks || [])];
                          next[idx] = { ...next[idx], price: Number(e.target.value) };
                          setItemForm((p) => ({ ...p, wholesaleBreaks: next }));
                        }}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded font-mono-num"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = (itemForm.wholesaleBreaks || []).filter((_, i) => i !== idx);
                          setItemForm((p) => ({ ...p, wholesaleBreaks: next }));
                        }}
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Opening Quantity
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={itemForm.stock || ''}
                    onChange={(e) => setItemForm((p) => ({ ...p, stock: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Min Stock Alert
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={itemForm.minStock || ''}
                    onChange={(e) =>
                      setItemForm((p) => ({ ...p, minStock: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Location / Godown
                  </label>
                  <input
                    type="text"
                    value={itemForm.location || ''}
                    onChange={(e) => setItemForm((p) => ({ ...p, location: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    As of Date
                  </label>
                  <input
                    type="date"
                    value={itemForm.asOfDate || todayStr()}
                    onChange={(e) => setItemForm((p) => ({ ...p, asOfDate: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mfg. Date
                  </label>
                  <input
                    type="date"
                    value={itemForm.mfgDate || ''}
                    onChange={(e) => setItemForm((p) => ({ ...p, mfgDate: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    value={itemForm.expiry || ''}
                    onChange={(e) => setItemForm((p) => ({ ...p, expiry: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          {itemForm.type === 'product' ? (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyFollowers}
                onChange={(e) => setNotifyFollowers(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              <span>Publish to Online Store &amp; notify followers</span>
            </label>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save &amp; Add to Invoice</span>
            </button>
          </div>
        </div>
      </form>

      <CameraBarcodeScannerModal
        open={scannerOpen}
        title="Scan Product Barcode"
        subtitle="Scanned barcode will fill Item Code"
        onDetected={(code) => setItemForm((p) => ({ ...p, code }))}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
};
