import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Download,
  Edit3,
  Minus,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  canSyncWithFirestore,
  cloudDeleteInventory,
  cloudUpsertExpense,
  cloudUpsertInventory,
  fetchAllClinicCloudData,
  mergeDeskSnapshots,
  readLocalDeskBackup,
  recordDeletedIds,
  writeLocalDeskBackup,
} from '../lib/clinicFirestoreSync';
import type {
  ClinicInventoryItem,
  DeskExpenseRecord,
  DeskStoreSnapshot,
  InventoryCategory,
  InventoryUnit,
} from '../types/clinicDesk';

interface AdminInventoryTabProps {
  adminToken: string;
  cms: ClinicCmsConfig;
  cloudSyncRevision?: number;
}

const INVENTORY_CATEGORIES: InventoryCategory[] = [
  'Consumables',
  'Electrotherapy',
  'Exercise Rehab',
  'Supports & Braces',
  'Linens & Hygiene',
  'Other',
];

const INVENTORY_UNITS: InventoryUnit[] = [
  'Units',
  'Boxes',
  'Bottles',
  'Rolls',
  'Packs',
  'Pairs',
  'Sets',
];

function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatMoney(currency: string, val: number): string {
  const n = Number(val) || 0;
  return `${currency}${n.toLocaleString('en-IN', {
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function AdminInventoryTab({
  adminToken,
  cms,
  cloudSyncRevision = 0,
}: AdminInventoryTabProps) {
  const { isAdmin } = useFirebase();
  const currency = cms.deskPortal?.currencySymbol || '₹';

  const [items, setItems] = useState<ClinicInventoryItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out' | 'healthy'>('all');

  // Add Item Form
  const [itemForm, setItemForm] = useState({
    sku: '',
    name: '',
    category: 'Consumables' as InventoryCategory,
    unit: 'Units' as InventoryUnit,
    quantity: '10',
    minStockLevel: '5',
    unitCost: '',
    supplier: '',
    lastRestockedDate: todayYmd(),
    notes: '',
  });

  // Modals
  const [editingItem, setEditingItem] = useState<ClinicInventoryItem | null>(null);
  const [restockModalItem, setRestockModalItem] = useState<ClinicInventoryItem | null>(null);
  const [restockQty, setRestockQty] = useState<string>('10');
  const [restockCost, setRestockCost] = useState<string>('0');
  const [restockSupplier, setRestockSupplier] = useState<string>('');
  const [restockPaidVia, setRestockPaidVia] =
    useState<DeskExpenseRecord['paidVia']>('Cash');
  const [logRestockExpense, setLogRestockExpense] = useState<boolean>(true);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<ClinicInventoryItem | null>(null);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  }, []);

  const updateLocalBackupInventory = (
    nextItems: ClinicInventoryItem[],
    addedExpense?: DeskExpenseRecord | null
  ) => {
    const base = readLocalDeskBackup() || {
      patients: [],
      bookings: [],
      slotBlocks: [],
      invoices: [],
      clinicalNotes: [],
      expenses: [],
      incomes: [],
      inventory: [],
      initialAssessments: [],
    };
    writeLocalDeskBackup({
      ...base,
      inventory: nextItems,
      expenses: addedExpense
        ? [addedExpense, ...(base.expenses || []).filter((e) => e.id !== addedExpense.id)]
        : base.expenses,
    });
  };

  const loadInventory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/desk/snapshot', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const serverData = res.ok ? ((await res.json()) as DeskStoreSnapshot) : null;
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
      setItems(merged.inventory || []);
      writeLocalDeskBackup(merged);
    } catch {
      const localBackup = readLocalDeskBackup();
      if (localBackup) {
        setItems(localBackup.inventory || []);
      } else {
        notify('err', 'Network error loading inventory.');
      }
    } finally {
      setLoading(false);
    }
  }, [adminToken, isAdmin, notify]);

  useEffect(() => {
    void loadInventory();
  }, [loadInventory, cloudSyncRevision]);

  const metrics = useMemo(() => {
    const totalSkus = items.length;
    const totalStockValue = items.reduce(
      (s, i) => s + (Number(i.quantity) || 0) * (Number(i.unitCost) || 0),
      0
    );
    const outOfStockCount = items.filter((i) => i.quantity <= 0).length;
    const lowStockCount = items.filter(
      (i) => i.quantity > 0 && i.quantity <= i.minStockLevel
    ).length;

    return { totalSkus, totalStockValue, outOfStockCount, lowStockCount };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (stockFilter === 'out' && item.quantity > 0) return false;
      if (
        stockFilter === 'low' &&
        !(item.quantity > 0 && item.quantity <= item.minStockLevel) &&
        item.quantity > 0
      ) {
        return false;
      }
      if (stockFilter === 'low' && item.quantity > item.minStockLevel) return false;
      if (stockFilter === 'healthy' && item.quantity <= item.minStockLevel) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.supplier.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, categoryFilter, stockFilter]);

  const handleAddItem = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/admin/desk/inventory', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          ...itemForm,
          quantity: Number(itemForm.quantity) || 0,
          minStockLevel: Number(itemForm.minStockLevel) || 5,
          unitCost: Number(itemForm.unitCost) || 0,
        }),
      });
      const data = (await res.json()) as ClinicInventoryItem & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not add inventory item.');
        return;
      }
      setItems((prev) => {
        const next = [data, ...prev];
        updateLocalBackupInventory(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertInventory(data).catch(() => undefined);
      }
      setItemForm({
        sku: '',
        name: '',
        category: 'Consumables',
        unit: 'Units',
        quantity: '10',
        minStockLevel: '5',
        unitCost: '',
        supplier: '',
        lastRestockedDate: todayYmd(),
        notes: '',
      });
      notify('ok', `Added ${data.name} (${data.sku}) to inventory.`);
    } catch {
      notify('err', 'Network error saving inventory item.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/desk/inventory/${editingItem.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(editingItem),
      });
      const data = (await res.json()) as ClinicInventoryItem & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not update inventory item.');
        return;
      }
      setItems((prev) => {
        const next = prev.map((it) => (it.id === data.id ? data : it));
        updateLocalBackupInventory(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertInventory(data).catch(() => undefined);
      }
      setEditingItem(null);
      notify('ok', `Updated ${data.name}.`);
    } catch {
      notify('err', 'Network error updating item.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAdjust = async (item: ClinicInventoryItem, delta: number) => {
    try {
      const res = await fetch(`/api/admin/desk/inventory/${item.id}/adjust`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ delta }),
      });
      const data = (await res.json()) as ClinicInventoryItem & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Unable to adjust stock.');
        return;
      }
      setItems((prev) => {
        const next = prev.map((it) => (it.id === data.id ? data : it));
        updateLocalBackupInventory(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertInventory(data).catch(() => undefined);
      }
    } catch {
      notify('err', 'Network error adjusting stock.');
    }
  };

  const handleRestockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!restockModalItem) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/desk/inventory/${restockModalItem.id}/restock`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          addQuantity: Number(restockQty) || 1,
          unitCost: Number(restockCost) || 0,
          supplier: restockSupplier,
          restockDate: todayYmd(),
          paidVia: restockPaidVia,
          logAsExpense: logRestockExpense,
        }),
      });
      const data = (await res.json()) as {
        item?: ClinicInventoryItem;
        loggedExpense?: DeskExpenseRecord | null;
        error?: string;
      };
      if (!res.ok || !data.item) {
        notify('err', data.error || 'Could not complete restock.');
        return;
      }
      setItems((prev) => {
        const next = prev.map((it) => (it.id === data.item!.id ? data.item! : it));
        updateLocalBackupInventory(next, data.loggedExpense);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertInventory(data.item).catch(() => undefined);
        if (data.loggedExpense) {
          void cloudUpsertExpense(data.loggedExpense).catch(() => undefined);
        }
      }
      setRestockModalItem(null);
      notify(
        'ok',
        data.loggedExpense
          ? `Restocked ${data.item.name} and logged ${formatMoney(currency, data.loggedExpense.amount)} expense.`
          : `Restocked ${data.item.name} (+${restockQty} ${data.item.unit}).`
      );
    } catch {
      notify('err', 'Network error completing restock.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = async () => {
    if (!confirmDeleteItem) return;
    const deletedId = confirmDeleteItem.id;
    try {
      recordDeletedIds('inventory', [deletedId]);
      const res = await fetch(`/api/admin/desk/inventory/${deletedId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok && res.status !== 404) {
        notify('err', 'Unable to delete inventory item.');
        return;
      }
      setItems((prev) => {
        const next = prev.filter((it) => it.id !== deletedId);
        updateLocalBackupInventory(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        await cloudDeleteInventory(deletedId).catch(() => undefined);
      }
      setConfirmDeleteItem(null);
      notify('ok', 'Inventory item permanently deleted.');
    } catch {
      notify('err', 'Network error deleting item.');
    }
  };

  const exportInventoryCsv = () => {
    const esc = (v: string | number) => {
      const s = String(v ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      [
        'SKU',
        'Item Name',
        'Category',
        'Quantity',
        'Unit',
        'Min Alert Level',
        'Unit Cost',
        'Total Stock Value',
        'Supplier',
        'Last Restocked',
        'Notes',
      ]
        .map(esc)
        .join(','),
      ...filteredItems.map((it) =>
        [
          it.sku,
          it.name,
          it.category,
          it.quantity,
          it.unit,
          it.minStockLevel,
          it.unitCost,
          it.quantity * it.unitCost,
          it.supplier,
          it.lastRestockedDate,
          it.notes,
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
    link.download = `clinic-inventory-${todayYmd()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    notify('ok', `Exported ${filteredItems.length} inventory item(s) to CSV.`);
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 border text-xs font-medium flex items-center gap-2 ${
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

      {/* Header */}
      <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[#23084E] flex items-center gap-2">
            <Boxes className="w-5 h-5 text-[#5B21B6]" />
            <span>Clinic Inventory Management</span>
          </h2>
          <p className="text-xs text-[#4D3F68] mt-0.5">
            Track physiotherapy consumables, ultrasound gel, kinesio tape, electrodes, supports, and restock alerts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadInventory()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5DDF5] bg-[#FAF8FF] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#5B21B6] ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={exportInventoryCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#23084E] hover:bg-[#5B21B6] text-white text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            Export Stock CSV
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5">
          <div className="text-xs font-medium text-[#4D3F68]">Total Tracked SKUs</div>
          <div className="font-mono text-2xl font-bold text-[#23084E] tabular-nums mt-1">
            {metrics.totalSkus}
          </div>
          <div className="text-[11px] text-[#4D3F68] mt-1">Active clinic supplies</div>
        </div>

        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5">
          <div className="text-xs font-medium text-[#4D3F68]">Total Inventory Value</div>
          <div className="font-mono text-2xl font-bold text-[#5B21B6] tabular-nums mt-1">
            {formatMoney(currency, metrics.totalStockValue)}
          </div>
          <div className="text-[11px] text-[#4D3F68] mt-1">Stock on hand valuation</div>
        </div>

        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5">
          <div className="text-xs font-medium text-[#4D3F68]">Low Stock Alerts</div>
          <div className="font-mono text-2xl font-bold text-amber-700 tabular-nums mt-1">
            {metrics.lowStockCount}
          </div>
          <div className="text-[11px] text-amber-800 mt-1">At or below reorder threshold</div>
        </div>

        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5">
          <div className="text-xs font-medium text-[#4D3F68]">Out of Stock</div>
          <div className="font-mono text-2xl font-bold text-red-700 tabular-nums mt-1">
            {metrics.outOfStockCount}
          </div>
          <div className="text-[11px] text-red-700 mt-1">Requires immediate restock</div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Add New Inventory Item */}
        <form
          onSubmit={(e) => void handleAddItem(e)}
          className="xl:col-span-4 bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-3 text-xs"
        >
          <h3 className="font-display text-base font-bold text-[#23084E]">
            Add Inventory Item
          </h3>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-[#23084E] mb-1">
                SKU / Item Code
              </label>
              <input
                type="text"
                value={itemForm.sku}
                onChange={(e) => setItemForm((p) => ({ ...p, sku: e.target.value }))}
                placeholder="Auto (KN-STK-001)"
                className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#23084E] mb-1">Category</label>
              <select
                value={itemForm.category}
                onChange={(e) =>
                  setItemForm((p) => ({
                    ...p,
                    category: e.target.value as InventoryCategory,
                  }))
                }
                className="w-full px-2.5 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              >
                {INVENTORY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#23084E] mb-1">Item Name *</label>
            <input
              type="text"
              required
              minLength={2}
              value={itemForm.name}
              onChange={(e) => setItemForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Ultrasound Gel 500ml, Kinesio Tape 5cm"
              className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-semibold text-[#23084E] mb-1">Stock Qty *</label>
              <input
                type="number"
                required
                min={0}
                value={itemForm.quantity}
                onChange={(e) => setItemForm((p) => ({ ...p, quantity: e.target.value }))}
                className="w-full px-2.5 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#23084E] mb-1">Unit</label>
              <select
                value={itemForm.unit}
                onChange={(e) =>
                  setItemForm((p) => ({ ...p, unit: e.target.value as InventoryUnit }))
                }
                className="w-full px-2 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              >
                {INVENTORY_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#23084E] mb-1">Min Alert</label>
              <input
                type="number"
                min={0}
                value={itemForm.minStockLevel}
                onChange={(e) =>
                  setItemForm((p) => ({ ...p, minStockLevel: e.target.value }))
                }
                className="w-full px-2.5 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-[#23084E] mb-1">
                Unit Cost ({currency})
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={itemForm.unitCost}
                onChange={(e) => setItemForm((p) => ({ ...p, unitCost: e.target.value }))}
                placeholder="0.00"
                className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#23084E] mb-1">Restock Date</label>
              <input
                type="date"
                value={itemForm.lastRestockedDate}
                onChange={(e) =>
                  setItemForm((p) => ({ ...p, lastRestockedDate: e.target.value }))
                }
                className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#23084E] mb-1">
              Supplier / Vendor
            </label>
            <input
              type="text"
              value={itemForm.supplier}
              onChange={(e) => setItemForm((p) => ({ ...p, supplier: e.target.value }))}
              placeholder="e.g. MedPlus Physio Supplies"
              className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#23084E] mb-1">Storage / Notes</label>
            <input
              type="text"
              value={itemForm.notes}
              onChange={(e) => setItemForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Shelf location, expiry batch..."
              className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] hover:from-[#170536] hover:to-[#4C1D95] text-white font-semibold"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Adding...' : 'Add to Inventory'}
          </button>
        </form>

        {/* Right: Stock Directory & Adjustments */}
        <div className="xl:col-span-8 bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
            <div className="relative sm:col-span-5">
              <Search className="w-3.5 h-3.5 text-[#4D3F68] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search item, SKU, supplier..."
                className="w-full pl-8 pr-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="sm:col-span-4 px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            >
              <option value="all">All Categories</option>
              {INVENTORY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={stockFilter}
              onChange={(e) =>
                setStockFilter(e.target.value as 'all' | 'low' | 'out' | 'healthy')
              }
              className="sm:col-span-3 px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            >
              <option value="all">All Stock Levels</option>
              <option value="low">Low &amp; Out of Stock</option>
              <option value="out">Out of Stock Only</option>
              <option value="healthy">Healthy Stock</option>
            </select>
          </div>

          <div className="border border-[#E5DDF5] rounded-xl overflow-x-auto">
            <div className="px-4 py-3 bg-[#FAF8FF] border-b border-[#E5DDF5] flex items-center justify-between text-xs">
              <span className="font-bold text-[#23084E]">
                Stock Register ({filteredItems.length} Items)
              </span>
              {(metrics.lowStockCount > 0 || metrics.outOfStockCount > 0) && (
                <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {metrics.lowStockCount + metrics.outOfStockCount} need restock
                </span>
              )}
            </div>

            {loading ? (
              <div className="p-6 space-y-2.5">
                {[1, 2, 3].map((r) => (
                  <div
                    key={r}
                    className="h-10 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] animate-pulse"
                  />
                ))}
              </div>
            ) : (
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[#E5DDF5] text-[#4D3F68] bg-white">
                    <th className="py-2.5 px-3 font-semibold">Item &amp; SKU</th>
                    <th className="py-2.5 px-3 font-semibold">Category</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Stock</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Unit Cost</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Quick Adjust &amp; Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3EEFC]">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-[#4D3F68]">
                        No inventory items found. Add clinic supplies using the form on the left.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => {
                      const isOut = item.quantity <= 0;
                      const isLow = !isOut && item.quantity <= item.minStockLevel;
                      return (
                        <tr key={item.id} className="hover:bg-[#FAF8FF]/70">
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-[#170F26]">{item.name}</div>
                            <div className="font-mono text-[11px] text-[#4D3F68]">
                              {item.sku}
                              {item.supplier ? ` · ${item.supplier}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-[#4D3F68] whitespace-nowrap">
                            {item.category}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-[#23084E] tabular-nums whitespace-nowrap">
                            {item.quantity} {item.unit}
                            <div className="text-[10px] font-normal text-[#4D3F68]">
                              Min {item.minStockLevel}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-[#4D3F68] tabular-nums whitespace-nowrap">
                            {formatMoney(currency, item.unitCost)}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                                isOut
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : isLow
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              }`}
                            >
                              {isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleQuickAdjust(item, -1)}
                                disabled={item.quantity <= 0}
                                aria-label={`Decrease stock for ${item.name}`}
                                className="p-1.5 rounded-lg border border-[#E5DDF5] hover:border-[#5B21B6] disabled:opacity-40 text-[#23084E]"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleQuickAdjust(item, 1)}
                                aria-label={`Increase stock for ${item.name}`}
                                className="p-1.5 rounded-lg border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E]"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRestockModalItem(item);
                                  setRestockQty('10');
                                  setRestockCost(String(item.unitCost || 0));
                                  setRestockSupplier(item.supplier || '');
                                  setLogRestockExpense(true);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-[11px] font-semibold"
                              >
                                <PackagePlus className="w-3 h-3" />
                                Restock
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingItem(item)}
                                aria-label={`Edit ${item.name}`}
                                className="p-1.5 rounded-lg border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E]"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteItem(item)}
                                aria-label={`Delete ${item.name}`}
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
            )}
          </div>
        </div>
      </div>

      {/* Restock Modal */}
      {restockModalItem && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Restock · {restockModalItem.name}
              </h3>
              <button
                type="button"
                onClick={() => setRestockModalItem(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleRestockSubmit(e)} className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] flex justify-between">
                <span>Current On Hand:</span>
                <strong className="font-mono">
                  {restockModalItem.quantity} {restockModalItem.unit}
                </strong>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">
                    Add Qty ({restockModalItem.unit}) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={restockQty}
                    onChange={(e) => setRestockQty(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    Unit Cost ({currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={restockCost}
                    onChange={(e) => setRestockCost(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Supplier</label>
                  <input
                    type="text"
                    value={restockSupplier}
                    onChange={(e) => setRestockSupplier(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Paid Via</label>
                  <select
                    value={restockPaidVia}
                    onChange={(e) =>
                      setRestockPaidVia(e.target.value as DeskExpenseRecord['paidVia'])
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Card">Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-2 p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={logRestockExpense}
                  onChange={(e) => setLogRestockExpense(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-[#5B21B6]"
                />
                <span>
                  Also record purchase cost (
                  <strong className="font-mono">
                    {formatMoney(
                      currency,
                      (Number(restockQty) || 0) * (Number(restockCost) || 0)
                    )}
                  </strong>
                  ) into Clinic Expenses Ledger
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRestockModalItem(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  {saving ? 'Updating...' : 'Confirm Restock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Item Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Edit Inventory Item · {editingItem.sku}
              </h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">SKU</label>
                  <input
                    type="text"
                    required
                    value={editingItem.sku}
                    onChange={(e) =>
                      setEditingItem((p) => (p ? { ...p, sku: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Category</label>
                  <select
                    value={editingItem.category}
                    onChange={(e) =>
                      setEditingItem((p) =>
                        p ? { ...p, category: e.target.value as InventoryCategory } : p
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {INVENTORY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Item Name</label>
                <input
                  type="text"
                  required
                  value={editingItem.name}
                  onChange={(e) =>
                    setEditingItem((p) => (p ? { ...p, name: e.target.value } : p))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Quantity</label>
                  <input
                    type="number"
                    min={0}
                    value={editingItem.quantity}
                    onChange={(e) =>
                      setEditingItem((p) =>
                        p ? { ...p, quantity: Math.max(0, Number(e.target.value) || 0) } : p
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Unit</label>
                  <select
                    value={editingItem.unit}
                    onChange={(e) =>
                      setEditingItem((p) =>
                        p ? { ...p, unit: e.target.value as InventoryUnit } : p
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {INVENTORY_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Min Alert</label>
                  <input
                    type="number"
                    min={0}
                    value={editingItem.minStockLevel}
                    onChange={(e) =>
                      setEditingItem((p) =>
                        p
                          ? { ...p, minStockLevel: Math.max(0, Number(e.target.value) || 0) }
                          : p
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Unit Cost ({currency})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editingItem.unitCost}
                    onChange={(e) =>
                      setEditingItem((p) =>
                        p ? { ...p, unitCost: Math.max(0, Number(e.target.value) || 0) } : p
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Supplier</label>
                  <input
                    type="text"
                    value={editingItem.supplier}
                    onChange={(e) =>
                      setEditingItem((p) => (p ? { ...p, supplier: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Notes</label>
                <input
                  type="text"
                  value={editingItem.notes}
                  onChange={(e) =>
                    setEditingItem((p) => (p ? { ...p, notes: e.target.value } : p))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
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
      {confirmDeleteItem && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-[#23084E]">
              Remove Inventory Item?
            </h3>
            <p className="text-xs text-[#4D3F68] leading-relaxed">
              Remove <strong>{confirmDeleteItem.name}</strong> ({confirmDeleteItem.sku}) from clinic stock tracking?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteItem()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                Delete Item
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
