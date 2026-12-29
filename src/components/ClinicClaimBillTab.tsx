import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileJson,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { canSyncWithFirestore, cloudDeleteClaimBill, cloudUpsertClaimBill, recordDeletedIds, writeLocalDeskBackup } from '../lib/clinicFirestoreSync';
import {
  amountInWords,
  buildClaimBillPdfDoc,
  buildClaimBillWhatsAppText,
  buildClaimBillWhatsAppUrl,
  downloadClaimBillCsv,
  downloadClaimBillJson,
  downloadClaimBillPdf,
  downloadClaimBillPng,
  downloadClaimBillWordDoc,
} from '../lib/claimBillExport';
import { aiDraftClaimSummary } from '../lib/clinicAiClient';
import type {
  ClaimBillFormat,
  ClaimBillLineItem,
  ClaimBillRecord,
  ClaimBillType,
  DeskStoreSnapshot,
  PatientInvoiceRecord,
  PaymentMethod,
  RegisteredPatient,
} from '../types/clinicDesk';

export type ClaimPrefillSeed = {
  invoice?: PatientInvoiceRecord;
  patient?: RegisteredPatient;
} | null;

interface ClinicClaimBillTabProps {
  cms: ClinicCmsConfig;
  deskToken: string;
  snapshot: DeskStoreSnapshot;
  setSnapshot: React.Dispatch<React.SetStateAction<DeskStoreSnapshot>>;
  prefillClaimSeed?: ClaimPrefillSeed;
  onClearPrefillSeed?: () => void;
  staffName: string;
  isAdmin: boolean;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

const REG_DEFAULTS_STORAGE_KEY = 'kn_claim_reg_defaults_v1';

const CLAIM_TYPES: ClaimBillType[] = [
  'Health Insurance / Mediclaim',
  'Corporate Reimbursement',
  'Personal Accident / Ortho',
  'Govt / CGHS / ESI',
  'Self / Employer Claim',
];

const CLAIM_FORMAT_META: { id: ClaimBillFormat; label: string; hint: string }[] = [
  { id: 'a4_official', label: 'A4 Official Mediclaim', hint: 'Standard full-page insurance claim' },
  { id: 'a5_compact', label: 'A5 Compact Slip', hint: 'Half-page compact claim slip' },
  {
    id: 'consolidated_clinical',
    label: 'Consolidated + Clinical Summary',
    hint: 'Includes recovery & functional notes',
  },
];

function todayIso(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatMoney(currency: string, val: number): string {
  const num = Number(val) || 0;
  return `${currency}${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function nextClaimNumberSuggestion(existing: ClaimBillRecord[]): string {
  const year = new Date().getFullYear();
  const prefix = `KN-CLM-${year}-`;
  let maxSeq = 0;
  for (const c of existing) {
    if (c.claimNumber?.startsWith(prefix)) {
      const n = Number(c.claimNumber.slice(prefix.length));
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

function loadRegDefaults(): { clinicRegNumber: string; doctorRegNumber: string } {
  try {
    const raw = window.localStorage.getItem(REG_DEFAULTS_STORAGE_KEY);
    if (!raw) return { clinicRegNumber: '', doctorRegNumber: '' };
    const parsed = JSON.parse(raw) as { clinicRegNumber?: string; doctorRegNumber?: string };
    return {
      clinicRegNumber: String(parsed.clinicRegNumber || ''),
      doctorRegNumber: String(parsed.doctorRegNumber || ''),
    };
  } catch {
    return { clinicRegNumber: '', doctorRegNumber: '' };
  }
}

function saveRegDefaults(clinicRegNumber: string, doctorRegNumber: string) {
  try {
    window.localStorage.setItem(
      REG_DEFAULTS_STORAGE_KEY,
      JSON.stringify({ clinicRegNumber, doctorRegNumber })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function ClinicClaimBillTab({
  cms,
  deskToken,
  snapshot,
  setSnapshot,
  prefillClaimSeed,
  onClearPrefillSeed,
  staffName,
  isAdmin,
  onNotify,
}: ClinicClaimBillTabProps) {
  const currency = cms.deskPortal?.currencySymbol || '₹';
  const claimBills = snapshot.claimBills || [];
  const defaultReg = useMemo(() => loadRegDefaults(), []);
  const defaultDeclaration = `I hereby certify that the physiotherapy assessment, clinical sessions, and modalities listed above were genuinely administered to the named patient at ${cms.clinicProfile.brandName.en} and the billed amount has been/is due to be settled as stated.`;

  const [editingClaimId, setEditingClaimId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [claimNumber, setClaimNumber] = useState<string>(() =>
    nextClaimNumberSuggestion(claimBills)
  );
  const [issueDate, setIssueDate] = useState<string>(todayIso());
  const [claimType, setClaimType] = useState<ClaimBillType>('Health Insurance / Mediclaim');
  const [preferredFormat, setPreferredFormat] = useState<ClaimBillFormat>('a4_official');
  const [sourceInvoiceId, setSourceInvoiceId] = useState<string>('');
  const [sourceInvoiceNumbers, setSourceInvoiceNumbers] = useState<string>('');

  const [patientId, setPatientId] = useState<string>('');
  const [patientCode, setPatientCode] = useState<string>('WALK-IN');
  const [patientName, setPatientName] = useState<string>('');
  const [patientAge, setPatientAge] = useState<string>('');
  const [patientGender, setPatientGender] = useState<'Female' | 'Male' | 'Other'>('Female');
  const [patientPhone, setPatientPhone] = useState<string>('');
  const [patientAddress, setPatientAddress] = useState<string>('');

  const [insurerName, setInsurerName] = useState<string>('');
  const [policyNumber, setPolicyNumber] = useState<string>('');
  const [employeeOrClaimId, setEmployeeOrClaimId] = useState<string>('');
  const [referringDoctor, setReferringDoctor] = useState<string>('');
  const [diagnosis, setDiagnosis] = useState<string>('');
  const [treatmentFromDate, setTreatmentFromDate] = useState<string>(todayIso());
  const [treatmentToDate, setTreatmentToDate] = useState<string>(todayIso());
  const [totalSessions, setTotalSessions] = useState<number>(1);
  const [aiClaimBusy, setAiClaimBusy] = useState<boolean>(false);
  const [clinicRegNumber, setClinicRegNumber] = useState<string>(defaultReg.clinicRegNumber);
  const [doctorRegNumber, setDoctorRegNumber] = useState<string>(defaultReg.doctorRegNumber);

  const [items, setItems] = useState<ClaimBillLineItem[]>([
    {
      dateLabel: todayIso(),
      description: cms.services[0]?.title.en
        ? `${cms.services[0].title.en} — Physiotherapy Session`
        : 'Orthopedic Physiotherapy Evaluation & Treatment Session',
      sessionsQty: 1,
      unitRate: Number(cms.deskPortal?.consultationFee) || 500,
      amount: Number(cms.deskPortal?.consultationFee) || 500,
    },
  ]);

  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [taxAmount, setTaxAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<PaymentMethod>('UPI');
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [amountPaid, setAmountPaid] = useState<number>(
    Number(cms.deskPortal?.consultationFee) || 500
  );
  const [clinicalSummaryNote, setClinicalSummaryNote] = useState<string>('');
  const [declarationNote, setDeclarationNote] = useState<string>(defaultDeclaration);

  // Ledger Search, Filter, Preview & Share state
  const [ledgerSearch, setLedgerSearch] = useState<string>('');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<'all' | ClaimBillType>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [previewClaim, setPreviewClaim] = useState<ClaimBillRecord | null>(null);
  const [previewFormat, setPreviewFormat] = useState<ClaimBillFormat>('a4_official');
  const [whatsappTargetPhone, setWhatsappTargetPhone] = useState<string>('');
  const [copiedWhatsappText, setCopiedWhatsappText] = useState<boolean>(false);

  const resetBuilderToNew = () => {
    const reg = loadRegDefaults();
    const fee = Number(cms.deskPortal?.consultationFee) || 500;
    const today = todayIso();
    setEditingClaimId(null);
    setClaimNumber(nextClaimNumberSuggestion(claimBills));
    setIssueDate(today);
    setClaimType('Health Insurance / Mediclaim');
    setPreferredFormat('a4_official');
    setSourceInvoiceId('');
    setSourceInvoiceNumbers('');
    setPatientId('');
    setPatientCode('WALK-IN');
    setPatientName('');
    setPatientAge('');
    setPatientGender('Female');
    setPatientPhone('');
    setPatientAddress('');
    setInsurerName('');
    setPolicyNumber('');
    setEmployeeOrClaimId('');
    setReferringDoctor('');
    setDiagnosis('');
    setTreatmentFromDate(today);
    setTreatmentToDate(today);
    setTotalSessions(1);
    setClinicRegNumber(reg.clinicRegNumber);
    setDoctorRegNumber(reg.doctorRegNumber);
    setItems([
      {
        dateLabel: today,
        description: cms.services[0]?.title.en
          ? `${cms.services[0].title.en} — Physiotherapy Session`
          : 'Orthopedic Physiotherapy Evaluation & Treatment Session',
        sessionsQty: 1,
        unitRate: fee,
        amount: fee,
      },
    ]);
    setDiscountAmount(0);
    setTaxAmount(0);
    setPaymentMode('UPI');
    setPaymentReference('');
    setAmountPaid(fee);
    setClinicalSummaryNote('');
    setDeclarationNote(defaultDeclaration);
  };

  const applyInvoiceToBuilder = (inv: PatientInvoiceRecord, linkedPt?: RegisteredPatient) => {
    const pt = linkedPt || snapshot.patients.find((p) => p.id === inv.patientId);
    const ptAssess = snapshot.initialAssessments?.find((a) => a.patientId === inv.patientId);
    const ptNotes = (snapshot.clinicalNotes || []).filter((n) => n.patientId === inv.patientId);
    const mappedItems: ClaimBillLineItem[] =
      inv.items.length > 0
        ? inv.items.map((it) => ({
            dateLabel: inv.visitDate,
            description: it.description,
            sessionsQty: Math.max(1, Number(it.qty) || 1),
            unitRate: Math.max(0, Number(it.unitPrice) || 0),
            amount: Math.max(0, Number(it.total) || 0),
          }))
        : [
            {
              dateLabel: inv.visitDate,
              description: `${inv.serviceTitle} (${inv.packageType})`,
              sessionsQty: 1,
              unitRate: inv.totalAmount,
              amount: inv.totalAmount,
            },
          ];

    const qtySum = mappedItems.reduce((acc, it) => acc + it.sessionsQty, 0);

    setEditingClaimId(null);
    setClaimNumber(nextClaimNumberSuggestion(claimBills));
    setIssueDate(todayIso());
    setSourceInvoiceId(inv.id);
    setSourceInvoiceNumbers(inv.invoiceNumber);
    setPatientId(inv.patientId || pt?.id || '');
    setPatientCode(inv.patientCode || pt?.patientCode || 'WALK-IN');
    setPatientName(inv.patientName || pt?.fullName || '');
    setPatientAge(pt?.age ? String(pt.age) : '');
    setPatientGender(pt?.gender || 'Female');
    setPatientPhone(inv.patientPhone || pt?.phone || '');
    setPatientAddress(pt?.address || '');
    setReferringDoctor(inv.referringDoctor || pt?.referredBy || ptAssess?.referredBy || '');
    setDiagnosis(
      pt?.primaryCondition ||
        ptAssess?.provisionalDiagnosis ||
        inv.serviceTitle ||
        'Orthopedic Physiotherapy Rehabilitation'
    );
    setTreatmentFromDate(inv.visitDate || todayIso());
    setTreatmentToDate(inv.visitDate || todayIso());
    setTotalSessions(Math.max(1, qtySum));
    setItems(mappedItems);
    setDiscountAmount(Number(inv.discountAmount) || 0);
    setTaxAmount(Number(inv.taxAmount) || 0);
    setPaymentMode(inv.paymentMethod || 'UPI');
    setPaymentReference(
      inv.payments[inv.payments.length - 1]?.reference || inv.initialReference || ''
    );
    setAmountPaid(Number(inv.amountPaid) || 0);

    const latestNote = ptNotes[0];
    const summaryParts = [
      ptAssess?.provisionalDiagnosis ? `Diagnosis: ${ptAssess.provisionalDiagnosis}.` : '',
      ptAssess?.physiotherapyManagement
        ? `Protocol: ${ptAssess.physiotherapyManagement}.`
        : '',
      latestNote?.assessment ? `Assessment: ${latestNote.assessment}.` : '',
      latestNote?.plan ? `Rehab Plan: ${latestNote.plan}.` : '',
    ].filter(Boolean);
    setClinicalSummaryNote(summaryParts.join(' '));
  };

  const consolidatePatientToBuilder = (pt: RegisteredPatient) => {
    const ptInvoices = snapshot.invoices.filter(
      (inv) => inv.patientId === pt.id && inv.paymentStatus !== 'void'
    );
    const ptAssess = snapshot.initialAssessments?.find((a) => a.patientId === pt.id);
    const ptNotes = (snapshot.clinicalNotes || []).filter((n) => n.patientId === pt.id);
    const svc = cms.services.find((s) => s.id === pt.serviceId);

    setEditingClaimId(null);
    setClaimNumber(nextClaimNumberSuggestion(claimBills));
    setIssueDate(todayIso());
    setPatientId(pt.id);
    setPatientCode(pt.patientCode);
    setPatientName(pt.fullName);
    setPatientAge(pt.age ? String(pt.age) : '');
    setPatientGender(pt.gender);
    setPatientPhone(pt.phone);
    setPatientAddress(pt.address || '');
    setReferringDoctor(pt.referredBy || ptAssess?.referredBy || '');
    setDiagnosis(
      pt.primaryCondition ||
        ptAssess?.provisionalDiagnosis ||
        svc?.title.en ||
        'Orthopedic Physiotherapy Rehabilitation'
    );

    if (ptInvoices.length > 0) {
      const sortedInv = [...ptInvoices].sort((a, b) => a.visitDate.localeCompare(b.visitDate));
      const consolidatedItems: ClaimBillLineItem[] = [];
      let discSum = 0;
      let taxSum = 0;
      let paidSum = 0;
      for (const inv of sortedInv) {
        discSum += Number(inv.discountAmount) || 0;
        taxSum += Number(inv.taxAmount) || 0;
        paidSum += Number(inv.amountPaid) || 0;
        if (inv.items.length > 0) {
          for (const it of inv.items) {
            consolidatedItems.push({
              dateLabel: inv.visitDate,
              description: `${it.description} (${inv.invoiceNumber})`,
              sessionsQty: Math.max(1, Number(it.qty) || 1),
              unitRate: Math.max(0, Number(it.unitPrice) || 0),
              amount: Math.max(0, Number(it.total) || 0),
            });
          }
        } else {
          consolidatedItems.push({
            dateLabel: inv.visitDate,
            description: `${inv.serviceTitle} (${inv.invoiceNumber})`,
            sessionsQty: 1,
            unitRate: inv.totalAmount,
            amount: inv.totalAmount,
          });
        }
      }
      const dates = sortedInv.map((i) => i.visitDate).filter(Boolean).sort();
      const totalQty = consolidatedItems.reduce((acc, it) => acc + it.sessionsQty, 0);
      setSourceInvoiceId(sortedInv.length === 1 ? sortedInv[0].id : '');
      setSourceInvoiceNumbers(sortedInv.map((i) => i.invoiceNumber).join(', '));
      setTreatmentFromDate(dates[0] || pt.registrationDate || todayIso());
      setTreatmentToDate(dates[dates.length - 1] || pt.lastVisitDate || todayIso());
      setTotalSessions(Math.max(pt.completedSessions || 1, totalQty));
      setItems(consolidatedItems);
      setDiscountAmount(Math.round(discSum * 100) / 100);
      setTaxAmount(Math.round(taxSum * 100) / 100);
      setPaymentMode(sortedInv[sortedInv.length - 1].paymentMethod || 'UPI');
      setPaymentReference(
        sortedInv[sortedInv.length - 1].payments.slice(-1)[0]?.reference || ''
      );
      setAmountPaid(Math.round(paidSum * 100) / 100);
    } else {
      const fee = Number(cms.deskPortal?.consultationFee) || 500;
      const qty = Math.max(1, pt.completedSessions || pt.totalSessions || 1);
      setSourceInvoiceId('');
      setSourceInvoiceNumbers('');
      setTreatmentFromDate(pt.registrationDate || pt.createdAt.slice(0, 10) || todayIso());
      setTreatmentToDate(pt.lastVisitDate || todayIso());
      setTotalSessions(qty);
      setItems([
        {
          dateLabel: `${pt.registrationDate || todayIso()} – ${pt.lastVisitDate || todayIso()}`,
          description: `${svc?.title.en || 'Orthopedic Physiotherapy'} (${pt.packageName || 'Treatment Course'})`,
          sessionsQty: qty,
          unitRate: fee,
          amount: qty * fee,
        },
      ]);
      setDiscountAmount(0);
      setTaxAmount(0);
      setAmountPaid(qty * fee);
      setPaymentMode('UPI');
      setPaymentReference('');
    }

    const latestNote = ptNotes[0];
    const summaryParts = [
      ptAssess?.provisionalDiagnosis ? `Diagnosis: ${ptAssess.provisionalDiagnosis}.` : '',
      ptAssess?.physiotherapyManagement
        ? `Physiotherapy Management: ${ptAssess.physiotherapyManagement}.`
        : '',
      latestNote?.assessment ? `Latest Assessment: ${latestNote.assessment}.` : '',
      latestNote?.plan ? `Rehab Plan: ${latestNote.plan}.` : '',
      `Completed ${pt.completedSessions}/${pt.totalSessions} prescribed sessions.`,
    ].filter(Boolean);
    setClinicalSummaryNote(summaryParts.join(' '));
  };

  useEffect(() => {
    if (!prefillClaimSeed) return;
    if (prefillClaimSeed.invoice) {
      applyInvoiceToBuilder(prefillClaimSeed.invoice, prefillClaimSeed.patient);
      onNotify(
        'ok',
        `Loaded invoice ${prefillClaimSeed.invoice.invoiceNumber} into Claim Bill builder.`
      );
    } else if (prefillClaimSeed.patient) {
      consolidatePatientToBuilder(prefillClaimSeed.patient);
      onNotify(
        'ok',
        `Consolidated ${prefillClaimSeed.patient.fullName}'s treatment & billing records into Claim Bill builder.`
      );
    }
    onClearPrefillSeed?.();
  }, [prefillClaimSeed]);

  const grossTotal = useMemo(
    () => Math.round(items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0) * 100) / 100,
    [items]
  );
  const netClaimAmount = useMemo(
    () => Math.max(0, Math.round((grossTotal - discountAmount + taxAmount) * 100) / 100),
    [grossTotal, discountAmount, taxAmount]
  );
  const balanceDue = useMemo(
    () => Math.max(0, Math.round((netClaimAmount - amountPaid) * 100) / 100),
    [netClaimAmount, amountPaid]
  );

  const updateItemRow = (index: number, patch: Partial<ClaimBillLineItem>) => {
    setItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const nextRow = { ...row, ...patch };
        if (patch.sessionsQty !== undefined || patch.unitRate !== undefined) {
          const qty = Math.max(1, Number(nextRow.sessionsQty) || 1);
          const rate = Math.max(0, Number(nextRow.unitRate) || 0);
          nextRow.sessionsQty = qty;
          nextRow.unitRate = rate;
          nextRow.amount = Math.round(qty * rate * 100) / 100;
        }
        return nextRow;
      })
    );
  };

  const addProcedureLine = (description: string, unitRate: number) => {
    setItems((prev) => [
      ...prev,
      {
        dateLabel: issueDate,
        description,
        sessionsQty: 1,
        unitRate,
        amount: unitRate,
      },
    ]);
  };

  const handleSaveClaimBill = async (e: FormEvent) => {
    e.preventDefault();
    if (!patientName.trim()) {
      onNotify('err', 'Please enter Patient Name before generating Claim Bill.');
      return;
    }
    const cleanItems = items
      .filter((it) => it.description.trim())
      .map((it) => ({
        dateLabel: it.dateLabel.trim() || issueDate,
        description: it.description.trim(),
        sessionsQty: Math.max(1, Number(it.sessionsQty) || 1),
        unitRate: Math.max(0, Number(it.unitRate) || 0),
        amount: Math.max(0, Number(it.amount) || 0),
      }));
    if (cleanItems.length === 0) {
      onNotify('err', 'Add at least one treatment/modality line item.');
      return;
    }

    setSubmitting(true);
    saveRegDefaults(clinicRegNumber.trim(), doctorRegNumber.trim());

    const payload = {
      claimNumber: claimNumber.trim() || nextClaimNumberSuggestion(claimBills),
      issueDate: issueDate || todayIso(),
      claimType,
      preferredFormat,
      sourceInvoiceId,
      sourceInvoiceNumbers: sourceInvoiceNumbers.trim(),
      patientId,
      patientCode: patientCode.trim() || 'WALK-IN',
      patientName: patientName.trim(),
      patientAge: patientAge ? Math.max(1, Number(patientAge) || 0) : undefined,
      patientGender,
      patientPhone: patientPhone.trim(),
      patientAddress: patientAddress.trim(),
      insurerName: insurerName.trim(),
      policyNumber: policyNumber.trim(),
      employeeOrClaimId: employeeOrClaimId.trim(),
      referringDoctor: referringDoctor.trim(),
      diagnosis: diagnosis.trim(),
      treatmentFromDate: treatmentFromDate || issueDate,
      treatmentToDate: treatmentToDate || issueDate,
      totalSessions: Math.max(1, Number(totalSessions) || cleanItems.reduce((s, i) => s + i.sessionsQty, 0)),
      clinicRegNumber: clinicRegNumber.trim(),
      doctorRegNumber: doctorRegNumber.trim(),
      items: cleanItems,
      grossTotal,
      discountAmount: Math.max(0, Number(discountAmount) || 0),
      taxAmount: Math.max(0, Number(taxAmount) || 0),
      netClaimAmount,
      amountPaid: Math.max(0, Number(amountPaid) || 0),
      balanceDue,
      paymentMode,
      paymentReference: paymentReference.trim(),
      clinicalSummaryNote: clinicalSummaryNote.trim(),
      declarationNote: declarationNote.trim() || defaultDeclaration,
      issuedBy: staffName,
    };

    try {
      const endpoint = editingClaimId
        ? `/api/desk/claim-bills/${editingClaimId}`
        : '/api/desk/claim-bills';
      const res = await fetch(endpoint, {
        method: editingClaimId ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as ClaimBillRecord & { error?: string };
      if (!res.ok) {
        onNotify('err', data.error || 'Could not save Claim Bill.');
        return;
      }

      setSnapshot((prev) => {
        const current = prev.claimBills || [];
        const updated = editingClaimId
          ? current.map((c) => (c.id === data.id ? data : c))
          : [data, ...current];
        const next: DeskStoreSnapshot = { ...prev, claimBills: updated };
        writeLocalDeskBackup(next);
        return next;
      });

      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertClaimBill(data).catch(() => undefined);
      }

      setPreviewClaim(data);
      setPreviewFormat(data.preferredFormat || 'a4_official');
      setWhatsappTargetPhone(data.patientPhone || '');
      onNotify(
        'ok',
        canSyncWithFirestore(isAdmin)
          ? `Official Claim Bill ${data.claimNumber} saved & synced to Cloud Firestore.`
          : `Official Claim Bill ${data.claimNumber} saved locally. Connect Google Sync before Publish so it is never lost.`
      );
      if (editingClaimId) {
        setEditingClaimId(null);
      }
    } catch {
      onNotify('err', 'Network error while saving Claim Bill.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoadClaimForEdit = (c: ClaimBillRecord) => {
    setEditingClaimId(c.id);
    setClaimNumber(c.claimNumber);
    setIssueDate(c.issueDate);
    setClaimType(c.claimType);
    setPreferredFormat(c.preferredFormat || 'a4_official');
    setSourceInvoiceId(c.sourceInvoiceId || '');
    setSourceInvoiceNumbers(c.sourceInvoiceNumbers || '');
    setPatientId(c.patientId || '');
    setPatientCode(c.patientCode);
    setPatientName(c.patientName);
    setPatientAge(c.patientAge ? String(c.patientAge) : '');
    setPatientGender(c.patientGender || 'Female');
    setPatientPhone(c.patientPhone || '');
    setPatientAddress(c.patientAddress || '');
    setInsurerName(c.insurerName || '');
    setPolicyNumber(c.policyNumber || '');
    setEmployeeOrClaimId(c.employeeOrClaimId || '');
    setReferringDoctor(c.referringDoctor || '');
    setDiagnosis(c.diagnosis || '');
    setTreatmentFromDate(c.treatmentFromDate);
    setTreatmentToDate(c.treatmentToDate);
    setTotalSessions(c.totalSessions);
    setClinicRegNumber(c.clinicRegNumber || '');
    setDoctorRegNumber(c.doctorRegNumber || '');
    setItems(c.items.length > 0 ? c.items : []);
    setDiscountAmount(c.discountAmount || 0);
    setTaxAmount(c.taxAmount || 0);
    setPaymentMode(c.paymentMode || 'UPI');
    setPaymentReference(c.paymentReference || '');
    setAmountPaid(c.amountPaid || 0);
    setClinicalSummaryNote(c.clinicalSummaryNote || '');
    setDeclarationNote(c.declarationNote || defaultDeclaration);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteClaim = async (c: ClaimBillRecord) => {
    try {
      recordDeletedIds('claimBills', [c.id]);
      const res = await fetch(`/api/desk/claim-bills/${c.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${deskToken}` },
      });
      if (!res.ok && res.status !== 404) {
        onNotify('err', 'Could not delete Claim Bill.');
        return;
      }
      setSnapshot((prev) => {
        const next: DeskStoreSnapshot = {
          ...prev,
          claimBills: (prev.claimBills || []).filter((row) => row.id !== c.id),
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        await cloudDeleteClaimBill(c.id).catch(() => undefined);
      }
      setConfirmDeleteId(null);
      if (previewClaim?.id === c.id) setPreviewClaim(null);
      onNotify('ok', `Permanently deleted Claim Bill ${c.claimNumber}.`);
    } catch {
      onNotify('err', 'Network error deleting Claim Bill.');
    }
  };

  const handleSharePdfFile = async (c: ClaimBillRecord, fmt: ClaimBillFormat) => {
    try {
      const pdfDoc = buildClaimBillPdfDoc(c, cms, currency, fmt);
      const blob = pdfDoc.output('blob');
      const file = new File([blob], `kamatchi-nalam-claim-bill-${c.claimNumber}.pdf`, {
        type: 'application/pdf',
      });
      const navWithShare = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      if (typeof navWithShare.share === 'function' && (!navWithShare.canShare || navWithShare.canShare({ files: [file] }))) {
        await navWithShare.share({
          title: `Claim Bill ${c.claimNumber} — ${c.patientName}`,
          text: buildClaimBillWhatsAppText(c, cms, currency),
          files: [file],
        });
        onNotify('ok', 'Shared Claim Bill PDF via system share sheet.');
      } else {
        downloadClaimBillPdf(c, cms, currency, fmt);
        onNotify(
          'ok',
          'Downloaded PDF file. Attach it directly in WhatsApp after clicking "Send WhatsApp Message".'
        );
      }
    } catch {
      // User cancelled share or fallback
      downloadClaimBillPdf(c, cms, currency, fmt);
    }
  };

  const filteredLedger = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return claimBills.filter((c) => {
      if (ledgerTypeFilter !== 'all' && c.claimType !== ledgerTypeFilter) return false;
      if (!q) return true;
      return (
        c.claimNumber.toLowerCase().includes(q) ||
        c.patientName.toLowerCase().includes(q) ||
        c.patientCode.toLowerCase().includes(q) ||
        c.patientPhone.toLowerCase().includes(q) ||
        c.insurerName.toLowerCase().includes(q) ||
        c.policyNumber.toLowerCase().includes(q)
      );
    });
  }, [claimBills, ledgerSearch, ledgerTypeFilter]);

  const nonVoidInvoices = useMemo(
    () => snapshot.invoices.filter((i) => i.paymentStatus !== 'void'),
    [snapshot.invoices]
  );

  return (
    <div className="space-y-6">
      {/* Official Claim Bill Builder */}
      <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#F3EEFC] pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F3EEFC] text-[#5B21B6] flex items-center justify-center shrink-0">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#23084E]">
                {editingClaimId
                  ? `Edit Official Claim Bill · ${claimNumber}`
                  : 'Official Treatment Claim Bill & Insurance Generator'}
              </h2>
              <p className="text-xs text-[#4D3F68] mt-0.5">
                Generate Mediclaim, Corporate Reimbursement &amp; TPA Claim Bills in A4, A5, or
                Consolidated Clinical formats with PDF, Word, Image, CSV, Print &amp; WhatsApp Share.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={resetBuilderToNew}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E] shrink-0 self-start lg:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#5B21B6]" />
            New Blank Claim Bill
          </button>
        </div>

        {/* One-Click Auto-Import from Existing Invoice or Registered Patient */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5B21B6] mb-1">
              Quick-Fill From Registered Patient (Consolidate All Bills)
            </label>
            <select
              value={patientId}
              onChange={(e) => {
                const pt = snapshot.patients.find((p) => p.id === e.target.value);
                if (pt) {
                  consolidatePatientToBuilder(pt);
                  onNotify(
                    'ok',
                    `Loaded ${pt.fullName}'s treatment summary & invoices into Claim Bill.`
                  );
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg"
            >
              <option value="">-- Select Registered Patient to Auto-Populate --</option>
              {snapshot.patients.map((pt) => (
                <option key={pt.id} value={pt.id}>
                  {pt.patientCode} · {pt.fullName} ({pt.phone})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5B21B6] mb-1">
              Or Import From Single Patient Invoice
            </label>
            <select
              value={sourceInvoiceId}
              onChange={(e) => {
                const inv = nonVoidInvoices.find((i) => i.id === e.target.value);
                if (inv) {
                  applyInvoiceToBuilder(inv);
                  onNotify('ok', `Imported invoice ${inv.invoiceNumber}.`);
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg"
            >
              <option value="">-- Select Existing Invoice to Convert to Claim Bill --</option>
              {nonVoidInvoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNumber} · {inv.patientName} ({formatMoney(currency, inv.totalAmount)} ·{' '}
                  {inv.visitDate})
                </option>
              ))}
            </select>
          </div>
        </div>

        <form onSubmit={(e) => void handleSaveClaimBill(e)} className="space-y-5">
          {/* Row 1: Claim Header & Format */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Official Claim Bill No. *
              </label>
              <input
                type="text"
                required
                value={claimNumber}
                onChange={(e) => setClaimNumber(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm font-mono font-bold bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">Issue Date *</label>
              <input
                type="date"
                required
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Claim Category
              </label>
              <select
                value={claimType}
                onChange={(e) => setClaimType(e.target.value as ClaimBillType)}
                className="w-full px-3 py-2 text-xs sm:text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              >
                {CLAIM_TYPES.map((ct) => (
                  <option key={ct} value={ct}>
                    {ct}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Default Print / PDF Format
              </label>
              <select
                value={preferredFormat}
                onChange={(e) => setPreferredFormat(e.target.value as ClaimBillFormat)}
                className="w-full px-3 py-2 text-xs sm:text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              >
                {CLAIM_FORMAT_META.map((fm) => (
                  <option key={fm.id} value={fm.id}>
                    {fm.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 2: Patient & Insurance Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Patient Full Name *
              </label>
              <input
                type="text"
                required
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="e.g. Mrs. Meenakshi S"
                className="w-full px-3 py-2 text-xs sm:text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Patient ID / UHID
              </label>
              <input
                type="text"
                value={patientCode}
                onChange={(e) => setPatientCode(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Patient Phone (WhatsApp)
              </label>
              <input
                type="tel"
                value={patientPhone}
                onChange={(e) => setPatientPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-[#23084E] mb-1">Age</label>
                <input
                  type="number"
                  min={1}
                  max={115}
                  value={patientAge}
                  onChange={(e) => setPatientAge(e.target.value)}
                  placeholder="Yrs"
                  className="w-full px-2.5 py-2 text-xs sm:text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#23084E] mb-1">Gender</label>
                <select
                  value={patientGender}
                  onChange={(e) =>
                    setPatientGender(e.target.value as 'Female' | 'Male' | 'Other')
                  }
                  className="w-full px-2 py-2 text-xs sm:text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                >
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Patient Address
              </label>
              <input
                type="text"
                value={patientAddress}
                onChange={(e) => setPatientAddress(e.target.value)}
                placeholder="Full residential address for claim record"
                className="w-full px-3 py-2 text-xs sm:text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Insurer / TPA / Company Name
              </label>
              <input
                type="text"
                value={insurerName}
                onChange={(e) => setInsurerName(e.target.value)}
                placeholder="e.g. Star Health / HDFC Ergo / Employer"
                className="w-full px-3 py-2 text-xs sm:text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-[#23084E] mb-1">Policy No.</label>
                <input
                  type="text"
                  value={policyNumber}
                  onChange={(e) => setPolicyNumber(e.target.value)}
                  placeholder="Policy #"
                  className="w-full px-2.5 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#23084E] mb-1">
                  Emp / Claim ID
                </label>
                <input
                  type="text"
                  value={employeeOrClaimId}
                  onChange={(e) => setEmployeeOrClaimId(e.target.value)}
                  placeholder="Emp / TPA ID"
                  className="w-full px-2.5 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
            </div>
          </div>

          {/* Row 3: Diagnosis, Treatment Span & Registration Numbers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Clinical Diagnosis / Condition
              </label>
              <input
                type="text"
                value={diagnosis}
                onChange={(e) => setDiagnosis(e.target.value)}
                placeholder="e.g. Post-TKR Knee Rehab / Cervical Spondylosis"
                className="w-full px-3 py-2 text-xs sm:text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Referring Doctor
              </label>
              <input
                type="text"
                value={referringDoctor}
                onChange={(e) => setReferringDoctor(e.target.value)}
                placeholder="Dr. Name (Ortho)"
                className="w-full px-3 py-2 text-xs sm:text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Treatment From
              </label>
              <input
                type="date"
                value={treatmentFromDate}
                onChange={(e) => setTreatmentFromDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Treatment To
              </label>
              <input
                type="date"
                value={treatmentToDate}
                onChange={(e) => setTreatmentToDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Total Sessions
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={totalSessions}
                onChange={(e) => setTotalSessions(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 text-xs sm:text-sm font-mono font-bold bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Clinic Reg. No. <span className="font-normal text-[#4D3F68]">(Saved as default)</span>
              </label>
              <input
                type="text"
                value={clinicRegNumber}
                onChange={(e) => setClinicRegNumber(e.target.value)}
                placeholder="e.g. TN-CLINIC-..."
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Doctor / Physio Reg. No.{' '}
                <span className="font-normal text-[#4D3F68]">(Saved as default)</span>
              </label>
              <input
                type="text"
                value={doctorRegNumber}
                onChange={(e) => setDoctorRegNumber(e.target.value)}
                placeholder="e.g. IAP / TN-MPT-..."
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Source Invoice Ref. No(s)
              </label>
              <input
                type="text"
                value={sourceInvoiceNumbers}
                onChange={(e) => setSourceInvoiceNumbers(e.target.value)}
                placeholder="e.g. KN-INV-2026-0001"
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
          </div>

          {/* Itemized Treatment / Modality Charges Table */}
          <div className="space-y-2.5 border border-[#E5DDF5] rounded-xl p-4 bg-[#FAF8FF]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#23084E]">
                Itemized Treatment / Modality Particulars
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(cms.deskPortal?.billingProcedures || []).slice(0, 5).map((proc, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => addProcedureLine(proc.label, Number(proc.defaultPrice) || 0)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[11px] font-medium text-[#23084E]"
                  >
                    + {proc.label} ({formatMoney(currency, Number(proc.defaultPrice) || 0)})
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    addProcedureLine(
                      'Orthopedic Physiotherapy Session',
                      Number(cms.deskPortal?.consultationFee) || 500
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#5B21B6] text-white text-[11px] font-semibold"
                >
                  <Plus className="w-3 h-3" />
                  Add Row
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {items.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-white border border-[#E5DDF5] rounded-xl p-2.5"
                >
                  <div className="md:col-span-2">
                    <input
                      type="text"
                      value={row.dateLabel}
                      onChange={(e) => updateItemRow(idx, { dateLabel: e.target.value })}
                      placeholder="Date / Span"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                    />
                  </div>
                  <div className="md:col-span-5">
                    <input
                      type="text"
                      value={row.description}
                      onChange={(e) => updateItemRow(idx, { description: e.target.value })}
                      placeholder="Treatment / Modality Description"
                      className="w-full px-2.5 py-1.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                    />
                  </div>
                  <div className="md:col-span-1">
                    <input
                      type="number"
                      min={1}
                      value={row.sessionsQty}
                      onChange={(e) =>
                        updateItemRow(idx, { sessionsQty: Number(e.target.value) || 1 })
                      }
                      title="Sessions / Qty"
                      className="w-full px-2 py-1.5 text-xs font-mono text-center bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={row.unitRate}
                      onChange={(e) =>
                        updateItemRow(idx, { unitRate: Number(e.target.value) || 0 })
                      }
                      title="Unit Rate"
                      className="w-full px-2.5 py-1.5 text-xs font-mono text-right bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                    />
                  </div>
                  <div className="md:col-span-2 flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-xs text-[#23084E] ml-auto">
                      {formatMoney(currency, row.amount)}
                    </span>
                    <button
                      type="button"
                      disabled={items.length <= 1}
                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove item row"
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Payment Adjustments, Clinical Summary & Live Net Total */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#23084E] mb-1">
                    Discount ({currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#23084E] mb-1">
                    Tax ({currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={taxAmount}
                    onChange={(e) => setTaxAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#23084E] mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as PaymentMethod)}
                    className="w-full px-2.5 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Card">Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Insurance">Insurance / Cashless</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#23084E] mb-1">
                    Amount Paid ({currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 text-xs font-mono font-bold bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#23084E] mb-1">
                    Transaction / UTR / Receipt Ref.
                  </label>
                  <input
                    type="text"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="UTR / Receipt / Cheque Ref"
                    className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-semibold text-[#23084E]">
                      Clinical Summary Note{' '}
                      <span className="font-normal text-[#4D3F68]">(Shown on Consolidated format)</span>
                    </label>
                    <button
                      type="button"
                      disabled={aiClaimBusy}
                      onClick={async () => {
                        setAiClaimBusy(true);
                        try {
                          const notesSummary = (snapshot.clinicalNotes || [])
                            .filter((n) => (patientId ? n.patientId === patientId : false))
                            .slice(0, 4)
                            .map((n) => `${n.visitDate}: pain ${n.painScore}/10, ${n.assessment}`)
                            .join('; ');
                          const modalities = items
                            .map((i) => i.description)
                            .filter(Boolean)
                            .join(', ');
                          const summary = await aiDraftClaimSummary(deskToken, {
                            diagnosis: diagnosis || 'Orthopedic physiotherapy rehabilitation',
                            totalSessions: Number(totalSessions) || 1,
                            claimType,
                            fromDate: treatmentFromDate,
                            toDate: treatmentToDate,
                            modalities: modalities || 'Physiotherapy & therapeutic exercise',
                            notesSummary,
                          });
                          setClinicalSummaryNote(summary);
                          onNotify('ok', 'AI drafted insurer-ready clinical summary note.');
                        } catch (err) {
                          onNotify(
                            'err',
                            err instanceof Error ? err.message : 'Could not draft AI summary.'
                          );
                        } finally {
                          setAiClaimBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-100 hover:bg-violet-200 text-[#5B21B6] text-[10.5px] font-bold disabled:opacity-60"
                    >
                      {aiClaimBusy ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      Draft with AI
                    </button>
                  </div>
                  <input
                    type="text"
                    value={clinicalSummaryNote}
                    onChange={(e) => setClinicalSummaryNote(e.target.value)}
                    placeholder="Functional recovery & modalities justification..."
                    className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#23084E] mb-1">
                  Official Certification Declaration
                </label>
                <textarea
                  rows={2}
                  value={declarationNote}
                  onChange={(e) => setDeclarationNote(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#23084E] text-white rounded-2xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-purple-200">
                  <span>Gross Treatment Charges</span>
                  <span className="font-mono">{formatMoney(currency, grossTotal)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-300">
                    <span>Discount</span>
                    <span className="font-mono">-{formatMoney(currency, discountAmount)}</span>
                  </div>
                )}
                {taxAmount > 0 && (
                  <div className="flex justify-between text-purple-200">
                    <span>Tax / GST</span>
                    <span className="font-mono">{formatMoney(currency, taxAmount)}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-white/15 flex justify-between items-baseline">
                  <span className="font-semibold text-sm">Net Claimable Total</span>
                  <span className="font-display text-2xl font-bold tabular-nums">
                    {formatMoney(currency, netClaimAmount)}
                  </span>
                </div>
                <div className="text-[11px] text-purple-200 leading-relaxed">
                  <strong>In Words:</strong> {amountInWords(netClaimAmount, currency)}
                </div>
                <div className="pt-1 flex justify-between text-[11px] text-emerald-300 font-mono">
                  <span>Paid: {formatMoney(currency, amountPaid)}</span>
                  <span>Balance Due: {formatMoney(currency, balanceDue)}</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-white text-[#23084E] hover:bg-[#F3EEFC] font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <FileCheck2 className="w-4 h-4 text-[#5B21B6]" />
                {submitting
                  ? 'Generating Claim Bill...'
                  : editingClaimId
                    ? 'Update & Preview Official Claim Bill'
                    : 'Generate & Open All-Format Export / Print'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Saved Official Claim Bills Ledger */}
      <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-[#23084E]">
              Issued Official Claim Bills ({claimBills.length})
            </h3>
            <p className="text-xs text-[#4D3F68]">
              Search, re-print, download PDF / Word / Image / CSV / JSON, or send directly on
              WhatsApp.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5B21B6] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Search claim #, patient, policy..."
                className="pl-8 pr-3 py-1.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
              />
            </div>
            <select
              value={ledgerTypeFilter}
              onChange={(e) => setLedgerTypeFilter(e.target.value as 'all' | ClaimBillType)}
              className="px-2.5 py-1.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
            >
              <option value="all">All Claim Categories</option>
              {CLAIM_TYPES.map((ct) => (
                <option key={ct} value={ct}>
                  {ct}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredLedger.length === 0 ? (
          <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-8 text-center text-xs text-[#4D3F68]">
            No official claim bills issued yet. Select a Registered Patient or Invoice above and
            click Generate to create one.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredLedger.map((c) => {
              const waUrl = buildClaimBillWhatsAppUrl(
                c.patientPhone,
                buildClaimBillWhatsAppText(c, cms, currency)
              );
              return (
                <div
                  key={c.id}
                  className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#5B21B6]">
                        {c.claimNumber}
                      </span>
                      <span className="font-semibold text-sm text-[#23084E]">
                        {c.patientName}
                      </span>
                      <span className="font-mono text-[11px] text-[#4D3F68]">
                        ({c.patientCode})
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#F3EEFC] text-[#5B21B6] text-[11px] font-semibold">
                        {c.claimType}
                      </span>
                    </div>
                    <div className="text-xs text-[#4D3F68]">
                      <span>{c.diagnosis || 'Orthopedic Physiotherapy'}</span>
                      {c.insurerName && <span> · TPA/Insurer: {c.insurerName}</span>}
                      {c.policyNumber && <span> · Policy: {c.policyNumber}</span>}
                    </div>
                    <div className="text-[11px] font-mono text-[#4D3F68] tabular-nums">
                      Period: {c.treatmentFromDate} to {c.treatmentToDate} ({c.totalSessions}{' '}
                      sessions) · Issued: {c.issueDate}
                      {c.sourceInvoiceNumbers ? ` · Inv: ${c.sourceInvoiceNumbers}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="text-right mr-2">
                      <div className="font-mono font-bold text-sm text-[#23084E]">
                        {formatMoney(currency, c.netClaimAmount)}
                      </div>
                      <div className="text-[11px] font-mono text-emerald-700">
                        Paid: {formatMoney(currency, c.amountPaid)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setPreviewClaim(c);
                        setPreviewFormat(c.preferredFormat || 'a4_official');
                        setWhatsappTargetPhone(c.patientPhone || '');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview / Print / All Formats
                    </button>

                    <button
                      type="button"
                      onClick={() => downloadClaimBillPdf(c, cms, currency, c.preferredFormat)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                    >
                      <Download className="w-3.5 h-3.5 text-[#5B21B6]" />
                      PDF
                    </button>

                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>

                    <button
                      type="button"
                      onClick={() => handleLoadClaimForEdit(c)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[#5B21B6]" />
                      Edit
                    </button>

                    {confirmDeleteId === c.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDeleteClaim(c)}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg bg-white border border-[#E5DDF5] text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(c.id)}
                        aria-label={`Delete claim bill ${c.claimNumber}`}
                        className="p-1.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Official Claim Bill Preview, Single-Page Print & Multi-Format Export Modal */}
      {previewClaim && (
        <div className="printable-modal fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="max-w-3xl w-full space-y-3 my-auto">
            {/* Top Format Switcher & Close Bar (Hidden on Print) */}
            <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 shadow-lg">
              <div className="flex flex-wrap items-center gap-1.5">
                {CLAIM_FORMAT_META.map((fm) => (
                  <button
                    key={fm.id}
                    type="button"
                    onClick={() => setPreviewFormat(fm.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      previewFormat === fm.id
                        ? 'bg-[#5B21B6] text-white'
                        : 'bg-[#FAF8FF] text-[#23084E] border border-[#E5DDF5] hover:border-[#5B21B6]'
                    }`}
                  >
                    {fm.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPreviewClaim(null)}
                className="p-2 rounded-xl bg-[#FAF8FF] hover:bg-[#F3EEFC] text-[#23084E]"
                aria-label="Close claim bill preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Printable Official Claim Sheet */}
            <div
              className={`printable-clinic-report printable-single-page bg-white border border-[#E5DDF5] rounded-2xl overflow-hidden shadow-xl ${
                previewFormat === 'a5_compact' ? 'printable-a5-compact max-w-xl mx-auto' : ''
              }`}
            >
              {/* Royal Violet Letterhead */}
              <div
                className={`bg-gradient-to-r from-[#23084E] to-[#5B21B6] text-white flex flex-wrap items-center justify-between gap-3 ${
                  previewFormat === 'a5_compact' ? 'px-4 py-3.5' : 'px-6 py-4'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold text-purple-200 uppercase tracking-wider">
                    Official Medical &amp; Insurance Reimbursement Claim Bill
                  </div>
                  <h3
                    className={`font-display font-bold ${
                      previewFormat === 'a5_compact' ? 'text-base' : 'text-xl'
                    }`}
                  >
                    {cms.clinicProfile.brandName.en}
                  </h3>
                  <div className="text-xs text-purple-100">
                    {cms.clinicProfile.specialistName.en}
                    {previewClaim.doctorRegNumber
                      ? ` · Reg: ${previewClaim.doctorRegNumber}`
                      : ''}
                  </div>
                  <div className="text-[11px] text-purple-200">
                    {cms.clinicProfile.locationValue.en} · {cms.clinicProfile.phoneValue}
                    {previewClaim.clinicRegNumber
                      ? ` · Clinic Reg: ${previewClaim.clinicRegNumber}`
                      : ''}
                  </div>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="text-[10px] text-purple-200 uppercase">Claim Bill No.</div>
                  <div className="text-base font-bold">{previewClaim.claimNumber}</div>
                  <div className="text-[11px] text-purple-200">
                    Issued: {previewClaim.issueDate}
                  </div>
                  <div className="text-[10px] text-purple-100 mt-0.5">
                    {previewClaim.claimType}
                  </div>
                </div>
              </div>

              <div
                className={
                  previewFormat === 'a5_compact'
                    ? 'p-4 space-y-3 text-xs'
                    : 'p-5 sm:p-6 space-y-4 text-xs'
                }
              >
                {/* Patient & Insurance Dual Info Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5">
                  <div className="space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#5B21B6]">
                      Patient &amp; Clinical Details
                    </div>
                    <div className="font-bold text-sm text-[#23084E]">
                      {previewClaim.patientName}{' '}
                      <span className="font-mono text-xs font-normal text-[#4D3F68]">
                        ({previewClaim.patientCode})
                      </span>
                    </div>
                    <div className="text-[#4D3F68]">
                      {[
                        previewClaim.patientAge ? `${previewClaim.patientAge} Yrs` : '',
                        previewClaim.patientGender || '',
                        previewClaim.patientPhone ? `Ph: ${previewClaim.patientPhone}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                    {previewClaim.referringDoctor && (
                      <div className="text-[#4D3F68]">
                        <strong>Referred By:</strong> {previewClaim.referringDoctor}
                      </div>
                    )}
                    <div className="text-[#23084E]">
                      <strong>Diagnosis:</strong>{' '}
                      {previewClaim.diagnosis || 'Orthopedic Physiotherapy Rehabilitation'}
                    </div>
                    {previewClaim.patientAddress && (
                      <div className="text-[#4D3F68]">
                        <strong>Address:</strong> {previewClaim.patientAddress}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 sm:border-l sm:border-[#E5DDF5] sm:pl-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#5B21B6]">
                      Insurer / Treatment Period
                    </div>
                    <div className="font-bold text-[#23084E]">
                      {previewClaim.insurerName || 'Self / Direct Reimbursement'}
                    </div>
                    <div className="font-mono text-[#4D3F68]">
                      Policy / Emp ID: {previewClaim.policyNumber || '—'}
                      {previewClaim.employeeOrClaimId
                        ? ` / ${previewClaim.employeeOrClaimId}`
                        : ''}
                    </div>
                    <div className="font-mono text-[#23084E]">
                      Period: {previewClaim.treatmentFromDate} to {previewClaim.treatmentToDate} (
                      {previewClaim.totalSessions} Sessions)
                    </div>
                    {previewClaim.sourceInvoiceNumbers && (
                      <div className="font-mono text-[#4D3F68]">
                        Ref Invoice(s): {previewClaim.sourceInvoiceNumbers}
                      </div>
                    )}
                  </div>
                </div>

                {/* Itemized Table */}
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#5B21B6] text-white text-left">
                      <th className="py-2 px-2.5 text-center w-8">#</th>
                      <th className="py-2 px-2.5">Date / Period</th>
                      <th className="py-2 px-2.5">Treatment / Modality Description</th>
                      <th className="py-2 px-2.5 text-center">Qty</th>
                      <th className="py-2 px-2.5 text-right">Rate</th>
                      <th className="py-2 px-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewClaim.items.map((it, idx) => (
                      <tr key={idx} className="border-b border-[#E5DDF5] odd:bg-white even:bg-[#FAF8FF]">
                        <td className="py-2 px-2.5 text-center font-mono">{idx + 1}</td>
                        <td className="py-2 px-2.5 font-mono text-[#4D3F68]">
                          {it.dateLabel || previewClaim.issueDate}
                        </td>
                        <td className="py-2 px-2.5 font-medium text-[#170F26]">{it.description}</td>
                        <td className="py-2 px-2.5 text-center font-mono">{it.sessionsQty}</td>
                        <td className="py-2 px-2.5 text-right font-mono">
                          {formatMoney(currency, it.unitRate)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono font-bold text-[#23084E]">
                          {formatMoney(currency, it.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Totals + Amount in Words + Payment Status */}
                <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5 flex flex-col sm:flex-row justify-between gap-3">
                  <div className="space-y-1 flex-1 min-w-0">
                    <div>
                      <strong className="text-[#23084E]">Amount in Words: </strong>
                      <span className="text-[#4D3F68]">
                        {amountInWords(previewClaim.netClaimAmount, currency)}
                      </span>
                    </div>
                    <div className="font-mono text-[#4D3F68]">
                      Payment Mode: {previewClaim.paymentMode}
                      {previewClaim.paymentReference
                        ? ` (Ref: ${previewClaim.paymentReference})`
                        : ''}
                    </div>
                    <div
                      className={`font-semibold inline-flex items-center gap-1 ${
                        previewClaim.balanceDue > 0 ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      {previewClaim.balanceDue > 0
                        ? `Partial Payment Settled · Balance Due: ${formatMoney(currency, previewClaim.balanceDue)}`
                        : 'Full Payment Received · Official Claim Ready'}
                    </div>
                  </div>

                  <div className="sm:w-56 space-y-1 text-right shrink-0">
                    <div className="flex justify-between text-[#4D3F68]">
                      <span>Gross Total</span>
                      <span className="font-mono">
                        {formatMoney(currency, previewClaim.grossTotal)}
                      </span>
                    </div>
                    {previewClaim.discountAmount > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Discount</span>
                        <span className="font-mono">
                          -{formatMoney(currency, previewClaim.discountAmount)}
                        </span>
                      </div>
                    )}
                    {previewClaim.taxAmount > 0 && (
                      <div className="flex justify-between text-[#4D3F68]">
                        <span>Tax</span>
                        <span className="font-mono">
                          {formatMoney(currency, previewClaim.taxAmount)}
                        </span>
                      </div>
                    )}
                    <div className="pt-1 border-t border-[#D5C7F2] flex justify-between font-bold text-sm text-[#23084E]">
                      <span>Net Claim Total</span>
                      <span className="font-mono">
                        {formatMoney(currency, previewClaim.netClaimAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between font-semibold text-emerald-700">
                      <span>Amount Paid</span>
                      <span className="font-mono">
                        {formatMoney(currency, previewClaim.amountPaid)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Consolidated Format Clinical Summary */}
                {previewFormat === 'consolidated_clinical' && previewClaim.clinicalSummaryNote && (
                  <div className="bg-[#F3EEFC] border border-[#D5C7F2] rounded-xl p-3 text-[#23084E]">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#5B21B6] mb-1">
                      Clinical Recovery &amp; Functional Summary
                    </div>
                    <p className="leading-relaxed text-[#4D3F68]">
                      {previewClaim.clinicalSummaryNote}
                    </p>
                  </div>
                )}

                {/* Certification Declaration */}
                <p className="text-[11px] text-[#4D3F68] leading-relaxed">
                  <strong>Declaration:</strong> {previewClaim.declarationNote}
                </p>

                {/* Stamp & Authorized Signatory */}
                <div className="pt-3 flex items-end justify-between gap-4">
                  <div className="w-40 h-14 border border-dashed border-[#C4B5FD] rounded-xl flex items-center justify-center text-[10px] font-semibold text-[#4D3F68] uppercase tracking-wider">
                    Official Clinic Seal / Stamp
                  </div>
                  <div className="text-right border-t border-[#23084E] pt-1.5 min-w-[200px]">
                    <div className="font-bold text-[#23084E]">
                      {cms.clinicProfile.specialistName.en}
                    </div>
                    <div className="text-[11px] text-[#4D3F68]">
                      Authorized Signatory
                      {previewClaim.doctorRegNumber
                        ? ` · Reg: ${previewClaim.doctorRegNumber}`
                        : ''}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Print, All-Format Downloads & WhatsApp Share Bar (Hidden on Print) */}
            <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-4 space-y-3 shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#23084E] hover:bg-[#170536] text-white text-xs font-semibold"
                  >
                    <Printer className="w-4 h-4" />
                    Print Official Claim Bill
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadClaimBillPdf(previewClaim, cms, currency, previewFormat)
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF ({previewFormat === 'a5_compact' ? 'A5' : 'A4'})
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadClaimBillPng(previewClaim, cms, currency)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-[#5B21B6]" />
                    PNG Image
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadClaimBillWordDoc(previewClaim, cms, currency)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#5B21B6]" />
                    Word (.doc)
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadClaimBillCsv(previewClaim)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#5B21B6]" />
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadClaimBillJson(previewClaim)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                  >
                    <FileJson className="w-3.5 h-3.5 text-[#5B21B6]" />
                    JSON
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setPreviewClaim(null)}
                  className="px-3.5 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold text-[#23084E]"
                >
                  Close
                </button>
              </div>

              {/* WhatsApp Share Strip */}
              <div className="pt-3 border-t border-[#F3EEFC] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <label className="text-xs font-semibold text-[#23084E] whitespace-nowrap">
                    WhatsApp Patient Phone:
                  </label>
                  <input
                    type="tel"
                    value={whatsappTargetPhone}
                    onChange={(e) => setWhatsappTargetPhone(e.target.value)}
                    placeholder="10-digit WhatsApp number"
                    className="px-2.5 py-1.5 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg w-44"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const text = buildClaimBillWhatsAppText(previewClaim, cms, currency);
                      void navigator.clipboard?.writeText(text).then(() => {
                        setCopiedWhatsappText(true);
                        window.setTimeout(() => setCopiedWhatsappText(false), 2000);
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                  >
                    {copiedWhatsappText ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        Copied Message
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#5B21B6]" />
                        Copy WhatsApp Text
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSharePdfFile(previewClaim, previewFormat)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F3EEFC] hover:bg-[#E5DDF5] text-xs font-semibold text-[#5B21B6]"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Share PDF File
                  </button>

                  <a
                    href={buildClaimBillWhatsAppUrl(
                      whatsappTargetPhone,
                      buildClaimBillWhatsAppText(previewClaim, cms, currency)
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Send on WhatsApp
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
