import React, { useState } from 'react';
import {
  Check,
  Edit3,
  MapPin,
  Plus,
  Settings,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  HrCustomFieldDef,
  HrMasterConfig,
  HrMasterEntry,
  HrSalaryComponent,
} from '../../types';
import { formatCurrency, uid } from '../../data/store';
import { WEEKDAY_NAMES } from './hrUtils';

interface HrSettingsModalProps {
  open: boolean;
  dailyHours: number;
  weeklyOffDays: string[];
  onClose: () => void;
  onSave: (dailyHours: number, weeklyOffDays: string[]) => void;
  onOpenAdvancedSettings?: () => void;
}

export const HrSettingsModal: React.FC<HrSettingsModalProps> = ({
  open,
  dailyHours,
  weeklyOffDays,
  onClose,
  onSave,
  onOpenAdvancedSettings,
}) => {
  const [hours, setHours] = useState<number>(dailyHours || 8);
  const [offs, setOffs] = useState<string[]>(weeklyOffDays?.length ? weeklyOffDays : ['Fri']);

  React.useEffect(() => {
    if (open) {
      setHours(dailyHours || 8);
      setOffs(weeklyOffDays || ['Fri']);
    }
  }, [open, dailyHours, weeklyOffDays]);

  if (!open) return null;

  const toggleDay = (day: string) => {
    setOffs((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(Math.max(1, Math.min(24, Number(hours) || 8)), offs);
          onClose();
        }}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Settings className="w-4 h-4 text-slate-700" />
              <span>HR Settings</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure attendance defaults for all employees
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-800">
            Daily Working Hours
          </label>
          <input
            type="number"
            min={1}
            max={24}
            step={0.5}
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            className="w-28 px-3 py-2 text-sm font-mono-num text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-600"
          />
          <p className="text-[11px] text-slate-500">
            Monthly hours are calculated automatically based on working days
          </p>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-800">
            Weekly Off Days
          </label>
          <div className="grid grid-cols-4 gap-2">
            {WEEKDAY_NAMES.map((day) => {
              const checked = offs.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                    checked
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center border ${
                      checked
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" />}
                  </span>
                  <span>{day}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          {onOpenAdvancedSettings ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAdvancedSettings();
              }}
              className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
            >
              More HR Preferences &rarr;
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold cursor-pointer shadow-xs"
            >
              Save Settings
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

interface HrMastersSectionProps {
  biz: BusinessProfile;
  masters: HrMasterConfig;
  onUpdateMasters: (patch: Partial<HrMasterConfig>) => void;
  onOpenHrSettings: () => void;
}

export const HrMastersSection: React.FC<HrMastersSectionProps> = ({
  biz,
  masters,
  onUpdateMasters,
  onOpenHrSettings,
}) => {
  const [activeTab, setActiveTab] = useState<'platforms' | 'locations' | 'categories'>('platforms');
  const [entryModal, setEntryModal] = useState<{
    kind: 'platform' | 'location';
    editId?: string;
    name: string;
    status: 'Active' | 'Inactive';
  } | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    kind: 'platform' | 'location';
    item: HrMasterEntry;
  } | null>(null);

  const [masterInput, setMasterInput] = useState({
    department: '',
    designation: '',
    documentType: '',
    expenseCategory: '',
  });
  const [newComp, setNewComp] = useState<Omit<HrSalaryComponent, 'id'>>({
    name: '',
    kind: 'allowance',
    calcType: 'fixed',
    defaultValue: 0,
  });

  const platforms = masters.platforms || [];
  const locations = masters.workLocations || [];

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryModal || !entryModal.name.trim()) return;
    const cleanName = entryModal.name.trim();
    if (entryModal.kind === 'platform') {
      const next = entryModal.editId
        ? platforms.map((p) =>
            p.id === entryModal.editId ? { ...p, name: cleanName, status: entryModal.status } : p
          )
        : [...platforms, { id: uid(), name: cleanName, status: 'Active' as const }];
      onUpdateMasters({ platforms: next });
    } else {
      const next = entryModal.editId
        ? locations.map((l) =>
            l.id === entryModal.editId ? { ...l, name: cleanName, status: entryModal.status } : l
          )
        : [...locations, { id: uid(), name: cleanName, status: 'Active' as const }];
      onUpdateMasters({ workLocations: next });
    }
    setEntryModal(null);
  };

  const renderMasterTable = (kind: 'platform' | 'location', rows: HrMasterEntry[]) => (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
            <th className="py-3 px-4 text-left font-semibold">Name</th>
            <th className="py-3 px-4 text-left font-semibold">Status</th>
            <th className="py-3 px-4 text-right font-semibold">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={3} className="py-10 text-center text-slate-500">
                {kind === 'platform'
                  ? 'No platforms yet. Click "Add Platform" to create one.'
                  : 'No work locations yet. Click "Add Work Location" to create one.'}
              </td>
            </tr>
          ) : (
            rows.map((item) => (
              <tr key={item.id} className="hover:bg-slate-50/70">
                <td className="py-3 px-4 font-bold text-slate-900">{item.name}</td>
                <td className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => {
                      const toggled: HrMasterEntry[] = rows.map((r) =>
                        r.id === item.id
                          ? { ...r, status: r.status === 'Active' ? 'Inactive' : 'Active' }
                          : r
                      );
                      onUpdateMasters(
                        kind === 'platform' ? { platforms: toggled } : { workLocations: toggled }
                      );
                    }}
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                      item.status === 'Active'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {item.status}
                  </button>
                </td>
                <td className="py-3 px-4 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() =>
                      setEntryModal({
                        kind,
                        editId: item.id,
                        name: item.name,
                        status: item.status,
                      })
                    }
                    className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                    title="Edit"
                  >
                    <Edit3 className="w-3.5 h-3.5 inline" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteConfirm({ kind, item })}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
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
  );

  return (
    <div className="space-y-5">
      {/* Header matching screenshots */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {activeTab === 'locations'
              ? 'Work Locations'
              : activeTab === 'categories'
                ? 'HR Masters & Salary Heads'
                : 'HR Masters'}
          </h2>
          <p className="text-xs text-slate-500">
            {activeTab === 'locations'
              ? 'Manage work locations for employees'
              : 'Manage platforms, work locations, categories, and salary heads'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenHrSettings}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Settings className="w-3.5 h-3.5 text-slate-600" />
            <span>Settings</span>
          </button>
          {activeTab === 'platforms' && (
            <button
              type="button"
              onClick={() =>
                setEntryModal({ kind: 'platform', name: '', status: 'Active' })
              }
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Add Platform</span>
            </button>
          )}
          {activeTab === 'locations' && (
            <button
              type="button"
              onClick={() =>
                setEntryModal({ kind: 'location', name: '', status: 'Active' })
              }
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Add Work Location</span>
            </button>
          )}
        </div>
      </div>

      {/* Clean underlined tabs matching screenshot */}
      <div className="border-b border-slate-200 flex items-center gap-6">
        {(
          [
            { id: 'platforms', label: `Platforms (${platforms.length})` },
            { id: 'locations', label: `Work Locations (${locations.length})` },
            { id: 'categories', label: 'Departments, Roles & Salary Heads' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`pb-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === t.id
                ? 'border-indigo-600 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'platforms' && renderMasterTable('platform', platforms)}
      {activeTab === 'locations' && renderMasterTable('location', locations)}

      {activeTab === 'categories' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(
              [
                {
                  key: 'departments',
                  inputKey: 'department',
                  title: 'Departments',
                  placeholder: 'e.g. Logistics, Kitchen',
                  items: masters.departments,
                },
                {
                  key: 'designations',
                  inputKey: 'designation',
                  title: 'Designations / Job Roles',
                  placeholder: 'e.g. Supervisor, Rider',
                  items: masters.designations,
                },
                {
                  key: 'documentTypes',
                  inputKey: 'documentType',
                  title: 'Employee Document Types',
                  placeholder: 'e.g. Health Card, Work Permit',
                  items: masters.documentTypes,
                },
                {
                  key: 'expenseCategories',
                  inputKey: 'expenseCategory',
                  title: 'HR Expense & Claim Categories',
                  placeholder: 'e.g. Visa Renewal, Uniform',
                  items: masters.expenseCategories,
                },
              ] as const
            ).map((grp) => (
              <div
                key={grp.key}
                className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
              >
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                  {grp.title}
                </h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={masterInput[grp.inputKey]}
                    onChange={(e) =>
                      setMasterInput((p) => ({ ...p, [grp.inputKey]: e.target.value }))
                    }
                    placeholder={grp.placeholder}
                    className="flex-1 px-3 py-1.5 text-xs text-slate-900 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-600"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = masterInput[grp.inputKey].trim();
                      if (!val || grp.items.includes(val)) return;
                      onUpdateMasters({ [grp.key]: [...grp.items, val] });
                      setMasterInput((p) => ({ ...p, [grp.inputKey]: '' }));
                    }}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {grp.items.map((item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-medium"
                    >
                      <span>{item}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateMasters({
                            [grp.key]: grp.items.filter((x) => x !== item),
                          })
                        }
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
              Salary Allowance &amp; Deduction Components
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              <input
                type="text"
                value={newComp.name}
                onChange={(e) => setNewComp((p) => ({ ...p, name: e.target.value }))}
                placeholder="Component Name (e.g. Fuel Allowance)"
                className="sm:col-span-2 px-3 py-1.5 text-xs text-slate-900 border border-slate-200 rounded-lg"
              />
              <select
                value={newComp.kind}
                onChange={(e) =>
                  setNewComp((p) => ({ ...p, kind: e.target.value as 'allowance' | 'deduction' }))
                }
                className="px-3 py-1.5 text-xs text-slate-900 border border-slate-200 rounded-lg bg-white"
              >
                <option value="allowance">Allowance (+)</option>
                <option value="deduction">Deduction (-)</option>
              </select>
              <div className="flex gap-1">
                <select
                  value={newComp.calcType}
                  onChange={(e) =>
                    setNewComp((p) => ({ ...p, calcType: e.target.value as 'fixed' | 'percent' }))
                  }
                  className="px-2 py-1.5 text-xs text-slate-900 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="fixed">Fixed</option>
                  <option value="percent">% Basic</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  value={newComp.defaultValue}
                  onChange={(e) =>
                    setNewComp((p) => ({ ...p, defaultValue: Number(e.target.value) }))
                  }
                  placeholder="Amount"
                  className="w-full px-2 py-1.5 text-xs text-slate-900 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!newComp.name.trim()) return;
                  onUpdateMasters({
                    salaryComponents: [
                      ...masters.salaryComponents,
                      { id: uid(), ...newComp, name: newComp.name.trim() },
                    ],
                  });
                  setNewComp({ name: '', kind: 'allowance', calcType: 'fixed', defaultValue: 0 });
                }}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                + Add Component
              </button>
            </div>

            <table className="w-full text-xs border-t border-slate-100 mt-2">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200">
                  <th className="py-2 px-3 text-left font-semibold">Component</th>
                  <th className="py-2 px-3 text-left font-semibold">Type</th>
                  <th className="py-2 px-3 text-left font-semibold">Calculation</th>
                  <th className="py-2 px-3 text-right font-semibold">Default Value</th>
                  <th className="py-2 px-3 text-right font-semibold">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {masters.salaryComponents.map((sc) => (
                  <tr key={sc.id}>
                    <td className="py-2 px-3 font-semibold text-slate-900">{sc.name}</td>
                    <td className="py-2 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          sc.kind === 'allowance'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {sc.kind === 'allowance' ? 'Allowance (+)' : 'Deduction (-)'}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-slate-600">
                      {sc.calcType === 'percent' ? '% of Basic Salary' : 'Fixed Amount'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num font-semibold text-slate-900">
                      {sc.calcType === 'percent'
                        ? `${sc.defaultValue}%`
                        : formatCurrency(biz.currency, sc.defaultValue)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateMasters({
                            salaryComponents: masters.salaryComponents.filter(
                              (x) => x.id !== sc.id
                            ),
                          })
                        }
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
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
      )}

      {/* Add / Edit Platform or Work Location Modal */}
      {entryModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setEntryModal(null)}
        >
          <form
            onSubmit={handleSaveEntry}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                {entryModal.kind === 'location' && (
                  <MapPin className="w-4 h-4 text-indigo-600" />
                )}
                <span>
                  {entryModal.editId
                    ? entryModal.kind === 'platform'
                      ? 'Edit Platform'
                      : 'Edit Work Location'
                    : entryModal.kind === 'platform'
                      ? 'Add Platform'
                      : 'Add Work Location'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setEntryModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">
                {entryModal.kind === 'platform' ? 'Platform Name *' : 'Location Name *'}
              </label>
              <input
                type="text"
                required
                autoFocus
                value={entryModal.name}
                onChange={(e) =>
                  setEntryModal((p) => p && { ...p, name: e.target.value })
                }
                placeholder={
                  entryModal.kind === 'platform'
                    ? 'e.g., Talabat, Deliveroo'
                    : 'e.g., Downtown, Marina'
                }
                className="w-full px-3 py-2 text-xs text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-600"
              />
            </div>

            {entryModal.editId && (
              <div>
                <label className="block font-semibold text-slate-800 mb-1.5">Status</label>
                <select
                  value={entryModal.status}
                  onChange={(e) =>
                    setEntryModal(
                      (p) => p && { ...p, status: e.target.value as 'Active' | 'Inactive' }
                    )
                  }
                  className="w-full px-3 py-2 text-xs text-slate-900 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEntryModal(null)}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold cursor-pointer"
              >
                {entryModal.editId ? 'Save Changes' : 'Create'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setDeleteConfirm(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm p-5 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900">
              Delete {deleteConfirm.kind === 'platform' ? 'Platform' : 'Work Location'}?
            </h3>
            <p className="text-slate-600">
              Are you sure you want to delete &ldquo;{deleteConfirm.item.name}&rdquo;?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (deleteConfirm.kind === 'platform') {
                    onUpdateMasters({
                      platforms: platforms.filter((p) => p.id !== deleteConfirm.item.id),
                    });
                  } else {
                    onUpdateMasters({
                      workLocations: locations.filter((l) => l.id !== deleteConfirm.item.id),
                    });
                  }
                  setDeleteConfirm(null);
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

interface HrCustomFieldsSectionProps {
  customFields: HrCustomFieldDef[];
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
}

export const HrCustomFieldsSection: React.FC<HrCustomFieldsSectionProps> = ({
  customFields,
  onUpdateBiz,
}) => {
  const [cfForm, setCfForm] = useState<{
    editId?: string;
    label: string;
    fieldType: 'text' | 'number' | 'date' | 'select';
    optionsText: string;
    required: boolean;
  }>({
    label: '',
    fieldType: 'text',
    optionsText: '',
    required: false,
  });

  const handleSaveField = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfForm.label.trim()) return;
    const opts =
      cfForm.fieldType === 'select'
        ? cfForm.optionsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;

    if (cfForm.editId) {
      onUpdateBiz((b) => ({
        ...b,
        hrCustomFields: (b.hrCustomFields || []).map((x) =>
          x.id === cfForm.editId
            ? {
                ...x,
                label: cfForm.label.trim(),
                fieldType: cfForm.fieldType,
                options: opts,
                required: cfForm.required,
              }
            : x
        ),
      }));
    } else {
      const newField: HrCustomFieldDef = {
        id: uid(),
        label: cfForm.label.trim(),
        fieldType: cfForm.fieldType,
        options: opts,
        required: cfForm.required,
        active: true,
      };
      onUpdateBiz((b) => ({
        ...b,
        hrCustomFields: [...(b.hrCustomFields || []), newField],
      }));
    }
    setCfForm({ label: '', fieldType: 'text', optionsText: '', required: false });
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Sliders className="w-5 h-5 text-indigo-600" />
          <span>Employee Custom Fields</span>
        </h2>
        <p className="text-xs text-slate-500">
          Define additional fields (e.g. Blood Group, Emergency Contact, Visa Sponsor, Uniform Size)
          that appear in every Employee profile.
        </p>
      </div>

      <form
        onSubmit={handleSaveField}
        className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs"
      >
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Field Label *
            </label>
            <input
              type="text"
              required
              value={cfForm.label}
              onChange={(e) => setCfForm((p) => ({ ...p, label: e.target.value }))}
              placeholder="e.g. Blood Group / Sponsor"
              className="w-full px-3 py-2 text-xs text-slate-900 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Field Type
            </label>
            <select
              value={cfForm.fieldType}
              onChange={(e) =>
                setCfForm((p) => ({
                  ...p,
                  fieldType: e.target.value as 'text' | 'number' | 'date' | 'select',
                }))
              }
              className="w-full px-3 py-2 text-xs text-slate-900 border border-slate-200 rounded-lg bg-white"
            >
              <option value="text">Text</option>
              <option value="number">Number</option>
              <option value="date">Date</option>
              <option value="select">Dropdown Options</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {cfForm.fieldType === 'select'
                ? 'Comma-Separated Options'
                : 'Options (for Dropdown)'}
            </label>
            <input
              type="text"
              disabled={cfForm.fieldType !== 'select'}
              value={cfForm.optionsText}
              onChange={(e) => setCfForm((p) => ({ ...p, optionsText: e.target.value }))}
              placeholder="A+, B+, O+, AB+"
              className="w-full px-3 py-2 text-xs text-slate-900 border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div className="flex items-end gap-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 pb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={cfForm.required}
                onChange={(e) => setCfForm((p) => ({ ...p, required: e.target.checked }))}
              />
              Required
            </label>
            <div className="ml-auto flex items-center gap-1.5">
              {cfForm.editId && (
                <button
                  type="button"
                  onClick={() =>
                    setCfForm({ label: '', fieldType: 'text', optionsText: '', required: false })
                  }
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                {cfForm.editId ? 'Update Field' : '+ Add Field'}
              </button>
            </div>
          </div>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <th className="py-2.5 px-4 text-left font-semibold">Field Label</th>
              <th className="py-2.5 px-4 text-left font-semibold">Type</th>
              <th className="py-2.5 px-4 text-left font-semibold">Options</th>
              <th className="py-2.5 px-4 text-left font-semibold">Required</th>
              <th className="py-2.5 px-4 text-left font-semibold">Status</th>
              <th className="py-2.5 px-4 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {customFields.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-400">
                  No custom employee fields added yet.
                </td>
              </tr>
            ) : (
              customFields.map((cf) => (
                <tr key={cf.id}>
                  <td className="py-2.5 px-4 font-bold text-slate-900">{cf.label}</td>
                  <td className="py-2.5 px-4 capitalize text-slate-600">{cf.fieldType}</td>
                  <td className="py-2.5 px-4 text-slate-500">{cf.options?.join(', ') || '—'}</td>
                  <td className="py-2.5 px-4">{cf.required ? 'Yes' : 'No'}</td>
                  <td className="py-2.5 px-4">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBiz((b) => ({
                          ...b,
                          hrCustomFields: (b.hrCustomFields || []).map((x) =>
                            x.id === cf.id ? { ...x, active: !x.active } : x
                          ),
                        }))
                      }
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                        cf.active
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {cf.active ? 'Active' : 'Hidden'}
                    </button>
                  </td>
                  <td className="py-2.5 px-4 text-right space-x-1">
                    <button
                      type="button"
                      onClick={() =>
                        setCfForm({
                          editId: cf.id,
                          label: cf.label,
                          fieldType: cf.fieldType,
                          optionsText: (cf.options || []).join(', '),
                          required: cf.required,
                        })
                      }
                      className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer"
                      title="Edit"
                    >
                      <Edit3 className="w-3.5 h-3.5 inline" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBiz((b) => ({
                          ...b,
                          hrCustomFields: (b.hrCustomFields || []).filter((x) => x.id !== cf.id),
                        }))
                      }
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
  );
};
