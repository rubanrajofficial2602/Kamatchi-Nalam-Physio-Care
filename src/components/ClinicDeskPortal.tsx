import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Award,
  Ban,
  BarChart3,
  Bell,
  Calendar,
  CalendarCheck2,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Cloud,
  Copy,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FileBadge2,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Filter,
  History,
  IndianRupee,
  Loader2,
  Lock,
  LogOut,
  Maximize2,
  Menu,
  MessageCircle,
  Mic,
  MicOff,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Trash2,
  TrendingDown,
  Upload,
  UserPlus,
  Users,
  Wallet,
  Wand2,
  X,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  ClinicCmsConfig,
  DEFAULT_CMS_CONFIG,
  ManagedService,
  ServiceFeeItem,
} from '../data/defaultCmsConfig';
import { CLINIC_IMAGES } from '../data/clinicData';
import { TRANSLATIONS } from '../data/translations';
import { auth, db, handleFirestoreError, OperationType, PRIMARY_ADMIN_EMAIL } from '../lib/firebase';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  AppointmentPassData,
  parsePassVerificationFromUrl,
} from '../lib/appointmentPass';
import {
  buildPatientTreatmentSummary,
  PatientTreatmentSummary,
} from '../lib/patientHistory';
import { AppointmentRecord } from './BookingSection';
import { AppointmentPassModal } from './AppointmentPassCard';
import { ClaimPrefillSeed, ClinicClaimBillTab } from './ClinicClaimBillTab';
import { ClinicAiCopilotTab } from './ClinicAiCopilotTab';
import { ClinicCertificatesTab } from './ClinicCertificatesTab';
import { ClinicClinicalNotesTab } from './ClinicClinicalNotesTab';
import { ClinicFinalSummaryTab } from './ClinicFinalSummaryTab';
import { ClinicFinalVisitsTab } from './ClinicFinalVisitsTab';
import { ClinicInitialAssessmentTab } from './ClinicInitialAssessmentTab';
import {
  buildClinicNotifications,
  ClinicNotificationItem,
  ClinicNotificationsTab,
  loadReadNotificationIds,
  saveReadNotificationIds,
} from './ClinicNotificationsTab';
import { ClinicOnlineBookingsTab } from './ClinicOnlineBookingsTab';
import { ClinicReportsExportsTab } from './ClinicReportsExportsTab';
import { ClinicShiftAnalyticsTab } from './ClinicShiftAnalyticsTab';
import { PatientLastHistoryModal } from './PatientLastHistoryModal';
import { CreateUnlimitedSessionPayload, PatientProfileModal } from './PatientProfileModal';
import { FeatureBroadcastModal } from './FeatureBroadcastModal';
import { PortalFestivalLayer, PortalGreetingPill } from './PortalFestivalLayer';
import { buildThemeCssVars, getActivePortalTheme } from '../lib/portalThemes';
import { WhatsAppBillReviewModal } from './WhatsAppBillReviewModal';
import {
  markWhatsAppBillSent,
  readWhatsAppSentMap,
  resolveWhatsAppBillReviewConfig,
} from '../lib/whatsappBillReview';
import { aiParseIntakeShorthand, startVoiceDictation } from '../lib/clinicAiClient';
import { useDeviceProfile } from '../hooks/useDeviceProfile';
import {
  areClinicCmsConfigsEqual,
  buildFullClinicBackupPayload,
  canSyncWithFirestore,
  cloudDeleteAssessment,
  cloudDeleteBooking,
  cloudDeleteClinicalNote,
  cloudDeleteInvoice,
  cloudDeletePatient,
  cloudDeleteSlotBlock,
  cloudUpsertBooking,
  cloudUpsertClinicalNote,
  cloudUpsertInvoice,
  cloudUpsertPatient,
  cloudUpsertSlotBlock,
  fetchAllClinicCloudData,
  fetchDeskSettingsFromCloud,
  fetchPublicClinicCmsFromCloud,
  hydrateServerDeskStore,
  mergeClinicCmsPreferNewest,
  mergeDeskSnapshots,
  parseImportedBackupJson,
  pushMissingRecordsToCloud,
  readLocalCmsBackup,
  readLocalDeskBackup,
  recordDeletedIds,
  recoverLegacyFromOnlineFirestore,
  saveClinicCmsToCloud,
  subscribeClinicOperationalCloud,
  writeLocalCmsBackup,
  writeLocalDeskBackup,
} from '../lib/clinicFirestoreSync';
import {
  buildUpiPaymentUri,
  downloadUpiQrStandeePng,
  generateUpiQrDataUrl,
  resolveUpiQrConfig,
} from '../lib/upiPayment';
import {
  DeskBookingRecord,
  DeskSlotBlock,
  DeskStoreSnapshot,
  InvoiceLineItem,
  PatientInvoiceRecord,
  PaymentMethod,
  QueueStatus,
  RegisteredPatient,
} from '../types/clinicDesk';

interface ClinicDeskPortalProps {
  cms: ClinicCmsConfig;
  onCmsUpdated?: (cms: ClinicCmsConfig) => void;
  onSwitchPortal?: (target: 'public' | 'clinic' | 'admin') => void;
}

type DeskTab =
  | 'online'
  | 'queue'
  | 'finalized'
  | 'patients'
  | 'existing_patients'
  | 'notifications'
  | 'assessment'
  | 'clinical'
  | 'final_summary'
  | 'certificates_id'
  | 'ai_copilot'
  | 'slots'
  | 'billing'
  | 'claims'
  | 'analytics'
  | 'reports';

interface OnlineSlotLock {
  appointmentDate: string;
  slotKey: string;
  lockType: 'booked' | 'blocked';
}

function getClinicDates(daysCount = 14): { iso: string; dayLabel: string; dateLabel: string }[] {
  const results: { iso: string; dayLabel: string; dateLabel: string }[] = [];
  const cursor = new Date();
  while (results.length < daysCount) {
    if (cursor.getDay() !== 0) {
      const yyyy = cursor.getFullYear();
      const mm = String(cursor.getMonth() + 1).padStart(2, '0');
      const dd = String(cursor.getDate()).padStart(2, '0');
      results.push({
        iso: `${yyyy}-${mm}-${dd}`,
        dayLabel: cursor.toLocaleDateString('en-US', { weekday: 'short' }),
        dateLabel: cursor.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      });
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return results;
}

function todayIso(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function calculateAgeFromDob(dob: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
  const birth = new Date(`${dob}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  if (birth.getTime() > today.getTime()) return null;
  let age = today.getFullYear() - birth.getFullYear();
  const mDiff = today.getMonth() - birth.getMonth();
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < birth.getDate())) {
    age -= 1;
  }
  if (age < 0 || age > 115) return null;
  return Math.max(1, age);
}

function formatMoney(currency: string, val: number): string {
  const num = Number(val) || 0;
  return `${currency}${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

const QUEUE_LABELS: Record<QueueStatus, { label: string; style: string }> = {
  waiting: { label: 'Waiting', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  checked_in: { label: 'Checked In', style: 'bg-[#F3EEFC] text-[#5B21B6] border-[#E5DDF5]' },
  in_session: { label: 'In Therapy', style: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  completed: { label: 'Completed', style: 'bg-slate-100 text-slate-700 border-slate-200' },
  cancelled: { label: 'Cancelled', style: 'bg-red-50 text-red-700 border-red-200' },
};

export function ClinicDeskPortal({ cms, onCmsUpdated, onSwitchPortal }: ClinicDeskPortalProps) {
  const device = useDeviceProfile();
  const { user, authReady, isAdmin, signInWithGoogle } = useFirebase();
  const deskCfg = cms.deskPortal;
  const currency = deskCfg?.currencySymbol || '₹';

  // Auth & Boot State (Bearer token held in React memory only)
  const [deskToken, setDeskToken] = useState<string | null>(null);
  const [staffName, setStaffName] = useState<string>('Reception Desk');
  const [authStatusLoading, setAuthStatusLoading] = useState<boolean>(true);
  const [deskConfigured, setDeskConfigured] = useState<boolean>(true);
  const [deskPortalEnabled, setDeskPortalEnabled] = useState<boolean>(
    deskCfg?.enabled !== false
  );
  const [usernameInput, setUsernameInput] = useState<string>('Reception Desk');
  const [passcodeInput, setPasscodeInput] = useState<string>('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState<string>('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState<boolean>(false);
  const [manualLoggedOut, setManualLoggedOut] = useState<boolean>(false);
  const [googleLoginBusy, setGoogleLoginBusy] = useState<boolean>(false);
  const [logoError, setLogoError] = useState<boolean>(false);

  // Store & Loading State
  const [snapshot, setSnapshotState] = useState<DeskStoreSnapshot>({
    patients: [],
    bookings: [],
    slotBlocks: [],
    invoices: [],
    clinicalNotes: [],
    expenses: [],
    initialAssessments: [],
    claimBills: [],
  });
  const mutationEpochRef = useRef<number>(0);
  const setSnapshot: typeof setSnapshotState = useCallback((updater) => {
    mutationEpochRef.current += 1;
    setSnapshotState(updater);
  }, []);
  const [onlineSlotLocks, setOnlineSlotLocks] = useState<OnlineSlotLock[]>([]);
  const [onlineAppointments, setOnlineAppointments] = useState<AppointmentRecord[]>([]);
  const [loadingStore, setLoadingStore] = useState<boolean>(false);
  const [cloudSyncBusy, setCloudSyncBusy] = useState<boolean>(false);
  const [lastRecoveredCount, setLastRecoveredCount] = useState<number>(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [autoRefreshSeconds, setAutoRefreshSeconds] = useState<0 | 30 | 60>(0);
  const [actionToast, setActionToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [copiedUid, setCopiedUid] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<DeskTab>('queue');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [printMode, setPrintMode] = useState<'none' | 'shift' | 'receipt'>('none');
  const [selectedClinicalPatientId, setSelectedClinicalPatientId] = useState<string>('');
  const [selectedFinalSummaryPatientId, setSelectedFinalSummaryPatientId] = useState<string>('');
  const [selectedCertPatientId, setSelectedCertPatientId] = useState<string>('');
  const [selectedAssessmentPatientId, setSelectedAssessmentPatientId] = useState<string>('');
  const [aiCopilotPatientId, setAiCopilotPatientId] = useState<string>('');
  const [prefillClaimSeed, setPrefillClaimSeed] = useState<ClaimPrefillSeed>(null);
  const [qrScanInput, setQrScanInput] = useState<string>('');
  const [notifReadIds, setNotifReadIds] = useState<Set<string>>(() => loadReadNotificationIds());
  const [notifDropdownOpen, setNotifDropdownOpen] = useState<boolean>(false);
  const [lastRegisteredPatient, setLastRegisteredPatient] = useState<RegisteredPatient | null>(null);
  const [aiIntakeText, setAiIntakeText] = useState<string>('');
  const [aiIntakeBusy, setAiIntakeBusy] = useState<boolean>(false);
  const [aiIntakeListening, setAiIntakeListening] = useState<boolean>(false);
  const aiIntakeStopRef = useRef<(() => void) | null>(null);

  // Patient Registration, Edit, Full 360 Details, Last Treatment History & Delete State
  const [globalPatientLookup, setGlobalPatientLookup] = useState<string>('');
  const [patientSearch, setPatientSearch] = useState<string>('');
  const [patientGenderFilter, setPatientGenderFilter] = useState<'all' | 'Female' | 'Male' | 'Other'>('all');
  const [patientServiceFilter, setPatientServiceFilter] = useState<string>('all');
  const [patientProtocolFilter, setPatientProtocolFilter] = useState<'all' | 'post_fracture' | 'standard'>('all');
  const [patientHistoryFilter, setPatientHistoryFilter] = useState<'all' | 'returning' | 'new'>('all');
  const [patientPackageFilter, setPatientPackageFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [patientSortOrder, setPatientSortOrder] = useState<'newest' | 'oldest' | 'name' | 'visits'>('newest');
  const [showPatientFilters, setShowPatientFilters] = useState<boolean>(true);
  const [showNewPatientForm, setShowNewPatientForm] = useState<boolean>(true);
  const [viewingPatient, setViewingPatient] = useState<RegisteredPatient | null>(null);
  const [historyPatient, setHistoryPatient] = useState<RegisteredPatient | null>(null);
  const [editingPatient, setEditingPatient] = useState<RegisteredPatient | null>(null);
  const [confirmDeletePatient, setConfirmDeletePatient] = useState<RegisteredPatient | null>(null);
  const [selectedPatientIds, setSelectedPatientIds] = useState<string[]>([]);
  const [cascadeDeletePatient, setCascadeDeletePatient] = useState<boolean>(true);
  const [bulkDeletePatientsMode, setBulkDeletePatientsMode] = useState<'selected' | 'all' | null>(
    null
  );
  const [deletingPatientsBusy, setDeletingPatientsBusy] = useState<boolean>(false);
  const [quickHistoryPatientId, setQuickHistoryPatientId] = useState<string>('');
  const [showCustomDisciplineForm, setShowCustomDisciplineForm] = useState<
    'intake' | 'edit' | null
  >(null);
  const [customDisciplineName, setCustomDisciplineName] = useState<string>('');
  const [customDisciplineCategory, setCustomDisciplineCategory] = useState<
    'spine' | 'limbs' | 'fracture'
  >('limbs');
  const [customDisciplinePublic, setCustomDisciplinePublic] = useState<boolean>(false);
  const [savingCustomDiscipline, setSavingCustomDiscipline] = useState<boolean>(false);
  const [patientForm, setPatientForm] = useState({
    fullName: '',
    registrationDate: todayIso(),
    dateOfBirth: '',
    age: '34',
    gender: 'Female' as 'Female' | 'Male' | 'Other',
    phone: '',
    email: '',
    address: '',
    referredBy: '',
    primaryCondition: '',
    serviceId: cms.services[0]?.id || 'neck-pain',
    painScore: 6,
    isPostFracture: false,
    medicalFlags: '',
    notes: '',
    packageName: 'Single Evaluation',
    totalSessions: 1,
  });

  // Slot & Walk-In Booking State (+ Edit / Delete)
  const clinicDates = useMemo(() => getClinicDates(14), []);
  const [slotDate, setSlotDate] = useState<string>(clinicDates[0]?.iso || todayIso());
  const [selectedWalkInSlotKey, setSelectedWalkInSlotKey] = useState<string>('');
  const [useCustomWalkInSlot, setUseCustomWalkInSlot] = useState<boolean>(false);
  const [customSlotTime, setCustomSlotTime] = useState<string>('10:15');
  const [customSlotNote, setCustomSlotNote] = useState<string>('');
  const [blockReason, setBlockReason] = useState<string>('Reserved for Doctor Review');
  const [editingSlotBlock, setEditingSlotBlock] = useState<DeskSlotBlock | null>(null);
  const [editingBooking, setEditingBooking] = useState<DeskBookingRecord | null>(null);
  const [confirmDeleteBooking, setConfirmDeleteBooking] = useState<DeskBookingRecord | null>(null);
  const [walkInForm, setWalkInForm] = useState({
    patientId: '',
    patientName: '',
    patientPhone: '',
    serviceId: cms.services[0]?.id || 'neck-pain',
    visitType: 'Walk-In' as DeskBookingRecord['visitType'],
    painScore: 5,
    isPostFracture: false,
    notes: '',
  });
  const [activePassModal, setActivePassModal] = useState<AppointmentPassData | null>(null);

  // Billing & Patient Amount State (Advanced & Dynamic)
  const [invoiceSearch, setInvoiceSearch] = useState<string>('');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<
    'all' | 'paid' | 'partial' | 'unpaid' | 'void'
  >('all');
  const [billPatientSearch, setBillPatientSearch] = useState<string>('');
  const [billForm, setBillForm] = useState({
    patientId: '',
    patientCode: 'WALK-IN',
    patientName: '',
    patientPhone: '',
    serviceId: cms.services[0]?.id || 'neck-pain',
    packageType: 'Single Session' as PatientInvoiceRecord['packageType'],
    visitDate: todayIso(),
    dueDate: '',
    referringDoctor: '',
    discountMode: 'percent' as 'percent' | 'amount',
    discountValue: 0,
    taxPercent: Math.min(30, Math.max(0, Number(deskCfg?.taxPercent) || 0)),
    amountPaidNow: 0,
    paymentMethod: 'Cash' as PaymentMethod,
    initialReference: 'Counter Receipt',
    notes: '',
  });
  const [billItems, setBillItems] = useState<InvoiceLineItem[]>([]);
  const [upiQrUrl, setUpiQrUrl] = useState<string>('');
  const [settleUpiQrUrl, setSettleUpiQrUrl] = useState<string>('');
  const [receiptUpiQrUrl, setReceiptUpiQrUrl] = useState<string>('');
  const [copiedUpiId, setCopiedUpiId] = useState<boolean>(false);
  const [upiScanModal, setUpiScanModal] = useState<{
    qrUrl: string;
    amount: number;
    patientName: string;
    reference: string;
  } | null>(null);
  const [receiptModalInvoice, setReceiptModalInvoice] =
    useState<PatientInvoiceRecord | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<PatientInvoiceRecord | null>(null);
  const [confirmDeleteInvoice, setConfirmDeleteInvoice] =
    useState<PatientInvoiceRecord | null>(null);
  const [settleModalInvoice, setSettleModalInvoice] =
    useState<PatientInvoiceRecord | null>(null);
  const [settleAmount, setSettleAmount] = useState<string>('');
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('UPI');
  const [settleReference, setSettleReference] = useState<string>('Balance Settlement');
  const [waReviewModalInvoice, setWaReviewModalInvoice] =
    useState<PatientInvoiceRecord | null>(null);
  const [waSentMap, setWaSentMap] = useState<Record<string, string>>(() =>
    readWhatsAppSentMap()
  );

  const waReviewConfig = useMemo(
    () => resolveWhatsAppBillReviewConfig(cms.features.whatsappBillReview),
    [cms.features.whatsappBillReview]
  );

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setActionToast({ type, text });
    window.setTimeout(() => {
      setActionToast((prev) => (prev?.text === text ? null : prev));
    }, 3800);
  }, []);

  // Keep enabled status synced with CMS
  useEffect(() => {
    setDeskPortalEnabled(cms.deskPortal?.enabled !== false);
  }, [cms.deskPortal?.enabled]);

  // Check desk auth status
  const checkAuthStatus = useCallback(async () => {
    setAuthStatusLoading(true);
    try {
      const res = await fetch('/api/desk/auth-status');
      if (res.ok) {
        const data = (await res.json()) as {
          enabled: boolean;
          configured: boolean;
          defaultUsernameHint?: string;
        };
        setDeskPortalEnabled(data.enabled);
        setDeskConfigured(data.configured);
        if (data.defaultUsernameHint) {
          setUsernameInput(data.defaultUsernameHint);
        }
      }
    } catch {
      // Ignore transient load error
    } finally {
      setAuthStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkAuthStatus();
  }, [checkAuthStatus]);

  // Listen to PII-free online Firestore slotLocks only after staff login (saves reads on login screen)
  useEffect(() => {
    if (!deskToken) return undefined;
    try {
      const q = query(
        collection(db, 'slotLocks'),
        where('lockType', 'in', ['booked', 'blocked']),
        limit(150)
      );
      const unsub = onSnapshot(
        q,
        (snap) => {
          const list: OnlineSlotLock[] = snap.docs.map((d) => {
            const data = d.data() as {
              appointmentDate?: string;
              slotKey?: string;
              lockType?: 'booked' | 'blocked';
            };
            return {
              appointmentDate: data.appointmentDate || '',
              slotKey: data.slotKey || '',
              lockType: data.lockType === 'blocked' ? 'blocked' : 'booked',
            };
          });
          setOnlineSlotLocks(list);
        },
        () => {
          // Silently ignore if Firestore unavailable
        }
      );
      return () => unsub();
    } catch {
      return undefined;
    }
  }, [deskToken]);

  const userUid = user?.uid || '';

  // Listen to live Firestore online user bookings when clinic staff & Google specialist auth are active
  useEffect(() => {
    if (!deskToken || !authReady || !userUid || !isAdmin) {
      setOnlineAppointments([]);
      return;
    }
    const q = query(collection(db, 'appointments'), limit(200));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: AppointmentRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AppointmentRecord, 'id'>),
        }));
        list.sort(
          (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
        );
        setOnlineAppointments(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'appointments')
    );
    return () => unsub();
  }, [deskToken, authReady, userUid, isAdmin]);

  // Refs keep loadSnapshot identity completely stable even when CMS updates
  const cmsRef = useRef(cms);
  cmsRef.current = cms;
  const onCmsUpdatedRef = useRef(onCmsUpdated);
  onCmsUpdatedRef.current = onCmsUpdated;
  const isAdminRef = useRef(isAdmin);
  isAdminRef.current = isAdmin;
  const syncInFlightRef = useRef<Promise<void> | null>(null);
  const initialSyncedTokenRef = useRef<string>('');
  const cloudSyncedKeyRef = useRef<string>('');

  const loadSnapshot = useCallback(
    async (
      token: string,
      options?: { silent?: boolean; showToast?: boolean }
    ) => {
      if (syncInFlightRef.current) {
        return syncInFlightRef.current;
      }
      const silent = options?.silent ?? false;
      const showToast = options?.showToast ?? false;

      const task = (async () => {
        const startEpoch = mutationEpochRef.current;
        if (!silent) {
          setLoadingStore(true);
        }
        setCloudSyncBusy(true);
        try {
          const shouldFetchCms = showToast || !silent;
          const [snapshotRes, cmsRes, authRes, cloudPublicCms] = await Promise.all([
            fetch('/api/desk/snapshot', {
              headers: { Authorization: `Bearer ${token}` },
            }),
            shouldFetchCms ? fetch('/api/clinic-content').catch(() => null) : Promise.resolve(null),
            showToast ? fetch('/api/desk/auth-status').catch(() => null) : Promise.resolve(null),
            showToast ? fetchPublicClinicCmsFromCloud().catch(() => null) : Promise.resolve(null),
          ]);

          if (snapshotRes.status === 401) {
            setDeskToken(null);
            notify('err', 'Clinic desk session expired. Please sign in again.');
            return;
          }

          const serverCms =
            cmsRes && cmsRes.ok ? ((await cmsRes.json()) as ClinicCmsConfig | null) : null;
          const localCms = readLocalCmsBackup();
          const currentCms = cmsRef.current;
          const adminActive = isAdminRef.current;
          const cloudConnected = canSyncWithFirestore(adminActive);
          const cloudDeskSettings =
            showToast && cloudConnected
              ? await fetchDeskSettingsFromCloud().catch(() => null)
              : null;
          const cloudCmsMerged = cloudPublicCms
            ? ({
                ...cloudPublicCms,
                ...(cloudDeskSettings ? { deskPortal: cloudDeskSettings } : {}),
              } as Partial<ClinicCmsConfig>)
            : null;

          const mergedCms = shouldFetchCms
            ? mergeClinicCmsPreferNewest(
                currentCms,
                localCms,
                serverCms,
                cloudCmsMerged
              )
            : currentCms;
          if (shouldFetchCms) {
            writeLocalCmsBackup(mergedCms);
            if (onCmsUpdatedRef.current && !areClinicCmsConfigsEqual(currentCms, mergedCms)) {
              onCmsUpdatedRef.current(mergedCms);
            }
          }

          if (authRes && authRes.ok) {
            const authData = (await authRes.json()) as {
              enabled: boolean;
              configured: boolean;
            };
            setDeskPortalEnabled(authData.enabled);
            setDeskConfigured(authData.configured);
          }

          const serverSnap = snapshotRes.ok
            ? ((await snapshotRes.json()) as DeskStoreSnapshot)
            : null;
          const localDesk = readLocalDeskBackup();
          let finalSnap = mergeDeskSnapshots(serverSnap, localDesk);
          let recoveredCount = 0;

          if (cloudConnected && (!silent || showToast)) {
            try {
              const cloudRes = await fetchAllClinicCloudData();
              finalSnap = mergeDeskSnapshots(cloudRes.snapshot, finalSnap);
              const rec = recoverLegacyFromOnlineFirestore(
                finalSnap,
                cloudRes.appointments,
                cloudRes.slotLocks,
                mergedCms.services
              );
              finalSnap = rec.recoveredSnapshot;
              recoveredCount =
                rec.recoveredPatientsCount + rec.recoveredBookingsCount + rec.recoveredBlocksCount;

              await pushMissingRecordsToCloud(finalSnap, cloudRes.snapshot);
            } catch {
              // keep local + server merged if cloud transiently fails
            }
          }

          // If a user mutation happened while sync was in-flight, do not overwrite their newer local state
          if (mutationEpochRef.current === startEpoch) {
            const hydrated = (await hydrateServerDeskStore(token, finalSnap)) || finalSnap;
            if (mutationEpochRef.current === startEpoch) {
              writeLocalDeskBackup(hydrated);
              setSnapshotState(hydrated);
              setLastRecoveredCount(recoveredCount);
              setLastSyncedAt(new Date());
            }

            if (showToast) {
              notify(
                'ok',
                recoveredCount > 0
                  ? `Synced & recovered ${recoveredCount} old record(s)! Total: ${hydrated.patients.length} patients, ${hydrated.bookings.length} bookings.`
                  : `Synced ${hydrated.patients.length} patients, ${hydrated.bookings.length} bookings & ${hydrated.invoices.length} invoices.`
              );
            }
          }
        } catch {
          if (mutationEpochRef.current === startEpoch) {
            const localDesk = readLocalDeskBackup();
            if (localDesk) {
              setSnapshotState(localDesk);
            } else if (!silent) {
              notify('err', 'Unable to sync clinic desk records.');
            }
          }
        } finally {
          syncInFlightRef.current = null;
          setCloudSyncBusy(false);
          if (!silent) {
            setLoadingStore(false);
          }
        }
      })();

      syncInFlightRef.current = task;
      return task;
    },
    [notify]
  );

  // Sync ONCE on clinic sign-in and ONCE silently if Google Admin auth unlocks Firestore
  useEffect(() => {
    if (!deskToken) {
      initialSyncedTokenRef.current = '';
      cloudSyncedKeyRef.current = '';
      return;
    }

    const cloudKey = authReady && userUid && isAdmin ? `${deskToken}|${userUid}` : '';
    if (initialSyncedTokenRef.current !== deskToken) {
      initialSyncedTokenRef.current = deskToken;
      if (cloudKey) {
        cloudSyncedKeyRef.current = cloudKey;
      }
      void loadSnapshot(deskToken);
      return;
    }

    if (cloudKey && cloudSyncedKeyRef.current !== cloudKey) {
      cloudSyncedKeyRef.current = cloudKey;
      void loadSnapshot(deskToken, { silent: true });
    }
  }, [deskToken, authReady, userUid, isAdmin, loadSnapshot]);

  // Real-time multi-device operational sync across computers & browsers once initial sync settles
  useEffect(() => {
    if (!deskToken || !authReady || !userUid || !isAdmin) return;
    let ready = false;
    const readyTimer = window.setTimeout(() => {
      ready = true;
    }, 1800);

    const unsub = subscribeClinicOperationalCloud((patch) => {
      setSnapshotState((prev) => {
        const next: DeskStoreSnapshot = {
          ...prev,
          ...patch,
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (ready) {
        setLastSyncedAt(new Date());
      }
    });

    return () => {
      window.clearTimeout(readyTimer);
      unsub();
    };
  }, [deskToken, authReady, userUid, isAdmin]);

  useEffect(() => {
    if (!deskToken || autoRefreshSeconds <= 0) return;
    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        void loadSnapshot(deskToken, { silent: true });
      }
    }, autoRefreshSeconds * 1000);
    return () => window.clearInterval(intervalId);
  }, [deskToken, autoRefreshSeconds, loadSnapshot]);

  const handleImportDeskBackupJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !deskToken) return;
    setCloudSyncBusy(true);
    try {
      const text = await file.text();
      const imported = parseImportedBackupJson(text);
      const localDesk = readLocalDeskBackup();
      const cloudRes = canSyncWithFirestore(isAdmin)
        ? await fetchAllClinicCloudData().catch(() => null)
        : null;
      const merged = mergeDeskSnapshots(snapshot, localDesk, cloudRes?.snapshot, imported);
      if (canSyncWithFirestore(isAdmin)) {
        await pushMissingRecordsToCloud(
          merged,
          cloudRes?.snapshot || {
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
          }
        );
      }
      const hydrated = (await hydrateServerDeskStore(deskToken, merged)) || merged;
      writeLocalDeskBackup(hydrated);
      setSnapshot(hydrated);
      setLastSyncedAt(new Date());
      notify(
        'ok',
        `Imported & permanently saved ${imported.patients.length} patient(s), ${imported.bookings.length} booking(s), and ${imported.invoices.length} invoice(s).`
      );
    } catch {
      notify('err', 'Could not read JSON backup file. Please upload a valid Clinic JSON export.');
    } finally {
      setCloudSyncBusy(false);
    }
  };

  const handleDownloadDeskBackupJson = () => {
    const payload = buildFullClinicBackupPayload(cms, snapshot);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kamatchi-nalam-desk-backup-${todayIso()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify(
      'ok',
      `Downloaded backup (${snapshot.patients.length} patients, ${snapshot.bookings.length} bookings, ${snapshot.invoices.length} invoices).`
    );
  };

  // Resolve fee item for a service + package type from Admin CMS
  const computeRecommendedItems = useCallback(
    (
      serviceId: string,
      packageType: PatientInvoiceRecord['packageType']
    ): InvoiceLineItem[] => {
      const svc = cms.services.find((s) => s.id === serviceId) || cms.services[0];
      const svcTitle = svc?.title.en || 'Orthopedic Physiotherapy';
      const feeCfg: ServiceFeeItem | undefined = deskCfg?.serviceFees?.find(
        (f) => f.serviceId === serviceId
      );
      const single = feeCfg?.singleSessionFee ?? 600;
      const fivePack = feeCfg?.fiveSessionPackageFee ?? 2750;
      const tenPack = feeCfg?.tenSessionPackageFee ?? 5000;
      const consult = deskCfg?.consultationFee ?? 400;
      const homeSurcharge = deskCfg?.homeVisitSurcharge ?? 350;

      if (packageType === 'Assessment Only') {
        return [
          {
            description: `Orthopedic Initial Assessment (${svcTitle})`,
            qty: 1,
            unitPrice: consult,
            total: consult,
          },
        ];
      }
      if (packageType === '5-Session Pack') {
        return [
          {
            description: `${svcTitle} — 5-Session Therapy Package`,
            qty: 1,
            unitPrice: fivePack,
            total: fivePack,
          },
        ];
      }
      if (packageType === '10-Session Pack') {
        return [
          {
            description: `${svcTitle} — 10-Session Complete Rehab Package`,
            qty: 1,
            unitPrice: tenPack,
            total: tenPack,
          },
        ];
      }
      if (packageType === 'Home Visit') {
        return [
          {
            description: `${svcTitle} — Session`,
            qty: 1,
            unitPrice: single,
            total: single,
          },
          {
            description: 'Physiotherapist Home-Visit Conveyance & Setup Fee',
            qty: 1,
            unitPrice: homeSurcharge,
            total: homeSurcharge,
          },
        ];
      }
      if (packageType === 'Custom Plan') {
        return [
          {
            description: `${svcTitle} — Custom Physiotherapy Plan`,
            qty: 1,
            unitPrice: single,
            total: single,
          },
        ];
      }
      return [
        {
          description: `${svcTitle} — 1-on-1 Session (45 Min)`,
          qty: 1,
          unitPrice: single,
          total: single,
        },
      ];
    },
    [cms.services, deskCfg]
  );

  const computeRecommendedItemsRef = useRef(computeRecommendedItems);
  computeRecommendedItemsRef.current = computeRecommendedItems;

  // Initialize default line items only when user changes service/package
  useEffect(() => {
    const items = computeRecommendedItemsRef.current(billForm.serviceId, billForm.packageType);
    setBillItems(items);
  }, [billForm.serviceId, billForm.packageType]);

  // Sync default tax percent from CMS when desk config updates
  useEffect(() => {
    setBillForm((prev) => ({
      ...prev,
      taxPercent: Math.min(30, Math.max(0, Number(deskCfg?.taxPercent) || 0)),
    }));
  }, [deskCfg?.taxPercent]);

  // Quick-add procedures from Admin Billing Catalog
  const billingProcedures = useMemo(() => {
    const list = deskCfg?.billingProcedures;
    return Array.isArray(list) && list.length > 0
      ? list
      : DEFAULT_CMS_CONFIG.deskPortal.billingProcedures || [];
  }, [deskCfg?.billingProcedures]);

  // Filtered patients for billing search picker & existing pending dues for active patient
  const filteredBillPatients = useMemo(() => {
    const q = billPatientSearch.trim().toLowerCase();
    if (!q) return snapshot.patients;
    return snapshot.patients.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.patientCode.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q)
    );
  }, [snapshot.patients, billPatientSearch]);

  const selectedBillPatientDues = useMemo(() => {
    if (!billForm.patientId) return { count: 0, totalDue: 0, openInvoices: [] as PatientInvoiceRecord[] };
    const openInvoices = snapshot.invoices.filter(
      (i) =>
        i.patientId === billForm.patientId &&
        i.paymentStatus !== 'void' &&
        i.balanceDue > 0
    );
    return {
      count: openInvoices.length,
      totalDue: openInvoices.reduce((s, i) => s + i.balanceDue, 0),
      openInvoices,
    };
  }, [snapshot.invoices, billForm.patientId]);

  // Live Billing Totals (supports % or flat amount discount + dynamic tax%)
  const billSummary = useMemo(() => {
    const subtotal =
      Math.round(billItems.reduce((sum, item) => sum + item.qty * item.unitPrice, 0) * 100) /
      100;
    const maxPct = deskCfg?.allowDeskDiscounts
      ? Math.max(0, deskCfg.maxDiscountPercent || 0)
      : 0;
    const maxDiscountAmt = Math.round(((subtotal * maxPct) / 100) * 100) / 100;
    const rawVal = Math.max(0, Number(billForm.discountValue) || 0);
    const desiredDiscount =
      billForm.discountMode === 'amount'
        ? rawVal
        : Math.round(((subtotal * rawVal) / 100) * 100) / 100;
    const discountAmount = Math.min(subtotal, maxDiscountAmt, desiredDiscount);
    const effectivePct =
      subtotal > 0 ? Math.round(((discountAmount / subtotal) * 100) * 100) / 100 : 0;
    const taxable = Math.max(0, subtotal - discountAmount);
    const taxPct = Math.min(30, Math.max(0, Number(billForm.taxPercent) || 0));
    const taxAmount = Math.round(((taxable * taxPct) / 100) * 100) / 100;
    const totalAmount = Math.round((taxable + taxAmount) * 100) / 100;
    return {
      subtotal,
      maxPct,
      maxDiscountAmt,
      effectivePct,
      discountAmount,
      taxPct,
      taxAmount,
      totalAmount,
    };
  }, [billItems, billForm.discountMode, billForm.discountValue, billForm.taxPercent, deskCfg]);

  // Keep default paid amount synced to full bill total when items/discount/tax change
  useEffect(() => {
    setBillForm((prev) => ({
      ...prev,
      amountPaidNow: billSummary.totalAmount,
    }));
  }, [billSummary.totalAmount]);

  const upiConfig = useMemo(
    () => resolveUpiQrConfig(deskCfg, cms.clinicProfile.brandName.en),
    [deskCfg, cms.clinicProfile.brandName.en]
  );

  const hasUpiReady =
    upiConfig.enabled &&
    (Boolean(upiConfig.upiId.trim()) ||
      (upiConfig.qrMode === 'custom_uploaded' && Boolean(upiConfig.customQrDataUrl)));

  const billPayableUpiAmount = Math.max(
    0,
    Number(billForm.amountPaidNow) > 0 ? Number(billForm.amountPaidNow) : billSummary.totalAmount
  );

  // Auto-generate UPI QR when paymentMethod is UPI in Bill Form
  useEffect(() => {
    if (billForm.paymentMethod !== 'UPI' || !upiConfig.enabled || !upiConfig.showOnBillForm) {
      setUpiQrUrl('');
      return;
    }
    if (upiConfig.qrMode === 'custom_uploaded' && upiConfig.customQrDataUrl) {
      setUpiQrUrl(upiConfig.customQrDataUrl);
      return;
    }
    if (!upiConfig.upiId.trim()) {
      setUpiQrUrl('');
      return;
    }
    const uri = buildUpiPaymentUri({
      upiId: upiConfig.upiId,
      merchantName: upiConfig.merchantName,
      merchantCode: upiConfig.merchantCode,
      amount: billPayableUpiAmount,
      includeAmount: upiConfig.qrMode === 'dynamic_amount',
      transactionNote: upiConfig.transactionNote,
      referenceLabel: billForm.patientName || 'Patient',
    });
    let active = true;
    generateUpiQrDataUrl(uri, 260)
      .then((url) => {
        if (active) setUpiQrUrl(url);
      })
      .catch(() => {
        if (active) setUpiQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [
    billForm.paymentMethod,
    billPayableUpiAmount,
    billForm.patientName,
    upiConfig.enabled,
    upiConfig.showOnBillForm,
    upiConfig.qrMode,
    upiConfig.customQrDataUrl,
    upiConfig.upiId,
    upiConfig.merchantName,
    upiConfig.merchantCode,
    upiConfig.transactionNote,
  ]);

  // Auto-generate UPI QR when Collect Balance Modal uses UPI
  useEffect(() => {
    if (
      !settleModalInvoice ||
      settleMethod !== 'UPI' ||
      !upiConfig.enabled ||
      !upiConfig.showOnBalanceModal
    ) {
      setSettleUpiQrUrl('');
      return;
    }
    if (upiConfig.qrMode === 'custom_uploaded' && upiConfig.customQrDataUrl) {
      setSettleUpiQrUrl(upiConfig.customQrDataUrl);
      return;
    }
    if (!upiConfig.upiId.trim()) {
      setSettleUpiQrUrl('');
      return;
    }
    const amt = Math.max(0, Number(settleAmount) || settleModalInvoice.balanceDue);
    const uri = buildUpiPaymentUri({
      upiId: upiConfig.upiId,
      merchantName: upiConfig.merchantName,
      merchantCode: upiConfig.merchantCode,
      amount: amt,
      includeAmount: upiConfig.qrMode === 'dynamic_amount',
      transactionNote: upiConfig.transactionNote,
      referenceLabel: `${settleModalInvoice.invoiceNumber} ${settleModalInvoice.patientName}`,
    });
    let active = true;
    generateUpiQrDataUrl(uri, 240)
      .then((url) => {
        if (active) setSettleUpiQrUrl(url);
      })
      .catch(() => {
        if (active) setSettleUpiQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [settleModalInvoice, settleMethod, settleAmount, upiConfig]);

  // Auto-generate UPI QR on Receipt / Invoice Modal when enabled & applicable
  useEffect(() => {
    if (
      !receiptModalInvoice ||
      !upiConfig.enabled ||
      !upiConfig.showOnReceipt ||
      receiptModalInvoice.paymentStatus === 'void'
    ) {
      setReceiptUpiQrUrl('');
      return;
    }
    const shouldShowForReceipt =
      receiptModalInvoice.balanceDue > 0 || receiptModalInvoice.paymentMethod === 'UPI';
    if (!shouldShowForReceipt) {
      setReceiptUpiQrUrl('');
      return;
    }
    if (upiConfig.qrMode === 'custom_uploaded' && upiConfig.customQrDataUrl) {
      setReceiptUpiQrUrl(upiConfig.customQrDataUrl);
      return;
    }
    if (!upiConfig.upiId.trim()) {
      setReceiptUpiQrUrl('');
      return;
    }
    const amt =
      receiptModalInvoice.balanceDue > 0
        ? receiptModalInvoice.balanceDue
        : receiptModalInvoice.totalAmount;
    const uri = buildUpiPaymentUri({
      upiId: upiConfig.upiId,
      merchantName: upiConfig.merchantName,
      merchantCode: upiConfig.merchantCode,
      amount: amt,
      includeAmount: upiConfig.qrMode === 'dynamic_amount',
      transactionNote: upiConfig.transactionNote,
      referenceLabel: receiptModalInvoice.invoiceNumber,
    });
    let active = true;
    generateUpiQrDataUrl(uri, 220)
      .then((url) => {
        if (active) setReceiptUpiQrUrl(url);
      })
      .catch(() => {
        if (active) setReceiptUpiQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [receiptModalInvoice, upiConfig]);

  // Auth Handler
  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (!deskConfigured && passcodeInput !== confirmPasscodeInput) {
      setAuthError('Passcodes do not match.');
      return;
    }
    if (passcodeInput.length < 6) {
      setAuthError('Front-desk passcode must be at least 6 characters.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const endpoint = deskConfigured ? '/api/desk/login' : '/api/desk/bootstrap';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: usernameInput.trim(),
          password: passcodeInput,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setManualLoggedOut(false);
      setDeskToken(data.token);
      setStaffName(data.username || usernameInput.trim());
      setPasscodeInput('');
      setConfirmPasscodeInput('');
      setDeskConfigured(true);
    } catch {
      setAuthError('Unable to reach clinic server. Please try again.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleGoogleDeskLogin = async (silentAuto = false) => {
    setAuthError(null);
    setGoogleLoginBusy(true);
    try {
      let currentUser = auth.currentUser;
      if (!currentUser && !silentAuto) {
        currentUser = await signInWithGoogle();
      }
      if (!currentUser) {
        return;
      }
      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/desk/google-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const data = (await res.json()) as {
        token?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        if (!silentAuto) {
          setAuthError(
            data.error ||
              `Account ${currentUser.email || ''} is not authorized for Google Front-Desk sign-in.`
          );
        }
        return;
      }
      setManualLoggedOut(false);
      setDeskToken(data.token);
      setStaffName(data.username || currentUser.displayName || currentUser.email || 'Clinic Desk');
    } catch {
      if (!silentAuto) {
        setAuthError('Unable to complete Google sign-in for Clinic Front-Desk.');
      }
    } finally {
      setGoogleLoginBusy(false);
    }
  };

  // Seamless cross-device & post-publish auto-entry when Google specialist is already signed in
  useEffect(() => {
    if (!deskToken && !manualLoggedOut && deskPortalEnabled && authReady && user && isAdmin) {
      void handleGoogleDeskLogin(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deskToken, manualLoggedOut, deskPortalEnabled, authReady, user, isAdmin]);

  // Register Patient
  const handleRegisterPatient = async (e: FormEvent) => {
    e.preventDefault();
    if (!deskToken) return;
    try {
      const res = await fetch('/api/desk/patients', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          ...patientForm,
          age: Number(patientForm.age) || 35,
        }),
      });
      const data = (await res.json()) as RegisteredPatient & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not register patient.');
        return;
      }
      setSnapshot((prev) => {
        const next = {
          ...prev,
          patients: [data, ...prev.patients],
        };
        writeLocalDeskBackup(next);
        return next;
      });
      setLastRegisteredPatient(data);
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertPatient(data).catch(() => undefined);
        notify('ok', `Registered ${data.fullName} (${data.patientCode}) & synced to cloud.`);
      } else {
        notify(
          'err',
          `Registered ${data.fullName} (${data.patientCode}) locally only. Sign in with Google to sync & keep data safe after Publish.`
        );
      }
      setPatientForm({
        fullName: '',
        registrationDate: todayIso(),
        dateOfBirth: '',
        age: '34',
        gender: 'Female',
        phone: '',
        email: '',
        address: '',
        referredBy: '',
        primaryCondition: '',
        serviceId: cms.services[0]?.id || 'neck-pain',
        painScore: 6,
        isPostFracture: false,
        medicalFlags: '',
        notes: '',
        packageName: 'Single Evaluation',
        totalSessions: 1,
      });
    } catch {
      notify('err', 'Network error saving patient record.');
    }
  };

  // Add Custom Orthopedic Discipline from Patient Registration / Edit Modal
  const handleSaveCustomDiscipline = async (target: 'intake' | 'edit') => {
    if (!deskToken) return;
    const trimmed = customDisciplineName.trim();
    if (trimmed.length < 2) {
      notify('err', 'Please enter a custom orthopedic discipline name (at least 2 characters).');
      return;
    }
    setSavingCustomDiscipline(true);
    try {
      const res = await fetch('/api/desk/disciplines', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          title: trimmed,
          category: customDisciplineCategory,
          showOnPublic: customDisciplinePublic,
        }),
      });
      const data = (await res.json()) as {
        service?: ManagedService;
        cms?: ClinicCmsConfig;
        alreadyExists?: boolean;
        error?: string;
      };
      if (!res.ok || !data.service || !data.cms) {
        notify('err', data.error || 'Could not save custom orthopedic discipline.');
        return;
      }
      writeLocalCmsBackup(data.cms);
      if (onCmsUpdated) {
        onCmsUpdated(data.cms);
      }
      if (canSyncWithFirestore(isAdmin)) {
        void saveClinicCmsToCloud(data.cms, false).catch(() => undefined);
      }
      if (target === 'edit') {
        setEditingPatient((p) => (p ? { ...p, serviceId: data.service!.id } : p));
      } else {
        setPatientForm((p) => ({ ...p, serviceId: data.service!.id }));
      }
      setCustomDisciplineName('');
      setCustomDisciplinePublic(false);
      setShowCustomDisciplineForm(null);
      notify(
        'ok',
        data.alreadyExists
          ? `Selected existing orthopedic discipline "${data.service.title.en}".`
          : `Added custom orthopedic discipline "${data.service.title.en}".`
      );
    } catch {
      notify('err', 'Network error adding custom orthopedic discipline.');
    } finally {
      setSavingCustomDiscipline(false);
    }
  };

  // Save Edited Patient
  const handleSaveEditedPatient = async (e: FormEvent) => {
    e.preventDefault();
    if (!deskToken || !editingPatient) return;
    try {
      const res = await fetch(`/api/desk/patients/${editingPatient.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify(editingPatient),
      });
      const data = (await res.json()) as RegisteredPatient & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Failed to update patient.');
        return;
      }
      setSnapshot((prev) => {
        const next = {
          ...prev,
          patients: prev.patients.map((p) => (p.id === data.id ? data : p)),
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertPatient(data).catch(() => undefined);
      }
      setEditingPatient(null);
      notify('ok', `Updated ${data.fullName}.`);
    } catch {
      notify('err', 'Network error updating patient.');
    }
  };

  // Delete Registered Patient (with optional linked-record cascade cleanup)
  const handleDeletePatient = async () => {
    if (!deskToken || !confirmDeletePatient) return;
    setDeletingPatientsBusy(true);
    mutationEpochRef.current += 1;
    const prevSnapshot = snapshot;
    const deletedName = confirmDeletePatient.fullName;
    const deletedId = confirmDeletePatient.id;
    const deletedCode = confirmDeletePatient.patientCode || '';
    const matchesDeleted = (rec: { patientId?: string; patientCode?: string }) =>
      rec.patientId === deletedId || Boolean(deletedCode && rec.patientCode === deletedCode);

    const linkedBookings = cascadeDeletePatient
      ? prevSnapshot.bookings.filter((x) => x.patientId === deletedId)
      : [];
    const linkedInvoices = cascadeDeletePatient
      ? prevSnapshot.invoices.filter((x) => matchesDeleted(x))
      : [];
    const linkedNotes = cascadeDeletePatient
      ? (prevSnapshot.clinicalNotes || []).filter((x) => matchesDeleted(x))
      : [];
    const linkedAssessments = cascadeDeletePatient
      ? (prevSnapshot.initialAssessments || []).filter((x) => matchesDeleted(x))
      : [];

    try {
      recordDeletedIds('patients', [deletedId]);
      if (cascadeDeletePatient) {
        if (linkedBookings.length > 0) recordDeletedIds('bookings', linkedBookings.map((x) => x.id));
        if (linkedInvoices.length > 0) recordDeletedIds('invoices', linkedInvoices.map((x) => x.id));
        if (linkedNotes.length > 0) recordDeletedIds('clinicalNotes', linkedNotes.map((x) => x.id));
        if (linkedAssessments.length > 0) {
          recordDeletedIds('initialAssessments', linkedAssessments.map((x) => x.id));
        }
      }
      const res = await fetch(
        `/api/desk/patients/${deletedId}?cascade=${cascadeDeletePatient ? 'true' : 'false'}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${deskToken}` },
        }
      );
      if (!res.ok && res.status !== 404) {
        const err = (await res.json()) as { error?: string };
        notify('err', err.error || 'Could not remove patient.');
        return;
      }
      if (canSyncWithFirestore(isAdmin)) {
        const tasks: Promise<void>[] = [cloudDeletePatient(deletedId)];
        if (cascadeDeletePatient) {
          for (const b of linkedBookings) {
            tasks.push(cloudDeleteBooking(b.id, b.appointmentDate, b.slotKey));
          }
          for (const inv of linkedInvoices) {
            tasks.push(cloudDeleteInvoice(inv.id));
          }
          for (const n of linkedNotes) {
            tasks.push(cloudDeleteClinicalNote(n.id));
          }
          for (const ia of linkedAssessments) {
            tasks.push(cloudDeleteAssessment(ia.id));
          }
        }
        await Promise.allSettled(tasks);
      }
      mutationEpochRef.current += 1;
      setSelectedPatientIds((prev) => prev.filter((id) => id !== deletedId));
      setConfirmDeletePatient(null);
      setSnapshot((prev) => {
        const next: DeskStoreSnapshot = {
          ...prev,
          patients: prev.patients.filter((p) => p.id !== deletedId),
          bookings: cascadeDeletePatient
            ? prev.bookings.filter((x) => x.patientId !== deletedId)
            : prev.bookings,
          invoices: cascadeDeletePatient
            ? prev.invoices.filter((x) => !matchesDeleted(x))
            : prev.invoices,
          clinicalNotes: cascadeDeletePatient
            ? (prev.clinicalNotes || []).filter((x) => !matchesDeleted(x))
            : prev.clinicalNotes,
          initialAssessments: cascadeDeletePatient
            ? (prev.initialAssessments || []).filter((x) => !matchesDeleted(x))
            : prev.initialAssessments,
        };
        writeLocalDeskBackup(next);
        return next;
      });
      notify(
        'ok',
        cascadeDeletePatient
          ? `Permanently deleted patient ${deletedName} and all linked clinical/billing records.`
          : `Permanently deleted patient ${deletedName}.`
      );
    } catch {
      notify('err', 'Network error removing patient.');
    } finally {
      setDeletingPatientsBusy(false);
    }
  };

  // Bulk Remove Selected or All Registered Patients
  const handleBulkDeletePatients = async () => {
    if (!deskToken || !bulkDeletePatientsMode) return;
    if (bulkDeletePatientsMode === 'selected' && selectedPatientIds.length === 0) return;
    setDeletingPatientsBusy(true);
    mutationEpochRef.current += 1;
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

    const linkedBookings = cascadeDeletePatient
      ? prevSnapshot.bookings.filter((x) => x.patientId && targetIdSet.has(x.patientId))
      : [];
    const linkedInvoices = cascadeDeletePatient
      ? prevSnapshot.invoices.filter((x) => matchesTarget(x))
      : [];
    const linkedNotes = cascadeDeletePatient
      ? (prevSnapshot.clinicalNotes || []).filter((x) => matchesTarget(x))
      : [];
    const linkedAssessments = cascadeDeletePatient
      ? (prevSnapshot.initialAssessments || []).filter((x) => matchesTarget(x))
      : [];

    try {
      recordDeletedIds('patients', targetIds);
      if (cascadeDeletePatient) {
        if (linkedBookings.length > 0) recordDeletedIds('bookings', linkedBookings.map((x) => x.id));
        if (linkedInvoices.length > 0) recordDeletedIds('invoices', linkedInvoices.map((x) => x.id));
        if (linkedNotes.length > 0) recordDeletedIds('clinicalNotes', linkedNotes.map((x) => x.id));
        if (linkedAssessments.length > 0) {
          recordDeletedIds('initialAssessments', linkedAssessments.map((x) => x.id));
        }
      }
      const res = await fetch('/api/desk/patients/bulk-delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          mode: bulkDeletePatientsMode,
          ids: bulkDeletePatientsMode === 'selected' ? selectedPatientIds : undefined,
          cascade: cascadeDeletePatient,
        }),
      });
      const data = (await res.json()) as { deletedCount?: number; error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not remove registered patients.');
        return;
      }
      if (canSyncWithFirestore(isAdmin)) {
        const tasks: Promise<void>[] = targetIds.map((pid) => cloudDeletePatient(pid));
        if (cascadeDeletePatient) {
          for (const b of linkedBookings) {
            tasks.push(cloudDeleteBooking(b.id, b.appointmentDate, b.slotKey));
          }
          for (const inv of linkedInvoices) {
            tasks.push(cloudDeleteInvoice(inv.id));
          }
          for (const n of linkedNotes) {
            tasks.push(cloudDeleteClinicalNote(n.id));
          }
          for (const ia of linkedAssessments) {
            tasks.push(cloudDeleteAssessment(ia.id));
          }
        }
        await Promise.allSettled(tasks);
      }
      mutationEpochRef.current += 1;
      const removedCount = data.deletedCount ?? targetIds.length;
      const modeLabel = bulkDeletePatientsMode;
      setSelectedPatientIds([]);
      setBulkDeletePatientsMode(null);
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
      notify(
        'ok',
        modeLabel === 'all'
          ? `Removed all ${removedCount} registered patient(s)${
              cascadeDeletePatient ? ' and linked records' : ''
            }.`
          : `Removed ${removedCount} selected patient(s)${
              cascadeDeletePatient ? ' and linked records' : ''
            }.`
      );
    } catch {
      notify('err', 'Network error removing registered patients.');
    } finally {
      setDeletingPatientsBusy(false);
    }
  };

  // Increment / Decrement Package Session Attendance (no artificial cap)
  const handleAdjustSession = async (pt: RegisteredPatient, delta: number) => {
    if (!deskToken) return;
    const nextCompleted = Math.max(0, pt.completedSessions + delta);
    if (nextCompleted === pt.completedSessions) return;
    const nextTotal = Math.max(pt.totalSessions, nextCompleted);
    try {
      const res = await fetch(`/api/desk/patients/${pt.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          completedSessions: nextCompleted,
          totalSessions: nextTotal,
          lastVisitDate: todayIso(),
        }),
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
        notify(
          'ok',
          `${updated.fullName}: ${updated.completedSessions}/${updated.totalSessions} sessions logged.`
        );
      }
    } catch {
      notify('err', 'Could not update session count.');
    }
  };

  // Create Unlimited Session directly from Patient Details (health-situation-based, no limit)
  const handleCreatePatientSession = async (
    pt: RegisteredPatient,
    payload: CreateUnlimitedSessionPayload
  ): Promise<boolean> => {
    if (!deskToken) {
      notify('err', 'Please unlock Clinic Desk first.');
      return false;
    }
    try {
      const nextCompleted = pt.completedSessions + 1;
      const nextTotal = Math.max(pt.totalSessions, nextCompleted);

      const noteRes = await fetch('/api/desk/clinical-notes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          patientId: pt.id,
          patientName: pt.fullName,
          visitDate: payload.visitDate || todayIso(),
          therapistName: payload.therapistName || cms.clinicProfile.specialistName.en,
          painScore: payload.painScore,
          subjective: payload.subjective || `Session #${nextCompleted} clinical review`,
          objective: payload.objective,
          assessment: payload.assessment,
          plan: payload.plan,
          nextFollowUpDate: payload.nextFollowUpDate,
          romMeasurements: [],
          homeExercises: [],
        }),
      });
      const noteData = (await noteRes.json()) as import('../types/clinicDesk').ClinicalNoteRecord & {
        error?: string;
      };
      if (!noteRes.ok) {
        notify('err', noteData.error || 'Could not create session note.');
        return false;
      }

      const ptRes = await fetch(`/api/desk/patients/${pt.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          completedSessions: nextCompleted,
          totalSessions: nextTotal,
          painScore: payload.painScore,
          lastVisitDate: payload.visitDate || todayIso(),
        }),
      });
      const updatedPt = ptRes.ok
        ? ((await ptRes.json()) as RegisteredPatient)
        : {
            ...pt,
            completedSessions: nextCompleted,
            totalSessions: nextTotal,
            painScore: payload.painScore,
            lastVisitDate: payload.visitDate || todayIso(),
          };

      setSnapshot((prev) => {
        const next = {
          ...prev,
          clinicalNotes: [noteData, ...(prev.clinicalNotes || [])],
          patients: prev.patients.map((p) => (p.id === updatedPt.id ? updatedPt : p)),
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertClinicalNote(noteData).catch(() => undefined);
        void cloudUpsertPatient(updatedPt).catch(() => undefined);
      }
      notify(
        'ok',
        `Session #${nextCompleted} saved for ${updatedPt.fullName} (No limit · Total: ${updatedPt.completedSessions}).`
      );
      return true;
    } catch {
      notify('err', 'Could not create therapy session.');
      return false;
    }
  };

  // Toggle Block/Unblock Slot
  const handleToggleSlotBlock = async (slotKey: string, timeSlot: string) => {
    if (!deskToken) return;
    const prevBlocks = snapshot.slotBlocks || [];
    try {
      const res = await fetch('/api/desk/slot-blocks/toggle', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          appointmentDate: slotDate,
          slotKey,
          timeSlot,
          reason: blockReason.trim() || 'Held by Clinic Desk',
        }),
      });
      const data = (await res.json()) as {
        blocked?: boolean;
        slotBlocks?: DeskStoreSnapshot['slotBlocks'];
        error?: string;
      };
      if (!res.ok) {
        notify('err', data.error || 'Could not update slot status.');
        return;
      }
      if (data.slotBlocks) {
        mutationEpochRef.current += 1;
        const nextBlocks = data.slotBlocks;
        const nextIds = new Set(nextBlocks.map((b) => b.id));
        const prevIds = new Set(prevBlocks.map((b) => b.id));
        const removedBlocks = prevBlocks.filter((b) => !nextIds.has(b.id));
        if (removedBlocks.length > 0) {
          recordDeletedIds('slotBlocks', removedBlocks.map((b) => b.id));
        }
        if (canSyncWithFirestore(isAdmin)) {
          const tasks: Promise<void>[] = [];
          for (const added of nextBlocks.filter((b) => !prevIds.has(b.id))) {
            tasks.push(cloudUpsertSlotBlock(added).catch(() => undefined));
          }
          for (const removed of removedBlocks) {
            tasks.push(
              cloudDeleteSlotBlock(removed.id, removed.appointmentDate, removed.slotKey).catch(
                () => undefined
              )
            );
          }
          await Promise.allSettled(tasks);
        }
        setSnapshot((prev) => {
          const next = { ...prev, slotBlocks: nextBlocks };
          writeLocalDeskBackup(next);
          return next;
        });
      }
      if (selectedWalkInSlotKey === slotKey && data.blocked) {
        setSelectedWalkInSlotKey('');
      }
      notify('ok', data.blocked ? `Slot ${timeSlot} blocked.` : `Slot ${timeSlot} reopened.`);
    } catch {
      notify('err', 'Network error toggling slot.');
    }
  };

  // Format HH:mm (24h) into "hh:mm AM/PM"
  const formatCustomSlot12h = (hhmm: string): string => {
    const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
    if (!m) return hhmm || '10:15 AM';
    const h24 = Math.min(23, Math.max(0, Number(m[1])));
    const mins = m[2];
    const period = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${String(h12).padStart(2, '0')}:${mins} ${period}`;
  };

  // Create Walk-In / Phone / Home-Visit Booking (supports Standard + Custom Time Slots)
  const handleCreateDeskBooking = async (e: FormEvent) => {
    e.preventDefault();
    if (!deskToken) return;
    const svc = cms.services.find((s) => s.id === walkInForm.serviceId);
    let slotKeyToBook = '';
    let slotLabelToBook = '';
    if (useCustomWalkInSlot) {
      if (!/^\d{2}:\d{2}$/.test(customSlotTime)) {
        notify('err', 'Please choose a valid custom walk-in time.');
        return;
      }
      const cleanNote = customSlotNote.trim().replace(/[^a-zA-Z0-9\s-]/g, '').slice(0, 8);
      slotKeyToBook = `custom_${customSlotTime.replace(':', '')}`;
      const baseLabel = formatCustomSlot12h(customSlotTime);
      slotLabelToBook = cleanNote ? `${baseLabel} · ${cleanNote}` : `${baseLabel} (Custom)`;
      // Ensure <= 30 chars for Firestore rule
      slotLabelToBook = slotLabelToBook.slice(0, 30);
    } else {
      if (!selectedWalkInSlotKey) return;
      const slotObj = cms.timeSlots.find((s) => s.slotKey === selectedWalkInSlotKey);
      if (!slotObj) return;
      slotKeyToBook = slotObj.slotKey;
      slotLabelToBook = slotObj.label;
    }

    try {
      const res = await fetch('/api/desk/bookings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          patientId: walkInForm.patientId || undefined,
          patientName: walkInForm.patientName,
          patientPhone: walkInForm.patientPhone,
          serviceId: walkInForm.serviceId,
          serviceTitle: svc?.title.en || 'Orthopedic Physiotherapy',
          appointmentDate: slotDate,
          timeSlot: slotLabelToBook,
          slotKey: slotKeyToBook,
          visitType: walkInForm.visitType,
          painScore: walkInForm.painScore,
          isPostFracture: walkInForm.isPostFracture,
          notes: walkInForm.notes,
        }),
      });
      const data = (await res.json()) as DeskBookingRecord & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not create desk booking.');
        return;
      }
      setSnapshot((prev) => {
        const next = {
          ...prev,
          bookings: [data, ...prev.bookings],
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertBooking(data).catch(() => undefined);
      }
      setSelectedWalkInSlotKey('');
      setCustomSlotNote('');
      setWalkInForm((prev) => ({
        ...prev,
        patientId: '',
        patientName: '',
        patientPhone: '',
        notes: '',
      }));
      notify('ok', `Confirmed ${data.visitType} (${data.bookingCode}) for ${data.timeSlot}.`);
      setActivePassModal({
        bookingCode: data.bookingCode,
        patientName: data.patientName,
        patientPhone: data.patientPhone,
        serviceTitle: data.serviceTitle,
        appointmentDate: data.appointmentDate,
        timeSlot: data.timeSlot,
        painScore: data.painScore,
        isPostFracture: data.isPostFracture,
        status: data.visitType,
        brandName: cms.clinicProfile.brandName.en,
        specialistName: cms.clinicProfile.specialistName.en,
        clinicAddress: cms.clinicProfile.locationValue.en,
        clinicPhone: cms.clinicProfile.phoneValue,
        logoUrl: cms.media?.logo,
      });
    } catch {
      notify('err', 'Network error creating desk booking.');
    }
  };

  // Update Queue Status
  const handleQueueStatusChange = async (bookingId: string, queueStatus: QueueStatus) => {
    if (!deskToken) return;
    try {
      const res = await fetch(`/api/desk/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({ queueStatus }),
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
      }
    } catch {
      notify('err', 'Could not update queue status.');
    }
  };

  // Final Submit (moves item from Active Queue to Final Submitted Visits menu) or Restore
  const handleFinalSubmitBooking = async (
    booking: DeskBookingRecord,
    finalSubmitted: boolean
  ) => {
    if (!deskToken) return;
    try {
      const res = await fetch(`/api/desk/bookings/${booking.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          finalSubmitted,
          queueStatus: finalSubmitted ? 'completed' : 'checked_in',
          finalSubmittedBy: finalSubmitted ? staffName : undefined,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        notify('err', err.error || 'Could not update final submission status.');
        return;
      }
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
      notify(
        'ok',
        finalSubmitted
          ? `Final submitted ${updated.bookingCode} (${updated.patientName}). Moved to Final Submitted Visits.`
          : `Restored ${updated.bookingCode} (${updated.patientName}) back to Active Queue.`
      );
    } catch {
      notify('err', 'Network error updating final submission status.');
    }
  };

  // Save Edited Desk Booking
  const handleSaveEditedBooking = async (e: FormEvent) => {
    e.preventDefault();
    if (!deskToken || !editingBooking) return;
    const svc = cms.services.find((s) => s.id === editingBooking.serviceId);
    const slotObj = cms.timeSlots.find((s) => s.slotKey === editingBooking.slotKey);
    try {
      const res = await fetch(`/api/desk/bookings/${editingBooking.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          ...editingBooking,
          serviceTitle: svc?.title.en || editingBooking.serviceTitle,
          timeSlot: slotObj?.label || editingBooking.timeSlot,
        }),
      });
      const data = (await res.json()) as DeskBookingRecord & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not update booking.');
        return;
      }
      setSnapshot((prev) => {
        const next = {
          ...prev,
          bookings: prev.bookings.map((b) => (b.id === data.id ? data : b)),
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertBooking(data).catch(() => undefined);
      }
      setEditingBooking(null);
      notify('ok', `Updated booking ${data.bookingCode}.`);
    } catch {
      notify('err', 'Network error updating booking.');
    }
  };

  // Delete Desk Booking
  const handleDeleteBooking = async () => {
    if (!deskToken || !confirmDeleteBooking) return;
    const deletedCode = confirmDeleteBooking.bookingCode;
    const deletedId = confirmDeleteBooking.id;
    const deletedDate = confirmDeleteBooking.appointmentDate;
    const deletedSlotKey = confirmDeleteBooking.slotKey;
    try {
      mutationEpochRef.current += 1;
      recordDeletedIds('bookings', [deletedId]);
      const res = await fetch(`/api/desk/bookings/${deletedId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${deskToken}` },
      });
      if (!res.ok && res.status !== 404) {
        const err = (await res.json()) as { error?: string };
        notify('err', err.error || 'Could not delete booking.');
        return;
      }
      setSnapshot((prev) => {
        const next = {
          ...prev,
          bookings: prev.bookings.filter((b) => b.id !== deletedId),
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        await cloudDeleteBooking(deletedId, deletedDate, deletedSlotKey).catch(() => undefined);
      }
      setConfirmDeleteBooking(null);
      notify('ok', `Permanently deleted booking ${deletedCode}.`);
    } catch {
      notify('err', 'Network error deleting booking.');
    }
  };

  // Edit Desk Slot Block Reason
  const handleSaveSlotBlockReason = async (e: FormEvent) => {
    e.preventDefault();
    if (!deskToken || !editingSlotBlock) return;
    try {
      const res = await fetch(`/api/desk/slot-blocks/${editingSlotBlock.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({ reason: editingSlotBlock.reason }),
      });
      const data = (await res.json()) as DeskSlotBlock & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not update slot block reason.');
        return;
      }
      setSnapshot((prev) => {
        const next = {
          ...prev,
          slotBlocks: prev.slotBlocks.map((b) => (b.id === data.id ? data : b)),
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertSlotBlock(data).catch(() => undefined);
      }
      setEditingSlotBlock(null);
      notify('ok', `Updated block reason for ${data.timeSlot}.`);
    } catch {
      notify('err', 'Network error updating slot block.');
    }
  };

  // Create Patient Invoice / Receipt
  const handleCreateInvoice = async (e: FormEvent) => {
    e.preventDefault();
    if (!deskToken) return;
    const svc = cms.services.find((s) => s.id === billForm.serviceId);
    try {
      const res = await fetch('/api/desk/invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          patientId: billForm.patientId,
          patientCode: billForm.patientCode || 'WALK-IN',
          patientName: billForm.patientName,
          patientPhone: billForm.patientPhone,
          serviceId: billForm.serviceId,
          serviceTitle: svc?.title.en || 'Orthopedic Physiotherapy',
          visitDate: billForm.visitDate,
          dueDate: billForm.dueDate || undefined,
          packageType: billForm.packageType,
          items: billItems,
          discountMode: billForm.discountMode,
          discountAmount: billSummary.discountAmount,
          taxPercent: billSummary.taxPct,
          amountPaid: Math.min(billSummary.totalAmount, Number(billForm.amountPaidNow) || 0),
          paymentMethod: billForm.paymentMethod,
          initialReference: billForm.initialReference,
          referringDoctor: billForm.referringDoctor,
          notes: billForm.notes,
        }),
      });
      const data = (await res.json()) as PatientInvoiceRecord & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not generate bill.');
        return;
      }
      setSnapshot((prev) => {
        const next = {
          ...prev,
          invoices: [data, ...prev.invoices],
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertInvoice(data).catch(() => undefined);
      }
      notify('ok', `Invoice ${data.invoiceNumber} created (${formatMoney(currency, data.totalAmount)}).`);
      const shouldAutoWa =
        waReviewConfig.enabled &&
        ((waReviewConfig.autoOpenAfterPaid && data.paymentStatus === 'paid') ||
          (waReviewConfig.autoOpenOnPartial && data.paymentStatus === 'partial'));
      if (shouldAutoWa) {
        setWaReviewModalInvoice(data);
      } else if (deskCfg?.features?.enableReceiptPrint !== false) {
        setReceiptModalInvoice(data);
      }
      setBillForm((prev) => ({
        ...prev,
        patientId: '',
        patientCode: 'WALK-IN',
        patientName: '',
        patientPhone: '',
        dueDate: '',
        referringDoctor: '',
        discountValue: 0,
        initialReference: 'Counter Receipt',
        notes: '',
      }));
    } catch {
      notify('err', 'Network error generating invoice.');
    }
  };

  // Save Edited Invoice
  const handleSaveEditedInvoice = async (e: FormEvent) => {
    e.preventDefault();
    if (!deskToken || !editingInvoice) return;
    const svc = cms.services.find((s) => s.id === editingInvoice.serviceId);
    const items = editingInvoice.items.map((it) => ({
      ...it,
      total: Math.round(it.qty * it.unitPrice * 100) / 100,
    }));
    try {
      const res = await fetch(`/api/desk/invoices/${editingInvoice.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          ...editingInvoice,
          serviceTitle: svc?.title.en || editingInvoice.serviceTitle,
          items,
        }),
      });
      const data = (await res.json()) as PatientInvoiceRecord & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Could not update invoice.');
        return;
      }
      setSnapshot((prev) => {
        const next = {
          ...prev,
          invoices: prev.invoices.map((inv) => (inv.id === data.id ? data : inv)),
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertInvoice(data).catch(() => undefined);
      }
      setEditingInvoice(null);
      notify('ok', `Updated invoice ${data.invoiceNumber}.`);
    } catch {
      notify('err', 'Network error updating invoice.');
    }
  };

  // Delete Invoice
  const handleDeleteInvoice = async () => {
    if (!deskToken || !confirmDeleteInvoice) return;
    const invNum = confirmDeleteInvoice.invoiceNumber;
    const invId = confirmDeleteInvoice.id;
    try {
      mutationEpochRef.current += 1;
      recordDeletedIds('invoices', [invId]);
      const res = await fetch(`/api/desk/invoices/${invId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${deskToken}` },
      });
      if (!res.ok && res.status !== 404) {
        const err = (await res.json()) as { error?: string };
        notify('err', err.error || 'Could not delete invoice.');
        return;
      }
      setSnapshot((prev) => {
        const next = {
          ...prev,
          invoices: prev.invoices.filter((inv) => inv.id !== invId),
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        await cloudDeleteInvoice(invId).catch(() => undefined);
      }
      setConfirmDeleteInvoice(null);
      notify('ok', `Permanently deleted invoice ${invNum}.`);
    } catch {
      notify('err', 'Network error deleting invoice.');
    }
  };

  // Settle Remaining Balance
  const handleSettleBalance = async (e: FormEvent) => {
    e.preventDefault();
    if (!deskToken || !settleModalInvoice) return;
    const amt = Number(settleAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      notify('err', 'Enter a valid collection amount.');
      return;
    }
    try {
      const res = await fetch(`/api/desk/invoices/${settleModalInvoice.id}/payment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          amount: amt,
          method: settleMethod,
          reference: settleReference,
        }),
      });
      const data = (await res.json()) as PatientInvoiceRecord & { error?: string };
      if (!res.ok) {
        notify('err', data.error || 'Payment failed.');
        return;
      }
      setSnapshot((prev) => {
        const next = {
          ...prev,
          invoices: prev.invoices.map((inv) => (inv.id === data.id ? data : inv)),
        };
        writeLocalDeskBackup(next);
        return next;
      });
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertInvoice(data).catch(() => undefined);
      }
      setSettleModalInvoice(null);
      notify('ok', `Recorded ${formatMoney(currency, amt)} on ${data.invoiceNumber}.`);
      const shouldAutoWa =
        waReviewConfig.enabled &&
        ((waReviewConfig.autoOpenAfterPaid && data.paymentStatus === 'paid') ||
          (waReviewConfig.autoOpenOnPartial && data.paymentStatus === 'partial'));
      if (shouldAutoWa) {
        setWaReviewModalInvoice(data);
      }
    } catch {
      notify('err', 'Network error recording payment.');
    }
  };

  // Derived Today Metrics & Filters
  const todayStr = todayIso();
  const todayBookings = useMemo(
    () => snapshot.bookings.filter((b) => b.appointmentDate === todayStr),
    [snapshot.bookings, todayStr]
  );

  const activeQueueBookings = useMemo(
    () => snapshot.bookings.filter((b) => !b.finalSubmitted),
    [snapshot.bookings]
  );

  const finalSubmittedBookings = useMemo(
    () => snapshot.bookings.filter((b) => Boolean(b.finalSubmitted)),
    [snapshot.bookings]
  );

  const metrics = useMemo(() => {
    const activeInvoices = snapshot.invoices.filter((i) => i.paymentStatus !== 'void');
    const todayCollected = activeInvoices
      .flatMap((inv) => inv.payments)
      .filter((p) => p.recordedAt.slice(0, 10) === todayStr)
      .reduce((s, p) => s + p.amount, 0);

    const methodTotals: Record<PaymentMethod, number> = {
      Cash: 0,
      UPI: 0,
      Card: 0,
      'Bank Transfer': 0,
      Insurance: 0,
    };
    for (const inv of activeInvoices) {
      for (const p of inv.payments) {
        if (p.recordedAt.slice(0, 10) === todayStr) {
          methodTotals[p.method] = (methodTotals[p.method] || 0) + p.amount;
        }
      }
    }

    const totalOutstanding = activeInvoices.reduce((s, i) => s + i.balanceDue, 0);
    const totalRevenue = activeInvoices.reduce((s, i) => s + i.amountPaid, 0);

    return {
      totalPatients: snapshot.patients.length,
      todayQueueActive: todayBookings.filter(
        (b) => b.queueStatus !== 'cancelled' && !b.finalSubmitted
      ).length,
      todayCompleted: todayBookings.filter((b) => b.queueStatus === 'completed').length,
      todayCollected,
      totalOutstanding,
      totalRevenue,
      methodTotals,
    };
  }, [snapshot.patients.length, snapshot.invoices, todayBookings, todayStr]);

  const patientHistoryById = useMemo<Record<string, PatientTreatmentSummary>>(() => {
    const map: Record<string, PatientTreatmentSummary> = {};
    for (const pt of snapshot.patients) {
      map[pt.id] = buildPatientTreatmentSummary(pt, snapshot);
    }
    return map;
  }, [snapshot]);

  const activePatientFilterCount =
    (patientGenderFilter !== 'all' ? 1 : 0) +
    (patientServiceFilter !== 'all' ? 1 : 0) +
    (patientProtocolFilter !== 'all' ? 1 : 0) +
    (patientHistoryFilter !== 'all' ? 1 : 0) +
    (patientPackageFilter !== 'all' ? 1 : 0);

  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    const list = snapshot.patients.filter((p) => {
      if (patientGenderFilter !== 'all' && p.gender !== patientGenderFilter) return false;
      if (patientServiceFilter !== 'all' && p.serviceId !== patientServiceFilter) return false;
      if (patientProtocolFilter === 'post_fracture' && !p.isPostFracture) return false;
      if (patientProtocolFilter === 'standard' && p.isPostFracture) return false;
      const summary = patientHistoryById[p.id];
      if (patientHistoryFilter === 'returning' && !summary?.isReturning) return false;
      if (patientHistoryFilter === 'new' && summary?.isReturning) return false;
      const remaining = Math.max(0, p.totalSessions - p.completedSessions);
      if (patientPackageFilter === 'active' && remaining <= 0) return false;
      if (patientPackageFilter === 'completed' && remaining > 0) return false;

      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.patientCode.toLowerCase().includes(q) ||
        p.primaryCondition.toLowerCase().includes(q) ||
        p.referredBy.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.medicalFlags.toLowerCase().includes(q) ||
        p.packageName.toLowerCase().includes(q)
      );
    });

    if (patientSortOrder === 'oldest') {
      return [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
    if (patientSortOrder === 'name') {
      return [...list].sort((a, b) => a.fullName.localeCompare(b.fullName));
    }
    if (patientSortOrder === 'visits') {
      return [...list].sort(
        (a, b) =>
          (patientHistoryById[b.id]?.totalVisits || 0) -
          (patientHistoryById[a.id]?.totalVisits || 0)
      );
    }
    return list;
  }, [
    snapshot.patients,
    patientSearch,
    patientGenderFilter,
    patientServiceFilter,
    patientProtocolFilter,
    patientHistoryFilter,
    patientPackageFilter,
    patientSortOrder,
    patientHistoryById,
  ]);

  const globalLookupMatches = useMemo(() => {
    const q = globalPatientLookup.trim().toLowerCase();
    if (!q) return [];
    return snapshot.patients
      .filter(
        (p) =>
          p.fullName.toLowerCase().includes(q) ||
          p.phone.toLowerCase().includes(q) ||
          p.patientCode.toLowerCase().includes(q) ||
          p.primaryCondition.toLowerCase().includes(q) ||
          p.referredBy.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [snapshot.patients, globalPatientLookup]);

  const alreadyRegisteredMatches = useMemo(() => {
    const cleanPhone = patientForm.phone.replace(/\D+/g, '');
    const cleanName = patientForm.fullName.trim().toLowerCase();
    if (cleanPhone.length < 6 && cleanName.length < 3) return [];
    return snapshot.patients
      .filter((p) => {
        const ptDigits = p.phone.replace(/\D+/g, '');
        const phoneHit = cleanPhone.length >= 6 && ptDigits.includes(cleanPhone);
        const nameHit = cleanName.length >= 3 && p.fullName.toLowerCase().includes(cleanName);
        return phoneHit || nameHit;
      })
      .slice(0, 3);
  }, [snapshot.patients, patientForm.phone, patientForm.fullName]);

  const patientLookupByPhone = useMemo<Record<string, RegisteredPatient>>(() => {
    const map: Record<string, RegisteredPatient> = {};
    for (const pt of snapshot.patients) {
      const digits = pt.phone.replace(/\D+/g, '').slice(-10);
      if (digits.length >= 7 && !map[digits]) {
        map[digits] = pt;
      }
    }
    return map;
  }, [snapshot.patients]);

  const lastSyncedLabel = lastSyncedAt
    ? lastSyncedAt.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Not synced';

  const filteredInvoices = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    return snapshot.invoices.filter((inv) => {
      if (invoiceStatusFilter !== 'all' && inv.paymentStatus !== invoiceStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.patientName.toLowerCase().includes(q) ||
        inv.patientPhone.toLowerCase().includes(q) ||
        inv.patientCode.toLowerCase().includes(q)
      );
    });
  }, [snapshot.invoices, invoiceSearch, invoiceStatusFilter]);

  const slotStatusByKey = useMemo(() => {
    const map: Record<
      string,
      { kind: 'open' | 'blocked' | 'desk_booked' | 'online_booked'; label: string; booking?: DeskBookingRecord }
    > = {};
    for (const s of cms.timeSlots) {
      map[s.slotKey] = { kind: 'open', label: 'Available' };
    }
    for (const ol of onlineSlotLocks) {
      if (ol.appointmentDate === slotDate && map[ol.slotKey]) {
        map[ol.slotKey] = {
          kind: ol.lockType === 'blocked' ? 'blocked' : 'online_booked',
          label: ol.lockType === 'blocked' ? 'Online Blocked' : 'Online Patient',
        };
      }
    }
    for (const blk of snapshot.slotBlocks) {
      if (blk.appointmentDate === slotDate) {
        map[blk.slotKey] = { kind: 'blocked', label: blk.reason || 'Desk Blocked' };
      }
    }
    for (const b of snapshot.bookings) {
      if (b.appointmentDate === slotDate && b.queueStatus !== 'cancelled') {
        map[b.slotKey] = {
          kind: 'desk_booked',
          label: `${b.patientName} (${b.visitType})`,
          booking: b,
        };
      }
    }
    return map;
  }, [cms.timeSlots, onlineSlotLocks, snapshot.slotBlocks, snapshot.bookings, slotDate]);

  const jumpPatientToBill = (pt: RegisteredPatient) => {
    const inferredPack: PatientInvoiceRecord['packageType'] =
      pt.totalSessions >= 10
        ? '10-Session Pack'
        : pt.totalSessions >= 5
          ? '5-Session Pack'
          : 'Single Session';
    setBillForm((prev) => ({
      ...prev,
      patientId: pt.id,
      patientCode: pt.patientCode,
      patientName: pt.fullName,
      patientPhone: pt.phone,
      serviceId: pt.serviceId || prev.serviceId,
      packageType: inferredPack,
    }));
    setActiveTab('billing');
  };

  const jumpPatientToWalkIn = (pt: RegisteredPatient) => {
    setWalkInForm((prev) => ({
      ...prev,
      patientId: pt.id,
      patientName: pt.fullName,
      patientPhone: pt.phone,
      serviceId: pt.serviceId || prev.serviceId,
      painScore: pt.painScore,
      isPostFracture: pt.isPostFracture,
    }));
    setActiveTab('slots');
  };

  const jumpPatientToClinical = (pt: RegisteredPatient) => {
    setSelectedClinicalPatientId(pt.id);
    setActiveTab('clinical');
  };

  const jumpPatientToAssessment = (pt: RegisteredPatient) => {
    setSelectedAssessmentPatientId(pt.id);
    setActiveTab('assessment');
  };

  const jumpPatientToClaimBill = (pt: RegisteredPatient) => {
    setPrefillClaimSeed({ patient: pt });
    setActiveTab('claims');
  };

  const jumpInvoiceToClaimBill = (inv: PatientInvoiceRecord) => {
    const linkedPt = snapshot.patients.find((p) => p.id === inv.patientId);
    setPrefillClaimSeed({ invoice: inv, patient: linkedPt });
    setActiveTab('claims');
  };

  const jumpPatientToAiCopilot = (pt: RegisteredPatient) => {
    setAiCopilotPatientId(pt.id);
    setActiveTab('ai_copilot');
  };

  const jumpPatientToFinalSummary = (pt: RegisteredPatient) => {
    setSelectedFinalSummaryPatientId(pt.id);
    setActiveTab('final_summary');
  };

  const jumpPatientToCertificates = (pt: RegisteredPatient) => {
    setSelectedCertPatientId(pt.id);
    setActiveTab('certificates_id');
  };

  const handleAiIntakeFill = async () => {
    if (!deskToken) return;
    const text = aiIntakeText.trim();
    if (text.length < 4) {
      notify('err', 'Paste or dictate a short patient note first.');
      return;
    }
    setAiIntakeBusy(true);
    try {
      const services = cms.services.map((s) => `${s.id}: ${s.title.en}`);
      const res = await aiParseIntakeShorthand(deskToken, text, services);
      setPatientForm((prev) => {
        const pkg = res.recommendedPackage || prev.packageName;
        const sessions =
          pkg === '10-Session Rehab Pack'
            ? 10
            : pkg === '5-Session Rehab Pack'
            ? 5
            : prev.totalSessions;
        const matchedService =
          res.suggestedServiceId && cms.services.some((s) => s.id === res.suggestedServiceId)
            ? res.suggestedServiceId
            : prev.serviceId;
        return {
          ...prev,
          fullName: res.fullName || prev.fullName,
          phone: res.phone || prev.phone,
          age: res.age ? String(res.age) : prev.age,
          gender:
            res.gender === 'Female' || res.gender === 'Male' || res.gender === 'Other'
              ? res.gender
              : prev.gender,
          referredBy: res.referredBy || prev.referredBy,
          primaryCondition: res.primaryCondition || prev.primaryCondition,
          serviceId: matchedService,
          painScore: typeof res.painScore === 'number' ? res.painScore : prev.painScore,
          isPostFracture:
            typeof res.isPostFracture === 'boolean' ? res.isPostFracture : prev.isPostFracture,
          medicalFlags: res.medicalFlags || prev.medicalFlags,
          notes: res.notes || prev.notes,
          packageName: pkg,
          totalSessions: sessions,
        };
      });
      notify('ok', 'AI auto-filled registration fields. Please verify before registering.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'AI intake assistant failed.');
    } finally {
      setAiIntakeBusy(false);
    }
  };

  const handleToggleIntakeVoice = () => {
    if (aiIntakeListening) {
      aiIntakeStopRef.current?.();
      aiIntakeStopRef.current = null;
      setAiIntakeListening(false);
      return;
    }
    const stop = startVoiceDictation({
      lang: 'en-IN',
      onResult: (transcript) => {
        setAiIntakeText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      },
      onEnd: () => {
        setAiIntakeListening(false);
        aiIntakeStopRef.current = null;
      },
      onError: (msg) => {
        notify('err', msg);
        setAiIntakeListening(false);
        aiIntakeStopRef.current = null;
      },
    });
    if (!stop) {
      notify('err', 'Voice dictation is not supported in this browser. Please type or paste notes.');
      return;
    }
    aiIntakeStopRef.current = stop;
    setAiIntakeListening(true);
  };

  // Instant QR Verification URL or Desk Booking Code lookup
  const qrCheckResult = useMemo(() => {
    const raw = qrScanInput.trim();
    if (!raw) return null;
    if (raw.includes('verify=') || raw.includes('sig=')) {
      const idx = raw.indexOf('?');
      const parsed = parsePassVerificationFromUrl(idx >= 0 ? raw.slice(idx) : `?${raw}`);
      if (parsed) {
        return { kind: 'qr_url' as const, parsed };
      }
    }
    const upper = raw.toUpperCase();
    const matchedDesk = snapshot.bookings.find(
      (b) => b.bookingCode.toUpperCase() === upper || b.patientPhone.includes(raw)
    );
    if (matchedDesk) {
      return { kind: 'desk_booking' as const, booking: matchedDesk };
    }
    return { kind: 'not_found' as const };
  }, [qrScanInput, snapshot.bookings]);

  useEffect(() => {
    const handleAfterPrint = () => {
      setPrintMode('none');
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  // Trigger print safely
  const triggerPrint = (mode: 'shift' | 'receipt') => {
    setPrintMode(mode);
    window.setTimeout(() => {
      window.print();
    }, 80);
  };

  const pendingOnlineCount = useMemo(
    () => onlineAppointments.filter((a) => a.status === 'pending').length,
    [onlineAppointments]
  );

  const clinicNotifications = useMemo(
    () => buildClinicNotifications(snapshot, onlineAppointments, cms, currency),
    [snapshot, onlineAppointments, cms, currency]
  );

  const unreadNotifCount = useMemo(
    () => clinicNotifications.filter((n) => !notifReadIds.has(n.id)).length,
    [clinicNotifications, notifReadIds]
  );

  const urgentUnreadNotifCount = useMemo(
    () =>
      clinicNotifications.filter((n) => !notifReadIds.has(n.id) && n.severity === 'high').length,
    [clinicNotifications, notifReadIds]
  );

  const handleMarkNotifRead = (id: string) => {
    setNotifReadIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      saveReadNotificationIds(next);
      return next;
    });
  };

  const handleMarkAllNotifsRead = () => {
    setNotifReadIds((prev) => {
      const next = new Set(prev);
      for (const n of clinicNotifications) next.add(n.id);
      saveReadNotificationIds(next);
      return next;
    });
  };

  const handleResetNotifRead = () => {
    const empty = new Set<string>();
    setNotifReadIds(empty);
    saveReadNotificationIds(empty);
  };

  const handleNavigateFromNotif = (item: ClinicNotificationItem) => {
    handleMarkNotifRead(item.id);
    setNotifDropdownOpen(false);
    if (item.targetTab === 'clinical_notes') {
      if (item.patientId) setSelectedClinicalPatientId(item.patientId);
      setActiveTab('clinical');
    } else if (item.targetTab === 'initial_assessment') {
      if (item.patientId) setSelectedAssessmentPatientId(item.patientId);
      setActiveTab('assessment');
    } else if (item.targetTab === 'ai_copilot') {
      if (item.patientId) setAiCopilotPatientId(item.patientId);
      setActiveTab('ai_copilot');
    } else if (item.targetTab === 'existing_patients') {
      if (item.patientId) {
        const pt = snapshot.patients.find((p) => p.id === item.patientId);
        if (pt) setPatientSearch(pt.patientCode);
      }
      setActiveTab('existing_patients');
    } else if (item.targetTab === 'billing') {
      if (item.patientId) {
        const pt = snapshot.patients.find((p) => p.id === item.patientId);
        if (pt) {
          jumpPatientToBill(pt);
          return;
        }
      }
      setActiveTab('billing');
    } else {
      setActiveTab('online');
    }
  };

  // Available operational tabs grouped like Admin Portal sidebar
  const deskNavTabs = useMemo(() => {
    const list: {
      id: DeskTab;
      label: string;
      group: 'Front-Desk Operations' | 'Clinical Care' | 'Billing & Shift Reports';
      icon: typeof Activity;
      count?: number;
      urgentCount?: boolean;
    }[] = [
      {
        id: 'online',
        label: 'Online Bookings',
        group: 'Front-Desk Operations',
        icon: CalendarCheck2,
        count: pendingOnlineCount > 0 ? pendingOnlineCount : onlineAppointments.length,
        urgentCount: pendingOnlineCount > 0,
      },
      {
        id: 'queue',
        label: 'Queue & Shift',
        group: 'Front-Desk Operations',
        icon: ClipboardList,
        count: metrics.todayQueueActive,
      },
      {
        id: 'finalized',
        label: 'Final Submitted Visits',
        group: 'Front-Desk Operations',
        icon: CheckCircle2,
        count: finalSubmittedBookings.length,
      },
    ];
    if (deskCfg?.features?.enablePatientRegistration !== false) {
      list.push({
        id: 'patients',
        label: 'Patient Registration',
        group: 'Front-Desk Operations',
        icon: UserPlus,
      });
    }
    list.push({
      id: 'existing_patients',
      label: 'Existing Patients',
      group: 'Front-Desk Operations',
      icon: Users,
      count: snapshot.patients.length,
    });
    list.push({
      id: 'notifications',
      label: 'Notifications & Alerts',
      group: 'Front-Desk Operations',
      icon: Bell,
      count: unreadNotifCount,
      urgentCount: urgentUnreadNotifCount > 0,
    });
    if (deskCfg?.features?.enableSlotManagement !== false) {
      list.push({
        id: 'slots',
        label: 'Slots & Walk-Ins',
        group: 'Front-Desk Operations',
        icon: Calendar,
      });
    }
    if (deskCfg?.features?.enableInitialAssessment !== false) {
      list.push({
        id: 'assessment',
        label: 'Initial Assessment',
        group: 'Clinical Care',
        icon: ClipboardCheck,
        count: (snapshot.initialAssessments || []).length,
      });
    }
    if (deskCfg?.features?.enableClinicalNotes !== false) {
      list.push({
        id: 'clinical',
        label: 'Clinical Notes & ROM',
        group: 'Clinical Care',
        icon: Stethoscope,
        count: (snapshot.clinicalNotes || []).length,
      });
    }
    list.push({
      id: 'final_summary',
      label: 'Final Summary & Clearance',
      group: 'Clinical Care',
      icon: Award,
      count: snapshot.patients.filter(
        (p) => (Number(p.completedSessions) || 0) >= Math.max(1, Number(p.totalSessions) || 1)
      ).length,
    });
    list.push({
      id: 'certificates_id',
      label: 'Certificates & ID',
      group: 'Clinical Care',
      icon: FileBadge2,
    });
    list.push({
      id: 'ai_copilot',
      label: 'Clinic AI Copilot',
      group: 'Clinical Care',
      icon: Sparkles,
    });
    if (deskCfg?.features?.enableBillingManager !== false) {
      list.push({
        id: 'billing',
        label: 'Patient Billing',
        group: 'Billing & Shift Reports',
        icon: Receipt,
        count: snapshot.invoices.length,
      });
    }
    list.push({
      id: 'claims',
      label: 'Claim Bills & Insurance',
      group: 'Billing & Shift Reports',
      icon: FileCheck2,
      count: (snapshot.claimBills || []).length,
    });
    if (deskCfg?.features?.enableShiftAnalytics !== false) {
      list.push({
        id: 'analytics',
        label: 'Shift Close & Analytics',
        group: 'Billing & Shift Reports',
        icon: BarChart3,
      });
    }
    list.push({
      id: 'reports',
      label: 'Reports & Exports',
      group: 'Billing & Shift Reports',
      icon: FileSpreadsheet,
    });
    return list;
  }, [
    pendingOnlineCount,
    onlineAppointments.length,
    deskCfg?.features,
    metrics.todayQueueActive,
    finalSubmittedBookings.length,
    snapshot.patients,
    unreadNotifCount,
    urgentUnreadNotifCount,
    snapshot.initialAssessments,
    snapshot.clinicalNotes,
    snapshot.invoices.length,
    snapshot.claimBills,
  ]);

  const activeNavMeta = deskNavTabs.find((t) => t.id === activeTab) || deskNavTabs[0];
  const navGroups = (
    ['Front-Desk Operations', 'Clinical Care', 'Billing & Shift Reports'] as const
  ).filter((g) => deskNavTabs.some((t) => t.group === g));

  // 1. Disabled Gate (if Doctor & Owner paused /clinic)
  if (!authStatusLoading && !deskPortalEnabled) {
    return (
      <div className="min-h-screen bg-[#FAF8FF] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E5DDF5] rounded-3xl p-8 text-center shadow-lg shadow-[#23084E]/5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F3EEFC] text-[#5B21B6] flex items-center justify-center mb-4">
            <Ban className="w-7 h-7" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#23084E] mb-2">
            Clinic Front-Desk Portal Paused
          </h1>
          <p className="text-sm text-[#4D3F68] leading-relaxed mb-5">
            This Clinic Operations & Patient Billing portal is currently paused by the Doctor &
            Clinic Owner. Please contact the clinic administration to reactivate front-desk access.
          </p>
          <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-4 text-xs text-[#4D3F68] space-y-1">
            <div className="font-semibold text-[#23084E]">
              {cms.clinicProfile.brandName.en}
            </div>
            <div>{cms.clinicProfile.hoursValue.en}</div>
            <div className="font-mono text-[#5B21B6]">{cms.clinicProfile.phoneValue}</div>
          </div>
        </div>
      </div>
    );
  }

  const {
    theme: activePortalTheme,
    showDecorations: showPortalDecorations,
    isDefault: isDefaultPortalTheme,
  } = getActivePortalTheme(cms.features);
  const portalThemeStyle = isDefaultPortalTheme
    ? undefined
    : (buildThemeCssVars(activePortalTheme) as React.CSSProperties);

  // 2. Staff Auth Gate
  if (!deskToken) {
    return (
      <div
        style={portalThemeStyle}
        className={`min-h-screen bg-[#FAF8FF] bg-[radial-gradient(ellipse_at_top_right,_rgba(109,40,217,0.12),_transparent_50%),radial-gradient(ellipse_at_bottom_left,_rgba(35,8,78,0.08),_transparent_50%)] flex items-center justify-center p-4 sm:p-6 ${
          !isDefaultPortalTheme ? 'portal-theme-active' : ''
        }`}
      >
        <PortalFestivalLayer
          theme={activePortalTheme}
          showDecorations={showPortalDecorations}
          variant="light"
        />
        <div className="relative z-10 max-w-md w-full bg-white border border-[#E5DDF5] rounded-3xl overflow-hidden shadow-xl shadow-[#23084E]/10">
          <div
            className={`bg-gradient-to-r from-[#23084E] to-[#5B21B6] px-6 py-6 text-white flex items-center gap-4 ${
              !isDefaultPortalTheme ? 'portal-theme-active-banner' : ''
            }`}
          >
            {!logoError ? (
              <img
                src={cms.media?.logo || CLINIC_IMAGES.logo}
                alt={cms.clinicProfile.brandName.en}
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-12 h-12 rounded-full bg-white p-1 object-contain shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                <Activity className="w-6 h-6 text-white" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-purple-200 uppercase tracking-wider">
                Clinic Front-Desk Suite
              </div>
              <h1 className="font-display text-lg font-bold text-white truncate">
                {deskCfg?.portalTitle || 'Reception & Patient Billing'}
              </h1>
            </div>
          </div>

          <form onSubmit={(e) => void handleAuthSubmit(e)} className="p-6 sm:p-8 space-y-4">
            {/* Primary 1-Click Cloud Google Sign-In (Multi-Device & Publish-Safe) */}
            <div className="rounded-2xl border border-[#5B21B6]/25 bg-[#FAF8FF] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#23084E]">
                  <Cloud className="w-4 h-4 text-[#5B21B6]" />
                  <span>Cloud Google Sign-In (All Devices)</span>
                </span>
                {user && isAdmin ? (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Authorized
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#F3EEFC] text-[#5B21B6]">
                    Recommended
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#4D3F68] leading-relaxed">
                {user && isAdmin
                  ? `Signed in as ${user.email}. Click below to enter the Reception Desk with live multi-device sync across computers.`
                  : `Sign in with your authorized clinic Google account (${PRIMARY_ADMIN_EMAIL}) to open the desk from any computer and restore all saved patients & bills automatically.`}
              </p>
              <button
                type="button"
                disabled={googleLoginBusy}
                onClick={() => void handleGoogleDeskLogin(false)}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] hover:from-[#170536] hover:to-[#4C1D95] text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-60 min-h-[42px]"
              >
                <Cloud className="w-4 h-4" />
                <span>
                  {googleLoginBusy
                    ? 'Connecting Cloud Desk...'
                    : user && isAdmin
                      ? `Continue as ${user.displayName || user.email}`
                      : 'Sign In with Clinic Google Account'}
                </span>
              </button>
              {user && !isAdmin && (
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  Currently signed into Google as <strong>{user.email}</strong> (not listed in
                  authorized specialists). Switch to {PRIMARY_ADMIN_EMAIL} or use the Staff
                  Passcode below.
                </p>
              )}
            </div>

            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-[#E5DDF5]" />
              <span className="mx-3 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-[#4D3F68]">
                Or Use Front-Desk Staff Passcode
              </span>
              <div className="flex-grow border-t border-[#E5DDF5]" />
            </div>

            <div>
              <h2 className="font-display text-base font-bold text-[#23084E]">
                {deskConfigured ? 'Front-Desk Staff Sign In' : 'Initialize Front-Desk Passcode'}
              </h2>
              <p className="text-xs text-[#4D3F68] mt-1 leading-relaxed">
                {deskConfigured
                  ? 'Sign in with your clinic reception passcode set by the Doctor & Owner to manage patient intake, slots, and billing.'
                  : 'Create the initial reception desk staff passcode (min 6 characters). The Doctor & Owner can reset this anytime.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1.5">
                Desk Staff Username
              </label>
              <input
                type="text"
                required
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="Reception Desk"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1.5">
                Staff Passcode
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Enter desk passcode"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
              />
            </div>

            {!deskConfigured && (
              <div>
                <label className="block text-xs font-semibold text-[#23084E] mb-1.5">
                  Confirm Staff Passcode
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPasscodeInput}
                  onChange={(e) => setConfirmPasscodeInput(e.target.value)}
                  placeholder="Re-enter passcode"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                />
              </div>
            )}

            {authError && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting || authStatusLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-white border border-[#5B21B6] text-[#5B21B6] hover:bg-[#F3EEFC] text-xs font-semibold transition-all disabled:opacity-50 min-h-[42px]"
            >
              {authSubmitting
                ? 'Verifying...'
                : deskConfigured
                  ? 'Open Reception Desk with Passcode'
                  : 'Activate Front-Desk Portal'}
            </button>

            <div className="pt-2 border-t border-[#E5DDF5] flex items-center justify-between text-[11px] text-[#4D3F68]">
              {onSwitchPortal ? (
                <>
                  <button
                    type="button"
                    onClick={() => onSwitchPortal('public')}
                    className="hover:text-[#5B21B6] font-medium"
                  >
                    Nalam Patient Website
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwitchPortal('admin')}
                    className="hover:text-[#5B21B6] font-medium"
                  >
                    Admin Portal
                  </button>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 text-[#5B21B6]" />
                    Separate Clinic Operations Site
                  </span>
                  <span className="font-mono">{cms.clinicProfile.phoneValue}</span>
                </>
              )}
            </div>
          </form>
        </div>
      </div>
    );
  }

  // 3. Authenticated Clinic Operations Workspace (Admin-Style Left Sidebar + Aligned Canvas)
  return (
    <div
      style={portalThemeStyle}
      className={`min-h-screen bg-[#FAF8FF] text-[#170F26] flex ${
        !isDefaultPortalTheme ? 'portal-theme-active' : ''
      }`}
    >
      <PortalFestivalLayer
        theme={activePortalTheme}
        showDecorations={showPortalDecorations}
        variant="light"
      />
      {/* Left 256px Royal Violet Navigation Sidebar (Desktop) */}
      <aside className="no-print hidden lg:flex lg:flex-col w-64 shrink-0 bg-gradient-to-b from-[#23084E] to-[#170536] text-white border-r border-white/10 sticky top-0 h-screen">
        <div className="px-5 h-16 flex items-center gap-3 border-b border-white/10 shrink-0">
          {!logoError ? (
            <img
              src={cms.media?.logo || CLINIC_IMAGES.logo}
              alt="Clinic Logo"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="w-9 h-9 rounded-full object-contain bg-white p-0.5 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5 text-purple-200" />
            </div>
          )}
          <div className="min-w-0">
            <div className="font-display text-sm font-bold truncate">
              {deskCfg?.portalTitle || 'Clinic Front-Desk'}
            </div>
            <div className="text-[11px] text-purple-200 truncate">
              {cms.clinicProfile.brandName.en}
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
          {navGroups.map((group) => (
            <div key={group} className="space-y-1">
              <div className="px-3 text-[10px] font-semibold tracking-wider text-purple-300 uppercase mb-2">
                {group}
              </div>
              {deskNavTabs
                .filter((t) => t.group === group)
                .map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors min-h-[40px] ${
                        active
                          ? 'bg-white text-[#23084E] font-semibold shadow-sm'
                          : 'text-purple-100 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-[#5B21B6]' : 'text-purple-300'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.count === 'number' && (
                        <span
                          className={`font-mono text-[11px] tabular-nums shrink-0 ${
                            item.urgentCount
                              ? 'px-1.5 py-0.5 rounded bg-amber-400 text-[#23084E] font-bold'
                              : active
                                ? 'text-[#5B21B6]'
                                : 'text-purple-300/80'
                          }`}
                        >
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2 shrink-0">
          <div className="flex items-center justify-between text-[10px] font-mono text-purple-200 px-1 tabular-nums">
            <span>Synced: {lastSyncedLabel}</span>
            <span>{autoRefreshSeconds > 0 ? `Auto ${autoRefreshSeconds}s` : 'Manual'}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadSnapshot(deskToken, { showToast: true })}
            disabled={loadingStore}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-purple-100 bg-white/10 hover:bg-white/15 rounded-lg transition-colors min-h-[38px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStore ? 'animate-spin' : ''}`} />
            <span>{loadingStore ? 'Refreshing...' : 'Refresh Data'}</span>
          </button>
          {onSwitchPortal && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onSwitchPortal('public')}
                className="px-2 py-1.5 text-[11px] font-medium text-purple-100 bg-white/10 hover:bg-white/15 rounded-lg transition-colors truncate"
              >
                Nalam Site
              </button>
              <button
                type="button"
                onClick={() => onSwitchPortal('admin')}
                className="px-2 py-1.5 text-[11px] font-medium text-purple-100 bg-white/10 hover:bg-white/15 rounded-lg transition-colors truncate"
              >
                Admin Portal
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setManualLoggedOut(true);
              setDeskToken(null);
              setSnapshot({
                patients: [],
                bookings: [],
                slotBlocks: [],
                invoices: [],
                clinicalNotes: [],
                expenses: [],
                initialAssessments: [],
                claimBills: [],
              });
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-purple-200 hover:text-white hover:bg-red-500/75 rounded-lg transition-colors min-h-[38px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="truncate">Sign Out ({staffName})</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Sticky Header Bar */}
        <header className="no-print sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-[#E5DDF5] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((p) => !p)}
              aria-label="Toggle clinic desk navigation"
              className="lg:hidden w-9 h-9 rounded-lg border border-[#E5DDF5] flex items-center justify-center text-[#23084E] shrink-0"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-[#5B21B6] truncate">
                {activeNavMeta.group}
              </div>
              <h1 className="font-display text-base sm:text-lg font-bold text-[#23084E] truncate">
                {activeNavMeta.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PortalGreetingPill theme={activePortalTheme} variant="light" />
            <div className="hidden xl:flex flex-col items-end text-[10px] leading-tight text-[#4D3F68] font-mono tabular-nums mr-1">
              <span className="font-semibold text-[#23084E]">Last Synced</span>
              <span>{lastSyncedLabel}</span>
            </div>

            <select
              aria-label="Auto refresh interval"
              value={autoRefreshSeconds}
              onChange={(e) => setAutoRefreshSeconds(Number(e.target.value) as 0 | 30 | 60)}
              className="hidden md:block px-2.5 py-1.5 text-xs font-medium bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg text-[#23084E] focus:outline-none focus:border-[#5B21B6] min-h-[38px]"
            >
              <option value={0}>Auto: Off</option>
              <option value={30}>Auto: 30s</option>
              <option value={60}>Auto: 60s</option>
            </select>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifDropdownOpen((v) => !v)}
                aria-label="Clinic notifications"
                className="relative inline-flex items-center justify-center w-[38px] h-[38px] rounded-lg border border-[#E5DDF5] bg-[#FAF8FF] hover:border-[#5B21B6] text-[#23084E] transition shrink-0"
              >
                <Bell className="w-4 h-4 text-[#5B21B6]" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-sm">
                    {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                  </span>
                )}
              </button>

              {notifDropdownOpen && (
                <div className="absolute right-0 mt-2 w-[320px] sm:w-[360px] rounded-2xl bg-white border border-[#E5DDF5] shadow-2xl z-50 overflow-hidden">
                  <div className="px-4 py-3 bg-[#23084E] text-white flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bell className="w-4 h-4 text-violet-200" />
                      <span className="text-xs font-bold">Alerts ({unreadNotifCount} unread)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifDropdownOpen(false);
                        setActiveTab('notifications');
                      }}
                      className="text-[11px] font-bold text-violet-200 hover:text-white underline"
                    >
                      View All
                    </button>
                  </div>
                  <div className="max-h-[300px] overflow-y-auto divide-y divide-[#E5DDF5]">
                    {clinicNotifications.slice(0, 6).length === 0 ? (
                      <div className="p-4 text-center text-xs text-[#4D3F68]">
                        No active alerts right now.
                      </div>
                    ) : (
                      clinicNotifications.slice(0, 6).map((item) => {
                        const isRead = notifReadIds.has(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleNavigateFromNotif(item)}
                            className={`w-full text-left px-4 py-3 hover:bg-[#FAF8FF] transition flex items-start gap-2.5 ${
                              isRead ? 'opacity-65' : ''
                            }`}
                          >
                            <span
                              className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                                isRead
                                  ? 'bg-slate-300'
                                  : item.severity === 'high'
                                  ? 'bg-rose-500'
                                  : 'bg-[#5B21B6]'
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-[#23084E] truncate">
                                {item.title}
                              </p>
                              <p className="text-[11px] text-[#4D3F68] truncate">{item.subtitle}</p>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                  <div className="px-4 py-2.5 bg-[#FAF8FF] border-t border-[#E5DDF5] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleMarkAllNotifsRead}
                      className="text-[11px] font-semibold text-[#4D3F68] hover:text-[#23084E]"
                    >
                      Mark all read
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifDropdownOpen(false);
                        setActiveTab('notifications');
                      }}
                      className="text-[11px] font-bold text-[#5B21B6] inline-flex items-center gap-1"
                    >
                      Open Alerts Center
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void loadSnapshot(deskToken, { showToast: true })}
              disabled={loadingStore}
              aria-label="Refresh clinic desk data"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-lg border border-[#E5DDF5] bg-[#FAF8FF] hover:border-[#5B21B6] text-[#23084E] text-xs font-semibold whitespace-nowrap shrink-0 min-h-[38px] disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#5B21B6] ${loadingStore ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">
                {loadingStore ? 'Refreshing...' : 'Refresh Data'}
              </span>
            </button>

            {deskCfg?.features?.enableSlotManagement !== false && activeTab !== 'slots' && (
              <button
                type="button"
                onClick={() => setActiveTab('slots')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5DDF5] bg-[#FAF8FF] hover:border-[#5B21B6] text-[#23084E] text-xs font-semibold whitespace-nowrap shrink-0 min-h-[38px]"
              >
                <Plus className="w-3.5 h-3.5 text-[#5B21B6]" />
                <span>Walk-In Slot</span>
              </button>
            )}

            {deskCfg?.features?.enableBillingManager !== false && (
              <button
                type="button"
                onClick={() => setActiveTab('billing')}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-[#5B21B6] to-[#6D28D9] hover:from-[#4C1D95] hover:to-[#5B21B6] text-white text-xs font-semibold rounded-lg shadow-sm transition-all whitespace-nowrap shrink-0 min-h-[38px]"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>New Bill</span>
              </button>
            )}
          </div>
        </header>

        {/* Mobile & Tablet Nav Drawer */}
        {mobileMenuOpen && (
          <div className="no-print lg:hidden bg-[#23084E] text-white px-4 py-4 border-b border-white/10 max-h-[calc(100dvh-4rem)] overflow-y-auto space-y-4">
            {navGroups.map((group) => (
              <div key={group} className="space-y-2">
                <div className="text-[10px] font-semibold tracking-wider text-purple-300 uppercase px-1">
                  {group}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {deskNavTabs
                    .filter((t) => t.group === group)
                    .map((item) => {
                      const Icon = item.icon;
                      const active = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setActiveTab(item.id);
                            setMobileMenuOpen(false);
                          }}
                          className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-medium min-h-[44px] ${
                            active
                              ? 'bg-white text-[#23084E] font-semibold'
                              : 'bg-white/10 text-purple-100 hover:bg-white/15'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {typeof item.count === 'number' && (
                            <span className="font-mono text-[11px] tabular-nums opacity-80">
                              {item.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                </div>
              </div>
            ))}
            <div className="pt-2 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-mono text-purple-200">
                <span>Synced: {lastSyncedLabel}</span>
                <div className="flex items-center gap-1">
                  {([0, 30, 60] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setAutoRefreshSeconds(sec)}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        autoRefreshSeconds === sec
                          ? 'bg-white text-[#23084E]'
                          : 'bg-white/10 text-purple-200'
                      }`}
                    >
                      {sec === 0 ? 'Manual' : `${sec}s`}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void loadSnapshot(deskToken, { showToast: true });
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-purple-100 bg-white/10 hover:bg-white/15 rounded-lg min-h-[44px]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingStore ? 'animate-spin' : ''}`} />
                  <span>Refresh Data</span>
                </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setManualLoggedOut(true);
                  setDeskToken(null);
                  setSnapshot({
                    patients: [],
                    bookings: [],
                    slotBlocks: [],
                    invoices: [],
                    clinicalNotes: [],
                    expenses: [],
                    initialAssessments: [],
                    claimBills: [],
                  });
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-white bg-red-600/80 hover:bg-red-600 rounded-lg min-h-[44px]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out ({staffName})</span>
              </button>
              </div>
              {onSwitchPortal && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onSwitchPortal('public');
                    }}
                    className="px-3 py-2 text-xs font-medium text-purple-100 bg-white/10 hover:bg-white/15 rounded-lg"
                  >
                    Nalam Site
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onSwitchPortal('admin');
                    }}
                    className="px-3 py-2 text-xs font-medium text-purple-100 bg-white/10 hover:bg-white/15 rounded-lg"
                  >
                    Admin Portal
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Workspace Canvas */}
        <main className="flex-1 max-w-[1240px] w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
          {/* Doctor/Owner Governance Notice & Global Quick Patient Search */}
          <div className="no-print space-y-3">
            {deskCfg?.deskNotice && (
              <div className="bg-[#F3EEFC] border border-[#E5DDF5] rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#23084E]">
                <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-[#5B21B6] shrink-0 mt-0.5 sm:mt-0" />
                  <div className="min-w-0">
                    <span className="font-semibold">Doctor &amp; Owner Protocol: </span>
                    <span className="text-[#4D3F68]">{deskCfg.deskNotice}</span>
                  </div>
                </div>
                <span className="hidden md:inline font-mono text-[11px] tabular-nums text-[#5B21B6] whitespace-nowrap shrink-0">
                  {todayStr} · {device.category.toUpperCase()}
                </span>
              </div>
            )}

            <div className="bg-white border border-[#E5DDF5] rounded-xl p-3.5 sm:p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-[#5B21B6] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={globalPatientLookup}
                    onChange={(e) => setGlobalPatientLookup(e.target.value)}
                    placeholder="Quick Search Registered Patient (Name, KN-PT-XXXX, Phone, Condition, Doctor) to view full 360° profile..."
                    className="w-full pl-10 pr-3 py-2 text-xs sm:text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6]"
                  />
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-3 text-xs text-[#4D3F68] shrink-0">
                  <span className="font-mono tabular-nums whitespace-nowrap">
                    {snapshot.patients.length} Registered Patient(s)
                  </span>
                </div>
              </div>

              {globalLookupMatches.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
                  {globalLookupMatches.map((pt) => {
                    const summary = patientHistoryById[pt.id];
                    const ptDue = summary?.outstandingDue || 0;
                    const ptIaCount = summary?.assessments.length || 0;
                    return (
                      <div
                        key={pt.id}
                        className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs space-y-2 min-w-0"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-bold text-[#23084E] truncate">
                            <span className="font-mono text-[#5B21B6] shrink-0">
                              {pt.patientCode}
                            </span>
                            <span className="truncate">· {pt.fullName}</span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                              summary?.isReturning
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-[#F3EEFC] text-[#5B21B6]'
                            }`}
                          >
                            {summary?.isReturning
                              ? `Returning · ${summary.totalVisits} Visits`
                              : 'New Intake'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#4D3F68] font-mono tabular-nums truncate">
                          {pt.phone} · Last: {summary?.lastVisitRelative || pt.lastVisitDate} ·{' '}
                          {ptIaCount} IA{ptDue > 0 ? ` · Due ${formatMoney(currency, ptDue)}` : ''}
                        </div>
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setHistoryPatient(pt);
                              setGlobalPatientLookup('');
                            }}
                            className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#23084E] hover:bg-[#170536] text-white text-[11px] font-semibold"
                          >
                            <History className="w-3 h-3" />
                            Last History
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setViewingPatient(pt);
                              setGlobalPatientLookup('');
                            }}
                            className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] text-[11px] font-semibold"
                          >
                            <Eye className="w-3 h-3 text-[#5B21B6]" />
                            360° Details
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Publish-Safe Warning / Post-Publish Cloud Restore Banner */}
          {authReady && !loadingStore && !canSyncWithFirestore(isAdmin) && (() => {
            const localCount =
              snapshot.patients.length +
              snapshot.bookings.length +
              snapshot.invoices.length +
              (snapshot.claimBills?.length || 0);
            return (
              <div className="no-print bg-amber-50 border-2 border-amber-400 rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <ShieldCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-950 space-y-1">
                    <div className="font-display text-sm font-bold text-[#23084E]">
                      {localCount > 0
                        ? `Warning: ${localCount} Local Record(s) Not Yet Synced Before Publish`
                        : 'Just Published or Opened on a New Browser? Restore Your Clinic Data Here'}
                    </div>
                    <p className="leading-relaxed">
                      {localCount > 0 ? (
                        <>
                          Publishing creates a fresh container, so records saved only in this
                          preview browser will be lost after Publish unless mirrored to{' '}
                          <strong>Google Cloud Firestore</strong>. Click{' '}
                          <strong>Connect Google &amp; Sync Now</strong> (or Download JSON Backup)
                          before clicking Publish.
                        </>
                      ) : (
                        <>
                          Publishing creates a fresh server container, so your saved patients,
                          bills, claim bills, assessments, and bookings live safely in{' '}
                          <strong>Google Cloud Firestore</strong>. Connect your authorized clinic
                          Google account ({PRIMARY_ADMIN_EMAIL}) to restore all records immediately.
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    className="px-4 py-2 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold whitespace-nowrap"
                  >
                    {user
                      ? 'Switch Authorized Google Account'
                      : localCount > 0
                        ? 'Connect Google & Sync Now'
                        : 'Connect Google & Restore Cloud Data'}
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Cloud Persistence, Recovery & JSON Backup Strip */}
          <div
            className={`no-print rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs border ${
              canSyncWithFirestore(isAdmin)
                ? 'bg-white border-emerald-200'
                : 'bg-amber-50/70 border-amber-300'
            }`}
          >
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <Cloud
                className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
                  canSyncWithFirestore(isAdmin) ? 'text-emerald-700' : 'text-amber-700'
                }`}
              />
              <div className="text-[#4D3F68] min-w-0">
                <strong className="text-[#23084E]">
                  {canSyncWithFirestore(isAdmin)
                    ? 'Multi-Device Live & Publish-Safe Cloud Sync Active:'
                    : 'Local Container Only (Connect Google Before Publish):'}
                </strong>{' '}
                {canSyncWithFirestore(isAdmin)
                  ? `${snapshot.patients.length} patients · ${snapshot.bookings.length} bookings · ${snapshot.invoices.length} invoices mirrored in real time to Cloud Firestore across every computer, device, and publish${
                      lastRecoveredCount > 0
                        ? ` (${lastRecoveredCount} recovered from online bookings)`
                        : ''
                    }.`
                  : user && !isAdmin
                    ? `Signed in as ${user.email}. Share your Firebase User UID with the Root Admin to authorize specialist access:`
                    : 'Records added right now are local only and will reset when you Publish. Connect your clinic Google account to save & restore permanently via Cloud Firestore.'}
                {user && !isAdmin && (
                  <span className="mt-1 inline-flex flex-wrap items-center gap-1.5 px-2 py-0.5 rounded bg-[#FAF8FF] border border-[#E5DDF5] ml-0 sm:ml-2">
                    <span className="font-semibold text-[#23084E]">UID:</span>
                    <code className="font-mono text-[#5B21B6] select-all">{user.uid}</code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(user.uid).then(() => {
                          setCopiedUid(true);
                          window.setTimeout(() => setCopiedUid(false), 2000);
                        });
                      }}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#23084E] font-semibold"
                    >
                      {copiedUid ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-700" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy UID</span>
                        </>
                      )}
                    </button>
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {authReady && (!user || !isAdmin) && (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="px-3.5 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white font-semibold whitespace-nowrap shrink-0"
                >
                  {user ? 'Switch Google Account' : 'Connect Google Account'}
                </button>
              )}
              <button
                type="button"
                disabled={cloudSyncBusy || loadingStore}
                onClick={() => void loadSnapshot(deskToken, { showToast: true })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5DDF5] bg-white hover:border-[#5B21B6] text-[#23084E] font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#5B21B6] ${cloudSyncBusy || loadingStore ? 'animate-spin' : ''}`}
                />
                <span>{cloudSyncBusy ? 'Syncing...' : 'Sync & Recover Old Data'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadDeskBackupJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5DDF5] bg-white hover:border-[#5B21B6] text-[#23084E] font-semibold whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-[#5B21B6]" />
                <span>Download Backup</span>
              </button>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#23084E] hover:bg-[#170536] text-white font-semibold cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>Import Backup (.json)</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => void handleImportDeskBackupJson(e)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {pendingOnlineCount > 0 && activeTab !== 'online' && (
            <div className="no-print bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950">
              <div className="flex items-center gap-2.5">
                <CalendarCheck2 className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  <strong className="font-mono tabular-nums">{pendingOnlineCount}</strong> online patient booking(s) awaiting Clinic confirmation &amp; automatic WhatsApp ticket dispatch.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('online')}
                className="px-3.5 py-1.5 rounded-lg bg-[#23084E] hover:bg-[#170536] text-white font-semibold whitespace-nowrap shrink-0"
              >
                Review &amp; Confirm Bookings
              </button>
            </div>
          )}

          {/* Toast Feedback */}
          {actionToast && (
            <div
              role="status"
              className={`no-print rounded-xl px-4 py-3 border text-xs font-medium flex items-center gap-2 ${
                actionToast.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {actionToast.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{actionToast.text}</span>
            </div>
          )}

          {/* TAB 0: ONLINE USER BOOKINGS, CONFIRMATION & WHATSAPP TICKET DISPATCH */}
          {activeTab === 'online' && (
            <ClinicOnlineBookingsTab
              cms={cms}
              deskToken={deskToken}
              appointments={onlineAppointments}
              snapshot={snapshot}
              setSnapshot={setSnapshot}
              patientHistoryById={patientHistoryById}
              patientLookupByPhone={patientLookupByPhone}
              currency={currency}
              onNotify={notify}
              onOpenLastHistory={(pt) => setHistoryPatient(pt)}
              onOpenFullProfile={(pt) => setViewingPatient(pt)}
              onJumpToAssessment={jumpPatientToAssessment}
              onJumpToClinical={jumpPatientToClinical}
              onJumpToBill={jumpPatientToBill}
              onSelectBillingPrefill={(apt, linkedPt) => {
                setBillForm((prev) => ({
                  ...prev,
                  patientId: linkedPt?.id || '',
                  patientCode: linkedPt?.patientCode || apt.bookingCode,
                  patientName: apt.patientName,
                  patientPhone: apt.patientPhone,
                  serviceId: apt.serviceId || prev.serviceId,
                  visitDate: apt.appointmentDate || prev.visitDate,
                }));
                setActiveTab('billing');
              }}
            />
          )}

          {/* TAB 1: QUEUE & SHIFT OVERVIEW */}
          {activeTab === 'queue' && (
            <div className={printMode === 'shift' ? 'printable-clinic-report space-y-6' : 'space-y-6'}>
              {/* Shift KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between text-xs text-[#4D3F68] mb-2">
                  <span>Registered Patients</span>
                  <Users className="w-4 h-4 text-[#5B21B6]" />
                </div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-[#23084E] tabular-nums">
                  {metrics.totalPatients}
                </div>
              </div>

              <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between text-xs text-[#4D3F68] mb-2">
                  <span>Today's Desk Queue</span>
                  <Clock className="w-4 h-4 text-[#5B21B6]" />
                </div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-[#23084E] tabular-nums">
                  {metrics.todayQueueActive}
                </div>
                <div className="text-[11px] text-[#5B21B6] mt-0.5">
                  {metrics.todayCompleted} completed today
                </div>
              </div>

              <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between text-xs text-[#4D3F68] mb-2">
                  <span>Today's Collection</span>
                  <IndianRupee className="w-4 h-4 text-emerald-700" />
                </div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums">
                  {formatMoney(currency, metrics.todayCollected)}
                </div>
                <div className="text-[11px] text-[#4D3F68] mt-0.5">
                  Total collected: {formatMoney(currency, metrics.totalRevenue)}
                </div>
              </div>

              <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between text-xs text-[#4D3F68] mb-2">
                  <span>Pending Balances</span>
                  <Wallet className="w-4 h-4 text-amber-700" />
                </div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-amber-700 tabular-nums">
                  {formatMoney(currency, metrics.totalOutstanding)}
                </div>
                <div className="text-[11px] text-[#4D3F68] mt-0.5">
                  Open installments & dues
                </div>
              </div>
            </div>

            {/* Shift Payment Mode Breakdown + Print Button */}
            <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-display text-base font-bold text-[#23084E]">
                  Today&apos;s Payment Mode Shift Summary ({todayStr})
                </h2>
                <button
                  type="button"
                  onClick={() => triggerPrint('shift')}
                  className="no-print inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#23084E] hover:bg-[#3B0F7A] text-white text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px]"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Shift Summary</span>
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {(['Cash', 'UPI', 'Card', 'Bank Transfer', 'Insurance'] as PaymentMethod[]).map(
                  (method) => (
                    <div
                      key={method}
                      className="px-3.5 py-2.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] flex flex-col justify-between gap-1"
                    >
                      <span className="text-[11px] font-medium text-[#4D3F68]">{method}</span>
                      <span className="font-mono text-sm font-bold text-[#23084E] tabular-nums">
                        {formatMoney(currency, metrics.methodTotals[method] || 0)}
                      </span>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Instant Digital QR Pass & Walk-In Check-In Verifier */}
            <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-[#5B21B6]" />
                  <div>
                    <h2 className="font-display text-sm font-bold text-[#23084E]">
                      Instant QR Pass &amp; Booking Verification Check-In
                    </h2>
                    <p className="text-[11px] text-[#4D3F68]">
                      Scan/paste an online patient&apos;s QR Pass link or enter a Desk Booking Code / Phone to verify and bill immediately.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 w-full sm:w-80">
                  <input
                    type="search"
                    value={qrScanInput}
                    onChange={(e) => setQrScanInput(e.target.value)}
                    placeholder="Paste QR URL or KN-DSK-..."
                    className="flex-1 px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                  />
                </div>
              </div>

              {qrCheckResult?.kind === 'qr_url' && (
                <div
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                    qrCheckResult.parsed.validSignature
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  <div>
                    <div className="font-bold">
                      {qrCheckResult.parsed.validSignature
                        ? `Verified Digital Pass · ${qrCheckResult.parsed.bookingCode}`
                        : `Invalid / Tampered Pass Signature (${qrCheckResult.parsed.bookingCode})`}
                    </div>
                    <div className="mt-0.5">
                      {qrCheckResult.parsed.patientName} · {qrCheckResult.parsed.serviceTitle} ·{' '}
                      <span className="font-mono">
                        {qrCheckResult.parsed.appointmentDate} · {qrCheckResult.parsed.timeSlot}
                      </span>
                    </div>
                  </div>
                  {qrCheckResult.parsed.validSignature &&
                    deskCfg?.features?.enableBillingManager !== false && (
                      <button
                        type="button"
                        onClick={() => {
                          setBillForm((prev) => ({
                            ...prev,
                            patientId: '',
                            patientCode: qrCheckResult.parsed.bookingCode,
                            patientName: qrCheckResult.parsed.patientName,
                            visitDate:
                              qrCheckResult.parsed.appointmentDate || prev.visitDate,
                          }));
                          setActiveTab('billing');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#5B21B6] text-white font-semibold shrink-0"
                      >
                        Create Bill for Pass
                      </button>
                    )}
                </div>
              )}

              {qrCheckResult?.kind === 'desk_booking' && (
                <div className="p-3.5 rounded-xl border border-[#D5C7F2] bg-[#F3EEFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold text-[#23084E]">
                      Matched Desk Booking · {qrCheckResult.booking.bookingCode} (
                      {qrCheckResult.booking.visitType})
                    </div>
                    <div className="text-[#4D3F68] mt-0.5">
                      {qrCheckResult.booking.patientName} ({qrCheckResult.booking.patientPhone}) ·{' '}
                      {qrCheckResult.booking.appointmentDate} · {qrCheckResult.booking.timeSlot}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {qrCheckResult.booking.queueStatus !== 'in_session' && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleQueueStatusChange(
                            qrCheckResult.booking.id,
                            'in_session'
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                      >
                        Move to Therapy
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setBillForm((prev) => ({
                          ...prev,
                          patientId: qrCheckResult.booking.patientId || '',
                          patientCode: 'WALK-IN',
                          patientName: qrCheckResult.booking.patientName,
                          patientPhone: qrCheckResult.booking.patientPhone,
                          serviceId: qrCheckResult.booking.serviceId || prev.serviceId,
                        }));
                        setActiveTab('billing');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#5B21B6] text-white font-semibold"
                    >
                      Bill Patient
                    </button>
                  </div>
                </div>
              )}

              {qrCheckResult?.kind === 'not_found' && (
                <div className="text-xs text-[#4D3F68] bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl px-3 py-2">
                  No desk booking or valid QR pass URL matched that input yet.
                </div>
              )}
            </div>

            {/* Today's Live Clinic Queue */}
            <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#23084E]">
                    Active Clinic Queue & Walk-In Flow
                  </h2>
                  <p className="text-xs text-[#4D3F68]">
                    Move patients through check-in, physiotherapy session, billing, and digital QR passes.
                  </p>
                </div>
                <div className="no-print flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('finalized')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Final Submitted ({finalSubmittedBookings.length})</span>
                  </button>
                  {deskCfg?.features?.enableSlotManagement !== false && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setUseCustomWalkInSlot(false);
                          setActiveTab('slots');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#5B21B6] text-xs font-semibold"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Walk-In
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUseCustomWalkInSlot(true);
                          setSelectedWalkInSlotKey('');
                          setActiveTab('slots');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        Custom Walk-In Slot
                      </button>
                    </>
                  )}
                  {deskCfg?.features?.enableBillingManager !== false && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('billing')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      New Bill
                    </button>
                  )}
                </div>
              </div>

              {activeQueueBookings.length === 0 ? (
                <div className="text-center py-10 text-sm text-[#4D3F68] bg-[#FAF8FF] rounded-xl border border-dashed border-[#E5DDF5] space-y-2">
                  <div>
                    {finalSubmittedBookings.length > 0
                      ? `All ${finalSubmittedBookings.length} booking(s) have been Final Submitted and moved to Final Submitted Visits.`
                      : 'No active desk or walk-in bookings in the queue. Use Slots & Walk-Ins to add patients.'}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {finalSubmittedBookings.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('finalized')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Open Final Submitted Visits ({finalSubmittedBookings.length})</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('patients')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Register Patient</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {activeQueueBookings.slice(0, 50).map((b) => {
                    const badge = QUEUE_LABELS[b.queueStatus];
                    const cleanPhone10 = b.patientPhone.replace(/\D+/g, '').slice(-10);
                    const linkedPatient =
                      (b.patientId && snapshot.patients.find((p) => p.id === b.patientId)) ||
                      (cleanPhone10.length >= 7 ? patientLookupByPhone[cleanPhone10] : undefined);
                    const ptSummary = linkedPatient
                      ? patientHistoryById[linkedPatient.id]
                      : undefined;
                    return (
                      <div
                        key={b.id}
                        className="border border-[#E5DDF5] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-[#FAF8FF]/60"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[#23084E]">
                              {b.bookingCode}
                            </span>
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${badge.style}`}
                            >
                              {badge.label}
                            </span>
                            <span className="text-[11px] font-medium text-[#5B21B6] bg-white px-2 py-0.5 rounded-md border border-[#E5DDF5]">
                              {b.visitType}
                            </span>
                            {linkedPatient && ptSummary?.isReturning && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                                <History className="w-3 h-3" />
                                Already Treated · {ptSummary.totalVisits} Visits (Last:{' '}
                                {ptSummary.lastVisitRelative})
                              </span>
                            )}
                            <span className="font-mono text-xs text-[#4D3F68]">
                              {b.appointmentDate} · {b.timeSlot}
                            </span>
                          </div>
                          <div className="font-semibold text-sm text-[#170F26]">
                            {b.patientName}{' '}
                            <span className="font-mono text-xs font-normal text-[#4D3F68]">
                              ({b.patientPhone})
                            </span>
                          </div>
                          <div className="text-xs text-[#4D3F68]">
                            {b.serviceTitle} · Pain {b.painScore}/10
                            {b.isPostFracture ? ' · Post-Fracture Protocol' : ''}
                            {ptSummary?.lastClinicalNote
                              ? ` · Prev SOAP: ${ptSummary.lastClinicalNote.plan || ptSummary.lastClinicalNote.assessment}`
                              : ''}
                          </div>
                        </div>

                        <div className="no-print flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Queue status for ${b.patientName}`}
                            value={b.queueStatus}
                            onChange={(e) =>
                              void handleQueueStatusChange(b.id, e.target.value as QueueStatus)
                            }
                            className="px-2.5 py-2 text-xs font-semibold bg-white border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6]"
                          >
                            <option value="waiting">Waiting</option>
                            <option value="checked_in">Checked In</option>
                            <option value="in_session">In Therapy</option>
                            <option value="completed">Completed</option>
                            <option value="cancelled">Cancelled</option>
                          </select>

                          {linkedPatient && (
                            <button
                              type="button"
                              onClick={() => setHistoryPatient(linkedPatient)}
                              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[#23084E] hover:bg-[#170536] text-xs font-semibold text-white"
                            >
                              <History className="w-3.5 h-3.5" />
                              <span>Last History</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setActivePassModal({
                                bookingCode: b.bookingCode,
                                patientName: b.patientName,
                                patientPhone: b.patientPhone,
                                serviceTitle: b.serviceTitle,
                                appointmentDate: b.appointmentDate,
                                timeSlot: b.timeSlot,
                                painScore: b.painScore,
                                isPostFracture: b.isPostFracture,
                                status: b.visitType,
                                brandName: cms.clinicProfile.brandName.en,
                                specialistName: cms.clinicProfile.specialistName.en,
                                clinicAddress: cms.clinicProfile.locationValue.en,
                                clinicPhone: cms.clinicProfile.phoneValue,
                                logoUrl: cms.media?.logo,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#5B21B6]"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>Pass</span>
                          </button>

                          {deskCfg?.features?.enableBillingManager !== false && (
                            <button
                              type="button"
                              onClick={() => {
                                setBillForm((prev) => ({
                                  ...prev,
                                  patientId: linkedPatient?.id || b.patientId || '',
                                  patientCode: linkedPatient?.patientCode || 'WALK-IN',
                                  patientName: b.patientName,
                                  patientPhone: b.patientPhone,
                                  serviceId: b.serviceId || prev.serviceId,
                                  packageType:
                                    b.visitType === 'Home Visit' ? 'Home Visit' : 'Single Session',
                                  visitDate: b.appointmentDate,
                                }));
                                setActiveTab('billing');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[#5B21B6] text-white text-xs font-semibold hover:bg-[#4C1D95]"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              <span>Bill</span>
                            </button>
                          )}

                          <div className="flex flex-col gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleFinalSubmitBooking(b, true)}
                              title="Mark final submitted and move to Final Submitted Visits menu"
                              className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Final Submit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPatientForm((prev) => ({
                                  ...prev,
                                  fullName: b.patientName || prev.fullName,
                                  phone: b.patientPhone || prev.phone,
                                  serviceId: b.serviceId || prev.serviceId,
                                  painScore: b.painScore || prev.painScore,
                                  isPostFracture: Boolean(b.isPostFracture),
                                  notes: b.notes || prev.notes,
                                }));
                                setActiveTab('patients');
                              }}
                              title="Open Patient Registration pre-filled with this booking"
                              className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[#F3EEFC] hover:bg-[#E5DDF5] border border-[#D5C7F2] text-[#23084E] text-[11px] font-semibold"
                            >
                              <UserPlus className="w-3.5 h-3.5 text-[#5B21B6]" />
                              <span>Register Patients</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => setEditingBooking(b)}
                            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setConfirmDeleteBooking(b)}
                            aria-label={`Delete booking ${b.bookingCode}`}
                            className="inline-flex items-center justify-center p-2 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 1B: FINAL SUBMITTED VISITS REGISTER */}
        {activeTab === 'finalized' && (
          <ClinicFinalVisitsTab
            bookings={snapshot.bookings}
            patients={snapshot.patients}
            cms={cms}
            billingEnabled={deskCfg?.features?.enableBillingManager !== false}
            onRestoreToQueue={(b) => handleFinalSubmitBooking(b, false)}
            onDeleteBooking={(b) => setConfirmDeleteBooking(b)}
            onViewPass={(b) =>
              setActivePassModal({
                bookingCode: b.bookingCode,
                patientName: b.patientName,
                patientPhone: b.patientPhone,
                serviceTitle: b.serviceTitle,
                appointmentDate: b.appointmentDate,
                timeSlot: b.timeSlot,
                painScore: b.painScore,
                isPostFracture: b.isPostFracture,
                status: b.visitType,
                brandName: cms.clinicProfile.brandName.en,
                specialistName: cms.clinicProfile.specialistName.en,
                clinicAddress: cms.clinicProfile.locationValue.en,
                clinicPhone: cms.clinicProfile.phoneValue,
                logoUrl: cms.media?.logo,
              })
            }
            onViewHistory={(pt) => setHistoryPatient(pt)}
            onCreateBill={(b, linkedPatient) => {
              setBillForm((prev) => ({
                ...prev,
                patientId: linkedPatient?.id || b.patientId || '',
                patientCode: linkedPatient?.patientCode || 'WALK-IN',
                patientName: b.patientName,
                patientPhone: b.patientPhone,
                serviceId: b.serviceId || prev.serviceId,
                packageType: b.visitType === 'Home Visit' ? 'Home Visit' : 'Single Session',
                visitDate: b.appointmentDate,
              }));
              setActiveTab('billing');
            }}
            onBackToQueue={() => setActiveTab('queue')}
            onPrintReport={() => triggerPrint('shift')}
            onNotify={notify}
          />
        )}

        {/* TAB 2A: DEDICATED NEW PATIENT REGISTRATION */}
        {activeTab === 'patients' && (
          <div className="max-w-4xl mx-auto space-y-5">
            {lastRegisteredPatient && (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-emerald-950">
                      Registered: {lastRegisteredPatient.fullName} ({lastRegisteredPatient.patientCode})
                    </p>
                    <p className="text-xs text-emerald-800/85 mt-0.5">
                      {lastRegisteredPatient.primaryCondition} • {lastRegisteredPatient.packageName}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setPatientSearch(lastRegisteredPatient.patientCode);
                      setActiveTab('existing_patients');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#23084E] hover:bg-[#3A1478] text-white text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Existing Patients
                  </button>
                  <button
                    type="button"
                    onClick={() => jumpPatientToAssessment(lastRegisteredPatient)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-100 text-xs font-bold"
                  >
                    Assessment
                  </button>
                  <button
                    type="button"
                    onClick={() => jumpPatientToBill(lastRegisteredPatient)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    Bill Now
                  </button>
                  <button
                    type="button"
                    onClick={() => setLastRegisteredPatient(null)}
                    aria-label="Dismiss registered confirmation"
                    className="p-1.5 rounded-lg text-emerald-800 hover:bg-emerald-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <div className="min-w-0 bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#23084E]">
                    New Patient Registration
                  </h2>
                  <p className="text-xs text-[#4D3F68]">
                    Auto-assigns a permanent Patient ID (KN-PT-XXXX) &amp; moves the patient straight into Existing Patients.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('existing_patients')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-bold text-[#23084E]"
                >
                  <Users className="w-3.5 h-3.5 text-[#5B21B6]" />
                  Existing Patients ({snapshot.patients.length})
                  <ArrowRight className="w-3.5 h-3.5 text-[#5B21B6]" />
                </button>
              </div>

              {/* AI Intake Shorthand Smart Fill */}
              <div className="rounded-2xl bg-gradient-to-br from-[#FAF8FF] via-violet-50/70 to-white border border-[#5B21B6]/20 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#23084E] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#5B21B6]" />
                    AI Intake Auto-Fill (Paste WhatsApp / Referral Note or Speak)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleToggleIntakeVoice}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                        aiIntakeListening
                          ? 'bg-rose-600 text-white border-rose-600 animate-pulse'
                          : 'bg-white text-[#23084E] border-[#E5DDF5] hover:border-[#5B21B6]'
                      }`}
                    >
                      {aiIntakeListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                      {aiIntakeListening ? 'Stop Mic' : 'Voice'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleAiIntakeFill()}
                      disabled={aiIntakeBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-[11px] font-bold disabled:opacity-60"
                    >
                      {aiIntakeBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                      Auto-Fill Form
                    </button>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={aiIntakeText}
                  onChange={(e) => setAiIntakeText(e.target.value)}
                  placeholder='Example: "Ramesh Kumar 52M 9840123456 ref Dr. Sundar, right shoulder stiffness 3 months pain 7/10 diabetic, wants 5-session pack"'
                  className="w-full px-3 py-2 text-xs bg-white border border-[#E5DDF5] rounded-xl text-[#23084E] focus:outline-none focus:ring-2 focus:ring-[#5B21B6]/25"
                />
              </div>

              {snapshot.patients.length > 0 && (
                <div className="mb-4 p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#23084E] flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-[#5B21B6]" />
                      Quick Check: View Patient Last History
                    </span>
                    <span className="text-[11px] text-[#4D3F68]">
                      {snapshot.patients.length} registered
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      aria-label="Select patient to view last history"
                      value={quickHistoryPatientId || snapshot.patients[0]?.id || ''}
                      onChange={(e) => setQuickHistoryPatientId(e.target.value)}
                      className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                    >
                      {snapshot.patients.map((pt) => (
                        <option key={pt.id} value={pt.id}>
                          {pt.patientCode} · {pt.fullName} ({pt.phone})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = quickHistoryPatientId || snapshot.patients[0]?.id;
                        const target = snapshot.patients.find((p) => p.id === targetId);
                        if (target) setHistoryPatient(target);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#23084E] hover:bg-[#170536] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      <History className="w-3.5 h-3.5" />
                      View Last History
                    </button>
                  </div>
                </div>
              )}

              {showNewPatientForm && (
                <form onSubmit={(e) => void handleRegisterPatient(e)} className="space-y-3.5">
                  {alreadyRegisteredMatches.length > 0 && (
                    <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                          <History className="w-4 h-4 text-emerald-700 shrink-0" />
                          Already Treated / Returning Patient Detected
                        </div>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-600 text-white">
                          Skip Duplicate Intake
                        </span>
                      </div>
                      <div className="space-y-2">
                        {alreadyRegisteredMatches.map((m) => {
                          const mSummary = patientHistoryById[m.id];
                          return (
                            <div
                              key={m.id}
                              className="bg-white p-3 rounded-lg border border-emerald-200 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="font-mono font-bold text-[#5B21B6]">
                                    {m.patientCode}
                                  </span>{' '}
                                  <strong className="text-[#23084E]">{m.fullName}</strong>{' '}
                                  <span className="font-mono text-[#4D3F68]">({m.phone})</span>
                                </div>
                                <span className="font-mono text-[11px] font-semibold text-emerald-800 tabular-nums">
                                  {mSummary?.totalVisits || 0} Visits · Last:{' '}
                                  {mSummary?.lastVisitRelative || m.lastVisitDate}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#4D3F68] flex flex-wrap items-center gap-x-3 gap-y-1">
                                <span>
                                  Condition:{' '}
                                  <strong className="text-[#23084E]">
                                    {m.primaryCondition || 'Orthopedic Care'}
                                  </strong>
                                </span>
                                <span className="font-mono">
                                  Sessions: {m.completedSessions}/{m.totalSessions}
                                </span>
                                {mSummary && (
                                  <span className="font-mono">
                                    Pain: {mSummary.initialPain} → {mSummary.latestPain}/10
                                  </span>
                                )}
                                {mSummary && mSummary.outstandingDue > 0 && (
                                  <span className="font-mono font-bold text-amber-700">
                                    Due: {formatMoney(currency, mSummary.outstandingDue)}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setHistoryPatient(m)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#23084E] text-white font-semibold"
                                >
                                  <History className="w-3 h-3" />
                                  View Last History
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setViewingPatient(m)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FAF8FF] border border-[#E5DDF5] text-[#23084E] font-semibold"
                                >
                                  <Eye className="w-3 h-3 text-[#5B21B6]" />
                                  360° Chart
                                </button>
                                {deskCfg?.features?.enableSlotManagement !== false && (
                                  <button
                                    type="button"
                                    onClick={() => jumpPatientToWalkIn(m)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F3EEFC] text-[#5B21B6] font-semibold"
                                  >
                                    <Calendar className="w-3 h-3" />
                                    Book Follow-Up
                                  </button>
                                )}
                                {deskCfg?.features?.enableBillingManager !== false && (
                                  <button
                                    type="button"
                                    onClick={() => jumpPatientToBill(m)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#5B21B6] text-white font-semibold"
                                  >
                                    <Receipt className="w-3 h-3" />
                                    New Bill
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#23084E] mb-1">
                        Patient Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={patientForm.fullName}
                        onChange={(e) =>
                          setPatientForm((p) => ({ ...p, fullName: e.target.value }))
                        }
                        placeholder="e.g. Meenakshi Sundaram"
                        className="w-full px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#23084E] mb-1">
                        Phone Number *
                      </label>
                      <input
                        type="tel"
                        required
                        minLength={7}
                        value={patientForm.phone}
                        onChange={(e) =>
                          setPatientForm((p) => ({ ...p, phone: e.target.value }))
                        }
                        placeholder="+91 98400 00000"
                        className="w-full px-3 py-2.5 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#23084E] mb-1">
                        Date of Registration *
                      </label>
                      <input
                        type="date"
                        required
                        max={todayStr}
                        value={patientForm.registrationDate}
                        onChange={(e) =>
                          setPatientForm((p) => ({ ...p, registrationDate: e.target.value }))
                        }
                        className="w-full px-3 py-2.5 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                      />
                    </div>

                    <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#23084E] mb-1">
                          Date of Birth <span className="font-normal text-[#4D3F68]">(Auto-Age)</span>
                        </label>
                        <input
                          type="date"
                          max={todayStr}
                          value={patientForm.dateOfBirth}
                          onChange={(e) => {
                            const dob = e.target.value;
                            const calcAge = calculateAgeFromDob(dob);
                            setPatientForm((p) => ({
                              ...p,
                              dateOfBirth: dob,
                              age: calcAge !== null ? String(calcAge) : p.age,
                            }));
                          }}
                          className="w-full px-3 py-2.5 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-semibold text-[#23084E]">
                            Age (Yrs)
                          </label>
                          {patientForm.dateOfBirth && (
                            <span className="text-[10px] font-semibold text-emerald-700">
                              Auto from DOB
                            </span>
                          )}
                        </div>
                        <input
                          type="number"
                          min={1}
                          max={115}
                          value={patientForm.age}
                          onChange={(e) =>
                            setPatientForm((p) => ({
                              ...p,
                              age: e.target.value,
                              dateOfBirth: '',
                            }))
                          }
                          className="w-full px-3 py-2.5 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#23084E] mb-1">
                          Gender
                        </label>
                        <select
                          value={patientForm.gender}
                          onChange={(e) =>
                            setPatientForm((p) => ({
                              ...p,
                              gender: e.target.value as 'Female' | 'Male' | 'Other',
                            }))
                          }
                          className="w-full px-2.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                        >
                          <option value="Female">Female</option>
                          <option value="Male">Male</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#23084E] mb-1">
                        Referred By (Doctor / Self)
                      </label>
                      <input
                        type="text"
                        value={patientForm.referredBy}
                        onChange={(e) =>
                          setPatientForm((p) => ({ ...p, referredBy: e.target.value }))
                        }
                        placeholder="e.g. Dr. Ramesh (Ortho)"
                        className="w-full px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#23084E] mb-1">
                        Email (Optional)
                      </label>
                      <input
                        type="email"
                        value={patientForm.email}
                        onChange={(e) =>
                          setPatientForm((p) => ({ ...p, email: e.target.value }))
                        }
                        placeholder="patient@email.com"
                        className="w-full px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#23084E] mb-1">
                        Residential Address
                      </label>
                      <input
                        type="text"
                        value={patientForm.address}
                        onChange={(e) =>
                          setPatientForm((p) => ({ ...p, address: e.target.value }))
                        }
                        placeholder="Locality / City"
                        className="w-full px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                      />
                    </div>

                    <div className="sm:col-span-2 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-xs font-semibold text-[#23084E]">
                          Orthopedic Discipline
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setShowCustomDisciplineForm((prev) =>
                              prev === 'intake' ? null : 'intake'
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F3EEFC] hover:bg-[#E5DDF5] border border-[#D5C7F2] text-[11px] font-semibold text-[#5B21B6]"
                        >
                          <Plus className="w-3 h-3" />
                          {showCustomDisciplineForm === 'intake' ? 'Close Custom' : 'Add Custom'}
                        </button>
                      </div>
                      <select
                        value={patientForm.serviceId}
                        onChange={(e) =>
                          setPatientForm((p) => ({ ...p, serviceId: e.target.value }))
                        }
                        className="w-full px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                      >
                        {cms.services.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.number}. {s.title.en}
                            {s.active === false ? ' (Custom)' : ''}
                          </option>
                        ))}
                      </select>

                      {showCustomDisciplineForm === 'intake' && (
                        <div className="p-3.5 rounded-xl bg-[#FAF8FF] border border-[#D5C7F2] space-y-2.5 text-xs">
                          <div className="font-bold text-[#23084E]">
                            Add Custom Orthopedic Discipline
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              value={customDisciplineName}
                              onChange={(e) => setCustomDisciplineName(e.target.value)}
                              placeholder="e.g. Sports ACL & Ligament Rehab"
                              maxLength={100}
                              className="sm:col-span-2 px-3 py-2 bg-white border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6]"
                            />
                            <select
                              value={customDisciplineCategory}
                              onChange={(e) =>
                                setCustomDisciplineCategory(
                                  e.target.value as 'spine' | 'limbs' | 'fracture'
                                )
                              }
                              className="px-2.5 py-2 bg-white border border-[#E5DDF5] rounded-lg"
                            >
                              <option value="limbs">Limbs &amp; Joints</option>
                              <option value="spine">Spine &amp; Posture</option>
                              <option value="fracture">Post-Fracture Rehab</option>
                            </select>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#4D3F68] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={customDisciplinePublic}
                                onChange={(e) => setCustomDisciplinePublic(e.target.checked)}
                                className="w-3.5 h-3.5 accent-[#5B21B6]"
                              />
                              Also show on public website services
                            </label>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setShowCustomDisciplineForm(null)}
                                className="px-2.5 py-1.5 rounded-lg border border-[#E5DDF5] bg-white text-[#4D3F68] font-semibold"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={savingCustomDiscipline}
                                onClick={() => void handleSaveCustomDiscipline('intake')}
                                className="px-3 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white font-semibold disabled:opacity-60"
                              >
                                {savingCustomDiscipline ? 'Saving...' : 'Save & Select'}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#23084E] mb-1">
                        Primary Diagnosis / Complaint
                      </label>
                      <input
                        type="text"
                        value={patientForm.primaryCondition}
                        onChange={(e) =>
                          setPatientForm((p) => ({ ...p, primaryCondition: e.target.value }))
                        }
                        placeholder="e.g. Right Distal Radius Post-Plaster Stiffness"
                        className="w-full px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#23084E] mb-1">
                        Package Plan
                      </label>
                      <select
                        value={patientForm.packageName}
                        onChange={(e) => {
                          const val = e.target.value;
                          const sessions =
                            val === '10-Session Rehab Pack'
                              ? 10
                              : val === '5-Session Rehab Pack'
                                ? 5
                                : 1;
                          setPatientForm((p) => ({
                            ...p,
                            packageName: val,
                            totalSessions: sessions,
                          }));
                        }}
                        className="w-full px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                      >
                        <option value="Single Evaluation">Single Evaluation (1)</option>
                        <option value="5-Session Rehab Pack">5-Session Rehab Pack (5)</option>
                        <option value="10-Session Rehab Pack">10-Session Rehab Pack (10)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#23084E] mb-1">
                        Prescribed Sessions
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={patientForm.totalSessions}
                        onChange={(e) =>
                          setPatientForm((p) => ({
                            ...p,
                            totalSessions: Math.max(1, Number(e.target.value) || 1),
                          }))
                        }
                        className="w-full px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-semibold text-[#23084E]">Initial Pain Score</span>
                      <span className="font-mono font-bold text-[#5B21B6]">
                        {patientForm.painScore} / 10
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={patientForm.painScore}
                      onChange={(e) =>
                        setPatientForm((p) => ({ ...p, painScore: Number(e.target.value) }))
                      }
                      className="w-full accent-[#5B21B6]"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-[#170F26] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={patientForm.isPostFracture}
                      onChange={(e) =>
                        setPatientForm((p) => ({ ...p, isPostFracture: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#5B21B6] rounded"
                    />
                    <span>Post-Fracture Bone Healing / Plaster / ORIF Case</span>
                  </label>

                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Medical Flags / Contraindications
                    </label>
                    <input
                      type="text"
                      value={patientForm.medicalFlags}
                      onChange={(e) =>
                        setPatientForm((p) => ({ ...p, medicalFlags: e.target.value }))
                      }
                      placeholder="e.g. Metal Implant (Avoid SWD), Diabetes, Pacemaker"
                      className="w-full px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Clinical Intake Notes
                    </label>
                    <textarea
                      rows={2}
                      value={patientForm.notes}
                      onChange={(e) =>
                        setPatientForm((p) => ({ ...p, notes: e.target.value }))
                      }
                      placeholder="X-ray review, ROM limits, special notes..."
                      className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] hover:from-[#170536] hover:to-[#4C1D95] text-white text-sm font-semibold shadow-sm min-h-[44px]"
                  >
                    Register New Patient
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {/* TAB 2B: DEDICATED EXISTING PATIENTS DIRECTORY & SESSION TRACKER */}
        {activeTab === 'existing_patients' && (
          <div className="space-y-5">
            {/* Existing Patients KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4D3F68]">
                  Total Existing Patients
                </p>
                <p className="text-2xl font-extrabold text-[#23084E] mt-1">
                  {snapshot.patients.length}
                </p>
              </div>
              <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4D3F68]">
                  Active Packages
                </p>
                <p className="text-2xl font-extrabold text-[#5B21B6] mt-1">
                  {snapshot.patients.filter((p) => (p.completedSessions || 0) < (p.totalSessions || 1)).length}
                </p>
              </div>
              <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4D3F68]">
                  Post-Fracture Care
                </p>
                <p className="text-2xl font-extrabold text-amber-700 mt-1">
                  {snapshot.patients.filter((p) => p.isPostFracture).length}
                </p>
              </div>
              <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4D3F68]">
                  Registered Today
                </p>
                <p className="text-2xl font-extrabold text-emerald-700 mt-1">
                  {
                    snapshot.patients.filter(
                      (p) => (p.registrationDate || (p.createdAt || '').slice(0, 10)) === todayIso()
                    ).length
                  }
                </p>
              </div>
            </div>

            <div className="min-w-0 bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#23084E]">
                    Existing Patients Directory ({filteredPatients.length} of{' '}
                    {snapshot.patients.length})
                  </h2>
                  <p className="text-xs text-[#4D3F68]">
                    Full patient details, last visit history, therapy package progress, AI recovery insights, and one-click actions.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setActiveTab('patients')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#23084E] hover:bg-[#3A1478] text-white text-xs font-semibold shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Register New
                  </button>
                  <div className="relative flex-1 sm:w-56">
                    <Search className="w-4 h-4 text-[#4D3F68] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={patientSearch}
                      onChange={(e) => setPatientSearch(e.target.value)}
                      placeholder="Search name, ID, phone..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPatientFilters((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap ${
                      showPatientFilters || activePatientFilterCount > 0
                        ? 'bg-[#23084E] text-white border-[#23084E]'
                        : 'bg-[#FAF8FF] text-[#23084E] border-[#E5DDF5]'
                    }`}
                  >
                    <Filter className="w-3.5 h-3.5" />
                    Filters{activePatientFilterCount > 0 ? ` (${activePatientFilterCount})` : ''}
                  </button>
                </div>
              </div>

              {showPatientFilters && (
                <div className="p-3.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    <select
                      aria-label="Filter by gender"
                      value={patientGenderFilter}
                      onChange={(e) =>
                        setPatientGenderFilter(
                          e.target.value as 'all' | 'Female' | 'Male' | 'Other'
                        )
                      }
                      className="px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
                    >
                      <option value="all">All Genders</option>
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Other">Other</option>
                    </select>

                    <select
                      aria-label="Filter by specialty"
                      value={patientServiceFilter}
                      onChange={(e) => setPatientServiceFilter(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
                    >
                      <option value="all">All Specialties</option>
                      {cms.services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title.en}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Filter by protocol"
                      value={patientProtocolFilter}
                      onChange={(e) =>
                        setPatientProtocolFilter(
                          e.target.value as 'all' | 'post_fracture' | 'standard'
                        )
                      }
                      className="px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
                    >
                      <option value="all">All Protocols</option>
                      <option value="post_fracture">Post-Fracture</option>
                      <option value="standard">Standard Rehab</option>
                    </select>

                    <select
                      aria-label="Filter by treatment history"
                      value={patientHistoryFilter}
                      onChange={(e) =>
                        setPatientHistoryFilter(
                          e.target.value as 'all' | 'returning' | 'new'
                        )
                      }
                      className="px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
                    >
                      <option value="all">All Visit History</option>
                      <option value="returning">Returning Treated</option>
                      <option value="new">New Intake</option>
                    </select>

                    <select
                      aria-label="Filter by package status"
                      value={patientPackageFilter}
                      onChange={(e) =>
                        setPatientPackageFilter(
                          e.target.value as 'all' | 'active' | 'completed'
                        )
                      }
                      className="px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
                    >
                      <option value="all">All Packages</option>
                      <option value="active">Sessions Active</option>
                      <option value="completed">Pack Completed</option>
                    </select>

                    <select
                      aria-label="Sort patients"
                      value={patientSortOrder}
                      onChange={(e) =>
                        setPatientSortOrder(
                          e.target.value as 'newest' | 'oldest' | 'name' | 'visits'
                        )
                      }
                      className="px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg font-medium"
                    >
                      <option value="newest">Sort: Newest</option>
                      <option value="oldest">Sort: Oldest</option>
                      <option value="name">Sort: Name A–Z</option>
                      <option value="visits">Sort: Most Visits</option>
                    </select>
                  </div>

                  {(activePatientFilterCount > 0 || patientSearch.trim() !== '') && (
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-[#4D3F68]">
                        Showing <strong>{filteredPatients.length}</strong> matching patient(s)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPatientSearch('');
                          setPatientGenderFilter('all');
                          setPatientServiceFilter('all');
                          setPatientProtocolFilter('all');
                          setPatientHistoryFilter('all');
                          setPatientPackageFilter('all');
                          setPatientSortOrder('newest');
                        }}
                        className="text-[11px] font-semibold text-[#5B21B6] hover:underline"
                      >
                        Reset All Filters
                      </button>
                    </div>
                  )}
                </div>
              )}

              {snapshot.patients.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const visibleIds = filteredPatients.map((p) => p.id);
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
                      {filteredPatients.length > 0 &&
                      filteredPatients.every((p) => selectedPatientIds.includes(p.id))
                        ? `Deselect All (${filteredPatients.length})`
                        : `Select All Visible (${filteredPatients.length})`}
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

              {filteredPatients.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#4D3F68] bg-[#FAF8FF] rounded-xl border border-dashed border-[#E5DDF5]">
                  No registered patients match your search yet.
                </div>
              ) : (
                <div className="space-y-3 max-h-[760px] overflow-y-auto pr-1">
                  {filteredPatients.map((pt) => {
                    const pct = Math.min(
                      100,
                      Math.round((pt.completedSessions / Math.max(1, pt.totalSessions)) * 100)
                    );
                    const isSelected = selectedPatientIds.includes(pt.id);
                    const ptSummary = patientHistoryById[pt.id];
                    return (
                      <div
                        key={pt.id}
                        className={`border rounded-xl p-4 space-y-3 transition-colors ${
                          isSelected
                            ? 'border-red-300 bg-red-50/40'
                            : 'border-[#E5DDF5] bg-[#FAF8FF]/60'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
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
                              className="w-4 h-4 mt-1 accent-red-600 rounded shrink-0"
                            />
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-bold text-[#5B21B6] bg-white px-2 py-0.5 rounded-md border border-[#E5DDF5]">
                                  {pt.patientCode}
                                </span>
                                <span className="font-display font-bold text-base text-[#23084E]">
                                  {pt.fullName}
                                </span>
                                <span className="text-xs text-[#4D3F68]">
                                  {pt.age}y · {pt.gender}
                                  {pt.dateOfBirth ? ` · DOB ${pt.dateOfBirth}` : ''}
                                  {` · Reg ${pt.registrationDate || pt.createdAt.slice(0, 10)}`}
                                </span>
                                {ptSummary?.isReturning ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md">
                                    <History className="w-3 h-3" />
                                    Already Treated · {ptSummary.totalVisits} Visits (Last:{' '}
                                    {ptSummary.lastVisitRelative})
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-semibold bg-[#F3EEFC] text-[#5B21B6] border border-[#E5DDF5] px-2 py-0.5 rounded-md">
                                    New Intake
                                  </span>
                                )}
                                {pt.isPostFracture && (
                                  <span className="text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-md">
                                    Post-Fracture
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-[#4D3F68] mt-1">
                                <span className="font-mono">{pt.phone}</span>
                                {pt.primaryCondition ? ` · ${pt.primaryCondition}` : ''}
                                {pt.referredBy ? ` · Ref: ${pt.referredBy}` : ''}
                              </div>
                              {(ptSummary?.lastClinicalNote ||
                                ptSummary?.lastAssessment ||
                                ptSummary?.lastBooking) && (
                                <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] text-[11px] text-[#4D3F68] flex flex-wrap items-center justify-between gap-2">
                                  <span className="truncate">
                                    <strong className="text-[#23084E]">Last Treatment: </strong>
                                    {ptSummary.lastClinicalNote
                                      ? `${ptSummary.lastClinicalNote.visitDate} SOAP (${ptSummary.lastClinicalNote.plan || ptSummary.lastClinicalNote.assessment})`
                                      : ptSummary.lastAssessment
                                        ? `${ptSummary.lastAssessment.dateOfReference} ${ptSummary.lastAssessment.assessmentType} (${ptSummary.lastAssessment.provisionalDiagnosis || 'Assessed'})`
                                        : `${ptSummary.lastBooking?.appointmentDate} ${ptSummary.lastBooking?.visitType} (${ptSummary.lastBooking?.serviceTitle})`}
                                  </span>
                                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#5B21B6] tabular-nums shrink-0">
                                    <TrendingDown className="w-3 h-3 text-emerald-700" />
                                    Pain {ptSummary.initialPain}→{ptSummary.latestPain}/10
                                  </span>
                                </div>
                              )}
                              {pt.medicalFlags && (
                                <div className="text-[11px] font-medium text-red-700 mt-1">
                                  Alert: {pt.medicalFlags}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setHistoryPatient(pt)}
                              title="View Last History"
                              className="inline-flex flex-col items-center justify-center gap-1 px-2 py-1.5 min-w-[68px] rounded-xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] hover:from-[#170536] hover:to-[#4C1D95] text-[10px] leading-tight font-semibold text-white text-center whitespace-nowrap transition-colors"
                            >
                              <span className="leading-none">History</span>
                              <History className="w-4 h-4 shrink-0" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setViewingPatient(pt)}
                              title="Full Details"
                              className="inline-flex flex-col items-center justify-center gap-1 px-2 py-1.5 min-w-[68px] rounded-xl bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[10px] leading-tight font-semibold text-[#23084E] text-center whitespace-nowrap transition-colors"
                            >
                              <span className="leading-none">Full Details</span>
                              <Eye className="w-4 h-4 shrink-0 text-[#5B21B6]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPatient(pt)}
                              title="Edit Patient"
                              className="inline-flex flex-col items-center justify-center gap-1 px-2 py-1.5 min-w-[68px] rounded-xl bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[10px] leading-tight font-semibold text-[#23084E] text-center whitespace-nowrap transition-colors"
                            >
                              <span className="leading-none">Edit</span>
                              <Edit3 className="w-4 h-4 shrink-0" />
                            </button>
                            {deskCfg?.features?.enableInitialAssessment !== false && (
                              <button
                                type="button"
                                onClick={() => jumpPatientToAssessment(pt)}
                                title="Initial Assessment"
                                className="inline-flex flex-col items-center justify-center gap-1 px-2 py-1.5 min-w-[68px] rounded-xl bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-[10px] leading-tight font-semibold text-indigo-800 text-center whitespace-nowrap transition-colors"
                              >
                                <span className="leading-none">Assessment</span>
                                <ClipboardCheck className="w-4 h-4 shrink-0" />
                              </button>
                            )}
                            {deskCfg?.features?.enableClinicalNotes !== false && (
                              <button
                                type="button"
                                onClick={() => jumpPatientToClinical(pt)}
                                title="Clinical Chart & Notes"
                                className="inline-flex flex-col items-center justify-center gap-1 px-2 py-1.5 min-w-[68px] rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-[10px] leading-tight font-semibold text-emerald-800 text-center whitespace-nowrap transition-colors"
                              >
                                <span className="leading-none">Chart</span>
                                <Stethoscope className="w-4 h-4 shrink-0" />
                              </button>
                            )}
                            {deskCfg?.features?.enableSlotManagement !== false && (
                              <button
                                type="button"
                                onClick={() => jumpPatientToWalkIn(pt)}
                                title="Book Slot"
                                className="inline-flex flex-col items-center justify-center gap-1 px-2 py-1.5 min-w-[68px] rounded-xl bg-[#F3EEFC] border border-[#E5DDF5] hover:bg-[#E5DDF5] text-[10px] leading-tight font-semibold text-[#5B21B6] text-center whitespace-nowrap transition-colors"
                              >
                                <span className="leading-none">Book Slot</span>
                                <Calendar className="w-4 h-4 shrink-0" />
                              </button>
                            )}
                            {deskCfg?.features?.enableBillingManager !== false && (
                              <button
                                type="button"
                                onClick={() => jumpPatientToBill(pt)}
                                title="Create Bill"
                                className="inline-flex flex-col items-center justify-center gap-1 px-2 py-1.5 min-w-[68px] rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-[10px] leading-tight font-semibold text-white text-center whitespace-nowrap transition-colors"
                              >
                                <span className="leading-none">Bill</span>
                                <Receipt className="w-4 h-4 shrink-0" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => jumpPatientToClaimBill(pt)}
                              title="Claim Bill"
                              className="inline-flex flex-col items-center justify-center gap-1 px-2 py-1.5 min-w-[68px] rounded-xl bg-[#23084E] hover:bg-[#170536] text-[10px] leading-tight font-semibold text-white text-center whitespace-nowrap transition-colors"
                            >
                              <span className="leading-none">Claim Bill</span>
                              <FileCheck2 className="w-4 h-4 shrink-0" />
                            </button>
                            <button
                              type="button"
                              onClick={() => jumpPatientToFinalSummary(pt)}
                              title="Final Summary & Clearance Report"
                              className={`inline-flex flex-col items-center justify-center gap-1 px-2 py-1.5 min-w-[68px] rounded-xl text-[10px] leading-tight font-semibold text-center whitespace-nowrap transition-colors border ${
                                (Number(pt.completedSessions) || 0) >=
                                Math.max(1, Number(pt.totalSessions) || 1)
                                  ? 'bg-emerald-600 border-emerald-700 hover:bg-emerald-700 text-white shadow-sm'
                                  : 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              <span className="leading-none">
                                {(Number(pt.completedSessions) || 0) >=
                                Math.max(1, Number(pt.totalSessions) || 1)
                                  ? 'Cleared Report'
                                  : 'Final Summary'}
                              </span>
                              <Award className="w-4 h-4 shrink-0" />
                            </button>
                            <button
                              type="button"
                              onClick={() => jumpPatientToCertificates(pt)}
                              title="Medical / Fitness Certificate & Patient ID"
                              className="inline-flex flex-col items-center justify-center gap-1 px-2 py-1.5 min-w-[68px] rounded-xl bg-amber-50 border border-amber-200 hover:bg-amber-100 text-[10px] leading-tight font-semibold text-amber-900 text-center whitespace-nowrap transition-colors"
                            >
                              <span className="leading-none">Cert / ID</span>
                              <FileBadge2 className="w-4 h-4 shrink-0" />
                            </button>
                            <button
                              type="button"
                              onClick={() => jumpPatientToAiCopilot(pt)}
                              title="AI Insight"
                              className="inline-flex flex-col items-center justify-center gap-1 px-2 py-1.5 min-w-[68px] rounded-xl bg-violet-100 border border-violet-200 hover:bg-violet-200 text-[10px] leading-tight font-semibold text-[#5B21B6] text-center whitespace-nowrap transition-colors"
                            >
                              <span className="leading-none">AI Insight</span>
                              <Sparkles className="w-4 h-4 shrink-0" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePatient(pt)}
                              title="Delete Patient"
                              aria-label={`Delete ${pt.fullName}`}
                              className="inline-flex flex-col items-center justify-center gap-1 px-2 py-1.5 min-w-[68px] rounded-xl bg-white border border-red-200 hover:bg-red-50 text-[10px] leading-tight font-semibold text-red-700 text-center whitespace-nowrap transition-colors"
                            >
                              <span className="leading-none">Delete</span>
                              <Trash2 className="w-4 h-4 shrink-0" />
                            </button>
                          </div>
                        </div>

                        {deskCfg?.features?.enablePackageTracker !== false && (
                          <div className="pt-2 border-t border-[#E5DDF5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex-1 space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-medium text-[#23084E]">
                                  {pt.packageName}
                                </span>
                                <span className="font-mono font-bold text-[#5B21B6]">
                                  {pt.completedSessions} / {pt.totalSessions} Sessions
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-white border border-[#E5DDF5] overflow-hidden">
                                <div
                                  className="h-full bg-gradient-to-r from-[#5B21B6] to-[#7C3AED] transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={pt.completedSessions <= 0}
                                onClick={() => void handleAdjustSession(pt, -1)}
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] text-xs font-bold text-[#4D3F68] disabled:opacity-40"
                              >
                                -1
                              </button>
                              <button
                                type="button"
                                disabled={pt.completedSessions >= pt.totalSessions}
                                onClick={() => void handleAdjustSession(pt, 1)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40"
                              >
                                +1 Session Attended
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2B: INITIAL ASSESSMENT + PDF UPLOAD + FULL CLINICAL SHEET */}
        {activeTab === 'assessment' && (
          <ClinicInitialAssessmentTab
            cms={cms}
            deskToken={deskToken}
            snapshot={snapshot}
            setSnapshot={setSnapshot}
            selectedPatientId={selectedAssessmentPatientId}
            onSelectPatientId={setSelectedAssessmentPatientId}
            onNotify={notify}
            onJumpToBilling={jumpPatientToBill}
            onJumpToClinical={jumpPatientToClinical}
          />
        )}

        {/* TAB 3: SLOT & WALK-IN MANAGEMENT */}
        {activeTab === 'slots' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Slot Availability Matrix & Block Controls */}
            <div className="xl:col-span-7 min-w-0 bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#23084E]">
                    Clinic Slot Availability & Hold Controls
                  </h2>
                  <p className="text-xs text-[#4D3F68]">
                    Synced live with online bookings. Click any open slot to assign a walk-in or toggle block.
                  </p>
                </div>
                <input
                  type="date"
                  value={slotDate}
                  onChange={(e) => {
                    setSlotDate(e.target.value);
                    setSelectedWalkInSlotKey('');
                  }}
                  className="px-3 py-2 text-xs font-mono font-semibold bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>

              <div className="flex gap-2 overflow-x-auto pb-1">
                {clinicDates.slice(0, 8).map((d) => (
                  <button
                    key={d.iso}
                    type="button"
                    onClick={() => {
                      setSlotDate(d.iso);
                      setSelectedWalkInSlotKey('');
                    }}
                    className={`px-3 py-2 rounded-xl border text-center shrink-0 transition-colors ${
                      slotDate === d.iso
                        ? 'bg-[#23084E] text-white border-[#23084E]'
                        : 'bg-[#FAF8FF] text-[#170F26] border-[#E5DDF5] hover:border-[#5B21B6]'
                    }`}
                  >
                    <div className="text-[10px] opacity-80">{d.dayLabel}</div>
                    <div className="font-mono text-xs font-semibold">{d.dateLabel}</div>
                  </button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3">
                <span className="text-xs font-semibold text-[#23084E] shrink-0">
                  Block Reason Label:
                </span>
                <input
                  type="text"
                  value={blockReason}
                  onChange={(e) => setBlockReason(e.target.value)}
                  placeholder="Reserved for Doctor / Lunch / Out of Station"
                  className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                />
              </div>

              {(['morning', 'evening'] as const).map((sessionType) => {
                const slots = cms.timeSlots.filter(
                  (s) => s.enabled !== false && s.session === sessionType
                );
                return (
                  <div key={sessionType} className="space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B21B6]">
                      {sessionType === 'morning' ? 'Morning Session' : 'Evening Session'}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {slots.map((slot) => {
                        const state = slotStatusByKey[slot.slotKey] || {
                          kind: 'open',
                          label: 'Available',
                        };
                        const deskBlockObj = snapshot.slotBlocks.find(
                          (b) => b.appointmentDate === slotDate && b.slotKey === slot.slotKey
                        );
                        const isDeskBlocked = Boolean(deskBlockObj);
                        const isSelected = selectedWalkInSlotKey === slot.slotKey;

                        return (
                          <div
                            key={slot.slotKey}
                            className={`rounded-xl border p-3.5 flex items-center justify-between gap-2 transition-all ${
                              isSelected
                                ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                                : state.kind === 'open'
                                  ? 'bg-white border-[#E5DDF5]'
                                  : state.kind === 'desk_booked'
                                    ? 'bg-[#F3EEFC] border-[#D5C7F2]'
                                    : 'bg-slate-100 border-slate-200 text-slate-600'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-mono text-xs font-bold">{slot.label}</div>
                              <div
                                className={`text-[11px] truncate ${
                                  isSelected ? 'text-purple-100' : 'text-[#4D3F68]'
                                }`}
                              >
                                {state.label}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {state.kind === 'open' && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedWalkInSlotKey(slot.slotKey)}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                                    isSelected
                                      ? 'bg-white text-[#23084E]'
                                      : 'bg-[#F3EEFC] text-[#5B21B6] hover:bg-[#E5DDF5]'
                                  }`}
                                >
                                  {isSelected ? 'Selected' : 'Select'}
                                </button>
                              )}

                              {state.kind === 'desk_booked' && state.booking && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setEditingBooking(state.booking!)}
                                    title="Edit / Reschedule Booking"
                                    className="px-2 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[11px] font-semibold text-[#23084E]"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBooking(state.booking!)}
                                    title="Delete Booking"
                                    className="p-1.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-700"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </>
                              )}

                              {isDeskBlocked && deskBlockObj && (
                                <button
                                  type="button"
                                  onClick={() => setEditingSlotBlock(deskBlockObj)}
                                  title="Edit Hold Reason"
                                  className="px-2 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[11px] font-semibold text-[#23084E]"
                                >
                                  Edit Reason
                                </button>
                              )}

                              {(state.kind === 'open' || isDeskBlocked) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleToggleSlotBlock(slot.slotKey, slot.label)
                                  }
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                                    isDeskBlocked
                                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                      : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                                  }`}
                                >
                                  {isDeskBlocked ? 'Unblock' : 'Block'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {/* Custom Walk-In Time Slots booked for selected date */}
              {(() => {
                const customBookings = snapshot.bookings.filter(
                  (b) =>
                    b.appointmentDate === slotDate &&
                    b.queueStatus !== 'cancelled' &&
                    b.slotKey.startsWith('custom_')
                );
                return (
                  <div className="space-y-2.5 pt-2 border-t border-[#E5DDF5]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        Custom Walk-In Time Slots ({customBookings.length})
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setUseCustomWalkInSlot(true);
                          setSelectedWalkInSlotKey('');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 hover:bg-amber-100 text-[11px] font-bold text-amber-900 inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        Create Custom Slot
                      </button>
                    </div>
                    {customBookings.length === 0 ? (
                      <p className="text-[11px] text-[#4D3F68] bg-[#FAF8FF] border border-dashed border-[#E5DDF5] rounded-xl px-3 py-2.5">
                        No custom walk-in time slots booked for {slotDate}. Use &ldquo;Create Custom Slot&rdquo; to book any exact time (e.g., 10:15 AM, 01:30 PM, 08:45 PM).
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {customBookings.map((cb) => (
                          <div
                            key={cb.id}
                            className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="font-mono text-xs font-bold text-amber-950">
                                {cb.timeSlot}
                              </div>
                              <div className="text-[11px] text-amber-900/80 truncate">
                                {cb.patientName} · {cb.visitType}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setEditingBooking(cb)}
                                className="px-2 py-1.5 rounded-lg bg-white border border-amber-200 hover:border-amber-500 text-[11px] font-semibold text-[#23084E]"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBooking(cb)}
                                className="p-1.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-700"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Walk-In / Phone Booking Panel */}
            <div className="xl:col-span-5 min-w-0 bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6">
              <h2 className="font-display text-lg font-bold text-[#23084E] mb-1">
                Book Walk-In / Phone / Home Visit
              </h2>
              <p className="text-xs text-[#4D3F68] mb-4">
                Reserve an open slot for reception walk-ins or phone requests and issue a QR pass.
              </p>

              <form onSubmit={(e) => void handleCreateDeskBooking(e)} className="space-y-3.5">
                {/* Toggle Standard vs Custom Walk-In Time Slot */}
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
                  <button
                    type="button"
                    onClick={() => setUseCustomWalkInSlot(false)}
                    className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                      !useCustomWalkInSlot
                        ? 'bg-[#23084E] text-white'
                        : 'text-[#4D3F68] hover:text-[#23084E]'
                    }`}
                  >
                    Standard Clinic Slot
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUseCustomWalkInSlot(true);
                      setSelectedWalkInSlotKey('');
                    }}
                    className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                      useCustomWalkInSlot
                        ? 'bg-amber-600 text-white'
                        : 'text-[#4D3F68] hover:text-[#23084E]'
                    }`}
                  >
                    + Custom Time Slot
                  </button>
                </div>

                {useCustomWalkInSlot ? (
                  <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-amber-950 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-amber-700" />
                        Create Custom Walk-In Time Slot
                      </span>
                      <span className="font-mono text-[11px] font-bold text-amber-800">
                        {slotDate} · {formatCustomSlot12h(customSlotTime)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-amber-950 mb-1">
                          Exact Time *
                        </label>
                        <input
                          type="time"
                          required
                          value={customSlotTime}
                          onChange={(e) => setCustomSlotTime(e.target.value)}
                          className="w-full px-2.5 py-2 text-xs font-mono font-bold bg-white border border-amber-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-amber-950 mb-1">
                          Tag (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={8}
                          value={customSlotNote}
                          onChange={(e) => setCustomSlotNote(e.target.value)}
                          placeholder="Urgent / VIP"
                          className="w-full px-2.5 py-2 text-xs bg-white border border-amber-300 rounded-lg"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {[
                        { label: '08:30 AM', val: '08:30' },
                        { label: '10:15 AM', val: '10:15' },
                        { label: '12:45 PM', val: '12:45' },
                        { label: '01:30 PM', val: '13:30' },
                        { label: '02:00 PM', val: '14:00' },
                        { label: '04:45 PM', val: '16:45' },
                        { label: '08:45 PM', val: '20:45' },
                      ].map((p) => (
                        <button
                          key={p.val}
                          type="button"
                          onClick={() => setCustomSlotTime(p.val)}
                          className={`px-2 py-1 rounded-md font-mono text-[10px] font-bold border transition ${
                            customSlotTime === p.val
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white text-amber-900 border-amber-200 hover:border-amber-500'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3 text-xs">
                    <div className="text-[#4D3F68]">Selected Date &amp; Slot</div>
                    <div className="font-mono font-bold text-[#23084E] mt-0.5">
                      {slotDate} ·{' '}
                      {selectedWalkInSlotKey
                        ? cms.timeSlots.find((s) => s.slotKey === selectedWalkInSlotKey)?.label
                        : 'Click "Select" on any open slot'}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#23084E] mb-1">
                    Auto-Fill from Registered Patient (Optional)
                  </label>
                  <select
                    value={walkInForm.patientId}
                    onChange={(e) => {
                      const pt = snapshot.patients.find((p) => p.id === e.target.value);
                      if (!pt) {
                        setWalkInForm((w) => ({ ...w, patientId: '' }));
                        return;
                      }
                      const ptSummary = patientHistoryById[pt.id];
                      setWalkInForm((w) => ({
                        ...w,
                        patientId: pt.id,
                        patientName: pt.fullName,
                        patientPhone: pt.phone,
                        serviceId: pt.serviceId || w.serviceId,
                        visitType: ptSummary?.isReturning ? 'Follow-Up' : w.visitType,
                        painScore: pt.painScore,
                        isPostFracture: pt.isPostFracture,
                      }));
                    }}
                    className="w-full px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    <option value="">-- New / Walk-In Patient --</option>
                    {snapshot.patients.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {pt.patientCode} · {pt.fullName} ({pt.phone})
                      </option>
                    ))}
                  </select>
                </div>

                {walkInForm.patientId &&
                  (() => {
                    const selectedPt = snapshot.patients.find(
                      (p) => p.id === walkInForm.patientId
                    );
                    const ptSummary = selectedPt ? patientHistoryById[selectedPt.id] : undefined;
                    if (!selectedPt || !ptSummary) return null;
                    return (
                      <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-900">
                            <History className="w-3.5 h-3.5" />
                            {ptSummary.isReturning
                              ? `Returning Patient · ${ptSummary.totalVisits} Prior Visit(s)`
                              : 'Registered Patient'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setHistoryPatient(selectedPt)}
                            className="px-2 py-0.5 rounded bg-[#23084E] text-white text-[11px] font-semibold"
                          >
                            View Last History
                          </button>
                        </div>
                        <div className="text-[#4D3F68] font-mono text-[11px] tabular-nums">
                          Last: {ptSummary.lastVisitDate || selectedPt.lastVisitDate} (
                          {ptSummary.lastVisitRelative}) · Sessions {selectedPt.completedSessions}
                          /{selectedPt.totalSessions} · Pain {ptSummary.initialPain}→
                          {ptSummary.latestPain}/10
                        </div>
                        {ptSummary.lastClinicalNote?.plan && (
                          <div className="text-[11px] text-[#23084E] truncate">
                            <strong>Last Plan:</strong> {ptSummary.lastClinicalNote.plan}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Patient Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={walkInForm.patientName}
                      onChange={(e) =>
                        setWalkInForm((w) => ({ ...w, patientName: e.target.value }))
                      }
                      placeholder="Patient full name"
                      className="w-full px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Phone Number *
                    </label>
                    <input
                      type="tel"
                      required
                      value={walkInForm.patientPhone}
                      onChange={(e) =>
                        setWalkInForm((w) => ({ ...w, patientPhone: e.target.value }))
                      }
                      placeholder="+91 98400 00000"
                      className="w-full px-3 py-2.5 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Visit Channel
                    </label>
                    <select
                      value={walkInForm.visitType}
                      onChange={(e) =>
                        setWalkInForm((w) => ({
                          ...w,
                          visitType: e.target.value as DeskBookingRecord['visitType'],
                        }))
                      }
                      className="w-full px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    >
                      <option value="Walk-In">Walk-In</option>
                      <option value="Phone Desk">Phone Desk</option>
                      <option value="Home Visit">Home Visit</option>
                      <option value="Follow-Up">Follow-Up</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Treatment Discipline
                    </label>
                    <select
                      value={walkInForm.serviceId}
                      onChange={(e) =>
                        setWalkInForm((w) => ({ ...w, serviceId: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    >
                      {cms.services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title.en}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#23084E] mb-1">
                    Reception Notes
                  </label>
                  <textarea
                    rows={2}
                    value={walkInForm.notes}
                    onChange={(e) =>
                      setWalkInForm((w) => ({ ...w, notes: e.target.value }))
                    }
                    placeholder="Urgency, referral, home-visit address..."
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!useCustomWalkInSlot && !selectedWalkInSlotKey}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] text-white text-sm font-semibold shadow-sm disabled:opacity-40 min-h-[44px]"
                >
                  {useCustomWalkInSlot
                    ? `Book Custom Slot (${formatCustomSlot12h(customSlotTime)}) & Issue QR Pass`
                    : 'Confirm Slot & Issue QR Pass'}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* TAB 4: PATIENT BILLING & AMOUNT MANAGEMENT */}
        {activeTab === 'billing' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Create Patient Bill */}
            <div className="xl:col-span-5 min-w-0 bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#23084E]">
                  Patient Billing & Fee Collection
                </h2>
                <p className="text-xs text-[#4D3F68]">
                  Rates, package fees, tax %, and discount limits sync live from Doctor & Owner Admin controls.
                </p>
              </div>

              <form onSubmit={(e) => void handleCreateInvoice(e)} className="space-y-3.5">
                {/* Searchable Registered Patient Selector */}
                <div className="space-y-1.5 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3">
                  <label className="block text-xs font-semibold text-[#23084E]">
                    Search &amp; Select Registered Patient
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#4D3F68] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={billPatientSearch}
                      onChange={(e) => setBillPatientSearch(e.target.value)}
                      placeholder="Filter by patient name, KN-PT ID or phone..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                    />
                  </div>
                  <select
                    value={billForm.patientId}
                    onChange={(e) => {
                      const pt = snapshot.patients.find((p) => p.id === e.target.value);
                      if (!pt) {
                        setBillForm((b) => ({
                          ...b,
                          patientId: '',
                          patientCode: 'WALK-IN',
                        }));
                        return;
                      }
                      setBillForm((b) => ({
                        ...b,
                        patientId: pt.id,
                        patientCode: pt.patientCode,
                        patientName: pt.fullName,
                        patientPhone: pt.phone,
                        referringDoctor: pt.referredBy || b.referringDoctor,
                        serviceId: pt.serviceId || b.serviceId,
                      }));
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E5DDF5] rounded-lg"
                  >
                    <option value="">-- Walk-In / Unregistered Patient --</option>
                    {filteredBillPatients.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {pt.patientCode} · {pt.fullName} ({pt.phone})
                      </option>
                    ))}
                  </select>

                  {billForm.patientId &&
                    (() => {
                      const billPt = snapshot.patients.find((p) => p.id === billForm.patientId);
                      const ptSummary = billPt ? patientHistoryById[billPt.id] : undefined;
                      if (!billPt || !ptSummary) return null;
                      return (
                        <div className="p-2.5 rounded-lg bg-white border border-[#D5C7F2] text-xs flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-[#23084E] flex items-center gap-1.5">
                              <History className="w-3.5 h-3.5 text-[#5B21B6] shrink-0" />
                              <span>
                                {ptSummary.isReturning
                                  ? `Already Treated (${ptSummary.totalVisits} Visits)`
                                  : 'New Intake'}
                              </span>
                              <span className="font-mono text-[11px] text-[#4D3F68] tabular-nums">
                                · Last: {ptSummary.lastVisitRelative}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#4D3F68] font-mono tabular-nums truncate">
                              Sessions {billPt.completedSessions}/{billPt.totalSessions} (
                              {billPt.packageName}) · Paid{' '}
                              {formatMoney(currency, ptSummary.totalPaid)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setHistoryPatient(billPt)}
                            className="px-2.5 py-1 rounded-md bg-[#23084E] text-white text-[11px] font-semibold shrink-0"
                          >
                            Last History
                          </button>
                        </div>
                      );
                    })()}

                  {selectedBillPatientDues.count > 0 && (
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
                      <span>
                        <strong>Pending Dues Alert:</strong> {selectedBillPatientDues.count} open{' '}
                        {selectedBillPatientDues.count === 1 ? 'invoice' : 'invoices'} totaling{' '}
                        <span className="font-mono font-bold">
                          {formatMoney(currency, selectedBillPatientDues.totalDue)}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const firstOpen = selectedBillPatientDues.openInvoices[0];
                          if (firstOpen) {
                            setSettleModalInvoice(firstOpen);
                            setSettleAmount(String(firstOpen.balanceDue));
                            setSettleMethod('UPI');
                            setSettleReference('Balance Settlement');
                          }
                        }}
                        className="px-2.5 py-1 rounded-md bg-amber-600 text-white text-[11px] font-semibold shrink-0"
                      >
                        Collect Old Due
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Patient Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={billForm.patientName}
                      onChange={(e) =>
                        setBillForm((b) => ({ ...b, patientName: e.target.value }))
                      }
                      placeholder="Patient full name"
                      className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={billForm.patientPhone}
                      onChange={(e) =>
                        setBillForm((b) => ({ ...b, patientPhone: e.target.value }))
                      }
                      placeholder="+91 98400 00000"
                      className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Bill / Visit Date
                    </label>
                    <input
                      type="date"
                      value={billForm.visitDate}
                      onChange={(e) =>
                        setBillForm((b) => ({ ...b, visitDate: e.target.value }))
                      }
                      className="w-full px-2.5 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Due Date (Optional)
                    </label>
                    <input
                      type="date"
                      value={billForm.dueDate}
                      onChange={(e) =>
                        setBillForm((b) => ({ ...b, dueDate: e.target.value }))
                      }
                      className="w-full px-2.5 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Referring Doctor
                    </label>
                    <input
                      type="text"
                      value={billForm.referringDoctor}
                      onChange={(e) =>
                        setBillForm((b) => ({ ...b, referringDoctor: e.target.value }))
                      }
                      placeholder="Dr. Name"
                      className="w-full px-2.5 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Service Discipline
                    </label>
                    <select
                      value={billForm.serviceId}
                      onChange={(e) =>
                        setBillForm((b) => ({ ...b, serviceId: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    >
                      {cms.services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title.en}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Tariff / Package
                    </label>
                    <select
                      value={billForm.packageType}
                      onChange={(e) =>
                        setBillForm((b) => ({
                          ...b,
                          packageType: e.target.value as PatientInvoiceRecord['packageType'],
                        }))
                      }
                      className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    >
                      <option value="Single Session">Single Session</option>
                      <option value="5-Session Pack">5-Session Pack</option>
                      <option value="10-Session Pack">10-Session Pack</option>
                      <option value="Assessment Only">Assessment Only</option>
                      <option value="Home Visit">Home Visit</option>
                      <option value="Custom Plan">Custom Plan</option>
                    </select>
                  </div>
                </div>

                {/* Quick-Add Procedures & Modalities */}
                {billingProcedures.length > 0 && (
                  <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B21B6]">
                      Quick-Add Procedures &amp; Modalities
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {billingProcedures.map((proc) => (
                        <button
                          key={proc.id}
                          type="button"
                          onClick={() =>
                            setBillItems((prev) => [
                              ...prev,
                              {
                                description: proc.label,
                                qty: 1,
                                unitPrice: proc.defaultPrice,
                                total: proc.defaultPrice,
                              },
                            ])
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[11px] font-medium text-[#23084E]"
                        >
                          <Plus className="w-3 h-3 text-[#5B21B6]" />
                          <span>{proc.label}</span>
                          <span className="font-mono text-[#5B21B6]">
                            {formatMoney(currency, proc.defaultPrice)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Line Items */}
                <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#23084E]">Itemized Charges</span>
                    <button
                      type="button"
                      onClick={() =>
                        setBillItems((prev) => [
                          ...prev,
                          {
                            description: 'Modality / Rehab Consumable',
                            qty: 1,
                            unitPrice: 250,
                            total: 250,
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5B21B6] hover:text-[#23084E]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Custom Row
                    </button>
                  </div>

                  {billItems.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                      <input
                        type="text"
                        value={item.description}
                        onChange={(e) =>
                          setBillItems((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, description: e.target.value } : it
                            )
                          )
                        }
                        className="col-span-6 px-2.5 py-1.5 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                      />
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={item.qty}
                        onChange={(e) => {
                          const q = Math.max(1, Number(e.target.value) || 1);
                          setBillItems((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, qty: q, total: q * it.unitPrice } : it
                            )
                          );
                        }}
                        className="col-span-2 px-2 py-1.5 text-xs font-mono bg-white border border-[#E5DDF5] rounded-lg text-center"
                      />
                      <input
                        type="number"
                        min={0}
                        value={item.unitPrice}
                        onChange={(e) => {
                          const p = Math.max(0, Number(e.target.value) || 0);
                          setBillItems((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, unitPrice: p, total: it.qty * p } : it
                            )
                          );
                        }}
                        className="col-span-3 px-2 py-1.5 text-xs font-mono bg-white border border-[#E5DDF5] rounded-lg text-right"
                      />
                      <button
                        type="button"
                        disabled={billItems.length <= 1}
                        onClick={() =>
                          setBillItems((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="col-span-1 flex justify-center text-red-600 disabled:opacity-30"
                        aria-label="Remove line item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Dynamic Discount (% or Flat) + Tax % + Payment Mode */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-[#23084E]">
                        Discount{' '}
                        {deskCfg?.allowDeskDiscounts
                          ? `(Max ${deskCfg.maxDiscountPercent}%)`
                          : '(Off)'}
                      </label>
                      <div className="inline-flex rounded-md border border-[#E5DDF5] overflow-hidden text-[10px]">
                        <button
                          type="button"
                          onClick={() =>
                            setBillForm((b) => ({ ...b, discountMode: 'percent', discountValue: 0 }))
                          }
                          className={`px-1.5 py-0.5 font-bold ${
                            billForm.discountMode === 'percent'
                              ? 'bg-[#5B21B6] text-white'
                              : 'bg-white text-[#4D3F68]'
                          }`}
                        >
                          %
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setBillForm((b) => ({ ...b, discountMode: 'amount', discountValue: 0 }))
                          }
                          className={`px-1.5 py-0.5 font-bold ${
                            billForm.discountMode === 'amount'
                              ? 'bg-[#5B21B6] text-white'
                              : 'bg-white text-[#4D3F68]'
                          }`}
                        >
                          {currency}
                        </button>
                      </div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={
                        !deskCfg?.allowDeskDiscounts
                          ? 0
                          : billForm.discountMode === 'percent'
                            ? deskCfg.maxDiscountPercent
                            : billSummary.maxDiscountAmt
                      }
                      disabled={!deskCfg?.allowDeskDiscounts}
                      value={billForm.discountValue}
                      onChange={(e) =>
                        setBillForm((b) => ({
                          ...b,
                          discountValue: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Tax / GST %
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      step="0.5"
                      value={billForm.taxPercent}
                      onChange={(e) =>
                        setBillForm((b) => ({
                          ...b,
                          taxPercent: Math.min(30, Math.max(0, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Payment Mode
                    </label>
                    <select
                      value={billForm.paymentMethod}
                      onChange={(e) =>
                        setBillForm((b) => ({
                          ...b,
                          paymentMethod: e.target.value as PaymentMethod,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    >
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="Card">Card</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Insurance">Insurance</option>
                    </select>
                  </div>
                </div>

                <div className="bg-[#23084E] text-white rounded-xl p-4 space-y-1.5 text-xs">
                  <div className="flex justify-between text-purple-200">
                    <span>Subtotal</span>
                    <span className="font-mono">{formatMoney(currency, billSummary.subtotal)}</span>
                  </div>
                  {billSummary.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-300">
                      <span>Discount ({billSummary.effectivePct}%)</span>
                      <span className="font-mono">
                        -{formatMoney(currency, billSummary.discountAmount)}
                      </span>
                    </div>
                  )}
                  {billSummary.taxAmount > 0 && (
                    <div className="flex justify-between text-purple-200">
                      <span>Tax ({billSummary.taxPct}%)</span>
                      <span className="font-mono">{formatMoney(currency, billSummary.taxAmount)}</span>
                    </div>
                  )}
                  <div className="pt-1.5 border-t border-white/15 flex justify-between text-sm font-bold">
                    <span>Total Payable</span>
                    <span className="font-mono">{formatMoney(currency, billSummary.totalAmount)}</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Collected Now ({currency})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={billSummary.totalAmount}
                      step="0.01"
                      value={billForm.amountPaidNow}
                      onChange={(e) =>
                        setBillForm((b) => ({
                          ...b,
                          amountPaidNow: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono font-bold text-[#23084E] bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#23084E] mb-1">
                      Receipt / UTR Reference
                    </label>
                    <input
                      type="text"
                      value={billForm.initialReference}
                      onChange={(e) =>
                        setBillForm((b) => ({ ...b, initialReference: e.target.value }))
                      }
                      placeholder="Counter Receipt / UPI Ref"
                      className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#23084E] mb-1">
                    Billing Remarks (Optional)
                  </label>
                  <input
                    type="text"
                    value={billForm.notes}
                    onChange={(e) =>
                      setBillForm((b) => ({ ...b, notes: e.target.value }))
                    }
                    placeholder="Insurance claim note, package validity, installment plan..."
                    className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>

                {billForm.paymentMethod === 'UPI' && (
                  <div className="bg-[#FAF8FF] border border-[#D5C7F2] rounded-xl p-3.5 space-y-3">
                    {!upiConfig.enabled ? (
                      <div className="flex items-start gap-2.5 text-xs text-[#4D3F68]">
                        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <span>
                          UPI Scan-to-Pay QR is currently disabled in{' '}
                          <strong>Admin Portal → Payment QR &amp; UPI</strong>.
                        </span>
                      </div>
                    ) : !hasUpiReady ? (
                      <div className="flex items-start gap-2.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3">
                        <QrCode className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <span>
                          No Clinic UPI ID or custom QR configured yet. Ask Doctor/Owner to add it
                          under <strong>Admin Portal → Payment QR &amp; UPI</strong> to generate
                          live QR codes automatically.
                        </span>
                      </div>
                    ) : !upiConfig.showOnBillForm ? (
                      <div className="text-xs text-[#4D3F68]">
                        Bill form QR display is turned off in Admin Portal settings.
                      </div>
                    ) : (
                      upiQrUrl && (
                        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
                          <div className="p-2 bg-white rounded-xl border border-[#E5DDF5] shadow-xs shrink-0">
                            <img
                              src={upiQrUrl}
                              alt="UPI Payment QR"
                              className="w-32 h-32 object-contain"
                            />
                          </div>
                          <div className="flex-1 min-w-0 text-xs space-y-1.5 text-center sm:text-left">
                            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                              <span className="font-bold text-[#23084E] text-sm">
                                Scan &amp; Pay via UPI
                              </span>
                              <span className="px-2 py-0.5 rounded bg-[#F3EEFC] text-[#5B21B6] text-[10px] font-semibold">
                                {upiConfig.qrMode === 'dynamic_amount'
                                  ? 'Amount Auto-Filled'
                                  : upiConfig.qrMode === 'custom_uploaded'
                                    ? 'Official Clinic QR'
                                    : 'Open Amount QR'}
                              </span>
                            </div>
                            <div className="text-[#23084E] font-semibold truncate">
                              {upiConfig.merchantName}
                            </div>
                            {upiConfig.upiId.trim() && (
                              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                                <code className="font-mono text-[11px] text-[#5B21B6] bg-white px-2 py-0.5 rounded border border-[#E5DDF5]">
                                  {upiConfig.upiId}
                                </code>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(upiConfig.upiId).then(() => {
                                      setCopiedUpiId(true);
                                      window.setTimeout(() => setCopiedUpiId(false), 1800);
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[10px] font-semibold text-[#23084E]"
                                >
                                  {copiedUpiId ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-700" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3 text-[#5B21B6]" />
                                      Copy ID
                                    </>
                                  )}
                                </button>
                              </div>
                            )}
                            <div className="font-mono font-bold text-sm text-[#23084E]">
                              Payable: {formatMoney(currency, billPayableUpiAmount)}
                            </div>
                            <p className="text-[11px] text-[#4D3F68]">{upiConfig.instructions}</p>
                            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setUpiScanModal({
                                    qrUrl: upiQrUrl,
                                    amount: billPayableUpiAmount,
                                    patientName: billForm.patientName || 'Patient',
                                    reference: billForm.initialReference || 'New Bill',
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#23084E] hover:bg-[#3B0F7A] text-white text-[11px] font-semibold"
                              >
                                <Maximize2 className="w-3 h-3" />
                                Enlarge QR for Patient
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void downloadUpiQrStandeePng({
                                    qrImageUrl: upiQrUrl,
                                    clinicName: cms.clinicProfile.brandName.en,
                                    merchantName: upiConfig.merchantName,
                                    upiId: upiConfig.upiId,
                                    amountLabel:
                                      upiConfig.qrMode === 'dynamic_amount'
                                        ? formatMoney(currency, billPayableUpiAmount)
                                        : undefined,
                                    instructions: upiConfig.instructions,
                                    filename: `upi-qr-${billForm.patientCode || 'bill'}.png`,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] text-[11px] font-semibold"
                              >
                                <Download className="w-3 h-3 text-[#5B21B6]" />
                                Download QR
                              </button>
                            </div>
                          </div>
                        </div>
                      )
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] text-white text-sm font-semibold shadow-sm min-h-[44px]"
                >
                  Generate Invoice &amp; Record Payment
                </button>
              </form>
            </div>

            {/* Financial & Patient Billing Ledger */}
            <div className="xl:col-span-7 min-w-0 bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#23084E]">
                    Patient Invoices & Balance Ledger ({filteredInvoices.length})
                  </h2>
                  <p className="text-xs text-[#4D3F68]">
                    Collect pending installments or print itemized clinic receipts.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#4D3F68] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={invoiceSearch}
                      onChange={(e) => setInvoiceSearch(e.target.value)}
                      placeholder="Invoice # or patient..."
                      className="pl-8 pr-3 py-1.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                    />
                  </div>
                  <select
                    value={invoiceStatusFilter}
                    onChange={(e) =>
                      setInvoiceStatusFilter(
                        e.target.value as 'all' | 'paid' | 'partial' | 'unpaid' | 'void'
                      )
                    }
                    className="px-2.5 py-1.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                  >
                    <option value="all">All Status</option>
                    <option value="paid">Paid</option>
                    <option value="partial">Partial</option>
                    <option value="unpaid">Unpaid</option>
                    <option value="void">Void</option>
                  </select>
                </div>
              </div>

              {filteredInvoices.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#4D3F68] bg-[#FAF8FF] rounded-xl border border-dashed border-[#E5DDF5]">
                  No invoices recorded yet. Create a patient bill on the left.
                </div>
              ) : (
                <div className="space-y-3 max-h-[820px] overflow-y-auto pr-1">
                  {filteredInvoices.map((inv) => {
                    const statusStyles =
                      inv.paymentStatus === 'paid'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : inv.paymentStatus === 'partial'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : inv.paymentStatus === 'void'
                            ? 'bg-slate-100 text-slate-600 border-slate-200'
                            : 'bg-red-50 text-red-700 border-red-200';
                    return (
                      <div
                        key={inv.id}
                        className="border border-[#E5DDF5] rounded-xl p-4 bg-[#FAF8FF]/60 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[#23084E]">
                              {inv.invoiceNumber}
                            </span>
                            <span
                              className={`text-[11px] font-semibold uppercase px-2 py-0.5 rounded-md border ${statusStyles}`}
                            >
                              {inv.paymentStatus}
                            </span>
                            <span className="text-[11px] text-[#5B21B6] font-medium">
                              {inv.packageType}
                            </span>
                          </div>
                          <span className="font-mono text-xs text-[#4D3F68]">{inv.visitDate}</span>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-sm text-[#170F26]">
                              {inv.patientName}{' '}
                              <span className="font-mono text-xs text-[#5B21B6]">
                                ({inv.patientCode})
                              </span>
                            </div>
                            <div className="text-xs text-[#4D3F68]">{inv.serviceTitle}</div>
                          </div>

                          <div className="text-left sm:text-right font-mono text-xs space-y-0.5">
                            <div className="font-bold text-[#23084E]">
                              Total: {formatMoney(currency, inv.totalAmount)}
                            </div>
                            <div className="text-emerald-700">
                              Paid: {formatMoney(currency, inv.amountPaid)} ({inv.paymentMethod})
                            </div>
                            {inv.balanceDue > 0 && inv.paymentStatus !== 'void' && (
                              <div className="text-red-700 font-bold">
                                Due: {formatMoney(currency, inv.balanceDue)}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="pt-2 border-t border-[#E5DDF5] flex flex-wrap items-center justify-end gap-2">
                          {inv.balanceDue > 0 && inv.paymentStatus !== 'void' && (
                            <button
                              type="button"
                              onClick={() => {
                                setSettleModalInvoice(inv);
                                setSettleAmount(String(inv.balanceDue));
                                setSettleMethod('UPI');
                                setSettleReference('Balance Settlement');
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              Collect Balance
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setEditingInvoice(inv)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-[#5B21B6]" />
                            Edit
                          </button>

                          {deskCfg?.features?.enableReceiptPrint !== false && (
                            <button
                              type="button"
                              onClick={() => setReceiptModalInvoice(inv)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                            >
                              <FileText className="w-3.5 h-3.5 text-[#5B21B6]" />
                              Receipt
                            </button>
                          )}

                          {waReviewConfig.enabled && inv.paymentStatus !== 'void' && (
                            <button
                              type="button"
                              onClick={() => setWaReviewModalInvoice(inv)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#128C7E] hover:bg-[#0E7267] text-xs font-semibold text-white"
                              title="Send Bill & Bilingual Rating Request on WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              {waSentMap[inv.id] ? 'WhatsApp Sent ✓' : 'WhatsApp + Review'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => jumpInvoiceToClaimBill(inv)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#23084E] hover:bg-[#170536] text-xs font-semibold text-white"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" />
                            Claim Bill
                          </button>

                          <button
                            type="button"
                            onClick={() => setConfirmDeleteInvoice(inv)}
                            aria-label={`Delete invoice ${inv.invoiceNumber}`}
                            className="inline-flex items-center justify-center p-1.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4B: OFFICIAL TREATMENT CLAIM BILLS & INSURANCE EXPORTS */}
        {activeTab === 'claims' && (
          <ClinicClaimBillTab
            cms={cms}
            deskToken={deskToken}
            snapshot={snapshot}
            setSnapshot={setSnapshot}
            prefillClaimSeed={prefillClaimSeed}
            onClearPrefillSeed={() => setPrefillClaimSeed(null)}
            staffName={staffName}
            isAdmin={isAdmin}
            onNotify={notify}
          />
        )}

        {/* TAB 5: CLINICAL SOAP NOTES, ROM & HOME EXERCISE PLANS */}
        {activeTab === 'clinical' && (
          <ClinicClinicalNotesTab
            cms={cms}
            deskToken={deskToken}
            snapshot={snapshot}
            setSnapshot={setSnapshot}
            selectedPatientId={selectedClinicalPatientId}
            onSelectPatientId={setSelectedClinicalPatientId}
            onNotify={notify}
            onBookFollowUp={jumpPatientToWalkIn}
          />
        )}

        {/* TAB 5B: FINAL SUMMARY & TREATMENT CLEARANCE REPORT */}
        {activeTab === 'final_summary' && (
          <ClinicFinalSummaryTab
            cms={cms}
            deskToken={deskToken}
            snapshot={snapshot}
            selectedPatientId={selectedFinalSummaryPatientId}
            onSelectPatientId={setSelectedFinalSummaryPatientId}
            onNotify={notify}
          />
        )}

        {/* TAB 5C: MEDICAL / FITNESS CERTIFICATES & PATIENT CLINIC ID */}
        {activeTab === 'certificates_id' && (
          <ClinicCertificatesTab
            cms={cms}
            snapshot={snapshot}
            selectedPatientId={selectedCertPatientId}
            onSelectPatientId={setSelectedCertPatientId}
            onNotify={notify}
          />
        )}

        {/* TAB 6: SHIFT CLOSE, PETTY CASH EXPENSES, ANALYTICS & EXPORTS */}
        {activeTab === 'analytics' && (
          <ClinicShiftAnalyticsTab
            cms={cms}
            deskToken={deskToken}
            snapshot={snapshot}
            setSnapshot={setSnapshot}
            onNotify={notify}
            onJumpToWalkIn={jumpPatientToWalkIn}
            onJumpToBill={jumpPatientToBill}
            onJumpToClinical={jumpPatientToClinical}
          />
        )}

        {/* TAB 7: UNIFIED CLINIC REPORTS & MULTI-FORMAT EXPORTS */}
        {activeTab === 'reports' && (
          <ClinicReportsExportsTab
            onlineAppointments={onlineAppointments}
            snapshot={snapshot}
            cms={cms}
            googleConnected={Boolean(user && isAdmin)}
            onConnectGoogle={() => void signInWithGoogle()}
            onNotify={notify}
          />
        )}

        {/* TAB 8: CLINIC NOTIFICATIONS & ALERTS */}
        {activeTab === 'notifications' && (
          <ClinicNotificationsTab
            notifications={clinicNotifications}
            readIds={notifReadIds}
            onMarkRead={handleMarkNotifRead}
            onMarkAllRead={handleMarkAllNotifsRead}
            onResetRead={handleResetNotifRead}
            onNavigate={handleNavigateFromNotif}
          />
        )}

        {/* TAB 9: CLINIC AI COPILOT */}
        {activeTab === 'ai_copilot' && (
          <ClinicAiCopilotTab
            token={deskToken}
            cms={cms}
            snapshot={snapshot}
            currency={currency}
            initialPatientId={aiCopilotPatientId}
          />
        )}
        </main>
      </div>

      {/* Edit Patient Modal (All Fields) */}
      {editingPatient && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Edit Patient Profile · {editingPatient.patientCode}
              </h3>
              <button
                type="button"
                onClick={() => setEditingPatient(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEditedPatient(e)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={editingPatient.fullName}
                    onChange={(e) =>
                      setEditingPatient((p) => (p ? { ...p, fullName: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Phone *</label>
                  <input
                    type="tel"
                    required
                    value={editingPatient.phone}
                    onChange={(e) =>
                      setEditingPatient((p) => (p ? { ...p, phone: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Date of Birth <span className="font-normal text-[#4D3F68]">(Auto-Age)</span>
                  </label>
                  <input
                    type="date"
                    max={todayStr}
                    value={editingPatient.dateOfBirth || ''}
                    onChange={(e) => {
                      const dob = e.target.value;
                      const calcAge = calculateAgeFromDob(dob);
                      setEditingPatient((p) =>
                        p
                          ? {
                              ...p,
                              dateOfBirth: dob,
                              age: calcAge !== null ? calcAge : p.age,
                            }
                          : p
                      );
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Age</label>
                    <input
                      type="number"
                      min={1}
                      max={115}
                      value={editingPatient.age}
                      onChange={(e) =>
                        setEditingPatient((p) =>
                          p
                            ? {
                                ...p,
                                age: Math.max(1, Number(e.target.value) || 1),
                                dateOfBirth: '',
                              }
                            : p
                        )
                      }
                      className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Gender</label>
                    <select
                      value={editingPatient.gender}
                      onChange={(e) =>
                        setEditingPatient((p) =>
                          p
                            ? { ...p, gender: e.target.value as 'Female' | 'Male' | 'Other' }
                            : p
                        )
                      }
                      className="w-full px-2.5 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    >
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Email</label>
                  <input
                    type="email"
                    value={editingPatient.email}
                    onChange={(e) =>
                      setEditingPatient((p) => (p ? { ...p, email: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Referred By</label>
                  <input
                    type="text"
                    value={editingPatient.referredBy}
                    onChange={(e) =>
                      setEditingPatient((p) => (p ? { ...p, referredBy: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Address</label>
                  <input
                    type="text"
                    value={editingPatient.address}
                    onChange={(e) =>
                      setEditingPatient((p) => (p ? { ...p, address: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold">Orthopedic Discipline</label>
                    <button
                      type="button"
                      onClick={() =>
                        setShowCustomDisciplineForm((prev) => (prev === 'edit' ? null : 'edit'))
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[11px] font-semibold text-[#5B21B6]"
                    >
                      <Plus className="w-3 h-3" />
                      Add Custom
                    </button>
                  </div>
                  <select
                    value={editingPatient.serviceId}
                    onChange={(e) =>
                      setEditingPatient((p) => (p ? { ...p, serviceId: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {cms.services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title.en}
                        {s.active === false ? ' (Custom)' : ''}
                      </option>
                    ))}
                  </select>
                  {showCustomDisciplineForm === 'edit' && (
                    <div className="p-2.5 rounded-xl bg-[#FAF8FF] border border-[#D5C7F2] space-y-2 text-xs">
                      <input
                        type="text"
                        value={customDisciplineName}
                        onChange={(e) => setCustomDisciplineName(e.target.value)}
                        placeholder="New custom orthopedic discipline..."
                        maxLength={100}
                        className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <select
                          value={customDisciplineCategory}
                          onChange={(e) =>
                            setCustomDisciplineCategory(
                              e.target.value as 'spine' | 'limbs' | 'fracture'
                            )
                          }
                          className="px-2 py-1 bg-white border border-[#E5DDF5] rounded-lg text-[11px]"
                        >
                          <option value="limbs">Limbs &amp; Joints</option>
                          <option value="spine">Spine &amp; Posture</option>
                          <option value="fracture">Post-Fracture</option>
                        </select>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowCustomDisciplineForm(null)}
                            className="px-2 py-1 rounded border border-[#E5DDF5] bg-white text-[11px]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingCustomDiscipline}
                            onClick={() => void handleSaveCustomDiscipline('edit')}
                            className="px-2.5 py-1 rounded bg-[#5B21B6] text-white text-[11px] font-semibold"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Package Plan</label>
                  <input
                    type="text"
                    value={editingPatient.packageName}
                    onChange={(e) =>
                      setEditingPatient((p) => (p ? { ...p, packageName: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Completed Sessions</label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={editingPatient.completedSessions}
                    onChange={(e) =>
                      setEditingPatient((p) =>
                        p
                          ? { ...p, completedSessions: Math.max(0, Number(e.target.value) || 0) }
                          : p
                      )
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Total Sessions</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={editingPatient.totalSessions}
                    onChange={(e) =>
                      setEditingPatient((p) =>
                        p ? { ...p, totalSessions: Math.max(1, Number(e.target.value) || 1) } : p
                      )
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Pain Score (1-10)</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={editingPatient.painScore}
                    onChange={(e) =>
                      setEditingPatient((p) =>
                        p
                          ? {
                              ...p,
                              painScore: Math.min(10, Math.max(1, Number(e.target.value) || 1)),
                            }
                          : p
                      )
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Date of Registration</label>
                  <input
                    type="date"
                    max={todayStr}
                    value={editingPatient.registrationDate || editingPatient.createdAt.slice(0, 10)}
                    onChange={(e) =>
                      setEditingPatient((p) =>
                        p ? { ...p, registrationDate: e.target.value } : p
                      )
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Last Visit Date</label>
                  <input
                    type="date"
                    value={editingPatient.lastVisitDate}
                    onChange={(e) =>
                      setEditingPatient((p) => (p ? { ...p, lastVisitDate: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="flex items-center gap-2 text-xs text-[#170F26] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingPatient.isPostFracture}
                      onChange={(e) =>
                        setEditingPatient((p) =>
                          p ? { ...p, isPostFracture: e.target.checked } : p
                        )
                      }
                      className="w-4 h-4 accent-[#5B21B6]"
                    />
                    <span>Post-Fracture / ORIF Protocol Patient</span>
                  </label>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Condition / Diagnosis</label>
                  <input
                    type="text"
                    value={editingPatient.primaryCondition}
                    onChange={(e) =>
                      setEditingPatient((p) =>
                        p ? { ...p, primaryCondition: e.target.value } : p
                      )
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Medical Flags</label>
                  <input
                    type="text"
                    value={editingPatient.medicalFlags}
                    onChange={(e) =>
                      setEditingPatient((p) => (p ? { ...p, medicalFlags: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Clinical Notes</label>
                  <textarea
                    rows={2}
                    value={editingPatient.notes}
                    onChange={(e) =>
                      setEditingPatient((p) => (p ? { ...p, notes: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPatient(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white text-xs font-semibold"
                >
                  Save Patient
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Settle Balance Modal */}
      {settleModalInvoice && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Collect Balance · {settleModalInvoice.invoiceNumber}
              </h3>
              <button
                type="button"
                onClick={() => setSettleModalInvoice(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3 text-xs space-y-1">
              <div className="font-semibold text-[#23084E]">
                {settleModalInvoice.patientName} ({settleModalInvoice.patientCode})
              </div>
              <div className="font-mono text-red-700 font-bold">
                Outstanding Balance: {formatMoney(currency, settleModalInvoice.balanceDue)}
              </div>
            </div>
            <form onSubmit={(e) => void handleSettleBalance(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Collection Amount ({currency})
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={settleModalInvoice.balanceDue}
                  step="0.01"
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono font-bold bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Payment Method</label>
                <select
                  value={settleMethod}
                  onChange={(e) => setSettleMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                >
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="Card">Card</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Insurance">Insurance</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Receipt Reference / UTR</label>
                <input
                  type="text"
                  value={settleReference}
                  onChange={(e) => setSettleReference(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              {settleMethod === 'UPI' && (
                <div className="bg-[#FAF8FF] border border-[#D5C7F2] rounded-xl p-3">
                  {!upiConfig.enabled || !hasUpiReady ? (
                    <div className="text-xs text-[#4D3F68]">
                      Configure Clinic UPI ID under{' '}
                      <strong>Admin Portal → Payment QR &amp; UPI</strong> to display Scan-to-Pay QR
                      here.
                    </div>
                  ) : (
                    settleUpiQrUrl && (
                      <div className="flex items-center gap-3">
                        <img
                          src={settleUpiQrUrl}
                          alt="UPI Balance QR"
                          className="w-24 h-24 rounded-lg border border-[#E5DDF5] bg-white p-1 shrink-0"
                        />
                        <div className="text-xs min-w-0 space-y-1.5 flex-1">
                          <div className="font-bold text-[#23084E]">
                            Scan UPI QR to Pay Balance
                          </div>
                          {upiConfig.upiId.trim() && (
                            <div className="font-mono text-[11px] text-[#5B21B6] truncate">
                              {upiConfig.upiId}
                            </div>
                          )}
                          <div className="font-mono font-bold text-[#23084E]">
                            Amount:{' '}
                            {formatMoney(
                              currency,
                              Math.max(0, Number(settleAmount) || settleModalInvoice.balanceDue)
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setUpiScanModal({
                                qrUrl: settleUpiQrUrl,
                                amount: Math.max(
                                  0,
                                  Number(settleAmount) || settleModalInvoice.balanceDue
                                ),
                                patientName: settleModalInvoice.patientName,
                                reference: `${settleModalInvoice.invoiceNumber} · ${
                                  settleReference || 'Balance Settlement'
                                }`,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#23084E] hover:bg-[#3B0F7A] text-white text-[11px] font-semibold"
                          >
                            <Maximize2 className="w-3 h-3" />
                            Enlarge QR for Patient
                          </button>
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                Confirm Payment Received
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Printable Clinic Receipt / Invoice Modal */}
      {receiptModalInvoice && (
        <div className="printable-modal fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="max-w-2xl w-full space-y-3 my-auto">
            <div className="printable-clinic-report printable-single-page bg-white border border-[#E5DDF5] rounded-2xl overflow-hidden shadow-xl">
              <div className="bg-gradient-to-r from-[#23084E] to-[#5B21B6] text-white px-6 py-5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] font-semibold text-purple-200 uppercase tracking-wider">
                    Official Physiotherapy Fee Receipt
                  </div>
                  <h3 className="font-display text-xl font-bold">
                    {cms.clinicProfile.brandName.en}
                  </h3>
                  <div className="text-xs text-purple-100">
                    {cms.clinicProfile.specialistName.en}
                  </div>
                  <div className="text-[11px] text-purple-200 mt-0.5">
                    {cms.clinicProfile.locationValue.en} · {cms.clinicProfile.phoneValue}
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-xs text-purple-200">Invoice #</div>
                  <div className="text-lg font-bold">{receiptModalInvoice.invoiceNumber}</div>
                  <div className="text-xs text-purple-200">{receiptModalInvoice.visitDate}</div>
                </div>
              </div>

              <div className="p-6 space-y-5 text-sm">
                <div className="grid grid-cols-2 gap-4 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-4 text-xs">
                  <div>
                    <div className="text-[#4D3F68]">Patient Details</div>
                    <div className="font-bold text-[#23084E] text-sm mt-0.5">
                      {receiptModalInvoice.patientName}
                    </div>
                    <div className="font-mono text-[#4D3F68]">
                      ID: {receiptModalInvoice.patientCode}
                      {receiptModalInvoice.patientPhone
                        ? ` · ${receiptModalInvoice.patientPhone}`
                        : ''}
                    </div>
                    {receiptModalInvoice.referringDoctor && (
                      <div className="text-[#4D3F68] mt-0.5">
                        Ref: {receiptModalInvoice.referringDoctor}
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-[#4D3F68]">Treatment / Plan</div>
                    <div className="font-bold text-[#23084E] mt-0.5">
                      {receiptModalInvoice.serviceTitle}
                    </div>
                    <div className="text-[#5B21B6] font-semibold">
                      {receiptModalInvoice.packageType}
                    </div>
                    {receiptModalInvoice.dueDate && (
                      <div className="font-mono text-[#4D3F68] mt-0.5">
                        Due Date: {receiptModalInvoice.dueDate}
                      </div>
                    )}
                  </div>
                </div>

                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5DDF5] text-[#4D3F68] text-left">
                      <th className="py-2">Description</th>
                      <th className="py-2 text-center">Qty</th>
                      <th className="py-2 text-right">Rate</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receiptModalInvoice.items.map((item, idx) => (
                      <tr key={idx} className="border-b border-[#F3EEFC]">
                        <td className="py-2.5 font-medium text-[#170F26]">{item.description}</td>
                        <td className="py-2.5 text-center font-mono">{item.qty}</td>
                        <td className="py-2.5 text-right font-mono">
                          {formatMoney(currency, item.unitPrice)}
                        </td>
                        <td className="py-2.5 text-right font-mono font-semibold">
                          {formatMoney(currency, item.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="flex flex-col sm:flex-row justify-between gap-4 pt-2">
                  <div className="text-xs text-[#4D3F68] space-y-1">
                    <div className="font-semibold text-[#23084E]">Payment History</div>
                    {receiptModalInvoice.payments.length === 0 ? (
                      <div>No payment recorded yet.</div>
                    ) : (
                      receiptModalInvoice.payments.map((p) => (
                        <div key={p.id} className="font-mono">
                          {p.recordedAt.slice(0, 10)} · {p.method} ·{' '}
                          {formatMoney(currency, p.amount)} ({p.reference})
                        </div>
                      ))
                    )}
                  </div>

                  <div className="w-full sm:w-64 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#4D3F68]">Subtotal</span>
                      <span className="font-mono">
                        {formatMoney(currency, receiptModalInvoice.subtotal)}
                      </span>
                    </div>
                    {receiptModalInvoice.discountAmount > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>
                          Discount
                          {receiptModalInvoice.discountPercent
                            ? ` (${receiptModalInvoice.discountPercent}%)`
                            : ''}
                        </span>
                        <span className="font-mono">
                          -{formatMoney(currency, receiptModalInvoice.discountAmount)}
                        </span>
                      </div>
                    )}
                    {receiptModalInvoice.taxAmount > 0 && (
                      <div className="flex justify-between">
                        <span className="text-[#4D3F68]">
                          Tax
                          {receiptModalInvoice.taxPercent !== undefined
                            ? ` (${receiptModalInvoice.taxPercent}%)`
                            : ''}
                        </span>
                        <span className="font-mono">
                          {formatMoney(currency, receiptModalInvoice.taxAmount)}
                        </span>
                      </div>
                    )}
                    <div className="pt-1.5 border-t border-[#E5DDF5] flex justify-between font-bold text-sm text-[#23084E]">
                      <span>Net Total</span>
                      <span className="font-mono">
                        {formatMoney(currency, receiptModalInvoice.totalAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span>Amount Paid</span>
                      <span className="font-mono">
                        {formatMoney(currency, receiptModalInvoice.amountPaid)}
                      </span>
                    </div>
                    <div className="flex justify-between font-bold text-[#5B21B6]">
                      <span>Balance Due</span>
                      <span className="font-mono">
                        {formatMoney(currency, receiptModalInvoice.balanceDue)}
                      </span>
                    </div>
                  </div>
                </div>

                {receiptUpiQrUrl && (
                  <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5 flex items-center justify-between gap-4">
                    <div className="text-xs space-y-1 min-w-0">
                      <div className="font-bold text-[#23084E] inline-flex items-center gap-1.5">
                        <QrCode className="w-3.5 h-3.5 text-[#5B21B6]" />
                        <span>
                          {receiptModalInvoice.balanceDue > 0
                            ? 'Scan & Pay Remaining Balance via UPI'
                            : 'Official Clinic UPI Payment QR'}
                        </span>
                      </div>
                      <div className="text-[#4D3F68]">
                        {upiConfig.merchantName}
                        {upiConfig.upiId.trim() ? ` · ${upiConfig.upiId}` : ''}
                      </div>
                      <div className="font-mono font-bold text-[#5B21B6]">
                        {receiptModalInvoice.balanceDue > 0
                          ? `Due: ${formatMoney(currency, receiptModalInvoice.balanceDue)}`
                          : `Billed: ${formatMoney(currency, receiptModalInvoice.totalAmount)}`}
                      </div>
                    </div>
                    <img
                      src={receiptUpiQrUrl}
                      alt="Invoice UPI QR"
                      className="w-20 h-20 rounded-lg border border-[#E5DDF5] bg-white p-1 shrink-0"
                    />
                  </div>
                )}

                <div className="pt-4 border-t border-dashed border-[#D5C7F2] flex items-center justify-between text-[11px] text-[#4D3F68]">
                  <span>Authorized Clinic Desk Receipt · {cms.clinicProfile.brandName.en}</span>
                  <span className="uppercase font-bold text-[#5B21B6]">
                    Status: {receiptModalInvoice.paymentStatus}
                  </span>
                </div>
              </div>
            </div>

            <div className="no-print flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReceiptModalInvoice(null)}
                className="px-4 py-2.5 rounded-xl bg-white text-[#23084E] text-xs font-semibold"
              >
                Close
              </button>
              {waReviewConfig.enabled && (
                <button
                  type="button"
                  onClick={() => {
                    const inv = receiptModalInvoice;
                    setReceiptModalInvoice(null);
                    setWaReviewModalInvoice(inv);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#128C7E] hover:bg-[#0E7267] text-white text-xs font-semibold"
                >
                  <MessageCircle className="w-4 h-4" />
                  WhatsApp Bill &amp; Ask Review
                </button>
              )}
              <button
                type="button"
                onClick={() => triggerPrint('receipt')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#5B21B6] text-white text-xs font-semibold"
              >
                <Printer className="w-4 h-4" />
                Print Official Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Desk Booking Modal */}
      {editingBooking && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Edit Booking · {editingBooking.bookingCode}
              </h3>
              <button
                type="button"
                onClick={() => setEditingBooking(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEditedBooking(e)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Patient Name *</label>
                  <input
                    type="text"
                    required
                    value={editingBooking.patientName}
                    onChange={(e) =>
                      setEditingBooking((b) => (b ? { ...b, patientName: e.target.value } : b))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Phone *</label>
                  <input
                    type="tel"
                    required
                    value={editingBooking.patientPhone}
                    onChange={(e) =>
                      setEditingBooking((b) => (b ? { ...b, patientPhone: e.target.value } : b))
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Appointment Date</label>
                  <input
                    type="date"
                    required
                    value={editingBooking.appointmentDate}
                    onChange={(e) =>
                      setEditingBooking((b) =>
                        b ? { ...b, appointmentDate: e.target.value } : b
                      )
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Time Slot</label>
                  <select
                    value={editingBooking.slotKey}
                    onChange={(e) => {
                      const slot = cms.timeSlots.find((s) => s.slotKey === e.target.value);
                      setEditingBooking((b) =>
                        b
                          ? {
                              ...b,
                              slotKey: e.target.value,
                              timeSlot: slot?.label || b.timeSlot,
                            }
                          : b
                      );
                    }}
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {cms.timeSlots.map((s) => (
                      <option key={s.slotKey} value={s.slotKey}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Visit Channel</label>
                  <select
                    value={editingBooking.visitType}
                    onChange={(e) =>
                      setEditingBooking((b) =>
                        b
                          ? {
                              ...b,
                              visitType: e.target.value as DeskBookingRecord['visitType'],
                            }
                          : b
                      )
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    <option value="Walk-In">Walk-In</option>
                    <option value="Phone Desk">Phone Desk</option>
                    <option value="Home Visit">Home Visit</option>
                    <option value="Follow-Up">Follow-Up</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Queue Status</label>
                  <select
                    value={editingBooking.queueStatus}
                    onChange={(e) =>
                      setEditingBooking((b) =>
                        b ? { ...b, queueStatus: e.target.value as QueueStatus } : b
                      )
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    <option value="waiting">Waiting</option>
                    <option value="checked_in">Checked In</option>
                    <option value="in_session">In Therapy</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Treatment Discipline</label>
                  <select
                    value={editingBooking.serviceId}
                    onChange={(e) =>
                      setEditingBooking((b) => (b ? { ...b, serviceId: e.target.value } : b))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {cms.services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title.en}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Reception Notes</label>
                  <textarea
                    rows={2}
                    value={editingBooking.notes}
                    onChange={(e) =>
                      setEditingBooking((b) => (b ? { ...b, notes: e.target.value } : b))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingBooking(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white text-xs font-semibold"
                >
                  Save Booking
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Slot Block Reason Modal */}
      {editingSlotBlock && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Edit Slot Hold Reason · {editingSlotBlock.timeSlot}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSlotBlock(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveSlotBlockReason(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Hold / Block Reason</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={editingSlotBlock.reason}
                  onChange={(e) =>
                    setEditingSlotBlock((b) => (b ? { ...b, reason: e.target.value } : b))
                  }
                  className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSlotBlock(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white text-xs font-semibold"
                >
                  Update Reason
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Patient Invoice Modal */}
      {editingInvoice && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Edit Invoice · {editingInvoice.invoiceNumber}
              </h3>
              <button
                type="button"
                onClick={() => setEditingInvoice(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEditedInvoice(e)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Patient Name *</label>
                  <input
                    type="text"
                    required
                    value={editingInvoice.patientName}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv ? { ...inv, patientName: e.target.value } : inv
                      )
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Phone</label>
                  <input
                    type="tel"
                    value={editingInvoice.patientPhone}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv ? { ...inv, patientPhone: e.target.value } : inv
                      )
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Visit Date</label>
                  <input
                    type="date"
                    value={editingInvoice.visitDate}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv ? { ...inv, visitDate: e.target.value } : inv
                      )
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Due Date</label>
                  <input
                    type="date"
                    value={editingInvoice.dueDate || ''}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv ? { ...inv, dueDate: e.target.value } : inv
                      )
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Service Discipline</label>
                  <select
                    value={editingInvoice.serviceId}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv ? { ...inv, serviceId: e.target.value } : inv
                      )
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {cms.services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title.en}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Package Type</label>
                  <select
                    value={editingInvoice.packageType}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv
                          ? {
                              ...inv,
                              packageType: e.target.value as PatientInvoiceRecord['packageType'],
                            }
                          : inv
                      )
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    <option value="Single Session">Single Session</option>
                    <option value="5-Session Pack">5-Session Pack</option>
                    <option value="10-Session Pack">10-Session Pack</option>
                    <option value="Assessment Only">Assessment Only</option>
                    <option value="Home Visit">Home Visit</option>
                    <option value="Custom Plan">Custom Plan</option>
                  </select>
                </div>
              </div>

              <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#23084E]">Invoice Line Items</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingInvoice((inv) =>
                        inv
                          ? {
                              ...inv,
                              items: [
                                ...inv.items,
                                {
                                  description: 'Additional Modality / Session',
                                  qty: 1,
                                  unitPrice: 250,
                                  total: 250,
                                },
                              ],
                            }
                          : inv
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5B21B6]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Item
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
                      className="col-span-6 px-2.5 py-1.5 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                    />
                    <input
                      type="number"
                      min={1}
                      max={30}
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
                      className="col-span-2 px-2 py-1.5 text-xs font-mono bg-white border border-[#E5DDF5] rounded-lg text-center"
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
                      className="col-span-3 px-2 py-1.5 text-xs font-mono bg-white border border-[#E5DDF5] rounded-lg text-right"
                    />
                    <button
                      type="button"
                      disabled={editingInvoice.items.length <= 1}
                      onClick={() =>
                        setEditingInvoice((inv) =>
                          inv
                            ? {
                                ...inv,
                                items: inv.items.filter((_, i) => i !== idx),
                              }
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Discount ({currency})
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
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Tax %</label>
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
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Amount Paid ({currency})
                  </label>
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
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Payment Method</label>
                  <select
                    value={editingInvoice.paymentMethod}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv
                          ? { ...inv, paymentMethod: e.target.value as PaymentMethod }
                          : inv
                      )
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Card">Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Insurance">Insurance</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Referring Doctor</label>
                  <input
                    type="text"
                    value={editingInvoice.referringDoctor || ''}
                    onChange={(e) =>
                      setEditingInvoice((inv) =>
                        inv ? { ...inv, referringDoctor: e.target.value } : inv
                      )
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Notes</label>
                  <input
                    type="text"
                    value={editingInvoice.notes}
                    onChange={(e) =>
                      setEditingInvoice((inv) => (inv ? { ...inv, notes: e.target.value } : inv))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingInvoice(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white text-xs font-semibold"
                >
                  Save Invoice Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* In-App Delete Confirmations (Never window.confirm) */}
      {confirmDeletePatient && (() => {
        const linkedIa = (snapshot.initialAssessments || []).filter(
          (a) => a.patientId === confirmDeletePatient.id || a.patientCode === confirmDeletePatient.patientCode
        ).length;
        const linkedNotes = (snapshot.clinicalNotes || []).filter(
          (n) => n.patientId === confirmDeletePatient.id || n.patientCode === confirmDeletePatient.patientCode
        ).length;
        const linkedBookings = snapshot.bookings.filter(
          (b) => b.patientId === confirmDeletePatient.id
        ).length;
        const linkedInvoices = snapshot.invoices.filter(
          (i) => i.patientId === confirmDeletePatient.id || i.patientCode === confirmDeletePatient.patientCode
        ).length;
        return (
          <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Remove & Delete Patient Record?
              </h3>
              <p className="text-xs text-[#4D3F68] leading-relaxed">
                Permanently remove <strong>{confirmDeletePatient.fullName}</strong> (
                <span className="font-mono">{confirmDeletePatient.patientCode}</span>) from the
                Clinic Desk registered patient directory?
              </p>
              <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-[11px] text-[#4D3F68] space-y-2">
                <div>
                  Linked records found: <strong>{linkedIa}</strong> Initial Assessment(s),{' '}
                  <strong>{linkedNotes}</strong> Clinical Note(s),{' '}
                  <strong>{linkedBookings}</strong> Desk Booking(s),{' '}
                  <strong>{linkedInvoices}</strong> Invoice(s).
                </div>
                <label className="flex items-start gap-2 text-xs font-medium text-[#23084E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cascadeDeletePatient}
                    onChange={(e) => setCascadeDeletePatient(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-red-600 rounded"
                  />
                  <span>
                    Also remove all linked assessments, clinical notes, desk bookings & bills for
                    this patient
                  </span>
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={deletingPatientsBusy}
                  onClick={() => setConfirmDeletePatient(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingPatientsBusy}
                  onClick={() => void handleDeletePatient()}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold"
                >
                  {deletingPatientsBusy ? 'Removing...' : 'Delete Patient'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {bulkDeletePatientsMode && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-red-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-red-800">
              {bulkDeletePatientsMode === 'all'
                ? 'Remove All Registered Patients?'
                : `Delete ${selectedPatientIds.length} Selected Patient(s)?`}
            </h3>
            <p className="text-xs text-[#4D3F68] leading-relaxed">
              {bulkDeletePatientsMode === 'all'
                ? `This will permanently remove all ${snapshot.patients.length} registered patient record(s) from the Clinic Desk database.`
                : `This will permanently remove the ${selectedPatientIds.length} selected patient record(s) from the Clinic Desk database.`}
            </p>
            <label className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-900 cursor-pointer">
              <input
                type="checkbox"
                checked={cascadeDeletePatient}
                onChange={(e) => setCascadeDeletePatient(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-red-600 rounded"
              />
              <span>
                Also delete all linked Initial Assessments, Clinical Notes, Desk Bookings & Invoices
                for the removed patient(s)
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

      {confirmDeleteBooking && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-[#23084E]">
              Delete Desk Booking?
            </h3>
            <p className="text-xs text-[#4D3F68] leading-relaxed">
              Delete booking <strong>{confirmDeleteBooking.bookingCode}</strong> for{' '}
              <strong>{confirmDeleteBooking.patientName}</strong> ({confirmDeleteBooking.appointmentDate}{' '}
              · {confirmDeleteBooking.timeSlot})? The slot will become available immediately.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteBooking(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteBooking()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                Delete Booking
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteInvoice && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-[#23084E]">
              Delete Invoice Record?
            </h3>
            <p className="text-xs text-[#4D3F68] leading-relaxed">
              Permanently delete invoice <strong>{confirmDeleteInvoice.invoiceNumber}</strong> for{' '}
              <strong>{confirmDeleteInvoice.patientName}</strong> (
              {formatMoney(currency, confirmDeleteInvoice.totalAmount)})? This action cannot be
              undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteInvoice(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteInvoice()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                Delete Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full 360 Patient Search Details & Clinical History Modal */}
      <PatientProfileModal
        patient={
          viewingPatient
            ? snapshot.patients.find((p) => p.id === viewingPatient.id) || viewingPatient
            : null
        }
        snapshot={snapshot}
        cms={cms}
        currency={currency}
        onClose={() => setViewingPatient(null)}
        onEditPatient={(pt) => setEditingPatient(pt)}
        onDeletePatient={(pt) => {
          setViewingPatient(null);
          setConfirmDeletePatient(pt);
        }}
        onAdjustSession={(pt, delta) => void handleAdjustSession(pt, delta)}
        onCreateSession={handleCreatePatientSession}
        onJumpToAssessment={(pt) => jumpPatientToAssessment(pt)}
        onJumpToClinical={(pt) => jumpPatientToClinical(pt)}
        onJumpToBooking={(pt) => jumpPatientToWalkIn(pt)}
        onJumpToBilling={(pt) => jumpPatientToBill(pt)}
        onOpenReceipt={(inv) => setReceiptModalInvoice(inv)}
        onOpenLastHistory={(pt) => setHistoryPatient(pt)}
      />

      {/* Returning Patient Last Treatment History & Recovery Timeline Modal */}
      <PatientLastHistoryModal
        patient={
          historyPatient
            ? snapshot.patients.find((p) => p.id === historyPatient.id) || historyPatient
            : null
        }
        snapshot={snapshot}
        cms={cms}
        currency={currency}
        onClose={() => setHistoryPatient(null)}
        onOpenFullProfile={(pt) => setViewingPatient(pt)}
        onBookFollowUp={(pt) => jumpPatientToWalkIn(pt)}
        onJumpToClinical={(pt) => jumpPatientToClinical(pt)}
        onJumpToBilling={(pt) => jumpPatientToBill(pt)}
      />

      {/* Printable QR Appointment Pass Modal */}
      <AppointmentPassModal
        pass={activePassModal}
        t={TRANSLATIONS.en}
        onClose={() => setActivePassModal(null)}
      />

      {/* Enlarged Patient Scan-to-Pay UPI QR Modal */}
      {upiScanModal && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl my-auto">
            <div className="bg-gradient-to-r from-[#23084E] to-[#5B21B6] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-purple-200">
                  {cms.clinicProfile.brandName.en}
                </div>
                <h3 className="font-display text-lg font-bold truncate">
                  Scan &amp; Pay via UPI
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setUpiScanModal(null)}
                aria-label="Close UPI QR modal"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 flex flex-col items-center text-center space-y-4">
              <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs">
                <div className="text-left min-w-0">
                  <div className="font-semibold text-[#23084E] truncate">
                    {upiScanModal.patientName}
                  </div>
                  <div className="text-[11px] text-[#4D3F68] truncate">
                    {upiScanModal.reference}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] uppercase tracking-wider text-[#4D3F68]">
                    {upiConfig.qrMode === 'dynamic_amount' ? 'Payable Amount' : 'Billed Amount'}
                  </div>
                  <div className="font-mono text-base font-bold text-[#5B21B6]">
                    {upiConfig.qrMode === 'static_qr' && upiScanModal.amount <= 0
                      ? 'Any Amount'
                      : formatMoney(currency, upiScanModal.amount)}
                  </div>
                </div>
              </div>

              <div className="p-3 bg-white rounded-2xl border-2 border-[#E5DDF5] shadow-sm">
                <img
                  src={upiScanModal.qrUrl}
                  alt="Scan to Pay UPI QR Code"
                  className="w-64 h-64 object-contain"
                />
              </div>

              <div className="space-y-1.5 w-full">
                <div className="text-sm font-bold text-[#23084E]">{upiConfig.merchantName}</div>
                {upiConfig.upiId.trim() && (
                  <div className="flex items-center justify-center gap-2">
                    <code className="font-mono text-xs text-[#5B21B6] bg-[#FAF8FF] px-2.5 py-1 rounded-lg border border-[#E5DDF5]">
                      {upiConfig.upiId}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(upiConfig.upiId).then(() => {
                          setCopiedUpiId(true);
                          window.setTimeout(() => setCopiedUpiId(false), 1800);
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[11px] font-semibold text-[#23084E]"
                    >
                      {copiedUpiId ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-700" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3 text-[#5B21B6]" />
                          Copy ID
                        </>
                      )}
                    </button>
                  </div>
                )}
                {upiConfig.instructions.trim() && (
                  <p className="text-xs text-[#4D3F68] leading-relaxed pt-1">
                    {upiConfig.instructions}
                  </p>
                )}
              </div>

              <div className="w-full flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5DDF5]">
                <button
                  type="button"
                  onClick={() =>
                    void downloadUpiQrStandeePng({
                      qrImageUrl: upiScanModal.qrUrl,
                      clinicName: cms.clinicProfile.brandName.en,
                      merchantName: upiConfig.merchantName,
                      upiId: upiConfig.upiId,
                      amountLabel:
                        upiConfig.qrMode === 'dynamic_amount' && upiScanModal.amount > 0
                          ? formatMoney(currency, upiScanModal.amount)
                          : undefined,
                      instructions: upiConfig.instructions,
                      filename: `upi-scan-pay-${Date.now()}.png`,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                >
                  <Download className="w-3.5 h-3.5 text-[#5B21B6]" />
                  Download QR Standee
                </button>
                <button
                  type="button"
                  onClick={() => setUpiScanModal(null)}
                  className="px-4 py-2 rounded-xl bg-[#23084E] hover:bg-[#3B0F7A] text-white text-xs font-semibold"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <FeatureBroadcastModal
        broadcasts={cms.features.featureBroadcasts}
        portal="clinic"
      />
      <WhatsAppBillReviewModal
        invoice={waReviewModalInvoice}
        cms={cms}
        currency={currency}
        onClose={() => setWaReviewModalInvoice(null)}
        onMarkedSent={(invoiceId) => {
          setWaSentMap(markWhatsAppBillSent(invoiceId));
          notify('ok', 'Opened WhatsApp with bill receipt & bilingual review link.');
        }}
      />
    </div>
  );
}
