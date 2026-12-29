import {
  Dispatch,
  FormEvent,
  SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  Eye,
  FileText,
  IndianRupee,
  KeyRound,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  BillingProcedureItem,
  ClinicCmsConfig,
  ClinicDeskSettings,
  DEFAULT_CMS_CONFIG,
} from '../data/defaultCmsConfig';
import {
  ClinicHeaderMeta,
  exportAllInitialAssessments,
  exportInitialAssessment,
  InitialAssessmentExportFormat,
} from '../lib/initialAssessmentExport';
import { PatientProfileModal } from './PatientProfileModal';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  canSyncWithFirestore,
  cloudDeleteAssessment,
  cloudDeleteBooking,
  cloudDeleteClinicalNote,
  cloudDeleteExpense,
  cloudDeleteInvoice,
  cloudDeletePatient,
  cloudUpsertAssessment,
  cloudUpsertBooking,
  cloudUpsertClinicalNote,
  cloudUpsertExpense,
  cloudUpsertInvoice,
  cloudUpsertPatient,
  fetchAllClinicCloudData,
  mergeDeskSnapshots,
  readLocalDeskBackup,
  recordDeletedIds,
  writeLocalDeskBackup,
} from '../lib/clinicFirestoreSync';
import {
  ClinicalNoteRecord,
  DeskBookingRecord,
  DeskExpenseRecord,
  DeskStoreSnapshot,
  InitialAssessmentPdfDoc,
  InitialAssessmentRecord,
  PatientInvoiceRecord,
  PaymentMethod,
  QueueStatus,
  RegisteredPatient,
} from '../types/clinicDesk';

import { resolveUpiQrConfig } from '../lib/upiPayment';

interface AdminDeskControlTabProps {
  draft: ClinicCmsConfig;
  setDraft: Dispatch<SetStateAction<ClinicCmsConfig>>;
  adminToken: string;
  onSaveCms: (next: ClinicCmsConfig, msg?: string) => Promise<void>;
  savingCms: boolean;
  cloudSyncRevision?: number;
  onOpenPaymentQrTab?: () => void;
}

type AuditSubTab =
  | 'invoices'
  | 'patients'
  | 'assessments'
  | 'bookings'
  | 'notes'
  | 'expenses';

type ConfirmDeleteTarget =
  | { kind: 'invoice'; id: string; label: string }
  | { kind: 'patient'; id: string; label: string }
  | { kind: 'assessment'; id: string; label: string }
  | { kind: 'booking'; id: string; label: string }
  | { kind: 'note'; id: string; label: string }
  | { kind: 'expense'; id: string; label: string };

function downloadFinancialCsv(snapshot: DeskStoreSnapshot, currency: string) {
  const headers = [
    'Invoice Number',
    'Date',
    'Patient Code',
    'Patient Name',
    'Phone',
    'Service',
    'Package Type',
    `Subtotal (${currency})`,
    `Discount (${currency})`,
    `Tax (${currency})`,
    `Total (${currency})`,
    `Paid (${currency})`,
    `Balance Due (${currency})`,
    'Method',
    'Status',
  ];
  const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
  const rows = snapshot.invoices.map((inv) =>
    [
      inv.invoiceNumber,
      inv.visitDate,
      inv.patientCode,
      inv.patientName,
      inv.patientPhone,
      inv.serviceTitle,
      inv.packageType,
      inv.subtotal,
      inv.discountAmount,
      inv.taxAmount,
      inv.totalAmount,
      inv.amountPaid,
      inv.balanceDue,
      inv.paymentMethod,
      inv.paymentStatus,
    ]
      .map(escapeCsv)
      .join(',')
  );

  const csv = [headers.map(escapeCsv).join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Kamatchi-Nalam-Billing-Audit-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AdminDeskControlTab({
  draft,
  setDraft,
  adminToken,
  onSaveCms,
  savingCms,
  cloudSyncRevision = 0,
  onOpenPaymentQrTab,
}: AdminDeskControlTabProps) {
  const { isAdmin } = useFirebase();
  const desk = draft.deskPortal || DEFAULT_CMS_CONFIG.deskPortal;
  const currency = desk.currencySymbol || '₹';

  const billingProcedures: BillingProcedureItem[] =
    Array.isArray(desk.billingProcedures) && desk.billingProcedures.length > 0
      ? desk.billingProcedures
      : DEFAULT_CMS_CONFIG.deskPortal.billingProcedures || [];

  const assessmentTypes: string[] =
    Array.isArray(desk.assessmentTypes) && desk.assessmentTypes.length > 0
      ? desk.assessmentTypes
      : DEFAULT_CMS_CONFIG.deskPortal.assessmentTypes || [];

  const [snapshot, setSnapshot] = useState<DeskStoreSnapshot>({
    patients: [],
    bookings: [],
    slotBlocks: [],
    invoices: [],
    clinicalNotes: [],
    expenses: [],
    initialAssessments: [],
  });
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [deskStaffUser, setDeskStaffUser] = useState('Reception Desk');
  const [deskStaffPass, setDeskStaffPass] = useState('');
  const [credFeedback, setCredFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [auditFeedback, setAuditFeedback] = useState<string | null>(null);
  const [auditSubTab, setAuditSubTab] = useState<AuditSubTab>('invoices');
  const [auditSearch, setAuditSearch] = useState('');

  // Catalog form additions
  const [newProcLabel, setNewProcLabel] = useState('');
  const [newProcCategory, setNewProcCategory] = useState('Modality');
  const [newProcPrice, setNewProcPrice] = useState('350');
  const [newAssessmentType, setNewAssessmentType] = useState('');

  // Audit Edit & Modal States
  const [viewingPatient, setViewingPatient] = useState<RegisteredPatient | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<PatientInvoiceRecord | null>(null);
  const [editingPatient, setEditingPatient] = useState<RegisteredPatient | null>(null);
  const [editingBooking, setEditingBooking] = useState<DeskBookingRecord | null>(null);
  const [editingNote, setEditingNote] = useState<ClinicalNoteRecord | null>(null);
  const [editingExpense, setEditingExpense] = useState<DeskExpenseRecord | null>(null);
  const [editingAssessment, setEditingAssessment] = useState<InitialAssessmentRecord | null>(null);
  const [previewPdf, setPreviewPdf] = useState<InitialAssessmentPdfDoc | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDeleteTarget | null>(null);
  const [selectedPatientIds, setSelectedPatientIds] = useState<string[]>([]);
  const [cascadeDeletePatient, setCascadeDeletePatient] = useState<boolean>(true);
  const [bulkDeletePatientsMode, setBulkDeletePatientsMode] = useState<'selected' | 'all' | null>(
    null
  );
  const [deletingPatientsBusy, setDeletingPatientsBusy] = useState<boolean>(false);

  const clinicMeta: ClinicHeaderMeta = useMemo(
    () => ({
      brandName: draft.clinicProfile.brandName.en,
      address: draft.clinicProfile.locationValue.en,
      phone: draft.clinicProfile.phoneValue,
    }),
    [
      draft.clinicProfile.brandName.en,
      draft.clinicProfile.locationValue.en,
      draft.clinicProfile.phoneValue,
    ]
  );

  const updateDesk = (patch: Partial<ClinicDeskSettings>) => {
    setDraft((prev) => ({
      ...prev,
      deskPortal: {
        ...(prev.deskPortal || DEFAULT_CMS_CONFIG.deskPortal),
        ...patch,
      },
    }));
  };

  const updateDeskFeature = (
    key: keyof ClinicDeskSettings['features'],
    val: boolean
  ) => {
    setDraft((prev) => {
      const curr = prev.deskPortal || DEFAULT_CMS_CONFIG.deskPortal;
      return {
        ...prev,
        deskPortal: {
          ...curr,
          features: {
            ...curr.features,
            [key]: val,
          },
        },
      };
    });
  };

  const updateServiceFee = (
    serviceId: string,
    field: 'singleSessionFee' | 'fiveSessionPackageFee' | 'tenSessionPackageFee',
    value: number
  ) => {
    setDraft((prev) => {
      const curr = prev.deskPortal || DEFAULT_CMS_CONFIG.deskPortal;
      const exists = curr.serviceFees.some((f) => f.serviceId === serviceId);
      const nextFees = exists
        ? curr.serviceFees.map((f) =>
            f.serviceId === serviceId ? { ...f, [field]: Math.max(0, value) } : f
          )
        : [
            ...curr.serviceFees,
            {
              serviceId,
              singleSessionFee: field === 'singleSessionFee' ? Math.max(0, value) : 600,
              fiveSessionPackageFee:
                field === 'fiveSessionPackageFee' ? Math.max(0, value) : 2750,
              tenSessionPackageFee:
                field === 'tenSessionPackageFee' ? Math.max(0, value) : 5000,
            },
          ];
      return {
        ...prev,
        deskPortal: {
          ...curr,
          serviceFees: nextFees,
        },
      };
    });
  };

  const handleAddProcedure = (e: FormEvent) => {
    e.preventDefault();
    if (!newProcLabel.trim()) return;
    const nextItem: BillingProcedureItem = {
      id: `proc-${Date.now().toString(36)}`,
      label: newProcLabel.trim().slice(0, 80),
      category: newProcCategory.trim().slice(0, 40) || 'Modality',
      defaultPrice: Math.max(0, Number(newProcPrice) || 0),
    };
    updateDesk({ billingProcedures: [...billingProcedures, nextItem] });
    setNewProcLabel('');
    setNewProcPrice('350');
  };

  const handleAddAssessmentType = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newAssessmentType.trim();
    if (!cleaned || assessmentTypes.includes(cleaned)) return;
    updateDesk({ assessmentTypes: [...assessmentTypes, cleaned] });
    setNewAssessmentType('');
  };

  const loadAuditSnapshot = useCallback(async () => {
    if (!adminToken) return;
    setLoadingAudit(true);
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
      setSnapshot(merged);
      writeLocalDeskBackup(merged);
    } catch {
      const localBackup = readLocalDeskBackup();
      if (localBackup) setSnapshot(localBackup);
    } finally {
      setLoadingAudit(false);
    }
  }, [adminToken, isAdmin]);

  useEffect(() => {
    void loadAuditSnapshot();
  }, [loadAuditSnapshot, cloudSyncRevision]);

  const handleSetDeskCredentials = async (e: FormEvent) => {
    e.preventDefault();
    setCredFeedback(null);
    if (deskStaffPass.length < 6) {
      setCredFeedback({ type: 'err', text: 'Staff passcode must be at least 6 characters.' });
      return;
    }
    try {
      const res = await fetch('/api/admin/desk-credentials', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          username: deskStaffUser.trim() || 'Reception Desk',
          password: deskStaffPass,
        }),
      });
      const data = (await res.json()) as { username?: string; error?: string };
      if (!res.ok) {
        setCredFeedback({ type: 'err', text: data.error || 'Could not save desk credentials.' });
        return;
      }
      setDeskStaffPass('');
      setCredFeedback({
        type: 'ok',
        text: `Front-Desk credentials updated for "${data.username}".`,
      });
    } catch {
      setCredFeedback({ type: 'err', text: 'Network error updating desk passcode.' });
    }
  };

  const handleVoidInvoice = async (invoiceId: string) => {
    setAuditFeedback(null);
    try {
      const res = await fetch(`/api/admin/desk/invoices/${invoiceId}/void`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const updated = (await res.json()) as PatientInvoiceRecord;
        setSnapshot((prev) => {
          const next = {
            ...prev,
            invoices: prev.invoices.map((inv) => (inv.id === updated.id ? updated : inv)),
          };
          writeLocalDeskBackup(next);
          return next;
        });
        if (canSyncWithFirestore(isAdmin)) {
          void cloudUpsertInvoice(updated).catch(() => undefined);
        }
        setAuditFeedback('Invoice voided and balance zeroed.');
      }
    } catch {
      setAuditFeedback('Failed to void invoice.');
    }
  };

  // Universal Audit Delete Handler
  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setAuditFeedback(null);
    setDeletingPatientsBusy(true);
    const target = confirmDelete;
    const prevSnapshot = snapshot;
    const endpointMap: Record<ConfirmDeleteTarget['kind'], string> = {
      invoice: `/api/desk/invoices/${target.id}`,
      patient: `/api/admin/desk/patients/${target.id}?cascade=${cascadeDeletePatient ? 'true' : 'false'}`,
      assessment: `/api/desk/initial-assessments/${target.id}`,
      booking: `/api/desk/bookings/${target.id}`,
      note: `/api/desk/clinical-notes/${target.id}`,
      expense: `/api/desk/expenses/${target.id}`,
    };
    try {
      const targetPatient =
        target.kind === 'patient' ? prevSnapshot.patients.find((p) => p.id === target.id) : undefined;
      const targetCode = targetPatient?.patientCode || '';
      const matchesTargetPatient = (rec: { patientId?: string; patientCode?: string }) =>
        rec.patientId === target.id || Boolean(targetCode && rec.patientCode === targetCode);

      if (target.kind === 'invoice') recordDeletedIds('invoices', [target.id]);
      else if (target.kind === 'assessment') recordDeletedIds('initialAssessments', [target.id]);
      else if (target.kind === 'booking') recordDeletedIds('bookings', [target.id]);
      else if (target.kind === 'note') recordDeletedIds('clinicalNotes', [target.id]);
      else if (target.kind === 'expense') recordDeletedIds('expenses', [target.id]);
      else if (target.kind === 'patient') {
        recordDeletedIds('patients', [target.id]);
        if (cascadeDeletePatient) {
          recordDeletedIds(
            'bookings',
            prevSnapshot.bookings.filter((x) => x.patientId === target.id).map((x) => x.id)
          );
          recordDeletedIds(
            'invoices',
            prevSnapshot.invoices.filter((x) => matchesTargetPatient(x)).map((x) => x.id)
          );
          recordDeletedIds(
            'clinicalNotes',
            (prevSnapshot.clinicalNotes || []).filter((x) => matchesTargetPatient(x)).map((x) => x.id)
          );
          recordDeletedIds(
            'initialAssessments',
            (prevSnapshot.initialAssessments || []).filter((x) => matchesTargetPatient(x)).map((x) => x.id)
          );
        }
      }

      const res = await fetch(endpointMap[target.kind], {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok || res.status === 404) {
        if (target.kind === 'patient') {
          setSelectedPatientIds((prev) => prev.filter((id) => id !== target.id));
        }
        if (canSyncWithFirestore(isAdmin)) {
          const tasks: Promise<void>[] = [];
          if (target.kind === 'invoice') tasks.push(cloudDeleteInvoice(target.id));
          else if (target.kind === 'assessment') tasks.push(cloudDeleteAssessment(target.id));
          else if (target.kind === 'booking') {
            const bk = prevSnapshot.bookings.find((x) => x.id === target.id);
            tasks.push(cloudDeleteBooking(target.id, bk?.appointmentDate, bk?.slotKey));
          }
          else if (target.kind === 'note') tasks.push(cloudDeleteClinicalNote(target.id));
          else if (target.kind === 'expense') tasks.push(cloudDeleteExpense(target.id));
          else if (target.kind === 'patient') {
            tasks.push(cloudDeletePatient(target.id));
            if (cascadeDeletePatient) {
              for (const b of prevSnapshot.bookings.filter((x) => x.patientId === target.id)) {
                tasks.push(cloudDeleteBooking(b.id, b.appointmentDate, b.slotKey));
              }
              for (const inv of prevSnapshot.invoices.filter((x) => matchesTargetPatient(x))) {
                tasks.push(cloudDeleteInvoice(inv.id));
              }
              for (const n of (prevSnapshot.clinicalNotes || []).filter((x) => matchesTargetPatient(x))) {
                tasks.push(cloudDeleteClinicalNote(n.id));
              }
              for (const ia of (prevSnapshot.initialAssessments || []).filter((x) => matchesTargetPatient(x))) {
                tasks.push(cloudDeleteAssessment(ia.id));
              }
            }
          }
          await Promise.allSettled(tasks);
        }
        setSnapshot((prev) => {
          const next: DeskStoreSnapshot = { ...prev };
          if (target.kind === 'invoice') {
            next.invoices = prev.invoices.filter((x) => x.id !== target.id);
          } else if (target.kind === 'assessment') {
            next.initialAssessments = (prev.initialAssessments || []).filter((x) => x.id !== target.id);
          } else if (target.kind === 'booking') {
            next.bookings = prev.bookings.filter((x) => x.id !== target.id);
          } else if (target.kind === 'note') {
            next.clinicalNotes = (prev.clinicalNotes || []).filter((x) => x.id !== target.id);
          } else if (target.kind === 'expense') {
            next.expenses = (prev.expenses || []).filter((x) => x.id !== target.id);
          } else if (target.kind === 'patient') {
            next.patients = prev.patients.filter((x) => x.id !== target.id);
            if (cascadeDeletePatient) {
              next.bookings = prev.bookings.filter((x) => x.patientId !== target.id);
              next.invoices = prev.invoices.filter((x) => !matchesTargetPatient(x));
              next.clinicalNotes = (prev.clinicalNotes || []).filter((x) => !matchesTargetPatient(x));
              next.initialAssessments = (prev.initialAssessments || []).filter((x) => !matchesTargetPatient(x));
            }
          }
          writeLocalDeskBackup(next);
          return next;
        });
        setAuditFeedback(
          target.kind === 'patient' && cascadeDeletePatient
            ? `Permanently deleted ${target.label} and linked clinical/billing records.`
            : `Permanently deleted ${target.label}.`
        );
        setConfirmDelete(null);
      } else {
        const err = (await res.json()) as { error?: string };
        setAuditFeedback(err.error || 'Failed to delete record.');
      }
    } catch {
      setAuditFeedback('Network error deleting record.');
    } finally {
      setDeletingPatientsBusy(false);
    }
  };

  // Admin Bulk / Remove-All Registered Patients
  const handleBulkDeletePatients = async () => {
    if (!bulkDeletePatientsMode) return;
    if (bulkDeletePatientsMode === 'selected' && selectedPatientIds.length === 0) return;
    setAuditFeedback(null);
    setDeletingPatientsBusy(true);
    const prevSnapshot = snapshot;
    const targetPatients =
      bulkDeletePatientsMode === 'all'
        ? prevSnapshot.patients
        : prevSnapshot.patients.filter((p) => selectedPatientIds.includes(p.id));
    const targetIds = targetPatients.map((p) => p.id);
    const targetIdSet = new Set(targetIds);
    const targetCodeSet = new Set(
      targetPatients.map((p) => p.patientCode).filter((code): code is string => Boolean(code))
    );
    const matchesTarget = (rec: { patientId?: string; patientCode?: string }) =>
      Boolean(rec.patientId && targetIdSet.has(rec.patientId)) ||
      Boolean(rec.patientCode && targetCodeSet.has(rec.patientCode));

    try {
      recordDeletedIds('patients', targetIds);
      if (cascadeDeletePatient) {
        recordDeletedIds(
          'bookings',
          prevSnapshot.bookings.filter((x) => x.patientId && targetIdSet.has(x.patientId)).map((x) => x.id)
        );
        recordDeletedIds(
          'invoices',
          prevSnapshot.invoices.filter((x) => matchesTarget(x)).map((x) => x.id)
        );
        recordDeletedIds(
          'clinicalNotes',
          (prevSnapshot.clinicalNotes || []).filter((x) => matchesTarget(x)).map((x) => x.id)
        );
        recordDeletedIds(
          'initialAssessments',
          (prevSnapshot.initialAssessments || []).filter((x) => matchesTarget(x)).map((x) => x.id)
        );
      }
      const res = await fetch('/api/admin/desk/patients/bulk-delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          mode: bulkDeletePatientsMode,
          ids: bulkDeletePatientsMode === 'selected' ? selectedPatientIds : undefined,
          cascade: cascadeDeletePatient,
        }),
      });
      const data = (await res.json()) as { deletedCount?: number; error?: string };
      if (!res.ok) {
        setAuditFeedback(data.error || 'Failed to remove registered patients.');
        return;
      }
      if (canSyncWithFirestore(isAdmin)) {
        const tasks: Promise<void>[] = targetIds.map((pid) => cloudDeletePatient(pid));
        if (cascadeDeletePatient) {
          for (const b of prevSnapshot.bookings.filter((x) => x.patientId && targetIdSet.has(x.patientId))) {
            tasks.push(cloudDeleteBooking(b.id, b.appointmentDate, b.slotKey));
          }
          for (const inv of prevSnapshot.invoices.filter((x) => matchesTarget(x))) {
            tasks.push(cloudDeleteInvoice(inv.id));
          }
          for (const n of (prevSnapshot.clinicalNotes || []).filter((x) => matchesTarget(x))) {
            tasks.push(cloudDeleteClinicalNote(n.id));
          }
          for (const ia of (prevSnapshot.initialAssessments || []).filter((x) => matchesTarget(x))) {
            tasks.push(cloudDeleteAssessment(ia.id));
          }
        }
        await Promise.allSettled(tasks);
      }
      setSnapshot((prev) => {
        const next: DeskStoreSnapshot = {
          ...prev,
          patients: prev.patients.filter((p) => !targetIdSet.has(p.id)),
          bookings: cascadeDeletePatient
            ? prev.bookings.filter((x) => !x.patientId || !targetIdSet.has(x.patientId))
            : prev.bookings,
          invoices: cascadeDeletePatient
            ? prev.invoices.filter((x) => !matchesTarget(x))
            : prev.invoices,
          clinicalNotes: cascadeDeletePatient
            ? (prev.clinicalNotes || []).filter((x) => !matchesTarget(x))
            : prev.clinicalNotes,
          initialAssessments: cascadeDeletePatient
            ? (prev.initialAssessments || []).filter((x) => !matchesTarget(x))
            : prev.initialAssessments,
        };
        writeLocalDeskBackup(next);
        return next;
      });
      const removed = data.deletedCount ?? targetIds.length;
      const mode = bulkDeletePatientsMode;
      setSelectedPatientIds([]);
      setBulkDeletePatientsMode(null);
      setAuditFeedback(
        mode === 'all'
          ? `Removed all ${removed} registered patient(s)${
              cascadeDeletePatient ? ' and linked records' : ''
            }.`
          : `Removed ${removed} selected patient(s)${
              cascadeDeletePatient ? ' and linked records' : ''
            }.`
      );
    } catch {
      setAuditFeedback('Network error removing registered patients.');
    } finally {
      setDeletingPatientsBusy(false);
    }
  };

  // Audit Save Edits
  const handleSaveEditedInvoice = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingInvoice) return;
    const svc = draft.services.find((s) => s.id === editingInvoice.serviceId);
    const items = editingInvoice.items.map((it) => ({
      ...it,
      total: Math.round(it.qty * it.unitPrice * 100) / 100,
    }));
    try {
      const res = await fetch(`/api/desk/invoices/${editingInvoice.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          ...editingInvoice,
          serviceTitle: svc?.title.en || editingInvoice.serviceTitle,
          items,
        }),
      });
      if (res.ok) {
        const updated = (await res.json()) as PatientInvoiceRecord;
        setSnapshot((prev) => {
          const next = {
            ...prev,
            invoices: prev.invoices.map((inv) => (inv.id === updated.id ? updated : inv)),
          };
          writeLocalDeskBackup(next);
          return next;
        });
        if (canSyncWithFirestore(isAdmin)) {
          void cloudUpsertInvoice(updated).catch(() => undefined);
        }
        setAuditFeedback(`Updated invoice ${updated.invoiceNumber}.`);
        setEditingInvoice(null);
      } else {
        const err = (await res.json()) as { error?: string };
        setAuditFeedback(err.error || 'Could not update invoice.');
      }
    } catch {
      setAuditFeedback('Network error updating invoice.');
    }
  };

  const handleSaveEditedPatient = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPatient) return;
    try {
      const res = await fetch(`/api/desk/patients/${editingPatient.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(editingPatient),
      });
      if (res.ok) {
        const updated = (await res.json()) as RegisteredPatient;
        setSnapshot((prev) => {
          const next = {
            ...prev,
            patients: prev.patients.map((p) => (p.id === updated.id ? updated : p)),
          };
          writeLocalDeskBackup(next);
          return next;
        });
        if (canSyncWithFirestore(isAdmin)) {
          void cloudUpsertPatient(updated).catch(() => undefined);
        }
        setAuditFeedback(`Updated patient ${updated.fullName}.`);
        setEditingPatient(null);
      }
    } catch {
      setAuditFeedback('Network error updating patient.');
    }
  };

  const handleSaveEditedBooking = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingBooking) return;
    const svc = draft.services.find((s) => s.id === editingBooking.serviceId);
    const slotObj = draft.timeSlots.find((s) => s.slotKey === editingBooking.slotKey);
    try {
      const res = await fetch(`/api/desk/bookings/${editingBooking.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          ...editingBooking,
          serviceTitle: svc?.title.en || editingBooking.serviceTitle,
          timeSlot: slotObj?.label || editingBooking.timeSlot,
        }),
      });
      if (res.ok) {
        const updated = (await res.json()) as DeskBookingRecord;
        setSnapshot((prev) => {
          const next = {
            ...prev,
            bookings: prev.bookings.map((b) => (b.id === updated.id ? updated : b)),
          };
          writeLocalDeskBackup(next);
          return next;
        });
        if (canSyncWithFirestore(isAdmin)) {
          void cloudUpsertBooking(updated).catch(() => undefined);
        }
        setAuditFeedback(`Updated booking ${updated.bookingCode}.`);
        setEditingBooking(null);
      } else {
        const err = (await res.json()) as { error?: string };
        setAuditFeedback(err.error || 'Could not update booking.');
      }
    } catch {
      setAuditFeedback('Network error updating booking.');
    }
  };

  const handleSaveEditedAssessment = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingAssessment) return;
    try {
      const res = await fetch(`/api/desk/initial-assessments/${editingAssessment.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(editingAssessment),
      });
      if (res.ok) {
        const updated = (await res.json()) as InitialAssessmentRecord;
        setSnapshot((prev) => {
          const next = {
            ...prev,
            initialAssessments: (prev.initialAssessments || []).map((ia) =>
              ia.id === updated.id ? updated : ia
            ),
          };
          writeLocalDeskBackup(next);
          return next;
        });
        if (canSyncWithFirestore(isAdmin)) {
          void cloudUpsertAssessment(updated).catch(() => undefined);
        }
        setAuditFeedback(`Updated assessment ${updated.assessmentCode}.`);
        setEditingAssessment(null);
      }
    } catch {
      setAuditFeedback('Network error updating initial assessment.');
    }
  };

  const handleSaveEditedNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingNote) return;
    try {
      const res = await fetch(`/api/desk/clinical-notes/${editingNote.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(editingNote),
      });
      if (res.ok) {
        const updated = (await res.json()) as ClinicalNoteRecord;
        setSnapshot((prev) => {
          const next = {
            ...prev,
            clinicalNotes: (prev.clinicalNotes || []).map((n) =>
              n.id === updated.id ? updated : n
            ),
          };
          writeLocalDeskBackup(next);
          return next;
        });
        if (canSyncWithFirestore(isAdmin)) {
          void cloudUpsertClinicalNote(updated).catch(() => undefined);
        }
        setAuditFeedback(`Updated clinical note for ${updated.patientName}.`);
        setEditingNote(null);
      }
    } catch {
      setAuditFeedback('Network error updating clinical note.');
    }
  };

  const handleSaveEditedExpense = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingExpense) return;
    try {
      const res = await fetch(`/api/desk/expenses/${editingExpense.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(editingExpense),
      });
      if (res.ok) {
        const updated = (await res.json()) as DeskExpenseRecord;
        setSnapshot((prev) => {
          const next = {
            ...prev,
            expenses: (prev.expenses || []).map((ex) => (ex.id === updated.id ? updated : ex)),
          };
          writeLocalDeskBackup(next);
          return next;
        });
        if (canSyncWithFirestore(isAdmin)) {
          void cloudUpsertExpense(updated).catch(() => undefined);
        }
        setAuditFeedback(`Updated expense (${updated.description}).`);
        setEditingExpense(null);
      }
    } catch {
      setAuditFeedback('Network error updating expense.');
    }
  };

  const totals = useMemo(() => {
    const active = snapshot.invoices.filter((i) => i.paymentStatus !== 'void');
    return {
      billed: active.reduce((s, i) => s + i.totalAmount, 0),
      collected: active.reduce((s, i) => s + i.amountPaid, 0),
      outstanding: active.reduce((s, i) => s + i.balanceDue, 0),
    };
  }, [snapshot.invoices]);

  const qLower = auditSearch.trim().toLowerCase();

  const assessments = snapshot.initialAssessments || [];
  const clinicalNotes = snapshot.clinicalNotes || [];
  const expenses = snapshot.expenses || [];

  return (
    <div className="space-y-8">
      {/* 1. Separate Clinic Website Activation & Governance */}
      <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B21B6] mb-1">
              <ShieldCheck className="w-4 h-4" />
              Doctor &amp; Owner Governance Over Separate Clinic Website
            </div>
            <h2 className="font-display text-lg font-bold text-[#23084E]">
              Clinic Front-Desk &amp; Patient Billing Website Controls
            </h2>
            <p className="text-xs text-[#4D3F68] mt-0.5">
              Separate staff web app accessible at{' '}
              <code className="font-mono text-[#5B21B6] bg-[#FAF8FF] px-1.5 py-0.5 rounded">
                /clinic
              </code>{' '}
              or{' '}
              <code className="font-mono text-[#5B21B6] bg-[#FAF8FF] px-1.5 py-0.5 rounded">
                /#/clinic
              </code>
              . Public visitors cannot access it without the staff passcode below.
            </p>
          </div>

          <button
            type="button"
            disabled={savingCms}
            onClick={() =>
              void onSaveCms(draft, 'Clinic Desk settings & fee schedule published.')
            }
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold rounded-xl shrink-0"
          >
            <Save className="w-4 h-4" />
            Save Desk Configuration
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <label className="flex items-center justify-between gap-3 p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] cursor-pointer">
            <div>
              <div className="text-sm font-bold text-[#23084E]">
                Enable Separate Clinic Desk Website
              </div>
              <div className="text-xs text-[#4D3F68]">
                Pause this switch anytime to lock all front-desk operations immediately.
              </div>
            </div>
            <input
              type="checkbox"
              checked={desk.enabled}
              onChange={(e) => updateDesk({ enabled: e.target.checked })}
              className="w-5 h-5 accent-[#5B21B6]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] cursor-pointer">
            <div>
              <div className="text-sm font-bold text-[#23084E]">
                Allow Desk Staff Fee Discounts
              </div>
              <div className="text-xs text-[#4D3F68]">
                Enforces your maximum discount % cap automatically on the server.
              </div>
            </div>
            <input
              type="checkbox"
              checked={desk.allowDeskDiscounts}
              onChange={(e) => updateDesk({ allowDeskDiscounts: e.target.checked })}
              className="w-5 h-5 accent-[#5B21B6]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#23084E] mb-1">
              Clinic Desk Website Title
            </label>
            <input
              type="text"
              value={desk.portalTitle}
              onChange={(e) => updateDesk({ portalTitle: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#23084E] mb-1">
              Doctor/Owner Notice Banner Shown to Front-Desk Staff
            </label>
            <input
              type="text"
              value={desk.deskNotice}
              onChange={(e) => updateDesk({ deskNotice: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            />
          </div>
        </div>

        {/* Desk Modules Switches */}
        <div>
          <div className="text-xs font-bold text-[#23084E] mb-2">
            Built-In Modules Enabled on Clinic Desk Website
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            {(
              [
                ['enablePatientRegistration', 'Patient Registration'],
                ['enableInitialAssessment', 'Initial Assessment & PDFs'],
                ['enableClinicalNotes', 'Clinical Notes & ROM'],
                ['enableSlotManagement', 'Slot & Walk-In Booking'],
                ['enableBillingManager', 'Billing & Amount Ledger'],
                ['enablePackageTracker', 'Package Session Tracker'],
                ['enableReceiptPrint', 'Printable Fee Receipts'],
                ['enableShiftAnalytics', 'Shift Close & Analytics'],
              ] as [keyof ClinicDeskSettings['features'], string][]
            ).map(([k, label]) => (
              <label
                key={k}
                className="flex items-center gap-2 p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={desk.features[k] !== false}
                  onChange={(e) => updateDeskFeature(k, e.target.checked)}
                  className="w-4 h-4 accent-[#5B21B6]"
                />
                <span className="font-medium text-[#170F26]">{label}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* 2. Front-Desk Staff Passcode & Financial Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={(e) => void handleSetDeskCredentials(e)}
          className="lg:col-span-5 bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#5B21B6]" />
            <h3 className="font-display text-base font-bold text-[#23084E]">
              Front-Desk Staff Login Passcode
            </h3>
          </div>
          <p className="text-xs text-[#4D3F68] leading-relaxed">
            Set or reset the reception desk staff username and passcode. Staff cannot access Doctor
            &amp; Owner Admin controls.
          </p>

          <div>
            <label className="block text-xs font-semibold mb-1">Staff Username</label>
            <input
              type="text"
              required
              value={deskStaffUser}
              onChange={(e) => setDeskStaffUser(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              New Front-Desk Passcode (min 6 chars)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={deskStaffPass}
              onChange={(e) => setDeskStaffPass(e.target.value)}
              placeholder="Enter new staff passcode"
              className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            />
          </div>

          {credFeedback && (
            <div
              className={`flex items-center gap-2 p-2.5 rounded-lg text-xs ${
                credFeedback.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-800 border border-red-200'
              }`}
            >
              {credFeedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{credFeedback.text}</span>
            </div>
          )}

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-[#23084E] hover:bg-[#3B0F7A] text-white text-xs font-semibold"
          >
            Set / Reset Front-Desk Passcode
          </button>
        </form>

        <div className="lg:col-span-7 bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-[#23084E]">
              Billing Defaults, Tax, Discount Limit &amp; UPI QR
            </h3>
            {onOpenPaymentQrTab && (
              <button
                type="button"
                onClick={onOpenPaymentQrTab}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#5B21B6] text-xs font-semibold"
              >
                Manage Full Payment QR &amp; UPI →
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Currency Symbol</label>
              <input
                type="text"
                maxLength={4}
                value={desk.currencySymbol}
                onChange={(e) => updateDesk({ currencySymbol: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Consultation Fee ({currency})
              </label>
              <input
                type="number"
                min={0}
                value={desk.consultationFee}
                onChange={(e) => updateDesk({ consultationFee: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Home Visit Surcharge ({currency})
              </label>
              <input
                type="number"
                min={0}
                value={desk.homeVisitSurcharge}
                onChange={(e) =>
                  updateDesk({ homeVisitSurcharge: Number(e.target.value) || 0 })
                }
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Tax %</label>
              <input
                type="number"
                min={0}
                max={30}
                step="0.5"
                value={desk.taxPercent}
                onChange={(e) => updateDesk({ taxPercent: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Max Desk Discount %</label>
              <input
                type="number"
                min={0}
                max={100}
                value={desk.maxDiscountPercent}
                onChange={(e) =>
                  updateDesk({ maxDiscountPercent: Number(e.target.value) || 0 })
                }
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Invoice Prefix</label>
              <input
                type="text"
                maxLength={12}
                value={desk.invoicePrefix}
                onChange={(e) => updateDesk({ invoicePrefix: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div className="col-span-2 sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">
                Clinic UPI ID (Enables Live Payment QR at Billing Desk)
              </label>
              <input
                type="text"
                value={desk.upiQrConfig?.upiId ?? desk.upiId}
                onChange={(e) => {
                  const nextUpi = e.target.value;
                  const resolved = resolveUpiQrConfig(desk, draft.clinicProfile.brandName.en);
                  updateDesk({
                    upiId: nextUpi,
                    upiQrConfig: { ...resolved, upiId: nextUpi },
                  });
                }}
                placeholder="e.g. kamatchinalamphysio@okicici"
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-semibold mb-1">UPI Merchant Name</label>
              <input
                type="text"
                value={desk.upiQrConfig?.merchantName ?? desk.upiMerchantName}
                onChange={(e) => {
                  const nextName = e.target.value;
                  const resolved = resolveUpiQrConfig(desk, draft.clinicProfile.brandName.en);
                  updateDesk({
                    upiMerchantName: nextName,
                    upiQrConfig: { ...resolved, merchantName: nextName },
                  });
                }}
                className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3. Service Package & Session Tariff Schedule */}
      <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-[#23084E]">
              Per-Service Session &amp; Package Fee Schedule ({currency})
            </h3>
            <p className="text-xs text-[#4D3F68]">
              Changes saved here automatically update prices loaded in the Clinic Front-Desk Billing
              tool.
            </p>
          </div>
          <button
            type="button"
            disabled={savingCms}
            onClick={() => void onSaveCms(draft, 'Service fee tariff published.')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#5B21B6] text-white text-xs font-semibold shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            Save Tariff Rates
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E5DDF5] text-left text-[#4D3F68]">
                <th className="py-2 pr-4">Treatment Discipline</th>
                <th className="py-2 px-2">Single Session ({currency})</th>
                <th className="py-2 px-2">5-Session Pack ({currency})</th>
                <th className="py-2 pl-2">10-Session Pack ({currency})</th>
              </tr>
            </thead>
            <tbody>
              {draft.services.map((svc) => {
                const fee = desk.serviceFees.find((f) => f.serviceId === svc.id) || {
                  serviceId: svc.id,
                  singleSessionFee: 600,
                  fiveSessionPackageFee: 2750,
                  tenSessionPackageFee: 5000,
                };
                return (
                  <tr key={svc.id} className="border-b border-[#F3EEFC]">
                    <td className="py-2.5 pr-4 font-semibold text-[#23084E]">
                      {svc.number}. {svc.title.en}
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        min={0}
                        value={fee.singleSessionFee}
                        onChange={(e) =>
                          updateServiceFee(
                            svc.id,
                            'singleSessionFee',
                            Number(e.target.value) || 0
                          )
                        }
                        className="w-28 px-2.5 py-1.5 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        min={0}
                        value={fee.fiveSessionPackageFee}
                        onChange={(e) =>
                          updateServiceFee(
                            svc.id,
                            'fiveSessionPackageFee',
                            Number(e.target.value) || 0
                          )
                        }
                        className="w-28 px-2.5 py-1.5 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                      />
                    </td>
                    <td className="py-2 pl-2">
                      <input
                        type="number"
                        min={0}
                        value={fee.tenSessionPackageFee}
                        onChange={(e) =>
                          updateServiceFee(
                            svc.id,
                            'tenSessionPackageFee',
                            Number(e.target.value) || 0
                          )
                        }
                        className="w-28 px-2.5 py-1.5 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3B. Dynamic Billing Procedures & Assessment Types Catalog */}
      <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-[#23084E]">
              Billing Procedures Catalog &amp; Initial Assessment Types
            </h3>
            <p className="text-xs text-[#4D3F68]">
              Manage quick-add billing modalities and patient assessment types available across the
              Clinic Desk website.
            </p>
          </div>
          <button
            type="button"
            disabled={savingCms}
            onClick={() =>
              void onSaveCms(draft, 'Billing procedures & assessment catalog published.')
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#5B21B6] text-white text-xs font-semibold shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            Save Catalogs
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Quick-Add Billing Procedures */}
          <div className="lg:col-span-7 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-[#5B21B6]">
              Quick-Add Billing Procedures ({billingProcedures.length})
            </div>

            <form
              onSubmit={handleAddProcedure}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2 bg-[#FAF8FF] border border-[#E5DDF5] p-3 rounded-xl"
            >
              <input
                type="text"
                required
                value={newProcLabel}
                onChange={(e) => setNewProcLabel(e.target.value)}
                placeholder="Procedure / Modality name"
                className="sm:col-span-6 px-3 py-1.5 text-xs bg-white border border-[#E5DDF5] rounded-lg"
              />
              <input
                type="text"
                value={newProcCategory}
                onChange={(e) => setNewProcCategory(e.target.value)}
                placeholder="Category"
                className="sm:col-span-3 px-2.5 py-1.5 text-xs bg-white border border-[#E5DDF5] rounded-lg"
              />
              <input
                type="number"
                min={0}
                value={newProcPrice}
                onChange={(e) => setNewProcPrice(e.target.value)}
                placeholder={currency}
                className="sm:col-span-2 px-2.5 py-1.5 text-xs font-mono bg-white border border-[#E5DDF5] rounded-lg"
              />
              <button
                type="submit"
                className="sm:col-span-1 flex items-center justify-center py-1.5 rounded-lg bg-[#5B21B6] text-white text-xs font-semibold"
                title="Add Billing Procedure"
              >
                <Plus className="w-4 h-4" />
              </button>
            </form>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {billingProcedures.map((proc, idx) => (
                <div
                  key={proc.id}
                  className="grid grid-cols-12 gap-2 items-center p-2 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF]/60 text-xs"
                >
                  <input
                    type="text"
                    value={proc.label}
                    onChange={(e) => {
                      const next = billingProcedures.map((p, i) =>
                        i === idx ? { ...p, label: e.target.value } : p
                      );
                      updateDesk({ billingProcedures: next });
                    }}
                    className="col-span-5 px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
                  />
                  <input
                    type="text"
                    value={proc.category}
                    onChange={(e) => {
                      const next = billingProcedures.map((p, i) =>
                        i === idx ? { ...p, category: e.target.value } : p
                      );
                      updateDesk({ billingProcedures: next });
                    }}
                    className="col-span-3 px-2 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
                  />
                  <input
                    type="number"
                    min={0}
                    value={proc.defaultPrice}
                    onChange={(e) => {
                      const next = billingProcedures.map((p, i) =>
                        i === idx
                          ? { ...p, defaultPrice: Math.max(0, Number(e.target.value) || 0) }
                          : p
                      );
                      updateDesk({ billingProcedures: next });
                    }}
                    className="col-span-3 px-2 py-1.5 font-mono bg-white border border-[#E5DDF5] rounded-lg text-right"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = billingProcedures.filter((_, i) => i !== idx);
                      updateDesk({ billingProcedures: next });
                    }}
                    className="col-span-1 flex justify-center text-red-600 hover:text-red-800"
                    aria-label={`Remove ${proc.label}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Assessment Types List */}
          <div className="lg:col-span-5 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-[#5B21B6]">
              Initial Assessment Types ({assessmentTypes.length})
            </div>

            <form
              onSubmit={handleAddAssessmentType}
              className="flex gap-2 bg-[#FAF8FF] border border-[#E5DDF5] p-3 rounded-xl"
            >
              <input
                type="text"
                required
                value={newAssessmentType}
                onChange={(e) => setNewAssessmentType(e.target.value)}
                placeholder="e.g. Pediatric Neuro Assessment"
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#E5DDF5] rounded-lg"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#5B21B6] text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </form>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {assessmentTypes.map((typeName, idx) => (
                <div
                  key={`${typeName}-${idx}`}
                  className="flex items-center gap-2 p-2 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF]/60 text-xs"
                >
                  <input
                    type="text"
                    value={typeName}
                    onChange={(e) => {
                      const next = assessmentTypes.map((t, i) =>
                        i === idx ? e.target.value : t
                      );
                      updateDesk({ assessmentTypes: next });
                    }}
                    className="flex-1 px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
                  />
                  {assessmentTypes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = assessmentTypes.filter((_, i) => i !== idx);
                        updateDesk({ assessmentTypes: next });
                      }}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                      aria-label={`Remove ${typeName}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Doctor & Owner Comprehensive Desk Oversight & Edit/Delete Audit */}
      <div className="printable-clinic-report bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-[#23084E]">
              Doctor &amp; Owner Clinic Desk Audit (Edit &amp; Delete Oversight)
            </h3>
            <p className="text-xs text-[#4D3F68]">
              Review, edit, void, or delete all records created on the Clinic Desk website.
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAuditSnapshot()}
              disabled={loadingAudit}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs font-semibold text-[#23084E]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAudit ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => downloadFinancialCsv(snapshot, currency)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3EEFC] text-xs font-semibold text-[#5B21B6]"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#23084E] text-white text-xs font-semibold"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Ledger
            </button>
          </div>
        </div>

        {auditFeedback && (
          <div className="no-print text-xs font-medium text-[#5B21B6] bg-[#F3EEFC] border border-[#E5DDF5] px-3.5 py-2 rounded-xl">
            {auditFeedback}
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
            <div className="flex items-center justify-between text-xs text-[#4D3F68]">
              <span>Desk Patients</span>
              <Users className="w-4 h-4 text-[#5B21B6]" />
            </div>
            <div className="font-display text-2xl font-bold text-[#23084E] mt-1">
              {snapshot.patients.length}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
            <div className="flex items-center justify-between text-xs text-[#4D3F68]">
              <span>Total Billed</span>
              <Receipt className="w-4 h-4 text-[#5B21B6]" />
            </div>
            <div className="font-display text-2xl font-bold text-[#23084E] font-mono mt-1">
              {currency}
              {totals.billed.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
            <div className="flex items-center justify-between text-xs text-[#4D3F68]">
              <span>Collected</span>
              <IndianRupee className="w-4 h-4 text-emerald-700" />
            </div>
            <div className="font-display text-2xl font-bold text-emerald-700 font-mono mt-1">
              {currency}
              {totals.collected.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
            <div className="flex items-center justify-between text-xs text-[#4D3F68]">
              <span>Outstanding</span>
              <Wallet className="w-4 h-4 text-amber-700" />
            </div>
            <div className="font-display text-2xl font-bold text-amber-700 font-mono mt-1">
              {currency}
              {totals.outstanding.toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        {/* Sub-Tabs & Search */}
        <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-[#E5DDF5]">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['invoices', `Invoices (${snapshot.invoices.length})`],
                ['patients', `Patients (${snapshot.patients.length})`],
                ['assessments', `Initial Assessments (${assessments.length})`],
                ['bookings', `Desk Bookings (${snapshot.bookings.length})`],
                ['notes', `Clinical Notes (${clinicalNotes.length})`],
                ['expenses', `Expenses (${expenses.length})`],
              ] as [AuditSubTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setAuditSubTab(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  auditSubTab === id
                    ? 'bg-[#23084E] text-white'
                    : 'bg-[#FAF8FF] border border-[#E5DDF5] text-[#4D3F68] hover:text-[#23084E]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="w-3.5 h-3.5 text-[#4D3F68] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Search audit records..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
            />
          </div>
        </div>

        {/* Sub-Tab 1: Invoices */}
        {auditSubTab === 'invoices' && (
          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {snapshot.invoices
              .filter(
                (i) =>
                  !qLower ||
                  i.invoiceNumber.toLowerCase().includes(qLower) ||
                  i.patientName.toLowerCase().includes(qLower) ||
                  i.patientCode.toLowerCase().includes(qLower)
              )
              .map((inv) => (
                <div
                  key={inv.id}
                  className="p-3.5 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-[#23084E]">
                      {inv.invoiceNumber} ·{' '}
                      <span className="uppercase text-[#5B21B6]">{inv.paymentStatus}</span> ·{' '}
                      {inv.packageType}
                    </div>
                    <div className="font-semibold text-[#170F26]">
                      {inv.patientName} ({inv.patientCode})
                    </div>
                    <div className="text-[#4D3F68] font-mono">
                      {inv.visitDate} · Paid {currency}
                      {inv.amountPaid} / {currency}
                      {inv.totalAmount}
                      {inv.balanceDue > 0 ? ` · Due ${currency}${inv.balanceDue}` : ''}
                    </div>
                  </div>
                  <div className="no-print flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingInvoice(inv)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] font-semibold"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    {inv.paymentStatus !== 'void' && (
                      <button
                        type="button"
                        onClick={() => void handleVoidInvoice(inv.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Void
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          kind: 'invoice',
                          id: inv.id,
                          label: `invoice ${inv.invoiceNumber}`,
                        })
                      }
                      className="p-1.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-700"
                      aria-label={`Delete ${inv.invoiceNumber}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* Sub-Tab 2: Patients */}
        {auditSubTab === 'patients' && (() => {
          const filteredAuditPatients = snapshot.patients.filter(
            (p) =>
              !qLower ||
              p.fullName.toLowerCase().includes(qLower) ||
              p.patientCode.toLowerCase().includes(qLower) ||
              p.phone.toLowerCase().includes(qLower) ||
              p.primaryCondition.toLowerCase().includes(qLower) ||
              p.referredBy.toLowerCase().includes(qLower) ||
              p.packageName.toLowerCase().includes(qLower)
          );
          return (
            <div className="space-y-3">
              {snapshot.patients.length > 0 && (
                <div className="no-print flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const visibleIds = filteredAuditPatients.map((p) => p.id);
                        const allVisibleSelected =
                          visibleIds.length > 0 &&
                          visibleIds.every((id) => selectedPatientIds.includes(id));
                        if (allVisibleSelected) {
                          setSelectedPatientIds((prev) =>
                            prev.filter((id) => !visibleIds.includes(id))
                          );
                        } else {
                          setSelectedPatientIds((prev) =>
                            Array.from(new Set([...prev, ...visibleIds]))
                          );
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                    >
                      {filteredAuditPatients.length > 0 &&
                      filteredAuditPatients.every((p) => selectedPatientIds.includes(p.id))
                        ? `Deselect All (${filteredAuditPatients.length})`
                        : `Select All (${filteredAuditPatients.length})`}
                    </button>
                    {selectedPatientIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setBulkDeletePatientsMode('selected')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete Selected ({selectedPatientIds.length})
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setBulkDeletePatientsMode('all')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove All Patients ({snapshot.patients.length})
                  </button>
                </div>
              )}

              {filteredAuditPatients.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#4D3F68] bg-[#FAF8FF] rounded-xl border border-dashed border-[#E5DDF5]">
                  No registered patients in Clinic Desk directory.
                </div>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                  {filteredAuditPatients.map((pt) => {
                    const isSelected = selectedPatientIds.includes(pt.id);
                    return (
                      <div
                        key={pt.id}
                        className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs transition-colors ${
                          isSelected
                            ? 'border-red-300 bg-red-50/40'
                            : 'border-[#E5DDF5] bg-[#FAF8FF]/60'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedPatientIds((prev) =>
                                  prev.includes(pt.id) ? prev : [...prev, pt.id]
                                );
                              } else {
                                setSelectedPatientIds((prev) =>
                                  prev.filter((id) => id !== pt.id)
                                );
                              }
                            }}
                            aria-label={`Select ${pt.fullName}`}
                            className="no-print w-4 h-4 mt-0.5 accent-red-600 rounded shrink-0"
                          />
                          <div>
                            <div className="font-mono font-bold text-[#5B21B6]">{pt.patientCode}</div>
                            <div className="font-semibold text-[#170F26]">
                              {pt.fullName} ({pt.age}y · {pt.gender})
                            </div>
                            <div className="text-[#4D3F68]">
                              {pt.phone} · {pt.completedSessions}/{pt.totalSessions} sessions ·{' '}
                              {pt.primaryCondition || 'General Ortho'}
                            </div>
                          </div>
                        </div>
                        <div className="no-print flex flex-wrap items-stretch gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setViewingPatient(pt)}
                            title="Full Details"
                            className="inline-flex flex-col items-center justify-center gap-1 px-2.5 py-1.5 min-w-[68px] rounded-xl bg-[#23084E] hover:bg-[#170536] text-[10px] leading-tight text-white font-semibold whitespace-nowrap transition-colors"
                          >
                            <span className="leading-none">Full Details</span>
                            <Eye className="w-4 h-4 shrink-0" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPatient(pt)}
                            title="Edit Patient"
                            className="inline-flex flex-col items-center justify-center gap-1 px-2.5 py-1.5 min-w-[56px] rounded-xl bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[10px] leading-tight text-[#23084E] font-semibold whitespace-nowrap transition-colors"
                          >
                            <span className="leading-none">Edit</span>
                            <Edit3 className="w-4 h-4 shrink-0" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'patient',
                                id: pt.id,
                                label: `patient ${pt.fullName} (${pt.patientCode})`,
                              })
                            }
                            title="Delete Patient"
                            className="inline-flex flex-col items-center justify-center gap-1 px-2.5 py-1.5 min-w-[56px] rounded-xl bg-white border border-red-200 hover:bg-red-50 text-[10px] leading-tight text-red-700 font-semibold whitespace-nowrap transition-colors"
                            aria-label={`Delete ${pt.fullName}`}
                          >
                            <span className="leading-none">Delete</span>
                            <Trash2 className="w-4 h-4 shrink-0" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* Sub-Tab 3: Initial Assessments & Uploaded PDFs */}
        {auditSubTab === 'assessments' && (
          <div className="space-y-3">
            {assessments.length > 0 && (
              <div className="no-print flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs">
                <span className="font-semibold text-[#23084E]">
                  Download Assessment Register ({assessments.length}):
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['pdf', 'xls', 'csv', 'json'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => {
                        exportAllInitialAssessments(assessments, fmt, clinicMeta);
                        setAuditFeedback(
                          `Exported ${assessments.length} Initial Assessments as ${fmt.toUpperCase()}.`
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] font-semibold text-[#5B21B6] uppercase"
                    >
                      <Download className="w-3 h-3" />
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {assessments.length === 0 ? (
                <p className="text-xs text-[#4D3F68] p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
                  No Initial Assessments submitted yet from the Clinic Desk website.
                </p>
              ) : (
                assessments
                  .filter(
                    (a) =>
                      !qLower ||
                      a.assessmentCode.toLowerCase().includes(qLower) ||
                      a.patientName.toLowerCase().includes(qLower) ||
                      a.assessmentType.toLowerCase().includes(qLower) ||
                      a.provisionalDiagnosis.toLowerCase().includes(qLower)
                  )
                  .map((rec) => (
                    <div
                      key={rec.id}
                      className="p-3.5 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF]/60 space-y-2 text-xs"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-[#23084E]">
                              {rec.assessmentCode}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-[#F3EEFC] text-[#5B21B6] font-semibold">
                              {rec.assessmentType}
                            </span>
                            <span className="text-[#4D3F68] font-mono">{rec.dateOfReference}</span>
                          </div>
                          <div className="font-semibold text-[#170F26] mt-0.5">
                            {rec.patientName} ({rec.patientCode || 'Walk-In'}) · Pain{' '}
                            {rec.painHistory?.score ?? 0}/10
                          </div>
                          <div className="text-[#4D3F68]">
                            {rec.provisionalDiagnosis || 'No provisional diagnosis noted'} ·{' '}
                            {rec.pdfDocument ? `PDF: ${rec.pdfDocument.fileName}` : 'No PDF attached'}
                          </div>
                        </div>
                        <div className="no-print flex flex-wrap items-center gap-1.5 shrink-0">
                          {rec.pdfDocument && (
                            <button
                              type="button"
                              onClick={() => setPreviewPdf(rec.pdfDocument || null)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#5B21B6] font-semibold"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Attached PDF
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setEditingAssessment(rec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] font-semibold"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'assessment',
                                id: rec.id,
                                label: `initial assessment ${rec.assessmentCode}`,
                              })
                            }
                            className="p-1.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="no-print flex flex-wrap items-center gap-1 pt-1 border-t border-[#E5DDF5]">
                        <span className="text-[10px] font-bold uppercase text-[#4D3F68] mr-1">
                          Download Format:
                        </span>
                        {(
                          [
                            ['pdf', 'PDF'],
                            ['doc', 'Word (.doc)'],
                            ['xls', 'Excel (.xls)'],
                            ['csv', 'CSV'],
                            ['html', 'HTML'],
                            ['txt', 'TXT'],
                            ['json', 'JSON'],
                          ] as [InitialAssessmentExportFormat, string][]
                        ).map(([fmt, label]) => (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => {
                              exportInitialAssessment(rec, fmt, clinicMeta);
                              setAuditFeedback(
                                `Downloaded ${rec.assessmentCode} as ${fmt.toUpperCase()}.`
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[10px] font-semibold text-[#5B21B6]"
                          >
                            <Download className="w-2.5 h-2.5" />
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        )}

        {/* Sub-Tab 4: Desk Bookings */}
        {auditSubTab === 'bookings' && (
          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {snapshot.bookings
              .filter(
                (b) =>
                  !qLower ||
                  b.bookingCode.toLowerCase().includes(qLower) ||
                  b.patientName.toLowerCase().includes(qLower)
              )
              .map((b) => (
                <div
                  key={b.id}
                  className="p-3.5 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-[#23084E]">
                      {b.bookingCode} · <span className="text-[#5B21B6]">{b.queueStatus}</span> ·{' '}
                      {b.visitType}
                    </div>
                    <div className="font-semibold text-[#170F26]">
                      {b.patientName} ({b.patientPhone})
                    </div>
                    <div className="text-[#4D3F68] font-mono">
                      {b.appointmentDate} · {b.timeSlot} · {b.serviceTitle}
                    </div>
                  </div>
                  <div className="no-print flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingBooking(b)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] font-semibold"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          kind: 'booking',
                          id: b.id,
                          label: `booking ${b.bookingCode}`,
                        })
                      }
                      className="p-1.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* Sub-Tab 5: Clinical Notes */}
        {auditSubTab === 'notes' && (
          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {clinicalNotes
              .filter(
                (n) =>
                  !qLower ||
                  n.patientName.toLowerCase().includes(qLower) ||
                  n.therapistName.toLowerCase().includes(qLower)
              )
              .map((note) => (
                <div
                  key={note.id}
                  className="p-3.5 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-[#5B21B6]">
                      {note.visitDate} · {note.patientCode} · ROM{' '}
                      {note.romMeasurements && note.romMeasurements.length > 0
                        ? `${note.romMeasurements[0].joint} ${note.romMeasurements[0].measuredDeg}°`
                        : '—'}
                    </div>
                    <div className="font-semibold text-[#170F26]">
                      {note.patientName} · Therapist: {note.therapistName}
                    </div>
                    <div className="text-[#4D3F68] line-clamp-1">{note.subjective}</div>
                  </div>
                  <div className="no-print flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingNote(note)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] font-semibold"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          kind: 'note',
                          id: note.id,
                          label: `clinical note (${note.patientName})`,
                        })
                      }
                      className="p-1.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* Sub-Tab 6: Expenses */}
        {auditSubTab === 'expenses' && (
          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {expenses
              .filter(
                (ex) =>
                  !qLower ||
                  ex.description.toLowerCase().includes(qLower) ||
                  ex.category.toLowerCase().includes(qLower)
              )
              .map((ex) => (
                <div
                  key={ex.id}
                  className="p-3.5 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-[#23084E]">
                      {ex.expenseDate} · {ex.category} · {currency}
                      {ex.amount}
                    </div>
                    <div className="font-semibold text-[#170F26]">{ex.description}</div>
                    <div className="text-[#4D3F68]">{ex.paidVia}</div>
                  </div>
                  <div className="no-print flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingExpense(ex)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] font-semibold"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          kind: 'expense',
                          id: ex.id,
                          label: `expense "${ex.description}"`,
                        })
                      }
                      className="p-1.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Edit Invoice Modal (Admin - Uncapped Discount) */}
      {editingInvoice && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Admin Edit Invoice · {editingInvoice.invoiceNumber}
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Patient Name</label>
                  <input
                    type="text"
                    required
                    value={editingInvoice.patientName}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv ? { ...inv, patientName: e.target.value } : inv
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Phone</label>
                  <input
                    type="tel"
                    value={editingInvoice.patientPhone}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv ? { ...inv, patientPhone: e.target.value } : inv
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Visit Date</label>
                  <input
                    type="date"
                    value={editingInvoice.visitDate}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv ? { ...inv, visitDate: e.target.value } : inv
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Due Date</label>
                  <input
                    type="date"
                    value={editingInvoice.dueDate || ''}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv ? { ...inv, dueDate: e.target.value } : inv
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    Admin Discount ({currency}) — Uncapped
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editingInvoice.discountAmount}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv
                          ? { ...inv, discountAmount: Math.max(0, Number(e.target.value) || 0) }
                          : inv
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Tax %</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step="0.5"
                    value={editingInvoice.taxPercent ?? 0}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv
                          ? {
                              ...inv,
                              taxPercent: Math.min(30, Math.max(0, Number(e.target.value) || 0)),
                            }
                          : inv
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Amount Paid ({currency})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editingInvoice.amountPaid}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv
                          ? { ...inv, amountPaid: Math.max(0, Number(e.target.value) || 0) }
                          : inv
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Payment Method</label>
                  <select
                    value={editingInvoice.paymentMethod}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv
                          ? { ...inv, paymentMethod: e.target.value as PaymentMethod }
                          : inv
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Card">Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Insurance">Insurance</option>
                  </select>
                </div>
              </div>

              <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between font-bold text-[#23084E]">
                  <span>Line Items</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingInvoice((inv) =>
                        inv
                          ? {
                              ...inv,
                              items: [
                                ...inv.items,
                                { description: 'Physio Item', qty: 1, unitPrice: 300, total: 300 },
                              ],
                            }
                          : inv
                      )
                    }
                    className="text-[#5B21B6]"
                  >
                    + Add Row
                  </button>
                </div>
                {editingInvoice.items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) =>
                        setEditingInvoice((inv) =>
                          inv
                            ? {
                                ...inv,
                                items: inv.items.map((it, i) =>
                                  i === idx ? { ...it, description: e.target.value } : it
                                ),
                              }
                            : inv
                        )
                      }
                      className="col-span-6 px-2 py-1 bg-white border border-[#E5DDF5] rounded"
                    />
                    <input
                      type="number"
                      min={1}
                      value={item.qty}
                      onChange={(e) => {
                        const q = Math.max(1, Number(e.target.value) || 1);
                        setEditingInvoice((inv) =>
                          inv
                            ? {
                                ...inv,
                                items: inv.items.map((it, i) =>
                                  i === idx ? { ...it, qty: q, total: q * it.unitPrice } : it
                                ),
                              }
                            : inv
                        );
                      }}
                      className="col-span-2 px-2 py-1 font-mono bg-white border border-[#E5DDF5] rounded text-center"
                    />
                    <input
                      type="number"
                      min={0}
                      value={item.unitPrice}
                      onChange={(e) => {
                        const p = Math.max(0, Number(e.target.value) || 0);
                        setEditingInvoice((inv) =>
                          inv
                            ? {
                                ...inv,
                                items: inv.items.map((it, i) =>
                                  i === idx ? { ...it, unitPrice: p, total: it.qty * p } : it
                                ),
                              }
                            : inv
                        );
                      }}
                      className="col-span-3 px-2 py-1 font-mono bg-white border border-[#E5DDF5] rounded text-right"
                    />
                    <button
                      type="button"
                      disabled={editingInvoice.items.length <= 1}
                      onClick={() =>
                        setEditingInvoice((inv) =>
                          inv
                            ? { ...inv, items: inv.items.filter((_, i) => i !== idx) }
                            : inv
                        )
                      }
                      className="col-span-1 flex justify-center text-red-600 disabled:opacity-30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingInvoice(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  Save Invoice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Patient Modal */}
      {editingPatient && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Admin Edit Patient · {editingPatient.patientCode}
              </h3>
              <button
                type="button"
                onClick={() => setEditingPatient(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEditedPatient(e)} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block font-semibold mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={editingPatient.fullName}
                    onChange={(e) =>
                      setEditingPatient((p) => (p ? { ...p, fullName: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Phone</label>
                  <input
                    type="tel"
                    required
                    value={editingPatient.phone}
                    onChange={(e) =>
                      setEditingPatient((p) => (p ? { ...p, phone: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Age</label>
                  <input
                    type="number"
                    min={1}
                    value={editingPatient.age}
                    onChange={(e) =>
                      setEditingPatient((p) =>
                        p ? { ...p, age: Math.max(1, Number(e.target.value) || 1) } : p
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Completed Sessions</label>
                  <input
                    type="number"
                    min={0}
                    value={editingPatient.completedSessions}
                    onChange={(e) =>
                      setEditingPatient((p) =>
                        p
                          ? { ...p, completedSessions: Math.max(0, Number(e.target.value) || 0) }
                          : p
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Total Sessions</label>
                  <input
                    type="number"
                    min={1}
                    value={editingPatient.totalSessions}
                    onChange={(e) =>
                      setEditingPatient((p) =>
                        p ? { ...p, totalSessions: Math.max(1, Number(e.target.value) || 1) } : p
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold mb-1">Condition / Diagnosis</label>
                  <input
                    type="text"
                    value={editingPatient.primaryCondition}
                    onChange={(e) =>
                      setEditingPatient((p) =>
                        p ? { ...p, primaryCondition: e.target.value } : p
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={editingPatient.notes}
                    onChange={(e) =>
                      setEditingPatient((p) => (p ? { ...p, notes: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingPatient(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  Save Patient
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Booking Modal */}
      {editingBooking && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Admin Edit Desk Booking · {editingBooking.bookingCode}
              </h3>
              <button
                type="button"
                onClick={() => setEditingBooking(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEditedBooking(e)} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Patient Name</label>
                  <input
                    type="text"
                    required
                    value={editingBooking.patientName}
                    onChange={(e) =>
                      setEditingBooking((b) => (b ? { ...b, patientName: e.target.value } : b))
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Phone</label>
                  <input
                    type="tel"
                    required
                    value={editingBooking.patientPhone}
                    onChange={(e) =>
                      setEditingBooking((b) => (b ? { ...b, patientPhone: e.target.value } : b))
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Date</label>
                  <input
                    type="date"
                    value={editingBooking.appointmentDate}
                    onChange={(e) =>
                      setEditingBooking((b) =>
                        b ? { ...b, appointmentDate: e.target.value } : b
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Time Slot</label>
                  <select
                    value={editingBooking.slotKey}
                    onChange={(e) => {
                      const slot = draft.timeSlots.find((s) => s.slotKey === e.target.value);
                      setEditingBooking((b) =>
                        b
                          ? { ...b, slotKey: e.target.value, timeSlot: slot?.label || b.timeSlot }
                          : b
                      );
                    }}
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {draft.timeSlots.map((s) => (
                      <option key={s.slotKey} value={s.slotKey}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Queue Status</label>
                  <select
                    value={editingBooking.queueStatus}
                    onChange={(e) =>
                      setEditingBooking((b) =>
                        b ? { ...b, queueStatus: e.target.value as QueueStatus } : b
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    <option value="waiting">Waiting</option>
                    <option value="checked_in">Checked In</option>
                    <option value="in_session">In Therapy</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Visit Channel</label>
                  <select
                    value={editingBooking.visitType}
                    onChange={(e) =>
                      setEditingBooking((b) =>
                        b
                          ? { ...b, visitType: e.target.value as DeskBookingRecord['visitType'] }
                          : b
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    <option value="Walk-In">Walk-In</option>
                    <option value="Phone Desk">Phone Desk</option>
                    <option value="Home Visit">Home Visit</option>
                    <option value="Follow-Up">Follow-Up</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingBooking(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  Save Booking
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Initial Assessment Modal */}
      {editingAssessment && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Admin Edit Initial Assessment · {editingAssessment.assessmentCode}
              </h3>
              <button
                type="button"
                onClick={() => setEditingAssessment(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEditedAssessment(e)} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Assessment Type</label>
                  <select
                    value={editingAssessment.assessmentType}
                    onChange={(e) =>
                      setEditingAssessment((a) =>
                        a ? { ...a, assessmentType: e.target.value } : a
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {assessmentTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Provisional Diagnosis</label>
                  <input
                    type="text"
                    value={editingAssessment.provisionalDiagnosis}
                    onChange={(e) =>
                      setEditingAssessment((a) =>
                        a ? { ...a, provisionalDiagnosis: e.target.value } : a
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Chief Complaints</label>
                  <textarea
                    rows={2}
                    value={editingAssessment.chiefComplaints}
                    onChange={(e) =>
                      setEditingAssessment((a) =>
                        a ? { ...a, chiefComplaints: e.target.value } : a
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Treatment Plan</label>
                  <textarea
                    rows={2}
                    value={editingAssessment.treatmentPlan}
                    onChange={(e) =>
                      setEditingAssessment((a) =>
                        a ? { ...a, treatmentPlan: e.target.value } : a
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Prognosis</label>
                  <input
                    type="text"
                    value={editingAssessment.prognosis}
                    onChange={(e) =>
                      setEditingAssessment((a) =>
                        a ? { ...a, prognosis: e.target.value } : a
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Consultant Physiotherapist</label>
                  <input
                    type="text"
                    value={editingAssessment.consultantPhysiotherapist}
                    onChange={(e) =>
                      setEditingAssessment((a) =>
                        a ? { ...a, consultantPhysiotherapist: e.target.value } : a
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingAssessment(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  Save Assessment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Clinical Note Modal */}
      {editingNote && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Admin Edit Clinical Note · {editingNote.patientName}
              </h3>
              <button
                type="button"
                onClick={() => setEditingNote(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEditedNote(e)} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Subjective (S)</label>
                <textarea
                  rows={2}
                  value={editingNote.subjective}
                  onChange={(e) =>
                    setEditingNote((n) => (n ? { ...n, subjective: e.target.value } : n))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Objective &amp; ROM (O)</label>
                <textarea
                  rows={2}
                  value={editingNote.objective}
                  onChange={(e) =>
                    setEditingNote((n) => (n ? { ...n, objective: e.target.value } : n))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Assessment &amp; Plan</label>
                <textarea
                  rows={2}
                  value={editingNote.plan}
                  onChange={(e) =>
                    setEditingNote((n) => (n ? { ...n, plan: e.target.value } : n))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingNote(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  Save Note
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Expense Modal */}
      {editingExpense && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Admin Edit Desk Expense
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
              <div>
                <label className="block font-semibold mb-1">Expense Description</label>
                <input
                  type="text"
                  required
                  value={editingExpense.description}
                  onChange={(e) =>
                    setEditingExpense((ex) => (ex ? { ...ex, description: e.target.value } : ex))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Amount ({currency})</label>
                  <input
                    type="number"
                    min={0}
                    value={editingExpense.amount}
                    onChange={(e) =>
                      setEditingExpense((ex) =>
                        ex ? { ...ex, amount: Math.max(0, Number(e.target.value) || 0) } : ex
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Date</label>
                  <input
                    type="date"
                    value={editingExpense.expenseDate}
                    onChange={(e) =>
                      setEditingExpense((ex) =>
                        ex ? { ...ex, expenseDate: e.target.value } : ex
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingExpense(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  Save Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inline PDF Preview Modal */}
      {previewPdf && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-4xl w-full h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-[#E5DDF5] flex items-center justify-between gap-3">
              <div className="font-display font-bold text-sm text-[#23084E] truncate">
                {previewPdf.fileName}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewPdf.url}
                  download={previewPdf.fileName}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F3EEFC] text-[#5B21B6] text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewPdf(null)}
                  className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe
              src={previewPdf.url}
              title={previewPdf.fileName}
              className="flex-1 w-full border-0 bg-slate-100"
            />
          </div>
        </div>
      )}

      {/* In-App Delete Confirmation Modal (Never window.confirm) */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-[#23084E]">Confirm Deletion</h3>
            <p className="text-xs text-[#4D3F68] leading-relaxed">
              Are you sure you want to permanently delete <strong>{confirmDelete.label}</strong>?
              This action cannot be undone.
            </p>
            {confirmDelete.kind === 'patient' && (
              <label className="flex items-start gap-2 p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs font-medium text-[#23084E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={cascadeDeletePatient}
                  onChange={(e) => setCascadeDeletePatient(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-red-600 rounded"
                />
                <span>
                  Also remove all linked Initial Assessments, Clinical Notes, Desk Bookings &
                  Invoices for this patient
                </span>
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingPatientsBusy}
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingPatientsBusy}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {deletingPatientsBusy ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {bulkDeletePatientsMode && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-red-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-red-800">
              {bulkDeletePatientsMode === 'all'
                ? 'Remove All Registered Patients?'
                : `Delete ${selectedPatientIds.length} Selected Patient(s)?`}
            </h3>
            <p className="text-xs text-[#4D3F68] leading-relaxed">
              {bulkDeletePatientsMode === 'all'
                ? `This will permanently remove all ${snapshot.patients.length} registered patient record(s) from the clinic database.`
                : `This will permanently remove the ${selectedPatientIds.length} selected registered patient record(s).`}
            </p>
            <label className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-900 cursor-pointer">
              <input
                type="checkbox"
                checked={cascadeDeletePatient}
                onChange={(e) => setCascadeDeletePatient(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-red-600 rounded"
              />
              <span>
                Also delete all linked Initial Assessments, Clinical Notes, Desk Bookings &
                Invoices for the removed patient(s)
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingPatientsBusy}
                onClick={() => setBulkDeletePatientsMode(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingPatientsBusy}
                onClick={() => void handleBulkDeletePatients()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {deletingPatientsBusy
                  ? 'Removing...'
                  : bulkDeletePatientsMode === 'all'
                    ? 'Remove All Patients'
                    : `Delete ${selectedPatientIds.length} Selected`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full 360 Patient Details & Clinical History Modal */}
      <PatientProfileModal
        patient={
          viewingPatient
            ? snapshot.patients.find((p) => p.id === viewingPatient.id) || viewingPatient
            : null
        }
        snapshot={snapshot}
        cms={draft}
        currency={currency}
        onClose={() => setViewingPatient(null)}
        onEditPatient={(pt) => setEditingPatient(pt)}
        onDeletePatient={(pt) => {
          setViewingPatient(null);
          setConfirmDelete({
            kind: 'patient',
            id: pt.id,
            label: `patient ${pt.fullName} (${pt.patientCode})`,
          });
        }}
      />
    </div>
  );
}
