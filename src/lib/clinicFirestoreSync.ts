import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ClinicCmsConfig,
  ClinicDeskSettings,
  DEFAULT_CMS_CONFIG,
  ManagedService,
} from '../data/defaultCmsConfig';
import type { AppointmentRecord, SlotLockRecord } from '../components/BookingSection';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { resolveUpiQrConfig } from './upiPayment';
import type {
  ClaimBillRecord,
  ClinicBillDueRecord,
  ClinicInventoryItem,
  ClinicIncomeRecord,
  ClinicalNoteRecord,
  DeskBookingRecord,
  DeskCollectionKey,
  DeskDeletedIds,
  DeskExpenseRecord,
  DeskSlotBlock,
  DeskStoreSnapshot,
  InitialAssessmentRecord,
  PatientInvoiceRecord,
  RegisteredPatient,
} from '../types/clinicDesk';

const LOCAL_DESK_BACKUP_KEY = 'kn_desk_local_backup_v1';
const LOCAL_CMS_BACKUP_KEY = 'kn_cms_local_backup_v1';
const LOCAL_DELETED_TOMBSTONES_KEY = 'kn_deleted_tombstones_v1';

const COLLECTION_TO_DESK_KEY: Record<string, DeskCollectionKey> = {
  clinicPatients: 'patients',
  deskBookings: 'bookings',
  clinicSlotBlocks: 'slotBlocks',
  clinicInvoices: 'invoices',
  clinicClinicalNotes: 'clinicalNotes',
  clinicExpenses: 'expenses',
  clinicIncomes: 'incomes',
  clinicInventory: 'inventory',
  clinicAssessments: 'initialAssessments',
  clinicClaimBills: 'claimBills',
  clinicBillDues: 'billDues',
};

const ALL_DESK_KEYS: DeskCollectionKey[] = [
  'patients',
  'bookings',
  'slotBlocks',
  'invoices',
  'clinicalNotes',
  'expenses',
  'incomes',
  'inventory',
  'initialAssessments',
  'claimBills',
  'billDues',
];

function readTombstonesRaw(): DeskDeletedIds {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_DELETED_TOMBSTONES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: DeskDeletedIds = {};
    for (const key of ALL_DESK_KEYS) {
      const arr = (parsed as Record<string, unknown>)[key];
      if (Array.isArray(arr) && arr.length > 0) {
        out[key] = Array.from(
          new Set(arr.map((x) => String(x || '').trim()).filter(Boolean))
        ).slice(-5000);
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeTombstonesRaw(map: DeskDeletedIds): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_DELETED_TOMBSTONES_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function mergeDeletedIdMaps(
  ...maps: (DeskDeletedIds | undefined | null)[]
): DeskDeletedIds {
  const out: DeskDeletedIds = {};
  for (const key of ALL_DESK_KEYS) {
    const set = new Set<string>();
    for (const m of maps) {
      if (!m) continue;
      const arr = m[key];
      if (!Array.isArray(arr)) continue;
      for (const raw of arr) {
        const id = String(raw || '').trim();
        if (id) set.add(id);
      }
    }
    if (set.size > 0) {
      out[key] = Array.from(set).slice(-5000);
    }
  }
  return out;
}

export function getDeletedTombstones(): DeskDeletedIds {
  return readTombstonesRaw();
}

export function recordDeletedIds(key: DeskCollectionKey, rawIds: string[]): DeskDeletedIds {
  const current = readTombstonesRaw();
  const additions: string[] = [];
  for (const raw of rawIds) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    additions.push(trimmed);
    const safe = sanitizeFirestoreId(trimmed);
    if (safe !== trimmed) additions.push(safe);
  }
  if (additions.length === 0) return current;
  const merged = mergeDeletedIdMaps(current, { [key]: additions });
  writeTombstonesRaw(merged);
  if (pendingDeskBackup) {
    pendingDeskBackup = stripDeletedFromSnapshot(pendingDeskBackup, merged);
    flushPendingLocalBackups();
  }
  return merged;
}

export function clearDeletedIds(key: DeskCollectionKey, rawIds: string[]): void {
  if (rawIds.length === 0) return;
  const current = readTombstonesRaw();
  const existing = current[key];
  if (!existing || existing.length === 0) return;
  const removeSet = new Set<string>();
  for (const raw of rawIds) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    removeSet.add(trimmed);
    removeSet.add(sanitizeFirestoreId(trimmed));
  }
  const next = existing.filter((id) => !removeSet.has(id));
  if (next.length === existing.length) return;
  const updated: DeskDeletedIds = { ...current, [key]: next };
  if (next.length === 0) delete updated[key];
  writeTombstonesRaw(updated);
}

export function absorbSnapshotDeletedIds(snapshot?: Partial<DeskStoreSnapshot> | null): DeskDeletedIds {
  const local = readTombstonesRaw();
  if (!snapshot?.deletedIds) return local;
  const merged = mergeDeletedIdMaps(local, snapshot.deletedIds);
  writeTombstonesRaw(merged);
  return merged;
}

function buildDeletedSet(map: DeskDeletedIds, key: DeskCollectionKey): Set<string> {
  const set = new Set<string>();
  for (const id of map[key] || []) {
    set.add(id);
    set.add(sanitizeFirestoreId(id));
  }
  return set;
}

function filterOutDeleted<T extends { id: string }>(
  items: T[] | undefined,
  deletedSet: Set<string>
): T[] {
  if (!Array.isArray(items)) return [];
  if (deletedSet.size === 0) return items;
  return items.filter(
    (item) =>
      item &&
      item.id &&
      !deletedSet.has(item.id) &&
      !deletedSet.has(sanitizeFirestoreId(item.id))
  );
}

export function stripDeletedFromSnapshot(
  snapshot: DeskStoreSnapshot,
  extraTombstones?: DeskDeletedIds
): DeskStoreSnapshot {
  const tombstones = mergeDeletedIdMaps(readTombstonesRaw(), snapshot.deletedIds, extraTombstones);
  return {
    patients: filterOutDeleted(snapshot.patients, buildDeletedSet(tombstones, 'patients')),
    bookings: filterOutDeleted(snapshot.bookings, buildDeletedSet(tombstones, 'bookings')),
    slotBlocks: filterOutDeleted(snapshot.slotBlocks, buildDeletedSet(tombstones, 'slotBlocks')),
    invoices: filterOutDeleted(snapshot.invoices, buildDeletedSet(tombstones, 'invoices')),
    clinicalNotes: filterOutDeleted(snapshot.clinicalNotes, buildDeletedSet(tombstones, 'clinicalNotes')),
    expenses: filterOutDeleted(snapshot.expenses, buildDeletedSet(tombstones, 'expenses')),
    incomes: filterOutDeleted(snapshot.incomes, buildDeletedSet(tombstones, 'incomes')),
    inventory: filterOutDeleted(snapshot.inventory, buildDeletedSet(tombstones, 'inventory')),
    initialAssessments: filterOutDeleted(
      snapshot.initialAssessments,
      buildDeletedSet(tombstones, 'initialAssessments')
    ),
    claimBills: filterOutDeleted(snapshot.claimBills, buildDeletedSet(tombstones, 'claimBills')),
    billDues: filterOutDeleted(snapshot.billDues, buildDeletedSet(tombstones, 'billDues')),
    deletedIds: tombstones,
  };
}

// Track document IDs known to exist in Cloud Firestore so updates keep immutable createdAt
const knownCloudDocIds = new Set<string>();

function markKnown(col: string, id: string) {
  knownCloudDocIds.add(`${col}/${id}`);
}

function unmarkKnown(col: string, id: string) {
  knownCloudDocIds.delete(`${col}/${id}`);
}

function isKnown(col: string, id: string): boolean {
  return knownCloudDocIds.has(`${col}/${id}`);
}

export function canSyncWithFirestore(isAdmin: boolean): boolean {
  return Boolean(
    isAdmin &&
      auth.currentUser &&
      auth.currentUser.emailVerified
  );
}

function sanitizeFirestoreId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function tsToIso(val: unknown, fallback?: string): string {
  if (typeof val === 'string' && val.trim()) return val;
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    try {
      return (val as { toDate: () => Date }).toDate().toISOString();
    } catch {
      // ignore
    }
  }
  return fallback || new Date().toISOString();
}

export function todayLocalYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// ---------------------------------------------------------------------------
// Local Browser Backup Helpers (instant safety cache across tabs/refreshes)
// ---------------------------------------------------------------------------

let pendingDeskBackup: DeskStoreSnapshot | null = null;
let deskBackupTimer: number | null = null;
let pendingCmsBackup: ClinicCmsConfig | null = null;
let cmsBackupTimer: number | null = null;
let backupFlushBound = false;

function flushPendingLocalBackups(): void {
  if (typeof window === 'undefined') return;
  if (deskBackupTimer !== null) {
    window.clearTimeout(deskBackupTimer);
    deskBackupTimer = null;
  }
  if (pendingDeskBackup) {
    try {
      window.localStorage.setItem(LOCAL_DESK_BACKUP_KEY, JSON.stringify(pendingDeskBackup));
    } catch {
      // ignore quota errors
    }
  }
  if (cmsBackupTimer !== null) {
    window.clearTimeout(cmsBackupTimer);
    cmsBackupTimer = null;
  }
  if (pendingCmsBackup) {
    try {
      window.localStorage.setItem(LOCAL_CMS_BACKUP_KEY, JSON.stringify(pendingCmsBackup));
    } catch {
      // ignore storage errors
    }
  }
}

function ensureBackupFlushListeners(): void {
  if (typeof window === 'undefined' || backupFlushBound) return;
  backupFlushBound = true;
  window.addEventListener('beforeunload', flushPendingLocalBackups);
  window.addEventListener('pagehide', flushPendingLocalBackups);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPendingLocalBackups();
  });
}

export function readLocalDeskBackup(): DeskStoreSnapshot | null {
  if (pendingDeskBackup) return stripDeletedFromSnapshot(pendingDeskBackup);
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_DESK_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DeskStoreSnapshot>;
    const tombstones = absorbSnapshotDeletedIds(parsed);
    return stripDeletedFromSnapshot(
      {
        patients: Array.isArray(parsed.patients) ? parsed.patients : [],
        bookings: Array.isArray(parsed.bookings) ? parsed.bookings : [],
        slotBlocks: Array.isArray(parsed.slotBlocks) ? parsed.slotBlocks : [],
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
        clinicalNotes: Array.isArray(parsed.clinicalNotes) ? parsed.clinicalNotes : [],
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
        incomes: Array.isArray(parsed.incomes) ? parsed.incomes : [],
        inventory: Array.isArray(parsed.inventory) ? parsed.inventory : [],
        initialAssessments: Array.isArray(parsed.initialAssessments)
          ? parsed.initialAssessments
          : [],
        claimBills: Array.isArray(parsed.claimBills) ? parsed.claimBills : [],
        billDues: Array.isArray(parsed.billDues) ? parsed.billDues : [],
        deletedIds: tombstones,
      },
      tombstones
    );
  } catch {
    return null;
  }
}

export function writeLocalDeskBackup(snapshot: DeskStoreSnapshot): void {
  if (typeof window === 'undefined') return;
  ensureBackupFlushListeners();
  const tombstones = absorbSnapshotDeletedIds(snapshot);
  pendingDeskBackup = stripDeletedFromSnapshot(snapshot, tombstones);
  if (deskBackupTimer !== null) return;
  deskBackupTimer = window.setTimeout(() => {
    deskBackupTimer = null;
    if (!pendingDeskBackup) return;
    try {
      window.localStorage.setItem(LOCAL_DESK_BACKUP_KEY, JSON.stringify(pendingDeskBackup));
    } catch {
      // ignore quota errors
    }
  }, 120);
}

export function readLocalCmsBackup(): ClinicCmsConfig | null {
  if (pendingCmsBackup) return pendingCmsBackup;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_CMS_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ClinicCmsConfig>;
    if (!parsed || !parsed.clinicProfile) return null;
    return {
      ...DEFAULT_CMS_CONFIG,
      ...parsed,
      clinicProfile: {
        ...DEFAULT_CMS_CONFIG.clinicProfile,
        ...parsed.clinicProfile,
      },
      media: {
        ...DEFAULT_CMS_CONFIG.media,
        ...(parsed.media || {}),
      },
      sectionCopy: {
        ...DEFAULT_CMS_CONFIG.sectionCopy,
        ...(parsed.sectionCopy || {}),
      },
      features: {
        ...DEFAULT_CMS_CONFIG.features,
        ...(parsed.features || {}),
      },
      deskPortal: {
        ...DEFAULT_CMS_CONFIG.deskPortal,
        ...(parsed.deskPortal || {}),
      },
    } as ClinicCmsConfig;
  } catch {
    return null;
  }
}

export function writeLocalCmsBackup(cms: ClinicCmsConfig): void {
  if (typeof window === 'undefined') return;
  ensureBackupFlushListeners();
  pendingCmsBackup = cms;
  if (cmsBackupTimer !== null) return;
  cmsBackupTimer = window.setTimeout(() => {
    cmsBackupTimer = null;
    if (!pendingCmsBackup) return;
    try {
      window.localStorage.setItem(LOCAL_CMS_BACKUP_KEY, JSON.stringify(pendingCmsBackup));
    } catch {
      // ignore storage errors
    }
  }, 120);
}

// ---------------------------------------------------------------------------
// Strip undefined recursively before Firestore writes
// ---------------------------------------------------------------------------

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && !(value instanceof Timestamp)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Public & Desk CMS Cloud Sync (clinicCmsPublic/main & clinicCmsDesk/main)
// ---------------------------------------------------------------------------

export async function fetchPublicClinicCmsFromCloud(): Promise<Partial<ClinicCmsConfig> | null> {
  const path = 'clinicCmsPublic/main';
  try {
    const snap = await getDoc(doc(db, 'clinicCmsPublic', 'main'));
    if (!snap.exists()) return null;
    markKnown('clinicCmsPublic', 'main');
    const data = snap.data() as Record<string, unknown>;
    return {
      clinicProfile: data.clinicProfile as ClinicCmsConfig['clinicProfile'],
      media: data.media as ClinicCmsConfig['media'],
      sectionCopy: data.sectionCopy as ClinicCmsConfig['sectionCopy'],
      features: data.features as ClinicCmsConfig['features'],
      services: Array.isArray(data.services)
        ? (data.services as ClinicCmsConfig['services'])
        : DEFAULT_CMS_CONFIG.services,
      fracturePhases: Array.isArray(data.fracturePhases)
        ? (data.fracturePhases as ClinicCmsConfig['fracturePhases'])
        : DEFAULT_CMS_CONFIG.fracturePhases,
      bodyZones: Array.isArray(data.bodyZones)
        ? (data.bodyZones as ClinicCmsConfig['bodyZones'])
        : DEFAULT_CMS_CONFIG.bodyZones,
      timeSlots: Array.isArray(data.timeSlots)
        ? (data.timeSlots as ClinicCmsConfig['timeSlots'])
        : DEFAULT_CMS_CONFIG.timeSlots,
      showcaseTestimonials: Array.isArray(data.showcaseTestimonials)
        ? (data.showcaseTestimonials as ClinicCmsConfig['showcaseTestimonials'])
        : DEFAULT_CMS_CONFIG.showcaseTestimonials,
      updatedAt: tsToIso(data.updatedAtIso || data.updatedAt, DEFAULT_CMS_CONFIG.updatedAt),
    };
  } catch (error) {
    // Public visitors should gracefully fall back if network offline
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.GET, path);
    }
    return null;
  }
}

export async function fetchDeskSettingsFromCloud(): Promise<ClinicDeskSettings | null> {
  const path = 'clinicCmsDesk/main';
  try {
    const snap = await getDoc(doc(db, 'clinicCmsDesk', 'main'));
    if (!snap.exists()) return null;
    markKnown('clinicCmsDesk', 'main');
    const d = snap.data() as Record<string, unknown>;
    return {
      enabled: Boolean(d.enabled),
      portalTitle: String(d.portalTitle || DEFAULT_CMS_CONFIG.deskPortal.portalTitle),
      deskNotice: String(d.deskNotice ?? ''),
      currencySymbol: String(d.currencySymbol || '₹'),
      consultationFee: Number(d.consultationFee) || 0,
      homeVisitSurcharge: Number(d.homeVisitSurcharge) || 0,
      taxPercent: Number(d.taxPercent) || 0,
      allowDeskDiscounts: Boolean(d.allowDeskDiscounts),
      maxDiscountPercent: Number(d.maxDiscountPercent) || 0,
      invoicePrefix: String(d.invoicePrefix || 'KN-INV'),
      upiId: String(d.upiId ?? ''),
      upiMerchantName: String(d.upiMerchantName ?? ''),
      upiQrConfig: resolveUpiQrConfig({
        upiId: String(d.upiId ?? ''),
        upiMerchantName: String(d.upiMerchantName ?? ''),
        upiQrConfig:
          d.upiQrConfig && typeof d.upiQrConfig === 'object'
            ? (d.upiQrConfig as ClinicDeskSettings['upiQrConfig'])
            : undefined,
      }),
      features: (d.features as ClinicDeskSettings['features']) || DEFAULT_CMS_CONFIG.deskPortal.features,
      serviceFees: Array.isArray(d.serviceFees)
        ? (d.serviceFees as ClinicDeskSettings['serviceFees'])
        : DEFAULT_CMS_CONFIG.deskPortal.serviceFees,
      billingProcedures: Array.isArray(d.billingProcedures)
        ? (d.billingProcedures as ClinicDeskSettings['billingProcedures'])
        : DEFAULT_CMS_CONFIG.deskPortal.billingProcedures,
      assessmentTypes: Array.isArray(d.assessmentTypes)
        ? (d.assessmentTypes as string[])
        : DEFAULT_CMS_CONFIG.deskPortal.assessmentTypes,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribePublicClinicCms(
  onUpdate: (cms: Partial<ClinicCmsConfig>) => void
): () => void {
  const ref = doc(db, 'clinicCmsPublic', 'main');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      markKnown('clinicCmsPublic', 'main');
      const data = snap.data() as Record<string, unknown>;
      onUpdate({
        clinicProfile: data.clinicProfile as ClinicCmsConfig['clinicProfile'],
        media: data.media as ClinicCmsConfig['media'],
        sectionCopy: data.sectionCopy as ClinicCmsConfig['sectionCopy'],
        features: data.features as ClinicCmsConfig['features'],
        services: Array.isArray(data.services)
          ? (data.services as ClinicCmsConfig['services'])
          : DEFAULT_CMS_CONFIG.services,
        fracturePhases: Array.isArray(data.fracturePhases)
          ? (data.fracturePhases as ClinicCmsConfig['fracturePhases'])
          : DEFAULT_CMS_CONFIG.fracturePhases,
        bodyZones: Array.isArray(data.bodyZones)
          ? (data.bodyZones as ClinicCmsConfig['bodyZones'])
          : DEFAULT_CMS_CONFIG.bodyZones,
        timeSlots: Array.isArray(data.timeSlots)
          ? (data.timeSlots as ClinicCmsConfig['timeSlots'])
          : DEFAULT_CMS_CONFIG.timeSlots,
        showcaseTestimonials: Array.isArray(data.showcaseTestimonials)
          ? (data.showcaseTestimonials as ClinicCmsConfig['showcaseTestimonials'])
          : DEFAULT_CMS_CONFIG.showcaseTestimonials,
        updatedAt: tsToIso(data.updatedAtIso || data.updatedAt, DEFAULT_CMS_CONFIG.updatedAt),
      });
    },
    (err) => {
      // Ignore silent offline transient errors; surface rule permission errors cleanly
      if (err instanceof Error && err.message.toLowerCase().includes('permission')) {
        handleFirestoreError(err, OperationType.GET, 'clinicCmsPublic/main');
      }
    }
  );
}

export function subscribeDeskSettingsCloud(
  onUpdate: (deskSettings: ClinicDeskSettings) => void
): () => void {
  const ref = doc(db, 'clinicCmsDesk', 'main');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      markKnown('clinicCmsDesk', 'main');
      const d = snap.data() as Record<string, unknown>;
      onUpdate({
        enabled: Boolean(d.enabled),
        portalTitle: String(d.portalTitle || DEFAULT_CMS_CONFIG.deskPortal.portalTitle),
        deskNotice: String(d.deskNotice ?? ''),
        currencySymbol: String(d.currencySymbol || '₹'),
        consultationFee: Number(d.consultationFee) || 0,
        homeVisitSurcharge: Number(d.homeVisitSurcharge) || 0,
        taxPercent: Number(d.taxPercent) || 0,
        allowDeskDiscounts: Boolean(d.allowDeskDiscounts),
        maxDiscountPercent: Number(d.maxDiscountPercent) || 0,
        invoicePrefix: String(d.invoicePrefix || 'KN-INV'),
        upiId: String(d.upiId ?? ''),
        upiMerchantName: String(d.upiMerchantName ?? ''),
        upiQrConfig: resolveUpiQrConfig({
          upiId: String(d.upiId ?? ''),
          upiMerchantName: String(d.upiMerchantName ?? ''),
          upiQrConfig:
            d.upiQrConfig && typeof d.upiQrConfig === 'object'
              ? (d.upiQrConfig as ClinicDeskSettings['upiQrConfig'])
              : undefined,
        }),
        features: (d.features as ClinicDeskSettings['features']) || DEFAULT_CMS_CONFIG.deskPortal.features,
        serviceFees: Array.isArray(d.serviceFees)
          ? (d.serviceFees as ClinicDeskSettings['serviceFees'])
          : DEFAULT_CMS_CONFIG.deskPortal.serviceFees,
        billingProcedures: Array.isArray(d.billingProcedures)
          ? (d.billingProcedures as ClinicDeskSettings['billingProcedures'])
          : DEFAULT_CMS_CONFIG.deskPortal.billingProcedures,
        assessmentTypes: Array.isArray(d.assessmentTypes)
          ? (d.assessmentTypes as string[])
          : DEFAULT_CMS_CONFIG.deskPortal.assessmentTypes,
      });
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, 'clinicCmsDesk/main');
    }
  );
}

export async function saveClinicCmsToCloud(
  cms: ClinicCmsConfig,
  saveDeskToo = true
): Promise<void> {
  const updatedAtIso = cms.updatedAt || new Date().toISOString();
  const publicPayload = stripUndefined({
    clinicProfile: cms.clinicProfile,
    media: cms.media,
    sectionCopy: cms.sectionCopy,
    features: cms.features,
    services: (cms.services || []).slice(0, 50),
    fracturePhases: (cms.fracturePhases || []).slice(0, 15),
    bodyZones: (cms.bodyZones || []).slice(0, 40),
    timeSlots: (cms.timeSlots || []).slice(0, 40),
    showcaseTestimonials: (cms.showcaseTestimonials || []).slice(0, 50),
    updatedAtIso: String(updatedAtIso).slice(0, 64),
  });

  const pubRef = doc(db, 'clinicCmsPublic', 'main');
  try {
    let exists = isKnown('clinicCmsPublic', 'main');
    if (!exists) {
      const snap = await getDoc(pubRef);
      exists = snap.exists();
    }
    if (exists) {
      await updateDoc(pubRef, {
        ...publicPayload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(pubRef, {
        ...publicPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    markKnown('clinicCmsPublic', 'main');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'clinicCmsPublic/main');
  }

  if (saveDeskToo && cms.deskPortal) {
    const dp = cms.deskPortal;
    const resolvedUpi = resolveUpiQrConfig(dp, cms.clinicProfile?.brandName?.en);
    const sanitizedUpiQrConfig = {
      enabled: Boolean(resolvedUpi.enabled),
      upiId: String(resolvedUpi.upiId || '').slice(0, 120),
      merchantName: String(resolvedUpi.merchantName || '').slice(0, 120),
      merchantCode: String(resolvedUpi.merchantCode || '').slice(0, 16),
      transactionNote: String(resolvedUpi.transactionNote || '').slice(0, 80),
      qrMode: resolvedUpi.qrMode,
      customQrDataUrl: String(resolvedUpi.customQrDataUrl || '').slice(0, 240000),
      showOnBillForm: Boolean(resolvedUpi.showOnBillForm),
      showOnBalanceModal: Boolean(resolvedUpi.showOnBalanceModal),
      showOnReceipt: Boolean(resolvedUpi.showOnReceipt),
      instructions: String(resolvedUpi.instructions || '').slice(0, 240),
    };
    const deskPayload = stripUndefined({
      enabled: dp.enabled !== false,
      portalTitle: String(dp.portalTitle || 'Clinic Front-Desk Suite').slice(0, 120),
      deskNotice: String(dp.deskNotice || '').slice(0, 400),
      currencySymbol: String(dp.currencySymbol || '₹').slice(0, 8),
      consultationFee: Math.max(0, Number(dp.consultationFee) || 0),
      homeVisitSurcharge: Math.max(0, Number(dp.homeVisitSurcharge) || 0),
      taxPercent: Math.min(30, Math.max(0, Number(dp.taxPercent) || 0)),
      allowDeskDiscounts: Boolean(dp.allowDeskDiscounts),
      maxDiscountPercent: Math.min(100, Math.max(0, Number(dp.maxDiscountPercent) || 0)),
      invoicePrefix: String(dp.invoicePrefix || 'KN-INV').slice(0, 24),
      upiId: sanitizedUpiQrConfig.upiId,
      upiMerchantName: sanitizedUpiQrConfig.merchantName,
      upiQrConfig: sanitizedUpiQrConfig,
      features: dp.features || DEFAULT_CMS_CONFIG.deskPortal.features,
      serviceFees: (dp.serviceFees || []).slice(0, 60),
      billingProcedures: (dp.billingProcedures || []).slice(0, 100),
      assessmentTypes: (dp.assessmentTypes || []).slice(0, 40),
      updatedAtIso: String(updatedAtIso).slice(0, 64),
    });

    const deskRef = doc(db, 'clinicCmsDesk', 'main');
    try {
      let exists = isKnown('clinicCmsDesk', 'main');
      if (!exists) {
        const snap = await getDoc(deskRef);
        exists = snap.exists();
      }
      if (exists) {
        await updateDoc(deskRef, {
          ...deskPayload,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(deskRef, {
          ...deskPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      markKnown('clinicCmsDesk', 'main');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'clinicCmsDesk/main');
    }
  }
}

export function mergeClinicCmsPreferNewest(
  base: ClinicCmsConfig,
  ...candidates: (Partial<ClinicCmsConfig> | null | undefined)[]
): ClinicCmsConfig {
  let latest = base;
  let bestTime = Date.parse(base.updatedAt || '') || 0;

  for (const cand of candidates) {
    if (!cand || !cand.clinicProfile) continue;
    const candTime = Date.parse(cand.updatedAt || '') || 0;
    const shouldTake =
      candTime > bestTime ||
      (bestTime === 0 && candTime === 0 && latest === DEFAULT_CMS_CONFIG);

    if (shouldTake) {
      bestTime = candTime;
      latest = {
        ...latest,
        ...cand,
        clinicProfile: {
          ...DEFAULT_CMS_CONFIG.clinicProfile,
          ...cand.clinicProfile,
        },
        media: {
          ...DEFAULT_CMS_CONFIG.media,
          ...(cand.media || {}),
        },
        sectionCopy: {
          ...DEFAULT_CMS_CONFIG.sectionCopy,
          ...(cand.sectionCopy || {}),
        },
        features: (() => {
          const mergedFeatures = {
            ...DEFAULT_CMS_CONFIG.features,
            ...(latest.features || {}),
            ...(cand.features || {}),
          };
          const candHasDeleted = Array.isArray(cand.features?.deletedNalamCourseIds);
          const deletedIds = Array.from(
            new Set(
              (candHasDeleted
                ? cand.features!.deletedNalamCourseIds!
                : latest.features?.deletedNalamCourseIds || []
              )
                .map((id) => String(id || '').trim())
                .filter(Boolean)
            )
          ).slice(-200);
          if (deletedIds.length > 0 || candHasDeleted) {
            mergedFeatures.deletedNalamCourseIds = deletedIds;
          }
          const deletedSet = new Set(deletedIds);
          if (Array.isArray(cand.features?.nalamCourses)) {
            mergedFeatures.nalamCourses = cand.features!.nalamCourses!.filter(
              (c) => c && c.id && !deletedSet.has(c.id)
            );
          } else if (Array.isArray(latest.features?.nalamCourses)) {
            mergedFeatures.nalamCourses = latest.features!.nalamCourses!.filter(
              (c) => c && c.id && !deletedSet.has(c.id)
            );
          }
          return mergedFeatures;
        })(),
        deskPortal: {
          ...DEFAULT_CMS_CONFIG.deskPortal,
          ...(cand.deskPortal || latest.deskPortal || {}),
        },
      } as ClinicCmsConfig;
    } else if (
      candTime === bestTime &&
      cand.deskPortal &&
      (!latest.deskPortal ||
        (cand.deskPortal.serviceFees?.length || 0) > (latest.deskPortal.serviceFees?.length || 0))
    ) {
      latest = {
        ...latest,
        deskPortal: {
          ...DEFAULT_CMS_CONFIG.deskPortal,
          ...latest.deskPortal,
          ...cand.deskPortal,
        },
      };
    }
  }
  return latest;
}

export function areClinicCmsConfigsEqual(a: ClinicCmsConfig, b: ClinicCmsConfig): boolean {
  if (a === b) return true;
  if ((a.updatedAt || '') !== (b.updatedAt || '')) return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Deterministic Operational Record Serializers (Strict Rules Alignment)
// ---------------------------------------------------------------------------

function serializePatientForCloud(p: RegisteredPatient) {
  const id = sanitizeFirestoreId(p.id);
  const totalSessions = Math.min(200, Math.max(1, Math.round(Number(p.totalSessions) || 1)));
  const completedSessions = Math.min(
    200,
    Math.max(0, Math.round(Number(p.completedSessions) || 0))
  );
  const fullName = String(p.fullName || 'Patient').trim().slice(0, 120);
  const safeName = fullName.length >= 2 ? fullName : `${fullName} Pt`;
  const phone = String(p.phone || '0000000000').trim().slice(0, 24);
  const safePhone = phone.length >= 7 ? phone : '0000000000';

  return stripUndefined({
    id,
    patientCode: String(p.patientCode || 'KN-PT-0001').slice(0, 32),
    fullName: safeName,
    dateOfBirth: String(p.dateOfBirth || '').slice(0, 16),
    age: Math.min(120, Math.max(1, Math.round(Number(p.age) || 35))),
    gender: (p.gender === 'Male' || p.gender === 'Other' ? p.gender : 'Female') as
      | 'Female'
      | 'Male'
      | 'Other',
    phone: safePhone,
    email: String(p.email || '').slice(0, 140),
    address: String(p.address || '').slice(0, 300),
    referredBy: String(p.referredBy || '').slice(0, 120),
    primaryCondition: String(p.primaryCondition || '').slice(0, 200),
    serviceId: String(p.serviceId || 'neck-pain').slice(0, 80),
    painScore: Math.min(10, Math.max(1, Math.round(Number(p.painScore) || 5))),
    isPostFracture: Boolean(p.isPostFracture),
    medicalFlags: String(p.medicalFlags || '').slice(0, 300),
    notes: String(p.notes || '').slice(0, 800),
    packageName: String(p.packageName || 'Single Evaluation').slice(0, 100),
    totalSessions,
    completedSessions,
    registrationDate: /^\d{4}-\d{2}-\d{2}$/.test(String(p.registrationDate || ''))
      ? String(p.registrationDate)
      : String(p.createdAt || '').slice(0, 10) || todayLocalYmd(),
    lastVisitDate: String(p.lastVisitDate || todayLocalYmd()).slice(0, 20),
    recordCreatedAt: String(p.createdAt || new Date().toISOString()).slice(0, 64),
    recordUpdatedAt: String(p.updatedAt || p.createdAt || new Date().toISOString()).slice(0, 64),
  });
}

function deserializePatientFromCloud(d: Record<string, unknown>): RegisteredPatient {
  const createdIso = tsToIso(d.recordCreatedAt || d.createdAt);
  return {
    id: String(d.id || ''),
    patientCode: String(d.patientCode || ''),
    fullName: String(d.fullName || ''),
    dateOfBirth: String(d.dateOfBirth || ''),
    age: Number(d.age) || 35,
    gender: (d.gender === 'Male' || d.gender === 'Other' ? d.gender : 'Female') as
      | 'Female'
      | 'Male'
      | 'Other',
    phone: String(d.phone || ''),
    email: String(d.email || ''),
    address: String(d.address || ''),
    referredBy: String(d.referredBy || ''),
    primaryCondition: String(d.primaryCondition || ''),
    serviceId: String(d.serviceId || 'neck-pain'),
    painScore: Number(d.painScore) || 5,
    isPostFracture: Boolean(d.isPostFracture),
    medicalFlags: String(d.medicalFlags || ''),
    notes: String(d.notes || ''),
    packageName: String(d.packageName || 'Single Evaluation'),
    totalSessions: Number(d.totalSessions) || 1,
    completedSessions: Number(d.completedSessions) || 0,
    registrationDate: String(d.registrationDate || createdIso.slice(0, 10) || todayLocalYmd()),
    lastVisitDate: String(d.lastVisitDate || todayLocalYmd()),
    createdAt: createdIso,
    updatedAt: tsToIso(d.recordUpdatedAt || d.updatedAt),
  };
}

function serializeBookingForCloud(b: DeskBookingRecord) {
  const id = sanitizeFirestoreId(b.id);
  const fullName = String(b.patientName || 'Patient').trim().slice(0, 120);
  const safeName = fullName.length >= 2 ? fullName : `${fullName} Pt`;
  const phone = String(b.patientPhone || '0000000000').trim().slice(0, 24);
  const safePhone = phone.length >= 7 ? phone : '0000000000';
  const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(b.appointmentDate || ''))
    ? String(b.appointmentDate)
    : todayLocalYmd();

  return stripUndefined({
    id,
    bookingCode: String(b.bookingCode || 'KN-DSK').slice(0, 32),
    patientId: String(b.patientId || '').slice(0, 128),
    patientName: safeName,
    patientPhone: safePhone,
    serviceId: String(b.serviceId || 'neck-pain').slice(0, 80),
    serviceTitle: String(b.serviceTitle || 'Orthopedic Physiotherapy').slice(0, 140),
    appointmentDate: dateStr,
    timeSlot: String(b.timeSlot || '09:30 AM').slice(0, 30),
    slotKey: String(b.slotKey || '0930').slice(0, 20),
    visitType: (
      b.visitType === 'Phone Desk' ||
      b.visitType === 'Home Visit' ||
      b.visitType === 'Follow-Up'
        ? b.visitType
        : 'Walk-In'
    ) as DeskBookingRecord['visitType'],
    queueStatus: (
      b.queueStatus === 'waiting' ||
      b.queueStatus === 'checked_in' ||
      b.queueStatus === 'in_session' ||
      b.queueStatus === 'completed' ||
      b.queueStatus === 'cancelled'
        ? b.queueStatus
        : 'checked_in'
    ) as DeskBookingRecord['queueStatus'],
    painScore: Math.min(10, Math.max(1, Math.round(Number(b.painScore) || 5))),
    isPostFracture: Boolean(b.isPostFracture),
    notes: String(b.notes || '').slice(0, 800),
    finalSubmitted: Boolean(b.finalSubmitted),
    finalSubmittedAt: String(b.finalSubmittedAt || '').slice(0, 64),
    finalSubmittedBy: String(b.finalSubmittedBy || '').slice(0, 100),
    recordCreatedAt: String(b.createdAt || new Date().toISOString()).slice(0, 64),
    recordUpdatedAt: String(b.updatedAt || b.createdAt || new Date().toISOString()).slice(0, 64),
  });
}

function deserializeBookingFromCloud(d: Record<string, unknown>): DeskBookingRecord {
  return {
    id: String(d.id || ''),
    bookingCode: String(d.bookingCode || ''),
    patientId: String(d.patientId || '') || undefined,
    patientName: String(d.patientName || ''),
    patientPhone: String(d.patientPhone || ''),
    serviceId: String(d.serviceId || 'neck-pain'),
    serviceTitle: String(d.serviceTitle || 'Orthopedic Physiotherapy'),
    appointmentDate: String(d.appointmentDate || todayLocalYmd()),
    timeSlot: String(d.timeSlot || ''),
    slotKey: String(d.slotKey || ''),
    visitType: (d.visitType as DeskBookingRecord['visitType']) || 'Walk-In',
    queueStatus: (d.queueStatus as DeskBookingRecord['queueStatus']) || 'checked_in',
    painScore: Number(d.painScore) || 5,
    isPostFracture: Boolean(d.isPostFracture),
    notes: String(d.notes || ''),
    finalSubmitted: Boolean(d.finalSubmitted),
    finalSubmittedAt: String(d.finalSubmittedAt || '') || undefined,
    finalSubmittedBy: String(d.finalSubmittedBy || '') || undefined,
    createdAt: tsToIso(d.recordCreatedAt || d.createdAt),
    updatedAt: tsToIso(d.recordUpdatedAt || d.updatedAt),
  };
}

function serializeSlotBlockForCloud(sb: DeskSlotBlock) {
  const id = sanitizeFirestoreId(sb.id);
  const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(sb.appointmentDate || ''))
    ? String(sb.appointmentDate)
    : todayLocalYmd();
  return stripUndefined({
    id,
    appointmentDate: dateStr,
    timeSlot: String(sb.timeSlot || '09:30 AM').slice(0, 30),
    slotKey: String(sb.slotKey || '0930').slice(0, 20),
    reason: String(sb.reason || 'Held by Clinic Desk').slice(0, 140),
    recordCreatedAt: String(sb.createdAt || new Date().toISOString()).slice(0, 64),
  });
}

function deserializeSlotBlockFromCloud(d: Record<string, unknown>): DeskSlotBlock {
  return {
    id: String(d.id || ''),
    appointmentDate: String(d.appointmentDate || todayLocalYmd()),
    timeSlot: String(d.timeSlot || ''),
    slotKey: String(d.slotKey || ''),
    reason: String(d.reason || 'Held by Clinic Desk'),
    createdAt: tsToIso(d.recordCreatedAt || d.createdAt),
  };
}

function serializeInvoiceForCloud(inv: PatientInvoiceRecord) {
  const id = sanitizeFirestoreId(inv.id);
  const name = String(inv.patientName || 'Patient').trim().slice(0, 120);
  const safeName = name.length >= 2 ? name : `${name} Pt`;
  return stripUndefined({
    id,
    invoiceNumber: String(inv.invoiceNumber || 'KN-INV-0001').slice(0, 40),
    patientId: String(inv.patientId || '').slice(0, 128),
    patientCode: String(inv.patientCode || 'WALK-IN').slice(0, 40),
    patientName: safeName,
    patientPhone: String(inv.patientPhone || '').slice(0, 24),
    serviceId: String(inv.serviceId || 'neck-pain').slice(0, 80),
    serviceTitle: String(inv.serviceTitle || 'Orthopedic Physiotherapy').slice(0, 140),
    visitDate: String(inv.visitDate || todayLocalYmd()).slice(0, 20),
    dueDate: String(inv.dueDate || '').slice(0, 20),
    packageType: String(inv.packageType || 'Single Session').slice(0, 40),
    items: (inv.items || []).slice(0, 30),
    subtotal: Math.max(0, Number(inv.subtotal) || 0),
    discountMode: inv.discountMode === 'amount' ? 'amount' : 'percent',
    discountPercent: Math.max(0, Number(inv.discountPercent) || 0),
    discountAmount: Math.max(0, Number(inv.discountAmount) || 0),
    taxPercent: Math.max(0, Number(inv.taxPercent) || 0),
    taxAmount: Math.max(0, Number(inv.taxAmount) || 0),
    totalAmount: Math.max(0, Number(inv.totalAmount) || 0),
    amountPaid: Math.max(0, Number(inv.amountPaid) || 0),
    balanceDue: Math.max(0, Number(inv.balanceDue) || 0),
    paymentMethod: String(inv.paymentMethod || 'Cash').slice(0, 30),
    paymentStatus: (
      inv.paymentStatus === 'paid' ||
      inv.paymentStatus === 'partial' ||
      inv.paymentStatus === 'unpaid' ||
      inv.paymentStatus === 'void'
        ? inv.paymentStatus
        : 'unpaid'
    ) as PatientInvoiceRecord['paymentStatus'],
    referringDoctor: String(inv.referringDoctor || '').slice(0, 120),
    initialReference: String(inv.initialReference || '').slice(0, 120),
    notes: String(inv.notes || '').slice(0, 800),
    payments: (inv.payments || []).slice(0, 50),
    recordCreatedAt: String(inv.createdAt || new Date().toISOString()).slice(0, 64),
    recordUpdatedAt: String(inv.updatedAt || inv.createdAt || new Date().toISOString()).slice(0, 64),
  });
}

function deserializeInvoiceFromCloud(d: Record<string, unknown>): PatientInvoiceRecord {
  return {
    id: String(d.id || ''),
    invoiceNumber: String(d.invoiceNumber || ''),
    patientId: String(d.patientId || ''),
    patientCode: String(d.patientCode || 'WALK-IN'),
    patientName: String(d.patientName || ''),
    patientPhone: String(d.patientPhone || ''),
    serviceId: String(d.serviceId || 'neck-pain'),
    serviceTitle: String(d.serviceTitle || 'Orthopedic Physiotherapy'),
    visitDate: String(d.visitDate || todayLocalYmd()),
    dueDate: String(d.dueDate || '') || undefined,
    packageType: (d.packageType as PatientInvoiceRecord['packageType']) || 'Single Session',
    items: Array.isArray(d.items) ? (d.items as PatientInvoiceRecord['items']) : [],
    subtotal: Number(d.subtotal) || 0,
    discountMode: d.discountMode === 'amount' ? 'amount' : 'percent',
    discountPercent: Number(d.discountPercent) || 0,
    discountAmount: Number(d.discountAmount) || 0,
    taxPercent: Number(d.taxPercent) || 0,
    taxAmount: Number(d.taxAmount) || 0,
    totalAmount: Number(d.totalAmount) || 0,
    amountPaid: Number(d.amountPaid) || 0,
    balanceDue: Number(d.balanceDue) || 0,
    paymentMethod: (d.paymentMethod as PatientInvoiceRecord['paymentMethod']) || 'Cash',
    paymentStatus: (d.paymentStatus as PatientInvoiceRecord['paymentStatus']) || 'unpaid',
    referringDoctor: String(d.referringDoctor || '') || undefined,
    initialReference: String(d.initialReference || '') || undefined,
    notes: String(d.notes || ''),
    payments: Array.isArray(d.payments) ? (d.payments as PatientInvoiceRecord['payments']) : [],
    createdAt: tsToIso(d.recordCreatedAt || d.createdAt),
    updatedAt: tsToIso(d.recordUpdatedAt || d.updatedAt),
  };
}

function serializeClinicalNoteForCloud(n: ClinicalNoteRecord) {
  const id = sanitizeFirestoreId(n.id);
  return stripUndefined({
    id,
    patientId: String(n.patientId || '').slice(0, 128),
    patientCode: String(n.patientCode || '').slice(0, 40),
    patientName: String(n.patientName || '').slice(0, 120),
    visitDate: String(n.visitDate || todayLocalYmd()).slice(0, 20),
    therapistName: String(n.therapistName || 'Specialist').slice(0, 120),
    painScore: Math.min(10, Math.max(1, Math.round(Number(n.painScore) || 5))),
    subjective: String(n.subjective || '').slice(0, 2500),
    objective: String(n.objective || '').slice(0, 2500),
    assessment: String(n.assessment || '').slice(0, 2500),
    plan: String(n.plan || '').slice(0, 2500),
    nextFollowUpDate: String(n.nextFollowUpDate || '').slice(0, 20),
    romMeasurements: (n.romMeasurements || []).slice(0, 25),
    homeExercises: (n.homeExercises || []).slice(0, 40),
    ...(Array.isArray(n.functionalStatus) && n.functionalStatus.length > 0
      ? { functionalStatus: n.functionalStatus.slice(0, 10) }
      : {}),
    ...(n.patientEducation ? { patientEducation: n.patientEducation } : {}),
    recordCreatedAt: String(n.createdAt || new Date().toISOString()).slice(0, 64),
    recordUpdatedAt: String(n.updatedAt || n.createdAt || new Date().toISOString()).slice(0, 64),
  });
}

function deserializeClinicalNoteFromCloud(d: Record<string, unknown>): ClinicalNoteRecord {
  return {
    id: String(d.id || ''),
    patientId: String(d.patientId || ''),
    patientCode: String(d.patientCode || ''),
    patientName: String(d.patientName || ''),
    visitDate: String(d.visitDate || todayLocalYmd()),
    therapistName: String(d.therapistName || ''),
    painScore: Number(d.painScore) || 5,
    subjective: String(d.subjective || ''),
    objective: String(d.objective || ''),
    assessment: String(d.assessment || ''),
    plan: String(d.plan || ''),
    nextFollowUpDate: String(d.nextFollowUpDate || ''),
    romMeasurements: Array.isArray(d.romMeasurements)
      ? (d.romMeasurements as ClinicalNoteRecord['romMeasurements'])
      : [],
    homeExercises: Array.isArray(d.homeExercises)
      ? (d.homeExercises as ClinicalNoteRecord['homeExercises'])
      : [],
    functionalStatus: Array.isArray(d.functionalStatus)
      ? (d.functionalStatus as ClinicalNoteRecord['functionalStatus'])
      : undefined,
    patientEducation:
      d.patientEducation && typeof d.patientEducation === 'object'
        ? (d.patientEducation as ClinicalNoteRecord['patientEducation'])
        : undefined,
    createdAt: tsToIso(d.recordCreatedAt || d.createdAt),
    updatedAt: tsToIso(d.recordUpdatedAt || d.updatedAt),
  };
}

function serializeAssessmentForCloud(a: InitialAssessmentRecord) {
  const id = sanitizeFirestoreId(a.id);
  return stripUndefined({
    id,
    assessmentCode: String(a.assessmentCode || 'KN-IA-0001').slice(0, 40),
    patientId: String(a.patientId || '').slice(0, 128),
    patientCode: String(a.patientCode || '').slice(0, 40),
    patientName: String(a.patientName || '').slice(0, 120),
    patientAge: Math.min(120, Math.max(0, Math.round(Number(a.patientAge) || 0))),
    patientGender: (a.patientGender === 'Male' || a.patientGender === 'Other'
      ? a.patientGender
      : 'Female') as 'Female' | 'Male' | 'Other',
    patientPhone: String(a.patientPhone || '').slice(0, 24),
    assessmentType: String(a.assessmentType || 'Initial Assessment').slice(0, 120),
    ipOpNumber: String(a.ipOpNumber || '').slice(0, 80),
    wardBedNo: String(a.wardBedNo || '').slice(0, 80),
    referredBy: String(a.referredBy || '').slice(0, 120),
    dateOfReference: String(a.dateOfReference || todayLocalYmd()).slice(0, 24),
    provisionalDiagnosis: String(a.provisionalDiagnosis || '').slice(0, 500),
    vitals: a.vitals || { bp: '', hr: '', temp: '', weightKg: '', heightCm: '', bmi: '' },
    chiefComplaints: String(a.chiefComplaints || '').slice(0, 2000),
    consciousnessLevel: String(a.consciousnessLevel || 'Conscious').slice(0, 40),
    traumaType: String(a.traumaType || 'Non-Traumatic').slice(0, 40),
    pastMedicalSurgicalHistory: String(a.pastMedicalSurgicalHistory || '').slice(0, 2000),
    personalHistory: String(a.personalHistory || '').slice(0, 1500),
    modeOfAmbulation: String(a.modeOfAmbulation || '').slice(0, 200),
    painHistory: a.painHistory || {
      site: '',
      side: '',
      onset: '',
      duration: '',
      type: '',
      aggravatingFactors: '',
      relievingFactors: '',
      pattern: '',
      intensity: '',
      score: 5,
    },
    sleepDisturbance: String(a.sleepDisturbance || 'Absent').slice(0, 24),
    observation: String(a.observation || '').slice(0, 1500),
    generalInspection: String(a.generalInspection || '').slice(0, 1500),
    posture: String(a.posture || '').slice(0, 1000),
    attitudeOfLimb: String(a.attitudeOfLimb || '').slice(0, 1000),
    breathingPattern: String(a.breathingPattern || '').slice(0, 500),
    localInspectionFlags: (a.localInspectionFlags || []).slice(0, 30),
    localInspectionNotes: String(a.localInspectionNotes || '').slice(0, 1500),
    palpationFlags: (a.palpationFlags || []).slice(0, 30),
    palpationNotes: String(a.palpationNotes || '').slice(0, 1500),
    examination: stripUndefined({
      ...(a.examination || {
        movementExam: '',
        chestExpansion: '',
        musclePower: '',
        muscleTone: '',
        reflex: '',
        limbLength: '',
        girthMeasurement: '',
        lungAuscultation: '',
        functionalEvaluation: '',
      }),
      _localInspectionDetails: Array.isArray(a.localInspectionDetails)
        ? a.localInspectionDetails.slice(0, 30)
        : undefined,
      _palpationDiagrams: a.palpationDiagrams ? stripUndefined(a.palpationDiagrams) : undefined,
    }),
    investigation: String(a.investigation || '').slice(0, 1500),
    postOpComplications: String(a.postOpComplications || '').slice(0, 1500),
    managementType: String(a.managementType || 'Curative Management').slice(0, 60),
    physiotherapyManagement: String(a.physiotherapyManagement || '').slice(0, 2000),
    treatmentPlan: String(a.treatmentPlan || '').slice(0, 2000),
    courseOfTreatment: String(a.courseOfTreatment || '').slice(0, 2000),
    prognosis: String(a.prognosis || '').slice(0, 1500),
    assessedBy: String(a.assessedBy || '').slice(0, 120),
    assessedDateTime: String(a.assessedDateTime || '').slice(0, 64),
    consultantPhysiotherapist: String(a.consultantPhysiotherapist || '').slice(0, 120),
    consultantDateTime: String(a.consultantDateTime || '').slice(0, 64),
    pdfDocument: a.pdfDocument ? stripUndefined(a.pdfDocument) : null,
    recordCreatedAt: String(a.createdAt || new Date().toISOString()).slice(0, 64),
    recordUpdatedAt: String(a.updatedAt || a.createdAt || new Date().toISOString()).slice(0, 64),
  });
}

function deserializeAssessmentFromCloud(d: Record<string, unknown>): InitialAssessmentRecord {
  const rawExam = (d.examination && typeof d.examination === 'object'
    ? { ...(d.examination as Record<string, unknown>) }
    : {}) as Record<string, unknown>;
  const nestedLocal = rawExam._localInspectionDetails as
    | InitialAssessmentRecord['localInspectionDetails']
    | undefined;
  const nestedPalp = rawExam._palpationDiagrams as
    | InitialAssessmentRecord['palpationDiagrams']
    | undefined;
  delete rawExam._localInspectionDetails;
  delete rawExam._palpationDiagrams;

  return {
    ...(d as unknown as InitialAssessmentRecord),
    id: String(d.id || ''),
    localInspectionDetails:
      (d.localInspectionDetails as InitialAssessmentRecord['localInspectionDetails']) ||
      nestedLocal ||
      [],
    palpationDiagrams:
      (d.palpationDiagrams as InitialAssessmentRecord['palpationDiagrams']) || nestedPalp,
    examination: rawExam as unknown as InitialAssessmentRecord['examination'],
    pdfDocument: (d.pdfDocument as InitialAssessmentRecord['pdfDocument']) || null,
    createdAt: tsToIso(d.recordCreatedAt || d.createdAt),
    updatedAt: tsToIso(d.recordUpdatedAt || d.updatedAt),
  };
}

function serializeExpenseForCloud(ex: DeskExpenseRecord) {
  const id = sanitizeFirestoreId(ex.id);
  return stripUndefined({
    id,
    expenseDate: String(ex.expenseDate || todayLocalYmd()).slice(0, 20),
    category: String(ex.category || 'Other').slice(0, 50),
    description: String(ex.description || '').slice(0, 300),
    amount: Math.max(0, Number(ex.amount) || 0),
    paidVia: String(ex.paidVia || 'Cash').slice(0, 30),
    recordedBy: String(ex.recordedBy || 'Clinic').slice(0, 100),
    recordCreatedAt: String(ex.createdAt || new Date().toISOString()).slice(0, 64),
  });
}

function deserializeExpenseFromCloud(d: Record<string, unknown>): DeskExpenseRecord {
  const createdAt = tsToIso(d.recordCreatedAt || d.createdAt);
  return {
    id: String(d.id || ''),
    expenseDate: String(d.expenseDate || todayLocalYmd()),
    category: (d.category as DeskExpenseRecord['category']) || 'Other',
    description: String(d.description || ''),
    amount: Number(d.amount) || 0,
    paidVia: (d.paidVia as DeskExpenseRecord['paidVia']) || 'Cash',
    recordedBy: String(d.recordedBy || ''),
    createdAt,
    updatedAt: tsToIso(d.updatedAt || d.recordUpdatedAt, createdAt),
  };
}

function serializeIncomeForCloud(inc: ClinicIncomeRecord) {
  const id = sanitizeFirestoreId(inc.id);
  return stripUndefined({
    id,
    incomeDate: String(inc.incomeDate || todayLocalYmd()).slice(0, 20),
    category: String(inc.category || 'Other').slice(0, 50),
    description: String(inc.description || '').slice(0, 300),
    amount: Math.max(0, Number(inc.amount) || 0),
    receivedVia: String(inc.receivedVia || 'Cash').slice(0, 30),
    reference: String(inc.reference || '').slice(0, 120),
    patientName: String(inc.patientName || '').slice(0, 120),
    recordedBy: String(inc.recordedBy || 'Admin').slice(0, 100),
    recordCreatedAt: String(inc.createdAt || new Date().toISOString()).slice(0, 64),
  });
}

function deserializeIncomeFromCloud(d: Record<string, unknown>): ClinicIncomeRecord {
  const createdAt = tsToIso(d.recordCreatedAt || d.createdAt);
  return {
    id: String(d.id || ''),
    incomeDate: String(d.incomeDate || todayLocalYmd()),
    category: (d.category as ClinicIncomeRecord['category']) || 'Other',
    description: String(d.description || ''),
    amount: Number(d.amount) || 0,
    receivedVia: (d.receivedVia as ClinicIncomeRecord['receivedVia']) || 'Cash',
    reference: String(d.reference || ''),
    patientName: String(d.patientName || '') || undefined,
    recordedBy: String(d.recordedBy || ''),
    createdAt,
    updatedAt: tsToIso(d.updatedAt || d.recordUpdatedAt, createdAt),
  };
}

function serializeInventoryForCloud(item: ClinicInventoryItem) {
  const id = sanitizeFirestoreId(item.id);
  const name = String(item.name || 'Clinic Item').trim().slice(0, 160) || 'Clinic Item';
  return stripUndefined({
    id,
    sku: String(item.sku || 'SKU-001').slice(0, 60),
    name,
    category: String(item.category || 'Consumables').slice(0, 50),
    unit: String(item.unit || 'Units').slice(0, 30),
    quantity: Math.max(0, Number(item.quantity) || 0),
    minStockLevel: Math.max(0, Number(item.minStockLevel) || 0),
    unitCost: Math.max(0, Number(item.unitCost) || 0),
    supplier: String(item.supplier || '').slice(0, 140),
    lastRestockedDate: String(item.lastRestockedDate || todayLocalYmd()).slice(0, 20),
    notes: String(item.notes || '').slice(0, 500),
    recordCreatedAt: String(item.createdAt || new Date().toISOString()).slice(0, 64),
    recordUpdatedAt: String(item.updatedAt || item.createdAt || new Date().toISOString()).slice(
      0,
      64
    ),
  });
}

function deserializeInventoryFromCloud(d: Record<string, unknown>): ClinicInventoryItem {
  return {
    id: String(d.id || ''),
    sku: String(d.sku || ''),
    name: String(d.name || ''),
    category: (d.category as ClinicInventoryItem['category']) || 'Consumables',
    unit: (d.unit as ClinicInventoryItem['unit']) || 'Units',
    quantity: Number(d.quantity) || 0,
    minStockLevel: Number(d.minStockLevel) || 0,
    unitCost: Number(d.unitCost) || 0,
    supplier: String(d.supplier || ''),
    lastRestockedDate: String(d.lastRestockedDate || todayLocalYmd()),
    notes: String(d.notes || ''),
    createdAt: tsToIso(d.recordCreatedAt || d.createdAt),
    updatedAt: tsToIso(d.recordUpdatedAt || d.updatedAt),
  };
}

function serializeClaimBillForCloud(cb: ClaimBillRecord) {
  const id = sanitizeFirestoreId(cb.id);
  const patientName = String(cb.patientName || 'Patient').trim().slice(0, 120);
  const safeName = patientName.length >= 2 ? patientName : 'Patient Record';
  const items = (Array.isArray(cb.items) ? cb.items : []).slice(0, 40).map((it) => ({
    dateLabel: String(it.dateLabel || '').slice(0, 40),
    description: String(it.description || 'Physiotherapy Session').slice(0, 200),
    sessionsQty: Math.max(1, Math.round(Number(it.sessionsQty) || 1)),
    unitRate: Math.max(0, Number(it.unitRate) || 0),
    amount: Math.max(0, Number(it.amount) || 0),
  }));
  return stripUndefined({
    id,
    claimNumber: String(cb.claimNumber || 'KN-CLM-2026-0001').slice(0, 40),
    issueDate: String(cb.issueDate || todayLocalYmd()).slice(0, 20),
    claimType: String(cb.claimType || 'Health Insurance / Mediclaim').slice(0, 80),
    preferredFormat:
      cb.preferredFormat === 'a5_compact' || cb.preferredFormat === 'consolidated_clinical'
        ? cb.preferredFormat
        : 'a4_official',
    sourceInvoiceId: cb.sourceInvoiceId ? String(cb.sourceInvoiceId).slice(0, 128) : undefined,
    sourceInvoiceNumbers: cb.sourceInvoiceNumbers
      ? String(cb.sourceInvoiceNumbers).slice(0, 200)
      : undefined,
    patientId: String(cb.patientId || '').slice(0, 128),
    patientCode: String(cb.patientCode || 'WALK-IN').slice(0, 40),
    patientName: safeName,
    patientAge:
      cb.patientAge !== undefined
        ? Math.min(120, Math.max(0, Math.round(Number(cb.patientAge) || 0)))
        : undefined,
    patientGender: cb.patientGender ? String(cb.patientGender).slice(0, 16) : undefined,
    patientPhone: String(cb.patientPhone || '').slice(0, 24),
    patientAddress: String(cb.patientAddress || '').slice(0, 300),
    insurerName: String(cb.insurerName || '').slice(0, 160),
    policyNumber: String(cb.policyNumber || '').slice(0, 100),
    employeeOrClaimId: String(cb.employeeOrClaimId || '').slice(0, 100),
    referringDoctor: String(cb.referringDoctor || '').slice(0, 120),
    diagnosis: String(cb.diagnosis || '').slice(0, 400),
    treatmentFromDate: String(cb.treatmentFromDate || todayLocalYmd()).slice(0, 20),
    treatmentToDate: String(cb.treatmentToDate || todayLocalYmd()).slice(0, 20),
    totalSessions: Math.min(500, Math.max(1, Math.round(Number(cb.totalSessions) || 1))),
    clinicRegNumber: String(cb.clinicRegNumber || '').slice(0, 120),
    doctorRegNumber: String(cb.doctorRegNumber || '').slice(0, 120),
    items,
    grossTotal: Math.max(0, Number(cb.grossTotal) || 0),
    discountAmount: Math.max(0, Number(cb.discountAmount) || 0),
    taxAmount: Math.max(0, Number(cb.taxAmount) || 0),
    netClaimAmount: Math.max(0, Number(cb.netClaimAmount) || 0),
    amountPaid: Math.max(0, Number(cb.amountPaid) || 0),
    balanceDue: Math.max(0, Number(cb.balanceDue) || 0),
    paymentMode: String(cb.paymentMode || 'UPI').slice(0, 30),
    paymentReference: String(cb.paymentReference || '').slice(0, 120),
    clinicalSummaryNote: String(cb.clinicalSummaryNote || '').slice(0, 1500),
    declarationNote: String(cb.declarationNote || '').slice(0, 800),
    issuedBy: String(cb.issuedBy || 'Clinic Desk').slice(0, 100),
    recordCreatedAt: String(cb.createdAt || new Date().toISOString()).slice(0, 64),
    recordUpdatedAt: String(cb.updatedAt || cb.createdAt || new Date().toISOString()).slice(
      0,
      64
    ),
  });
}

function deserializeClaimBillFromCloud(d: Record<string, unknown>): ClaimBillRecord {
  return {
    id: String(d.id || ''),
    claimNumber: String(d.claimNumber || ''),
    issueDate: String(d.issueDate || todayLocalYmd()),
    claimType: (d.claimType as ClaimBillRecord['claimType']) || 'Health Insurance / Mediclaim',
    preferredFormat:
      (d.preferredFormat as ClaimBillRecord['preferredFormat']) || 'a4_official',
    sourceInvoiceId: d.sourceInvoiceId ? String(d.sourceInvoiceId) : undefined,
    sourceInvoiceNumbers: d.sourceInvoiceNumbers ? String(d.sourceInvoiceNumbers) : undefined,
    patientId: String(d.patientId || ''),
    patientCode: String(d.patientCode || 'WALK-IN'),
    patientName: String(d.patientName || ''),
    patientAge: d.patientAge !== undefined ? Number(d.patientAge) : undefined,
    patientGender: d.patientGender
      ? (String(d.patientGender) as ClaimBillRecord['patientGender'])
      : undefined,
    patientPhone: String(d.patientPhone || ''),
    patientAddress: String(d.patientAddress || ''),
    insurerName: String(d.insurerName || ''),
    policyNumber: String(d.policyNumber || ''),
    employeeOrClaimId: String(d.employeeOrClaimId || ''),
    referringDoctor: String(d.referringDoctor || ''),
    diagnosis: String(d.diagnosis || ''),
    treatmentFromDate: String(d.treatmentFromDate || todayLocalYmd()),
    treatmentToDate: String(d.treatmentToDate || todayLocalYmd()),
    totalSessions: Math.max(1, Number(d.totalSessions) || 1),
    clinicRegNumber: String(d.clinicRegNumber || ''),
    doctorRegNumber: String(d.doctorRegNumber || ''),
    items: Array.isArray(d.items) ? (d.items as ClaimBillRecord['items']) : [],
    grossTotal: Number(d.grossTotal) || 0,
    discountAmount: Number(d.discountAmount) || 0,
    taxAmount: Number(d.taxAmount) || 0,
    netClaimAmount: Number(d.netClaimAmount) || 0,
    amountPaid: Number(d.amountPaid) || 0,
    balanceDue: Number(d.balanceDue) || 0,
    paymentMode: (d.paymentMode as ClaimBillRecord['paymentMode']) || 'UPI',
    paymentReference: String(d.paymentReference || ''),
    clinicalSummaryNote: String(d.clinicalSummaryNote || ''),
    declarationNote: String(d.declarationNote || ''),
    issuedBy: String(d.issuedBy || 'Clinic Desk'),
    createdAt: tsToIso(d.recordCreatedAt || d.createdAt),
    updatedAt: tsToIso(d.recordUpdatedAt || d.updatedAt),
  };
}

// ---------------------------------------------------------------------------
// Generic Upsert / Delete Wrappers with Immutable createdAt Preservation
// ---------------------------------------------------------------------------

async function upsertDocWithRules(
  collectionName: string,
  rawId: string,
  payload: Record<string, unknown>,
  mutableUpdateFields: string[]
): Promise<void> {
  const id = sanitizeFirestoreId(rawId);
  const ref = doc(db, collectionName, id);
  const path = `${collectionName}/${id}`;
  try {
    let exists = isKnown(collectionName, id);
    if (!exists) {
      const snap = await getDoc(ref);
      exists = snap.exists();
    }
    if (exists) {
      const updateBody: Record<string, unknown> = { updatedAt: serverTimestamp() };
      for (const key of mutableUpdateFields) {
        if (key !== 'updatedAt' && key in payload) {
          updateBody[key] = payload[key];
        }
      }
      await updateDoc(ref, updateBody);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    markKnown(collectionName, id);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function deleteDocSafe(collectionName: string, rawId: string): Promise<void> {
  const id = sanitizeFirestoreId(rawId);
  const deskKey = COLLECTION_TO_DESK_KEY[collectionName];
  if (deskKey) {
    recordDeletedIds(deskKey, [rawId, id]);
  }
  const path = `${collectionName}/${id}`;
  try {
    await deleteDoc(doc(db, collectionName, id));
    unmarkKnown(collectionName, id);
    if (rawId && rawId !== id && !rawId.includes('/')) {
      try {
        await deleteDoc(doc(db, collectionName, rawId));
      } catch {
        // ignore if alternate raw ID doc didn't exist
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function syncPublicSlotLockForDesk(
  appointmentDate: string,
  slotKey: string,
  timeSlot: string,
  ownerId: string,
  reason: string,
  active: boolean
): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate) || !/^[0-9]{3,10}$/.test(slotKey)) {
    return;
  }
  const slotDocId = `${appointmentDate}_${slotKey}`;
  const ref = doc(db, 'slotLocks', slotDocId);
  const safeOwner = sanitizeFirestoreId(ownerId);
  try {
    const snap = await getDoc(ref);
    if (!active) {
      if (snap.exists() && snap.data()?.appointmentId === safeOwner) {
        await deleteDoc(ref);
      }
      return;
    }
    if (!snap.exists()) {
      await setDoc(ref, {
        appointmentDate,
        timeSlot: String(timeSlot || '09:30 AM').slice(0, 20),
        slotKey,
        lockType: 'blocked',
        appointmentId: safeOwner,
        reason: String(reason || 'Clinic Desk').slice(0, 120),
        createdAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking best-effort lock mirror
  }
}

export const cloudUpsertPatient = (p: RegisteredPatient) =>
  upsertDocWithRules('clinicPatients', p.id, serializePatientForCloud(p), [
    'patientCode', 'fullName', 'dateOfBirth', 'age', 'gender',
    'phone', 'email', 'address', 'referredBy', 'primaryCondition',
    'serviceId', 'painScore', 'isPostFracture', 'medicalFlags', 'notes',
    'packageName', 'totalSessions', 'completedSessions', 'registrationDate',
    'lastVisitDate', 'recordUpdatedAt',
  ]);
export const cloudDeletePatient = (id: string) => deleteDocSafe('clinicPatients', id);

export const cloudUpsertBooking = async (b: DeskBookingRecord) => {
  await upsertDocWithRules('deskBookings', b.id, serializeBookingForCloud(b), [
    'bookingCode', 'patientId', 'patientName', 'patientPhone',
    'serviceId', 'serviceTitle', 'appointmentDate', 'timeSlot', 'slotKey',
    'visitType', 'queueStatus', 'painScore', 'isPostFracture', 'notes',
    'finalSubmitted', 'finalSubmittedAt', 'finalSubmittedBy',
    'recordUpdatedAt',
  ]);
  await syncPublicSlotLockForDesk(
    b.appointmentDate,
    b.slotKey,
    b.timeSlot,
    b.id,
    `${b.visitType || 'Walk-In'} (${b.bookingCode || 'Desk'})`,
    b.queueStatus !== 'cancelled'
  );
};
export const cloudDeleteBooking = async (id: string, slotDate?: string, slotKey?: string) => {
  await deleteDocSafe('deskBookings', id);
  if (slotDate && slotKey) {
    await syncPublicSlotLockForDesk(slotDate, slotKey, '', id, '', false);
  }
};

export const cloudUpsertSlotBlock = async (sb: DeskSlotBlock) => {
  clearDeletedIds('slotBlocks', [sb.id]);
  await upsertDocWithRules('clinicSlotBlocks', sb.id, serializeSlotBlockForCloud(sb), ['reason']);
  await syncPublicSlotLockForDesk(
    sb.appointmentDate,
    sb.slotKey,
    sb.timeSlot,
    sb.id,
    sb.reason || 'Held by Clinic Desk',
    true
  );
};
export const cloudDeleteSlotBlock = async (id: string, slotDate?: string, slotKey?: string) => {
  await deleteDocSafe('clinicSlotBlocks', id);
  if (slotDate && slotKey) {
    await syncPublicSlotLockForDesk(slotDate, slotKey, '', id, '', false);
  }
};

export const cloudUpsertInvoice = (inv: PatientInvoiceRecord) =>
  upsertDocWithRules('clinicInvoices', inv.id, serializeInvoiceForCloud(inv), [
    'invoiceNumber', 'patientId', 'patientCode', 'patientName',
    'patientPhone', 'serviceId', 'serviceTitle', 'visitDate', 'dueDate',
    'packageType', 'items', 'subtotal', 'discountMode', 'discountPercent',
    'discountAmount', 'taxPercent', 'taxAmount', 'totalAmount',
    'amountPaid', 'balanceDue', 'paymentMethod', 'paymentStatus',
    'referringDoctor', 'initialReference', 'notes', 'payments',
    'recordUpdatedAt',
  ]);
export const cloudDeleteInvoice = (id: string) => deleteDocSafe('clinicInvoices', id);

export const cloudUpsertClinicalNote = (note: ClinicalNoteRecord) =>
  upsertDocWithRules('clinicClinicalNotes', note.id, serializeClinicalNoteForCloud(note), [
    'patientId', 'patientCode', 'patientName', 'visitDate',
    'therapistName', 'painScore', 'subjective', 'objective',
    'assessment', 'plan', 'nextFollowUpDate', 'romMeasurements',
    'homeExercises', 'functionalStatus', 'patientEducation', 'recordUpdatedAt',
  ]);
export const cloudDeleteClinicalNote = (id: string) => deleteDocSafe('clinicClinicalNotes', id);

export const cloudUpsertAssessment = (ia: InitialAssessmentRecord) =>
  upsertDocWithRules('clinicAssessments', ia.id, serializeAssessmentForCloud(ia), [
    'assessmentCode', 'patientId', 'patientCode', 'patientName',
    'patientAge', 'patientGender', 'patientPhone', 'assessmentType',
    'ipOpNumber', 'wardBedNo', 'referredBy', 'dateOfReference',
    'provisionalDiagnosis', 'vitals', 'chiefComplaints',
    'consciousnessLevel', 'traumaType', 'pastMedicalSurgicalHistory',
    'personalHistory', 'modeOfAmbulation', 'painHistory',
    'sleepDisturbance', 'observation', 'generalInspection', 'posture',
    'attitudeOfLimb', 'breathingPattern', 'localInspectionFlags',
    'localInspectionNotes', 'palpationFlags', 'palpationNotes',
    'examination', 'investigation', 'postOpComplications',
    'managementType', 'physiotherapyManagement', 'treatmentPlan',
    'courseOfTreatment', 'prognosis', 'assessedBy', 'assessedDateTime',
    'consultantPhysiotherapist', 'consultantDateTime', 'pdfDocument',
    'recordUpdatedAt',
  ]);
export const cloudDeleteAssessment = (id: string) => deleteDocSafe('clinicAssessments', id);

export const cloudUpsertExpense = (ex: DeskExpenseRecord) =>
  upsertDocWithRules('clinicExpenses', ex.id, serializeExpenseForCloud(ex), [
    'expenseDate', 'category', 'description', 'amount', 'paidVia', 'recordedBy',
  ]);
export const cloudDeleteExpense = (id: string) => deleteDocSafe('clinicExpenses', id);

export const cloudUpsertIncome = (inc: ClinicIncomeRecord) =>
  upsertDocWithRules('clinicIncomes', inc.id, serializeIncomeForCloud(inc), [
    'incomeDate', 'category', 'description', 'amount', 'receivedVia',
    'reference', 'patientName', 'recordedBy',
  ]);
export const cloudDeleteIncome = (id: string) => deleteDocSafe('clinicIncomes', id);

export const cloudUpsertInventory = (item: ClinicInventoryItem) =>
  upsertDocWithRules('clinicInventory', item.id, serializeInventoryForCloud(item), [
    'sku', 'name', 'category', 'unit', 'quantity', 'minStockLevel',
    'unitCost', 'supplier', 'lastRestockedDate', 'notes', 'recordUpdatedAt',
  ]);
export const cloudDeleteInventory = (id: string) => deleteDocSafe('clinicInventory', id);

export const cloudUpsertClaimBill = (cb: ClaimBillRecord) =>
  upsertDocWithRules('clinicClaimBills', cb.id, serializeClaimBillForCloud(cb), [
    'claimNumber', 'issueDate', 'claimType', 'preferredFormat',
    'sourceInvoiceId', 'sourceInvoiceNumbers', 'patientId', 'patientCode',
    'patientName', 'patientAge', 'patientGender', 'patientPhone', 'patientAddress',
    'insurerName', 'policyNumber', 'employeeOrClaimId', 'referringDoctor',
    'diagnosis', 'treatmentFromDate', 'treatmentToDate', 'totalSessions',
    'clinicRegNumber', 'doctorRegNumber', 'items', 'grossTotal',
    'discountAmount', 'taxAmount', 'netClaimAmount', 'amountPaid', 'balanceDue',
    'paymentMode', 'paymentReference', 'clinicalSummaryNote', 'declarationNote',
    'issuedBy', 'recordUpdatedAt',
  ]);
export const cloudDeleteClaimBill = (id: string) => deleteDocSafe('clinicClaimBills', id);

function serializeBillDueForCloud(due: ClinicBillDueRecord) {
  const id = sanitizeFirestoreId(due.id);
  const totalAmount = Math.max(0, Number(due.totalAmount) || 0);
  const amountPaid = Math.min(totalAmount, Math.max(0, Number(due.amountPaid) || 0));
  const balanceDue = Math.max(0, Math.round((totalAmount - amountPaid) * 100) / 100);
  const status: ClinicBillDueRecord['status'] =
    due.status === 'paid' || due.status === 'partial' || due.status === 'overdue'
      ? due.status
      : 'pending';
  return stripUndefined({
    id,
    billRef: String(due.billRef || '').slice(0, 60),
    vendorName: String(due.vendorName || 'Vendor').trim().slice(0, 140) || 'Vendor',
    category: String(due.category || 'Other').slice(0, 60),
    description: String(due.description || '').slice(0, 300),
    billDate: String(due.billDate || todayLocalYmd()).slice(0, 20),
    dueDate: String(due.dueDate || todayLocalYmd()).slice(0, 20),
    totalAmount,
    amountPaid,
    balanceDue,
    status,
    recurring:
      due.recurring === 'Monthly' || due.recurring === 'Quarterly' || due.recurring === 'Yearly'
        ? due.recurring
        : 'One-Time',
    notes: String(due.notes || '').slice(0, 600),
    payments: (due.payments || []).slice(0, 50),
    recordedBy: String(due.recordedBy || 'Admin').slice(0, 100),
    recordCreatedAt: String(due.createdAt || new Date().toISOString()).slice(0, 64),
    recordUpdatedAt: String(due.updatedAt || due.createdAt || new Date().toISOString()).slice(0, 64),
  });
}

function deserializeBillDueFromCloud(d: Record<string, unknown>): ClinicBillDueRecord {
  return {
    id: String(d.id || ''),
    billRef: String(d.billRef || ''),
    vendorName: String(d.vendorName || ''),
    category: (d.category as ClinicBillDueRecord['category']) || 'Other',
    description: String(d.description || ''),
    billDate: String(d.billDate || todayLocalYmd()),
    dueDate: String(d.dueDate || todayLocalYmd()),
    totalAmount: Number(d.totalAmount) || 0,
    amountPaid: Number(d.amountPaid) || 0,
    balanceDue: Number(d.balanceDue) || 0,
    status: (d.status as ClinicBillDueRecord['status']) || 'pending',
    recurring: (d.recurring as ClinicBillDueRecord['recurring']) || 'One-Time',
    notes: String(d.notes || ''),
    payments: Array.isArray(d.payments) ? (d.payments as ClinicBillDueRecord['payments']) : [],
    recordedBy: String(d.recordedBy || 'Admin'),
    createdAt: tsToIso(d.recordCreatedAt || d.createdAt),
    updatedAt: tsToIso(d.recordUpdatedAt || d.updatedAt),
  };
}

export const cloudUpsertBillDue = (due: ClinicBillDueRecord) =>
  upsertDocWithRules('clinicBillDues', due.id, serializeBillDueForCloud(due), [
    'billRef', 'vendorName', 'category', 'description',
    'billDate', 'dueDate', 'totalAmount', 'amountPaid', 'balanceDue',
    'status', 'recurring', 'notes', 'payments', 'recordedBy', 'recordUpdatedAt',
  ]);
export const cloudDeleteBillDue = (id: string) => deleteDocSafe('clinicBillDues', id);

// ---------------------------------------------------------------------------
// Full Cloud Operational Fetch + Merge + Legacy Appointments Recovery
// ---------------------------------------------------------------------------

async function listCollectionSafe(col: string, maxDocs = 300) {
  try {
    const snap = await getDocs(query(collection(db, col), limit(maxDocs)));
    for (const d of snap.docs) {
      markKnown(col, d.id);
    }
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, col);
  }
}

async function listSlotLocksSafe(maxDocs = 300) {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'slotLocks'),
        where('lockType', 'in', ['booked', 'blocked']),
        limit(maxDocs)
      )
    );
    for (const d of snap.docs) {
      markKnown('slotLocks', d.id);
    }
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'slotLocks');
  }
}

export interface FullCloudFetchResult {
  snapshot: DeskStoreSnapshot;
  appointments: AppointmentRecord[];
  slotLocks: SlotLockRecord[];
}

export async function fetchAllClinicCloudData(): Promise<FullCloudFetchResult> {
  const [
    rawPatients,
    rawBookings,
    rawBlocks,
    rawInvoices,
    rawNotes,
    rawAssessments,
    rawExpenses,
    rawIncomes,
    rawInventory,
    rawClaimBills,
    rawBillDues,
    rawAppointments,
    rawSlotLocks,
  ] = await Promise.all([
    listCollectionSafe('clinicPatients'),
    listCollectionSafe('deskBookings'),
    listCollectionSafe('clinicSlotBlocks'),
    listCollectionSafe('clinicInvoices'),
    listCollectionSafe('clinicClinicalNotes'),
    listCollectionSafe('clinicAssessments'),
    listCollectionSafe('clinicExpenses'),
    listCollectionSafe('clinicIncomes'),
    listCollectionSafe('clinicInventory'),
    listCollectionSafe('clinicClaimBills'),
    listCollectionSafe('clinicBillDues'),
    listCollectionSafe('appointments', 300),
    listSlotLocksSafe(300),
  ]);

  const sortByCreatedDesc = <T extends { createdAt: string }>(arr: T[]) =>
    arr.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  const snapshot: DeskStoreSnapshot = {
    patients: sortByCreatedDesc(rawPatients.map(deserializePatientFromCloud)),
    bookings: sortByCreatedDesc(rawBookings.map(deserializeBookingFromCloud)),
    slotBlocks: sortByCreatedDesc(rawBlocks.map(deserializeSlotBlockFromCloud)),
    invoices: sortByCreatedDesc(rawInvoices.map(deserializeInvoiceFromCloud)),
    clinicalNotes: sortByCreatedDesc(rawNotes.map(deserializeClinicalNoteFromCloud)),
    initialAssessments: sortByCreatedDesc(rawAssessments.map(deserializeAssessmentFromCloud)),
    expenses: sortByCreatedDesc(rawExpenses.map(deserializeExpenseFromCloud)),
    incomes: sortByCreatedDesc(rawIncomes.map(deserializeIncomeFromCloud)),
    inventory: sortByCreatedDesc(rawInventory.map(deserializeInventoryFromCloud)),
    claimBills: sortByCreatedDesc(rawClaimBills.map(deserializeClaimBillFromCloud)),
    billDues: sortByCreatedDesc(rawBillDues.map(deserializeBillDueFromCloud)),
  };

  return {
    snapshot,
    appointments: rawAppointments as unknown as AppointmentRecord[],
    slotLocks: rawSlotLocks as unknown as SlotLockRecord[],
  };
}

export function subscribeClinicOperationalCloud(
  onPatch: (partial: Partial<DeskStoreSnapshot>) => void
): () => void {
  const sortByCreatedDesc = <T extends { createdAt: string }>(arr: T[]) =>
    arr.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  const attach = <T extends { createdAt: string }>(
    colName: string,
    key: keyof DeskStoreSnapshot,
    deserialize: (d: Record<string, unknown>) => T
  ) =>
    onSnapshot(
      query(collection(db, colName), limit(300)),
      (snap) => {
        const deletedSet = buildDeletedSet(readTombstonesRaw(), key as DeskCollectionKey);
        const items: T[] = [];
        for (const d of snap.docs) {
          if (deletedSet.has(d.id) || deletedSet.has(sanitizeFirestoreId(d.id))) {
            continue;
          }
          markKnown(colName, d.id);
          items.push(deserialize({ id: d.id, ...(d.data() as Record<string, unknown>) }));
        }
        onPatch({ [key]: sortByCreatedDesc(items) } as Partial<DeskStoreSnapshot>);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, colName);
      }
    );

  const unsubs = [
    attach('clinicPatients', 'patients', deserializePatientFromCloud),
    attach('deskBookings', 'bookings', deserializeBookingFromCloud),
    attach('clinicSlotBlocks', 'slotBlocks', deserializeSlotBlockFromCloud),
    attach('clinicInvoices', 'invoices', deserializeInvoiceFromCloud),
    attach('clinicClinicalNotes', 'clinicalNotes', deserializeClinicalNoteFromCloud),
    attach('clinicAssessments', 'initialAssessments', deserializeAssessmentFromCloud),
    attach('clinicExpenses', 'expenses', deserializeExpenseFromCloud),
    attach('clinicIncomes', 'incomes', deserializeIncomeFromCloud),
    attach('clinicInventory', 'inventory', deserializeInventoryFromCloud),
    attach('clinicClaimBills', 'claimBills', deserializeClaimBillFromCloud),
    attach('clinicBillDues', 'billDues', deserializeBillDueFromCloud),
  ];

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

function mergeArrayById<T extends { id: string; createdAt?: string; updatedAt?: string }>(
  lists: (T[] | undefined)[],
  deletedSet?: Set<string>
): T[] {
  const map = new Map<string, T>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || !item.id) continue;
      if (deletedSet && (deletedSet.has(item.id) || deletedSet.has(sanitizeFirestoreId(item.id)))) {
        continue;
      }
      const existing = map.get(item.id);
      if (!existing) {
        map.set(item.id, item);
      } else {
        const exTime = Date.parse(existing.updatedAt || existing.createdAt || '') || 0;
        const inTime = Date.parse(item.updatedAt || item.createdAt || '') || 0;
        if (inTime >= exTime) {
          map.set(item.id, item);
        }
      }
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );
}

export function mergeDeskSnapshots(
  ...sources: (DeskStoreSnapshot | null | undefined)[]
): DeskStoreSnapshot {
  const tombstones = mergeDeletedIdMaps(
    readTombstonesRaw(),
    ...sources.map((s) => s?.deletedIds)
  );
  if (Object.keys(tombstones).length > 0) {
    writeTombstonesRaw(tombstones);
  }
  return {
    patients: mergeArrayById(
      sources.map((s) => s?.patients),
      buildDeletedSet(tombstones, 'patients')
    ),
    bookings: mergeArrayById(
      sources.map((s) => s?.bookings),
      buildDeletedSet(tombstones, 'bookings')
    ),
    slotBlocks: mergeArrayById(
      sources.map((s) => s?.slotBlocks),
      buildDeletedSet(tombstones, 'slotBlocks')
    ),
    invoices: mergeArrayById(
      sources.map((s) => s?.invoices),
      buildDeletedSet(tombstones, 'invoices')
    ),
    clinicalNotes: mergeArrayById(
      sources.map((s) => s?.clinicalNotes),
      buildDeletedSet(tombstones, 'clinicalNotes')
    ),
    expenses: mergeArrayById(
      sources.map((s) => s?.expenses),
      buildDeletedSet(tombstones, 'expenses')
    ),
    incomes: mergeArrayById(
      sources.map((s) => s?.incomes),
      buildDeletedSet(tombstones, 'incomes')
    ),
    inventory: mergeArrayById(
      sources.map((s) => s?.inventory),
      buildDeletedSet(tombstones, 'inventory')
    ),
    initialAssessments: mergeArrayById(
      sources.map((s) => s?.initialAssessments),
      buildDeletedSet(tombstones, 'initialAssessments')
    ),
    claimBills: mergeArrayById(
      sources.map((s) => s?.claimBills),
      buildDeletedSet(tombstones, 'claimBills')
    ),
    billDues: mergeArrayById(
      sources.map((s) => s?.billDues),
      buildDeletedSet(tombstones, 'billDues')
    ),
    deletedIds: tombstones,
  };
}

/**
 * Automatically recovers any patient records, bookings, and slot blocks
 * that still exist in legacy Firestore `appointments` and `slotLocks` collections.
 */
export function recoverLegacyFromOnlineFirestore(
  baseSnapshot: DeskStoreSnapshot,
  onlineAppointments: AppointmentRecord[],
  onlineSlotLocks: SlotLockRecord[],
  services: ManagedService[]
): {
  recoveredSnapshot: DeskStoreSnapshot;
  recoveredPatientsCount: number;
  recoveredBookingsCount: number;
  recoveredBlocksCount: number;
} {
  const patients = [...(baseSnapshot.patients || [])];
  const bookings = [...(baseSnapshot.bookings || [])];
  const slotBlocks = [...(baseSnapshot.slotBlocks || [])];

  const normalizePhone10 = (p: string) => p.replace(/\D+/g, '').slice(-10);

  let recoveredPatientsCount = 0;
  let recoveredBookingsCount = 0;
  let recoveredBlocksCount = 0;

  const tombstones = mergeDeletedIdMaps(readTombstonesRaw(), baseSnapshot.deletedIds);
  const deletedPatients = buildDeletedSet(tombstones, 'patients');
  const deletedBookings = buildDeletedSet(tombstones, 'bookings');
  const deletedBlocks = buildDeletedSet(tombstones, 'slotBlocks');

  // 1. Recover Registered Patients from historical Firestore online appointments
  for (const apt of onlineAppointments) {
    if (!apt.patientName || !apt.patientPhone) continue;
    const recPtId = sanitizeFirestoreId(`rec-pt-${apt.id}`);
    const phone10 = normalizePhone10(apt.patientPhone);
    const existingPt = patients.find((p) => {
      const p10 = normalizePhone10(p.phone);
      if (phone10.length >= 7 && p10 === phone10) return true;
      return p.fullName.trim().toLowerCase() === apt.patientName.trim().toLowerCase();
    });

    let linkedPatientId = existingPt?.id;
    const aptCreatedIso = tsToIso(apt.createdAt, `${apt.appointmentDate || todayLocalYmd()}T09:00:00.000Z`);
    const aptUpdatedIso = tsToIso(
      (apt as AppointmentRecord & { updatedAt?: unknown }).updatedAt,
      aptCreatedIso
    );

    if (!existingPt && !deletedPatients.has(recPtId)) {
      const ptId = recPtId;
      const seqNum = patients.length + 1;
      const code = `KN-PT-${String(seqNum).padStart(4, '0')}`;
      const recPatient: RegisteredPatient = {
        id: ptId,
        patientCode: code,
        fullName: apt.patientName.trim().slice(0, 100),
        dateOfBirth: '',
        age: 35,
        gender: 'Female',
        phone: apt.patientPhone.trim().slice(0, 24),
        email: (apt.patientEmail || '').trim().slice(0, 140),
        address: '',
        referredBy: 'Online Website Booking',
        primaryCondition: apt.serviceTitle || 'Orthopedic Physiotherapy',
        serviceId: apt.serviceId || services[0]?.id || 'neck-pain',
        painScore: Math.min(10, Math.max(1, Math.round(Number(apt.painScore) || 5))),
        isPostFracture: Boolean(apt.isPostFracture),
        medicalFlags: '',
        notes: [apt.notes, apt.clinicNotes].filter(Boolean).join(' · ').slice(0, 600),
        packageName: 'Single Evaluation',
        totalSessions: 1,
        completedSessions: apt.status === 'completed' ? 1 : 0,
        registrationDate: apt.appointmentDate || aptCreatedIso.slice(0, 10) || todayLocalYmd(),
        lastVisitDate: apt.appointmentDate || todayLocalYmd(),
        createdAt: aptCreatedIso,
        updatedAt: aptUpdatedIso,
      };
      patients.push(recPatient);
      linkedPatientId = ptId;
      recoveredPatientsCount += 1;
    } else if (
      existingPt &&
      apt.appointmentDate &&
      (!existingPt.lastVisitDate || apt.appointmentDate > existingPt.lastVisitDate)
    ) {
      existingPt.lastVisitDate = apt.appointmentDate;
    }

    // 2. Also ensure confirmed/completed online appointments appear in bookings if not already present
    const hasBooking = bookings.some(
      (b) =>
        (b.bookingCode && apt.bookingCode && b.bookingCode === apt.bookingCode) ||
        (b.appointmentDate === apt.appointmentDate && b.slotKey === apt.slotKey)
    );
    const recBkId = sanitizeFirestoreId(`rec-bk-${apt.id}`);
    if (!hasBooking && !deletedBookings.has(recBkId) && apt.appointmentDate && apt.slotKey && apt.status !== 'cancelled') {
      const bkId = recBkId;
      const queueStatus: DeskBookingRecord['queueStatus'] =
        apt.status === 'completed'
          ? 'completed'
          : apt.status === 'confirmed'
            ? 'checked_in'
            : 'waiting';
      const recBooking: DeskBookingRecord = {
        id: bkId,
        bookingCode: apt.bookingCode || `KN-REC-${apt.id.slice(0, 4).toUpperCase()}`,
        patientId: linkedPatientId,
        patientName: apt.patientName,
        patientPhone: apt.patientPhone,
        serviceId: apt.serviceId || 'neck-pain',
        serviceTitle: apt.serviceTitle || 'Orthopedic Physiotherapy',
        appointmentDate: apt.appointmentDate,
        timeSlot: apt.timeSlot || '',
        slotKey: apt.slotKey,
        visitType: 'Phone Desk',
        queueStatus,
        painScore: Math.min(10, Math.max(1, Math.round(Number(apt.painScore) || 5))),
        isPostFracture: Boolean(apt.isPostFracture),
        notes: [apt.notes, apt.clinicNotes].filter(Boolean).join(' · ').slice(0, 600),
        createdAt: aptCreatedIso,
        updatedAt: aptUpdatedIso,
      };
      bookings.push(recBooking);
      recoveredBookingsCount += 1;
    }
  }

  // 3. Recover blocked slots from slotLocks
  for (const lock of onlineSlotLocks) {
    if (lock.lockType !== 'blocked') continue;
    const blockId = sanitizeFirestoreId(`${lock.appointmentDate}_${lock.slotKey}`);
    const exists = slotBlocks.some(
      (b) =>
        b.id === blockId ||
        (b.appointmentDate === lock.appointmentDate && b.slotKey === lock.slotKey)
    );
    if (!exists && !deletedBlocks.has(blockId) && lock.appointmentDate && lock.slotKey) {
      slotBlocks.push({
        id: blockId,
        appointmentDate: lock.appointmentDate,
        timeSlot: lock.timeSlot || '',
        slotKey: lock.slotKey,
        reason: lock.reason || 'Clinic Hold',
        createdAt: tsToIso((lock as SlotLockRecord & { createdAt?: unknown }).createdAt),
      });
      recoveredBlocksCount += 1;
    }
  }

  return {
    recoveredSnapshot: {
      ...baseSnapshot,
      patients,
      bookings,
      slotBlocks,
    },
    recoveredPatientsCount,
    recoveredBookingsCount,
    recoveredBlocksCount,
  };
}

/**
 * Push any missing or newer records from `desired` to Cloud Firestore.
 */
export async function pushMissingRecordsToCloud(
  desired: DeskStoreSnapshot,
  cloudExisting: DeskStoreSnapshot
): Promise<number> {
  let synced = 0;
  const tombstones = mergeDeletedIdMaps(readTombstonesRaw(), desired.deletedIds);

  const findDiff = <T extends { id: string; createdAt?: string; updatedAt?: string }>(
    key: DeskCollectionKey,
    want: T[] | undefined,
    have: T[] | undefined
  ): T[] => {
    const deletedSet = buildDeletedSet(tombstones, key);
    const haveMap = new Map<string, T>();
    for (const h of have || []) {
      haveMap.set(sanitizeFirestoreId(h.id), h);
    }
    const diff: T[] = [];
    for (const w of want || []) {
      const id = sanitizeFirestoreId(w.id);
      if (deletedSet.has(w.id) || deletedSet.has(id)) continue;
      const ex = haveMap.get(id);
      if (!ex) {
        diff.push(w);
      } else {
        const wTime = Date.parse(w.updatedAt || w.createdAt || '') || 0;
        const exTime = Date.parse(ex.updatedAt || ex.createdAt || '') || 0;
        if (wTime > exTime + 1000) {
          diff.push(w);
        }
      }
    }
    return diff;
  };

  const findCloudToPurge = <T extends { id: string }>(
    key: DeskCollectionKey,
    have: T[] | undefined
  ): T[] => {
    const deletedSet = buildDeletedSet(tombstones, key);
    if (deletedSet.size === 0 || !Array.isArray(have)) return [];
    return have.filter(
      (h) => h?.id && (deletedSet.has(h.id) || deletedSet.has(sanitizeFirestoreId(h.id)))
    );
  };

  const runBatch = async <T>(items: T[], fn: (item: T) => Promise<void>) => {
    for (let i = 0; i < items.length; i += 8) {
      await Promise.allSettled(items.slice(i, i + 8).map((item) => fn(item)));
      synced += items.slice(i, i + 8).length;
    }
  };

  // First purge any tombstoned records that still exist in Cloud Firestore
  await runBatch(findCloudToPurge('patients', cloudExisting.patients), (p) => cloudDeletePatient(p.id));
  await runBatch(findCloudToPurge('bookings', cloudExisting.bookings), (b) =>
    cloudDeleteBooking(b.id, b.appointmentDate, b.slotKey)
  );
  await runBatch(findCloudToPurge('slotBlocks', cloudExisting.slotBlocks), (sb) =>
    cloudDeleteSlotBlock(sb.id, sb.appointmentDate, sb.slotKey)
  );
  await runBatch(findCloudToPurge('invoices', cloudExisting.invoices), (inv) => cloudDeleteInvoice(inv.id));
  await runBatch(findCloudToPurge('clinicalNotes', cloudExisting.clinicalNotes), (n) =>
    cloudDeleteClinicalNote(n.id)
  );
  await runBatch(findCloudToPurge('initialAssessments', cloudExisting.initialAssessments), (ia) =>
    cloudDeleteAssessment(ia.id)
  );
  await runBatch(findCloudToPurge('expenses', cloudExisting.expenses), (ex) => cloudDeleteExpense(ex.id));
  await runBatch(findCloudToPurge('incomes', cloudExisting.incomes), (inc) => cloudDeleteIncome(inc.id));
  await runBatch(findCloudToPurge('inventory', cloudExisting.inventory), (it) => cloudDeleteInventory(it.id));
  await runBatch(findCloudToPurge('claimBills', cloudExisting.claimBills), (cb) => cloudDeleteClaimBill(cb.id));
  await runBatch(findCloudToPurge('billDues', cloudExisting.billDues), (d) => cloudDeleteBillDue(d.id));

  // Then push any missing or newer live records
  await runBatch(findDiff('patients', desired.patients, cloudExisting.patients), cloudUpsertPatient);
  await runBatch(findDiff('bookings', desired.bookings, cloudExisting.bookings), cloudUpsertBooking);
  await runBatch(findDiff('slotBlocks', desired.slotBlocks, cloudExisting.slotBlocks), cloudUpsertSlotBlock);
  await runBatch(findDiff('invoices', desired.invoices, cloudExisting.invoices), cloudUpsertInvoice);
  await runBatch(
    findDiff('clinicalNotes', desired.clinicalNotes, cloudExisting.clinicalNotes),
    cloudUpsertClinicalNote
  );
  await runBatch(
    findDiff('initialAssessments', desired.initialAssessments, cloudExisting.initialAssessments),
    cloudUpsertAssessment
  );
  await runBatch(findDiff('expenses', desired.expenses, cloudExisting.expenses), cloudUpsertExpense);
  await runBatch(findDiff('incomes', desired.incomes, cloudExisting.incomes), cloudUpsertIncome);
  await runBatch(findDiff('inventory', desired.inventory, cloudExisting.inventory), cloudUpsertInventory);
  await runBatch(findDiff('claimBills', desired.claimBills, cloudExisting.claimBills), cloudUpsertClaimBill);
  await runBatch(findDiff('billDues', desired.billDues, cloudExisting.billDues), cloudUpsertBillDue);

  return synced;
}

/**
 * Hydrate server-side Express .data store so backend reports/exports and non-Google sessions stay aligned.
 */
export async function hydrateServerDeskStore(
  token: string,
  snapshot: DeskStoreSnapshot
): Promise<DeskStoreSnapshot | null> {
  try {
    const payload = stripDeletedFromSnapshot(snapshot, readTombstonesRaw());
    const res = await fetch('/api/desk/hydrate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const rawMerged = (await res.json()) as DeskStoreSnapshot;
    const mergedTombstones = absorbSnapshotDeletedIds(rawMerged);
    const cleaned = stripDeletedFromSnapshot(rawMerged, mergedTombstones);
    writeLocalDeskBackup(cleaned);
    return cleaned;
  } catch {
    return null;
  }
}

/**
 * Parse a previously exported JSON dataset (from Clinic Reports & Exports or raw backup)
 * into a DeskStoreSnapshot ready to merge & recover.
 */
export function parseImportedBackupJson(rawText: string): DeskStoreSnapshot {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const empty: DeskStoreSnapshot = {
    patients: [],
    bookings: [],
    slotBlocks: [],
    invoices: [],
    clinicalNotes: [],
    expenses: [],
    incomes: [],
    inventory: [],
    initialAssessments: [],
    claimBills: [],
  };

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid JSON backup structure.');
  }

  // Full Clinic Package format ({ cms, deskSnapshot })
  if (parsed.deskSnapshot && typeof parsed.deskSnapshot === 'object') {
    const ds = parsed.deskSnapshot as Record<string, unknown>;
    return {
      patients: Array.isArray(ds.patients) ? (ds.patients as RegisteredPatient[]) : [],
      bookings: Array.isArray(ds.bookings) ? (ds.bookings as DeskBookingRecord[]) : [],
      slotBlocks: Array.isArray(ds.slotBlocks) ? (ds.slotBlocks as DeskSlotBlock[]) : [],
      invoices: Array.isArray(ds.invoices) ? (ds.invoices as PatientInvoiceRecord[]) : [],
      clinicalNotes: Array.isArray(ds.clinicalNotes)
        ? (ds.clinicalNotes as ClinicalNoteRecord[])
        : [],
      expenses: Array.isArray(ds.expenses) ? (ds.expenses as DeskExpenseRecord[]) : [],
      incomes: Array.isArray(ds.incomes) ? (ds.incomes as ClinicIncomeRecord[]) : [],
      inventory: Array.isArray(ds.inventory) ? (ds.inventory as ClinicInventoryItem[]) : [],
      initialAssessments: Array.isArray(ds.initialAssessments)
        ? (ds.initialAssessments as InitialAssessmentRecord[])
        : [],
      claimBills: Array.isArray(ds.claimBills) ? (ds.claimBills as ClaimBillRecord[]) : [],
    };
  }

  // Direct DeskStoreSnapshot format
  if (
    Array.isArray(parsed.patients) ||
    Array.isArray(parsed.invoices) ||
    Array.isArray(parsed.bookings) ||
    Array.isArray(parsed.expenses) ||
    Array.isArray(parsed.incomes) ||
    Array.isArray(parsed.inventory) ||
    Array.isArray(parsed.claimBills)
  ) {
    return {
      patients: Array.isArray(parsed.patients) ? (parsed.patients as RegisteredPatient[]) : [],
      bookings: Array.isArray(parsed.bookings) ? (parsed.bookings as DeskBookingRecord[]) : [],
      slotBlocks: Array.isArray(parsed.slotBlocks) ? (parsed.slotBlocks as DeskSlotBlock[]) : [],
      invoices: Array.isArray(parsed.invoices) ? (parsed.invoices as PatientInvoiceRecord[]) : [],
      clinicalNotes: Array.isArray(parsed.clinicalNotes)
        ? (parsed.clinicalNotes as ClinicalNoteRecord[])
        : [],
      expenses: Array.isArray(parsed.expenses) ? (parsed.expenses as DeskExpenseRecord[]) : [],
      incomes: Array.isArray(parsed.incomes) ? (parsed.incomes as ClinicIncomeRecord[]) : [],
      inventory: Array.isArray(parsed.inventory)
        ? (parsed.inventory as ClinicInventoryItem[])
        : [],
      initialAssessments: Array.isArray(parsed.initialAssessments)
        ? (parsed.initialAssessments as InitialAssessmentRecord[])
        : [],
      claimBills: Array.isArray(parsed.claimBills)
        ? (parsed.claimBills as ClaimBillRecord[])
        : [],
    };
  }

  // Exported Report JSON format from ClinicReportsExportsTab ({ appointments, invoices, expenses })
  if (Array.isArray(parsed.appointments) || Array.isArray(parsed.invoices)) {
    const patients: RegisteredPatient[] = [];
    const bookings: DeskBookingRecord[] = [];
    const invoices: PatientInvoiceRecord[] = [];
    const expenses: DeskExpenseRecord[] = [];

    if (Array.isArray(parsed.appointments)) {
      for (const row of parsed.appointments as Record<string, unknown>[]) {
        const name = String(row.patientName || '').trim();
        const phone = String(row.patientPhone || '').trim();
        if (name.length >= 2 && phone.length >= 7) {
          const phone10 = phone.replace(/\D+/g, '').slice(-10);
          if (!patients.some((p) => p.phone.replace(/\D+/g, '').slice(-10) === phone10)) {
            patients.push({
              id: sanitizeFirestoreId(`imp-pt-${phone10 || patients.length}`),
              patientCode: `KN-PT-${String(patients.length + 1).padStart(4, '0')}`,
              fullName: name,
              dateOfBirth: '',
              age: 35,
              gender: 'Female',
              phone,
              email: String(row.patientEmail || ''),
              address: '',
              referredBy: 'Restored Export',
              primaryCondition: String(row.serviceTitle || ''),
              serviceId: String(row.serviceId || 'neck-pain'),
              painScore: Number(row.painScore) || 5,
              isPostFracture: Boolean(row.isPostFracture),
              medicalFlags: '',
              notes: String(row.notes || ''),
              packageName: 'Single Evaluation',
              totalSessions: 1,
              completedSessions: row.status === 'completed' ? 1 : 0,
              registrationDate: String(row.appointmentDate || todayLocalYmd()),
              lastVisitDate: String(row.appointmentDate || todayLocalYmd()),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            });
          }
          bookings.push({
            id: sanitizeFirestoreId(String(row.id || `imp-bk-${bookings.length}`)),
            bookingCode: String(row.bookingCode || `KN-IMP-${bookings.length + 1}`),
            patientName: name,
            patientPhone: phone,
            serviceId: String(row.serviceId || 'neck-pain'),
            serviceTitle: String(row.serviceTitle || 'Orthopedic Physiotherapy'),
            appointmentDate: String(row.appointmentDate || todayLocalYmd()),
            timeSlot: String(row.timeSlot || '09:30 AM'),
            slotKey: String(row.slotKey || '0930'),
            visitType: 'Walk-In',
            queueStatus:
              row.status === 'completed'
                ? 'completed'
                : row.status === 'cancelled'
                  ? 'cancelled'
                  : 'checked_in',
            painScore: Number(row.painScore) || 5,
            isPostFracture: Boolean(row.isPostFracture),
            notes: String(row.notes || ''),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
        }
      }
    }

    if (Array.isArray(parsed.invoices)) {
      invoices.push(...(parsed.invoices as PatientInvoiceRecord[]));
    }
    if (Array.isArray(parsed.expenses)) {
      expenses.push(...(parsed.expenses as DeskExpenseRecord[]));
    }

    return {
      ...empty,
      patients,
      bookings,
      invoices,
      expenses,
    };
  }

  return empty;
}

export interface FullClinicBackupPackage {
  format: 'kamatchi-nalam-full-backup-v1';
  exportedAt: string;
  cms: ClinicCmsConfig | null;
  deskSnapshot: DeskStoreSnapshot;
}

export function buildFullClinicBackupPayload(
  cms: ClinicCmsConfig,
  deskSnapshot: DeskStoreSnapshot
): FullClinicBackupPackage {
  return {
    format: 'kamatchi-nalam-full-backup-v1',
    exportedAt: new Date().toISOString(),
    cms,
    deskSnapshot,
  };
}

export function parseFullClinicBackupJson(rawText: string): {
  cms: Partial<ClinicCmsConfig> | null;
  deskSnapshot: DeskStoreSnapshot;
} {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const deskSnapshot = parseImportedBackupJson(rawText);
  const rawCms =
    parsed && typeof parsed === 'object' && parsed.cms && typeof parsed.cms === 'object'
      ? (parsed.cms as Partial<ClinicCmsConfig>)
      : null;
  return {
    cms: rawCms && rawCms.clinicProfile ? rawCms : null,
    deskSnapshot,
  };
}
