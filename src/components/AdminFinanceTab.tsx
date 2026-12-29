import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Edit3,
  IndianRupee,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { AdminBillDuesSection } from './AdminBillDuesSection';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  absorbSnapshotDeletedIds,
  canSyncWithFirestore,
  cloudDeleteExpense,
  cloudDeleteIncome,
  cloudDeleteInvoice,
  cloudUpsertExpense,
  cloudUpsertIncome,
  cloudUpsertInvoice,
  fetchAllClinicCloudData,
  mergeDeskSnapshots,
  readLocalDeskBackup,
  recordDeletedIds,
  stripDeletedFromSnapshot,
  writeLocalDeskBackup,
} from '../lib/clinicFirestoreSync';
import type {
  ClinicIncomeCategory,
  ClinicIncomeRecord,
  DeskExpenseRecord,
  DeskStoreSnapshot,
  ExpenseCategory,
  PatientInvoiceRecord,
  PaymentMethod,
} from '../types/clinicDesk';

interface AdminFinanceTabProps {
  adminToken: string;
  cms: ClinicCmsConfig;
  cloudSyncRevision?: number;
}

type DatePreset = 'all' | 'today' | 'month' | 'custom';
type LedgerTypeFilter = 'all' | 'income' | 'expense';

interface UnifiedLedgerEntry {
  id: string;
  source: 'invoice' | 'manual_income' | 'expense';
  type: 'income' | 'expense';
  date: string;
  category: string;
  description: string;
  party: string;
  method: string;
  reference: string;
  amount: number;
  recordedBy: string;
  rawIncome?: ClinicIncomeRecord;
  rawExpense?: DeskExpenseRecord;
  rawInvoice?: PatientInvoiceRecord;
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Consumables',
  'Equipment',
  'Utilities',
  'Staff Conveyance',
  'Rent & Facility',
  'Salary & Stipend',
  'Marketing',
  'Inventory Restock',
  'Other',
];

const INCOME_CATEGORIES: ClinicIncomeCategory[] = [
  'Consultation',
  'Therapy Package',
  'Home Visit',
  'Equipment Sale',
  'Insurance Claim',
  'Other',
];

const PAYMENT_METHODS: PaymentMethod[] = ['UPI', 'Cash', 'Card', 'Bank Transfer', 'Insurance'];
const EXPENSE_METHODS: DeskExpenseRecord['paidVia'][] = ['Cash', 'UPI', 'Card', 'Bank Transfer'];

function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function monthStartYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

function formatMoney(currency: string, val: number): string {
  const n = Number(val) || 0;
  return `${currency}${n.toLocaleString('en-IN', {
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function AdminFinanceTab({
  adminToken,
  cms,
  cloudSyncRevision = 0,
}: AdminFinanceTabProps) {
  const { isAdmin } = useFirebase();
  const currency = cms.deskPortal?.currencySymbol || '₹';

  const [snapshot, setSnapshot] = useState<DeskStoreSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customStart, setCustomStart] = useState<string>(monthStartYmd());
  const [customEnd, setCustomEnd] = useState<string>(todayYmd());
  const [typeFilter, setTypeFilter] = useState<LedgerTypeFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Sub-view switcher (Income/Expense Ledger vs Clinic-Side Bill Dues)
  const [subView, setSubView] = useState<'ledger' | 'bill_dues'>('ledger');

  // Quick Entry Switcher
  const [entryMode, setEntryMode] = useState<'income' | 'expense'>('expense');
  const [savingEntry, setSavingEntry] = useState<boolean>(false);

  // Income Form
  const [incomeForm, setIncomeForm] = useState({
    incomeDate: todayYmd(),
    category: 'Consultation' as ClinicIncomeCategory,
    description: '',
    amount: '',
    receivedVia: 'UPI' as PaymentMethod,
    patientName: '',
    reference: '',
  });
  const [editingIncome, setEditingIncome] = useState<ClinicIncomeRecord | null>(null);

  // Expense Form
  const [expenseForm, setExpenseForm] = useState({
    expenseDate: todayYmd(),
    category: 'Consumables' as ExpenseCategory,
    description: '',
    amount: '',
    paidVia: 'Cash' as DeskExpenseRecord['paidVia'],
  });
  const [editingExpense, setEditingExpense] = useState<DeskExpenseRecord | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<PatientInvoiceRecord | null>(null);

  // In-app delete confirmation
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'income'; item: ClinicIncomeRecord; label: string; amount: number }
    | { kind: 'expense'; item: DeskExpenseRecord; label: string; amount: number }
    | { kind: 'invoice'; item: PatientInvoiceRecord; label: string; amount: number }
    | null
  >(null);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  }, []);

  const loadFinanceData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/desk/snapshot', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const serverData = res.ok ? ((await res.json()) as DeskStoreSnapshot) : null;
      if (serverData) absorbSnapshotDeletedIds(serverData);
      const localBackup = readLocalDeskBackup();
      let merged = mergeDeskSnapshots(serverData, localBackup);
      if (canSyncWithFirestore(isAdmin)) {
        try {
          const cloudRes = await fetchAllClinicCloudData();
          merged = mergeDeskSnapshots(cloudRes.snapshot, merged);
        } catch {
          // keep server + local merged if cloud fetch transiently fails
        }
      }
      const cleaned = stripDeletedFromSnapshot(merged);
      setSnapshot(cleaned);
      writeLocalDeskBackup(cleaned);
    } catch {
      const localBackup = readLocalDeskBackup();
      if (localBackup) {
        setSnapshot(stripDeletedFromSnapshot(localBackup));
      } else {
        notify('err', 'Network error loading clinic finance ledger.');
      }
    } finally {
      setLoading(false);
    }
  }, [adminToken, isAdmin, notify]);

  useEffect(() => {
    void loadFinanceData();
  }, [loadFinanceData, cloudSyncRevision]);

  const resolvedRange = useMemo(() => {
    const today = todayYmd();
    if (datePreset === 'all') {
      return { start: '0000-01-01', end: '9999-12-31', label: 'All Time' };
    }
    if (datePreset === 'today') {
      return { start: today, end: today, label: `Today (${today})` };
    }
    if (datePreset === 'month') {
      return {
        start: monthStartYmd(),
        end: today.slice(0, 8) + '31',
        label: 'This Month',
      };
    }
    const [s, e] =
      customStart <= customEnd ? [customStart, customEnd] : [customEnd, customStart];
    return { start: s, end: e, label: `${s} to ${e}` };
  }, [datePreset, customStart, customEnd]);

  // Combine Invoice Payments + Manual Clinic Income + Clinic Expenses
  const allEntries = useMemo<UnifiedLedgerEntry[]>(() => {
    if (!snapshot) return [];
    const list: UnifiedLedgerEntry[] = [];

    for (const inv of snapshot.invoices || []) {
      if (inv.paymentStatus === 'void') continue;
      for (const pay of inv.payments || []) {
        const payDate = (pay.recordedAt || inv.visitDate || '').slice(0, 10);
        list.push({
          id: `inv-${inv.id}-${pay.id}`,
          source: 'invoice',
          type: 'income',
          date: payDate,
          category: inv.packageType || 'Patient Billing',
          description: `${inv.invoiceNumber} · ${inv.serviceTitle}`,
          party: `${inv.patientName} (${inv.patientCode})`,
          method: pay.method,
          reference: pay.reference || inv.invoiceNumber,
          amount: Number(pay.amount) || 0,
          recordedBy: pay.recordedBy || 'Clinic Desk',
          rawInvoice: inv,
        });
      }
    }

    for (const inc of snapshot.incomes || []) {
      list.push({
        id: `inc-${inc.id}`,
        source: 'manual_income',
        type: 'income',
        date: inc.incomeDate,
        category: inc.category,
        description: inc.description,
        party: inc.patientName || 'Clinic Direct',
        method: inc.receivedVia,
        reference: inc.reference || 'Manual Income',
        amount: Number(inc.amount) || 0,
        recordedBy: inc.recordedBy,
        rawIncome: inc,
      });
    }

    for (const ex of snapshot.expenses || []) {
      list.push({
        id: `exp-${ex.id}`,
        source: 'expense',
        type: 'expense',
        date: ex.expenseDate,
        category: ex.category,
        description: ex.description,
        party: 'Clinic Expense',
        method: ex.paidVia,
        reference: 'Voucher / Petty Cash',
        amount: Number(ex.amount) || 0,
        recordedBy: ex.recordedBy,
        rawExpense: ex,
      });
    }

    return list.sort((a, b) => b.date.localeCompare(a.date));
  }, [snapshot]);

  const dateFilteredEntries = useMemo(() => {
    return allEntries.filter(
      (entry) => entry.date >= resolvedRange.start && entry.date <= resolvedRange.end
    );
  }, [allEntries, resolvedRange]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    allEntries.forEach((e) => set.add(e.category));
    return Array.from(set).sort();
  }, [allEntries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dateFilteredEntries.filter((e) => {
      if (typeFilter !== 'all' && e.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (methodFilter !== 'all' && e.method !== methodFilter) return false;
      if (!q) return true;
      return (
        e.description.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.party.toLowerCase().includes(q) ||
        e.reference.toLowerCase().includes(q) ||
        e.recordedBy.toLowerCase().includes(q)
      );
    });
  }, [dateFilteredEntries, typeFilter, categoryFilter, methodFilter, searchQuery]);

  const metrics = useMemo(() => {
    const billedIncome = dateFilteredEntries
      .filter((e) => e.source === 'invoice')
      .reduce((s, e) => s + e.amount, 0);
    const manualIncome = dateFilteredEntries
      .filter((e) => e.source === 'manual_income')
      .reduce((s, e) => s + e.amount, 0);
    const totalIncome = billedIncome + manualIncome;
    const totalExpenses = dateFilteredEntries
      .filter((e) => e.type === 'expense')
      .reduce((s, e) => s + e.amount, 0);
    const netProfit = totalIncome - totalExpenses;

    const outstandingDues = (snapshot?.invoices || [])
      .filter((i) => i.paymentStatus !== 'void')
      .reduce((s, i) => s + (Number(i.balanceDue) || 0), 0);

    // Expense breakdown by category for the filtered window
    const expenseByCat = new Map<string, number>();
    for (const e of dateFilteredEntries) {
      if (e.type === 'expense') {
        expenseByCat.set(e.category, (expenseByCat.get(e.category) || 0) + e.amount);
      }
    }
    const topExpenseCategories = Array.from(expenseByCat.entries())
      .map(([category, total]) => ({ category, total }))
      .sort((a, b) => b.total - a.total);

    return {
      billedIncome,
      manualIncome,
      totalIncome,
      totalExpenses,
      netProfit,
      outstandingDues,
      topExpenseCategories,
    };
  }, [dateFilteredEntries, snapshot?.invoices]);

  const handleAddIncome = async (e: FormEvent) => {
    e.preventDefault();
    setSavingEntry(true);
    try {
      const res = await fetch('/api/admin/desk/incomes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          ...incomeForm,
          amount: Number(incomeForm.amount) || 0,
        }),
      });
      const data = (await res.json()) as ClinicIncomeRecord & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not record income entry.');
        return;
      }
      setSnapshot((prev) => {
        const next = prev
          ? { ...prev, incomes: [data, ...(prev.incomes || [])] }
          : prev;
        if (next) writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertIncome(data).catch(() => undefined);
      }
      setIncomeForm((prev) => ({
        ...prev,
        description: '',
        amount: '',
        patientName: '',
        reference: '',
      }));
      notify('ok', `Recorded clinic income of ${formatMoney(currency, data.amount)}.`);
    } catch {
      notify('err', 'Network error saving income record.');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleSaveEditedIncome = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingIncome) return;
    setSavingEntry(true);
    try {
      const res = await fetch(`/api/admin/desk/incomes/${editingIncome.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(editingIncome),
      });
      const data = (await res.json()) as ClinicIncomeRecord & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not update income record.');
        return;
      }
      setSnapshot((prev) => {
        if (!prev) return prev;
        const next = {
          ...prev,
          incomes: (prev.incomes || []).map((i) => (i.id === data.id ? data : i)),
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        await cloudUpsertIncome(data).catch(() => undefined);
      }
      setEditingIncome(null);
      notify('ok', 'Income entry updated.');
    } catch {
      notify('err', 'Network error updating income entry.');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleAddExpense = async (e: FormEvent) => {
    e.preventDefault();
    setSavingEntry(true);
    try {
      const res = await fetch('/api/desk/expenses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          ...expenseForm,
          amount: Number(expenseForm.amount) || 0,
        }),
      });
      const data = (await res.json()) as DeskExpenseRecord & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not record expense entry.');
        return;
      }
      setSnapshot((prev) => {
        const next = prev
          ? { ...prev, expenses: [data, ...(prev.expenses || [])] }
          : prev;
        if (next) writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        await cloudUpsertExpense(data).catch(() => undefined);
      }
      setExpenseForm((prev) => ({
        ...prev,
        description: '',
        amount: '',
      }));
      notify('ok', `Logged clinic expense of ${formatMoney(currency, data.amount)}.`);
    } catch {
      notify('err', 'Network error saving expense.');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleSaveEditedExpense = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingExpense) return;
    setSavingEntry(true);
    try {
      const res = await fetch(`/api/desk/expenses/${editingExpense.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          ...editingExpense,
          updatedAt: new Date().toISOString(),
        }),
      });
      const data = (await res.json()) as DeskExpenseRecord & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not update expense.');
        return;
      }
      setSnapshot((prev) => {
        if (!prev) return prev;
        const next = {
          ...prev,
          expenses: (prev.expenses || []).map((ex) => (ex.id === data.id ? data : ex)),
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        await cloudUpsertExpense(data).catch(() => undefined);
      }
      setEditingExpense(null);
      notify('ok', 'Expense entry updated.');
    } catch {
      notify('err', 'Network error updating expense.');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleSaveEditedInvoice = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingInvoice) return;
    setSavingEntry(true);
    try {
      const nextTotal = Math.max(0, Number(editingInvoice.totalAmount) || 0);
      const nextPaid = Math.min(nextTotal, Math.max(0, Number(editingInvoice.amountPaid) || 0));
      const payload = {
        patientName: editingInvoice.patientName,
        serviceTitle: editingInvoice.serviceTitle,
        visitDate: editingInvoice.visitDate,
        packageType: editingInvoice.packageType,
        paymentMethod: editingInvoice.paymentMethod,
        notes: editingInvoice.notes,
        items: [
          {
            description: editingInvoice.serviceTitle || 'Physiotherapy Charge',
            qty: 1,
            unitPrice: nextTotal,
            total: nextTotal,
          },
        ],
        discountAmount: 0,
        taxPercent: 0,
        amountPaid: nextPaid,
      };
      const res = await fetch(`/api/desk/invoices/${editingInvoice.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as PatientInvoiceRecord & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not update patient bill.');
        return;
      }
      setSnapshot((prev) => {
        if (!prev) return prev;
        const next = {
          ...prev,
          invoices: (prev.invoices || []).map((inv) => (inv.id === data.id ? data : inv)),
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        await cloudUpsertInvoice(data).catch(() => undefined);
      }
      setEditingInvoice(null);
      notify('ok', `Updated patient bill ${data.invoiceNumber}.`);
    } catch {
      notify('err', 'Network error updating patient bill.');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleExecuteDelete = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    const collectionKey =
      target.kind === 'income'
        ? 'incomes'
        : target.kind === 'expense'
          ? 'expenses'
          : 'invoices';
    try {
      // Record permanent delete tombstone immediately so stale caches/cloud pulls cannot resurrect it
      recordDeletedIds(collectionKey, [target.item.id]);

      const endpoint =
        target.kind === 'income'
          ? `/api/admin/desk/incomes/${target.item.id}`
          : target.kind === 'expense'
            ? `/api/desk/expenses/${target.item.id}`
            : `/api/desk/invoices/${target.item.id}`;
      const res = await fetch(endpoint, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok && res.status !== 404) {
        notify('err', 'Unable to delete financial record.');
        return;
      }
      setSnapshot((prev) => {
        if (!prev) return prev;
        const next =
          target.kind === 'income'
            ? {
                ...prev,
                incomes: (prev.incomes || []).filter((i) => i.id !== target.item.id),
              }
            : target.kind === 'expense'
              ? {
                  ...prev,
                  expenses: (prev.expenses || []).filter((ex) => ex.id !== target.item.id),
                }
              : {
                  ...prev,
                  invoices: (prev.invoices || []).filter((inv) => inv.id !== target.item.id),
                };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        if (target.kind === 'income') {
          await cloudDeleteIncome(target.item.id).catch(() => undefined);
        } else if (target.kind === 'expense') {
          await cloudDeleteExpense(target.item.id).catch(() => undefined);
        } else {
          await cloudDeleteInvoice(target.item.id).catch(() => undefined);
        }
      }
      setConfirmDelete(null);
      notify(
        'ok',
        target.kind === 'invoice'
          ? 'Patient bill permanently deleted from ledger.'
          : 'Financial entry permanently deleted from ledger.'
      );
    } catch {
      notify('err', 'Network error removing entry.');
    }
  };

  const exportFinanceCsv = () => {
    const esc = (v: string | number) => {
      const s = String(v ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      ['Clinic Income & Expense Ledger', cms.clinicProfile.brandName.en, resolvedRange.label]
        .map(esc)
        .join(','),
      [
        'Date',
        'Type',
        'Source',
        'Category',
        'Description',
        'Party / Patient',
        'Payment Method',
        'Reference',
        'Amount',
        'Recorded By',
      ]
        .map(esc)
        .join(','),
      ...filteredEntries.map((row) =>
        [
          row.date,
          row.type === 'income' ? 'Income' : 'Expense',
          row.source === 'invoice'
            ? 'Patient Bill'
            : row.source === 'manual_income'
              ? 'Manual Income'
              : 'Clinic Expense',
          row.category,
          row.description,
          row.party,
          row.method,
          row.reference,
          row.type === 'income' ? row.amount : -row.amount,
          row.recordedBy,
        ]
          .map(esc)
          .join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `clinic-finance-ledger-${todayYmd()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    notify('ok', `Exported ${filteredEntries.length} ledger rows to CSV.`);
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div
          role="status"
          className={`no-print rounded-xl px-4 py-3 border text-xs font-medium flex items-center gap-2 ${
            toast.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header Action Bar */}
      <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[#23084E] flex items-center gap-2">
            <Wallet className="w-5 h-5 text-[#5B21B6]" />
            <span>Clinic Expenses &amp; Income Management</span>
          </h2>
          <p className="text-xs text-[#4D3F68] mt-0.5">
            Track patient billing collections, direct clinic income, operational expenses, and net cashflow.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadFinanceData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5DDF5] bg-[#FAF8FF] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#5B21B6] ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={exportFinanceCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5DDF5] bg-[#FAF8FF] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
          >
            <Download className="w-3.5 h-3.5 text-[#5B21B6]" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#23084E] hover:bg-[#5B21B6] text-white text-xs font-semibold"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Statement
          </button>
        </div>
      </div>

      {/* Sub-View Switcher: Ledger vs Clinic Bill Dues */}
      <div className="no-print flex flex-wrap items-center gap-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-2xl p-1.5">
        <button
          type="button"
          onClick={() => setSubView('ledger')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
            subView === 'ledger'
              ? 'bg-[#23084E] text-white'
              : 'text-[#4D3F68] hover:text-[#23084E]'
          }`}
        >
          <Wallet className="w-4 h-4" />
          <span>Income &amp; Expense Ledger</span>
        </button>
        <button
          type="button"
          onClick={() => setSubView('bill_dues')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
            subView === 'bill_dues'
              ? 'bg-[#5B21B6] text-white'
              : 'text-[#4D3F68] hover:text-[#23084E]'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>
            Clinic Bill Dues &amp; Payables (
            {(snapshot?.billDues || []).filter((d) => d.balanceDue > 0).length} due)
          </span>
        </button>
      </div>

      {subView === 'bill_dues' ? (
        <AdminBillDuesSection
          adminToken={adminToken}
          cms={cms}
          snapshot={snapshot}
          setSnapshot={setSnapshot}
          notify={notify}
        />
      ) : (
        <>
      {/* 4 Financial KPI Summary Cards */}
      <div className="printable-clinic-report space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#4D3F68]">
              <span>Total Clinic Income ({resolvedRange.label})</span>
              <ArrowUpRight className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1.5">
              {formatMoney(currency, metrics.totalIncome)}
            </div>
            <div className="text-[11px] text-[#4D3F68] mt-1 tabular-nums">
              Bills {formatMoney(currency, metrics.billedIncome)} · Direct{' '}
              {formatMoney(currency, metrics.manualIncome)}
            </div>
          </div>

          <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#4D3F68]">
              <span>Total Expenses ({resolvedRange.label})</span>
              <ArrowDownRight className="w-4 h-4 text-red-600" />
            </div>
            <div className="font-mono text-2xl font-bold text-red-700 tabular-nums mt-1.5">
              {formatMoney(currency, metrics.totalExpenses)}
            </div>
            <div className="text-[11px] text-[#4D3F68] mt-1 tabular-nums">
              {dateFilteredEntries.filter((e) => e.type === 'expense').length} expense voucher(s)
            </div>
          </div>

          <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#4D3F68]">
              <span>Net Profit / Cashflow</span>
              <IndianRupee className="w-4 h-4 text-[#5B21B6]" />
            </div>
            <div
              className={`font-mono text-2xl font-bold tabular-nums mt-1.5 ${
                metrics.netProfit >= 0 ? 'text-[#23084E]' : 'text-red-700'
              }`}
            >
              {formatMoney(currency, metrics.netProfit)}
            </div>
            <div className="text-[11px] text-[#5B21B6] mt-1">
              {metrics.netProfit >= 0 ? 'Positive operating margin' : 'Expenses exceed income'}
            </div>
          </div>

          <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5">
            <div className="text-xs font-medium text-[#4D3F68]">Pending Patient Invoice Dues</div>
            <div className="font-mono text-2xl font-bold text-amber-700 tabular-nums mt-1.5">
              {formatMoney(currency, metrics.outstandingDues)}
            </div>
            <div className="text-[11px] text-[#4D3F68] mt-1">
              Receivable across unpaid / partial bills
            </div>
          </div>
        </div>

        {/* Left: Add Income / Expense Form | Right: Expense Category Breakdown + Ledger */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Entry Form Panel */}
          <div className="no-print xl:col-span-4 bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-4">
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl">
              <button
                type="button"
                onClick={() => setEntryMode('expense')}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                  entryMode === 'expense'
                    ? 'bg-red-600 text-white'
                    : 'text-[#4D3F68] hover:text-[#23084E]'
                }`}
              >
                Log Expense
              </button>
              <button
                type="button"
                onClick={() => setEntryMode('income')}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                  entryMode === 'income'
                    ? 'bg-emerald-600 text-white'
                    : 'text-[#4D3F68] hover:text-[#23084E]'
                }`}
              >
                Log Income
              </button>
            </div>

            {entryMode === 'expense' ? (
              <form onSubmit={(e) => void handleAddExpense(e)} className="space-y-3 text-xs">
                <h3 className="font-display text-base font-bold text-[#23084E]">
                  Record Clinic Expense
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-[#23084E] mb-1">Date *</label>
                    <input
                      type="date"
                      required
                      value={expenseForm.expenseDate}
                      onChange={(e) =>
                        setExpenseForm((p) => ({ ...p, expenseDate: e.target.value }))
                      }
                      className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#23084E] mb-1">Paid Via</label>
                    <select
                      value={expenseForm.paidVia}
                      onChange={(e) =>
                        setExpenseForm((p) => ({
                          ...p,
                          paidVia: e.target.value as DeskExpenseRecord['paidVia'],
                        }))
                      }
                      className="w-full px-2.5 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    >
                      {EXPENSE_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#23084E] mb-1">Category</label>
                  <select
                    value={expenseForm.category}
                    onChange={(e) =>
                      setExpenseForm((p) => ({
                        ...p,
                        category: e.target.value as ExpenseCategory,
                      }))
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#23084E] mb-1">
                    Description *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={140}
                    value={expenseForm.description}
                    onChange={(e) =>
                      setExpenseForm((p) => ({ ...p, description: e.target.value }))
                    }
                    placeholder="e.g. Clinic monthly rent, Ultrasound gel, Electricity bill"
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#23084E] mb-1">
                    Amount ({currency}) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    step="0.01"
                    value={expenseForm.amount}
                    onChange={(e) => setExpenseForm((p) => ({ ...p, amount: e.target.value }))}
                    placeholder="0.00"
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingEntry}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  {savingEntry ? 'Saving Expense...' : 'Add Clinic Expense'}
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleAddIncome(e)} className="space-y-3 text-xs">
                <h3 className="font-display text-base font-bold text-[#23084E]">
                  Record Clinic Income
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-[#23084E] mb-1">Date *</label>
                    <input
                      type="date"
                      required
                      value={incomeForm.incomeDate}
                      onChange={(e) =>
                        setIncomeForm((p) => ({ ...p, incomeDate: e.target.value }))
                      }
                      className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#23084E] mb-1">
                      Received Via
                    </label>
                    <select
                      value={incomeForm.receivedVia}
                      onChange={(e) =>
                        setIncomeForm((p) => ({
                          ...p,
                          receivedVia: e.target.value as PaymentMethod,
                        }))
                      }
                      className="w-full px-2.5 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#23084E] mb-1">Category</label>
                  <select
                    value={incomeForm.category}
                    onChange={(e) =>
                      setIncomeForm((p) => ({
                        ...p,
                        category: e.target.value as ClinicIncomeCategory,
                      }))
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {INCOME_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#23084E] mb-1">
                    Description *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={140}
                    value={incomeForm.description}
                    onChange={(e) =>
                      setIncomeForm((p) => ({ ...p, description: e.target.value }))
                    }
                    placeholder="e.g. Knee brace sale, Home visit fee, Insurance settlement"
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-[#23084E] mb-1">
                      Amount ({currency}) *
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      step="0.01"
                      value={incomeForm.amount}
                      onChange={(e) => setIncomeForm((p) => ({ ...p, amount: e.target.value }))}
                      placeholder="0.00"
                      className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#23084E] mb-1">
                      Reference No.
                    </label>
                    <input
                      type="text"
                      value={incomeForm.reference}
                      onChange={(e) =>
                        setIncomeForm((p) => ({ ...p, reference: e.target.value }))
                      }
                      placeholder="UPI / Receipt #"
                      className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#23084E] mb-1">
                    Patient / Payer Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={incomeForm.patientName}
                    onChange={(e) =>
                      setIncomeForm((p) => ({ ...p, patientName: e.target.value }))
                    }
                    placeholder="Optional patient or insurer name"
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingEntry}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  {savingEntry ? 'Saving Income...' : 'Add Clinic Income'}
                </button>
              </form>
            )}

            {/* Category Expense Spend Summary */}
            {metrics.topExpenseCategories.length > 0 && (
              <div className="pt-4 border-t border-[#E5DDF5] space-y-2.5">
                <div className="text-xs font-bold text-[#23084E]">
                  Expense Breakdown ({resolvedRange.label})
                </div>
                <div className="space-y-2">
                  {metrics.topExpenseCategories.map((cat) => {
                    const pct = Math.round(
                      (cat.total / Math.max(1, metrics.totalExpenses)) * 100
                    );
                    return (
                      <div key={cat.category} className="text-xs space-y-1">
                        <div className="flex justify-between">
                          <span className="text-[#4D3F68]">{cat.category}</span>
                          <span className="font-mono font-semibold text-[#23084E] tabular-nums">
                            {formatMoney(currency, cat.total)} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 bg-[#F3EEFC] rounded-sm overflow-hidden">
                          <div className="h-full bg-[#5B21B6]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Unified Ledger & Filter Toolbar */}
          <div className="xl:col-span-8 bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-4">
            <div className="no-print space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['today', 'Today'],
                      ['month', 'This Month'],
                      ['all', 'All Time'],
                      ['custom', 'Custom Range'],
                    ] as [DatePreset, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setDatePreset(id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        datePreset === id
                          ? 'bg-[#23084E] text-white'
                          : 'bg-[#FAF8FF] border border-[#E5DDF5] text-[#4D3F68] hover:border-[#5B21B6]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg">
                  {(
                    [
                      ['all', 'All Entries'],
                      ['income', 'Income'],
                      ['expense', 'Expenses'],
                    ] as [LedgerTypeFilter, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTypeFilter(id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        typeFilter === id
                          ? 'bg-[#5B21B6] text-white'
                          : 'text-[#4D3F68] hover:text-[#23084E]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                <div className="relative sm:col-span-2 lg:col-span-2">
                  <Search className="w-3.5 h-3.5 text-[#4D3F68] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search description, invoice, patient, reference..."
                    className="w-full pl-8 pr-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                  />
                </div>

                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                >
                  <option value="all">All Categories</option>
                  {availableCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <select
                  value={methodFilter}
                  onChange={(e) => setMethodFilter(e.target.value)}
                  className="px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                >
                  <option value="all">All Payment Modes</option>
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>

                {datePreset === 'custom' && (
                  <>
                    <input
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                    <input
                      type="date"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </>
                )}
              </div>
            </div>

            <div className="border border-[#E5DDF5] rounded-xl overflow-x-auto">
              <div className="px-4 py-3 bg-[#FAF8FF] border-b border-[#E5DDF5] flex items-center justify-between text-xs">
                <span className="font-bold text-[#23084E]">
                  Unified Ledger ({filteredEntries.length} Entries)
                </span>
                <span className="font-mono text-[#4D3F68] tabular-nums">
                  {resolvedRange.label}
                </span>
              </div>

              {loading && !snapshot ? (
                <div className="p-6 space-y-2.5">
                  {[1, 2, 3, 4].map((row) => (
                    <div
                      key={row}
                      className="h-10 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] animate-pulse"
                    />
                  ))}
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-[#E5DDF5] text-[#4D3F68] bg-white">
                      <th className="py-2.5 px-3 font-semibold">Date</th>
                      <th className="py-2.5 px-3 font-semibold">Category</th>
                      <th className="py-2.5 px-3 font-semibold">Details &amp; Party</th>
                      <th className="py-2.5 px-3 font-semibold">Mode</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                      <th className="no-print py-2.5 px-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3EEFC]">
                    {filteredEntries.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-[#4D3F68]">
                          No income or expense records match this filter. Log an entry on the left.
                        </td>
                      </tr>
                    ) : (
                      filteredEntries.map((row) => (
                        <tr key={row.id} className="hover:bg-[#FAF8FF]/70">
                          <td className="py-2.5 px-3 font-mono text-[#4D3F68] tabular-nums whitespace-nowrap">
                            {row.date}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md font-semibold text-[11px] ${
                                row.type === 'income'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-red-50 text-red-700 border border-red-200'
                              }`}
                            >
                              {row.category}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-[#170F26]">{row.description}</div>
                            <div className="text-[11px] text-[#4D3F68]">
                              {row.party} · {row.reference}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-[#4D3F68] whitespace-nowrap">
                            {row.method}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                              row.type === 'income' ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {row.type === 'income' ? '+' : '-'}
                            {formatMoney(currency, row.amount)}
                          </td>
                          <td className="no-print py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-stretch gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  if (row.rawIncome) setEditingIncome(row.rawIncome);
                                  if (row.rawExpense) setEditingExpense(row.rawExpense);
                                  if (row.rawInvoice) setEditingInvoice({ ...row.rawInvoice });
                                }}
                                aria-label={`Edit ${row.description}`}
                                title={
                                  row.source === 'invoice'
                                    ? 'Edit patient bill & payment'
                                    : 'Edit entry'
                                }
                                className="inline-flex flex-col items-center justify-center gap-0.5 px-2 py-1 min-w-[42px] rounded-lg border border-[#E5DDF5] hover:border-[#5B21B6] text-[10px] leading-none font-semibold text-[#23084E] transition-colors"
                              >
                                <span>Edit</span>
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (row.rawIncome) {
                                    setConfirmDelete({
                                      kind: 'income',
                                      item: row.rawIncome,
                                      label: row.rawIncome.description,
                                      amount: row.rawIncome.amount,
                                    });
                                  } else if (row.rawExpense) {
                                    setConfirmDelete({
                                      kind: 'expense',
                                      item: row.rawExpense,
                                      label: row.rawExpense.description,
                                      amount: row.rawExpense.amount,
                                    });
                                  } else if (row.rawInvoice) {
                                    setConfirmDelete({
                                      kind: 'invoice',
                                      item: row.rawInvoice,
                                      label: `${row.rawInvoice.invoiceNumber} · ${row.rawInvoice.patientName}`,
                                      amount: row.rawInvoice.totalAmount,
                                    });
                                  }
                                }}
                                aria-label={`Delete ${row.description}`}
                                title={
                                  row.source === 'invoice'
                                    ? 'Permanently delete patient bill'
                                    : 'Permanently delete entry'
                                }
                                className="inline-flex flex-col items-center justify-center gap-0.5 px-2 py-1 min-w-[46px] rounded-lg border border-red-200 hover:bg-red-50 text-[10px] leading-none font-semibold text-red-700 transition-colors"
                              >
                                <span>Delete</span>
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>
      </>
      )}

      {/* Edit Income Modal */}
      {editingIncome && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Edit Clinic Income Entry
              </h3>
              <button
                type="button"
                onClick={() => setEditingIncome(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEditedIncome(e)} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={editingIncome.incomeDate}
                    onChange={(e) =>
                      setEditingIncome((p) => (p ? { ...p, incomeDate: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Received Via</label>
                  <select
                    value={editingIncome.receivedVia}
                    onChange={(e) =>
                      setEditingIncome((p) =>
                        p ? { ...p, receivedVia: e.target.value as PaymentMethod } : p
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Category</label>
                <select
                  value={editingIncome.category}
                  onChange={(e) =>
                    setEditingIncome((p) =>
                      p ? { ...p, category: e.target.value as ClinicIncomeCategory } : p
                    )
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                >
                  {INCOME_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Description</label>
                <input
                  type="text"
                  required
                  value={editingIncome.description}
                  onChange={(e) =>
                    setEditingIncome((p) => (p ? { ...p, description: e.target.value } : p))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Amount ({currency})</label>
                  <input
                    type="number"
                    required
                    min={1}
                    step="0.01"
                    value={editingIncome.amount}
                    onChange={(e) =>
                      setEditingIncome((p) =>
                        p ? { ...p, amount: Math.max(1, Number(e.target.value) || 0) } : p
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Reference</label>
                  <input
                    type="text"
                    value={editingIncome.reference}
                    onChange={(e) =>
                      setEditingIncome((p) => (p ? { ...p, reference: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingIncome(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEntry}
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Expense Modal */}
      {editingExpense && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Edit Clinic Expense Entry
              </h3>
              <button
                type="button"
                onClick={() => setEditingExpense(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEditedExpense(e)} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={editingExpense.expenseDate}
                    onChange={(e) =>
                      setEditingExpense((p) => (p ? { ...p, expenseDate: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Paid Via</label>
                  <select
                    value={editingExpense.paidVia}
                    onChange={(e) =>
                      setEditingExpense((p) =>
                        p
                          ? { ...p, paidVia: e.target.value as DeskExpenseRecord['paidVia'] }
                          : p
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {EXPENSE_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Category</label>
                <select
                  value={editingExpense.category}
                  onChange={(e) =>
                    setEditingExpense((p) =>
                      p ? { ...p, category: e.target.value as ExpenseCategory } : p
                    )
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Description</label>
                <input
                  type="text"
                  required
                  value={editingExpense.description}
                  onChange={(e) =>
                    setEditingExpense((p) => (p ? { ...p, description: e.target.value } : p))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Amount ({currency})</label>
                <input
                  type="number"
                  required
                  min={1}
                  step="0.01"
                  value={editingExpense.amount}
                  onChange={(e) =>
                    setEditingExpense((p) =>
                      p ? { ...p, amount: Math.max(1, Number(e.target.value) || 0) } : p
                    )
                  }
                  className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingExpense(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEntry}
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Patient Bill (Auto Bill Income) Modal */}
      {editingInvoice && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Edit Patient Bill · {editingInvoice.invoiceNumber}
              </h3>
              <button
                type="button"
                onClick={() => setEditingInvoice(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEditedInvoice(e)} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Bill Date</label>
                  <input
                    type="date"
                    required
                    value={editingInvoice.visitDate}
                    onChange={(e) =>
                      setEditingInvoice((p) => (p ? { ...p, visitDate: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Payment Mode</label>
                  <select
                    value={editingInvoice.paymentMethod}
                    onChange={(e) =>
                      setEditingInvoice((p) =>
                        p ? { ...p, paymentMethod: e.target.value as PaymentMethod } : p
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Patient Name</label>
                <input
                  type="text"
                  required
                  value={editingInvoice.patientName}
                  onChange={(e) =>
                    setEditingInvoice((p) => (p ? { ...p, patientName: e.target.value } : p))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Service / Description</label>
                <input
                  type="text"
                  required
                  value={editingInvoice.serviceTitle}
                  onChange={(e) =>
                    setEditingInvoice((p) => (p ? { ...p, serviceTitle: e.target.value } : p))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Total Bill ({currency})</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.01"
                    value={editingInvoice.totalAmount}
                    onChange={(e) => {
                      const nextTotal = Math.max(0, Number(e.target.value) || 0);
                      setEditingInvoice((p) =>
                        p
                          ? {
                              ...p,
                              totalAmount: nextTotal,
                              amountPaid: Math.min(p.amountPaid, nextTotal),
                            }
                          : p
                      );
                    }}
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Amount Paid ({currency})</label>
                  <input
                    type="number"
                    required
                    min={0}
                    max={editingInvoice.totalAmount}
                    step="0.01"
                    value={editingInvoice.amountPaid}
                    onChange={(e) =>
                      setEditingInvoice((p) =>
                        p
                          ? {
                              ...p,
                              amountPaid: Math.min(
                                p.totalAmount,
                                Math.max(0, Number(e.target.value) || 0)
                              ),
                            }
                          : p
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Notes</label>
                <input
                  type="text"
                  value={editingInvoice.notes || ''}
                  onChange={(e) =>
                    setEditingInvoice((p) => (p ? { ...p, notes: e.target.value } : p))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingInvoice(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEntry}
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  Save Bill Changes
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
              Delete{' '}
              {confirmDelete.kind === 'income'
                ? 'Income'
                : confirmDelete.kind === 'expense'
                  ? 'Expense'
                  : 'Patient Bill'}{' '}
              Record?
            </h3>
            <p className="text-xs text-[#4D3F68] leading-relaxed">
              Permanently delete <strong>{confirmDelete.label}</strong> (
              {formatMoney(currency, confirmDelete.amount)})? This cannot reappear after refresh and updates net cashflow immediately.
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
                onClick={() => void handleExecuteDelete()}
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
