import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Box,
  CheckCircle2,
  Edit3,
  Package,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  EmployeeAssetRecord,
  EmployeeRecord,
  HrAssetCategoryRecord,
} from '../../types';
import { formatCurrency, todayStr, uid } from '../../data/store';

interface HrAssetsSectionProps {
  biz: BusinessProfile;
  employees: EmployeeRecord[];
  onBack: () => void;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
}

export const HrAssetsSection: React.FC<HrAssetsSectionProps> = ({
  biz,
  employees,
  onBack,
  onUpdateBiz,
}) => {
  const assets = biz.employeeAssets || [];
  const categories = useMemo(() => {
    const saved = biz.hrAssetCategories || [];
    const knownNames = new Set(saved.map((c) => c.name.toLowerCase()));
    const merged: HrAssetCategoryRecord[] = [...saved];
    for (const a of assets) {
      const catName = (a.category || 'General').trim();
      if (!knownNames.has(catName.toLowerCase())) {
        knownNames.add(catName.toLowerCase());
        merged.push({
          id: `legacy-${catName}`,
          name: catName,
          description: '',
        });
      }
    }
    return merged;
  }, [biz.hrAssetCategories, assets]);

  const [selectedCatId, setSelectedCatId] = useState<string | null>(null);
  const selectedCat = categories.find((c) => c.id === selectedCatId) || null;

  const [catModal, setCatModal] = useState<{
    editId?: string;
    name: string;
    description: string;
  } | null>(null);

  const [deleteCatConfirm, setDeleteCatConfirm] = useState<HrAssetCategoryRecord | null>(null);

  const [assetSearch, setAssetSearch] = useState('');
  const [assetStatusFilter, setAssetStatusFilter] = useState<
    'all' | 'Available' | 'Issued' | 'Returned' | 'Damaged'
  >('all');

  const [assetModal, setAssetModal] = useState<{
    editId?: string;
    assetName: string;
    assetTag: string;
    categoryId: string;
    category: string;
    status: 'Available' | 'Issued' | 'Returned' | 'Damaged';
    employeeId: string;
    issueDate: string;
    value: number;
    condition: 'New' | 'Good' | 'Fair' | 'Damaged';
    notes: string;
  } | null>(null);

  const [assignModal, setAssignModal] = useState<{
    asset: EmployeeAssetRecord;
    employeeId: string;
    issueDate: string;
  } | null>(null);

  const [deleteAssetConfirm, setDeleteAssetConfirm] = useState<EmployeeAssetRecord | null>(null);

  const categoryCounts = useMemo(() => {
    const map: Record<string, { available: number; assigned: number }> = {};
    for (const c of categories) {
      map[c.id] = { available: 0, assigned: 0 };
    }
    for (const a of assets) {
      const cat =
        categories.find((c) => c.id === a.categoryId) ||
        categories.find((c) => c.name.toLowerCase() === (a.category || '').toLowerCase());
      if (!cat) continue;
      if (a.status === 'Issued') {
        map[cat.id].assigned += 1;
      } else if (a.status === 'Available' || a.status === 'Returned') {
        map[cat.id].available += 1;
      }
    }
    return map;
  }, [categories, assets]);

  const selectedAssets = useMemo(() => {
    if (!selectedCat) return [];
    const q = assetSearch.trim().toLowerCase();
    return assets.filter((a) => {
      const matchesCat =
        a.categoryId === selectedCat.id ||
        (a.category || '').toLowerCase() === selectedCat.name.toLowerCase();
      if (!matchesCat) return false;
      if (assetStatusFilter !== 'all' && a.status !== assetStatusFilter) return false;
      if (q) {
        return (
          a.assetName.toLowerCase().includes(q) ||
          a.assetTag.toLowerCase().includes(q) ||
          (a.employeeName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [assets, selectedCat, assetStatusFilter, assetSearch]);

  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!catModal || !catModal.name.trim()) return;
    const cleanName = catModal.name.trim();
    const cleanDesc = catModal.description.trim();

    if (catModal.editId) {
      const targetId = catModal.editId;
      onUpdateBiz((b) => {
        const prevCat = (b.hrAssetCategories || []).find((c) => c.id === targetId);
        const existing = (b.hrAssetCategories || []).some((c) => c.id === targetId);
        const nextCats = existing
          ? (b.hrAssetCategories || []).map((c) =>
              c.id === targetId ? { ...c, name: cleanName, description: cleanDesc } : c
            )
          : [
              ...(b.hrAssetCategories || []),
              { id: targetId, name: cleanName, description: cleanDesc },
            ];
        const nextAssets = (b.employeeAssets || []).map((a) =>
          a.categoryId === targetId || (prevCat && a.category === prevCat.name)
            ? { ...a, categoryId: targetId, category: cleanName }
            : a
        );
        return { ...b, hrAssetCategories: nextCats, employeeAssets: nextAssets };
      });
    } else {
      const newCat: HrAssetCategoryRecord = {
        id: uid(),
        name: cleanName,
        description: cleanDesc,
        createdAt: todayStr(),
      };
      onUpdateBiz((b) => ({
        ...b,
        hrAssetCategories: [...(b.hrAssetCategories || []), newCat],
      }));
      setSelectedCatId(newCat.id);
    }
    setCatModal(null);
  };

  const handleSaveAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetModal || !assetModal.assetName.trim()) return;
    const emp =
      assetModal.status === 'Issued'
        ? employees.find((x) => x.id === assetModal.employeeId)
        : undefined;
    if (assetModal.status === 'Issued' && !emp) return;

    const rec: EmployeeAssetRecord = {
      id: assetModal.editId || uid(),
      categoryId: assetModal.categoryId,
      category: assetModal.category,
      assetName: assetModal.assetName.trim(),
      assetTag:
        assetModal.assetTag.trim() || `AST-${String(assets.length + 1).padStart(3, '0')}`,
      employeeId: emp?.id || '',
      employeeName: emp?.name || '',
      issueDate: assetModal.status === 'Issued' ? assetModal.issueDate || todayStr() : '',
      returnDate: assetModal.status === 'Returned' ? todayStr() : undefined,
      value: Number(assetModal.value) || 0,
      condition: assetModal.condition,
      status: assetModal.status,
      notes: assetModal.notes.trim() || undefined,
    };

    onUpdateBiz((b) => {
      const existingCats = b.hrAssetCategories || [];
      const hasCat = existingCats.some(
        (c) => c.id === rec.categoryId || c.name.toLowerCase() === rec.category.toLowerCase()
      );
      const nextCats = hasCat
        ? existingCats
        : [...existingCats, { id: rec.categoryId || uid(), name: rec.category, createdAt: todayStr() }];

      const exists = (b.employeeAssets || []).some((a) => a.id === rec.id);
      return {
        ...b,
        hrAssetCategories: nextCats,
        employeeAssets: exists
          ? (b.employeeAssets || []).map((a) => (a.id === rec.id ? rec : a))
          : [rec, ...(b.employeeAssets || [])],
      };
    });
    setAssetModal(null);
  };

  const handleConfirmAssign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModal) return;
    const emp = employees.find((x) => x.id === assignModal.employeeId);
    if (!emp) return;
    onUpdateBiz((b) => ({
      ...b,
      employeeAssets: (b.employeeAssets || []).map((a) =>
        a.id === assignModal.asset.id
          ? {
              ...a,
              status: 'Issued',
              employeeId: emp.id,
              employeeName: emp.name,
              issueDate: assignModal.issueDate || todayStr(),
              returnDate: undefined,
            }
          : a
      ),
    }));
    setAssignModal(null);
  };

  return (
    <div className="space-y-5">
      {/* Header matching screenshots */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="mt-1 p-1.5 rounded-lg text-slate-600 hover:bg-slate-200/70 cursor-pointer"
            title="Back to HR Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Box className="w-5 h-5 text-slate-800" />
              <span>Employee Assets Management</span>
            </h2>
            <p className="text-xs text-slate-500">
              Manage company assets assigned to employees
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCatModal({ name: '', description: '' })}
          className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Add Category</span>
        </button>
      </div>

      {/* Split master-detail view */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Asset Categories */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Box className="w-4 h-4 text-slate-700" />
              <span>Asset Categories</span>
            </h3>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {categories.length} categories
            </div>
          </div>

          {categories.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No categories yet. Create one to get started.
            </div>
          ) : (
            <div className="space-y-2">
              {categories.map((cat) => {
                const counts = categoryCounts[cat.id] || { available: 0, assigned: 0 };
                const active = selectedCat?.id === cat.id;
                return (
                  <div
                    key={cat.id}
                    onClick={() => setSelectedCatId(cat.id)}
                    className={`group rounded-xl border p-3.5 cursor-pointer transition-all ${
                      active
                        ? 'border-indigo-500 bg-indigo-50/40 shadow-xs'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">{cat.name}</div>
                        {cat.description && (
                          <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                            {cat.description}
                          </div>
                        )}
                        <div className="text-xs font-medium mt-1.5 flex items-center gap-1.5">
                          <span className="text-emerald-600">
                            {counts.available} available
                          </span>
                          <span className="text-slate-400">•</span>
                          <span className="text-indigo-600">
                            {counts.assigned} assigned
                          </span>
                        </div>
                      </div>
                      <div
                        className="flex items-center gap-1 opacity-70 group-hover:opacity-100"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setCatModal({
                              editId: cat.id,
                              name: cat.name,
                              description: cat.description || '',
                            })
                          }
                          className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                          title="Edit Category"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteCatConfirm(cat)}
                          className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Delete Category"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Category Assets Detail */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs min-h-[260px]">
          {!selectedCat ? (
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-slate-900">Select a Category</h3>
              <div className="py-14 text-center text-xs text-slate-500">
                Select a category from the left to view assets
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Package className="w-4 h-4 text-indigo-600" />
                    <span>{selectedCat.name} Assets</span>
                  </h3>
                  {selectedCat.description && (
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {selectedCat.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setAssetModal({
                      assetName: '',
                      assetTag: '',
                      categoryId: selectedCat.id,
                      category: selectedCat.name,
                      status: employees.length > 0 ? 'Issued' : 'Available',
                      employeeId: employees[0]?.id || '',
                      issueDate: todayStr(),
                      value: 0,
                      condition: 'Good',
                      notes: '',
                    })
                  }
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add / Issue Asset</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={assetSearch}
                    onChange={(e) => setAssetSearch(e.target.value)}
                    placeholder="Search asset, tag, or employee..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <select
                  value={assetStatusFilter}
                  onChange={(e) =>
                    setAssetStatusFilter(
                      e.target.value as 'all' | 'Available' | 'Issued' | 'Returned' | 'Damaged'
                    )
                  }
                  className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
                >
                  <option value="all">All Status</option>
                  <option value="Available">Available</option>
                  <option value="Issued">Assigned (Issued)</option>
                  <option value="Returned">Returned</option>
                  <option value="Damaged">Damaged</option>
                </select>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-3 text-left font-semibold">Tag / Serial</th>
                      <th className="py-2.5 px-3 text-left font-semibold">Asset</th>
                      <th className="py-2.5 px-3 text-left font-semibold">Assigned To</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Value</th>
                      <th className="py-2.5 px-3 text-left font-semibold">Status</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedAssets.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400">
                          No assets in &ldquo;{selectedCat.name}&rdquo; yet. Click &ldquo;+ Add / Issue
                          Asset&rdquo; to add one.
                        </td>
                      </tr>
                    ) : (
                      selectedAssets.map((a) => (
                        <tr key={a.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-mono-num text-slate-600">
                            {a.assetTag}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{a.assetName}</div>
                            <div className="text-[11px] text-slate-500">
                              Condition: {a.condition}
                              {a.issueDate ? ` · Issued ${a.issueDate}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-800">
                            {a.status === 'Issued' && a.employeeName ? a.employeeName : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-800">
                            {formatCurrency(biz.currency, a.value)}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                a.status === 'Issued'
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : a.status === 'Available' || a.status === 'Returned'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-red-50 text-red-700'
                              }`}
                            >
                              {a.status === 'Issued' ? 'Assigned' : a.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                            {(a.status === 'Available' || a.status === 'Returned') &&
                              employees.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAssignModal({
                                      asset: a,
                                      employeeId: employees[0]?.id || '',
                                      issueDate: todayStr(),
                                    })
                                  }
                                  className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1"
                                >
                                  <UserCheck className="w-3 h-3" />
                                  <span>Assign</span>
                                </button>
                              )}
                            {a.status === 'Issued' && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateBiz((b) => ({
                                    ...b,
                                    employeeAssets: (b.employeeAssets || []).map((x) =>
                                      x.id === a.id
                                        ? {
                                            ...x,
                                            status: 'Returned',
                                            returnDate: todayStr(),
                                          }
                                        : x
                                    ),
                                  }))
                                }
                                className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Return</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setAssetModal({
                                  editId: a.id,
                                  assetName: a.assetName,
                                  assetTag: a.assetTag,
                                  categoryId: a.categoryId || selectedCat.id,
                                  category: a.category || selectedCat.name,
                                  status: a.status,
                                  employeeId: a.employeeId || employees[0]?.id || '',
                                  issueDate: a.issueDate || todayStr(),
                                  value: a.value,
                                  condition: a.condition,
                                  notes: a.notes || '',
                                })
                              }
                              className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer"
                              title="Edit"
                            >
                              <Edit3 className="w-3.5 h-3.5 inline" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteAssetConfirm(a)}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              title="Delete"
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
          )}
        </div>
      </div>

      {/* Create / Edit Asset Category Modal */}
      {catModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setCatModal(null)}
        >
          <form
            onSubmit={handleSaveCategory}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 text-xs"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {catModal.editId ? 'Edit Asset Category' : 'Create Asset Category'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add a new category like Bike, SIM, Helmet, etc.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCatModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">
                Category Name *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={catModal.name}
                onChange={(e) =>
                  setCatModal((p) => p && { ...p, name: e.target.value })
                }
                placeholder="e.g., Bike, SIM Card"
                className="w-full px-3 py-2 text-xs text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-600"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">
                Description
              </label>
              <textarea
                rows={3}
                value={catModal.description}
                onChange={(e) =>
                  setCatModal((p) => p && { ...p, description: e.target.value })
                }
                placeholder="Optional description"
                className="w-full px-3 py-2 text-xs text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-600"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCatModal(null)}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold cursor-pointer"
              >
                {catModal.editId ? 'Save Category' : 'Create Category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit / Issue Asset Modal */}
      {assetModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setAssetModal(null)}
        >
          <form
            onSubmit={handleSaveAsset}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {assetModal.editId ? 'Edit Asset' : `Add / Issue Asset (${assetModal.category})`}
              </h3>
              <button
                type="button"
                onClick={() => setAssetModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Asset Name *</label>
              <input
                type="text"
                required
                value={assetModal.assetName}
                onChange={(e) =>
                  setAssetModal((p) => p && { ...p, assetName: e.target.value })
                }
                placeholder="e.g. Honda CD-70 / Jazz Work SIM / Laptop"
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tag / Serial No.
                </label>
                <input
                  type="text"
                  value={assetModal.assetTag}
                  onChange={(e) =>
                    setAssetModal((p) => p && { ...p, assetTag: e.target.value })
                  }
                  placeholder="Auto or Serial"
                  className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Status</label>
                <select
                  value={assetModal.status}
                  onChange={(e) =>
                    setAssetModal(
                      (p) =>
                        p && {
                          ...p,
                          status: e.target.value as 'Available' | 'Issued' | 'Returned' | 'Damaged',
                        }
                    )
                  }
                  className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Available">Available (In Stock)</option>
                  <option value="Issued">Issued (Assigned)</option>
                  <option value="Returned">Returned</option>
                  <option value="Damaged">Damaged</option>
                </select>
              </div>
            </div>

            {assetModal.status === 'Issued' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Assign Employee *
                  </label>
                  <select
                    required
                    value={assetModal.employeeId}
                    onChange={(e) =>
                      setAssetModal((p) => p && { ...p, employeeId: e.target.value })
                    }
                    className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Select Employee...</option>
                    {employees.map((em) => (
                      <option key={em.id} value={em.id}>
                        {em.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Issue Date</label>
                  <input
                    type="date"
                    value={assetModal.issueDate}
                    onChange={(e) =>
                      setAssetModal((p) => p && { ...p, issueDate: e.target.value })
                    }
                    className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Asset Value</label>
                <input
                  type="number"
                  step="0.01"
                  value={assetModal.value || ''}
                  onChange={(e) =>
                    setAssetModal((p) => p && { ...p, value: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Condition</label>
                <select
                  value={assetModal.condition}
                  onChange={(e) =>
                    setAssetModal(
                      (p) =>
                        p && {
                          ...p,
                          condition: e.target.value as 'New' | 'Good' | 'Fair' | 'Damaged',
                        }
                    )
                  }
                  className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="New">New</option>
                  <option value="Good">Good</option>
                  <option value="Fair">Fair</option>
                  <option value="Damaged">Damaged</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAssetModal(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold cursor-pointer"
              >
                Save Asset
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Assign Modal */}
      {assignModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setAssignModal(null)}
        >
          <form
            onSubmit={handleConfirmAssign}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900">
              Assign {assignModal.asset.assetName}
            </h3>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Employee *</label>
              <select
                required
                value={assignModal.employeeId}
                onChange={(e) =>
                  setAssignModal((p) => p && { ...p, employeeId: e.target.value })
                }
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-lg bg-white"
              >
                {employees.map((em) => (
                  <option key={em.id} value={em.id}>
                    {em.name} ({em.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Issue Date</label>
              <input
                type="date"
                value={assignModal.issueDate}
                onChange={(e) =>
                  setAssignModal((p) => p && { ...p, issueDate: e.target.value })
                }
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-lg font-mono-num"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAssignModal(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold cursor-pointer"
              >
                Confirm Assign
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Category Confirmation */}
      {deleteCatConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setDeleteCatConfirm(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm p-5 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900">Delete Asset Category?</h3>
            <p className="text-slate-600">
              Delete &ldquo;{deleteCatConfirm.name}&rdquo;? Any assets in this category will also be
              removed.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteCatConfirm(null)}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateBiz((b) => ({
                    ...b,
                    hrAssetCategories: (b.hrAssetCategories || []).filter(
                      (c) => c.id !== deleteCatConfirm.id
                    ),
                    employeeAssets: (b.employeeAssets || []).filter(
                      (a) =>
                        a.categoryId !== deleteCatConfirm.id &&
                        a.category.toLowerCase() !== deleteCatConfirm.name.toLowerCase()
                    ),
                  }));
                  if (selectedCatId === deleteCatConfirm.id) setSelectedCatId(null);
                  setDeleteCatConfirm(null);
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Asset Confirmation */}
      {deleteAssetConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setDeleteAssetConfirm(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm p-5 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900">Delete Asset?</h3>
            <p className="text-slate-600">
              Are you sure you want to delete &ldquo;{deleteAssetConfirm.assetName}&rdquo;?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteAssetConfirm(null)}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateBiz((b) => ({
                    ...b,
                    employeeAssets: (b.employeeAssets || []).filter(
                      (x) => x.id !== deleteAssetConfirm.id
                    ),
                  }));
                  setDeleteAssetConfirm(null);
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
