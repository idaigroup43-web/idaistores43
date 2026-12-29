import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  Eye,
  Home,
  Layers,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  GodownRecord,
  ItemRecord,
  StockTransferLine,
  StockTransferRecord,
} from '../types';
import { getBizFirms, todayStr, uid } from '../data/store';

interface GodownModuleProps {
  biz: BusinessProfile;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
}

type GodownViewMode = 'history' | 'manage' | 'transfer';

const GODOWN_TYPES = [
  'Warehouse',
  'Retail Store',
  'Factory',
  'Shop Counter',
  'Delivery Vehicle',
  'Other',
];

export function getItemGodownQty(
  item: ItemRecord,
  godownName: string,
  mainGodownName = 'Main Godown'
): number {
  if (item.type === 'service') return 0;
  const target = godownName.trim().toLowerCase();
  if (item.godownStock && Object.keys(item.godownStock).length > 0) {
    const exact = item.godownStock[godownName];
    if (typeof exact === 'number') return exact;
    const matchKey = Object.keys(item.godownStock).find(
      (k) => k.trim().toLowerCase() === target
    );
    return matchKey ? item.godownStock[matchKey] : 0;
  }
  const home = (item.location || mainGodownName).trim().toLowerCase() || mainGodownName.toLowerCase();
  return home === target ? item.stock : 0;
}

function resolveGodownList(biz: BusinessProfile): GodownRecord[] {
  const existingDetails = biz.godownDetails || [];
  const byLower = new Map<string, GodownRecord>();
  existingDetails.forEach((g) => {
    byLower.set(g.name.trim().toLowerCase(), g);
  });

  const result: GodownRecord[] = [];
  const mainEntry =
    existingDetails.find((g) => g.isMain) ||
    byLower.get('main godown') || {
      id: 'main-godown',
      name: 'Main Godown',
      isMain: true,
      godownType: 'Warehouse',
      sharedAcrossBranches: true,
      phone: biz.phone || '',
      email: biz.email || '',
      address: biz.address || '',
    };
  result.push({ ...mainEntry, isMain: true });
  byLower.set(mainEntry.name.trim().toLowerCase(), { ...mainEntry, isMain: true });

  const nameSet = new Set<string>([mainEntry.name.trim().toLowerCase()]);
  existingDetails.forEach((g) => {
    const key = g.name.trim().toLowerCase();
    if (!nameSet.has(key)) {
      nameSet.add(key);
      result.push(g);
    }
  });

  (biz.godowns || []).forEach((name, idx) => {
    const clean = name.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!nameSet.has(key)) {
      nameSet.add(key);
      result.push({
        id: `gd-legacy-${idx}-${clean.replace(/\s+/g, '-').toLowerCase()}`,
        name: clean,
        isMain: false,
        godownType: clean.toLowerCase().includes('store') || clean.toLowerCase().includes('counter')
          ? 'Retail Store'
          : 'Warehouse',
        sharedAcrossBranches: true,
      });
    }
  });

  return result;
}

export const GodownModule: React.FC<GodownModuleProps> = ({ biz, onUpdateBiz }) => {
  const firms = useMemo(() => getBizFirms(biz), [biz]);
  const allGodowns = useMemo(() => resolveGodownList(biz), [biz]);
  const mainGodown = allGodowns.find((g) => g.isMain) || allGodowns[0];
  const otherGodowns = allGodowns.filter((g) => g.id !== mainGodown?.id);

  const [view, setView] = useState<GodownViewMode>('history');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // History filters
  const [filterFromDate, setFilterFromDate] = useState('');
  const [filterToDate, setFilterToDate] = useState('');
  const [filterFromGodown, setFilterFromGodown] = useState('all');
  const [filterToGodown, setFilterToGodown] = useState('all');

  // Transfer History Modals
  const [viewingTransfer, setViewingTransfer] = useState<StockTransferRecord | null>(null);
  const [confirmDeleteTransfer, setConfirmDeleteTransfer] = useState<StockTransferRecord | null>(null);

  // Add / Edit Godown Modal
  const [godownModalOpen, setGodownModalOpen] = useState(false);
  const [editingGodown, setEditingGodown] = useState<GodownRecord | null>(null);
  const [gFirmId, setGFirmId] = useState('');
  const [gShared, setGShared] = useState(false);
  const [gType, setGType] = useState('Warehouse');
  const [gName, setGName] = useState('');
  const [gPhone, setGPhone] = useState('');
  const [gEmail, setGEmail] = useState('');
  const [gVatin, setGVatin] = useState('');
  const [gAddress, setGAddress] = useState('');
  const [gPincode, setGPincode] = useState('');
  const [godownFormError, setGodownFormError] = useState('');
  const [confirmDeleteGodown, setConfirmDeleteGodown] = useState<GodownRecord | null>(null);

  // Stock Transfer Builder state
  const [trDate, setTrDate] = useState(todayStr());
  const [trFromGodown, setTrFromGodown] = useState(mainGodown?.name || 'Main Godown');
  const [trToGodown, setTrToGodown] = useState('');
  const [trDescription, setTrDescription] = useState('');
  const [trLines, setTrLines] = useState<StockTransferLine[]>([]);

  // Single item selector row
  const [itemDropdownOpen, setItemDropdownOpen] = useState(false);
  const [itemSearch, setItemSearch] = useState('');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [inputPrimaryQty, setInputPrimaryQty] = useState('');
  const [inputSecondaryQty, setInputSecondaryQty] = useState('');
  const itemDropdownRef = useRef<HTMLDivElement | null>(null);

  // Bulk Transfer Modal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkSearch, setBulkSearch] = useState('');
  const [bulkSelected, setBulkSelected] = useState<Record<string, { pQty: string; sQty: string }>>({});

  useEffect(() => {
    if (!itemDropdownOpen) return;
    const onDocClick = (ev: MouseEvent) => {
      if (itemDropdownRef.current && !itemDropdownRef.current.contains(ev.target as Node)) {
        setItemDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [itemDropdownOpen]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const productItems = useMemo(
    () => biz.items.filter((it) => it.type === 'product'),
    [biz.items]
  );

  const transfers = useMemo(
    () => [...(biz.stockTransfers || [])].sort((a, b) => b.date.localeCompare(a.date)),
    [biz.stockTransfers]
  );

  const filteredTransfers = useMemo(() => {
    return transfers.filter((tr) => {
      if (filterFromDate && tr.date < filterFromDate) return false;
      if (filterToDate && tr.date > filterToDate) return false;
      if (
        filterFromGodown !== 'all' &&
        tr.fromGodown.trim().toLowerCase() !== filterFromGodown.trim().toLowerCase()
      ) {
        return false;
      }
      if (
        filterToGodown !== 'all' &&
        tr.toGodown.trim().toLowerCase() !== filterToGodown.trim().toLowerCase()
      ) {
        return false;
      }
      return true;
    });
  }, [transfers, filterFromDate, filterToDate, filterFromGodown, filterToGodown]);

  const openCreateGodownModal = () => {
    setEditingGodown(null);
    setGFirmId(firms[0]?.id || '');
    setGShared(false);
    setGType('Warehouse');
    setGName('');
    setGPhone('');
    setGEmail('');
    setGVatin('');
    setGAddress('');
    setGPincode('');
    setGodownFormError('');
    setGodownModalOpen(true);
  };

  const openEditGodownModal = (gd: GodownRecord) => {
    setEditingGodown(gd);
    setGFirmId(gd.firmId || firms[0]?.id || '');
    setGShared(Boolean(gd.sharedAcrossBranches));
    setGType(gd.godownType || 'Warehouse');
    setGName(gd.name);
    setGPhone(gd.phone || '');
    setGEmail(gd.email || '');
    setGVatin(gd.vatin || '');
    setGAddress(gd.address || '');
    setGPincode(gd.pincode || '');
    setGodownFormError('');
    setGodownModalOpen(true);
  };

  const handleSaveGodown = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = gName.trim();
    if (!cleanName) {
      setGodownFormError('Godown Name is required.');
      return;
    }
    if (!gType) {
      setGodownFormError('Godown Type is required.');
      return;
    }
    if (!gPhone.trim() && !editingGodown?.isMain) {
      setGodownFormError('Phone number is required.');
      return;
    }

    const duplicate = allGodowns.some(
      (g) =>
        g.id !== editingGodown?.id &&
        g.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      setGodownFormError('A godown with this name already exists.');
      return;
    }

    const selectedFirm = firms.find((f) => f.id === gFirmId);
    const oldName = editingGodown?.name;

    const updatedRecord: GodownRecord = {
      id: editingGodown?.id || uid(),
      name: cleanName,
      isMain: editingGodown?.isMain || false,
      godownType: gType,
      firmId: selectedFirm?.id || gFirmId,
      firmName: selectedFirm?.name || '',
      sharedAcrossBranches: gShared,
      phone: gPhone.trim(),
      email: gEmail.trim(),
      vatin: gVatin.trim(),
      address: gAddress.trim(),
      pincode: gPincode.trim(),
      createdAt: editingGodown?.createdAt || todayStr(),
    };

    onUpdateBiz((b) => {
      const currentList = resolveGodownList(b);
      const nextDetails = editingGodown
        ? currentList.map((g) => (g.id === editingGodown.id ? updatedRecord : g))
        : [...currentList, updatedRecord];

      const nextNames = nextDetails.map((g) => g.name);

      // If renamed, propagate cleanly across items & transfer history
      const isRenamed = Boolean(oldName && oldName !== cleanName);
      const nextItems = isRenamed
        ? b.items.map((it) => {
            const nextLoc = it.location === oldName ? cleanName : it.location;
            let nextGodownStock = it.godownStock;
            if (it.godownStock && oldName && Object.prototype.hasOwnProperty.call(it.godownStock, oldName)) {
              nextGodownStock = { ...it.godownStock };
              nextGodownStock[cleanName] = (nextGodownStock[cleanName] || 0) + (nextGodownStock[oldName] || 0);
              delete nextGodownStock[oldName];
            }
            return { ...it, location: nextLoc, godownStock: nextGodownStock };
          })
        : b.items;

      const nextTransfers = isRenamed
        ? (b.stockTransfers || []).map((tr) => ({
            ...tr,
            fromGodown: tr.fromGodown === oldName ? cleanName : tr.fromGodown,
            toGodown: tr.toGodown === oldName ? cleanName : tr.toGodown,
          }))
        : b.stockTransfers;

      return {
        ...b,
        godownDetails: nextDetails,
        godowns: nextNames,
        items: nextItems,
        stockTransfers: nextTransfers,
      };
    });

    setGodownModalOpen(false);
    setNotice({
      type: 'success',
      text: editingGodown ? `Updated "${cleanName}" godown.` : `Added "${cleanName}" godown.`,
    });
  };

  const handleDeleteGodown = (gd: GodownRecord) => {
    if (gd.isMain) return;
    onUpdateBiz((b) => {
      const currentList = resolveGodownList(b);
      const nextDetails = currentList.filter((g) => g.id !== gd.id && g.name !== gd.name);
      const nextNames = nextDetails.map((g) => g.name);
      return {
        ...b,
        godownDetails: nextDetails,
        godowns: nextNames,
      };
    });
    setConfirmDeleteGodown(null);
    setNotice({ type: 'success', text: `Deleted "${gd.name}" godown.` });
  };

  const openTransferBuilder = () => {
    const defaultFrom = mainGodown?.name || allGodowns[0]?.name || 'Main Godown';
    setTrDate(todayStr());
    setTrFromGodown(defaultFrom);
    setTrToGodown('');
    setTrDescription('');
    setTrLines([]);
    setSelectedItemId('');
    setInputPrimaryQty('');
    setInputSecondaryQty('');
    setView('transfer');
  };

  const selectedItemObj = productItems.find((i) => i.id === selectedItemId) || null;

  const filteredDropdownItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return productItems.filter(
      (it) =>
        !q ||
        it.name.toLowerCase().includes(q) ||
        it.code.toLowerCase().includes(q)
    );
  }, [productItems, itemSearch]);

  const handleAddTransferLine = () => {
    if (!selectedItemObj) {
      setNotice({ type: 'error', text: 'Please select an item to add.' });
      return;
    }
    const pQty = Number(inputPrimaryQty) || 0;
    const sQty = Number(inputSecondaryQty) || 0;
    if (pQty <= 0 && sQty <= 0) {
      setNotice({ type: 'error', text: 'Enter Primary or Secondary quantity greater than 0.' });
      return;
    }

    const avail = getItemGodownQty(selectedItemObj, trFromGodown, mainGodown?.name || 'Main Godown');

    setTrLines((prev) => {
      const existingIdx = prev.findIndex((l) => l.itemId === selectedItemObj.id);
      if (existingIdx >= 0) {
        return prev.map((l, idx) =>
          idx === existingIdx
            ? {
                ...l,
                availableSourceQty: avail,
                primaryQty: l.primaryQty + pQty,
                secondaryQty: l.secondaryQty + sQty,
              }
            : l
        );
      }
      return [
        ...prev,
        {
          itemId: selectedItemObj.id,
          itemCode: selectedItemObj.code || '',
          itemName: selectedItemObj.name,
          unit: selectedItemObj.unit || 'PCS',
          secUnit: selectedItemObj.secUnit || '',
          convRate: selectedItemObj.convRate || 0,
          availableSourceQty: avail,
          primaryQty: pQty,
          secondaryQty: sQty,
        },
      ];
    });

    setSelectedItemId('');
    setItemSearch('');
    setInputPrimaryQty('');
    setInputSecondaryQty('');
  };

  const handleFromGodownChange = (newFrom: string) => {
    setTrFromGodown(newFrom);
    if (trToGodown === newFrom) {
      setTrToGodown('');
    }
    setTrLines((prev) =>
      prev.map((line) => {
        const item = productItems.find((i) => i.id === line.itemId);
        return {
          ...line,
          availableSourceQty: item
            ? getItemGodownQty(item, newFrom, mainGodown?.name || 'Main Godown')
            : 0,
        };
      })
    );
  };

  const handleOpenBulkTransfer = () => {
    setBulkSearch('');
    setBulkSelected({});
    setBulkOpen(true);
  };

  const handleApplyBulkTransfer = () => {
    const entries = Object.entries(bulkSelected) as [string, { pQty: string; sQty: string }][];
    if (entries.length === 0) {
      setBulkOpen(false);
      return;
    }
    const newLines: StockTransferLine[] = [];
    entries.forEach(([itemId, vals]) => {
      const item = productItems.find((i) => i.id === itemId);
      if (!item) return;
      const pQty = Number(vals.pQty) || 0;
      const sQty = Number(vals.sQty) || 0;
      if (pQty <= 0 && sQty <= 0) return;
      newLines.push({
        itemId: item.id,
        itemCode: item.code || '',
        itemName: item.name,
        unit: item.unit || 'PCS',
        secUnit: item.secUnit || '',
        convRate: item.convRate || 0,
        availableSourceQty: getItemGodownQty(item, trFromGodown, mainGodown?.name || 'Main Godown'),
        primaryQty: pQty,
        secondaryQty: sQty,
      });
    });

    if (newLines.length === 0) {
      setNotice({ type: 'error', text: 'Enter quantity > 0 for selected items in Bulk Transfer.' });
      return;
    }

    setTrLines((prev) => {
      const merged = [...prev];
      newLines.forEach((nl) => {
        const idx = merged.findIndex((m) => m.itemId === nl.itemId);
        if (idx >= 0) {
          merged[idx] = {
            ...merged[idx],
            primaryQty: merged[idx].primaryQty + nl.primaryQty,
            secondaryQty: merged[idx].secondaryQty + nl.secondaryQty,
          };
        } else {
          merged.push(nl);
        }
      });
      return merged;
    });
    setBulkOpen(false);
  };

  const handleCompleteTransfer = () => {
    if (!trFromGodown) {
      setNotice({ type: 'error', text: 'Select From Godown.' });
      return;
    }
    if (!trToGodown) {
      setNotice({ type: 'error', text: 'Select To Godown.' });
      return;
    }
    if (trFromGodown.trim().toLowerCase() === trToGodown.trim().toLowerCase()) {
      setNotice({ type: 'error', text: 'From Godown and To Godown must be different.' });
      return;
    }
    const validLines = trLines.filter((l) => l.primaryQty > 0 || l.secondaryQty > 0);
    if (validLines.length === 0) {
      setNotice({ type: 'error', text: 'Add at least one item with transfer quantity > 0.' });
      return;
    }

    const totalQty = validLines.reduce((sum, l) => {
      const secInPrimary = l.convRate && l.convRate > 0 ? l.secondaryQty / l.convRate : 0;
      return sum + l.primaryQty + secInPrimary;
    }, 0);

    const transferRecord: StockTransferRecord = {
      id: uid(),
      date: trDate || todayStr(),
      fromGodown: trFromGodown,
      toGodown: trToGodown,
      description: trDescription.trim() || undefined,
      lines: validLines,
      totalQty: Number(totalQty.toFixed(2)),
      createdAt: new Date().toISOString(),
    };

    const mainName = mainGodown?.name || 'Main Godown';

    onUpdateBiz((b) => {
      const updatedItems = b.items.map((item) => {
        const line = validLines.find((l) => l.itemId === item.id);
        if (!line) return item;

        const secInPrimary =
          item.convRate && item.convRate > 0 ? line.secondaryQty / item.convRate : 0;
        const delta = line.primaryQty + secInPrimary;

        const homeLoc = (item.location || mainName).trim() || mainName;
        const baseMap: Record<string, number> =
          item.godownStock && Object.keys(item.godownStock).length > 0
            ? { ...item.godownStock }
            : { [homeLoc]: item.stock };

        const curFrom = baseMap[trFromGodown] ?? 0;
        const curTo = baseMap[trToGodown] ?? 0;
        baseMap[trFromGodown] = Number((curFrom - delta).toFixed(4));
        baseMap[trToGodown] = Number((curTo + delta).toFixed(4));

        return {
          ...item,
          godownStock: baseMap,
        };
      });

      const currentGodownList = resolveGodownList(b);
      return {
        ...b,
        items: updatedItems,
        godowns: currentGodownList.map((g) => g.name),
        godownDetails: currentGodownList,
        stockTransfers: [transferRecord, ...(b.stockTransfers || [])],
      };
    });

    setNotice({
      type: 'success',
      text: `Transferred ${validLines.length} item(s) from ${trFromGodown} to ${trToGodown}.`,
    });
    setView('history');
  };

  const handleDeleteTransfer = (tr: StockTransferRecord) => {
    const mainName = mainGodown?.name || 'Main Godown';
    onUpdateBiz((b) => {
      const updatedItems = b.items.map((item) => {
        const line = tr.lines.find((l) => l.itemId === item.id);
        if (!line) return item;
        const secInPrimary =
          item.convRate && item.convRate > 0 ? line.secondaryQty / item.convRate : 0;
        const delta = line.primaryQty + secInPrimary;
        const homeLoc = (item.location || mainName).trim() || mainName;
        const baseMap: Record<string, number> =
          item.godownStock && Object.keys(item.godownStock).length > 0
            ? { ...item.godownStock }
            : { [homeLoc]: item.stock };

        baseMap[tr.fromGodown] = Number(((baseMap[tr.fromGodown] ?? 0) + delta).toFixed(4));
        baseMap[tr.toGodown] = Number(((baseMap[tr.toGodown] ?? 0) - delta).toFixed(4));
        return { ...item, godownStock: baseMap };
      });

      return {
        ...b,
        items: updatedItems,
        stockTransfers: (b.stockTransfers || []).filter((x) => x.id !== tr.id),
      };
    });
    setConfirmDeleteTransfer(null);
    setNotice({ type: 'success', text: 'Stock transfer deleted and balances restored.' });
  };

  const toGodownChoices = allGodowns.filter(
    (g) => g.name.trim().toLowerCase() !== trFromGodown.trim().toLowerCase()
  );

  return (
    <div className="space-y-4">
      {notice && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ============================================================ */}
      {/* VIEW 1: STOCK TRANSFER HISTORY (MAIN GODOWN PAGE)            */}
      {/* ============================================================ */}
      {view === 'history' && (
        <div className="space-y-4">
          {/* Header Bar */}
          <div className="bg-white border border-[var(--app-border)] rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Stock Transfer</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Track and transfer inventory seamlessly across your godowns &amp; stores
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setView('manage')}
                className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Warehouse className="w-3.5 h-3.5 text-emerald-700" />
                <span>Manage Godowns</span>
              </button>
              <button
                type="button"
                onClick={openTransferBuilder}
                className="px-4 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>Transfer Stock</span>
              </button>
            </div>
          </div>

          {/* Filters Card */}
          <div className="bg-white border border-[var(--app-border)] rounded-xl p-5">
            <div className="text-xs font-bold text-slate-800 mb-3">Filters</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  From Date
                </label>
                <input
                  type="date"
                  value={filterFromDate}
                  onChange={(e) => setFilterFromDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  To Date
                </label>
                <input
                  type="date"
                  value={filterToDate}
                  onChange={(e) => setFilterToDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  From Godown
                </label>
                <select
                  value={filterFromGodown}
                  onChange={(e) => setFilterFromGodown(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white cursor-pointer"
                >
                  <option value="all">All godowns</option>
                  {allGodowns.map((g) => (
                    <option key={g.id} value={g.name}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  To Godown
                </label>
                <select
                  value={filterToGodown}
                  onChange={(e) => setFilterToGodown(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white cursor-pointer"
                >
                  <option value="all">All godowns</option>
                  {allGodowns.map((g) => (
                    <option key={g.id} value={g.name}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFilterFromDate('');
                  setFilterToDate('');
                  setFilterFromGodown('all');
                  setFilterToGodown('all');
                }}
                className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
              >
                Clear Filters
              </button>
            </div>
          </div>

          {/* Stock Transfer History Table */}
          <div className="bg-white border border-[var(--app-border)] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--app-border)] flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Stock Transfer History</h3>
              <span className="text-xs font-mono-num text-slate-500">
                {filteredTransfers.length} record(s)
              </span>
            </div>

            {filteredTransfers.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <Warehouse className="w-9 h-9 text-slate-300 mx-auto" />
                <div className="text-sm font-semibold text-slate-700">
                  No stock transfers found
                </div>
                <p className="text-xs text-slate-500">
                  Click &ldquo;Transfer Stock&rdquo; to move inventory between your godowns.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[var(--app-surface-muted)] border-b border-[var(--app-border)] text-slate-500">
                      <th className="py-3 px-4 text-left font-semibold">Date</th>
                      <th className="py-3 px-4 text-left font-semibold">From</th>
                      <th className="py-3 px-4 text-left font-semibold">To</th>
                      <th className="py-3 px-4 text-left font-semibold">Items</th>
                      <th className="py-3 px-4 text-left font-semibold">Total Quantity</th>
                      <th className="py-3 px-4 text-left font-semibold">Description</th>
                      <th className="py-3 px-4 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTransfers.map((tr) => (
                      <tr key={tr.id} className="hover:bg-[var(--app-surface-muted)]">
                        <td className="py-3 px-4 font-mono-num text-slate-700 whitespace-nowrap">
                          {tr.date}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {tr.fromGodown}
                        </td>
                        <td className="py-3 px-4 font-semibold text-emerald-700">
                          {tr.toGodown}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-slate-700">
                          {tr.lines.length}
                        </td>
                        <td className="py-3 px-4 font-mono-num font-bold text-slate-900">
                          {tr.totalQty}
                        </td>
                        <td className="py-3 px-4 text-slate-500 max-w-xs truncate">
                          {tr.description || '-'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingTransfer(tr)}
                              title="View Transfer Details"
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-200 text-slate-600 hover:text-emerald-700 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTransfer(tr)}
                              title="Delete Transfer"
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-600 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* VIEW 2: MANAGE GODOWNS PAGE                                  */}
      {/* ============================================================ */}
      {view === 'manage' && (
        <div className="space-y-4">
          {/* Header Bar */}
          <div className="bg-white border border-[var(--app-border)] rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setView('history')}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
                title="Back to Stock Transfer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <h2 className="text-base font-bold text-slate-900">Manage Godowns</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure warehouses, retail stores, counters &amp; delivery vehicles
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={openTransferBuilder}
                className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <ArrowRight className="w-3.5 h-3.5 text-emerald-700" />
                <span>Transfer Stock</span>
              </button>
              <button
                type="button"
                onClick={openCreateGodownModal}
                className="px-4 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Godown</span>
              </button>
            </div>
          </div>

          {/* Main Godown Highlight Card */}
          {mainGodown && (
            <div className="bg-white border border-[var(--app-border)] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-base font-bold text-slate-900">{mainGodown.name}</div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-emerald-700">MAIN GODOWN</span>
                  <span>·</span>
                  <span>{mainGodown.godownType || 'Warehouse'}</span>
                  {mainGodown.phone && (
                    <>
                      <span>·</span>
                      <span className="font-mono-num">{mainGodown.phone}</span>
                    </>
                  )}
                  {mainGodown.address && (
                    <>
                      <span>·</span>
                      <span>{mainGodown.address}</span>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => openEditGodownModal(mainGodown)}
                className="px-4 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Edit
              </button>
            </div>
          )}

          {/* Your Godowns Table */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900">
              Your Godowns ({otherGodowns.length})
            </h3>
            <div className="bg-white border border-[var(--app-border)] rounded-xl overflow-hidden">
              {otherGodowns.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2">
                  <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
                  <div className="text-xs font-semibold text-slate-600">
                    No additional godowns added yet
                  </div>
                  <p className="text-xs text-slate-400">
                    Click &ldquo;Add Godown&rdquo; to create retail branches, stores, or warehouses.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[var(--app-surface-muted)] border-b border-[var(--app-border)] text-slate-500 uppercase tracking-wide text-[11px]">
                        <th className="py-3 px-4 text-left font-semibold">Godown Name</th>
                        <th className="py-3 px-4 text-left font-semibold">Godown Type</th>
                        <th className="py-3 px-4 text-left font-semibold">Contact Details</th>
                        <th className="py-3 px-4 text-left font-semibold">Location</th>
                        <th className="py-3 px-4 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {otherGodowns.map((gd) => (
                        <tr key={gd.id} className="hover:bg-[var(--app-surface-muted)]">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <span className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                                <Home className="w-4 h-4" />
                              </span>
                              <div>
                                <div className="font-bold text-slate-900">{gd.name}</div>
                                {gd.firmName && (
                                  <div className="text-[11px] text-slate-400">{gd.firmName}</div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-700">{gd.godownType || 'Warehouse'}</td>
                          <td className="py-3 px-4 text-slate-700 font-mono-num">
                            <div>{gd.phone || '—'}</div>
                            {gd.email && (
                              <div className="text-[11px] text-slate-400 font-sans">{gd.email}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            {[gd.address, gd.pincode].filter(Boolean).join(', ') || '—'}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEditGodownModal(gd)}
                                title="Edit Godown"
                                className="p-1.5 rounded-lg hover:bg-emerald-50 text-slate-500 hover:text-emerald-700 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteGodown(gd)}
                                title="Delete Godown"
                                className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* VIEW 3: STOCK TRANSFER CREATION PAGE                         */}
      {/* ============================================================ */}
      {view === 'transfer' && (
        <div className="space-y-4">
          {/* Header Bar */}
          <div className="bg-white border border-[var(--app-border)] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setView('history')}
              className="flex items-center gap-2 text-base font-bold text-slate-900 hover:text-emerald-700 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Stock Transfer</span>
            </button>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleOpenBulkTransfer}
                className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5 text-emerald-700" />
                <span>Bulk Transfer</span>
              </button>
              <button
                type="button"
                onClick={() => setView('manage')}
                className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Warehouse className="w-3.5 h-3.5 text-emerald-700" />
                <span>Manage Godowns</span>
              </button>
            </div>
          </div>

          {/* Entry Form Card */}
          <div className="bg-white border border-[var(--app-border)] rounded-xl p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-start">
              {/* Transfer Date */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Transfer Date
                </label>
                <input
                  type="date"
                  value={trDate}
                  onChange={(e) => setTrDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-num"
                />
              </div>

              {/* From Godown */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  From Godown
                </label>
                <select
                  value={trFromGodown}
                  onChange={(e) => handleFromGodownChange(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white cursor-pointer"
                >
                  {allGodowns.map((g) => (
                    <option key={g.id} value={g.name}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* To Godown */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  To Godown
                </label>
                <select
                  value={trToGodown}
                  onChange={(e) => setTrToGodown(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white cursor-pointer"
                >
                  <option value="">Select To Godown</option>
                  {toGodownChoices.map((g) => (
                    <option key={g.id} value={g.name}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Searchable Item Name Dropdown */}
              <div ref={itemDropdownRef} className="relative">
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Item Name
                </label>
                <button
                  type="button"
                  onClick={() => setItemDropdownOpen((v) => !v)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className={`truncate ${selectedItemObj ? 'text-slate-900 font-semibold' : 'text-slate-500'}`}>
                    {selectedItemObj ? selectedItemObj.name : 'Select Item'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>

                {itemDropdownOpen && (
                  <div className="absolute left-0 top-full mt-1 w-72 bg-white border border-slate-200 rounded-xl shadow-2xl z-40 overflow-hidden">
                    <div className="p-2 border-b border-slate-100">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={itemSearch}
                          onChange={(e) => setItemSearch(e.target.value)}
                          placeholder="Select Item"
                          autoFocus
                          className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                        />
                      </div>
                    </div>
                    <div className="max-h-56 overflow-y-auto py-1">
                      {filteredDropdownItems.length === 0 ? (
                        <div className="py-4 text-center text-xs text-slate-400">No items found</div>
                      ) : (
                        filteredDropdownItems.map((it) => {
                          const qty = getItemGodownQty(
                            it,
                            trFromGodown,
                            mainGodown?.name || 'Main Godown'
                          );
                          const isPicked = it.id === selectedItemId;
                          return (
                            <button
                              key={it.id}
                              type="button"
                              onClick={() => {
                                setSelectedItemId(it.id);
                                setItemDropdownOpen(false);
                              }}
                              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                                isPicked
                                  ? 'bg-emerald-50 text-emerald-900 font-semibold'
                                  : 'text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span className="truncate">{it.name}</span>
                              <span className="font-mono-num text-[11px] text-slate-500 shrink-0">
                                ({qty} Qty)
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Primary Quantity */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Primary Quantity
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={inputPrimaryQty}
                  onChange={(e) => setInputPrimaryQty(e.target.value)}
                  placeholder="e.g., 25"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono-num"
                />
              </div>

              {/* Secondary Quantity */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Secondary Quantity
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={inputSecondaryQty}
                  onChange={(e) => setInputSecondaryQty(e.target.value)}
                  placeholder="e.g., 5"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="w-full sm:max-w-xs">
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  value={trDescription}
                  onChange={(e) => setTrDescription(e.target.value)}
                  placeholder="Add a note about this transfer"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="button"
                onClick={handleAddTransferLine}
                className="px-5 py-2.5 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-lg cursor-pointer shadow-xs whitespace-nowrap"
              >
                Add Item
              </button>
            </div>

            {/* Transfer Items Table */}
            <div className="border border-[var(--app-border)] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[var(--app-surface-muted)] border-b border-[var(--app-border)] text-slate-500 uppercase tracking-wide text-[11px]">
                      <th className="py-3 px-4 text-left font-semibold">#</th>
                      <th className="py-3 px-4 text-left font-semibold">Item Code</th>
                      <th className="py-3 px-4 text-left font-semibold">Item Name</th>
                      <th className="py-3 px-4 text-left font-semibold">Available Qty (Source)</th>
                      <th className="py-3 px-4 text-left font-semibold">Primary Qty To Transfer</th>
                      <th className="py-3 px-4 text-left font-semibold">Secondary Qty To Transfer</th>
                      <th className="py-3 px-4 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {trLines.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-14 px-4 text-center">
                          <Package className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                          <div className="text-xs font-semibold text-slate-700">
                            Your selected items will appear here
                          </div>
                          <p className="text-xs text-slate-400 mt-1">
                            Select items and transfer inventory from one godown to another easily!
                          </p>
                        </td>
                      </tr>
                    ) : (
                      trLines.map((line, idx) => (
                        <tr key={line.itemId} className="hover:bg-[var(--app-surface-muted)]">
                          <td className="py-2.5 px-4 font-mono-num text-slate-600">{idx + 1}</td>
                          <td className="py-2.5 px-4 font-mono-num text-slate-500">
                            {line.itemCode || '—'}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">
                            {line.itemName}
                          </td>
                          <td className="py-2.5 px-4 font-mono-num text-slate-700">
                            {line.availableSourceQty}
                          </td>
                          <td className="py-2.5 px-4">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={line.primaryQty || ''}
                              onChange={(e) => {
                                const val = Math.max(0, Number(e.target.value) || 0);
                                setTrLines((prev) =>
                                  prev.map((x) =>
                                    x.itemId === line.itemId ? { ...x, primaryQty: val } : x
                                  )
                                );
                              }}
                              className="w-24 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-num"
                            />
                          </td>
                          <td className="py-2.5 px-4">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={line.secondaryQty || ''}
                              onChange={(e) => {
                                const val = Math.max(0, Number(e.target.value) || 0);
                                setTrLines((prev) =>
                                  prev.map((x) =>
                                    x.itemId === line.itemId ? { ...x, secondaryQty: val } : x
                                  )
                                );
                              }}
                              className="w-24 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-num"
                            />
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setTrLines((prev) => prev.filter((x) => x.itemId !== line.itemId))
                              }
                              title="Remove Item"
                              className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-500 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Bottom Complete Transfer Action */}
            <div className="flex justify-end pt-1">
              <button
                type="button"
                disabled={trLines.length === 0 || !trToGodown}
                onClick={handleCompleteTransfer}
                className="px-6 py-2.5 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg cursor-pointer shadow-xs"
              >
                Complete Transfer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: ADD / EDIT GODOWN                                     */}
      {/* ============================================================ */}
      {godownModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveGodown}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingGodown ? 'Edit Godown' : 'Add Godown'}
              </h3>
              <button
                type="button"
                onClick={() => setGodownModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              {godownFormError && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {godownFormError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-800 mb-1.5">
                  Multi-Firm <span className="text-rose-500">*</span>
                </label>
                <select
                  value={gFirmId}
                  onChange={(e) => setGFirmId(e.target.value)}
                  className="w-56 px-3 py-2 border border-slate-200 rounded-lg bg-white cursor-pointer"
                >
                  <option value="">Select Firm</option>
                  {firms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={gShared}
                  onChange={(e) => setGShared(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 accent-emerald-600"
                />
                <span>Shared across all branches (selectable when billing for any branch)</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-800 mb-1.5">
                    Godown Type <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={gType}
                    onChange={(e) => setGType(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white cursor-pointer"
                  >
                    {GODOWN_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-800 mb-1.5">
                    Godown Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={gName}
                    onChange={(e) => setGName(e.target.value)}
                    placeholder="Enter godown name"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-800 mb-1.5">
                    Phone {!editingGodown?.isMain && <span className="text-rose-500">*</span>}
                  </label>
                  <input
                    type="text"
                    value={gPhone}
                    onChange={(e) => setGPhone(e.target.value)}
                    placeholder="Enter phone number"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-800 mb-1.5">Email</label>
                  <input
                    type="email"
                    value={gEmail}
                    onChange={(e) => setGEmail(e.target.value)}
                    placeholder="Enter email address"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200">
                <div className="text-sm font-bold text-slate-900 mb-3">More Information</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-4">
                    <div>
                      <label className="block font-semibold text-slate-800 mb-1.5">VATIN</label>
                      <input
                        type="text"
                        value={gVatin}
                        onChange={(e) => setGVatin(e.target.value)}
                        placeholder="VATIN"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-800 mb-1.5">
                        Godown Pincode
                      </label>
                      <input
                        type="text"
                        value={gPincode}
                        onChange={(e) => setGPincode(e.target.value)}
                        placeholder="Enter pincode"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-800 mb-1.5">
                      Godown Address
                    </label>
                    <textarea
                      rows={4}
                      value={gAddress}
                      onChange={(e) => setGAddress(e.target.value)}
                      placeholder="Enter full godown address"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg resize-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setGodownModalOpen(false)}
                className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white rounded-lg text-xs font-bold cursor-pointer shadow-xs"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: BULK TRANSFER SELECTOR                                */}
      {/* ============================================================ */}
      {bulkOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Bulk Transfer Items</h3>
                <p className="text-[11px] text-slate-500">
                  Source: <span className="font-semibold text-emerald-700">{trFromGodown}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-slate-100">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={bulkSearch}
                  onChange={(e) => setBulkSearch(e.target.value)}
                  placeholder="Search items by name or code..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3 text-left w-10">Pick</th>
                    <th className="py-2.5 px-3 text-left font-semibold">Item</th>
                    <th className="py-2.5 px-3 text-right font-semibold">Source Qty</th>
                    <th className="py-2.5 px-3 text-right font-semibold">Primary Qty</th>
                    <th className="py-2.5 px-3 text-right font-semibold">Secondary Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {productItems
                    .filter((it) => {
                      const q = bulkSearch.trim().toLowerCase();
                      return !q || it.name.toLowerCase().includes(q) || it.code.toLowerCase().includes(q);
                    })
                    .map((it) => {
                      const avail = getItemGodownQty(it, trFromGodown, mainGodown?.name || 'Main Godown');
                      const entry = bulkSelected[it.id];
                      const checked = Boolean(entry);
                      return (
                        <tr key={it.id} className={checked ? 'bg-emerald-50/40' : 'hover:bg-slate-50'}>
                          <td className="py-2 px-3">
                            <button
                              type="button"
                              onClick={() =>
                                setBulkSelected((prev) => {
                                  if (prev[it.id]) {
                                    const copy = { ...prev };
                                    delete copy[it.id];
                                    return copy;
                                  }
                                  return { ...prev, [it.id]: { pQty: '1', sQty: '' } };
                                })
                              }
                              className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer ${
                                checked
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </button>
                          </td>
                          <td className="py-2 px-3">
                            <div className="font-semibold text-slate-900">{it.name}</div>
                            {it.code && <div className="text-[11px] text-slate-400 font-mono-num">{it.code}</div>}
                          </td>
                          <td className="py-2 px-3 text-right font-mono-num text-slate-700">
                            {avail} {it.unit}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              disabled={!checked}
                              value={entry?.pQty || ''}
                              onChange={(e) =>
                                setBulkSelected((prev) => ({
                                  ...prev,
                                  [it.id]: { pQty: e.target.value, sQty: prev[it.id]?.sQty || '' },
                                }))
                              }
                              placeholder="0"
                              className="w-20 px-2 py-1 text-right border border-slate-200 rounded font-mono-num disabled:bg-slate-100"
                            />
                          </td>
                          <td className="py-2 px-3 text-right">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              disabled={!checked}
                              value={entry?.sQty || ''}
                              onChange={(e) =>
                                setBulkSelected((prev) => ({
                                  ...prev,
                                  [it.id]: { pQty: prev[it.id]?.pQty || '', sQty: e.target.value },
                                }))
                              }
                              placeholder="0"
                              className="w-20 px-2 py-1 text-right border border-slate-200 rounded font-mono-num disabled:bg-slate-100"
                            />
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs text-slate-600 font-semibold">
                {Object.keys(bulkSelected).length} item(s) selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkOpen(false)}
                  className="px-4 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyBulkTransfer}
                  className="px-4 py-1.5 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white rounded-lg text-xs font-bold cursor-pointer"
                >
                  Add Selected Items
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: VIEW TRANSFER DETAILS                                 */}
      {/* ============================================================ */}
      {viewingTransfer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Stock Transfer Details</h3>
                <p className="text-xs text-slate-500 font-mono-num">{viewingTransfer.date}</p>
              </div>
              <button
                type="button"
                onClick={() => setViewingTransfer(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-[var(--app-surface-muted)] border border-[var(--app-border)] rounded-xl p-3.5">
                <div>
                  <div className="text-slate-500">From Godown</div>
                  <div className="font-bold text-slate-900 mt-0.5">{viewingTransfer.fromGodown}</div>
                </div>
                <div>
                  <div className="text-slate-500">To Godown</div>
                  <div className="font-bold text-emerald-700 mt-0.5">{viewingTransfer.toGodown}</div>
                </div>
                <div>
                  <div className="text-slate-500">Total Quantity</div>
                  <div className="font-bold font-mono-num text-slate-900 mt-0.5">
                    {viewingTransfer.totalQty}
                  </div>
                </div>
              </div>
              {viewingTransfer.description && (
                <div className="text-slate-600">
                  <span className="font-semibold text-slate-800">Notes: </span>
                  {viewingTransfer.description}
                </div>
              )}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2 px-3 text-left">#</th>
                      <th className="py-2 px-3 text-left">Item</th>
                      <th className="py-2 px-3 text-right">Primary Qty</th>
                      <th className="py-2 px-3 text-right">Secondary Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {viewingTransfer.lines.map((l, idx) => (
                      <tr key={l.itemId}>
                        <td className="py-2 px-3 font-mono-num text-slate-500">{idx + 1}</td>
                        <td className="py-2 px-3 font-semibold text-slate-900">
                          {l.itemName}
                          {l.itemCode ? ` (${l.itemCode})` : ''}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num font-semibold">
                          {l.primaryQty} {l.unit}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num text-slate-600">
                          {l.secondaryQty > 0 ? `${l.secondaryQty} ${l.secUnit || ''}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setViewingTransfer(null)}
                className="px-4 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: CONFIRM DELETE TRANSFER / GODOWN                      */}
      {/* ============================================================ */}
      {confirmDeleteTransfer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-sm p-5 space-y-4">
            <div className="text-sm font-bold text-slate-900">Delete Stock Transfer?</div>
            <p className="text-xs text-slate-600">
              This will remove the transfer from{' '}
              <strong>{confirmDeleteTransfer.fromGodown}</strong> to{' '}
              <strong>{confirmDeleteTransfer.toGodown}</strong> and restore item stock balances.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTransfer(null)}
                className="px-3.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteTransfer(confirmDeleteTransfer)}
                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Delete &amp; Restore
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteGodown && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-sm p-5 space-y-4">
            <div className="text-sm font-bold text-slate-900">Delete Godown?</div>
            <p className="text-xs text-slate-600">
              Are you sure you want to remove <strong>{confirmDeleteGodown.name}</strong> from your
              godowns list?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteGodown(null)}
                className="px-3.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteGodown(confirmDeleteGodown)}
                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Delete Godown
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
