import React, { useState } from 'react';
import {
  Calculator,
  Download,
  FileSpreadsheet,
  Package,
  Printer,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AppDatabase,
  BusinessProfile,
  InvoiceRecord,
} from '../types';
import {
  exportTransactionsCSV,
  formatCurrency,
  todayStr,
  uid,
} from '../data/store';
import { GoogleDriveBackupCard } from './GoogleDriveBackupCard';

interface BusinessUpdateProps {
  biz: BusinessProfile;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
}

/* 1. HR & PAYROLL */
export const HrPayrollView: React.FC<BusinessUpdateProps> = ({ biz, onUpdateBiz }) => {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [phone, setPhone] = useState('');
  const [salary, setSalary] = useState<number>(0);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onUpdateBiz((b) => ({
      ...b,
      employees: [
        ...b.employees,
        { id: uid(), name: name.trim(), role: role.trim(), phone: phone.trim(), salary: Number(salary) || 0 },
      ],
    }));
    setName('');
    setRole('');
    setPhone('');
    setSalary(0);
  };

  const paySalary = (empId: string) => {
    const emp = biz.employees.find((e) => e.id === empId);
    if (!emp) return;
    if (!window.confirm(`Record ${formatCurrency(biz.currency, emp.salary)} salary payment for ${emp.name}?`)) {
      return;
    }
    onUpdateBiz((b) => ({
      ...b,
      expenses: [
        ...b.expenses,
        {
          id: uid(),
          date: todayStr(),
          category: 'Staff Salary',
          amount: emp.salary,
          note: `Salary: ${emp.name}`,
        },
      ],
    }));
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="text-sm font-bold text-slate-900 mb-3">Add Employee</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Employee Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Role</label>
            <input
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="Cashier / Salesman"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Phone</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Monthly Salary *</label>
            <input
              type="number"
              step="0.01"
              required
              value={salary}
              onChange={(e) => setSalary(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
            />
          </div>
        </div>
        <button
          type="submit"
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
        >
          Add Staff
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <th className="py-2.5 px-4 text-left font-semibold">Name</th>
              <th className="py-2.5 px-4 text-left font-semibold">Role</th>
              <th className="py-2.5 px-4 text-left font-semibold">Phone</th>
              <th className="py-2.5 px-4 text-right font-semibold">Salary</th>
              <th className="py-2.5 px-4 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {biz.employees.map((em) => (
              <tr key={em.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-4 font-bold text-slate-900">{em.name}</td>
                <td className="py-2.5 px-4 text-slate-600">{em.role || '—'}</td>
                <td className="py-2.5 px-4 font-mono-num text-slate-600">{em.phone || '—'}</td>
                <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                  {formatCurrency(biz.currency, em.salary)}
                </td>
                <td className="py-2.5 px-4 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => paySalary(em.id)}
                    className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold cursor-pointer"
                  >
                    Pay Salary
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateBiz((b) => ({
                        ...b,
                        employees: b.employees.filter((x) => x.id !== em.id),
                      }))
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
  );
};

/* 3. SALES & PURCHASE INVOICES */
export const InvoicesView: React.FC<{
  biz: BusinessProfile;
  type: 'sale' | 'purchase';
  onOpenNewBill: (type: 'sale' | 'purchase') => void;
  onPrintInvoice: (inv: InvoiceRecord) => void;
}> = ({ biz, type, onOpenNewBill, onPrintInvoice }) => {
  const [search, setSearch] = useState('');
  const list = [...biz.invoices]
    .reverse()
    .filter(
      (i) =>
        i.type === type &&
        (i.invNo.toLowerCase().includes(search.toLowerCase()) ||
          i.partyName.toLowerCase().includes(search.toLowerCase()))
    );

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-slate-900">
          {type === 'sale' ? 'Sales Invoices' : 'Purchase Bills'}
        </h3>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bill # or party..."
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
          />
          <button
            type="button"
            onClick={() => onOpenNewBill(type)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
              type === 'sale'
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100'
            }`}
          >
            + New {type === 'sale' ? 'Sale' : 'Purchase'}
          </button>
        </div>
      </div>

      <table className="w-full text-xs">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
            <th className="py-2.5 px-4 text-left font-semibold">Date</th>
            <th className="py-2.5 px-4 text-left font-semibold">Bill #</th>
            <th className="py-2.5 px-4 text-left font-semibold">Party</th>
            <th className="py-2.5 px-4 text-left font-semibold">Mode</th>
            <th className="py-2.5 px-4 text-right font-semibold">Total</th>
            <th className="py-2.5 px-4 text-right font-semibold">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {list.length === 0 ? (
            <tr>
              <td colSpan={6} className="py-10 text-center text-slate-400">
                No {type} bills recorded yet.
              </td>
            </tr>
          ) : (
            list.map((inv) => (
              <tr key={inv.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-4 font-mono-num text-slate-600">{inv.date}</td>
                <td className="py-2.5 px-4 font-mono-num font-bold text-slate-900">{inv.invNo}</td>
                <td className="py-2.5 px-4 text-slate-700">{inv.partyName}</td>
                <td className="py-2.5 px-4 uppercase text-slate-600 font-semibold">{inv.payMode}</td>
                <td className="py-2.5 px-4 text-right font-mono-num font-bold text-slate-900">
                  {formatCurrency(biz.currency, inv.grandTotal)}
                </td>
                <td className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => onPrintInvoice(inv)}
                    className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3 h-3" /> Print
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
};

/* 4. ONLINE STORE CATALOG */
export const OnlineStoreView: React.FC<{ biz: BusinessProfile }> = ({ biz }) => (
  <div className="bg-white border border-slate-200 rounded-xl p-4">
    <h3 className="text-sm font-bold text-slate-900 mb-1">Online Store Product Catalog</h3>
    <p className="text-xs text-slate-500 mb-4">
      Live preview of products and services currently listed in your inventory.
    </p>
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
      {biz.items.map((item) => (
        <div
          key={item.id}
          className="border border-slate-200 rounded-xl p-3 flex flex-col justify-between bg-slate-50/40"
        >
          <div className="flex items-start gap-2.5">
            {item.image ? (
              <img
                src={item.image}
                alt={item.name}
                className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                <Package className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 truncate">{item.name}</div>
              <div className="text-[11px] text-slate-500 font-mono-num">{item.code}</div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between">
            <span className="text-sm font-bold text-indigo-700 font-mono-num">
              {formatCurrency(biz.currency, item.sellPrice)}
            </span>
            <span
              className={`text-[11px] font-semibold ${
                item.type === 'service' || item.stock > 0 ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              {item.type === 'service'
                ? 'Service'
                : item.stock > 0
                  ? `In Stock (${item.stock})`
                  : 'Out of Stock'}
            </span>
          </div>
        </div>
      ))}
    </div>
  </div>
);

/* 5. EXPENSES */
export const ExpensesView: React.FC<BusinessUpdateProps> = ({ biz, onUpdateBiz }) => {
  const [date, setDate] = useState(todayStr());
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState<number>(0);
  const [note, setNote] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!category.trim() || amount <= 0) return;
    onUpdateBiz((b) => ({
      ...b,
      expenses: [
        ...b.expenses,
        { id: uid(), date, category: category.trim(), amount: Number(amount), note: note.trim() },
      ],
    }));
    setCategory('');
    setAmount(0);
    setNote('');
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="text-sm font-bold text-slate-900 mb-3">Record Daily Expense</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Date</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Category *</label>
            <input
              type="text"
              required
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Rent, Electricity, Tea"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Amount *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={amount || ''}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Note</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>
        <button
          type="submit"
          className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
        >
          Save Expense
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <th className="py-2.5 px-4 text-left font-semibold">Date</th>
              <th className="py-2.5 px-4 text-left font-semibold">Category</th>
              <th className="py-2.5 px-4 text-left font-semibold">Note</th>
              <th className="py-2.5 px-4 text-right font-semibold">Amount</th>
              <th className="py-2.5 px-4 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {[...biz.expenses].reverse().map((exp) => (
              <tr key={exp.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-4 font-mono-num text-slate-600">{exp.date}</td>
                <td className="py-2.5 px-4 font-bold text-slate-900">{exp.category}</td>
                <td className="py-2.5 px-4 text-slate-600">{exp.note || '—'}</td>
                <td className="py-2.5 px-4 text-right font-mono-num font-bold text-red-600">
                  {formatCurrency(biz.currency, exp.amount)}
                </td>
                <td className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateBiz((b) => ({
                        ...b,
                        expenses: b.expenses.filter((x) => x.id !== exp.id),
                      }))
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
  );
};

/* 6. PAYMENTS */
export const PaymentsView: React.FC<{ biz: BusinessProfile }> = ({ biz }) => (
  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
    <div className="p-4 border-b border-slate-200">
      <h3 className="text-sm font-bold text-slate-900">Payment In / Out History</h3>
      <p className="text-xs text-slate-500 mt-0.5">
        Use Receive / Pay buttons inside the Parties tab to record new customer or supplier payments.
      </p>
    </div>
    <table className="w-full text-xs">
      <thead>
        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
          <th className="py-2.5 px-4 text-left font-semibold">Date</th>
          <th className="py-2.5 px-4 text-left font-semibold">Party</th>
          <th className="py-2.5 px-4 text-left font-semibold">Type</th>
          <th className="py-2.5 px-4 text-right font-semibold">Amount</th>
          <th className="py-2.5 px-4 text-left font-semibold">Note</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {biz.payments.length === 0 ? (
          <tr>
            <td colSpan={5} className="py-10 text-center text-slate-400">
              No payment entries recorded yet.
            </td>
          </tr>
        ) : (
          [...biz.payments].reverse().map((p) => (
            <tr key={p.id}>
              <td className="py-2.5 px-4 font-mono-num text-slate-600">{p.date}</td>
              <td className="py-2.5 px-4 font-bold text-slate-900">{p.partyName}</td>
              <td className="py-2.5 px-4">
                <span
                  className={`font-semibold ${
                    p.type === 'Received' ? 'text-emerald-700' : 'text-blue-700'
                  }`}
                >
                  {p.type}
                </span>
              </td>
              <td className="py-2.5 px-4 text-right font-mono-num font-bold">
                {formatCurrency(biz.currency, p.amount)}
              </td>
              <td className="py-2.5 px-4 text-slate-600">{p.note}</td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  </div>
);

/* 7. REPORTS */
export { ReportsView } from './ReportsModule';

/* 8. CASH & BANK */
export const BankAccountsView: React.FC<BusinessUpdateProps> = ({ biz, onUpdateBiz }) => {
  const [name, setName] = useState('');
  const [balance, setBalance] = useState<number>(0);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onUpdateBiz((b) => ({
      ...b,
      banks: [...b.banks, { id: uid(), name: name.trim().toUpperCase(), balance: Number(balance) || 0 }],
    }));
    setName('');
    setBalance(0);
  };

  const adjustBalance = (id: string, current: number, accName: string) => {
    const val = window.prompt(`Enter updated balance for ${accName}:`, String(current));
    if (val === null) return;
    const num = Number(val);
    if (!Number.isNaN(num)) {
      onUpdateBiz((b) => ({
        ...b,
        banks: b.banks.map((bk) => (bk.id === id ? { ...bk, balance: num } : bk)),
      }));
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="text-sm font-bold text-slate-900 mb-3">Add Bank / Cash Account</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Account Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="UBL, Meezan, Cash Counter"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Opening Balance</label>
            <input
              type="number"
              step="0.01"
              value={balance}
              onChange={(e) => setBalance(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
            />
          </div>
        </div>
        <button
          type="submit"
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
        >
          Add Account
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <th className="py-2.5 px-4 text-left font-semibold">Account Name</th>
              <th className="py-2.5 px-4 text-right font-semibold">Current Balance</th>
              <th className="py-2.5 px-4 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {biz.banks.map((bk) => (
              <tr key={bk.id}>
                <td className="py-2.5 px-4 font-bold text-slate-900">{bk.name}</td>
                <td
                  className={`py-2.5 px-4 text-right font-mono-num font-bold ${
                    bk.balance >= 0 ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {formatCurrency(biz.currency, bk.balance)}
                </td>
                <td className="py-2.5 px-4 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => adjustBalance(bk.id, bk.balance, bk.name)}
                    className="px-2.5 py-1 border border-slate-200 hover:bg-slate-100 rounded text-[11px] font-semibold cursor-pointer"
                  >
                    Update Balance
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* 9. UTILITIES */
export const UtilitiesView: React.FC<{
  onOpenCalculator: () => void;
  onClearDemoData: () => void;
}> = ({ onOpenCalculator, onClearDemoData }) => (
  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
    <h3 className="text-sm font-bold text-slate-900">Utilities &amp; Data Tools</h3>
    <div className="flex flex-wrap gap-3">
      <button
        type="button"
        onClick={onOpenCalculator}
        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
      >
        <Calculator className="w-4 h-4" /> Open Calculator
      </button>
      <button
        type="button"
        onClick={onClearDemoData}
        className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
      >
        <RotateCcw className="w-4 h-4" /> Clear Data (Start Blank Business)
      </button>
    </div>
  </div>
);

/* 10. BACKUP */
export const BackupView: React.FC<{
  db: AppDatabase;
  biz: BusinessProfile;
  onRestoreDatabase: (next: AppDatabase) => void;
  onClearDemoData?: () => void;
}> = ({ db, biz, onRestoreDatabase, onClearDemoData }) => {
  const downloadJSON = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `MBS_Backup_${todayStr()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as AppDatabase;
        if (parsed.businesses && parsed.auth) {
          onRestoreDatabase(parsed);
          alert('Backup successfully restored!');
        } else {
          alert('Invalid backup file format.');
        }
      } catch {
        alert('Could not read JSON backup file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Sync, Share &amp; Backup</h3>
        <p className="text-xs text-slate-500">
          Export transactions to Excel (CSV) or download a complete JSON backup of all businesses, inventory, and khata records.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => exportTransactionsCSV(biz)}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" /> Export Excel (CSV)
          </button>
          <button
            type="button"
            onClick={downloadJSON}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Download Backup (.json)
          </button>
          <label className="px-4 py-2 bg-slate-700 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-4 h-4" /> Restore Backup
            <input type="file" accept=".json" className="hidden" onChange={handleRestore} />
          </label>
          {onClearDemoData && (
            <button
              type="button"
              onClick={onClearDemoData}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" /> Clear Business Data
            </button>
          )}
        </div>
      </div>

      <GoogleDriveBackupCard
        db={db}
        businessName={biz.name}
        onRestoreDatabase={onRestoreDatabase}
        onLocalDownload={(fileName) => {
          const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = fileName;
          a.click();
          URL.revokeObjectURL(a.href);
        }}
      />
    </div>
  );
};

/* 11. SETTINGS */
export const SettingsView: React.FC<{
  db: AppDatabase;
  biz: BusinessProfile;
  onSaveSettings: (
    bizPatch: Partial<BusinessProfile>,
    authPatch: { username: string; password: string }
  ) => void;
}> = ({ db, biz, onSaveSettings }) => {
  const [bizName, setBizName] = useState(biz.name);
  const [currency, setCurrency] = useState(biz.currency);
  const [phone, setPhone] = useState(biz.phone);
  const [address, setAddress] = useState(biz.address);
  const [taxRate, setTaxRate] = useState(biz.taxRate);
  const [username, setUsername] = useState(db.auth.username);
  const [password, setPassword] = useState(db.auth.password);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(
      {
        name: bizName.trim(),
        currency: currency.trim() || 'PKR',
        phone: phone.trim(),
        address: address.trim(),
        taxRate: Number(taxRate) || 0,
      },
      { username: username.trim(), password }
    );
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900">Business &amp; Login Settings</h3>
        {savedNotice && (
          <span className="text-xs font-semibold text-emerald-700">Settings saved!</span>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Business Name *</label>
          <input
            type="text"
            required
            value={bizName}
            onChange={(e) => setBizName(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Currency Symbol *</label>
          <input
            type="text"
            required
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Phone</label>
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Address</label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Default Tax %</label>
          <input
            type="number"
            step="0.01"
            value={taxRate}
            onChange={(e) => setTaxRate(Number(e.target.value))}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
          />
        </div>
      </div>

      <div className="border-t border-slate-200 pt-4">
        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide mb-3">
          Login Password Settings
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Username *</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Password *</label>
            <input
              type="text"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      <button
        type="submit"
        className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
      >
        Save Settings
      </button>
    </form>
  );
};
