import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  PackagePlus,
  Pizza,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  ItemRecord,
  PartyRecord,
  PizzaConfig,
} from '../types';
import { formatCurrency, todayStr, uid } from '../data/store';
import { getPizzaConfig, STARTER_PIZZA_ITEMS } from '../data/pizzaDefaults';

export interface PizzaShopPurchaseApplyResult {
  enablePizzaMode: boolean;
  godown: string;
  payMode?: 'cash' | 'credit';
  selectedPartyId?: string;
  filterPizzaItemsOnly: boolean;
  quickAddItems: Array<{
    itemId: string;
    name: string;
    unit: string;
    qty: number;
    price: number;
  }>;
}

interface PizzaShopPurchasingModalProps {
  open: boolean;
  biz: BusinessProfile;
  currentIsPizza: boolean;
  currentGodown: string;
  currentPayMode: 'cash' | 'credit';
  currentPartyId: string;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onClose: () => void;
  onApply: (result: PizzaShopPurchaseApplyResult) => void;
}

export const PizzaShopPurchasingModal: React.FC<PizzaShopPurchasingModalProps> = ({
  open,
  biz,
  currentIsPizza,
  currentGodown,
  currentPayMode,
  currentPartyId,
  onUpdateBiz,
  onClose,
  onApply,
}) => {
  const pizzaConfig = useMemo(() => getPizzaConfig(biz), [biz]);
  const [enablePizza, setEnablePizza] = useState(true);
  const [godown, setGodown] = useState(pizzaConfig.defaultPurchaseGodown || 'Pizza Kitchen');
  const [defaultPayMode, setDefaultPayMode] = useState<'cash' | 'credit'>(
    pizzaConfig.defaultPurchasePayMode || currentPayMode || 'credit'
  );
  const [autoTagItems, setAutoTagItems] = useState(
    pizzaConfig.autoTagPurchasedItemsToKitchen !== false
  );
  const [filterPizzaOnly, setFilterPizzaOnly] = useState(
    Boolean(pizzaConfig.filterPurchaseItemsToPizza)
  );
  const [selectedPartyId, setSelectedPartyId] = useState(currentPartyId || '');

  // Quick Pizza Item creator
  const [newItemName, setNewItemName] = useState('');
  const [newItemUnit, setNewItemUnit] = useState('KG');
  const [newItemRate, setNewItemRate] = useState('');

  // Quick Pizza Supplier creator
  const [newSupOpen, setNewSupOpen] = useState(false);
  const [newSupName, setNewSupName] = useState('');
  const [newSupPhone, setNewSupPhone] = useState('');

  // Quick Add Items checklist
  const [itemSearch, setItemSearch] = useState('');
  const [pickedQty, setPickedQty] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!open) return;
    setEnablePizza(currentIsPizza ? true : true);
    setGodown(
      pizzaConfig.defaultPurchaseGodown ||
        (currentGodown && /pizza/i.test(currentGodown) ? currentGodown : 'Pizza Kitchen')
    );
    setDefaultPayMode(pizzaConfig.defaultPurchasePayMode || currentPayMode || 'credit');
    setAutoTagItems(pizzaConfig.autoTagPurchasedItemsToKitchen !== false);
    setFilterPizzaOnly(Boolean(pizzaConfig.filterPurchaseItemsToPizza));
    setSelectedPartyId(currentPartyId || '');
    setPickedQty({});
    setNotice('');
  }, [open, currentIsPizza, currentGodown, currentPayMode, currentPartyId, pizzaConfig]);

  const godownOptions = useMemo(() => {
    const set = new Set<string>(['Pizza Kitchen', ...(biz.godowns || ['Main Godown', 'Shop Counter'])]);
    if (godown) set.add(godown);
    return Array.from(set);
  }, [biz.godowns, godown]);

  const suppliers = useMemo(
    () =>
      biz.parties
        .filter((p) => p.type !== 'customer')
        .sort((a, b) => {
          const aPz = /pizza/i.test(`${a.notes || ''} ${a.billingAddress || ''}`);
          const bPz = /pizza/i.test(`${b.notes || ''} ${b.billingAddress || ''}`);
          if (aPz !== bPz) return aPz ? -1 : 1;
          return a.name.localeCompare(b.name);
        }),
    [biz.parties]
  );

  const pizzaItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return biz.items
      .filter((it) => it.type !== 'service')
      .sort((a, b) => {
        const aPz =
          /pizza/i.test(a.location || '') || (a.code || '').toUpperCase().startsWith('PZ-');
        const bPz =
          /pizza/i.test(b.location || '') || (b.code || '').toUpperCase().startsWith('PZ-');
        if (aPz !== bPz) return aPz ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .filter((it) =>
        !q
          ? true
          : it.name.toLowerCase().includes(q) || (it.code || '').toLowerCase().includes(q)
      );
  }, [biz.items, itemSearch]);

  if (!open) return null;

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3000);
  };

  const handleLoadStarter = () => {
    let added = 0;
    onUpdateBiz((b) => {
      const existingNames = new Set(b.items.map((x) => x.name.trim().toLowerCase()));
      const newOnes: ItemRecord[] = [];
      let codeNum = b.items.length + 301;
      for (const st of STARTER_PIZZA_ITEMS) {
        if (existingNames.has(st.name.trim().toLowerCase())) continue;
        added += 1;
        codeNum += 1;
        newOnes.push({
          id: uid(),
          type: 'product',
          name: st.name,
          code: `PZ-${codeNum}`,
          categoryId: '',
          unit: st.unit,
          secUnit: '',
          convRate: 1,
          buyPrice: st.buyPrice,
          sellPrice: st.sellPrice,
          mrp: st.sellPrice,
          taxMode: 'without',
          discVal: 0,
          discType: 'pct',
          stock: 0,
          minStock: st.minStock,
          expiry: '',
          location: godown || 'Pizza Kitchen',
          image: '',
        });
      }
      const godownsList = Array.from(
        new Set([...(b.godowns || ['Main Godown', 'Shop Counter']), godown || 'Pizza Kitchen'])
      );
      return { ...b, godowns: godownsList, items: [...b.items, ...newOnes] };
    });
    flash(added > 0 ? `Added ${added} starter pizza items.` : 'All starter pizza items already exist.');
  };

  const handleCreatePizzaItem = () => {
    const clean = newItemName.trim();
    if (!clean) return;
    const rate = Math.max(0, Number(newItemRate) || 0);
    const created: ItemRecord = {
      id: uid(),
      type: 'product',
      name: clean,
      code: `PZ-${biz.items.length + 301}`,
      categoryId: '',
      unit: newItemUnit.trim() || 'KG',
      secUnit: '',
      convRate: 1,
      buyPrice: rate,
      sellPrice: 0,
      mrp: 0,
      taxMode: 'without',
      discVal: 0,
      discType: 'pct',
      stock: 0,
      minStock: 0,
      expiry: '',
      location: godown || 'Pizza Kitchen',
      image: '',
    };
    onUpdateBiz((b) => ({
      ...b,
      godowns: Array.from(
        new Set([...(b.godowns || ['Main Godown', 'Shop Counter']), godown || 'Pizza Kitchen'])
      ),
      items: [created, ...b.items],
    }));
    setPickedQty((prev) => ({ ...prev, [created.id]: 1 }));
    setNewItemName('');
    setNewItemRate('');
    flash(`Created "${clean}" & queued for this Purchase Bill.`);
  };

  const handleCreateSupplier = () => {
    const clean = newSupName.trim();
    if (!clean) return;
    const created: PartyRecord = {
      id: uid(),
      name: clean,
      type: 'supplier',
      phone: newSupPhone.trim(),
      balance: 0,
      asOfDate: todayStr(),
      billingAddress: '',
      creditDays: 15,
      notes: 'Pizza Shop Kitchen Supplier',
    };
    onUpdateBiz((b) => ({ ...b, parties: [created, ...b.parties] }));
    setSelectedPartyId(created.id);
    setNewSupName('');
    setNewSupPhone('');
    setNewSupOpen(false);
    flash(`Pizza Shop Supplier "${clean}" added & selected.`);
  };

  const handleSaveAndApply = (e: React.FormEvent) => {
    e.preventDefault();
    const targetGodown = godown.trim() || 'Pizza Kitchen';
    const nextConfig: PizzaConfig = {
      ...pizzaConfig,
      defaultPurchaseGodown: targetGodown,
      defaultPurchasePayMode: defaultPayMode,
      autoTagPurchasedItemsToKitchen: autoTagItems,
      filterPurchaseItemsToPizza: filterPizzaOnly,
    };

    onUpdateBiz((b) => {
      const nextGodowns = Array.from(
        new Set([...(b.godowns || ['Main Godown', 'Shop Counter']), targetGodown])
      );
      const nextParties = selectedPartyId
        ? b.parties.map((p) =>
            p.id === selectedPartyId && !/pizza/i.test(p.notes || '')
              ? {
                  ...p,
                  notes: [p.notes, 'Pizza Shop Kitchen Supplier'].filter(Boolean).join(' · '),
                }
              : p
          )
        : b.parties;
      return {
        ...b,
        godowns: nextGodowns,
        parties: nextParties,
        pizzaConfig: nextConfig,
      };
    });

    const quickAddItems = Object.entries(pickedQty)
      .filter(([, q]) => q > 0)
      .map(([itemId, qty]) => {
        const it = biz.items.find((x) => x.id === itemId);
        return it
          ? {
              itemId: it.id,
              name: it.name,
              unit: it.unit || 'KG',
              qty,
              price: Number(it.buyPrice) || 0,
            }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    onApply({
      enablePizzaMode: enablePizza,
      godown: targetGodown,
      payMode: defaultPayMode,
      selectedPartyId: selectedPartyId || undefined,
      filterPizzaItemsOnly: filterPizzaOnly,
      quickAddItems,
    });
  };

  const pickedCount = Object.values(pickedQty).filter((q) => q > 0).length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSaveAndApply}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-3.5 border-b border-orange-200 bg-orange-50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-orange-600 text-white flex items-center justify-center">
              <Pizza className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-orange-950">
                Pizza Shop Purchasing Settings
              </h3>
              <p className="text-[11px] text-orange-700">
                Configure Pizza Kitchen Store, Supplier &amp; Raw Materials/Boxes for this Purchase Bill (saves directly in Purchase Invoices).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-orange-700 hover:text-orange-950 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
          {notice && (
            <div className="px-3 py-2 rounded-lg bg-orange-50 border border-orange-200 text-orange-800 font-semibold">
              {notice}
            </div>
          )}

          {/* Business Tag Toggle */}
          <div className="p-3.5 rounded-xl border border-orange-200 bg-orange-50/50 flex items-center justify-between gap-3">
            <div>
              <div className="font-bold text-slate-900">
                Assign This Bill to Pizza Shop Business
              </div>
              <div className="text-[11px] text-slate-600">
                When enabled, this Purchase Bill appears in Purchase Invoices tagged as{' '}
                <strong className="text-orange-700">Pizza Shop</strong> and syncs with Pizza Kitchen Stock, Supplier Ledger &amp; Payment Out.
              </div>
            </div>
            <label className="inline-flex items-center gap-2 font-bold text-orange-800 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={enablePizza}
                onChange={(e) => setEnablePizza(e.target.checked)}
                className="w-4 h-4 accent-orange-600"
              />
              <span>{enablePizza ? 'Pizza Shop Active' : 'General Purchase'}</span>
            </label>
          </div>

          {/* Core Purchasing Settings */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Pizza Kitchen Godown / Store
              </label>
              <select
                value={godown}
                onChange={(e) => setGodown(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-semibold"
              >
                {godownOptions.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Default Purchase Mode
              </label>
              <select
                value={defaultPayMode}
                onChange={(e) => setDefaultPayMode(e.target.value as 'cash' | 'credit')}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800"
              >
                <option value="credit">Credit Bill (Udhar / Supplier Ledger)</option>
                <option value="cash">Cash Purchase Bill</option>
              </select>
            </div>
          </div>

          {/* Checkboxes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoTagItems}
                onChange={(e) => setAutoTagItems(e.target.checked)}
                className="mt-0.5 accent-orange-600"
              />
              <span>
                <span className="font-semibold text-slate-800 block">
                  Auto-tag purchased items to Pizza Kitchen
                </span>
                <span className="text-[11px] text-slate-500">
                  Updates item location &amp; latest buy rate for Pizza Raw Stock tracking.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={filterPizzaOnly}
                onChange={(e) => setFilterPizzaOnly(e.target.checked)}
                className="mt-0.5 accent-orange-600"
              />
              <span>
                <span className="font-semibold text-slate-800 block">
                  Show Pizza items only in Bill table
                </span>
                <span className="text-[11px] text-slate-500">
                  Prioritizes cheese, dough, sauce &amp; pizza boxes in item picker.
                </span>
              </span>
            </label>
          </div>

          {/* Supplier Quick Select / Tag */}
          <div className="border border-slate-200 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <Building2 className="w-3.5 h-3.5 text-orange-600" />
                <span>Pizza Shop Supplier (Party)</span>
              </div>
              <button
                type="button"
                onClick={() => setNewSupOpen((v) => !v)}
                className="text-[11px] font-semibold text-orange-700 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> New Pizza Supplier
              </button>
            </div>
            <select
              value={selectedPartyId}
              onChange={(e) => setSelectedPartyId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              <option value="">-- Keep current / Walk-in Cash Vendor --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {/pizza/i.test(`${s.notes || ''} ${s.billingAddress || ''}`)
                    ? ' [Pizza Supplier]'
                    : ''}
                  {s.balance !== 0 ? ` — Bal: ${formatCurrency(biz.currency, s.balance)}` : ''}
                </option>
              ))}
            </select>
            {newSupOpen && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                <input
                  type="text"
                  value={newSupName}
                  onChange={(e) => setNewSupName(e.target.value)}
                  placeholder="Supplier name (e.g. Pak Dairy Cheese)"
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={newSupPhone}
                  onChange={(e) => setNewSupPhone(e.target.value)}
                  placeholder="Phone (optional)"
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                />
                <button
                  type="button"
                  onClick={handleCreateSupplier}
                  className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold cursor-pointer"
                >
                  Save &amp; Select Supplier
                </button>
              </div>
            )}
          </div>

          {/* Pizza Raw Materials Quick Add */}
          <div className="border border-slate-200 rounded-xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <Pizza className="w-3.5 h-3.5 text-orange-600" />
                <span>Quick Add Pizza Ingredients &amp; Boxes (Optional)</span>
              </div>
              <button
                type="button"
                onClick={handleLoadStarter}
                className="px-2.5 py-1 rounded-md bg-orange-50 hover:bg-orange-100 border border-orange-200 text-[11px] font-semibold text-orange-800 cursor-pointer flex items-center gap-1"
              >
                <PackagePlus className="w-3 h-3" /> Load Starter Pizza Items
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="text"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder="New item (e.g. Mozzarella Block)"
                className="sm:col-span-2 px-2.5 py-1.5 border border-slate-300 rounded-lg"
              />
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newItemUnit}
                  onChange={(e) => setNewItemUnit(e.target.value)}
                  placeholder="Unit"
                  className="w-16 px-2 py-1.5 border border-slate-300 rounded-lg"
                />
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={newItemRate}
                  onChange={(e) => setNewItemRate(e.target.value)}
                  placeholder="Buy Rate"
                  className="flex-1 min-w-0 px-2 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <button
                type="button"
                onClick={handleCreatePizzaItem}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-semibold cursor-pointer"
              >
                + Add Pizza Item
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                placeholder="Search flour, mozzarella, pepperoni, pizza box..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {pizzaItems.length === 0 ? (
                <div className="py-5 text-center text-slate-400">
                  No items found. Click &ldquo;Load Starter Pizza Items&rdquo; above.
                </div>
              ) : (
                pizzaItems.slice(0, 40).map((it) => {
                  const qty = pickedQty[it.id] || 0;
                  const isPz =
                    /pizza/i.test(it.location || '') ||
                    (it.code || '').toUpperCase().startsWith('PZ-');
                  return (
                    <div
                      key={it.id}
                      className="px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate flex items-center gap-1.5">
                          <span>{it.name}</span>
                          {isPz && (
                            <span className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 border border-orange-200 text-[10px]">
                              Pizza Kitchen
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono-num">
                          Stock: {it.stock} {it.unit} · Buy Rate:{' '}
                          {formatCurrency(biz.currency, it.buyPrice)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={qty || ''}
                          placeholder="Qty"
                          onChange={(e) =>
                            setPickedQty((prev) => ({
                              ...prev,
                              [it.id]: Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                          className="w-16 px-2 py-1 border border-slate-300 rounded text-right font-mono-num"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPickedQty((prev) => ({
                              ...prev,
                              [it.id]: (prev[it.id] || 0) > 0 ? 0 : 1,
                            }))
                          }
                          className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                            qty > 0
                              ? 'bg-orange-600 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {qty > 0 ? <Check className="w-3 h-3" /> : '+Pick'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Pizza className="w-3.5 h-3.5" />
            <span>
              {pickedCount > 0
                ? `Save Settings & Add ${pickedCount} Item(s) to Bill`
                : 'Save & Apply Pizza Shop Purchasing'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
