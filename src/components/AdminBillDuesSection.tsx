import { FormEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  canSyncWithFirestore,
  cloudDeleteBillDue,
  cloudUpsertBillDue,
  cloudUpsertExpense,
  recordDeletedIds,
  writeLocalDeskBackup,
} from '../lib/clinicFirestoreSync';
import type {
  ClinicBillDueCategory,
  ClinicBillDuePayment,
  ClinicBillDueRecord,
  DeskExpenseRecord,
  DeskStoreSnapshot,
} from '../types/clinicDesk';

interface AdminBillDuesSectionProps {
  adminToken: string;
  cms: ClinicCmsConfig;
  snapshot: DeskStoreSnapshot | null;
  setSnapshot: React.Dispatch<React.SetStateAction<DeskStoreSnapshot | null>>;
  notify: (type: 'ok' | 'err', text: string) => void;
}

const BILL_DUE_CATEGORIES: ClinicBillDueCategory[] = [
  'Rent & Lease',
  'Electricity & Water',
  'Internet & Phone',
  'Equipment EMI / AMC',
  'Consumables & Vendor',
  'Staff Salary / Stipend',
  'Insurance & License',
  'Marketing & Software',
  'Tax / Compliance',
  'Other',
];

const RECURRING_OPTIONS: ClinicBillDueRecord['recurring'][] = [
  'One-Time',
  'Monthly',
  'Quarterly',
  'Yearly',
];

const PAY_METHODS: ClinicBillDuePayment['method'][] = ['Bank Transfer', 'UPI', 'Cash', 'Card'];

type StatusFilter = 'all' | 'open' | 'overdue' | 'due_soon' | 'paid';

function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDaysYmd(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysBetweenToday(ymd: string): number {
  const today = new Date(`${todayYmd()}T00:00:00`).getTime();
  const target = new Date(`${ymd}T00:00:00`).getTime();
  if (Number.isNaN(target)) return 0;
  return Math.round((target - today) / 86400000);
}

function formatMoney(currency: string, val: number): string {
  const n = Number(val) || 0;
  return `${currency}${n.toLocaleString('en-IN', {
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function resolveEffectiveStatus(due: ClinicBillDueRecord, today: string): ClinicBillDueRecord['status'] {
  if (due.balanceDue <= 0 && due.totalAmount > 0) return 'paid';
  if (due.dueDate && due.dueDate < today) return 'overdue';
  if (due.amountPaid > 0) return 'partial';
  return 'pending';
}

export function AdminBillDuesSection({
  adminToken,
  cms,
  snapshot,
  setSnapshot,
  notify,
}: AdminBillDuesSectionProps) {
  const { isAdmin } = useFirebase();
  const currency = cms.deskPortal?.currencySymbol || '₹';
  const today = todayYmd();
  const nextWeek = addDaysYmd(7);

  const [saving, setSaving] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [form, setForm] = useState({
    vendorName: '',
    billRef: '',
    category: 'Rent & Lease' as ClinicBillDueCategory,
    recurring: 'Monthly' as ClinicBillDueRecord['recurring'],
    billDate: today,
    dueDate: addDaysYmd(7),
    totalAmount: '',
    description: '',
    notes: '',
  });

  const [editingDue, setEditingDue] = useState<ClinicBillDueRecord | null>(null);
  const [payingDue, setPayingDue] = useState<ClinicBillDueRecord | null>(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    paidDate: today,
    method: 'Bank Transfer' as ClinicBillDuePayment['method'],
    reference: '',
    logAsExpense: true,
  });
  const [confirmDelete, setConfirmDelete] = useState<ClinicBillDueRecord | null>(null);

  const allDues = useMemo(() => {
    const raw = snapshot?.billDues || [];
    return raw
      .map((d) => ({ ...d, status: resolveEffectiveStatus(d, today) }))
      .sort((a, b) => {
        const rank = (s: ClinicBillDueRecord['status']) =>
          s === 'overdue' ? 0 : s === 'partial' ? 1 : s === 'pending' ? 2 : 3;
        const diff = rank(a.status) - rank(b.status);
        if (diff !== 0) return diff;
        return a.dueDate.localeCompare(b.dueDate);
      });
  }, [snapshot?.billDues, today]);

  const kpis = useMemo(() => {
    let totalPayable = 0;
    let overdueCount = 0;
    let overdueAmount = 0;
    let dueSoonCount = 0;
    let dueSoonAmount = 0;
    let totalPaid = 0;
    for (const d of allDues) {
      totalPaid += Number(d.amountPaid) || 0;
      if (d.status !== 'paid') {
        totalPayable += Number(d.balanceDue) || 0;
        if (d.status === 'overdue') {
          overdueCount += 1;
          overdueAmount += Number(d.balanceDue) || 0;
        } else if (d.dueDate >= today && d.dueDate <= nextWeek) {
          dueSoonCount += 1;
          dueSoonAmount += Number(d.balanceDue) || 0;
        }
      }
    }
    return { totalPayable, overdueCount, overdueAmount, dueSoonCount, dueSoonAmount, totalPaid };
  }, [allDues, today, nextWeek]);

  const filteredDues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allDues.filter((d) => {
      if (statusFilter === 'open' && d.status === 'paid') return false;
      if (statusFilter === 'overdue' && d.status !== 'overdue') return false;
      if (statusFilter === 'paid' && d.status !== 'paid') return false;
      if (statusFilter === 'due_soon') {
        if (d.status === 'paid' || d.dueDate < today || d.dueDate > nextWeek) return false;
      }
      if (categoryFilter !== 'all' && d.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        d.vendorName.toLowerCase().includes(q) ||
        d.billRef.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.notes.toLowerCase().includes(q)
      );
    });
  }, [allDues, statusFilter, categoryFilter, searchQuery, today, nextWeek]);

  const handleAddBillDue = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/admin/desk/bill-dues', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          ...form,
          totalAmount: Number(form.totalAmount) || 0,
        }),
      });
      const data = (await res.json()) as ClinicBillDueRecord & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not add clinic bill due.');
        return;
      }
      setSnapshot((prev) => {
        if (!prev) return prev;
        const next = { ...prev, billDues: [data, ...(prev.billDues || [])] };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        await cloudUpsertBillDue(data).catch(() => undefined);
      }
      setForm((p) => ({
        ...p,
        vendorName: '',
        billRef: '',
        totalAmount: '',
        description: '',
        notes: '',
      }));
      notify('ok', `Added bill due ${data.billRef} for ${data.vendorName}.`);
    } catch {
      notify('err', 'Network error saving clinic bill due.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingDue) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/desk/bill-dues/${editingDue.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(editingDue),
      });
      const data = (await res.json()) as ClinicBillDueRecord & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not update bill due.');
        return;
      }
      setSnapshot((prev) => {
        if (!prev) return prev;
        const next = {
          ...prev,
          billDues: (prev.billDues || []).map((d) => (d.id === data.id ? data : d)),
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        await cloudUpsertBillDue(data).catch(() => undefined);
      }
      setEditingDue(null);
      notify('ok', `Updated bill due ${data.billRef}.`);
    } catch {
      notify('err', 'Network error updating bill due.');
    } finally {
      setSaving(false);
    }
  };

  const openPayModal = (due: ClinicBillDueRecord) => {
    setPayingDue(due);
    setPayForm({
      amount: String(due.balanceDue),
      paidDate: today,
      method: 'Bank Transfer',
      reference: '',
      logAsExpense: true,
    });
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payingDue) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/desk/bill-dues/${payingDue.id}/payments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          amount: Number(payForm.amount) || 0,
          paidDate: payForm.paidDate,
          method: payForm.method,
          reference: payForm.reference,
          logAsExpense: payForm.logAsExpense,
        }),
      });
      const data = (await res.json()) as {
        billDue?: ClinicBillDueRecord;
        expense?: DeskExpenseRecord | null;
        error?: string;
      };
      if (!res.ok || !data.billDue) {
        notify('err', data.error || 'Could not record bill payment.');
        return;
      }
      const updatedDue = data.billDue;
      const newExpense = data.expense || null;

      setSnapshot((prev) => {
        if (!prev) return prev;
        const next: DeskStoreSnapshot = {
          ...prev,
          billDues: (prev.billDues || []).map((d) => (d.id === updatedDue.id ? updatedDue : d)),
          expenses: newExpense ? [newExpense, ...(prev.expenses || [])] : prev.expenses,
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        await cloudUpsertBillDue(updatedDue).catch(() => undefined);
        if (newExpense) {
          await cloudUpsertExpense(newExpense).catch(() => undefined);
        }
      }
      setPayingDue(null);
      notify(
        'ok',
        newExpense
          ? `Payment recorded and automatically logged in Clinic Expenses.`
          : `Payment recorded for ${updatedDue.billRef}.`
      );
    } catch {
      notify('err', 'Network error recording payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    try {
      recordDeletedIds('billDues', [target.id]);
      const res = await fetch(`/api/admin/desk/bill-dues/${target.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok && res.status !== 404) {
        notify('err', 'Could not delete bill due.');
        return;
      }
      setSnapshot((prev) => {
        if (!prev) return prev;
        const next = {
          ...prev,
          billDues: (prev.billDues || []).filter((d) => d.id !== target.id),
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        await cloudDeleteBillDue(target.id).catch(() => undefined);
      }
      setConfirmDelete(null);
      notify('ok', `Deleted bill due ${target.billRef}.`);
    } catch {
      notify('err', 'Network error deleting bill due.');
    }
  };

  const exportCsv = () => {
    const esc = (v: string | number) => {
      const s = String(v ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      ['Clinic Bill Dues & Payables', cms.clinicProfile.brandName.en, today].map(esc).join(','),
      [
        'Bill Ref',
        'Vendor / Payee',
        'Category',
        'Cycle',
        'Bill Date',
        'Due Date',
        'Status',
        'Total Amount',
        'Amount Paid',
        'Balance Due',
        'Description',
        'Notes',
      ]
        .map(esc)
        .join(','),
      ...filteredDues.map((d) =>
        [
          d.billRef,
          d.vendorName,
          d.category,
          d.recurring,
          d.billDate,
          d.dueDate,
          d.status.toUpperCase(),
          d.totalAmount,
          d.amountPaid,
          d.balanceDue,
          d.description,
          d.notes,
        ]
          .map(esc)
          .join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clinic-bill-dues-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    notify('ok', `Exported ${filteredDues.length} clinic bill due record(s).`);
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#4D3F68]">
            <span>Total Bill Dues Payable</span>
            <Receipt className="w-4 h-4 text-[#5B21B6]" />
          </div>
          <div className="font-mono text-2xl font-bold text-[#23084E] tabular-nums mt-1.5">
            {formatMoney(currency, kpis.totalPayable)}
          </div>
          <div className="text-[11px] text-[#4D3F68] mt-1">
            {allDues.filter((d) => d.status !== 'paid').length} open bill(s)
          </div>
        </div>

        <div
          className={`rounded-2xl p-5 border ${
            kpis.overdueCount > 0
              ? 'bg-red-50/70 border-red-200'
              : 'bg-white border-[#E5DDF5]'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#4D3F68]">
            <span>Overdue Bills</span>
            <AlertTriangle
              className={`w-4 h-4 ${kpis.overdueCount > 0 ? 'text-red-600' : 'text-[#4D3F68]'}`}
            />
          </div>
          <div
            className={`font-mono text-2xl font-bold tabular-nums mt-1.5 ${
              kpis.overdueCount > 0 ? 'text-red-700' : 'text-[#23084E]'
            }`}
          >
            {formatMoney(currency, kpis.overdueAmount)}
          </div>
          <div className="text-[11px] text-[#4D3F68] mt-1">
            {kpis.overdueCount} past due date
          </div>
        </div>

        <div
          className={`rounded-2xl p-5 border ${
            kpis.dueSoonCount > 0
              ? 'bg-amber-50/70 border-amber-200'
              : 'bg-white border-[#E5DDF5]'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#4D3F68]">
            <span>Due Within 7 Days</span>
            <CalendarClock
              className={`w-4 h-4 ${kpis.dueSoonCount > 0 ? 'text-amber-600' : 'text-[#4D3F68]'}`}
            />
          </div>
          <div
            className={`font-mono text-2xl font-bold tabular-nums mt-1.5 ${
              kpis.dueSoonCount > 0 ? 'text-amber-700' : 'text-[#23084E]'
            }`}
          >
            {formatMoney(currency, kpis.dueSoonAmount)}
          </div>
          <div className="text-[11px] text-[#4D3F68] mt-1">
            {kpis.dueSoonCount} upcoming bill(s)
          </div>
        </div>

        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#4D3F68]">
            <span>Total Paid Against Bills</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1.5">
            {formatMoney(currency, kpis.totalPaid)}
          </div>
          <div className="text-[11px] text-[#4D3F68] mt-1">
            {allDues.filter((d) => d.status === 'paid').length} settled bill(s)
          </div>
        </div>
      </div>

      {/* Add Form + Bill Dues Register */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={(e) => void handleAddBillDue(e)}
          className="no-print xl:col-span-4 bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-3 text-xs"
        >
          <div>
            <h3 className="font-display text-base font-bold text-[#23084E]">
              Add Clinic Bill Due
            </h3>
            <p className="text-[11px] text-[#4D3F68] mt-0.5">
              Track rent, EB power, equipment EMI, vendor supplies, salaries &amp; recurring dues.
            </p>
          </div>

          <div>
            <label className="block font-semibold text-[#23084E] mb-1">Vendor / Payee *</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={140}
              value={form.vendorName}
              onChange={(e) => setForm((p) => ({ ...p, vendorName: e.target.value }))}
              placeholder="e.g. TNEB Electricity, Building Owner, MedSupply"
              className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-[#23084E] mb-1">Bill Ref (optional)</label>
              <input
                type="text"
                maxLength={60}
                value={form.billRef}
                onChange={(e) => setForm((p) => ({ ...p, billRef: e.target.value }))}
                placeholder="Auto KN-DUE-..."
                className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#23084E] mb-1">Recurring Cycle</label>
              <select
                value={form.recurring}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    recurring: e.target.value as ClinicBillDueRecord['recurring'],
                  }))
                }
                className="w-full px-2.5 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              >
                {RECURRING_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#23084E] mb-1">Category</label>
            <select
              value={form.category}
              onChange={(e) =>
                setForm((p) => ({ ...p, category: e.target.value as ClinicBillDueCategory }))
              }
              className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            >
              {BILL_DUE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-[#23084E] mb-1">Bill Date *</label>
              <input
                type="date"
                required
                value={form.billDate}
                onChange={(e) => setForm((p) => ({ ...p, billDate: e.target.value }))}
                className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#23084E] mb-1">Due Date *</label>
              <input
                type="date"
                required
                value={form.dueDate}
                onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))}
                className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#23084E] mb-1">
              Total Bill Amount ({currency}) *
            </label>
            <input
              type="number"
              required
              min={1}
              step="0.01"
              value={form.totalAmount}
              onChange={(e) => setForm((p) => ({ ...p, totalAmount: e.target.value }))}
              placeholder="0.00"
              className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#23084E] mb-1">Description</label>
            <input
              type="text"
              maxLength={300}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="e.g. Monthly clinic rent, IFT gel cartons, broadband"
              className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#23084E] mb-1">Notes / Account No.</label>
            <textarea
              rows={2}
              maxLength={600}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Optional consumer no., GST, vendor phone..."
              className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] disabled:opacity-60 text-white font-semibold"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Saving Bill Due...' : 'Add Clinic Bill Due'}
          </button>
        </form>

        <div className="xl:col-span-8 bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['all', 'All'],
                  ['open', 'Open'],
                  ['overdue', `Overdue (${kpis.overdueCount})`],
                  ['due_soon', `Due ≤ 7d (${kpis.dueSoonCount})`],
                  ['paid', 'Paid'],
                ] as [StatusFilter, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStatusFilter(id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    statusFilter === id
                      ? id === 'overdue'
                        ? 'bg-red-600 text-white'
                        : 'bg-[#23084E] text-white'
                      : 'bg-[#FAF8FF] border border-[#E5DDF5] text-[#4D3F68] hover:border-[#5B21B6]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5DDF5] bg-[#FAF8FF] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
            >
              <Download className="w-3.5 h-3.5 text-[#5B21B6]" />
              Export Dues CSV
            </button>
          </div>

          <div className="no-print grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="relative sm:col-span-2">
              <Search className="w-3.5 h-3.5 text-[#4D3F68] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search vendor, bill ref, description..."
                className="w-full pl-8 pr-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            >
              <option value="all">All Categories</option>
              {BILL_DUE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="border border-[#E5DDF5] rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#E5DDF5] text-[#4D3F68] bg-[#FAF8FF]">
                  <th className="py-2.5 px-3 font-semibold">Bill / Vendor</th>
                  <th className="py-2.5 px-3 font-semibold">Due Date</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Total</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Balance</th>
                  <th className="no-print py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EEFC]">
                {filteredDues.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[#4D3F68]">
                      No clinic bill dues match this filter. Add vendor bills, rent, or utilities on the left.
                    </td>
                  </tr>
                ) : (
                  filteredDues.map((due) => {
                    const delta = daysBetweenToday(due.dueDate);
                    const badgeClass =
                      due.status === 'paid'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : due.status === 'overdue'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : due.status === 'partial'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200';
                    return (
                      <tr key={due.id} className="hover:bg-[#FAF8FF]/70">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[#170F26]">{due.vendorName}</div>
                          <div className="text-[11px] text-[#4D3F68]">
                            <span className="font-mono">{due.billRef}</span> · {due.category}
                            {due.recurring !== 'One-Time' ? ` · ${due.recurring}` : ''}
                          </div>
                          {due.description && (
                            <div className="text-[11px] text-[#6B5A87] mt-0.5 line-clamp-1">
                              {due.description}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-mono text-[#23084E] tabular-nums">{due.dueDate}</div>
                          {due.status !== 'paid' && (
                            <div
                              className={`text-[10px] font-semibold ${
                                delta < 0
                                  ? 'text-red-600'
                                  : delta <= 7
                                    ? 'text-amber-700'
                                    : 'text-[#6B5A87]'
                              }`}
                            >
                              {delta < 0
                                ? `${Math.abs(delta)}d overdue`
                                : delta === 0
                                  ? 'Due today'
                                  : `In ${delta}d`}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border font-semibold text-[10px] uppercase tracking-wide ${badgeClass}`}
                          >
                            {due.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[#4D3F68] tabular-nums whitespace-nowrap">
                          <div>{formatMoney(currency, due.totalAmount)}</div>
                          {due.amountPaid > 0 && (
                            <div className="text-[10px] text-emerald-700">
                              Paid {formatMoney(currency, due.amountPaid)}
                            </div>
                          )}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                            due.balanceDue > 0 ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {formatMoney(currency, due.balanceDue)}
                        </td>
                        <td className="no-print py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-stretch gap-1">
                            {due.status !== 'paid' && (
                              <button
                                type="button"
                                onClick={() => openPayModal(due)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                Pay
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingDue({ ...due })}
                              title="Edit bill due"
                              className="p-1.5 rounded-lg border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(due)}
                              title="Delete bill due"
                              className="p-1.5 rounded-lg border border-red-200 hover:bg-red-50 text-red-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Record Payment Modal */}
      {payingDue && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-[#23084E]">
                  Pay Bill Due · {payingDue.billRef}
                </h3>
                <p className="text-[11px] text-[#4D3F68]">
                  {payingDue.vendorName} · Balance{' '}
                  <strong className="font-mono text-red-700">
                    {formatMoney(currency, payingDue.balanceDue)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingDue(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleRecordPayment(e)} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Amount ({currency}) *</label>
                  <input
                    type="number"
                    required
                    min={0.01}
                    max={payingDue.balanceDue}
                    step="0.01"
                    value={payForm.amount}
                    onChange={(e) => setPayForm((p) => ({ ...p, amount: e.target.value }))}
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Paid Date *</label>
                  <input
                    type="date"
                    required
                    value={payForm.paidDate}
                    onChange={(e) => setPayForm((p) => ({ ...p, paidDate: e.target.value }))}
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Payment Mode</label>
                  <select
                    value={payForm.method}
                    onChange={(e) =>
                      setPayForm((p) => ({
                        ...p,
                        method: e.target.value as ClinicBillDuePayment['method'],
                      }))
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {PAY_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Reference / UTR</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={payForm.reference}
                    onChange={(e) => setPayForm((p) => ({ ...p, reference: e.target.value }))}
                    placeholder="UTR / Cheque / Receipt #"
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={payForm.logAsExpense}
                  onChange={(e) => setPayForm((p) => ({ ...p, logAsExpense: e.target.checked }))}
                  className="mt-0.5 accent-[#5B21B6]"
                />
                <span className="text-[11px] leading-snug text-[#23084E]">
                  <strong>Also log as Clinic Expense</strong> in the Income &amp; Expense Ledger so net profit reflects this payment automatically.
                </span>
              </label>

              {payingDue.payments && payingDue.payments.length > 0 && (
                <div className="pt-2 border-t border-[#E5DDF5] space-y-1.5">
                  <div className="text-[11px] font-bold text-[#23084E]">Previous Payments</div>
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    {payingDue.payments.map((p) => (
                      <div
                        key={p.id}
                        className="flex justify-between text-[11px] text-[#4D3F68] bg-[#FAF8FF] px-2.5 py-1.5 rounded-lg"
                      >
                        <span className="font-mono">{p.paidDate} · {p.method}</span>
                        <span className="font-mono font-semibold text-emerald-700">
                          {formatMoney(currency, p.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingDue(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold"
                >
                  {saving ? 'Recording...' : 'Confirm Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Bill Due Modal */}
      {editingDue && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Edit Bill Due · {editingDue.billRef}
              </h3>
              <button
                type="button"
                onClick={() => setEditingDue(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Vendor / Payee *</label>
                <input
                  type="text"
                  required
                  value={editingDue.vendorName}
                  onChange={(e) =>
                    setEditingDue((p) => (p ? { ...p, vendorName: e.target.value } : p))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Category</label>
                  <select
                    value={editingDue.category}
                    onChange={(e) =>
                      setEditingDue((p) =>
                        p ? { ...p, category: e.target.value as ClinicBillDueCategory } : p
                      )
                    }
                    className="w-full px-2.5 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {BILL_DUE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Recurring</label>
                  <select
                    value={editingDue.recurring}
                    onChange={(e) =>
                      setEditingDue((p) =>
                        p
                          ? { ...p, recurring: e.target.value as ClinicBillDueRecord['recurring'] }
                          : p
                      )
                    }
                    className="w-full px-2.5 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {RECURRING_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Bill Date</label>
                  <input
                    type="date"
                    required
                    value={editingDue.billDate}
                    onChange={(e) =>
                      setEditingDue((p) => (p ? { ...p, billDate: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Due Date</label>
                  <input
                    type="date"
                    required
                    value={editingDue.dueDate}
                    onChange={(e) =>
                      setEditingDue((p) => (p ? { ...p, dueDate: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Total Amount ({currency})</label>
                <input
                  type="number"
                  required
                  min={Math.max(1, editingDue.amountPaid)}
                  step="0.01"
                  value={editingDue.totalAmount}
                  onChange={(e) =>
                    setEditingDue((p) =>
                      p ? { ...p, totalAmount: Math.max(1, Number(e.target.value) || 0) } : p
                    )
                  }
                  className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Description</label>
                <input
                  type="text"
                  value={editingDue.description}
                  onChange={(e) =>
                    setEditingDue((p) => (p ? { ...p, description: e.target.value } : p))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={editingDue.notes}
                  onChange={(e) =>
                    setEditingDue((p) => (p ? { ...p, notes: e.target.value } : p))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingDue(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-[#23084E]">
              Delete Clinic Bill Due?
            </h3>
            <p className="text-xs text-[#4D3F68] leading-relaxed">
              Permanently delete <strong>{confirmDelete.billRef} · {confirmDelete.vendorName}</strong> (
              {formatMoney(currency, confirmDelete.totalAmount)})? Any payments already logged as Clinic Expenses will stay intact in the ledger.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
