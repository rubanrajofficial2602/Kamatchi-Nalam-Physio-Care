import { Dispatch, FormEvent, SetStateAction, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Download,
  FileEdit,
  IndianRupee,
  Plus,
  Printer,
  Receipt,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  canSyncWithFirestore,
  cloudDeleteExpense,
  cloudUpsertExpense,
  recordDeletedIds,
  writeLocalDeskBackup,
} from '../lib/clinicFirestoreSync';
import {
  DeskExpenseRecord,
  DeskStoreSnapshot,
  PaymentMethod,
  RegisteredPatient,
} from '../types/clinicDesk';

interface ClinicShiftAnalyticsTabProps {
  cms: ClinicCmsConfig;
  deskToken: string;
  snapshot: DeskStoreSnapshot;
  setSnapshot: Dispatch<SetStateAction<DeskStoreSnapshot>>;
  onNotify: (type: 'ok' | 'err', text: string) => void;
  onJumpToWalkIn: (pt: RegisteredPatient) => void;
  onJumpToBill: (pt: RegisteredPatient) => void;
  onJumpToClinical: (pt: RegisteredPatient) => void;
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function csvEscape(v: string | number | boolean): string {
  return `"${String(v ?? '').replace(/"/g, '""')}"`;
}

function downloadCsvFile(filename: string, headers: string[], rows: (string | number | boolean)[][]) {
  const csv = [
    headers.map(csvEscape).join(','),
    ...rows.map((r) => r.map(csvEscape).join(',')),
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ClinicShiftAnalyticsTab({
  cms,
  deskToken,
  snapshot,
  setSnapshot,
  onNotify,
  onJumpToWalkIn,
  onJumpToBill,
  onJumpToClinical,
}: ClinicShiftAnalyticsTabProps) {
  const { isAdmin } = useFirebase();
  const currency = cms.deskPortal?.currencySymbol || '₹';
  const [shiftDate, setShiftDate] = useState(todayIso());
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [confirmDeleteExpense, setConfirmDeleteExpense] = useState<DeskExpenseRecord | null>(null);
  const [expenseDesc, setExpenseDesc] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseCategory, setExpenseCategory] =
    useState<DeskExpenseRecord['category']>('Consumables');
  const [expenseVia, setExpenseVia] = useState<DeskExpenseRecord['paidVia']>('Cash');
  const [savingExpense, setSavingExpense] = useState(false);

  const expenses = snapshot.expenses || [];
  const clinicalNotes = snapshot.clinicalNotes || [];

  // Daily Shift Financials & Petty Cash Drawer Reconciliation
  const shiftStats = useMemo(() => {
    const activeInvoices = snapshot.invoices.filter((i) => i.paymentStatus !== 'void');
    const dayPayments = activeInvoices.flatMap((inv) =>
      inv.payments
        .filter((p) => p.recordedAt.slice(0, 10) === shiftDate)
        .map((p) => ({ ...p, invoiceNumber: inv.invoiceNumber, patientName: inv.patientName }))
    );

    const byMethod: Record<PaymentMethod, number> = {
      Cash: 0,
      UPI: 0,
      Card: 0,
      'Bank Transfer': 0,
      Insurance: 0,
    };
    let grossCollected = 0;
    for (const p of dayPayments) {
      grossCollected += p.amount;
      byMethod[p.method] = (byMethod[p.method] || 0) + p.amount;
    }

    const dayExpenses = expenses.filter((e) => e.expenseDate === shiftDate);
    const totalExpenses = dayExpenses.reduce((s, e) => s + e.amount, 0);
    const cashExpenses = dayExpenses
      .filter((e) => e.paidVia === 'Cash')
      .reduce((s, e) => s + e.amount, 0);

    const netCashInDrawer = Math.round((byMethod.Cash - cashExpenses) * 100) / 100;
    const netShiftRevenue = Math.round((grossCollected - totalExpenses) * 100) / 100;

    return {
      grossCollected,
      byMethod,
      dayExpenses,
      totalExpenses,
      cashExpenses,
      netCashInDrawer,
      netShiftRevenue,
      receiptCount: dayPayments.length,
    };
  }, [snapshot.invoices, expenses, shiftDate]);

  // Service Discipline Revenue & Patient Volume Breakdown
  const serviceBreakdown = useMemo(() => {
    const map: Record<string, { title: string; visits: number; billed: number }> = {};
    for (const inv of snapshot.invoices) {
      if (inv.paymentStatus === 'void') continue;
      const key = inv.serviceId || inv.serviceTitle;
      if (!map[key]) {
        map[key] = { title: inv.serviceTitle, visits: 0, billed: 0 };
      }
      map[key].visits += 1;
      map[key].billed += inv.totalAmount;
    }
    const list = Object.values(map).sort((a, b) => b.billed - a.billed);
    const maxBilled = Math.max(1, ...list.map((x) => x.billed));
    return { list, maxBilled };
  }, [snapshot.invoices]);

  // Smart Follow-Up Recall, Renewal & Balance Alerts
  const patientAlerts = useMemo(() => {
    const balanceByPatient: Record<string, number> = {};
    for (const inv of snapshot.invoices) {
      if (inv.paymentStatus !== 'void' && inv.balanceDue > 0 && inv.patientId) {
        balanceByPatient[inv.patientId] =
          (balanceByPatient[inv.patientId] || 0) + inv.balanceDue;
      }
    }

    const followUpByPatient: Record<string, string> = {};
    for (const n of clinicalNotes) {
      if (n.nextFollowUpDate && !followUpByPatient[n.patientId]) {
        followUpByPatient[n.patientId] = n.nextFollowUpDate;
      }
    }

    return snapshot.patients
      .map((pt) => {
        const remaining = pt.totalSessions - pt.completedSessions;
        const due = balanceByPatient[pt.id] || 0;
        const followUpDate = followUpByPatient[pt.id] || '';
        const reasons: string[] = [];
        if (pt.totalSessions > 1 && remaining <= 1) {
          reasons.push(
            remaining <= 0
              ? 'Package Completed — Renewal Due'
              : '1 Session Left in Package'
          );
        }
        if (due > 0) {
          reasons.push(`Pending Balance ${currency}${due.toLocaleString('en-IN')}`);
        }
        if (followUpDate && followUpDate <= todayIso()) {
          reasons.push(`Follow-Up Due (${followUpDate})`);
        } else if (followUpDate) {
          reasons.push(`Recall Scheduled (${followUpDate})`);
        }
        return { pt, reasons, due };
      })
      .filter((x) => x.reasons.length > 0);
  }, [snapshot.patients, snapshot.invoices, clinicalNotes, currency]);

  const handleStartEditExpense = (ex: DeskExpenseRecord) => {
    setEditingExpenseId(ex.id);
    setShiftDate(ex.expenseDate);
    setExpenseCategory(ex.category);
    setExpenseVia(ex.paidVia);
    setExpenseDesc(ex.description);
    setExpenseAmount(String(ex.amount));
  };

  const resetExpenseForm = () => {
    setEditingExpenseId(null);
    setExpenseDesc('');
    setExpenseAmount('');
  };

  const handleSaveExpense = async (e: FormEvent) => {
    e.preventDefault();
    const amt = Number(expenseAmount);
    if (!expenseDesc.trim() || !Number.isFinite(amt) || amt <= 0) {
      onNotify('err', 'Enter valid expense description and amount.');
      return;
    }
    setSavingExpense(true);
    try {
      const url = editingExpenseId
        ? `/api/desk/expenses/${editingExpenseId}`
        : '/api/desk/expenses';
      const method = editingExpenseId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          expenseDate: shiftDate,
          category: expenseCategory,
          description: expenseDesc.trim(),
          amount: amt,
          paidVia: expenseVia,
        }),
      });
      const data = (await res.json()) as DeskExpenseRecord & { error?: string };
      if (!res.ok) {
        onNotify('err', data.error || 'Failed to save expense.');
        return;
      }
      const nextSnap: DeskStoreSnapshot = {
        ...snapshot,
        expenses: editingExpenseId
          ? (snapshot.expenses || []).map((ex) => (ex.id === editingExpenseId ? data : ex))
          : [data, ...(snapshot.expenses || [])],
      };
      setSnapshot(nextSnap);
      writeLocalDeskBackup(nextSnap);
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertExpense(data).catch(() => undefined);
      }
      onNotify(
        'ok',
        editingExpenseId
          ? `Updated expense (${currency}${data.amount}).`
          : `Logged ${currency}${data.amount} (${data.category}).`
      );
      resetExpenseForm();
    } catch {
      onNotify('err', 'Network error saving expense.');
    } finally {
      setSavingExpense(false);
    }
  };

  const handleConfirmDeleteExpense = async () => {
    if (!confirmDeleteExpense) return;
    try {
      const targetId = confirmDeleteExpense.id;
      recordDeletedIds('expenses', [targetId]);
      const res = await fetch(`/api/desk/expenses/${targetId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${deskToken}` },
      });
      if (res.ok || res.status === 404) {
        const nextSnap: DeskStoreSnapshot = {
          ...snapshot,
          expenses: (snapshot.expenses || []).filter((ex) => ex.id !== targetId),
        };
        setSnapshot(nextSnap);
        writeLocalDeskBackup(nextSnap);
        if (canSyncWithFirestore(isAdmin)) {
          await cloudDeleteExpense(targetId).catch(() => undefined);
        }
        if (editingExpenseId === targetId) {
          resetExpenseForm();
        }
        onNotify('ok', 'Expense permanently deleted.');
      } else {
        onNotify('err', 'Could not delete expense.');
      }
    } catch {
      onNotify('err', 'Could not delete expense.');
    } finally {
      setConfirmDeleteExpense(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Export & Date Controls */}
      <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="font-display text-base font-bold text-[#23084E]">
            Shift Date &amp; Reconciliation:
          </div>
          <input
            type="date"
            value={shiftDate}
            onChange={(e) => setShiftDate(e.target.value)}
            className="px-3 py-2 text-xs font-mono font-semibold bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              downloadCsvFile(
                `Kamatchi-Nalam-Patients-${todayIso()}.csv`,
                [
                  'Patient Code',
                  'Full Name',
                  'Age',
                  'Gender',
                  'Phone',
                  'Condition',
                  'Pain Score',
                  'Post-Fracture',
                  'Package',
                  'Completed Sessions',
                  'Total Sessions',
                  'Last Visit',
                ],
                snapshot.patients.map((p) => [
                  p.patientCode,
                  p.fullName,
                  p.age,
                  p.gender,
                  p.phone,
                  p.primaryCondition,
                  p.painScore,
                  p.isPostFracture ? 'Yes' : 'No',
                  p.packageName,
                  p.completedSessions,
                  p.totalSessions,
                  p.lastVisitDate,
                ])
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#5B21B6] text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            Export Patients CSV
          </button>

          <button
            type="button"
            onClick={() =>
              downloadCsvFile(
                `Kamatchi-Nalam-Invoices-${todayIso()}.csv`,
                [
                  'Invoice #',
                  'Visit Date',
                  'Patient Code',
                  'Patient Name',
                  'Service',
                  'Package',
                  'Total',
                  'Paid',
                  'Balance Due',
                  'Method',
                  'Status',
                ],
                snapshot.invoices.map((i) => [
                  i.invoiceNumber,
                  i.visitDate,
                  i.patientCode,
                  i.patientName,
                  i.serviceTitle,
                  i.packageType,
                  i.totalAmount,
                  i.amountPaid,
                  i.balanceDue,
                  i.paymentMethod,
                  i.paymentStatus,
                ])
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#5B21B6] text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            Export Billing CSV
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#23084E] hover:bg-[#3B0F7A] text-white text-xs font-semibold"
          >
            <Printer className="w-3.5 h-3.5" />
            Print End-of-Day Report
          </button>
        </div>
      </div>

      {/* Printable End-of-Day Cash Drawer Reconciliation */}
      <div className="printable-clinic-report grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-[#23084E]">
              End-of-Day Shift Closing &amp; Cash Drawer Handover ({shiftDate})
            </h2>
            <p className="text-xs text-[#4D3F68]">
              Reconciles gross patient collections minus clinic petty cash expenses for daily handover.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
              <div className="flex items-center justify-between text-[11px] text-[#4D3F68]">
                <span>Gross Collected</span>
                <IndianRupee className="w-3.5 h-3.5 text-[#5B21B6]" />
              </div>
              <div className="font-mono text-lg font-bold text-[#23084E] mt-1">
                {currency}
                {shiftStats.grossCollected.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-[#4D3F68]">{shiftStats.receiptCount} payments</div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
              <div className="flex items-center justify-between text-[11px] text-[#4D3F68]">
                <span>UPI + Card</span>
                <TrendingUp className="w-3.5 h-3.5 text-[#5B21B6]" />
              </div>
              <div className="font-mono text-lg font-bold text-[#5B21B6] mt-1">
                {currency}
                {(shiftStats.byMethod.UPI + shiftStats.byMethod.Card).toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-[#4D3F68]">Digital receipts</div>
            </div>

            <div className="p-3.5 rounded-xl bg-red-50/70 border border-red-200">
              <div className="flex items-center justify-between text-[11px] text-red-800">
                <span>Shift Expenses</span>
                <Receipt className="w-3.5 h-3.5 text-red-700" />
              </div>
              <div className="font-mono text-lg font-bold text-red-700 mt-1">
                -{currency}
                {shiftStats.totalExpenses.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-red-700">
                Cash out: {currency}
                {shiftStats.cashExpenses}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="flex items-center justify-between text-[11px] text-emerald-800">
                <span>Net Drawer Cash</span>
                <Wallet className="w-3.5 h-3.5 text-emerald-700" />
              </div>
              <div className="font-mono text-lg font-bold text-emerald-800 mt-1">
                {currency}
                {shiftStats.netCashInDrawer.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-emerald-700">
                Net total: {currency}
                {shiftStats.netShiftRevenue.toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          {/* Service Discipline Revenue Chart */}
          <div className="pt-2 border-t border-[#E5DDF5] space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#23084E]">
              <BarChart3 className="w-4 h-4 text-[#5B21B6]" />
              <span>Service Revenue &amp; Visit Mix</span>
            </div>

            {serviceBreakdown.list.length === 0 ? (
              <p className="text-xs text-[#4D3F68]">
                Create patient invoices to view orthopedic service revenue distribution.
              </p>
            ) : (
              <div className="space-y-2.5">
                {serviceBreakdown.list.slice(0, 8).map((row) => {
                  const pct = Math.round((row.billed / serviceBreakdown.maxBilled) * 100);
                  return (
                    <div key={row.title} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-semibold text-[#170F26] truncate pr-2">
                          {row.title} ({row.visits})
                        </span>
                        <span className="font-mono font-bold text-[#5B21B6] shrink-0">
                          {currency}
                          {row.billed.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#FAF8FF] border border-[#E5DDF5] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#23084E] to-[#6D28D9]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Petty Cash Expense Logger + Follow-Up Recall Board */}
        <div className="xl:col-span-5 space-y-6">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#23084E]">
                {editingExpenseId
                  ? 'Edit Shift Expense Entry'
                  : 'Clinic Petty Cash & Supply Expense Log'}
              </h3>
              {editingExpenseId && (
                <button
                  type="button"
                  onClick={resetExpenseForm}
                  className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg"
                >
                  Cancel
                </button>
              )}
            </div>

            <form onSubmit={(e) => void handleSaveExpense(e)} className="no-print space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={expenseCategory}
                  onChange={(e) =>
                    setExpenseCategory(e.target.value as DeskExpenseRecord['category'])
                  }
                  className="px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                >
                  <option value="Consumables">Consumables (Tape/Gel)</option>
                  <option value="Equipment">Equipment / Rehab Tools</option>
                  <option value="Utilities">Utilities / Linen</option>
                  <option value="Staff Conveyance">Home Visit Conveyance</option>
                  <option value="Other">Other</option>
                </select>
                <select
                  value={expenseVia}
                  onChange={(e) =>
                    setExpenseVia(e.target.value as DeskExpenseRecord['paidVia'])
                  }
                  className="px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                >
                  <option value="Cash">Paid from Cash Drawer</option>
                  <option value="UPI">Paid via UPI</option>
                  <option value="Card">Paid via Card</option>
                </select>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={expenseDesc}
                  onChange={(e) => setExpenseDesc(e.target.value)}
                  placeholder="e.g. Kinesio Tape Rolls + Ultrasound Gel"
                  className="flex-1 px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
                <input
                  type="number"
                  required
                  min={1}
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  placeholder={currency}
                  className="w-24 px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <button
                type="submit"
                disabled={savingExpense}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                {editingExpenseId ? 'Update Shift Expense' : 'Record Shift Expense'}
              </button>
            </form>

            {shiftStats.dayExpenses.length > 0 && (
              <div className="space-y-2 max-h-52 overflow-y-auto pt-2 border-t border-[#E5DDF5]">
                {shiftStats.dayExpenses.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between gap-2 text-xs p-2.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]"
                  >
                    <div>
                      <div className="font-semibold text-[#170F26]">{ex.description}</div>
                      <div className="text-[11px] text-[#4D3F68]">
                        {ex.category} · {ex.paidVia}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono font-bold text-red-700 mr-1">
                        -{currency}
                        {ex.amount}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleStartEditExpense(ex)}
                        className="no-print text-[#5B21B6] p-1 hover:bg-[#F3EEFC] rounded"
                        aria-label="Edit expense"
                      >
                        <FileEdit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteExpense(ex)}
                        className="no-print text-red-600 p-1 hover:bg-red-50 rounded"
                        aria-label="Remove expense"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Patient Recall, Package Renewal & Balance Follow-Up Alerts */}
          <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Follow-Up Recall &amp; Package Renewal Alerts ({patientAlerts.length})
              </h3>
            </div>

            {patientAlerts.length === 0 ? (
              <p className="text-xs text-[#4D3F68] bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-4">
                All registered patients are up to date with no urgent package renewals or pending balances.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {patientAlerts.map(({ pt, reasons, due }) => (
                  <div
                    key={pt.id}
                    className="p-3 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2 text-xs"
                  >
                    <div className="flex justify-between gap-2">
                      <div>
                        <div className="font-bold text-[#23084E]">
                          {pt.fullName}{' '}
                          <span className="font-mono text-[#5B21B6]">({pt.patientCode})</span>
                        </div>
                        <div className="font-mono text-[11px] text-[#4D3F68]">{pt.phone}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onJumpToClinical(pt)}
                        className="text-[11px] font-semibold text-[#5B21B6] underline h-fit"
                      >
                        Chart
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {reasons.map((r, i) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 rounded bg-white border border-amber-200 text-amber-900 font-medium text-[11px]"
                        >
                          {r}
                        </span>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => onJumpToWalkIn(pt)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#23084E] text-white text-[11px] font-semibold"
                      >
                        <Calendar className="w-3 h-3" />
                        Book Visit
                      </button>
                      {due > 0 && (
                        <button
                          type="button"
                          onClick={() => onJumpToBill(pt)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#5B21B6] text-white text-[11px] font-semibold"
                        >
                          <Receipt className="w-3 h-3" />
                          Settle Bill
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      {/* In-App Delete Expense Confirmation Modal */}
      {confirmDeleteExpense && (
        <div className="no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-display text-base font-bold text-[#23084E]">
                  Delete Expense Entry?
                </h4>
                <p className="text-xs text-[#4D3F68] mt-1">
                  Remove <strong>{confirmDeleteExpense.description}</strong> ({currency}
                  {confirmDeleteExpense.amount}) from {confirmDeleteExpense.expenseDate}?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteExpense(null)}
                className="px-4 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs font-semibold text-[#23084E]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteExpense()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                Delete Expense
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
