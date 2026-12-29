import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Download,
  Edit2,
  FileText,
  Flame,
  FolderTree,
  GripVertical,
  ImagePlus,
  Layers,
  Lock,
  Package,
  Plus,
  Ruler,
  Save,
  Search,
  Sparkles,
  Star,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { BusinessProfile, CategoryRecord, ItemRecord, UnitConversion, UnitRecord } from '../types';
import {
  formatCurrency,
  getBizFirms,
  getDefaultFirm,
  matchesFirmFilter,
  todayStr,
  uid,
} from '../data/store';
import {
  getItemInvoiceLock,
  isEditDeletePasscodeEnabled,
} from '../utils/transactionLocks';
import { PasscodePromptModal } from './PasscodePromptModal';
import { uploadImageWithFallback } from '../services/storageUploadService';
import { RichTextEditor } from './RichTextEditor';
import { isSafeHttpUrl, toUrlHandle } from '../utils/sanitizeHtml';
import { computeItemDiscountedPrice } from '../services/publicStoreService';

interface ItemsModuleProps {
  biz: BusinessProfile;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onNewProductUploaded?: (item: ItemRecord, notifyFollowers: boolean) => void;
}

type ItemsSubTab = 'inventory' | 'category' | 'unit';
type InvFilter = 'all' | 'product' | 'service' | 'low' | 'new_arrival' | 'best_selling' | 'draft';

function emptyItemForm(defaultUnit = ''): Omit<ItemRecord, 'id'> {
  return {
    type: 'product',
    name: '',
    code: '',
    categoryId: '',
    unit: defaultUnit,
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
    stock: 0,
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
    urlHandle: '',
    brand: '',
    weight: '',
    dimensions: '',
  };
}

export const ItemsModule: React.FC<ItemsModuleProps> = ({
  biz,
  onUpdateBiz,
  onNewProductUploaded,
}) => {
  const [subTab, setSubTab] = useState<ItemsSubTab>('inventory');

  // Inventory tab state
  const [invSearch, setInvSearch] = useState('');
  const [invFilter, setInvFilter] = useState<InvFilter>('all');
  const [firmFilter, setFirmFilter] = useState<string>('all');
  const [godownFilter, setGodownFilter] = useState<string>('all');
  const [selectedItemId, setSelectedItemId] = useState<string>(biz.items[0]?.id || '');

  const firms = useMemo(() => getBizFirms(biz), [biz]);
  const godownOptions = useMemo(() => {
    const set = new Set<string>([
      'Main Godown',
      ...(biz.godowns || []),
      ...(biz.godownDetails || []).map((g) => g.name),
    ]);
    biz.items.forEach((it) => {
      if (it.location?.trim()) set.add(it.location.trim());
      if (it.godownStock) {
        Object.keys(it.godownStock).forEach((k) => {
          if (k.trim()) set.add(k.trim());
        });
      }
    });
    return Array.from(set).filter(Boolean);
  }, [biz.godowns, biz.godownDetails, biz.items]);

  // Category tab state
  const [catSearch, setCatSearch] = useState('');
  const [selectedCatId, setSelectedCatId] = useState<string | null>(null);
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({});

  // Unit tab state
  const [unitSearch, setUnitSearch] = useState('');
  const [convSearch, setConvSearch] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);

  // Add/Edit Item Modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemForm, setItemForm] = useState<Omit<ItemRecord, 'id'>>(emptyItemForm());
  const [itemModalTab, setItemModalTab] = useState<'pricing' | 'stock'>('pricing');
  const [notifyFollowersOnCreate, setNotifyFollowersOnCreate] = useState(true);
  const [urlHandleEdited, setUrlHandleEdited] = useState(false);
  const [videoDraftUrl, setVideoDraftUrl] = useState('');
  const [videoUrlError, setVideoUrlError] = useState('');

  // Category Modal state
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catForm, setCatForm] = useState({ name: '', parentId: '', description: '' });

  // Unit Modal state
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [unitForm, setUnitForm] = useState({ name: '', short: '' });
  const [unitAssignTarget, setUnitAssignTarget] = useState<'primary' | 'secondary' | null>(null);

  // Conversion Modal state
  const [convModalOpen, setConvModalOpen] = useState(false);
  const [convForm, setConvForm] = useState({ fromUnit: 'BOX', toUnit: 'PCS', rate: 12 });

  // Stock Adjust Modal
  const [adjModalItem, setAdjModalItem] = useState<ItemRecord | null>(null);
  const [adjMode, setAdjMode] = useState<'add' | 'reduce'>('add');
  const [adjQty, setAdjQty] = useState<number>(0);

  // Item Delete Lock & Passcode States
  const [deleteBlockedInfo, setDeleteBlockedInfo] = useState<{
    item: ItemRecord;
    count: number;
    refs: string[];
  } | null>(null);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<ItemRecord | null>(null);
  const [passcodeChallenge, setPasscodeChallenge] = useState<{
    title: string;
    description: string;
    actionLabel: string;
    run: () => void;
  } | null>(null);
  const [draggedPhotoIdx, setDraggedPhotoIdx] = useState<number | null>(null);
  const [dragOverPhotoIdx, setDragOverPhotoIdx] = useState<number | null>(null);
  const [fileDropActive, setFileDropActive] = useState(false);

  const getCategoryPath = (catId: string): string => {
    if (!catId) return 'Uncategorized';
    const cat = biz.categories.find((c) => c.id === catId);
    if (!cat) return 'Uncategorized';
    if (cat.parentId) {
      const parent = biz.categories.find((c) => c.id === cat.parentId);
      if (parent) return `${parent.name} / ${cat.name}`;
    }
    return cat.name;
  };

  const formatSecondaryQty = (item: ItemRecord): string => {
    if (!item.secUnit || !item.convRate || item.convRate <= 0 || item.type === 'service') return '—';
    const secVal = item.stock * item.convRate;
    return `${Number(secVal.toFixed(2))} ${item.secUnit}`;
  };

  // Filtered inventory items
  const filteredItems = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return biz.items.filter((it) => {
      if (!matchesFirmFilter(it, firmFilter, firms)) return false;
      if (godownFilter !== 'all') {
        const targetG = godownFilter.trim().toLowerCase();
        const loc = (it.location || 'Main Godown').trim().toLowerCase();
        const hasGodownStock = it.godownStock
          ? Object.entries(it.godownStock).some(
              ([k, qty]) => k.trim().toLowerCase() === targetG && Number(qty) > 0
            )
          : false;
        if (loc !== targetG && !hasGodownStock) return false;
      }
      if (invFilter === 'product' && it.type !== 'product') return false;
      if (invFilter === 'service' && it.type !== 'service') return false;
      if (invFilter === 'low' && !(it.type === 'product' && it.stock <= it.minStock)) return false;
      if (invFilter === 'new_arrival' && !it.isNewArrival) return false;
      if (invFilter === 'best_selling' && !it.isBestSelling) return false;
      if (invFilter === 'draft' && !it.isDraft) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.code.toLowerCase().includes(q) ||
        getCategoryPath(it.categoryId).toLowerCase().includes(q)
      );
    });
  }, [biz.items, biz.categories, invSearch, invFilter, firmFilter, godownFilter, firms]);

  const activeItem =
    biz.items.find((i) => i.id === selectedItemId) || filteredItems[0] || biz.items[0] || null;

  const activeItemTransactions = useMemo(() => {
    if (!activeItem) return [];
    const list: {
      id: string;
      date: string;
      refNo: string;
      type: 'Sale' | 'Purchase';
      partyName: string;
      qty: number;
      unit: string;
      rate: number;
      total: number;
    }[] = [];

    for (const inv of [...biz.invoices].reverse()) {
      for (const line of inv.lines) {
        if (line.itemId === activeItem.id || line.name.toLowerCase() === activeItem.name.toLowerCase()) {
          list.push({
            id: `${inv.id}-${line.name}`,
            date: inv.date,
            refNo: inv.invNo,
            type: inv.type === 'sale' ? 'Sale' : 'Purchase',
            partyName: inv.partyName,
            qty: line.qty,
            unit: line.unit || activeItem.unit,
            rate: line.price,
            total: line.total,
          });
        }
      }
    }
    return list;
  }, [activeItem, biz.invoices]);

  // --- ITEM CRUD ---
  const openAddItem = () => {
    const defFirm = getDefaultFirm(biz);
    setEditingItemId(null);
    setItemForm({
      ...emptyItemForm(biz.units[0]?.short || 'PCS'),
      firmId: firmFilter !== 'all' ? firmFilter : defFirm.id,
      firmName:
        firmFilter !== 'all'
          ? firms.find((f) => f.id === firmFilter)?.name || defFirm.name
          : defFirm.name,
    });
    setItemModalTab('pricing');
    setUrlHandleEdited(false);
    setVideoDraftUrl('');
    setVideoUrlError('');
    setItemModalOpen(true);
  };

  const openEditItem = (item: ItemRecord) => {
    setEditingItemId(item.id);
    const { id: _id, ...rest } = item;
    const mergedImages = Array.isArray(rest.images) && rest.images.length > 0
      ? rest.images
      : rest.image
      ? [rest.image]
      : [];
    setItemForm({
      ...emptyItemForm(item.unit),
      ...rest,
      wholesaleBreaks: rest.wholesaleBreaks || [],
      purchaseTaxMode: rest.purchaseTaxMode || 'without',
      itemTaxRate: rest.itemTaxRate ?? 0,
      openingPricePerUnit: rest.openingPricePerUnit ?? rest.buyPrice ?? 0,
      asOfDate: rest.asOfDate || todayStr(),
      mfgDate: rest.mfgDate || '',
      description: rest.description || '',
      images: mergedImages,
      image: mergedImages[0] || rest.image || '',
      videos: Array.isArray(rest.videos) ? rest.videos : [],
      shortDescription: rest.shortDescription || '',
      longDescription: rest.longDescription || rest.description || '',
      isNewArrival: Boolean(rest.isNewArrival),
      isBestSelling: Boolean(rest.isBestSelling),
      isDraft: Boolean(rest.isDraft),
      urlHandle: rest.urlHandle || toUrlHandle(rest.name || ''),
      brand: rest.brand || '',
      weight: rest.weight || '',
      dimensions: rest.dimensions || '',
      showDescriptionOnOnlineStore:
        typeof rest.showDescriptionOnOnlineStore === 'boolean'
          ? rest.showDescriptionOnOnlineStore
          : Boolean(rest.description || rest.shortDescription || rest.longDescription),
      showDiscountOnOnlineStore: Boolean(rest.showDiscountOnOnlineStore),
    });
    setUrlHandleEdited(Boolean(rest.urlHandle));
    setVideoDraftUrl('');
    setVideoUrlError('');
    setItemModalTab('pricing');
    setItemModalOpen(true);
  };

  const handleAssignCode = () => {
    const prefix = itemForm.type === 'service' ? 'SRV-' : 'ITM-';
    const nextNum = 101 + biz.items.length + Math.floor(Math.random() * 80);
    setItemForm((prev) => ({ ...prev, code: `${prefix}${nextNum}` }));
  };

  const processImageFiles = (files: File[]) => {
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;
    const currentCount = (itemForm.images || (itemForm.image ? [itemForm.image] : [])).length;
    const allowed = imageFiles.slice(0, Math.max(0, 8 - currentCount));
    if (allowed.length === 0) return;
    const storeFolder = biz.onlineStore?.slug || biz.id || 'mybusiness';
    void Promise.all(
      allowed.map((file) => uploadImageWithFallback(file, 'products', storeFolder, 115000, 1080))
    ).then((results) => {
      const clean = results.map((r) => r.url).filter((u): u is string => Boolean(u));
      if (clean.length === 0) return;
      setItemForm((prev) => {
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
    const files = Array.from(e.target.files || []);
    processImageFiles(files);
    e.target.value = '';
  };

  const reorderGalleryImage = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    setItemForm((prev) => {
      const list = [...(prev.images || [])];
      if (fromIndex >= list.length || toIndex >= list.length) return prev;
      const [moved] = list.splice(fromIndex, 1);
      list.splice(toIndex, 0, moved);
      return { ...prev, images: list, image: list[0] || '' };
    });
  };

  const moveGalleryImage = (index: number, direction: -1 | 1) => {
    setItemForm((prev) => {
      const list = [...(prev.images || [])];
      const target = index + direction;
      if (target < 0 || target >= list.length) return prev;
      [list[index], list[target]] = [list[target], list[index]];
      return { ...prev, images: list, image: list[0] || '' };
    });
  };

  const setGalleryMainImage = (index: number) => {
    setItemForm((prev) => {
      const list = [...(prev.images || [])];
      if (index <= 0 || index >= list.length) return prev;
      const [picked] = list.splice(index, 1);
      list.unshift(picked);
      return { ...prev, images: list, image: list[0] || '' };
    });
  };

  const removeGalleryImage = (index: number) => {
    setItemForm((prev) => {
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
    setItemForm((prev) => {
      const existing = Array.isArray(prev.videos) ? prev.videos : [];
      if (existing.length >= 4 || existing.includes(trimmed)) return prev;
      return { ...prev, videos: [...existing, trimmed] };
    });
    setVideoDraftUrl('');
    setVideoUrlError('');
  };

  const saveItem = (keepOpen: boolean) => {
    if (!itemForm.name.trim()) return;
    const buyVal = Number(itemForm.buyPrice) || Number(itemForm.openingPricePerUnit) || 0;
    const cleanedImages = (
      Array.isArray(itemForm.images) && itemForm.images.length > 0
        ? itemForm.images
        : itemForm.image
        ? [itemForm.image]
        : []
    )
      .filter(Boolean)
      .slice(0, 8);
    const cleanedVideos = (itemForm.videos || [])
      .map((v) => v.trim())
      .filter((v) => /^https:\/\//i.test(v))
      .slice(0, 4);
    const plainFallback = (itemForm.shortDescription || itemForm.longDescription || itemForm.description || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 500);
    const finalIsDraft = Boolean(itemForm.isDraft);

    const finalItem: ItemRecord = {
      ...itemForm,
      id: editingItemId || uid(),
      name: itemForm.name.trim(),
      code: itemForm.code.trim() || `ITM-${101 + biz.items.length}`,
      unit: itemForm.unit || biz.units[0]?.short || 'PCS',
      convRate: Number(itemForm.convRate) || 1,
      buyPrice: buyVal,
      purchaseTaxMode: itemForm.purchaseTaxMode || 'without',
      sellPrice: Number(itemForm.sellPrice) || 0,
      mrp: Number(itemForm.mrp) || 0,
      itemTaxRate: Number(itemForm.itemTaxRate) || 0,
      discVal: Number(itemForm.discVal) || 0,
      wholesaleBreaks: (itemForm.wholesaleBreaks || []).filter((wb) => wb.minQty > 0 || wb.price > 0),
      stock: itemForm.type === 'service' ? 0 : Number(itemForm.stock) || 0,
      storeInStock: itemForm.type === 'service' || (Number(itemForm.stock) || 0) > 0,
      storeInStockManual: false,
      storeVisible: !finalIsDraft && itemForm.storeVisible !== false,
      openingPricePerUnit: Number(itemForm.openingPricePerUnit) || buyVal,
      asOfDate: itemForm.asOfDate || todayStr(),
      mfgDate: itemForm.mfgDate || '',
      minStock: itemForm.type === 'service' ? 0 : Number(itemForm.minStock) || 0,
      firmId: itemForm.firmId || getDefaultFirm(biz).id,
      firmName:
        firms.find((f) => f.id === (itemForm.firmId || getDefaultFirm(biz).id))?.name ||
        itemForm.firmName ||
        getDefaultFirm(biz).name,
      image: cleanedImages[0] || '',
      images: cleanedImages,
      videos: cleanedVideos,
      description: (itemForm.description || plainFallback).trim().slice(0, 500),
      shortDescription: (itemForm.shortDescription || '').trim().slice(0, 1500),
      longDescription: (itemForm.longDescription || '').trim().slice(0, 8000),
      isNewArrival: Boolean(itemForm.isNewArrival),
      isBestSelling: Boolean(itemForm.isBestSelling),
      isDraft: finalIsDraft,
      urlHandle: toUrlHandle(itemForm.urlHandle || itemForm.name),
      brand: (itemForm.brand || '').trim().slice(0, 80),
      weight: (itemForm.weight || '').trim().slice(0, 60),
      dimensions: (itemForm.dimensions || '').trim().slice(0, 80),
      showDescriptionOnOnlineStore: Boolean(itemForm.showDescriptionOnOnlineStore),
      showDiscountOnOnlineStore: Boolean(itemForm.showDiscountOnOnlineStore),
    };

    onUpdateBiz((b) => {
      const exists = b.items.some((x) => x.id === finalItem.id);
      return {
        ...b,
        items: exists
          ? b.items.map((x) => (x.id === finalItem.id ? finalItem : x))
          : [...b.items, finalItem],
      };
    });

    if (!editingItemId && finalItem.type === 'product' && !finalItem.isDraft && finalItem.storeVisible !== false) {
      onNewProductUploaded?.(finalItem, notifyFollowersOnCreate);
    }

    setSelectedItemId(finalItem.id);
    if (keepOpen) {
      setEditingItemId(null);
      setItemForm(emptyItemForm(biz.units[0]?.short || 'PCS'));
      setUrlHandleEdited(false);
      setVideoDraftUrl('');
      setVideoUrlError('');
      setItemModalTab('pricing');
      setNotifyFollowersOnCreate(true);
    } else {
      setItemModalOpen(false);
    }
  };

  const requestDeleteItem = (item: ItemRecord) => {
    const lock = getItemInvoiceLock(biz, item.id, item.name);
    if (lock.locked) {
      setDeleteBlockedInfo({ item, count: lock.count, refs: lock.refs });
      return;
    }
    if (isEditDeletePasscodeEnabled(biz)) {
      setPasscodeChallenge({
        title: 'Passcode Required to Delete Item',
        description: `Enter your Edit / Delete passcode to delete "${item.name}".`,
        actionLabel: 'Verify & Delete',
        run: () => setConfirmDeleteItem(item),
      });
      return;
    }
    setConfirmDeleteItem(item);
  };

  const executeDeleteItem = (id: string) => {
    const target = biz.items.find((x) => x.id === id);
    if (target && getItemInvoiceLock(biz, target.id, target.name).locked) {
      const lock = getItemInvoiceLock(biz, target.id, target.name);
      setConfirmDeleteItem(null);
      setDeleteBlockedInfo({ item: target, count: lock.count, refs: lock.refs });
      return;
    }
    onUpdateBiz((b) => ({ ...b, items: b.items.filter((x) => x.id !== id) }));
    if (selectedItemId === id) setSelectedItemId('');
    setConfirmDeleteItem(null);
  };

  const applyStockAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjModalItem || adjQty <= 0) return;
    onUpdateBiz((b) => ({
      ...b,
      items: b.items.map((x) => {
        if (x.id !== adjModalItem.id) return x;
        const nextStock = adjMode === 'add' ? x.stock + adjQty : Math.max(0, x.stock - adjQty);
        return {
          ...x,
          stock: nextStock,
          storeInStock: x.type === 'service' || nextStock > 0,
          storeInStockManual: false,
        };
      }),
    }));
    setAdjModalItem(null);
    setAdjQty(0);
  };

  const exportItemHistoryCSV = () => {
    if (!activeItem) return;
    const rows = ['Date,Ref,Type,Party,Qty,Unit,Rate,Total'];
    activeItemTransactions.forEach((tx) => {
      rows.push(
        `"${tx.date}","${tx.refNo}","${tx.type}","${tx.partyName.replace(/"/g, '""')}",${tx.qty},"${tx.unit}",${tx.rate},${tx.total}`
      );
    });
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${activeItem.name.replace(/\s+/g, '_')}_History_${todayStr()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // --- CATEGORY CRUD ---
  const parentCategories = useMemo(
    () =>
      biz.categories.filter(
        (c) => !c.parentId && c.name.toLowerCase().includes(catSearch.trim().toLowerCase())
      ),
    [biz.categories, catSearch]
  );

  const getChildCategories = (parentId: string) =>
    biz.categories.filter(
      (c) => c.parentId === parentId && c.name.toLowerCase().includes(catSearch.trim().toLowerCase())
    );

  const getCategoryItemCount = (catId: string): number => {
    if (catId === '__uncategorized__') {
      return biz.items.filter((i) => !i.categoryId).length;
    }
    const childIds = biz.categories.filter((c) => c.parentId === catId).map((c) => c.id);
    return biz.items.filter((i) => i.categoryId === catId || childIds.includes(i.categoryId)).length;
  };

  const selectedCategoryItems = useMemo(() => {
    if (!selectedCatId) return [];
    if (selectedCatId === '__uncategorized__') {
      return biz.items.filter((i) => !i.categoryId);
    }
    const childIds = biz.categories.filter((c) => c.parentId === selectedCatId).map((c) => c.id);
    return biz.items.filter(
      (i) => i.categoryId === selectedCatId || childIds.includes(i.categoryId)
    );
  }, [selectedCatId, biz.items, biz.categories]);

  const openAddCategory = (defaultParent = '') => {
    setEditingCatId(null);
    setCatForm({ name: '', parentId: defaultParent, description: '' });
    setCatModalOpen(true);
  };

  const openEditCategory = (cat: CategoryRecord) => {
    setEditingCatId(cat.id);
    setCatForm({ name: cat.name, parentId: cat.parentId, description: cat.description });
    setCatModalOpen(true);
  };

  const saveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!catForm.name.trim()) return;
    const rec: CategoryRecord = {
      id: editingCatId || uid(),
      name: catForm.name.trim(),
      parentId: catForm.parentId,
      description: catForm.description.trim(),
    };
    onUpdateBiz((b) => ({
      ...b,
      categories: editingCatId
        ? b.categories.map((c) => (c.id === rec.id ? rec : c))
        : [...b.categories, rec],
    }));
    if (itemModalOpen) {
      setItemForm((prev) => ({ ...prev, categoryId: rec.id }));
    } else {
      setSelectedCatId(rec.id);
    }
    setCatModalOpen(false);
  };

  const deleteCategory = (id: string) => {
    if (!window.confirm('Delete this category? Items will move to Uncategorized.')) return;
    onUpdateBiz((b) => ({
      ...b,
      categories: b.categories.filter((c) => c.id !== id && c.parentId !== id),
      items: b.items.map((it) => (it.categoryId === id ? { ...it, categoryId: '' } : it)),
    }));
    if (selectedCatId === id) setSelectedCatId(null);
  };

  // --- UNIT & CONVERSION CRUD ---
  const filteredUnits = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    return biz.units.filter(
      (u) => !q || u.name.toLowerCase().includes(q) || u.short.toLowerCase().includes(q)
    );
  }, [biz.units, unitSearch]);

  const filteredConversions = useMemo(() => {
    const q = convSearch.trim().toLowerCase();
    return biz.conversions.filter(
      (cv) =>
        !q || cv.fromUnit.toLowerCase().includes(q) || cv.toUnit.toLowerCase().includes(q)
    );
  }, [biz.conversions, convSearch]);

  const selectedUnitObj = biz.units.find((u) => u.id === selectedUnitId) || null;
  const itemsUsingSelectedUnit = selectedUnitObj
    ? biz.items.filter(
        (i) => i.unit === selectedUnitObj.short || i.secUnit === selectedUnitObj.short
      )
    : [];

  const openAddUnit = (assignTo: 'primary' | 'secondary' | null = null) => {
    setEditingUnitId(null);
    setUnitForm({ name: '', short: '' });
    setUnitAssignTarget(assignTo);
    setUnitModalOpen(true);
  };

  const openEditUnit = (u: UnitRecord) => {
    setEditingUnitId(u.id);
    setUnitForm({ name: u.name, short: u.short });
    setUnitAssignTarget(null);
    setUnitModalOpen(true);
  };

  const saveUnit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitForm.name.trim() || !unitForm.short.trim()) return;
    const rec: UnitRecord = {
      id: editingUnitId || uid(),
      name: unitForm.name.trim().toUpperCase(),
      short: unitForm.short.trim().toUpperCase(),
    };
    onUpdateBiz((b) => ({
      ...b,
      units: editingUnitId ? b.units.map((u) => (u.id === rec.id ? rec : u)) : [...b.units, rec],
    }));
    if (unitAssignTarget === 'primary') {
      setItemForm((p) => ({ ...p, unit: rec.short }));
    } else if (unitAssignTarget === 'secondary') {
      setItemForm((p) => ({ ...p, secUnit: rec.short }));
    } else {
      setSelectedUnitId(rec.id);
    }
    setUnitAssignTarget(null);
    setUnitModalOpen(false);
  };

  const deleteUnit = (id: string) => {
    if (!window.confirm('Delete this unit?')) return;
    onUpdateBiz((b) => ({ ...b, units: b.units.filter((u) => u.id !== id) }));
    if (selectedUnitId === id) setSelectedUnitId(null);
  };

  const saveConversion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!convForm.fromUnit || !convForm.toUnit || convForm.rate <= 0) return;
    const rec: UnitConversion = {
      id: uid(),
      fromUnit: convForm.fromUnit,
      toUnit: convForm.toUnit,
      rate: Number(convForm.rate),
    };
    onUpdateBiz((b) => ({ ...b, conversions: [...b.conversions, rec] }));
    setConvModalOpen(false);
  };

  const deleteConversion = (id: string) => {
    onUpdateBiz((b) => ({ ...b, conversions: b.conversions.filter((c) => c.id !== id) }));
  };

  return (
    <div className="space-y-3">
      {/* Top 3-Tab Switcher (INVENTORY | CATEGORY | UNIT) */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-3 overflow-hidden">
        {(
          [
            { id: 'inventory', label: 'Inventory' },
            { id: 'category', label: 'Category' },
            { id: 'unit', label: 'Unit' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`py-3 text-xs font-bold uppercase tracking-wide border-b-2 transition-colors cursor-pointer ${
              subTab === tab.id
                ? 'text-indigo-700 border-indigo-600 bg-indigo-50/40'
                : 'text-slate-500 border-transparent hover:text-slate-800 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: INVENTORY */}
      {subTab === 'inventory' && (
        <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-3.5 items-stretch min-h-[560px]">
          {/* Left Panel: Items Directory */}
          <div className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
            <div className="p-3 border-b border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={invSearch}
                    onChange={(e) => setInvSearch(e.target.value)}
                    placeholder="Search items..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={openAddItem}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Item
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={firmFilter}
                  onChange={(e) => setFirmFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  <option value="all">All Firms</option>
                  {firms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <select
                  value={godownFilter}
                  onChange={(e) => setGodownFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  <option value="all">All Godowns</option>
                  {godownOptions.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Filter Segmented Bar */}
            <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/70 flex items-center gap-1 overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'product', label: 'Products' },
                  { id: 'service', label: 'Services' },
                  { id: 'new_arrival', label: 'New Arrival' },
                  { id: 'best_selling', label: 'Best Selling' },
                  { id: 'draft', label: 'Draft' },
                  { id: 'low', label: 'Low Stock' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setInvFilter(f.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                    invFilter === f.id
                      ? 'bg-white text-slate-900 border border-slate-200 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Items List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[520px]">
              {filteredItems.length === 0 ? (
                <div className="py-16 px-4 text-center text-xs text-slate-400">
                  <Package className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                  <p>No items match your search.</p>
                </div>
              ) : (
                filteredItems.map((item) => {
                  const isSelected = activeItem?.id === item.id;
                  const isLow = item.type === 'product' && item.stock <= item.minStock;
                  const itemLocked = getItemInvoiceLock(biz, item.id, item.name).locked;
                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedItemId(item.id)}
                      className={`px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isSelected ? 'bg-indigo-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {item.name}
                          </span>
                          {itemLocked && (
                            <span
                              title="Locked: Used in invoice(s)"
                              className="inline-flex items-center text-amber-600 shrink-0"
                            >
                              <Lock className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {item.type === 'service' ? 'Service' : 'Product'} · {getCategoryPath(item.categoryId)}
                        </div>
                        {(item.isNewArrival || item.isBestSelling || item.isDraft) && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {item.isNewArrival && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold uppercase tracking-wide">
                                New Arrival
                              </span>
                            )}
                            {item.isBestSelling && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[9px] font-bold uppercase tracking-wide">
                                Best Selling
                              </span>
                            )}
                            {item.isDraft && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-300 text-[9px] font-bold uppercase tracking-wide">
                                Draft
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        {item.type === 'service' ? (
                          <span className="text-[11px] font-semibold text-indigo-600 font-mono-num">
                            {formatCurrency(biz.currency, item.sellPrice)}
                          </span>
                        ) : (
                          <>
                            <div
                              className={`text-xs font-bold font-mono-num ${
                                isLow ? 'text-red-600' : 'text-emerald-700'
                              }`}
                            >
                              {item.stock} {item.unit}
                            </div>
                            {item.secUnit && (
                              <div className="text-[10px] text-slate-400 font-mono-num">
                                {formatSecondaryQty(item)}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Panel: Selected Item Details & Transaction History */}
          <div className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
            {!activeItem ? (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-400">
                <Package className="w-10 h-10 mb-2 text-slate-300" />
                <p className="text-sm font-semibold text-slate-600">No item selected</p>
                <p className="text-xs mt-1">Select an item on the left or add a new product/service.</p>
                <button
                  type="button"
                  onClick={openAddItem}
                  className="mt-4 px-4 py-2 bg-indigo-600 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  + Add First Item
                </button>
              </div>
            ) : (
              <>
                {/* Item Header */}
                <div className="p-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    {activeItem.image ? (
                      <img
                        src={activeItem.image}
                        alt={activeItem.name}
                        className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                        <Package className="w-5 h-5" />
                      </div>
                    )}
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-bold text-slate-900">{activeItem.name}</h3>
                        <span className="text-xs text-slate-500 font-mono-num">{activeItem.code}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {activeItem.type === 'service' ? 'Service' : 'Product'} ·{' '}
                        {getCategoryPath(activeItem.categoryId)}
                        {activeItem.location ? ` · ${activeItem.location}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {activeItem.type === 'product' && (
                      <button
                        type="button"
                        onClick={() => {
                          setAdjModalItem(activeItem);
                          setAdjMode('add');
                          setAdjQty(1);
                        }}
                        className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Adjust Stock
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditDeletePasscodeEnabled(biz)) {
                          setPasscodeChallenge({
                            title: 'Passcode Required to Edit Item',
                            description: `Enter your Edit / Delete passcode to edit "${activeItem.name}".`,
                            actionLabel: 'Unlock & Edit',
                            run: () => openEditItem(activeItem),
                          });
                        } else {
                          openEditItem(activeItem);
                        }
                      }}
                      className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Edit
                    </button>
                    {(() => {
                      const activeLock = getItemInvoiceLock(biz, activeItem.id, activeItem.name);
                      if (activeLock.locked) {
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteBlockedInfo({
                                item: activeItem,
                                count: activeLock.count,
                                refs: activeLock.refs,
                              })
                            }
                            className="px-2.5 py-1.5 border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            title={`Locked: Used in ${activeLock.count} invoice(s)`}
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>Locked ({activeLock.count})</span>
                          </button>
                        );
                      }
                      return (
                        <button
                          type="button"
                          onClick={() => requestDeleteItem(activeItem)}
                          className="p-1.5 border border-red-200 hover:bg-red-50 text-red-600 rounded-lg cursor-pointer"
                          title="Delete Item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      );
                    })()}
                  </div>
                </div>

                {/* Summary Metrics Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 border-b border-slate-200 bg-slate-50/50">
                  <div className="p-3">
                    <div className="text-[11px] text-slate-500 font-medium">Sale Price</div>
                    <div className="text-sm font-bold text-slate-900 font-mono-num mt-0.5">
                      {formatCurrency(biz.currency, activeItem.sellPrice)}
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="text-[11px] text-slate-500 font-medium">Purchase Price</div>
                    <div className="text-sm font-bold text-slate-900 font-mono-num mt-0.5">
                      {formatCurrency(biz.currency, activeItem.buyPrice)}
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="text-[11px] text-slate-500 font-medium">Current Stock</div>
                    <div
                      className={`text-sm font-bold font-mono-num mt-0.5 ${
                        activeItem.type === 'product' && activeItem.stock <= activeItem.minStock
                          ? 'text-red-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      {activeItem.type === 'service'
                        ? 'N/A (Service)'
                        : `${activeItem.stock} ${activeItem.unit}`}
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="text-[11px] text-slate-500 font-medium">Stock Value</div>
                    <div className="text-sm font-bold text-indigo-700 font-mono-num mt-0.5">
                      {activeItem.type === 'service'
                        ? '—'
                        : formatCurrency(biz.currency, activeItem.stock * activeItem.buyPrice)}
                    </div>
                  </div>
                </div>

                {/* Transactions Header */}
                <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                    Transaction History
                  </h4>
                  <button
                    type="button"
                    onClick={exportItemHistoryCSV}
                    className="px-2.5 py-1 border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Export
                  </button>
                </div>

                {/* Transactions Table */}
                <div className="flex-1 overflow-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2.5 px-3 text-left font-semibold">Date</th>
                        <th className="py-2.5 px-3 text-left font-semibold">Ref #</th>
                        <th className="py-2.5 px-3 text-left font-semibold">Type</th>
                        <th className="py-2.5 px-3 text-left font-semibold">Party</th>
                        <th className="py-2.5 px-3 text-right font-semibold">Qty</th>
                        <th className="py-2.5 px-3 text-right font-semibold">Rate</th>
                        <th className="py-2.5 px-3 text-right font-semibold">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeItemTransactions.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-slate-400">
                            No transactions recorded for this item yet.
                          </td>
                        </tr>
                      ) : (
                        activeItemTransactions.map((tx) => (
                          <tr key={tx.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 font-mono-num text-slate-600">{tx.date}</td>
                            <td className="py-2.5 px-3 font-mono-num font-semibold text-slate-800">
                              {tx.refNo}
                            </td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`font-semibold ${
                                  tx.type === 'Sale' ? 'text-emerald-700' : 'text-blue-700'
                                }`}
                              >
                                {tx.type}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-700">{tx.partyName}</td>
                            <td className="py-2.5 px-3 text-right font-mono-num">
                              {tx.qty} {tx.unit}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num">
                              {formatCurrency(biz.currency, tx.rate)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                              {formatCurrency(biz.currency, tx.total)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CATEGORY */}
      {subTab === 'category' && (
        <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-3.5 items-stretch min-h-[560px]">
          {/* Left Panel: Categories Directory */}
          <div className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
            <div className="p-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-xs text-slate-800">
                <FolderTree className="w-4 h-4 text-indigo-600" />
                <span>Categories Directory</span>
              </div>
              <button
                type="button"
                onClick={() => openAddCategory('')}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Category
              </button>
            </div>
            <div className="p-2.5 border-b border-slate-100">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={catSearch}
                  onChange={(e) => setCatSearch(e.target.value)}
                  placeholder="Search categories..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {/* Uncategorized */}
              <div
                onClick={() => setSelectedCatId('__uncategorized__')}
                className={`px-3 py-2.5 flex items-center justify-between cursor-pointer ${
                  selectedCatId === '__uncategorized__' ? 'bg-indigo-50' : 'hover:bg-slate-50'
                }`}
              >
                <span className="text-xs font-semibold text-slate-600">Items not in any Category</span>
                <span className="text-xs font-mono-num text-slate-500">
                  {getCategoryItemCount('__uncategorized__')}
                </span>
              </div>

              {/* Tree */}
              {parentCategories.map((cat) => {
                const children = getChildCategories(cat.id);
                const isExpanded = expandedCats[cat.id] ?? true;
                return (
                  <div key={cat.id}>
                    <div
                      onClick={() => setSelectedCatId(cat.id)}
                      className={`px-3 py-2.5 flex items-center justify-between cursor-pointer ${
                        selectedCatId === cat.id ? 'bg-indigo-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {children.length > 0 ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedCats((p) => ({ ...p, [cat.id]: !isExpanded }));
                            }}
                            className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                          </button>
                        ) : (
                          <span className="w-4" />
                        )}
                        <span className="text-xs font-bold text-slate-800 truncate">{cat.name}</span>
                      </div>
                      <span className="text-xs font-mono-num font-semibold text-slate-600">
                        {getCategoryItemCount(cat.id)}
                      </span>
                    </div>
                    {isExpanded &&
                      children.map((sub) => (
                        <div
                          key={sub.id}
                          onClick={() => setSelectedCatId(sub.id)}
                          className={`pl-8 pr-3 py-2 flex items-center justify-between cursor-pointer border-t border-slate-50 ${
                            selectedCatId === sub.id ? 'bg-indigo-50' : 'bg-slate-50/40 hover:bg-slate-50'
                          }`}
                        >
                          <span className="text-xs font-medium text-slate-700 truncate">{sub.name}</span>
                          <span className="text-xs font-mono-num text-slate-500">
                            {getCategoryItemCount(sub.id)}
                          </span>
                        </div>
                      ))}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Category Items */}
          <div className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
            {!selectedCatId ? (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-400">
                <Layers className="w-10 h-10 mb-2 text-slate-300" />
                <p className="text-sm font-semibold text-slate-600">
                  Select a category from the left panel to view items
                </p>
              </div>
            ) : (
              <>
                <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {selectedCatId === '__uncategorized__'
                        ? 'Items not in any Category'
                        : getCategoryPath(selectedCatId)}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                      {selectedCategoryItems.length} items
                    </p>
                  </div>
                  {selectedCatId !== '__uncategorized__' && (
                    <div className="flex items-center gap-2">
                      {(() => {
                        const catObj = biz.categories.find((c) => c.id === selectedCatId);
                        if (!catObj) return null;
                        return (
                          <>
                            {!catObj.parentId && (
                              <button
                                type="button"
                                onClick={() => openAddCategory(catObj.id)}
                                className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 text-xs font-semibold rounded-lg cursor-pointer"
                              >
                                + Sub-category
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditCategory(catObj)}
                              className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteCategory(catObj.id)}
                              className="p-1.5 border border-red-200 hover:bg-red-50 text-red-600 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>

                <div className="flex-1 overflow-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2.5 px-4 text-left font-semibold">Name</th>
                        <th className="py-2.5 px-4 text-right font-semibold">Primary Qty</th>
                        <th className="py-2.5 px-4 text-right font-semibold">Secondary Qty</th>
                        <th className="py-2.5 px-4 text-right font-semibold">Stock Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedCategoryItems.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-12 text-center text-slate-400">
                            No items in this category yet.
                          </td>
                        </tr>
                      ) : (
                        selectedCategoryItems.map((it) => (
                          <tr key={it.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-4 font-semibold text-slate-800">{it.name}</td>
                            <td className="py-2.5 px-4 text-right font-mono-num">
                              {it.type === 'service' ? 'Service' : `${it.stock} ${it.unit}`}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono-num text-slate-500">
                              {formatSecondaryQty(it)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-slate-900">
                              {it.type === 'service'
                                ? '—'
                                : formatCurrency(biz.currency, it.stock * it.buyPrice)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: UNIT */}
      {subTab === 'unit' && (
        <div className="space-y-3.5">
          {/* Unit KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500 font-medium">Total Units</div>
              <div className="text-xl font-bold text-slate-900 font-mono-num mt-1">{biz.units.length}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500 font-medium">Unit Conversions</div>
              <div className="text-xl font-bold text-indigo-700 font-mono-num mt-1">
                {biz.conversions.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500 font-medium">Items With Secondary Units</div>
              <div className="text-xl font-bold text-emerald-700 font-mono-num mt-1">
                {biz.items.filter((i) => i.secUnit).length}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-3.5 items-stretch min-h-[480px]">
            {/* Left Panel: Units Directory */}
            <div className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
              <div className="p-3 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-xs text-slate-800">
                  <Ruler className="w-4 h-4 text-indigo-600" />
                  <span>Units Directory</span>
                </div>
                <button
                  type="button"
                  onClick={() => openAddUnit(null)}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Unit
                </button>
              </div>
              <div className="p-2.5 border-b border-slate-100">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={unitSearch}
                    onChange={(e) => setUnitSearch(e.target.value)}
                    placeholder="Search units..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2 px-3 text-left font-semibold">Unit Name</th>
                      <th className="py-2 px-3 text-left font-semibold">Short</th>
                      <th className="py-2 px-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredUnits.map((u) => (
                      <tr
                        key={u.id}
                        onClick={() => setSelectedUnitId(u.id)}
                        className={`cursor-pointer ${
                          selectedUnitId === u.id ? 'bg-indigo-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 px-3 font-semibold text-slate-800">{u.name}</td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-600">{u.short}</td>
                        <td className="py-2.5 px-3 text-right space-x-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditUnit(u);
                            }}
                            className="p-1 text-slate-500 hover:text-indigo-600 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5 inline" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteUnit(u.id);
                            }}
                            className="p-1 text-slate-500 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 inline" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right Panel: Unit Details + Unit Conversions */}
            <div className="space-y-3.5">
              {/* Unit Details Card */}
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide mb-2">
                  Unit Details
                </h4>
                {!selectedUnitObj ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    Select a unit from the left directory to view items using it.
                  </p>
                ) : (
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {selectedUnitObj.name} ({selectedUnitObj.short})
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 mb-2.5">
                      Used by {itemsUsingSelectedUnit.length} item(s)
                    </p>
                    {itemsUsingSelectedUnit.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 text-xs text-slate-700">
                        {itemsUsingSelectedUnit.map((i) => (
                          <span
                            key={i.id}
                            className="px-2 py-1 bg-slate-100 rounded border border-slate-200"
                          >
                            {i.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Unit Conversions Card */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-xs text-slate-800">
                    <ArrowRightLeft className="w-4 h-4 text-indigo-600" />
                    <span>Unit Conversions</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={convSearch}
                      onChange={(e) => setConvSearch(e.target.value)}
                      placeholder="Filter conversions..."
                      className="px-2.5 py-1 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setConvForm({
                          fromUnit: biz.units[0]?.short || 'BOX',
                          toUnit: biz.units[1]?.short || 'PCS',
                          rate: 12,
                        });
                        setConvModalOpen(true);
                      }}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Conversion
                    </button>
                  </div>
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-4 text-left font-semibold">Conversion Rule</th>
                      <th className="py-2.5 px-4 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredConversions.length === 0 ? (
                      <tr>
                        <td colSpan={2} className="py-8 text-center text-slate-400">
                          No conversion rules defined.
                        </td>
                      </tr>
                    ) : (
                      filteredConversions.map((cv) => (
                        <tr key={cv.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-mono-num font-semibold text-slate-800">
                            1 {cv.fromUnit} = {cv.rate} {cv.toUnit}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => deleteConversion(cv.id)}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 inline" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT ITEM MODAL (EXACT MATCH TO SCREENSHOTS 1, 2, 3) */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header: Add [Product (switch) Service] + Firm/Branch Top Center */}
            <div className="px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-4">
                <h3 className="text-base font-bold text-slate-900">
                  {editingItemId ? 'Edit' : 'Add'}
                </h3>
                <div className="flex items-center gap-2.5 text-xs font-semibold">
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
                    aria-label="Toggle Product or Service"
                    onClick={() =>
                      setItemForm((p) => ({
                        ...p,
                        type: p.type === 'product' ? 'service' : 'product',
                      }))
                    }
                    className={`w-10 h-5 rounded-full p-0.5 transition-colors cursor-pointer flex items-center ${
                      itemForm.type === 'service' ? 'bg-indigo-600 justify-end' : 'bg-indigo-600 justify-start'
                    }`}
                  >
                    <span className="w-4 h-4 rounded-full bg-white shadow-xs block" />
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

              <div className="flex items-center gap-2 mx-auto">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap">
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
                onClick={() => setItemModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              {/* Row 1: Item Name, URL Handle, Brand, Badges & Store Status */}
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Item Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={itemForm.name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setItemForm((p) => ({
                        ...p,
                        name: nextName,
                        urlHandle: urlHandleEdited ? p.urlHandle : toUrlHandle(nextName),
                      }));
                    }}
                    placeholder="Enter item name"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {/* Storefront Merchandising Toggles */}
                <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <button
                    type="button"
                    onClick={() =>
                      setItemForm((p) => ({ ...p, isNewArrival: !p.isNewArrival }))
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                      itemForm.isNewArrival
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Mark as New Arrival
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setItemForm((p) => ({ ...p, isBestSelling: !p.isBestSelling }))
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                      itemForm.isBestSelling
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
                      setItemForm((p) => ({
                        ...p,
                        isDraft: !p.isDraft,
                        storeVisible: p.isDraft,
                      }))
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                      itemForm.isDraft
                        ? 'bg-slate-800 text-white border-slate-800 shadow-2xs'
                        : 'bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-50'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {itemForm.isDraft ? 'Saved as Draft (Hidden)' : 'Live on Store'}
                  </button>
                </div>

                {/* Multi-Image Gallery & Video URLs */}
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
                        Product Photos ({(itemForm.images || []).length}/8)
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

                  {(itemForm.images || []).length > 0 ? (
                    <div className="flex flex-wrap gap-2.5">
                      {(itemForm.images || []).map((imgSrc, idx) => {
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
                                  disabled={idx === (itemForm.images || []).length - 1}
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

                  {/* Optional Product Video URLs */}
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
                    {videoUrlError && (
                      <p className="text-[11px] text-rose-600">{videoUrlError}</p>
                    )}
                    {(itemForm.videos || []).length > 0 && (
                      <div className="space-y-1">
                        {(itemForm.videos || []).map((vUrl, idx) => (
                          <div
                            key={`${vUrl}-${idx}`}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px]"
                          >
                            <span className="truncate text-slate-700">{vUrl}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setItemForm((p) => ({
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
                      value={itemForm.shortDescription || ''}
                      onChange={(html) => setItemForm((p) => ({ ...p, shortDescription: html }))}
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
                      value={itemForm.longDescription || ''}
                      onChange={(html) => setItemForm((p) => ({ ...p, longDescription: html }))}
                      placeholder="Full product story, specifications, usage tips, and benefits..."
                      maxChars={8000}
                      minHeightClass="min-h-[120px]"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(itemForm.showDescriptionOnOnlineStore)}
                      onChange={(e) =>
                        setItemForm((p) => ({
                          ...p,
                          showDescriptionOnOnlineStore: e.target.checked,
                        }))
                      }
                      className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                    <span>Show Description on Online Store</span>
                  </label>
                </div>

                {/* URL handle & Brand (Side-by-side matching reference) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      URL handle
                    </label>
                    <input
                      type="text"
                      value={itemForm.urlHandle || ''}
                      onChange={(e) => {
                        setUrlHandleEdited(true);
                        setItemForm((p) => ({ ...p, urlHandle: toUrlHandle(e.target.value) }));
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
                      value={itemForm.brand || ''}
                      onChange={(e) => setItemForm((p) => ({ ...p, brand: e.target.value }))}
                      placeholder="e.g. IDAI, IKEA, Philips"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* Optional Weight & Dimensions */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Weight (Optional)
                    </label>
                    <input
                      type="text"
                      value={itemForm.weight || ''}
                      onChange={(e) => setItemForm((p) => ({ ...p, weight: e.target.value }))}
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
                      value={itemForm.dimensions || ''}
                      onChange={(e) => setItemForm((p) => ({ ...p, dimensions: e.target.value }))}
                      placeholder="e.g. 20 × 15 × 10 cm"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* Row 2: Unit & Secondary Unit (Optional) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Unit</label>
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
                    onClick={() => openAddUnit('primary')}
                    className="mt-1.5 text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                  >
                    +Add New Primary Unit
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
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
                    onClick={() => openAddUnit('secondary')}
                    className="mt-1.5 text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                  >
                    +Add New Secondary Unit
                  </button>
                </div>
              </div>

              {itemForm.secUnit && (
                <div className="bg-indigo-50/60 border border-indigo-100 rounded-lg p-3 flex flex-wrap items-center gap-3 text-xs max-w-xl">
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

              {/* Row 3: Category (+ Add) & Item code (Assign Code) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700">Category</label>
                    <button
                      type="button"
                      onClick={() => openAddCategory('')}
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
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Item code</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={itemForm.code}
                      onChange={(e) => setItemForm((p) => ({ ...p, code: e.target.value }))}
                      placeholder="Item code"
                      className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={handleAssignCode}
                      className="px-3.5 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      Assign Code
                    </button>
                  </div>
                </div>
              </div>

              {/* Segmented Tabs: Pricing | Stock */}
              <div className="bg-indigo-50/70 p-1 rounded-lg grid grid-cols-2 sm:inline-grid sm:w-80">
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

              {/* PRICING TAB CONTENT (Screenshot 2) */}
              {itemModalTab === 'pricing' ? (
                <div className="space-y-4">
                  {/* Card 1: Pricing & Discounts */}
                  <div className="border border-slate-200 rounded-xl p-4 space-y-4">
                    <h4 className="text-xs font-bold text-slate-800">Pricing &amp; Discounts</h4>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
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
                          <div className="flex flex-1 min-w-[175px] border border-slate-300 rounded-lg overflow-hidden">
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
                              className="w-20 flex-1 px-3 py-2 text-xs font-mono-num focus:outline-none"
                            />
                            <select
                              value={itemForm.discType}
                              onChange={(e) =>
                                setItemForm((p) => ({
                                  ...p,
                                  discType: e.target.value as 'pct' | 'flat',
                                }))
                              }
                              className="px-2.5 py-2 text-xs bg-slate-50 border-l border-slate-300 text-slate-700 focus:outline-none"
                            >
                              <option value="pct">Percentage</option>
                              <option value="flat">Amount</option>
                            </select>
                          </div>
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800 whitespace-nowrap cursor-pointer select-none">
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
                            <span>Show on Website</span>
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
                            <div className="mt-1.5 text-[11px] font-mono-num text-emerald-700 flex items-center gap-2 flex-wrap">
                              <span className="font-semibold">Website Rate:</span>
                              <span className="line-through text-slate-400">
                                {formatCurrency(biz.currency, preview.originalPrice)}
                              </span>
                              <span className="font-bold text-emerald-800">
                                {formatCurrency(biz.currency, preview.finalPrice)}
                              </span>
                              <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                                {preview.discountPct}% OFF
                              </span>
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="max-w-[210px]">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">MRP</label>
                      <input
                        type="number"
                        step="0.01"
                        value={itemForm.mrp || ''}
                        placeholder="Enter MRP"
                        onChange={(e) => setItemForm((p) => ({ ...p, mrp: Number(e.target.value) }))}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                      />
                    </div>

                    {/* Wholesale Price Breaks (max 3) */}
                    <div className="pt-2 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">Wholesale Price Breaks</span>
                        <span className="text-[11px] text-slate-400">(max 3)</span>
                      </div>

                      {(!itemForm.wholesaleBreaks || itemForm.wholesaleBreaks.length === 0) ? (
                        <p className="text-xs italic text-slate-400">No price breaks added.</p>
                      ) : (
                        <div className="space-y-2">
                          {itemForm.wholesaleBreaks.map((wb, idx) => (
                            <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
                              <input
                                type="number"
                                min="1"
                                placeholder="Min Qty (e.g. 10)"
                                value={wb.minQty || ''}
                                onChange={(e) => {
                                  const next = [...(itemForm.wholesaleBreaks || [])];
                                  next[idx] = { ...next[idx], minQty: Number(e.target.value) };
                                  setItemForm((p) => ({ ...p, wholesaleBreaks: next }));
                                }}
                                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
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
                                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const next = (itemForm.wholesaleBreaks || []).filter(
                                    (_, i) => i !== idx
                                  );
                                  setItemForm((p) => ({ ...p, wholesaleBreaks: next }));
                                }}
                                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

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
                          className="w-full py-2 border border-dashed border-slate-300 hover:border-indigo-400 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add Price Break
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Bottom 2 Cards: Purchase Price | Taxes */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-bold text-slate-800">Purchase Price</h4>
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
                          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="without">Without Tax</option>
                          <option value="with">With Tax</option>
                        </select>
                      </div>
                    </div>

                    <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
                      <h4 className="text-xs font-bold text-slate-800">Taxes</h4>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Tax Rate
                        </label>
                        <select
                          value={itemForm.itemTaxRate ?? 0}
                          onChange={(e) =>
                            setItemForm((p) => ({ ...p, itemTaxRate: Number(e.target.value) }))
                          }
                          className="w-36 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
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
                </div>
              ) : (
                /* STOCK TAB CONTENT (Screenshot 3) */
                <div className="space-y-4">
                  <div className="border border-slate-200 rounded-xl p-4 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Primary Opening Quantity
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={itemForm.stock || ''}
                          onChange={(e) =>
                            setItemForm((p) => ({ ...p, stock: Number(e.target.value) }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Price per Unit
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={itemForm.openingPricePerUnit || ''}
                          onChange={(e) =>
                            setItemForm((p) => ({
                              ...p,
                              openingPricePerUnit: Number(e.target.value),
                            }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          As of Date
                        </label>
                        <input
                          type="date"
                          value={itemForm.asOfDate || todayStr()}
                          onChange={(e) =>
                            setItemForm((p) => ({ ...p, asOfDate: e.target.value }))
                          }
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
                          onChange={(e) =>
                            setItemForm((p) => ({ ...p, mfgDate: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="sm:w-1/2 sm:pr-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Expiry Date
                      </label>
                      <input
                        type="date"
                        value={itemForm.expiry}
                        onChange={(e) => setItemForm((p) => ({ ...p, expiry: e.target.value }))}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  {/* Card 2: Stock Settings */}
                  <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                    <h4 className="text-xs font-bold text-slate-800">Stock Settings</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Minimum Stock Level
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
                        <p className="text-[11px] text-slate-400 mt-1">
                          You&apos;ll be notified when stock falls below this level
                        </p>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Storage Location / Godown
                        </label>
                        <input
                          type="text"
                          list="item-godown-suggestions"
                          value={itemForm.location}
                          onChange={(e) =>
                            setItemForm((p) => ({ ...p, location: e.target.value }))
                          }
                          placeholder="e.g. Main Godown"
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                        <datalist id="item-godown-suggestions">
                          {godownOptions.map((g) => (
                            <option key={g} value={g} />
                          ))}
                        </datalist>
                        <p className="text-[11px] text-slate-400 mt-1">
                          Where this item is stored (warehouse, godown, shelf, etc.)
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div>
                {!editingItemId && itemForm.type === 'product' && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={notifyFollowersOnCreate}
                      onChange={(e) => setNotifyFollowersOnCreate(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="font-medium">
                      Notify Online Store Followers (
                      {(biz.onlineFollowers || []).filter((f) => f.active !== false).length})
                    </span>
                  </label>
                )}
              </div>
              <div className="flex items-center gap-2.5">
                {!editingItemId && (
                  <button
                    type="button"
                    onClick={() => saveItem(true)}
                    className="px-4 py-2 text-xs font-semibold border border-slate-300 text-slate-800 rounded-lg bg-white hover:bg-slate-50 cursor-pointer"
                  >
                    Save &amp; Add New
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => saveItem(false)}
                  className="px-5 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CATEGORY MODAL */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={saveCategory}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingCatId ? 'Edit Category' : 'Add Category'}
              </h3>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Category Name *
                </label>
                <input
                  type="text"
                  required
                  value={catForm.name}
                  onChange={(e) => setCatForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Parent Category (Optional)
                </label>
                <select
                  value={catForm.parentId}
                  onChange={(e) => setCatForm((p) => ({ ...p, parentId: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Top-Level Category --</option>
                  {biz.categories
                    .filter((c) => !c.parentId && c.id !== editingCatId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Description</label>
                <input
                  type="text"
                  value={catForm.description}
                  onChange={(e) => setCatForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded-lg cursor-pointer"
              >
                Save Category
              </button>
            </div>
          </form>
        </div>
      )}

      {/* UNIT MODAL */}
      {unitModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={saveUnit}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingUnitId ? 'Edit Unit' : 'Add Unit'}
              </h3>
              <button
                type="button"
                onClick={() => setUnitModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Unit Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. CARTONS"
                  value={unitForm.name}
                  onChange={(e) => setUnitForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Short Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. CTN"
                  value={unitForm.short}
                  onChange={(e) => setUnitForm((p) => ({ ...p, short: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnitModalOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded-lg cursor-pointer"
              >
                Save Unit
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CONVERSION MODAL */}
      {convModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={saveConversion}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Add Unit Conversion</h3>
              <button
                type="button"
                onClick={() => setConvModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">1 Primary Unit</label>
                <select
                  value={convForm.fromUnit}
                  onChange={(e) => setConvForm((p) => ({ ...p, fromUnit: e.target.value }))}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {biz.units.map((u) => (
                    <option key={u.id} value={u.short}>
                      {u.short}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Equals Qty</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={convForm.rate}
                  onChange={(e) => setConvForm((p) => ({ ...p, rate: Number(e.target.value) }))}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Secondary Unit</label>
                <select
                  value={convForm.toUnit}
                  onChange={(e) => setConvForm((p) => ({ ...p, toUnit: e.target.value }))}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {biz.units.map((u) => (
                    <option key={u.id} value={u.short}>
                      {u.short}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConvModalOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded-lg cursor-pointer"
              >
                Save Rule
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADJUST STOCK MODAL */}
      {adjModalItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={applyStockAdjustment}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Adjust Stock: {adjModalItem.name}</h3>
              <button
                type="button"
                onClick={() => setAdjModalItem(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-500">
                Current Stock:{' '}
                <strong className="font-mono-num text-slate-900">
                  {adjModalItem.stock} {adjModalItem.unit}
                </strong>
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAdjMode('add')}
                  className={`py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                    adjMode === 'add'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  + Add Stock
                </button>
                <button
                  type="button"
                  onClick={() => setAdjMode('reduce')}
                  className={`py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                    adjMode === 'reduce'
                      ? 'bg-red-50 border-red-500 text-red-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  - Reduce Stock
                </button>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Quantity ({adjModalItem.unit})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={adjQty || ''}
                  onChange={(e) => setAdjQty(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjModalItem(null)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded-lg cursor-pointer"
              >
                Update Stock
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Item Delete Locked Modal */}
      {deleteBlockedInfo && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-amber-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-700" />
                <h3 className="text-sm font-bold text-amber-950">Item Locked — Cannot Delete</h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteBlockedInfo(null)}
                className="text-amber-700 hover:text-amber-950 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-700">
              <p>
                <strong>{deleteBlockedInfo.item.name}</strong> has already been billed in{' '}
                <strong className="font-mono-num">{deleteBlockedInfo.count}</strong> invoice(s) /
                document(s) and is permanently locked to protect your accounting history.
              </p>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[11px] font-semibold text-slate-500 mb-1">
                  Linked Documents:
                </div>
                <div className="font-mono-num font-semibold text-slate-800">
                  {deleteBlockedInfo.refs.slice(0, 8).join(', ')}
                  {deleteBlockedInfo.refs.length > 8
                    ? ` +${deleteBlockedInfo.refs.length - 8} more`
                    : ''}
                </div>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setDeleteBlockedInfo(null)}
                className="px-4 py-1.5 text-xs font-semibold bg-[var(--app-primary)] text-white rounded-lg cursor-pointer"
              >
                Understood
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Item Modal */}
      {confirmDeleteItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Delete Item</h3>
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 text-xs text-slate-600">
              Are you sure you want to delete{' '}
              <strong className="text-slate-900">{confirmDeleteItem.name}</strong>? This item has no
              linked invoices.
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(null)}
                className="px-3.5 py-1.5 text-xs font-semibold border border-slate-300 bg-white rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => executeDeleteItem(confirmDeleteItem.id)}
                className="px-4 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg cursor-pointer"
              >
                Delete Item
              </button>
            </div>
          </div>
        </div>
      )}

      <PasscodePromptModal
        open={Boolean(passcodeChallenge)}
        title={passcodeChallenge?.title}
        description={passcodeChallenge?.description}
        actionLabel={passcodeChallenge?.actionLabel}
        biz={biz}
        onVerified={() => {
          const fn = passcodeChallenge?.run;
          setPasscodeChallenge(null);
          fn?.();
        }}
        onCancel={() => setPasscodeChallenge(null)}
      />
    </div>
  );
};
