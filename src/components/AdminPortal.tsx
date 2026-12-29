import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Boxes,
  Calendar,
  CalendarOff,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileEdit,
  GraduationCap,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  MessageSquareQuote,
  Phone,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Trash2,
  Upload,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { CLINIC_IMAGES, CLINIC_SLOTS, Language } from '../data/clinicData';
import {
  ClinicCmsConfig,
  ClinicMediaConfig,
  ClinicSectionCopyConfig,
  DEFAULT_CMS_CONFIG,
  DEFAULT_MEDIA_CONFIG,
  DEFAULT_SECTION_COPY,
  ManagedService,
  ManagedTestimonial,
} from '../data/defaultCmsConfig';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  PRIMARY_ADMIN_EMAIL,
  VALIDATION_LIMITS,
} from '../lib/firebase';
import { useFirebase } from '../contexts/FirebaseContext';
import { AppointmentRecord, SlotLockRecord } from './BookingSection';
import { FirestoreTestimonial } from './TestimonialsSection';
import { AdminFinanceTab } from './AdminFinanceTab';
import { AdminInventoryTab } from './AdminInventoryTab';
import { AdminDeskControlTab } from './AdminDeskControlTab';
import { AdminPaymentQrTab } from './AdminPaymentQrTab';
import { AdminWhatsAppReviewTab } from './AdminWhatsAppReviewTab';
import { AdminNalamCourseTab } from './AdminNalamCourseTab';
import { AdminCarePlusTab } from './AdminCarePlusTab';
import { GoogleBusinessProfileManager } from './GoogleBusinessProfileManager';
import { AdminDemographicsTab } from './AdminDemographicsTab';
import { FeatureBroadcastModal } from './FeatureBroadcastModal';
import { PortalFestivalLayer, PortalGreetingPill } from './PortalFestivalLayer';
import { buildThemeCssVars, getActivePortalTheme } from '../lib/portalThemes';
import { PhysioLoader } from './PhysioLoader';
import {
  areClinicCmsConfigsEqual,
  buildFullClinicBackupPayload,
  canSyncWithFirestore,
  fetchAllClinicCloudData,
  fetchDeskSettingsFromCloud,
  fetchPublicClinicCmsFromCloud,
  hydrateServerDeskStore,
  mergeClinicCmsPreferNewest,
  mergeDeskSnapshots,
  parseFullClinicBackupJson,
  pushMissingRecordsToCloud,
  readLocalCmsBackup,
  readLocalDeskBackup,
  recoverLegacyFromOnlineFirestore,
  saveClinicCmsToCloud,
  subscribeClinicOperationalCloud,
  writeLocalCmsBackup,
  writeLocalDeskBackup,
} from '../lib/clinicFirestoreSync';

interface AdminUserRecord {
  id: string;
  email: string;
  name: string;
  role: 'specialist' | 'super_admin';
}

interface AdminPortalProps {
  cms: ClinicCmsConfig;
  onCmsUpdated: (next: ClinicCmsConfig) => void;
  onSwitchPortal?: (target: 'public' | 'clinic' | 'admin') => void;
}

type AdminTab =
  | 'profile'
  | 'about'
  | 'contact'
  | 'google-business'
  | 'media'
  | 'copy'
  | 'services'
  | 'fracture-bodymap'
  | 'schedule'
  | 'desk'
  | 'payment-qr'
  | 'whatsapp-review'
  | 'demographics'
  | 'finance'
  | 'inventory'
  | 'care-plus'
  | 'nalam-course'
  | 'testimonials'
  | 'security';

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function compressImageFileToDataUrl(file: File): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  try {
    const rawUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('read failed'));
      reader.readAsDataURL(file);
    });
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = rawUrl;
    });
    for (const maxDim of [960, 640]) {
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round((img.width || 400) * scale));
      const height = Math.max(1, Math.round((img.height || 400) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, width, height);

      const isPng = file.type === 'image/png';
      for (const mime of isPng ? ['image/webp', 'image/png', 'image/jpeg'] : ['image/webp', 'image/jpeg']) {
        for (const quality of [0.82, 0.68, 0.52]) {
          const out = canvas.toDataURL(mime, quality);
          if (out && out.length <= 220000) {
            return out;
          }
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

function normalizeCmsDraft(cfg: ClinicCmsConfig): ClinicCmsConfig {
  const defaultProfile = DEFAULT_CMS_CONFIG.clinicProfile;
  const incomingProfile = cfg.clinicProfile || defaultProfile;
  return {
    ...cfg,
    clinicProfile: {
      ...defaultProfile,
      ...incomingProfile,
      specialistPillars:
        Array.isArray(incomingProfile.specialistPillars) &&
        incomingProfile.specialistPillars.length > 0
          ? incomingProfile.specialistPillars
          : defaultProfile.specialistPillars,
      hoursTitle: incomingProfile.hoursTitle || defaultProfile.hoursTitle,
      locationTitle: incomingProfile.locationTitle || defaultProfile.locationTitle,
      phoneTitle: incomingProfile.phoneTitle || defaultProfile.phoneTitle,
      secondaryPhone: incomingProfile.secondaryPhone ?? defaultProfile.secondaryPhone ?? '',
      clinicEmail: incomingProfile.clinicEmail ?? defaultProfile.clinicEmail ?? '',
      mapUrl: incomingProfile.mapUrl ?? defaultProfile.mapUrl ?? '',
    },
    media: {
      ...DEFAULT_MEDIA_CONFIG,
      ...(cfg.media || {}),
    },
    sectionCopy: {
      ...DEFAULT_SECTION_COPY,
      ...(cfg.sectionCopy || {}),
    },
    deskPortal: {
      ...DEFAULT_CMS_CONFIG.deskPortal,
      ...(cfg.deskPortal || {}),
      features: {
        ...DEFAULT_CMS_CONFIG.deskPortal.features,
        ...(cfg.deskPortal?.features || {}),
      },
      serviceFees:
        Array.isArray(cfg.deskPortal?.serviceFees) && cfg.deskPortal.serviceFees.length > 0
          ? cfg.deskPortal.serviceFees
          : DEFAULT_CMS_CONFIG.deskPortal.serviceFees,
      billingProcedures:
        Array.isArray(cfg.deskPortal?.billingProcedures) &&
        cfg.deskPortal.billingProcedures.length > 0
          ? cfg.deskPortal.billingProcedures
          : DEFAULT_CMS_CONFIG.deskPortal.billingProcedures,
      assessmentTypes:
        Array.isArray(cfg.deskPortal?.assessmentTypes) && cfg.deskPortal.assessmentTypes.length > 0
          ? cfg.deskPortal.assessmentTypes
          : DEFAULT_CMS_CONFIG.deskPortal.assessmentTypes,
    },
  };
}

export function AdminPortal({ cms, onCmsUpdated, onSwitchPortal }: AdminPortalProps) {
  const { user, authReady, isAdmin, signInWithGoogle, signOutUser } = useFirebase();
  const [logoError, setLogoError] = useState(false);

  // Server-backed Admin Session State (held strictly in React memory)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState<string>('');
  const [manualLoggedOut, setManualLoggedOut] = useState<boolean>(false);
  const [googleLoginBusy, setGoogleLoginBusy] = useState<boolean>(false);
  const [authStatusLoading, setAuthStatusLoading] = useState(true);
  const [authConfigured, setAuthConfigured] = useState(true);
  const [envManaged, setEnvManaged] = useState(false);

  const [loginUsername, setLoginUsername] = useState('Admin');
  const [loginPassword, setLoginPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSubmitting, setLoginSubmitting] = useState(false);

  // CMS Draft State (with unsaved-edit preservation across live remote CMS updates)
  const [draft, setDraft] = useState<ClinicCmsConfig>(() => normalizeCmsDraft(cms));
  const lastAppliedCmsRef = useRef<ClinicCmsConfig>(normalizeCmsDraft(cms));
  const draftRef = useRef<ClinicCmsConfig>(draft);
  draftRef.current = draft;
  const [editLang, setEditLang] = useState<Language>('en');
  const [savingCms, setSavingCms] = useState(false);
  const [cmsFeedback, setCmsFeedback] = useState<string | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>('profile');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // New Service Form State
  const [showAddService, setShowAddService] = useState(false);
  const [newSvcTitleEn, setNewSvcTitleEn] = useState('');
  const [newSvcSubEn, setNewSvcSubEn] = useState('');
  const [newSvcDescEn, setNewSvcDescEn] = useState('');
  const [newSvcCat, setNewSvcCat] = useState<'spine' | 'limbs' | 'fracture'>('limbs');
  const [newSvcWindow, setNewSvcWindow] = useState('3–6 Weeks');

  // New Showcase Testimonial State
  const [newRevName, setNewRevName] = useState('');
  const [newRevRole, setNewRevRole] = useState('');
  const [newRevCond, setNewRevCond] = useState('');
  const [newRevOutcome, setNewRevOutcome] = useState('');
  const [newRevQuote, setNewRevQuote] = useState('');

  // Credentials update state
  const [curPass, setCurPass] = useState('');
  const [nextUser, setNextUser] = useState('');
  const [nextPass, setNextPass] = useState('');
  const [credMsg, setCredMsg] = useState<string | null>(null);

  // Firestore Live Operations State
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [slotLocks, setSlotLocks] = useState<SlotLockRecord[]>([]);
  const [testimonials, setTestimonials] = useState<FirestoreTestimonial[]>([]);
  const [admins, setAdmins] = useState<AdminUserRecord[]>([]);

  const [scheduleDate, setScheduleDate] = useState<string>(todayIso());
  const [blockReason, setBlockReason] = useState<string>('Surgery Rounds / Clinic Hold');

  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'specialist' | 'super_admin'>('specialist');
  const [adminActionMsg, setAdminActionMsg] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  // Cloud Firestore Permanent Sync + Legacy Recovery State
  const [cloudSyncRevision, setCloudSyncRevision] = useState<number>(0);
  const [cloudSyncBusy, setCloudSyncBusy] = useState<boolean>(false);
  const [cloudSyncSummary, setCloudSyncSummary] = useState<{
    lastSyncedAt: string;
    patients: number;
    bookings: number;
    invoices: number;
    finances: number;
    inventory: number;
    recoveredCount: number;
  } | null>(null);

  // Universal Edit & Delete Modal States
  const [editingSlotLock, setEditingSlotLock] = useState<SlotLockRecord | null>(null);
  const [newSlotLabel, setNewSlotLabel] = useState('');
  const [newSlotSession, setNewSlotSession] = useState<'morning' | 'evening'>('morning');
  const [confirmDeleteTimeSlotKey, setConfirmDeleteTimeSlotKey] = useState<string | null>(null);
  const [confirmDeleteServiceId, setConfirmDeleteServiceId] = useState<string | null>(null);
  const [confirmDeletePhaseIdx, setConfirmDeletePhaseIdx] = useState<number | null>(null);
  const [confirmDeleteZoneId, setConfirmDeleteZoneId] = useState<string | null>(null);
  const [editingShowcaseTestimonial, setEditingShowcaseTestimonial] =
    useState<ManagedTestimonial | null>(null);
  const [confirmDeleteShowcaseId, setConfirmDeleteShowcaseId] = useState<string | null>(null);
  const [editingFirestoreTestimonial, setEditingFirestoreTestimonial] =
    useState<FirestoreTestimonial | null>(null);
  const [confirmDeleteFirestoreReview, setConfirmDeleteFirestoreReview] =
    useState<FirestoreTestimonial | null>(null);
  const [editingSpecialist, setEditingSpecialist] = useState<AdminUserRecord | null>(null);
  const [confirmRevokeAdmin, setConfirmRevokeAdmin] = useState<AdminUserRecord | null>(null);

  const logoSrc = draft.media?.logo || CLINIC_IMAGES.logo;

  useEffect(() => {
    const incoming = normalizeCmsDraft(cms);
    if (areClinicCmsConfigsEqual(draftRef.current, lastAppliedCmsRef.current)) {
      lastAppliedCmsRef.current = incoming;
      setDraft(incoming);
    } else {
      lastAppliedCmsRef.current = incoming;
    }
  }, [cms]);

  useEffect(() => {
    setLogoError(false);
  }, [logoSrc]);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/auth-status')
      .then((res) => res.json())
      .then((data: { configured?: boolean; envManaged?: boolean; defaultUsernameHint?: string }) => {
        if (!active) return;
        setAuthConfigured(Boolean(data.configured));
        setEnvManaged(Boolean(data.envManaged));
        if (data.defaultUsernameHint) {
          setLoginUsername(data.defaultUsernameHint);
        }
      })
      .catch(() => {
        // ignore transient errors
      })
      .finally(() => {
        if (active) setAuthStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const userUid = user?.uid || '';

  // Attach Firestore listeners when BOTH Admin Portal session & Google Admin auth are active
  useEffect(() => {
    if (!adminToken || !authReady || !userUid || !isAdmin) return;

    const aptUnsub = onSnapshot(
      query(collection(db, 'appointments'), limit(200)),
      (snap) => {
        const list: AppointmentRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AppointmentRecord, 'id'>),
        }));
        list.sort(
          (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
        );
        setAppointments(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'appointments')
    );

    const lockUnsub = onSnapshot(
      query(
        collection(db, 'slotLocks'),
        where('lockType', 'in', ['booked', 'blocked']),
        limit(150)
      ),
      (snap) => {
        setSlotLocks(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<SlotLockRecord, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'slotLocks')
    );

    const revUnsub = onSnapshot(
      query(collection(db, 'testimonials'), limit(50)),
      (snap) => {
        const list: FirestoreTestimonial[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FirestoreTestimonial, 'id'>),
        }));
        list.sort(
          (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
        );
        setTestimonials(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'testimonials')
    );

    const adminsUnsub = onSnapshot(
      query(collection(db, 'admins'), limit(30)),
      (snap) => {
        setAdmins(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminUserRecord, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'admins')
    );

    return () => {
      aptUnsub();
      lockUnsub();
      revUnsub();
      adminsUnsub();
    };
  }, [adminToken, authReady, userUid, isAdmin]);

  const handleAdminBootstrap = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (loginPassword.length < 8) {
      setLoginError('Password must be at least 8 characters.');
      return;
    }
    if (loginPassword !== confirmPassword) {
      setLoginError('Passwords do not match.');
      return;
    }
    setLoginSubmitting(true);
    try {
      const res = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUsername.trim(), password: loginPassword }),
      });
      const data = (await res.json()) as {
        token?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setLoginError(data.error || 'Unable to set up admin credentials.');
        return;
      }
      setAuthConfigured(true);
      setAdminToken(data.token);
      setAdminUsername(data.username || loginUsername.trim());
      setNextUser(data.username || loginUsername.trim());
      setLoginPassword('');
      setConfirmPassword('');
    } catch {
      setLoginError('Network error while configuring admin portal.');
    } finally {
      setLoginSubmitting(false);
    }
  };

  const handleAdminLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUsername.trim(), password: loginPassword }),
      });
      const data = (await res.json()) as {
        token?: string;
        username?: string;
        envManaged?: boolean;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setLoginError(data.error || 'Invalid username or password.');
        return;
      }
      setAdminToken(data.token);
      setAdminUsername(data.username || loginUsername.trim());
      setEnvManaged(Boolean(data.envManaged));
      setNextUser(data.username || loginUsername.trim());
      setLoginPassword('');
      setManualLoggedOut(false);
    } catch {
      setLoginError('Unable to reach authentication server.');
    } finally {
      setLoginSubmitting(false);
    }
  };

  const handleGoogleAdminLogin = async (silentAuto = false) => {
    setLoginError(null);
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
      const res = await fetch('/api/admin/google-login', {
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
          setLoginError(
            data.error ||
              `Account ${currentUser.email || ''} is not authorized for Doctor & Owner Admin access.`
          );
        }
        return;
      }
      setManualLoggedOut(false);
      setAdminToken(data.token);
      setAdminUsername(data.username || currentUser.displayName || currentUser.email || 'Admin');
    } catch {
      if (!silentAuto) {
        setLoginError('Unable to complete Google sign-in for Admin Portal.');
      }
    } finally {
      setGoogleLoginBusy(false);
    }
  };

  // Seamless cross-device & post-publish auto-entry when Google specialist is already signed in
  useEffect(() => {
    if (!adminToken && !manualLoggedOut && authReady && user && isAdmin) {
      void handleGoogleAdminLogin(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken, manualLoggedOut, authReady, user, isAdmin]);

  const adminSyncInFlightRef = useRef<Promise<void> | null>(null);
  const initialAdminSyncedTokenRef = useRef<string>('');
  const adminCloudSyncedKeyRef = useRef<string>('');

  const runAdminCloudSyncAndRecover = async (options?: { showFeedback?: boolean }) => {
    if (!adminToken) return;
    if (adminSyncInFlightRef.current) return adminSyncInFlightRef.current;

    const task = (async () => {
      setCloudSyncBusy(true);
      try {
        const [serverCmsRes, serverSnapRes, cloudPublicCms] = await Promise.all([
          fetch('/api/clinic-content').catch(() => null),
          fetch('/api/admin/desk/snapshot', {
            headers: { Authorization: `Bearer ${adminToken}` },
          }).catch(() => null),
          fetchPublicClinicCmsFromCloud().catch(() => null),
        ]);

        const serverCms =
          serverCmsRes && serverCmsRes.ok
            ? ((await serverCmsRes.json()) as ClinicCmsConfig)
            : null;
        const localCms = readLocalCmsBackup();
        const cloudConnected = canSyncWithFirestore(isAdmin);
        const cloudDeskSettings = cloudConnected
          ? await fetchDeskSettingsFromCloud().catch(() => null)
          : null;
        const cloudCmsMerged = cloudPublicCms
          ? ({
              ...cloudPublicCms,
              ...(cloudDeskSettings ? { deskPortal: cloudDeskSettings } : {}),
            } as Partial<ClinicCmsConfig>)
          : null;

        const mergedCms = normalizeCmsDraft(
          mergeClinicCmsPreferNewest(draft, localCms, serverCms, cloudCmsMerged)
        );
        writeLocalCmsBackup(mergedCms);
        if (!areClinicCmsConfigsEqual(cms, mergedCms)) {
          setDraft(mergedCms);
          onCmsUpdated(mergedCms);
        }

      // Push merged CMS to server & cloud if either was behind or desk doc missing
      const mergedTs = Date.parse(mergedCms.updatedAt || '') || 0;
      const serverTs = Date.parse(serverCms?.updatedAt || '') || 0;
      const cloudTs = Date.parse(cloudPublicCms?.updatedAt || '') || 0;
      if (mergedTs > serverTs || !serverCms) {
        await fetch('/api/admin/clinic-content', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify(mergedCms),
        }).catch(() => undefined);
      }
      if (cloudConnected && (mergedTs > cloudTs || !cloudPublicCms || !cloudDeskSettings)) {
        await saveClinicCmsToCloud(mergedCms, true);
      }

      const serverSnap =
        serverSnapRes && serverSnapRes.ok
          ? ((await serverSnapRes.json()) as Parameters<typeof mergeDeskSnapshots>[0])
          : null;
      const localDesk = readLocalDeskBackup();
      let combined = mergeDeskSnapshots(serverSnap, localDesk);
      let recoveredCount = 0;

      if (cloudConnected) {
        const cloudRes = await fetchAllClinicCloudData();
        combined = mergeDeskSnapshots(cloudRes.snapshot, combined);
        const rec = recoverLegacyFromOnlineFirestore(
          combined,
          cloudRes.appointments,
          cloudRes.slotLocks,
          mergedCms.services
        );
        combined = rec.recoveredSnapshot;
        recoveredCount =
          rec.recoveredPatientsCount + rec.recoveredBookingsCount + rec.recoveredBlocksCount;

        await pushMissingRecordsToCloud(combined, cloudRes.snapshot);
      }

      const hydrated = (await hydrateServerDeskStore(adminToken, combined)) || combined;
      writeLocalDeskBackup(hydrated);
      setCloudSyncSummary({
        lastSyncedAt: new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        patients: hydrated.patients.length,
        bookings: hydrated.bookings.length,
        invoices: hydrated.invoices.length,
        finances: (hydrated.expenses || []).length + (hydrated.incomes || []).length,
        inventory: (hydrated.inventory || []).length,
        recoveredCount,
      });
      setCloudSyncRevision((r) => r + 1);
      if (options?.showFeedback) {
        if (!cloudConnected) {
          setCmsFeedback(
            'Synced locally only. Connect Google Sync above to push all clinic data & settings permanently to Cloud Firestore before publishing.'
          );
        } else {
          setCmsFeedback(
            recoveredCount > 0
              ? `Cloud Sync complete! Recovered ${recoveredCount} old record(s) and mirrored everything to Cloud Firestore.`
              : 'Cloud Sync complete! All website settings, Payment QR, patients & accounts are safely mirrored in Cloud Firestore.'
          );
        }
      }
      } catch (err) {
        if (options?.showFeedback) {
          const msg = err instanceof Error ? err.message : 'Unable to reach Cloud Firestore during sync.';
          setCmsFeedback(`Cloud Sync warning: ${msg}`);
        }
      } finally {
        adminSyncInFlightRef.current = null;
        setCloudSyncBusy(false);
      }
    })();

    adminSyncInFlightRef.current = task;
    return task;
  };

  useEffect(() => {
    if (!adminToken) {
      initialAdminSyncedTokenRef.current = '';
      adminCloudSyncedKeyRef.current = '';
      return;
    }
    const cloudKey = authReady && userUid && isAdmin ? `${adminToken}|${userUid}` : '';
    if (initialAdminSyncedTokenRef.current !== adminToken) {
      initialAdminSyncedTokenRef.current = adminToken;
      if (cloudKey) {
        adminCloudSyncedKeyRef.current = cloudKey;
      }
      void runAdminCloudSyncAndRecover();
      return;
    }
      if (cloudKey && adminCloudSyncedKeyRef.current !== cloudKey) {
      adminCloudSyncedKeyRef.current = cloudKey;
      void runAdminCloudSyncAndRecover();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken, authReady, userUid, isAdmin]);

  // Real-time multi-device operational sync across computers & browsers once initial sync completes
  const liveRevisionTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!adminToken || !authReady || !userUid || !isAdmin) return;
    let initialDone = false;
    const readyTimer = window.setTimeout(() => {
      initialDone = true;
    }, 1800);

    const unsubOps = subscribeClinicOperationalCloud((patch) => {
      const prev = readLocalDeskBackup() || {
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
      const next = {
        ...prev,
        ...patch,
      };
      writeLocalDeskBackup(next);
      setCloudSyncSummary({
        lastSyncedAt: new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        patients: next.patients.length,
        bookings: next.bookings.length,
        invoices: next.invoices.length,
        finances: (next.expenses || []).length + (next.incomes || []).length,
        inventory: (next.inventory || []).length,
        recoveredCount: 0,
      });
      if (initialDone) {
        if (liveRevisionTimerRef.current) {
          window.clearTimeout(liveRevisionTimerRef.current);
        }
        liveRevisionTimerRef.current = window.setTimeout(() => {
          setCloudSyncRevision((r) => r + 1);
        }, 350);
      }
    });

    return () => {
      window.clearTimeout(readyTimer);
      if (liveRevisionTimerRef.current) {
        window.clearTimeout(liveRevisionTimerRef.current);
      }
      unsubOps();
    };
  }, [adminToken, authReady, userUid, isAdmin]);

  const handleImportBackupJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !adminToken) return;
    setCloudSyncBusy(true);
    try {
      const text = await file.text();
      const { cms: importedCms, deskSnapshot: imported } = parseFullClinicBackupJson(text);
      if (importedCms) {
        const stampedCms = normalizeCmsDraft({
          ...mergeClinicCmsPreferNewest(draft, importedCms),
          updatedAt: new Date().toISOString(),
        });
        const cmsPutRes = await fetch('/api/admin/clinic-content', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify(stampedCms),
        }).catch(() => null);
        const finalCms =
          cmsPutRes && cmsPutRes.ok
            ? normalizeCmsDraft((await cmsPutRes.json()) as ClinicCmsConfig)
            : stampedCms;
        setDraft(finalCms);
        onCmsUpdated(finalCms);
        writeLocalCmsBackup(finalCms);
        if (canSyncWithFirestore(isAdmin)) {
          await saveClinicCmsToCloud(finalCms, true);
        }
      }

      const localDesk = readLocalDeskBackup();
      const cloudRes = canSyncWithFirestore(isAdmin)
        ? await fetchAllClinicCloudData().catch(() => null)
        : null;
      const merged = mergeDeskSnapshots(localDesk, cloudRes?.snapshot, imported);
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
          }
        );
      }
      const hydrated = (await hydrateServerDeskStore(adminToken, merged)) || merged;
      writeLocalDeskBackup(hydrated);
      setCloudSyncSummary({
        lastSyncedAt: new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        patients: hydrated.patients.length,
        bookings: hydrated.bookings.length,
        invoices: hydrated.invoices.length,
        finances: (hydrated.expenses || []).length + (hydrated.incomes || []).length,
        inventory: (hydrated.inventory || []).length,
        recoveredCount: imported.patients.length + imported.invoices.length + imported.bookings.length,
      });
      setCloudSyncRevision((r) => r + 1);
      setCmsFeedback(
        `Backup restored: ${imported.patients.length} patients, ${imported.bookings.length} bookings, ${imported.invoices.length} invoices${
          importedCms ? ' + Website & Payment QR settings' : ''
        } merged${canSyncWithFirestore(isAdmin) ? ' & synced to Cloud Firestore.' : ' locally (connect Google Sync to push to Cloud Firestore).'}`
      );
    } catch {
      setCmsFeedback('Could not import backup JSON. Please check that the file is a valid Clinic export.');
    } finally {
      setCloudSyncBusy(false);
    }
  };

  const handleDownloadFullBackupJson = async () => {
    if (!adminToken) return;
    setCloudSyncBusy(true);
    try {
      const [serverSnapRes, cloudRes] = await Promise.all([
        fetch('/api/admin/desk/snapshot', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }).catch(() => null),
        canSyncWithFirestore(isAdmin)
          ? fetchAllClinicCloudData().catch(() => null)
          : Promise.resolve(null),
      ]);
      const serverSnap =
        serverSnapRes && serverSnapRes.ok
          ? ((await serverSnapRes.json()) as Parameters<typeof mergeDeskSnapshots>[0])
          : null;
      const merged = mergeDeskSnapshots(serverSnap, readLocalDeskBackup(), cloudRes?.snapshot);
      const payload = buildFullClinicBackupPayload(draft, merged);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kamatchi-nalam-full-backup-${todayIso()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setCmsFeedback(
        `Downloaded full JSON backup (${merged.patients.length} patients, ${merged.bookings.length} bookings, ${merged.invoices.length} invoices + Website/QR settings).`
      );
    } catch {
      setCmsFeedback('Could not export full backup JSON.');
    } finally {
      setCloudSyncBusy(false);
    }
  };

  const saveCmsConfig = async (
    nextConfig: ClinicCmsConfig,
    message = 'Changes published permanently to live clinic website & Cloud Firestore.'
  ) => {
    if (!adminToken) return;
    setSavingCms(true);
    setCmsFeedback(null);
    const stamped: ClinicCmsConfig = {
      ...nextConfig,
      updatedAt: new Date().toISOString(),
    };
    try {
      const res = await fetch('/api/admin/clinic-content', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(stamped),
      });
      if (res.status === 401) {
        setAdminToken(null);
        setLoginError('Session expired. Please sign in again.');
        return;
      }
      const saved = (await res.json()) as ClinicCmsConfig;
      if (res.ok) {
        const normalized = normalizeCmsDraft(saved);
        setDraft(normalized);
        onCmsUpdated(normalized);
        writeLocalCmsBackup(normalized);
        if (canSyncWithFirestore(isAdmin)) {
          try {
            await saveClinicCmsToCloud(normalized, true);
            setCmsFeedback(message);
          } catch (cloudErr) {
            const detail =
              cloudErr instanceof Error ? cloudErr.message : 'Cloud Firestore write failed.';
            setCmsFeedback(
              `Saved locally, but Cloud Firestore sync failed (${detail}). Connect/verify Google Admin and click "Sync & Recover Old Data" before publishing.`
            );
          }
        } else {
          setCmsFeedback(
            'Saved to local container ONLY. Connect Google Sync above and publish again so changes survive app re-publishing.'
          );
        }
      } else {
        setCmsFeedback('Failed to save configuration.');
      }
    } catch {
      setCmsFeedback('Network error while saving clinic settings.');
    } finally {
      setSavingCms(false);
    }
  };

  const handleResetCms = async () => {
    if (!adminToken) return;
    setSavingCms(true);
    setCmsFeedback(null);
    try {
      const res = await fetch('/api/admin/clinic-content/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const reset = normalizeCmsDraft({
          ...((await res.json()) as ClinicCmsConfig),
          updatedAt: new Date().toISOString(),
        });
        setDraft(reset);
        onCmsUpdated(reset);
        writeLocalCmsBackup(reset);
        if (canSyncWithFirestore(isAdmin)) {
          await saveClinicCmsToCloud(reset, true);
        }
        setCmsFeedback('Website content and images restored to defaults.');
      }
    } finally {
      setSavingCms(false);
    }
  };

  const uploadImageFile = async (
    file: File,
    slotKey: string,
    onSuccess: (url: string) => void
  ) => {
    if (!adminToken) return;
    setUploadError(null);
    if (file.size > 4 * 1024 * 1024) {
      setUploadError('Image must be 4MB or smaller (PNG, JPG, or WEBP).');
      return;
    }
    setUploadingSlot(slotKey);
    try {
      const compressedDataUrl = await compressImageFileToDataUrl(file);
      if (compressedDataUrl) {
        onSuccess(compressedDataUrl);
        setCmsFeedback('Image ready for permanent cloud save. Click "Publish All Changes".');
        return;
      }

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/admin/upload-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          filename: file.name,
          dataUrl,
        }),
      });
      const payload = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !payload.url) {
        setUploadError(payload.error || 'Image upload failed.');
        return;
      }
      onSuccess(payload.url);
      setCmsFeedback('Image uploaded. Click "Publish All Changes" to go live.');
    } catch {
      setUploadError('Network error during image upload.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleMediaUploadChange = (
    e: ChangeEvent<HTMLInputElement>,
    mediaKey: keyof ClinicMediaConfig
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void uploadImageFile(file, `media-${mediaKey}`, (url) => {
      setDraft((prev) => ({
        ...prev,
        media: {
          ...prev.media,
          [mediaKey]: url,
        },
      }));
    });
  };

  const handleServiceImageUploadChange = (
    e: ChangeEvent<HTMLInputElement>,
    serviceIdx: number
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void uploadImageFile(file, `svc-${serviceIdx}`, (url) => {
      setDraft((prev) => {
        const nextServices = [...prev.services];
        if (nextServices[serviceIdx]) {
          nextServices[serviceIdx] = { ...nextServices[serviceIdx], image: url };
        }
        return { ...prev, services: nextServices };
      });
    });
  };

  const handleAddService = (e: FormEvent) => {
    e.preventDefault();
    if (!newSvcTitleEn.trim()) return;
    const slug = newSvcTitleEn
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const numStr = String(draft.services.length + 1).padStart(2, '0');
    const created: ManagedService = {
      id: `${slug || 'service'}-${Date.now().toString(36).slice(-4)}`,
      number: numStr,
      category: newSvcCat,
      bodyZoneId: 'spine',
      active: true,
      title: { en: newSvcTitleEn.trim(), ta: newSvcTitleEn.trim(), hi: newSvcTitleEn.trim() },
      subtitle: {
        en: newSvcSubEn.trim() || 'Orthopedic Physiotherapy',
        ta: newSvcSubEn.trim() || 'எலும்பு பிசியோதெரபி',
        hi: newSvcSubEn.trim() || 'ऑर्थोपेडिक फिजियोथेरेपी',
      },
      description: {
        en: newSvcDescEn.trim() || 'Targeted specialist physiotherapy and mobility restoration.',
        ta: newSvcDescEn.trim() || 'துல்லியமான எலும்பு மற்றும் மூட்டு இயன்முறை சிகிச்சை.',
        hi: newSvcDescEn.trim() || 'विशेषज्ञ ऑर्थोपेडिक फिजियोथेरेपी और पुनर्वास।',
      },
      modalities: [
        { en: 'Manual Therapy', ta: 'கைமுறை சிகிச்சை', hi: 'मैनुअल थेरेपी' },
        { en: 'Guided Rehabilitation', ta: 'மறுவாழ்வு பயிற்சி', hi: 'पुनर्वास व्यायाम' },
      ],
      recoveryWindow: {
        en: newSvcWindow.trim() || '3–6 Weeks',
        ta: newSvcWindow.trim() || '3–6 வாரங்கள்',
        hi: newSvcWindow.trim() || '3–6 सप्ताह',
      },
    };
    const nextConfig: ClinicCmsConfig = {
      ...draft,
      services: [...draft.services, created],
    };
    setDraft(nextConfig);
    void saveCmsConfig(nextConfig, 'New service added and published.');
    setNewSvcTitleEn('');
    setNewSvcSubEn('');
    setNewSvcDescEn('');
    setShowAddService(false);
  };

  const handleAddShowcaseTestimonial = (e: FormEvent) => {
    e.preventDefault();
    if (!newRevName.trim() || !newRevQuote.trim()) return;
    const item: ManagedTestimonial = {
      id: `cms-${Date.now()}`,
      patientName: newRevName.trim(),
      patientRole: {
        en: newRevRole.trim() || 'Verified Patient',
        ta: newRevRole.trim() || 'நோயாளி',
        hi: newRevRole.trim() || 'मरीज',
      },
      conditionTag: {
        en: newRevCond.trim() || 'Orthopedic Physiotherapy',
        ta: newRevCond.trim() || 'எலும்பு சிகிச்சை',
        hi: newRevCond.trim() || 'ऑर्थोपेडिक उपचार',
      },
      outcomeMetric: {
        en: newRevOutcome.trim() || 'Full Mobility Restored',
        ta: newRevOutcome.trim() || 'முழு இயக்கம் மீட்பு',
        hi: newRevOutcome.trim() || 'संपूर्ण गतिशीलता बहाल',
      },
      quote: {
        en: newRevQuote.trim(),
        ta: newRevQuote.trim(),
        hi: newRevQuote.trim(),
      },
      rating: 5,
      dateLabel: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
      enabled: true,
    };
    const nextConfig: ClinicCmsConfig = {
      ...draft,
      showcaseTestimonials: [item, ...draft.showcaseTestimonials],
    };
    setDraft(nextConfig);
    void saveCmsConfig(nextConfig, 'Patient testimonial published.');
    setNewRevName('');
    setNewRevRole('');
    setNewRevCond('');
    setNewRevOutcome('');
    setNewRevQuote('');
  };

  const handleChangeCredentials = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setCredMsg(null);
    const res = await fetch('/api/admin/change-credentials', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        currentPassword: curPass,
        newUsername: nextUser.trim(),
        newPassword: nextPass,
      }),
    });
    const data = (await res.json()) as { token?: string; username?: string; error?: string };
    if (!res.ok || !data.token) {
      setCredMsg(data.error || 'Failed to update credentials.');
      return;
    }
    setAdminToken(data.token);
    setAdminUsername(data.username || nextUser.trim());
    setEnvManaged(false);
    setCurPass('');
    setNextPass('');
    setCredMsg('Admin login credentials updated.');
  };

  const dateSlotMap = useMemo(() => {
    const map: Record<string, SlotLockRecord> = {};
    for (const l of slotLocks) {
      if (l.appointmentDate === scheduleDate) {
        map[l.slotKey] = l;
      }
    }
    return map;
  }, [slotLocks, scheduleDate]);

  const toggleBlockSlot = async (slotKey: string, label: string) => {
    const lockId = `${scheduleDate}_${slotKey}`;
    const existing = dateSlotMap[slotKey];
    try {
      if (existing) {
        if (existing.lockType === 'blocked') {
          await deleteDoc(doc(db, 'slotLocks', lockId));
        }
      } else {
        await setDoc(doc(db, 'slotLocks', lockId), {
          appointmentDate: scheduleDate,
          timeSlot: label,
          slotKey,
          lockType: 'blocked',
          appointmentId: '',
          reason: (blockReason.trim() || 'Clinic Hold').slice(0, 120),
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `slotLocks/${lockId}`);
    }
  };

  const handleSaveSlotLockReason = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingSlotLock) return;
    try {
      await updateDoc(doc(db, 'slotLocks', editingSlotLock.id), {
        reason: editingSlotLock.reason.trim().slice(0, 120) || 'Clinic Hold',
      });
      setEditingSlotLock(null);
      setCmsFeedback('Slot hold reason updated.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `slotLocks/${editingSlotLock.id}`);
    }
  };

  const updateTestimonialStatus = async (
    item: FirestoreTestimonial,
    status: FirestoreTestimonial['status']
  ) => {
    try {
      await updateDoc(doc(db, 'testimonials', item.id), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `testimonials/${item.id}`);
    }
  };

  const handleSaveEditedFirestoreTestimonial = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingFirestoreTestimonial) return;
    try {
      await updateDoc(doc(db, 'testimonials', editingFirestoreTestimonial.id), {
        patientName: editingFirestoreTestimonial.patientName.trim().slice(0, 80),
        patientRole: editingFirestoreTestimonial.patientRole.trim().slice(0, 80),
        conditionTag: editingFirestoreTestimonial.conditionTag.trim().slice(0, 80),
        outcomeMetric: editingFirestoreTestimonial.outcomeMetric.trim().slice(0, 100),
        quote: editingFirestoreTestimonial.quote.trim().slice(0, 600),
        rating: Math.min(5, Math.max(1, Math.round(editingFirestoreTestimonial.rating || 5))),
        status: editingFirestoreTestimonial.status,
        language: editingFirestoreTestimonial.language,
        updatedAt: serverTimestamp(),
      });
      setEditingFirestoreTestimonial(null);
      setCmsFeedback('Patient review updated.');
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        `testimonials/${editingFirestoreTestimonial.id}`
      );
    }
  };

  const deleteTestimonial = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'testimonials', id));
      setConfirmDeleteFirestoreReview(null);
      setCmsFeedback('Patient review deleted.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `testimonials/${id}`);
    }
  };

  const handleAddSpecialist = async (e: FormEvent) => {
    e.preventDefault();
    setAdminActionMsg(null);
    const uid = newAdminUid.trim();
    const email = newAdminEmail.trim();
    const name = newAdminName.trim();
    if (!/^[a-zA-Z0-9_-]{4,128}$/.test(uid) || !email || !name) {
      setAdminActionMsg('Please enter a valid Firebase UID, email, and specialist name.');
      return;
    }

    try {
      await setDoc(doc(db, 'admins', uid), {
        email: email.slice(0, 140),
        name: name.slice(0, 100),
        role: newAdminRole,
        createdAt: serverTimestamp(),
      });
      setNewAdminUid('');
      setNewAdminEmail('');
      setNewAdminName('');
      setAdminActionMsg('Specialist admin access granted.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `admins/${uid}`);
    }
  };

  const handleSaveEditedSpecialist = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingSpecialist) return;
    try {
      await updateDoc(doc(db, 'admins', editingSpecialist.id), {
        name: editingSpecialist.name.trim().slice(0, 100),
        email: editingSpecialist.email.trim().slice(0, 140),
        role: editingSpecialist.role,
      });
      setEditingSpecialist(null);
      setAdminActionMsg('Specialist admin details updated.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `admins/${editingSpecialist.id}`);
    }
  };

  const removeSpecialist = async (uid: string) => {
    try {
      await deleteDoc(doc(db, 'admins', uid));
      setConfirmRevokeAdmin(null);
      setAdminActionMsg('Specialist admin access revoked.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `admins/${uid}`);
    }
  };

  const handleCopyUid = async (uid: string) => {
    try {
      await navigator.clipboard.writeText(uid);
      setCopiedUid(true);
      window.setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      setAdminActionMsg(`Your Firebase User UID: ${uid}`);
    }
  };

  const renderGoogleSyncBanner = () => {
    if (user && isAdmin) return null;
    return (
      <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 shadow-xs">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-[#5B21B6] shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h3 className="font-display text-base font-bold text-[#170F26]">
              Connect Clinic Google Account for Live Patient Records
            </h3>
            <p className="text-xs text-[#4D3F68]">
              {user && !isAdmin
                ? `Signed in as ${user.email}. Switch to ${PRIMARY_ADMIN_EMAIL} or share your Firebase User UID below with the clinic owner to authorize this specialist Google account.`
                : 'Sign in with your authorized clinic Google account to sync live patient bookings, slot locks, and submitted reviews from Firestore.'}
            </p>
            {user && !isAdmin && (
              <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] text-xs">
                <span className="font-semibold text-[#23084E]">Firebase User UID:</span>
                <code className="font-mono text-[#5B21B6] select-all">{user.uid}</code>
                <button
                  type="button"
                  onClick={() => void handleCopyUid(user.uid)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#23084E] font-semibold"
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
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void signInWithGoogle()}
          className="px-4 py-2.5 bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors"
        >
          {user ? 'Switch Google Account' : 'Connect Google Account'}
        </button>
      </div>
    );
  };

  const navItems: {
    id: AdminTab;
    label: string;
    icon: typeof Settings2;
    group: 'Website Studio' | 'Clinical Operations';
  }[] = [
    { id: 'profile', label: 'Hero & Switches', icon: Settings2, group: 'Website Studio' },
    { id: 'about', label: 'About & Specialist', icon: Stethoscope, group: 'Website Studio' },
    { id: 'contact', label: 'Hours, Address & Contact', icon: Phone, group: 'Website Studio' },
    { id: 'google-business', label: 'Google Business Profile', icon: MapPin, group: 'Website Studio' },
    { id: 'media', label: 'Images & Clinic Logo', icon: ImageIcon, group: 'Website Studio' },
    { id: 'copy', label: 'Website Text & Headings', icon: FileEdit, group: 'Website Studio' },
    { id: 'services', label: 'Services (10+)', icon: Layers, group: 'Website Studio' },
    { id: 'fracture-bodymap', label: 'Fracture & Body Map', icon: Activity, group: 'Website Studio' },
    { id: 'nalam-course', label: 'Nalam Course', icon: GraduationCap, group: 'Website Studio' },
    { id: 'schedule', label: 'Schedule & Time Slots', icon: Calendar, group: 'Clinical Operations' },
    { id: 'desk', label: 'Clinic Desk & Billing', icon: Receipt, group: 'Clinical Operations' },
    { id: 'payment-qr', label: 'Payment QR & UPI', icon: QrCode, group: 'Clinical Operations' },
    { id: 'whatsapp-review', label: 'WhatsApp Bill & Reviews', icon: MessageCircle, group: 'Clinical Operations' },
    { id: 'demographics', label: 'Demographics & Analytics', icon: BarChart3, group: 'Clinical Operations' },
    { id: 'finance', label: 'Expenses & Income', icon: Wallet, group: 'Clinical Operations' },
    { id: 'inventory', label: 'Inventory Manager', icon: Boxes, group: 'Clinical Operations' },
    { id: 'care-plus', label: 'Care+ AI Bot', icon: Bot, group: 'Clinical Operations' },
    { id: 'testimonials', label: 'Reviews', icon: MessageSquareQuote, group: 'Clinical Operations' },
    { id: 'security', label: 'Admin Security', icon: Lock, group: 'Clinical Operations' },
  ];

  const activeNavMeta = navItems.find((item) => item.id === activeTab) || navItems[0];

  const updateSectionCopyField = (
    section: keyof ClinicSectionCopyConfig,
    field: string,
    value: string
  ) => {
    setDraft((prev) => {
      const currentBlock = prev.sectionCopy[section] as unknown as Record<
        string,
        Record<Language, string>
      >;
      return {
        ...prev,
        sectionCopy: {
          ...prev.sectionCopy,
          [section]: {
            ...currentBlock,
            [field]: {
              ...currentBlock[field],
              [editLang]: value,
            },
          },
        },
      };
    });
  };

  const mediaSlots: {
    key: keyof ClinicMediaConfig;
    title: string;
    usage: string;
    aspectHint: string;
  }[] = [
    {
      key: 'logo',
      title: 'Official Clinic Logo Emblem',
      usage: 'Navbar, Hero Crest, Footer, Admin Portal, Printable Reports & QR Digital Passes',
      aspectHint: 'Square 1:1 PNG/WEBP',
    },
    {
      key: 'hero',
      title: 'Hero Suite Showcase Photograph',
      usage: 'Primary top-right clinic photo in the Hero section',
      aspectHint: 'Landscape 4:3',
    },
    {
      key: 'spineManual',
      title: 'Cervical & Spine Manual Care Image',
      usage: 'Featured card for Neck Pain & Spine Services',
      aspectHint: 'Landscape 4:3',
    },
    {
      key: 'fractureRehab',
      title: 'Post-Fracture Rehabilitation Image',
      usage: 'Dedicated Post-Fracture Section & Fracture Rehab Service Card',
      aspectHint: 'Landscape 4:3',
    },
    {
      key: 'jointShoulder',
      title: 'Shoulder & Joint Mobilization Image',
      usage: 'Featured card for Shoulder & Upper-Limb Joint Services',
      aspectHint: 'Landscape 4:3',
    },
    {
      key: 'specialist',
      title: 'Chief Orthopedic Specialist Portrait',
      usage: 'Doctor profile portrait in the Specialist Bio section',
      aspectHint: 'Portrait 3:4',
    },
  ];

  if (authStatusLoading) {
    return (
      <div className="min-h-screen bg-[#FAF8FF] flex items-center justify-center px-4">
        <PhysioLoader label="Initializing Specialist Admin Console..." />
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

  if (!adminToken) {
    return (
      <div
        style={portalThemeStyle}
        className={`min-h-screen bg-[#FAF8FF] bg-[radial-gradient(ellipse_at_top,_rgba(91,33,182,0.12),_transparent_60%)] flex flex-col ${
          !isDefaultPortalTheme ? 'portal-theme-active portal-theme-active-gate' : ''
        }`}
      >
        <PortalFestivalLayer
          theme={activePortalTheme}
          showDecorations={showPortalDecorations}
          variant="light"
        />
        <header className="bg-[#23084E] text-white border-b border-white/10">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {!logoError ? (
                <img
                  src={logoSrc}
                  alt="Clinic Logo"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="w-9 h-9 rounded-full object-contain bg-white p-0.5 shrink-0"
                />
              ) : (
                <ShieldCheck className="w-5 h-5 text-purple-300 shrink-0" />
              )}
              <span className="font-display text-base sm:text-lg font-bold tracking-tight">
                {draft.clinicProfile.brandName.en} · Doctor & Owner Portal
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-md bg-white border border-[#D5C7F2] rounded-2xl p-8 sm:p-10 shadow-xl shadow-[#23084E]/10"
          >
            {!logoError ? (
              <img
                src={logoSrc}
                alt="Clinic Logo"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-16 h-16 rounded-full object-contain bg-white border border-[#E5DDF5] p-1 mx-auto mb-5 shadow-xs"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-[#F3EEFC] text-[#5B21B6] flex items-center justify-center mx-auto mb-5">
                {authConfigured ? <Lock className="w-6 h-6" /> : <KeyRound className="w-6 h-6" />}
              </div>
            )}

            <h1 className="font-display text-2xl font-bold text-[#23084E] text-center mb-2">
              {authConfigured ? 'Doctor & Owner Sign In' : 'Doctor & Owner Cloud Access'}
            </h1>
            <p className="text-xs sm:text-sm text-[#4D3F68] text-center leading-relaxed mb-5">
              Access your live multi-device Clinic Admin Portal from any computer or freshly published URL.
            </p>

            {/* Primary 1-Click Google Cross-Device Sign-In */}
            <div className="mb-5 rounded-xl border border-[#D5C7F2] bg-[#FAF8FF] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#23084E]">
                  <Cloud className="w-4 h-4 text-[#5B21B6]" />
                  <span>1-Click Cloud Google Sign-In</span>
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Publish-Safe
                </span>
              </div>
              <p className="text-[11px] text-[#4D3F68] leading-relaxed">
                {user && isAdmin
                  ? `Signed in as ${user.email}. Click below to unlock with live cloud sync.`
                  : `Sign in with ${PRIMARY_ADMIN_EMAIL} (or an authorized specialist Google account) to auto-restore all settings, Payment QR, patients & accounts across any device.`}
              </p>
              <button
                type="button"
                disabled={googleLoginBusy}
                onClick={() => void handleGoogleAdminLogin(false)}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] hover:from-[#170536] hover:to-[#4C1D95] text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-60"
              >
                <Cloud className="w-4 h-4" />
                <span>
                  {googleLoginBusy
                    ? 'Unlocking Cloud Admin...'
                    : user && isAdmin
                      ? `Continue as ${user.email}`
                      : 'Sign In with Clinic Google Account'}
                </span>
              </button>
            </div>

            <div className="relative flex items-center justify-center mb-5">
              <span className="border-t border-[#E5DDF5] w-full" />
              <span className="bg-white px-3 text-[11px] font-medium text-[#4D3F68] whitespace-nowrap">
                Or Staff / Local Passcode
              </span>
              <span className="border-t border-[#E5DDF5] w-full" />
            </div>

            <form
              onSubmit={(e) =>
                void (authConfigured ? handleAdminLogin(e) : handleAdminBootstrap(e))
              }
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="admin-login-username"
                  className="block text-xs font-semibold text-[#170F26] mb-1.5"
                >
                  Username
                </label>
                <input
                  id="admin-login-username"
                  type="text"
                  required
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="Admin"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6]"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-login-password"
                  className="block text-xs font-semibold text-[#170F26] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="admin-login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter admin password"
                    className="w-full px-3.5 py-2.5 pr-10 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6]"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#4D3F68] hover:text-[#170F26]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {!authConfigured && (
                <div>
                  <label
                    htmlFor="admin-confirm-password"
                    className="block text-xs font-semibold text-[#170F26] mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="admin-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password (min 8 chars)"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6]"
                  />
                </div>
              )}

              {loginError && (
                <p
                  role="alert"
                  className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3"
                >
                  {loginError}
                </p>
              )}

              {loginSubmitting ? (
                <div className="rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
                  <PhysioLoader compact label="Verifying Specialist Credentials..." />
                </div>
              ) : (
                <motion.button
                  type="submit"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="w-full px-5 py-2.5 bg-white border border-[#5B21B6] text-[#5B21B6] hover:bg-[#F3EEFC] text-xs font-semibold rounded-xl transition-all"
                >
                  {authConfigured ? 'Sign In with Username & Password' : 'Claim Local Backup Password & Enter'}
                </motion.button>
              )}

              {onSwitchPortal && (
                <div className="pt-2 border-t border-[#E5DDF5] flex items-center justify-between text-[11px] text-[#4D3F68]">
                  <button
                    type="button"
                    onClick={() => onSwitchPortal('public')}
                    className="hover:text-[#5B21B6] font-medium"
                  >
                    Nalam Patient Website
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwitchPortal('clinic')}
                    className="hover:text-[#5B21B6] font-medium"
                  >
                    Clinic Desk Portal
                  </button>
                </div>
              )}
            </form>
          </motion.div>
        </main>
      </div>
    );
  }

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
      {/* Left 260px Royal Violet Navigation Sidebar (Desktop) */}
      <aside className="no-print hidden lg:flex lg:flex-col w-64 shrink-0 bg-gradient-to-b from-[#23084E] to-[#170536] text-white border-r border-white/10 sticky top-0 h-screen">
        <div className="px-5 h-16 flex items-center gap-3 border-b border-white/10 shrink-0">
          {!logoError ? (
            <img
              src={logoSrc}
              alt="Clinic Logo"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="w-9 h-9 rounded-full object-contain bg-white p-0.5 shrink-0"
            />
          ) : (
            <ShieldCheck className="w-5 h-5 text-purple-300 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="font-display text-sm font-bold truncate">
              {draft.clinicProfile.brandName.en}
            </div>
            <div className="text-[11px] text-purple-200 truncate">
              Doctor &amp; Owner Only Console
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
          {(['Website Studio', 'Clinical Operations'] as const).map((group) => (
            <div key={group} className="space-y-1">
              <div className="px-3 text-[10px] font-semibold tracking-wider text-purple-300 uppercase mb-2">
                {group}
              </div>
              {navItems
                .filter((i) => i.group === group)
                .map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${
                        active
                          ? 'bg-white text-[#23084E] font-semibold shadow-sm'
                          : 'text-purple-100 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#5B21B6]' : 'text-purple-300'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2 shrink-0">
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
                onClick={() => onSwitchPortal('clinic')}
                className="px-2 py-1.5 text-[11px] font-medium text-purple-100 bg-white/10 hover:bg-white/15 rounded-lg transition-colors truncate"
              >
                Clinic Desk
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setManualLoggedOut(true);
              setAdminToken(null);
              setAdminUsername('');
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-purple-200 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Log Out ({adminUsername})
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
              aria-label="Toggle admin navigation"
              className="lg:hidden w-9 h-9 rounded-lg border border-[#E5DDF5] flex items-center justify-center text-[#23084E]"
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

          <div className="flex items-center gap-3 shrink-0">
            <PortalGreetingPill theme={activePortalTheme} variant="light" />
            <AnimatePresence>
              {cmsFeedback && (
                <motion.span
                  initial={{ opacity: 0, x: 6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0 }}
                  className="hidden md:inline text-xs font-medium text-[#5B21B6]"
                >
                  {cmsFeedback}
                </motion.span>
              )}
            </AnimatePresence>

            <motion.button
              type="button"
              disabled={savingCms}
              whileHover={savingCms ? undefined : { y: -1 }}
              whileTap={savingCms ? undefined : { scale: 0.98 }}
              transition={{ duration: 0.14 }}
              onClick={() => void saveCmsConfig(draft)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-[#5B21B6] to-[#6D28D9] hover:from-[#4C1D95] hover:to-[#5B21B6] disabled:opacity-60 text-white text-xs font-semibold rounded-lg shadow-sm transition-all whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span className="sm:hidden">{savingCms ? 'Saving...' : 'Publish'}</span>
              <span className="hidden sm:inline">{savingCms ? 'Publishing...' : 'Publish All Changes'}</span>
            </motion.button>
          </div>
        </header>

        {/* Mobile & Tablet Nav Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="no-print lg:hidden bg-[#23084E] text-white px-4 py-4 border-b border-white/10 max-h-[calc(100dvh-4rem)] overflow-y-auto space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {navItems.map((item) => {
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
                      className={`flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-medium min-h-[40px] ${
                        active
                          ? 'bg-white text-[#23084E] font-semibold'
                          : 'bg-white/10 text-purple-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setManualLoggedOut(true);
                  setAdminToken(null);
                  setAdminUsername('');
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-purple-100 bg-white/10 hover:bg-white/15 rounded-lg transition-colors min-h-[40px]"
              >
                <LogOut className="w-3.5 h-3.5" />
                Log Out ({adminUsername})
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Workspace Canvas */}
        <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-8 py-8 space-y-6">
          {/* Cloud Persistence, Recovery & JSON Backup Strip */}
          <div
            className={`no-print rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs border ${
              canSyncWithFirestore(isAdmin)
                ? 'bg-white border-emerald-200'
                : 'bg-amber-50 border-2 border-amber-400'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  canSyncWithFirestore(isAdmin)
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                <Cloud className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-bold text-[#23084E]">
                    {canSyncWithFirestore(isAdmin)
                      ? 'Multi-Device Live & Publish-Safe Cloud Sync Active'
                      : 'Warning: Local Container Only — Connect Google Before Publishing'}
                  </span>
                  {cloudSyncSummary && (
                    <span className="font-mono text-[11px] text-[#5B21B6] bg-[#FAF8FF] border border-[#E5DDF5] px-2 py-0.5 rounded-md tabular-nums">
                      Synced {cloudSyncSummary.lastSyncedAt}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#4D3F68] mt-0.5 leading-relaxed">
                  {canSyncWithFirestore(isAdmin) && cloudSyncSummary
                    ? `${cloudSyncSummary.patients} patients · ${cloudSyncSummary.bookings} bookings · ${cloudSyncSummary.invoices} invoices · ${cloudSyncSummary.finances} finance entries · ${cloudSyncSummary.inventory} stock items safely mirrored to Cloud Firestore so data never resets when you publish${
                        cloudSyncSummary.recoveredCount > 0
                          ? ` (${cloudSyncSummary.recoveredCount} recovered)`
                          : ''
                      }.`
                    : 'AI Studio creates a fresh server container when you Publish. Connect your authorized clinic Google account first and click "Sync & Recover Old Data" (or Download Backup) so all website edits, Payment QR, patients, claim bills, and invoices survive every publish.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {(!user || !isAdmin) && (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="px-3.5 py-2 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold whitespace-nowrap"
                >
                  {user ? 'Switch Google Account' : 'Connect Google & Sync Before Publish'}
                </button>
              )}
              <button
                type="button"
                disabled={cloudSyncBusy}
                onClick={() => void runAdminCloudSyncAndRecover({ showFeedback: true })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5DDF5] bg-white hover:border-[#5B21B6] text-[#23084E] text-xs font-semibold whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#5B21B6] ${cloudSyncBusy ? 'animate-spin' : ''}`} />
                <span>{cloudSyncBusy ? 'Syncing...' : 'Sync & Recover Old Data'}</span>
              </button>
              <button
                type="button"
                disabled={cloudSyncBusy}
                onClick={() => void handleDownloadFullBackupJson()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5DDF5] bg-white hover:border-[#5B21B6] text-[#23084E] text-xs font-semibold whitespace-nowrap disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5 text-[#5B21B6]" />
                <span>Download Backup</span>
              </button>
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#23084E] hover:bg-[#170536] text-white text-xs font-semibold cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                <span>Import Backup</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => void handleImportBackupJson(e)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* Quick 4-Card Summary Strip (Hidden when printing Reports) */}
          <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E5DDF5] rounded-xl p-4">
              <div className="font-mono text-2xl font-bold text-[#23084E] tabular-nums">
                {draft.services.filter((s) => s.active).length} / {draft.services.length}
              </div>
              <div className="text-xs text-[#4D3F68] mt-0.5">Active Services</div>
            </div>
            <div className="bg-white border border-[#E5DDF5] rounded-xl p-4">
              <div className="font-mono text-2xl font-bold text-[#5B21B6] tabular-nums">
                {draft.timeSlots.filter((s) => s.enabled).length} Slots
              </div>
              <div className="text-xs text-[#4D3F68] mt-0.5">
                {Object.values(draft.features.enabledLanguages).filter(Boolean).length} Languages Enabled
              </div>
            </div>
            <div className="bg-white border border-[#E5DDF5] rounded-xl p-4">
              <div className="font-mono text-2xl font-bold text-[#23084E] tabular-nums">
                {appointments.length}
              </div>
              <div className="text-xs text-[#4D3F68] mt-0.5">Online Bookings (Clinic Managed)</div>
            </div>
            <div className="bg-white border border-[#E5DDF5] rounded-xl p-4">
              <div className="font-mono text-2xl font-bold text-[#23084E] tabular-nums">
                {draft.showcaseTestimonials.filter((r) => r.enabled).length +
                  testimonials.filter((r) => r.status === 'approved').length}
              </div>
              <div className="text-xs text-[#4D3F68] mt-0.5">Published Testimonials</div>
            </div>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              {/* TAB 1: Hero, Brand & Feature Switches */}
              {activeTab === 'profile' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  <div className="lg:col-span-8 bg-white border border-[#E5DDF5] rounded-2xl p-6 sm:p-8 space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E5DDF5]">
                      <div>
                        <h2 className="font-display text-lg font-bold text-[#23084E]">
                          Clinic Brand & Hero Banner Setup
                        </h2>
                        <p className="text-xs text-[#4D3F68] mt-0.5">
                          Manage About & Specialist or Clinic Hours, Address & Contact in their dedicated sidebar menus.
                        </p>
                      </div>
                      <div className="inline-flex p-1 bg-[#F3EEFC] rounded-lg">
                        {(['en', 'ta', 'hi'] as const).map((l) => (
                          <button
                            key={l}
                            type="button"
                            onClick={() => setEditLang(l)}
                            className={`px-3 py-1 text-xs font-semibold rounded-md ${
                              editLang === l ? 'bg-white text-[#23084E]' : 'text-[#4D3F68]'
                            }`}
                          >
                            {l === 'en' ? 'English' : l === 'ta' ? 'தமிழ்' : 'हिन्दी'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                          Clinic Brand Name ({editLang.toUpperCase()})
                        </label>
                        <input
                          type="text"
                          value={draft.clinicProfile.brandName[editLang]}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              clinicProfile: {
                                ...draft.clinicProfile,
                                brandName: {
                                  ...draft.clinicProfile.brandName,
                                  [editLang]: e.target.value,
                                },
                              },
                            })
                          }
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                          Hero Kicker Line ({editLang.toUpperCase()})
                        </label>
                        <input
                          type="text"
                          value={draft.clinicProfile.kicker[editLang]}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              clinicProfile: {
                                ...draft.clinicProfile,
                                kicker: {
                                  ...draft.clinicProfile.kicker,
                                  [editLang]: e.target.value,
                                },
                              },
                            })
                          }
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                        Hero Headline ({editLang.toUpperCase()})
                      </label>
                      <input
                        type="text"
                        value={draft.clinicProfile.heroHeadline[editLang]}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            clinicProfile: {
                              ...draft.clinicProfile,
                              heroHeadline: {
                                ...draft.clinicProfile.heroHeadline,
                                [editLang]: e.target.value,
                              },
                            },
                          })
                        }
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                        Hero Subtitle ({editLang.toUpperCase()})
                      </label>
                      <textarea
                        rows={2}
                        value={draft.clinicProfile.heroSubhead[editLang]}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            clinicProfile: {
                              ...draft.clinicProfile,
                              heroSubhead: {
                                ...draft.clinicProfile.heroSubhead,
                                [editLang]: e.target.value,
                              },
                            },
                          })
                        }
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg resize-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                        Hero Photo Overlay Caption ({editLang.toUpperCase()})
                      </label>
                      <input
                        type="text"
                        value={draft.clinicProfile.heroImageCaption[editLang]}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            clinicProfile: {
                              ...draft.clinicProfile,
                              heroImageCaption: {
                                ...draft.clinicProfile.heroImageCaption,
                                [editLang]: e.target.value,
                              },
                            },
                          })
                        }
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                      />
                    </div>

                    {/* Quick Links to Dedicated Menus */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => setActiveTab('about')}
                        className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF8FF] hover:bg-[#F3EEFC] border border-[#E5DDF5] text-left transition-colors"
                      >
                        <div className="flex items-center gap-2.5">
                          <Stethoscope className="w-4 h-4 text-[#5B21B6]" />
                          <div>
                            <div className="text-xs font-bold text-[#23084E]">
                              Edit About & Specialist
                            </div>
                            <div className="text-[11px] text-[#4D3F68]">
                              Doctor portrait, bio & clinical pillars
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-[#5B21B6]">Open →</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('contact')}
                        className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF8FF] hover:bg-[#F3EEFC] border border-[#E5DDF5] text-left transition-colors"
                      >
                        <div className="flex items-center gap-2.5">
                          <Phone className="w-4 h-4 text-[#5B21B6]" />
                          <div>
                            <div className="text-xs font-bold text-[#23084E]">
                              Edit Hours, Address & Phone
                            </div>
                            <div className="text-[11px] text-[#4D3F68]">
                              Clinic timings, location & contact strip
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-[#5B21B6]">Open →</span>
                      </button>
                    </div>

                    {/* 4 Hero Proof Strip Metrics Editor */}
                    <div className="pt-4 border-t border-[#E5DDF5] space-y-3">
                      <h3 className="text-xs font-bold text-[#23084E]">
                        Hero 4-Column Proof Strip Metrics ({editLang.toUpperCase()})
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {draft.clinicProfile.heroMetrics.map((m, idx) => (
                          <div
                            key={idx}
                            className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2"
                          >
                            <input
                              type="text"
                              value={m.value}
                              onChange={(e) => {
                                const nextMetrics = [...draft.clinicProfile.heroMetrics];
                                nextMetrics[idx] = { ...m, value: e.target.value };
                                setDraft({
                                  ...draft,
                                  clinicProfile: {
                                    ...draft.clinicProfile,
                                    heroMetrics: nextMetrics,
                                  },
                                });
                              }}
                              placeholder="Metric Value"
                              className="w-full px-2.5 py-1.5 text-xs font-mono font-bold bg-white border border-[#E5DDF5] rounded-lg"
                            />
                            <input
                              type="text"
                              value={m.label[editLang]}
                              onChange={(e) => {
                                const nextMetrics = [...draft.clinicProfile.heroMetrics];
                                nextMetrics[idx] = {
                                  ...m,
                                  label: { ...m.label, [editLang]: e.target.value },
                                };
                                setDraft({
                                  ...draft,
                                  clinicProfile: {
                                    ...draft.clinicProfile,
                                    heroMetrics: nextMetrics,
                                  },
                                });
                              }}
                              placeholder="Metric Description"
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-4 space-y-6">
                    <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-4">
                      <h2 className="font-display text-base font-bold text-[#23084E]">
                        Website Module Switches
                      </h2>
                      {(
                        [
                          { key: 'enableBodyMap', label: 'Interactive Body Pain Map' },
                          { key: 'enableFractureRehab', label: 'Post-Fracture Rehab Section' },
                          { key: 'enableTriageEstimator', label: 'Pre-Visit Pain Estimator' },
                          { key: 'enableRehabToolkit', label: 'Clinical Rehab Toolkit (ROM & Pacer)' },
                          { key: 'enableNalamCourse', label: 'Nalam Course (Guided Recovery)' },
                          { key: 'enableOnlineBooking', label: 'Online Appointment Booking' },
                          { key: 'enableTestimonials', label: 'Patient Reviews Section' },
                          {
                            key: 'enablePatientTestimonialSubmission',
                            label: 'Allow Patient Review Submission',
                          },
                        ] as const
                      ).map((item) => (
                        <label
                          key={item.key}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] cursor-pointer"
                        >
                          <span className="text-xs font-medium text-[#170F26]">
                            {item.label}
                          </span>
                          <input
                            type="checkbox"
                            checked={draft.features[item.key] !== false}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                features: {
                                  ...draft.features,
                                  [item.key]: e.target.checked,
                                },
                              })
                            }
                            className="w-4 h-4 accent-[#5B21B6]"
                          />
                        </label>
                      ))}
                    </div>

                    <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-3">
                      <h2 className="font-display text-base font-bold text-[#23084E]">
                        Active Languages
                      </h2>
                      {(
                        [
                          { code: 'en', label: 'English (EN)' },
                          { code: 'ta', label: 'Tamil (தமிழ்)' },
                          { code: 'hi', label: 'Hindi (हिन्दी)' },
                        ] as const
                      ).map((l) => (
                        <label
                          key={l.code}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] cursor-pointer"
                        >
                          <span className="text-xs font-medium text-[#170F26]">{l.label}</span>
                          <input
                            type="checkbox"
                            checked={draft.features.enabledLanguages[l.code]}
                            onChange={(e) => {
                              const nextLangs = {
                                ...draft.features.enabledLanguages,
                                [l.code]: e.target.checked,
                              };
                              if (!nextLangs.en && !nextLangs.ta && !nextLangs.hi) return;
                              setDraft({
                                ...draft,
                                features: {
                                  ...draft.features,
                                  enabledLanguages: nextLangs,
                                },
                              });
                            }}
                            className="w-4 h-4 accent-[#5B21B6]"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: About & Specialist Section Manager */}
              {activeTab === 'about' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  <div className="lg:col-span-7 bg-white border border-[#E5DDF5] rounded-2xl p-6 sm:p-8 space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E5DDF5]">
                      <div>
                        <h2 className="font-display text-lg font-bold text-[#23084E]">
                          About & Chief Specialist Section ({editLang.toUpperCase()})
                        </h2>
                        <p className="text-xs text-[#4D3F68] mt-0.5">
                          Edit the doctor portrait, section eyebrow, specialist credentials, biography, and philosophy cards.
                        </p>
                      </div>
                      <div className="inline-flex p-1 bg-[#F3EEFC] rounded-lg">
                        {(['en', 'ta', 'hi'] as const).map((l) => (
                          <button
                            key={l}
                            type="button"
                            onClick={() => setEditLang(l)}
                            className={`px-3 py-1 text-xs font-semibold rounded-md ${
                              editLang === l ? 'bg-white text-[#23084E]' : 'text-[#4D3F68]'
                            }`}
                          >
                            {l === 'en' ? 'English' : l === 'ta' ? 'தமிழ்' : 'हिन्दी'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                        Section Eyebrow ({editLang.toUpperCase()})
                      </label>
                      <input
                        type="text"
                        value={draft.sectionCopy.specialist.eyebrow[editLang]}
                        onChange={(e) =>
                          updateSectionCopyField('specialist', 'eyebrow', e.target.value)
                        }
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                          Specialist Name ({editLang.toUpperCase()})
                        </label>
                        <input
                          type="text"
                          value={draft.clinicProfile.specialistName[editLang]}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              clinicProfile: {
                                ...draft.clinicProfile,
                                specialistName: {
                                  ...draft.clinicProfile.specialistName,
                                  [editLang]: e.target.value,
                                },
                              },
                            })
                          }
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                          Specialist Credentials ({editLang.toUpperCase()})
                        </label>
                        <input
                          type="text"
                          value={draft.clinicProfile.specialistCredentials[editLang]}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              clinicProfile: {
                                ...draft.clinicProfile,
                                specialistCredentials: {
                                  ...draft.clinicProfile.specialistCredentials,
                                  [editLang]: e.target.value,
                                },
                              },
                            })
                          }
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                        Specialist Biography ({editLang.toUpperCase()})
                      </label>
                      <textarea
                        rows={4}
                        value={draft.clinicProfile.specialistBio[editLang]}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            clinicProfile: {
                              ...draft.clinicProfile,
                              specialistBio: {
                                ...draft.clinicProfile.specialistBio,
                                [editLang]: e.target.value,
                              },
                            },
                          })
                        }
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg resize-none leading-relaxed"
                      />
                    </div>

                    {/* Clinical Philosophy Pillar Cards Manager */}
                    <div className="pt-4 border-t border-[#E5DDF5] space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-[#23084E]">
                            Clinical Philosophy Pillar Cards ({editLang.toUpperCase()})
                          </h3>
                          <p className="text-[11px] text-[#4D3F68]">
                            Displayed below the specialist bio (1 to 6 cards).
                          </p>
                        </div>
                        {draft.clinicProfile.specialistPillars.length < 6 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                clinicProfile: {
                                  ...prev.clinicProfile,
                                  specialistPillars: [
                                    ...prev.clinicProfile.specialistPillars,
                                    {
                                      title: {
                                        en: 'New Clinical Pillar',
                                        ta: 'புதிய சிகிச்சை சிறப்பு',
                                        hi: 'नया क्लिनिकल स्तंभ',
                                      },
                                      detail: {
                                        en: 'Evidence-based physiotherapy focused on measurable joint recovery.',
                                        ta: 'மூட்டு இயக்கத்தை முழுமையாக மீட்கும் அறிவியல் சிகிச்சை.',
                                        hi: 'मापने योग्य जोड़ रिकवरी पर केंद्रित फिजियोथेरेपी।',
                                      },
                                    },
                                  ],
                                },
                              }))
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold rounded-lg transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add Pillar Card
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {draft.clinicProfile.specialistPillars.map((pillar, idx) => (
                          <div
                            key={idx}
                            className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-[#5B21B6]">
                                Pillar #{idx + 1}
                              </span>
                              {draft.clinicProfile.specialistPillars.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      clinicProfile: {
                                        ...prev.clinicProfile,
                                        specialistPillars:
                                          prev.clinicProfile.specialistPillars.filter(
                                            (_, pIdx) => pIdx !== idx
                                          ),
                                      },
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:text-red-700"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Remove
                                </button>
                              )}
                            </div>

                            <div>
                              <label className="block text-[11px] font-medium text-[#4D3F68] mb-1">
                                Pillar Title ({editLang.toUpperCase()})
                              </label>
                              <input
                                type="text"
                                value={pillar.title[editLang]}
                                onChange={(e) => {
                                  const next = [...draft.clinicProfile.specialistPillars];
                                  next[idx] = {
                                    ...pillar,
                                    title: { ...pillar.title, [editLang]: e.target.value },
                                  };
                                  setDraft({
                                    ...draft,
                                    clinicProfile: {
                                      ...draft.clinicProfile,
                                      specialistPillars: next,
                                    },
                                  });
                                }}
                                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-[#E5DDF5] rounded-lg"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-medium text-[#4D3F68] mb-1">
                                Pillar Description ({editLang.toUpperCase()})
                              </label>
                              <textarea
                                rows={2}
                                value={pillar.detail[editLang]}
                                onChange={(e) => {
                                  const next = [...draft.clinicProfile.specialistPillars];
                                  next[idx] = {
                                    ...pillar,
                                    detail: { ...pillar.detail, [editLang]: e.target.value },
                                  };
                                  setDraft({
                                    ...draft,
                                    clinicProfile: {
                                      ...draft.clinicProfile,
                                      specialistPillars: next,
                                    },
                                  });
                                }}
                                className="w-full px-3 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg resize-none"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Doctor Portrait Uploader + Live About Section Preview */}
                  <div className="lg:col-span-5 space-y-6">
                    <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-base font-bold text-[#23084E]">
                          Specialist Portrait Image
                        </h3>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              media: {
                                ...prev.media,
                                specialist: DEFAULT_MEDIA_CONFIG.specialist,
                              },
                            }))
                          }
                          className="text-xs font-medium text-[#5B21B6] hover:underline"
                        >
                          Reset Default
                        </button>
                      </div>

                      {uploadError && (
                        <div
                          role="alert"
                          className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800"
                        >
                          {uploadError}
                        </div>
                      )}

                      <div className="flex items-center gap-4">
                        <div className="w-24 h-28 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF] overflow-hidden shrink-0">
                          <img
                            src={draft.media?.specialist || DEFAULT_MEDIA_CONFIG.specialist}
                            alt="Chief specialist portrait preview"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0 space-y-2.5">
                          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors">
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {uploadingSlot === 'media-specialist'
                                ? 'Uploading...'
                                : 'Upload New Portrait'}
                            </span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              disabled={uploadingSlot === 'media-specialist'}
                              onChange={(e) => handleMediaUploadChange(e, 'specialist')}
                              className="sr-only"
                            />
                          </label>
                          <p className="text-[11px] text-[#4D3F68]">
                            PNG, JPG, or WEBP up to 4MB (4:5 vertical recommended).
                          </p>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-[#4D3F68] mb-1">
                          Image Path / HTTPS URL
                        </label>
                        <input
                          type="text"
                          value={draft.media?.specialist || DEFAULT_MEDIA_CONFIG.specialist}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              media: {
                                ...prev.media,
                                specialist: e.target.value,
                              },
                            }))
                          }
                          className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                        />
                      </div>
                    </div>

                    {/* Live Public Preview */}
                    <div className="bg-gradient-to-br from-[#FAF8FF] to-[#F3EEFC] border border-[#E5DDF5] rounded-2xl p-6 space-y-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B21B6]">
                        Live Website Preview ({editLang.toUpperCase()})
                      </div>
                      <div className="text-xs font-semibold text-[#5B21B6]">
                        {draft.sectionCopy.specialist.eyebrow[editLang]}
                      </div>
                      <div className="font-display text-lg font-bold text-[#23084E] leading-snug">
                        {draft.clinicProfile.specialistName[editLang]}
                      </div>
                      <div className="text-xs font-medium text-[#5B21B6]">
                        {draft.clinicProfile.specialistCredentials[editLang]}
                      </div>
                      <p className="text-xs text-[#4D3F68] leading-relaxed">
                        {draft.clinicProfile.specialistBio[editLang]}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                        {draft.clinicProfile.specialistPillars.map((pillar, idx) => (
                          <div
                            key={idx}
                            className="p-3 rounded-xl bg-white border border-[#E5DDF5]"
                          >
                            <div className="text-xs font-bold text-[#23084E]">
                              {pillar.title[editLang]}
                            </div>
                            <p className="text-[11px] text-[#4D3F68] mt-1 leading-relaxed">
                              {pillar.detail[editLang]}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: Clinic Hours, Address & Contact Numbers */}
              {activeTab === 'contact' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  <div className="lg:col-span-8 bg-white border border-[#E5DDF5] rounded-2xl p-6 sm:p-8 space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E5DDF5]">
                      <div>
                        <h2 className="font-display text-lg font-bold text-[#23084E]">
                          Clinic Hours, Address & Contact Numbers ({editLang.toUpperCase()})
                        </h2>
                        <p className="text-xs text-[#4D3F68] mt-0.5">
                          Updates the bottom strip on the About/Specialist section, website footer, and clinic contact details.
                        </p>
                      </div>
                      <div className="inline-flex p-1 bg-[#F3EEFC] rounded-lg">
                        {(['en', 'ta', 'hi'] as const).map((l) => (
                          <button
                            key={l}
                            type="button"
                            onClick={() => setEditLang(l)}
                            className={`px-3 py-1 text-xs font-semibold rounded-md ${
                              editLang === l ? 'bg-white text-[#23084E]' : 'text-[#4D3F68]'
                            }`}
                          >
                            {l === 'en' ? 'English' : l === 'ta' ? 'தமிழ்' : 'हिन्दी'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 1. Clinic Hours */}
                    <div className="p-5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-4">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#23084E]">
                        <Clock className="w-4 h-4 text-[#5B21B6]" />
                        <span>1. Clinic Consultation Hours</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                            Section Label ({editLang.toUpperCase()})
                          </label>
                          <input
                            type="text"
                            value={draft.clinicProfile.hoursTitle[editLang]}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                clinicProfile: {
                                  ...draft.clinicProfile,
                                  hoursTitle: {
                                    ...draft.clinicProfile.hoursTitle,
                                    [editLang]: e.target.value,
                                  },
                                },
                              })
                            }
                            className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E5DDF5] rounded-lg"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                            Opening Hours Text ({editLang.toUpperCase()})
                          </label>
                          <input
                            type="text"
                            value={draft.clinicProfile.hoursValue[editLang]}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                clinicProfile: {
                                  ...draft.clinicProfile,
                                  hoursValue: {
                                    ...draft.clinicProfile.hoursValue,
                                    [editLang]: e.target.value,
                                  },
                                },
                              })
                            }
                            placeholder="Mon–Sat · 09:00 AM – 01:00 PM & 04:00 PM – 08:30 PM"
                            className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E5DDF5] rounded-lg"
                          />
                        </div>
                      </div>
                    </div>

                    {/* 2. Clinic Address & Map URL */}
                    <div className="p-5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-4">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#23084E]">
                        <MapPin className="w-4 h-4 text-[#5B21B6]" />
                        <span>2. Clinic Street Address & Map Directions</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                            Section Label ({editLang.toUpperCase()})
                          </label>
                          <input
                            type="text"
                            value={draft.clinicProfile.locationTitle[editLang]}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                clinicProfile: {
                                  ...draft.clinicProfile,
                                  locationTitle: {
                                    ...draft.clinicProfile.locationTitle,
                                    [editLang]: e.target.value,
                                  },
                                },
                              })
                            }
                            className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E5DDF5] rounded-lg"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                            Full Clinic Address ({editLang.toUpperCase()})
                          </label>
                          <textarea
                            rows={2}
                            value={draft.clinicProfile.locationValue[editLang]}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                clinicProfile: {
                                  ...draft.clinicProfile,
                                  locationValue: {
                                    ...draft.clinicProfile.locationValue,
                                    [editLang]: e.target.value,
                                  },
                                },
                              })
                            }
                            className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E5DDF5] rounded-lg resize-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                          Google Maps Directions URL (Optional — adds &quot;Directions&quot; link under address)
                        </label>
                        <input
                          type="url"
                          value={draft.clinicProfile.mapUrl || ''}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              clinicProfile: {
                                ...draft.clinicProfile,
                                mapUrl: e.target.value,
                              },
                            })
                          }
                          placeholder="https://maps.google.com/?q=Kamatchi+Nalam+Physio+Care"
                          className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-[#E5DDF5] rounded-lg"
                        />
                      </div>
                    </div>

                    {/* 3. Contact Numbers & Email */}
                    <div className="p-5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-4">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#23084E]">
                        <Phone className="w-4 h-4 text-[#5B21B6]" />
                        <span>3. Front Desk Phone Numbers & Email</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                            Phone Block Label ({editLang.toUpperCase()})
                          </label>
                          <input
                            type="text"
                            value={draft.clinicProfile.phoneTitle[editLang]}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                clinicProfile: {
                                  ...draft.clinicProfile,
                                  phoneTitle: {
                                    ...draft.clinicProfile.phoneTitle,
                                    [editLang]: e.target.value,
                                  },
                                },
                              })
                            }
                            className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E5DDF5] rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                            Primary Front Desk Phone
                          </label>
                          <input
                            type="text"
                            value={draft.clinicProfile.phoneValue}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                clinicProfile: {
                                  ...draft.clinicProfile,
                                  phoneValue: e.target.value,
                                },
                              })
                            }
                            placeholder="+91 98400 72610"
                            className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-[#E5DDF5] rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                            Secondary / WhatsApp Phone (Optional)
                          </label>
                          <input
                            type="text"
                            value={draft.clinicProfile.secondaryPhone || ''}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                clinicProfile: {
                                  ...draft.clinicProfile,
                                  secondaryPhone: e.target.value,
                                },
                              })
                            }
                            placeholder="+91 98400 72611"
                            className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-[#E5DDF5] rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                            Clinic Email (Optional)
                          </label>
                          <input
                            type="email"
                            value={draft.clinicProfile.clinicEmail || ''}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                clinicProfile: {
                                  ...draft.clinicProfile,
                                  clinicEmail: e.target.value,
                                },
                              })
                            }
                            placeholder="care@kamatchinalamphysio.in"
                            className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E5DDF5] rounded-lg"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Live Clinic Hours & Contact Strip Preview */}
                  <div className="lg:col-span-4 space-y-6">
                    <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-5">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B21B6]">
                          Live Public Strip Preview ({editLang.toUpperCase()})
                        </div>
                        <h3 className="font-display text-base font-bold text-[#23084E] mt-1">
                          How Patients See Clinic Details
                        </h3>
                      </div>

                      <div className="space-y-4 pt-2 border-t border-[#E5DDF5]">
                        <div className="flex items-start gap-2.5">
                          <Clock className="w-4 h-4 text-[#5B21B6] mt-0.5 shrink-0" />
                          <div>
                            <div className="text-xs font-bold text-[#23084E]">
                              {draft.clinicProfile.hoursTitle[editLang]}
                            </div>
                            <div className="text-xs text-[#4D3F68] mt-0.5 leading-relaxed">
                              {draft.clinicProfile.hoursValue[editLang]}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-start gap-2.5">
                          <MapPin className="w-4 h-4 text-[#5B21B6] mt-0.5 shrink-0" />
                          <div>
                            <div className="text-xs font-bold text-[#23084E]">
                              {draft.clinicProfile.locationTitle[editLang]}
                            </div>
                            <div className="text-xs text-[#4D3F68] mt-0.5 leading-relaxed">
                              {draft.clinicProfile.locationValue[editLang]}
                            </div>
                            {draft.clinicProfile.mapUrl && (
                              <a
                                href={draft.clinicProfile.mapUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5B21B6] hover:underline mt-1"
                              >
                                Directions
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>

                        <div className="flex items-start gap-2.5">
                          <Phone className="w-4 h-4 text-[#5B21B6] mt-0.5 shrink-0" />
                          <div className="space-y-1">
                            <div className="text-xs font-bold text-[#23084E]">
                              {draft.clinicProfile.phoneTitle[editLang]}
                            </div>
                            <div className="text-xs font-mono text-[#23084E]">
                              {draft.clinicProfile.phoneValue}
                            </div>
                            {draft.clinicProfile.secondaryPhone && (
                              <div className="text-xs font-mono text-[#4D3F68]">
                                {draft.clinicProfile.secondaryPhone}
                              </div>
                            )}
                            {draft.clinicProfile.clinicEmail && (
                              <div className="inline-flex items-center gap-1 text-xs text-[#5B21B6]">
                                <Mail className="w-3 h-3 shrink-0" />
                                <span className="truncate">{draft.clinicProfile.clinicEmail}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: Website Images & Clinic Logo Manager */}
              {activeTab === 'media' && (
                <div className="space-y-6">
                  <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#23084E]">
                        Clinic Logo & Website Photography Manager
                      </h2>
                      <p className="text-xs text-[#4D3F68] mt-1">
                        Upload replacement images (PNG, JPG, WEBP up to 4MB) or paste a direct image URL for any visual slot across the patient website and appointment passes.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          media: { ...DEFAULT_MEDIA_CONFIG },
                        }))
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#23084E] text-xs font-semibold rounded-lg transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restore Default Media
                    </button>
                  </div>

                  {uploadError && (
                    <div
                      role="alert"
                      className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800"
                    >
                      {uploadError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {mediaSlots.map((slot) => {
                      const currentUrl = draft.media?.[slot.key] || DEFAULT_MEDIA_CONFIG[slot.key];
                      const isUploading = uploadingSlot === `media-${slot.key}`;

                      return (
                        <div
                          key={slot.key}
                          className="bg-white border border-[#E5DDF5] rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-xs"
                        >
                          <div className="flex items-start gap-4">
                            <div className="w-28 h-24 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF] overflow-hidden shrink-0 flex items-center justify-center">
                              <img
                                src={currentUrl}
                                alt={slot.title}
                                referrerPolicy="no-referrer"
                                className={`w-full h-full ${
                                  slot.key === 'logo' ? 'object-contain p-1.5' : 'object-cover'
                                }`}
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-bold text-[#23084E]">
                                {slot.title}
                              </div>
                              <p className="text-xs text-[#4D3F68] mt-1 leading-relaxed">
                                {slot.usage}
                              </p>
                              <div className="text-[11px] font-mono text-[#5B21B6] mt-1.5">
                                {slot.aspectHint}
                              </div>
                            </div>
                          </div>

                          <div className="space-y-3 pt-3 border-t border-[#F3EEFC]">
                            <div>
                              <label className="block text-[11px] font-medium text-[#4D3F68] mb-1">
                                Image Path / HTTPS URL
                              </label>
                              <input
                                type="text"
                                value={currentUrl}
                                onChange={(e) =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    media: {
                                      ...prev.media,
                                      [slot.key]: e.target.value,
                                    },
                                  }))
                                }
                                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                              />
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors">
                                <Upload className="w-3.5 h-3.5" />
                                <span>{isUploading ? 'Uploading...' : 'Upload New Image'}</span>
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp"
                                  disabled={isUploading}
                                  onChange={(e) => handleMediaUploadChange(e, slot.key)}
                                  className="sr-only"
                                />
                              </label>

                              <button
                                type="button"
                                onClick={() =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    media: {
                                      ...prev.media,
                                      [slot.key]: DEFAULT_MEDIA_CONFIG[slot.key],
                                    },
                                  }))
                                }
                                className="text-xs font-medium text-[#4D3F68] hover:text-[#23084E] px-2 py-1"
                              >
                                Reset Default
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 3: Full Website Copy & Section Headings Editor */}
              {activeTab === 'copy' && (
                <div className="space-y-6">
                  <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#23084E]">
                        Website Section Copy & Headings ({editLang.toUpperCase()})
                      </h2>
                      <p className="text-xs text-[#4D3F68] mt-1">
                        Customize every eyebrow, section heading, subheading, and footer statement across English, Tamil, and Hindi.
                      </p>
                    </div>
                    <div className="inline-flex p-1 bg-[#F3EEFC] rounded-lg">
                      {(['en', 'ta', 'hi'] as const).map((l) => (
                        <button
                          key={l}
                          type="button"
                          onClick={() => setEditLang(l)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                            editLang === l ? 'bg-white text-[#23084E]' : 'text-[#4D3F68]'
                          }`}
                        >
                          {l === 'en' ? 'English' : l === 'ta' ? 'தமிழ்' : 'हिन्दी'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {(
                      [
                        { key: 'services', title: '1. Clinical Specialties Section' },
                        { key: 'bodyMap', title: '2. Interactive Body Pain Map Section' },
                        { key: 'fracture', title: '3. Post-Fracture Rehabilitation Section' },
                        { key: 'toolkit', title: '4. Interactive Clinical Rehab Toolkit' },
                        { key: 'booking', title: '5. Online Appointment Booking Section' },
                        { key: 'testimonials', title: '6. Patient Reviews Section' },
                      ] as const
                    ).map((sec) => {
                      const block = draft.sectionCopy[sec.key];
                      return (
                        <div
                          key={sec.key}
                          className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-4"
                        >
                          <h3 className="font-display text-base font-bold text-[#23084E]">
                            {sec.title}
                          </h3>
                          <div>
                            <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                              Section Eyebrow ({editLang.toUpperCase()})
                            </label>
                            <input
                              type="text"
                              value={block.eyebrow[editLang]}
                              onChange={(e) =>
                                updateSectionCopyField(sec.key, 'eyebrow', e.target.value)
                              }
                              className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                              Section Heading ({editLang.toUpperCase()})
                            </label>
                            <input
                              type="text"
                              value={block.heading[editLang]}
                              onChange={(e) =>
                                updateSectionCopyField(sec.key, 'heading', e.target.value)
                              }
                              className="w-full px-3 py-2 text-sm font-semibold bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                              Section Subheading ({editLang.toUpperCase()})
                            </label>
                            <textarea
                              rows={2}
                              value={block.subheading[editLang]}
                              onChange={(e) =>
                                updateSectionCopyField(sec.key, 'subheading', e.target.value)
                              }
                              className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg resize-none"
                            />
                          </div>
                          {sec.key === 'fracture' && (
                            <div>
                              <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                                Fracture Coordination Badge Note ({editLang.toUpperCase()})
                              </label>
                              <input
                                type="text"
                                value={draft.sectionCopy.fracture.badgeNote[editLang]}
                                onChange={(e) =>
                                  updateSectionCopyField('fracture', 'badgeNote', e.target.value)
                                }
                                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Specialist Eyebrow & Footer Copy */}
                    <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-4 lg:col-span-2">
                      <h3 className="font-display text-base font-bold text-[#23084E]">
                        7. Specialist Eyebrow & Global Footer Statements
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                            Specialist Section Eyebrow ({editLang.toUpperCase()})
                          </label>
                          <input
                            type="text"
                            value={draft.sectionCopy.specialist.eyebrow[editLang]}
                            onChange={(e) =>
                              updateSectionCopyField('specialist', 'eyebrow', e.target.value)
                            }
                            className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                            Footer Tagline ({editLang.toUpperCase()})
                          </label>
                          <input
                            type="text"
                            value={draft.sectionCopy.footer.tagline[editLang]}
                            onChange={(e) =>
                              updateSectionCopyField('footer', 'tagline', e.target.value)
                            }
                            className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#4D3F68] mb-1">
                            Footer Compliance / Rights ({editLang.toUpperCase()})
                          </label>
                          <input
                            type="text"
                            value={draft.sectionCopy.footer.rights[editLang]}
                            onChange={(e) =>
                              updateSectionCopyField('footer', 'rights', e.target.value)
                            }
                            className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: Services Manager */}
              {activeTab === 'services' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="inline-flex p-1 bg-[#F3EEFC] rounded-lg">
                      {(['en', 'ta', 'hi'] as const).map((l) => (
                        <button
                          key={l}
                          type="button"
                          onClick={() => setEditLang(l)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                            editLang === l ? 'bg-white text-[#23084E]' : 'text-[#4D3F68]'
                          }`}
                        >
                          Editing: {l === 'en' ? 'English' : l === 'ta' ? 'தமிழ்' : 'हिन्दी'}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowAddService((p) => !p)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#23084E] text-white text-xs font-semibold rounded-lg hover:bg-[#19053A]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add New Service
                    </button>
                  </div>

                  {showAddService && (
                    <form
                      onSubmit={handleAddService}
                      className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-4"
                    >
                      <h3 className="font-display text-base font-bold text-[#23084E]">
                        Add Orthopedic Service
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <input
                          type="text"
                          required
                          value={newSvcTitleEn}
                          onChange={(e) => setNewSvcTitleEn(e.target.value)}
                          placeholder="Service Title (e.g., Sports Ankle Rehab)"
                          className="px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                        />
                        <input
                          type="text"
                          value={newSvcSubEn}
                          onChange={(e) => setNewSvcSubEn(e.target.value)}
                          placeholder="Clinical Subtitle"
                          className="px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                        />
                        <div className="flex gap-2">
                          <select
                            value={newSvcCat}
                            onChange={(e) =>
                              setNewSvcCat(e.target.value as 'spine' | 'limbs' | 'fracture')
                            }
                            className="flex-1 px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                          >
                            <option value="spine">Spine & Neck</option>
                            <option value="limbs">Joints & Limbs</option>
                            <option value="fracture">Fracture & Balance</option>
                          </select>
                          <input
                            type="text"
                            value={newSvcWindow}
                            onChange={(e) => setNewSvcWindow(e.target.value)}
                            placeholder="3–6 Weeks"
                            className="w-28 px-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                          />
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        value={newSvcDescEn}
                        onChange={(e) => setNewSvcDescEn(e.target.value)}
                        placeholder="Clinical description..."
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg resize-none"
                      />
                      <button
                        type="submit"
                        className="px-5 py-2.5 bg-[#5B21B6] text-white text-xs font-semibold rounded-lg"
                      >
                        Create & Publish Service
                      </button>
                    </form>
                  )}

                  <div className="space-y-4">
                    {draft.services.map((svc, idx) => (
                      <div
                        key={svc.id}
                        className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-sm font-bold text-[#5B21B6] tabular-nums">
                              {svc.number}.
                            </span>
                            <span className="font-display text-base font-bold text-[#23084E]">
                              {svc.title[editLang]}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#170F26] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={svc.active}
                                onChange={(e) => {
                                  const updated = [...draft.services];
                                  updated[idx] = { ...svc, active: e.target.checked };
                                  setDraft({ ...draft, services: updated });
                                }}
                                className="w-4 h-4 accent-[#5B21B6]"
                              />
                              Visible on Website
                            </label>
                            {draft.services.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteServiceId(svc.id)}
                                aria-label="Delete service"
                                className="p-1.5 text-red-700 hover:bg-red-50 rounded-lg"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <input
                            type="text"
                            value={svc.title[editLang]}
                            onChange={(e) => {
                              const updated = [...draft.services];
                              updated[idx] = {
                                ...svc,
                                title: { ...svc.title, [editLang]: e.target.value },
                              };
                              setDraft({ ...draft, services: updated });
                            }}
                            className="px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                          />
                          <input
                            type="text"
                            value={svc.subtitle[editLang]}
                            onChange={(e) => {
                              const updated = [...draft.services];
                              updated[idx] = {
                                ...svc,
                                subtitle: { ...svc.subtitle, [editLang]: e.target.value },
                              };
                              setDraft({ ...draft, services: updated });
                            }}
                            className="px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                          />
                          <input
                            type="text"
                            value={svc.recoveryWindow[editLang]}
                            onChange={(e) => {
                              const updated = [...draft.services];
                              updated[idx] = {
                                ...svc,
                                recoveryWindow: {
                                  ...svc.recoveryWindow,
                                  [editLang]: e.target.value,
                                },
                              };
                              setDraft({ ...draft, services: updated });
                            }}
                            className="px-3 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-[#4D3F68] mb-1">
                              Category
                            </label>
                            <select
                              value={svc.category}
                              onChange={(e) => {
                                const updated = [...draft.services];
                                updated[idx] = {
                                  ...svc,
                                  category: e.target.value as 'spine' | 'limbs' | 'fracture',
                                };
                                setDraft({ ...draft, services: updated });
                              }}
                              className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                            >
                              <option value="spine">Spine &amp; Neck</option>
                              <option value="limbs">Joints &amp; Limbs</option>
                              <option value="fracture">Fracture &amp; Balance</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-[#4D3F68] mb-1">
                              Body Zone Link
                            </label>
                            <select
                              value={svc.bodyZoneId}
                              onChange={(e) => {
                                const updated = [...draft.services];
                                updated[idx] = { ...svc, bodyZoneId: e.target.value };
                                setDraft({ ...draft, services: updated });
                              }}
                              className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                            >
                              {draft.bodyZones.map((bz) => (
                                <option key={bz.id} value={bz.id}>
                                  {bz.label.en}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <textarea
                          rows={2}
                          value={svc.description[editLang]}
                          onChange={(e) => {
                            const updated = [...draft.services];
                            updated[idx] = {
                              ...svc,
                              description: {
                                ...svc.description,
                                [editLang]: e.target.value,
                              },
                            };
                            setDraft({ ...draft, services: updated });
                          }}
                          className="w-full px-3 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg resize-none"
                        />

                        {/* Modalities Tags Editor */}
                        <div className="space-y-2 pt-2 border-t border-[#F3EEFC]">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-[#4D3F68]">
                              Treatment Modalities ({editLang.toUpperCase()})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const updated = [...draft.services];
                                updated[idx] = {
                                  ...svc,
                                  modalities: [
                                    ...svc.modalities,
                                    {
                                      en: 'New Modality',
                                      ta: 'புதிய சிகிச்சை',
                                      hi: 'नई थेरेपी',
                                    },
                                  ],
                                };
                                setDraft({ ...draft, services: updated });
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5B21B6]"
                            >
                              <Plus className="w-3 h-3" />
                              Add Modality
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {svc.modalities.map((mod, mIdx) => (
                              <div
                                key={mIdx}
                                className="inline-flex items-center gap-1 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg px-2 py-1"
                              >
                                <input
                                  type="text"
                                  value={mod[editLang]}
                                  onChange={(e) => {
                                    const nextMods = [...svc.modalities];
                                    nextMods[mIdx] = { ...mod, [editLang]: e.target.value };
                                    const updated = [...draft.services];
                                    updated[idx] = { ...svc, modalities: nextMods };
                                    setDraft({ ...draft, services: updated });
                                  }}
                                  className="w-32 text-xs bg-transparent focus:outline-none"
                                />
                                {svc.modalities.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextMods = svc.modalities.filter((_, i) => i !== mIdx);
                                      const updated = [...draft.services];
                                      updated[idx] = { ...svc, modalities: nextMods };
                                      setDraft({ ...draft, services: updated });
                                    }}
                                    className="text-red-600 hover:text-red-800"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Per-Service Optional Featured Card Image */}
                        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#F3EEFC]">
                          <input
                            type="text"
                            value={svc.image || ''}
                            onChange={(e) => {
                              const updated = [...draft.services];
                              updated[idx] = { ...svc, image: e.target.value || undefined };
                              setDraft({ ...draft, services: updated });
                            }}
                            placeholder="Optional featured card image URL (/uploads/... or https://...)"
                            className="w-full sm:w-auto sm:flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                          />
                          <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#23084E] text-xs font-semibold rounded-lg cursor-pointer transition-colors">
                            <Upload className="w-3.5 h-3.5 text-[#5B21B6]" />
                            <span>
                              {uploadingSlot === `svc-${idx}` ? 'Uploading...' : 'Upload Card Photo'}
                            </span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              disabled={uploadingSlot === `svc-${idx}`}
                              onChange={(e) => handleServiceImageUploadChange(e, idx)}
                              className="sr-only"
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 5: Fracture Rehab & Body Map Manager */}
              {activeTab === 'fracture-bodymap' && (
                <div className="space-y-8">
                  <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 sm:p-8 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <h2 className="font-display text-lg font-bold text-[#23084E]">
                        Post-Fracture Bone Rehabilitation Roadmap ({draft.fracturePhases.length}{' '}
                        Phases)
                      </h2>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex p-1 bg-[#F3EEFC] rounded-lg">
                          {(['en', 'ta', 'hi'] as const).map((l) => (
                            <button
                              key={l}
                              type="button"
                              onClick={() => setEditLang(l)}
                              className={`px-3 py-1 text-xs font-semibold rounded-md ${
                                editLang === l ? 'bg-white text-[#23084E]' : 'text-[#4D3F68]'
                              }`}
                            >
                              {l.toUpperCase()}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const nextNum = draft.fracturePhases.length + 1;
                            setDraft({
                              ...draft,
                              fracturePhases: [
                                ...draft.fracturePhases,
                                {
                                  phase: `Phase ${String(nextNum).padStart(2, '0')}`,
                                  weeks: {
                                    en: `Weeks ${nextNum * 3}–${nextNum * 3 + 3}`,
                                    ta: `வாரங்கள் ${nextNum * 3}–${nextNum * 3 + 3}`,
                                    hi: `सप्ताह ${nextNum * 3}–${nextNum * 3 + 3}`,
                                  },
                                  title: {
                                    en: 'New Rehabilitation Milestone',
                                    ta: 'புதிய மறுவாழ்வு நிலை',
                                    hi: 'नया पुनर्वास चरण',
                                  },
                                  summary: {
                                    en: 'Progressive strengthening, gait optimization, and joint endurance.',
                                    ta: 'தசை வலிமை மற்றும் முழு மூட்டு இயக்கப் பயிற்சி.',
                                    hi: 'प्रगतिशील मजबूती और जोड़ सहनशक्ति प्रशिक्षण।',
                                  },
                                  milestones: [],
                                },
                              ],
                            });
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#5B21B6] text-white text-xs font-semibold rounded-lg"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Phase
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {draft.fracturePhases.map((ph, idx) => (
                        <div
                          key={`${ph.phase}-${idx}`}
                          className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <input
                              type="text"
                              value={ph.phase}
                              onChange={(e) => {
                                const next = [...draft.fracturePhases];
                                next[idx] = { ...ph, phase: e.target.value };
                                setDraft({ ...draft, fracturePhases: next });
                              }}
                              className="w-28 px-2 py-1 font-mono text-xs font-bold text-[#5B21B6] bg-white border border-[#E5DDF5] rounded"
                            />
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={ph.weeks[editLang]}
                                onChange={(e) => {
                                  const next = [...draft.fracturePhases];
                                  next[idx] = {
                                    ...ph,
                                    weeks: { ...ph.weeks, [editLang]: e.target.value },
                                  };
                                  setDraft({ ...draft, fracturePhases: next });
                                }}
                                className="w-32 px-2.5 py-1 text-xs font-mono bg-white border border-[#E5DDF5] rounded"
                              />
                              {draft.fracturePhases.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePhaseIdx(idx)}
                                  className="p-1 text-red-700 hover:bg-red-50 rounded"
                                  aria-label={`Delete ${ph.phase}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <input
                            type="text"
                            value={ph.title[editLang]}
                            onChange={(e) => {
                              const next = [...draft.fracturePhases];
                              next[idx] = {
                                ...ph,
                                title: { ...ph.title, [editLang]: e.target.value },
                              };
                              setDraft({ ...draft, fracturePhases: next });
                            }}
                            className="w-full px-3 py-2 text-sm font-semibold bg-white border border-[#E5DDF5] rounded-lg"
                          />
                          <textarea
                            rows={2}
                            value={ph.summary[editLang]}
                            onChange={(e) => {
                              const next = [...draft.fracturePhases];
                              next[idx] = {
                                ...ph,
                                summary: { ...ph.summary, [editLang]: e.target.value },
                              };
                              setDraft({ ...draft, fracturePhases: next });
                            }}
                            className="w-full px-3 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg resize-none"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 sm:p-8 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="font-display text-lg font-bold text-[#23084E]">
                        Interactive Body Pain Map Hotspots ({draft.bodyZones.length})
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setDraft({
                            ...draft,
                            bodyZones: [
                              ...draft.bodyZones,
                              {
                                id: `zone-${Date.now().toString(36)}`,
                                view: 'anterior',
                                x: 50,
                                y: 45,
                                serviceId: draft.services[0]?.id || 'neck-pain',
                                active: true,
                                label: {
                                  en: 'New Joint Zone',
                                  ta: 'புதிய மூட்டு பகுதி',
                                  hi: 'नया जोड़ क्षेत्र',
                                },
                              },
                            ],
                          });
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#5B21B6] text-white text-xs font-semibold rounded-lg"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Hotspot
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {draft.bodyZones.map((zone, idx) => (
                        <div
                          key={zone.id}
                          className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] flex flex-col gap-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <input
                              type="text"
                              value={zone.label[editLang]}
                              onChange={(e) => {
                                const next = [...draft.bodyZones];
                                next[idx] = {
                                  ...zone,
                                  label: { ...zone.label, [editLang]: e.target.value },
                                };
                                setDraft({ ...draft, bodyZones: next });
                              }}
                              className="flex-1 px-3 py-1.5 text-sm font-medium bg-white border border-[#E5DDF5] rounded-lg"
                            />
                            <label className="inline-flex items-center gap-1.5 text-xs">
                              <input
                                type="checkbox"
                                checked={zone.active}
                                onChange={(e) => {
                                  const next = [...draft.bodyZones];
                                  next[idx] = { ...zone, active: e.target.checked };
                                  setDraft({ ...draft, bodyZones: next });
                                }}
                                className="w-4 h-4 accent-[#5B21B6]"
                              />
                              Active
                            </label>
                            {draft.bodyZones.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteZoneId(zone.id)}
                                className="p-1.5 text-red-700 hover:bg-red-50 rounded-lg"
                                aria-label={`Delete ${zone.label.en}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <select
                              value={zone.view}
                              onChange={(e) => {
                                const next = [...draft.bodyZones];
                                next[idx] = {
                                  ...zone,
                                  view: e.target.value as 'anterior' | 'posterior',
                                };
                                setDraft({ ...draft, bodyZones: next });
                              }}
                              className="px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
                            >
                              <option value="anterior">Anterior</option>
                              <option value="posterior">Posterior</option>
                            </select>
                            <select
                              value={zone.serviceId}
                              onChange={(e) => {
                                const next = [...draft.bodyZones];
                                next[idx] = { ...zone, serviceId: e.target.value };
                                setDraft({ ...draft, bodyZones: next });
                              }}
                              className="flex-1 px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
                            >
                              {draft.services.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.number}. {s.title.en}
                                </option>
                              ))}
                            </select>
                            <label className="inline-flex items-center gap-1 font-mono">
                              X:
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={zone.x}
                                onChange={(e) => {
                                  const next = [...draft.bodyZones];
                                  next[idx] = {
                                    ...zone,
                                    x: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                                  };
                                  setDraft({ ...draft, bodyZones: next });
                                }}
                                className="w-14 px-1.5 py-1 bg-white border border-[#E5DDF5] rounded"
                              />
                            </label>
                            <label className="inline-flex items-center gap-1 font-mono">
                              Y:
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={zone.y}
                                onChange={(e) => {
                                  const next = [...draft.bodyZones];
                                  next[idx] = {
                                    ...zone,
                                    y: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                                  };
                                  setDraft({ ...draft, bodyZones: next });
                                }}
                                className="w-14 px-1.5 py-1 bg-white border border-[#E5DDF5] rounded"
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 6: Schedule & Time Slots */}
              {activeTab === 'schedule' && (
                <div className="space-y-8">
                  <div className="bg-[#F3EEFC] border border-[#D5C7F2] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#23084E]">
                    <div>
                      <span className="font-bold">Online Booking Confirmations Moved to Clinic Portal: </span>
                      <span className="text-[#4D3F68]">
                        Patient slot confirmations and automatic WhatsApp confirmation ticket dispatch now operate exclusively inside the Clinic Front-Desk Portal (/clinic).
                      </span>
                    </div>
                  </div>
                  <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 sm:p-8 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-display text-lg font-bold text-[#23084E]">
                          Recurring Daily Clinic Time Slots ({draft.timeSlots.length})
                        </h2>
                        <p className="text-xs text-[#4D3F68]">
                          Add, edit, toggle, or remove daily time slots, then click Publish All
                          Changes.
                        </p>
                      </div>
                    </div>

                    {/* Add New Recurring Slot */}
                    <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
                      <input
                        type="text"
                        value={newSlotLabel}
                        onChange={(e) => setNewSlotLabel(e.target.value)}
                        placeholder="e.g. 07:30 PM"
                        className="w-44 px-3 py-2 text-xs font-mono bg-white border border-[#E5DDF5] rounded-lg"
                      />
                      <select
                        value={newSlotSession}
                        onChange={(e) =>
                          setNewSlotSession(e.target.value as 'morning' | 'evening')
                        }
                        className="px-3 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                      >
                        <option value="morning">Morning Session</option>
                        <option value="evening">Evening Session</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const label = newSlotLabel.trim();
                          if (label.length < 3) return;
                          const numericKey = String(Date.now()).slice(-6);
                          setDraft({
                            ...draft,
                            timeSlots: [
                              ...draft.timeSlots,
                              {
                                slotKey: numericKey,
                                label: label.slice(0, 20),
                                session: newSlotSession,
                                enabled: true,
                              },
                            ],
                          });
                          setNewSlotLabel('');
                        }}
                        className="inline-flex items-center gap-1 px-3.5 py-2 bg-[#5B21B6] text-white text-xs font-semibold rounded-lg"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Time Slot
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {draft.timeSlots.map((slot, idx) => (
                        <div
                          key={slot.slotKey}
                          className={`p-3.5 rounded-xl border flex flex-col gap-2 ${
                            slot.enabled
                              ? 'bg-[#FAF8FF] border-[#E5DDF5]'
                              : 'bg-[#F3EEFC]/60 border-[#E5DDF5] opacity-70'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={slot.label}
                              onChange={(e) => {
                                const next = [...draft.timeSlots];
                                next[idx] = { ...slot, label: e.target.value };
                                setDraft({ ...draft, timeSlots: next });
                              }}
                              className="flex-1 px-2.5 py-1.5 font-mono text-xs font-bold text-[#170F26] bg-white border border-[#E5DDF5] rounded-lg"
                            />
                            <select
                              value={slot.session}
                              onChange={(e) => {
                                const next = [...draft.timeSlots];
                                next[idx] = {
                                  ...slot,
                                  session: e.target.value as 'morning' | 'evening',
                                };
                                setDraft({ ...draft, timeSlots: next });
                              }}
                              className="px-2 py-1.5 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                            >
                              <option value="morning">Morning</option>
                              <option value="evening">Evening</option>
                            </select>
                          </div>
                          <div className="flex items-center justify-between pt-1">
                            <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                              <input
                                type="checkbox"
                                checked={slot.enabled}
                                onChange={(e) => {
                                  const next = [...draft.timeSlots];
                                  next[idx] = { ...slot, enabled: e.target.checked };
                                  setDraft({ ...draft, timeSlots: next });
                                }}
                                className="w-4 h-4 accent-[#5B21B6]"
                              />
                              Active
                            </label>
                            {draft.timeSlots.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTimeSlotKey(slot.slotKey)}
                                className="inline-flex items-center gap-1 text-[11px] text-red-700 hover:text-red-900 font-medium"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {renderGoogleSyncBanner()}
                  {user && isAdmin && (
                    <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 sm:p-8 space-y-6">
                      <h2 className="font-display text-lg font-bold text-[#23084E]">
                        Date-Specific Slot Blocks (Live Calendar)
                      </h2>
                      <div className="flex flex-col sm:flex-row sm:items-end gap-4">
                        <div>
                          <label
                            htmlFor="admin-schedule-date"
                            className="block text-xs font-semibold text-[#170F26] mb-1.5"
                          >
                            Select Date
                          </label>
                          <input
                            id="admin-schedule-date"
                            type="date"
                            value={scheduleDate}
                            onChange={(e) => setScheduleDate(e.target.value)}
                            className="px-3.5 py-2 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                          />
                        </div>
                        <div className="flex-1">
                          <label
                            htmlFor="admin-block-reason"
                            className="block text-xs font-semibold text-[#170F26] mb-1.5"
                          >
                            Hold / Block Reason
                          </label>
                          <input
                            id="admin-block-reason"
                            type="text"
                            maxLength={120}
                            value={blockReason}
                            onChange={(e) => setBlockReason(e.target.value)}
                            className="w-full px-3.5 py-2 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                        {(draft.timeSlots.length > 0 ? draft.timeSlots : CLINIC_SLOTS).map((slot) => {
                          const lock = dateSlotMap[slot.slotKey];
                          const isBooked = lock?.lockType === 'booked';
                          const isBlocked = lock?.lockType === 'blocked';

                          return (
                            <div
                              key={slot.slotKey}
                              className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                                isBooked
                                  ? 'bg-[#F3EEFC] border-[#D5C7F2]'
                                  : isBlocked
                                  ? 'bg-amber-50 border-amber-200'
                                  : 'bg-white border-[#E5DDF5]'
                              }`}
                            >
                              <div>
                                <div className="font-mono text-sm font-bold text-[#170F26] tabular-nums">
                                  {slot.label}
                                </div>
                                <div className="text-xs text-[#4D3F68] mt-1">
                                  {isBooked
                                    ? 'Booked by Patient'
                                    : isBlocked
                                    ? lock.reason || 'Blocked'
                                    : 'Open for Booking'}
                                </div>
                              </div>

                              {!isBooked && (
                                <div className="flex flex-col gap-1.5">
                                  {isBlocked && lock && (
                                    <button
                                      type="button"
                                      onClick={() => setEditingSlotLock(lock)}
                                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-white border border-[#E5DDF5] text-[#23084E] hover:border-[#5B21B6]"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                      Edit Reason
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void toggleBlockSlot(slot.slotKey, slot.label)}
                                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                                      isBlocked
                                        ? 'bg-white border border-amber-300 text-amber-900 hover:bg-amber-100'
                                        : 'bg-[#23084E] text-white hover:bg-[#19053A]'
                                    }`}
                                  >
                                    <CalendarOff className="w-3.5 h-3.5" />
                                    {isBlocked ? 'Unblock Slot' : 'Block Slot'}
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 8A: Clinic Expenses & Income Management */}
              {activeTab === 'finance' && (
                <AdminFinanceTab
                  adminToken={adminToken}
                  cms={draft}
                  cloudSyncRevision={cloudSyncRevision}
                />
              )}

              {/* TAB 8B: Clinic Inventory Management */}
              {activeTab === 'inventory' && (
                <AdminInventoryTab
                  adminToken={adminToken}
                  cms={draft}
                  cloudSyncRevision={cloudSyncRevision}
                />
              )}

              {/* TAB 8B: Nalam Course Manager */}
              {activeTab === 'nalam-course' && (
                <AdminNalamCourseTab
                  adminToken={adminToken}
                  draft={draft}
                  setDraft={setDraft}
                  onSaveCms={saveCmsConfig}
                  savingCms={savingCms}
                />
              )}

              {/* TAB 8C: Care+ AI Bot Training Studio */}
              {activeTab === 'care-plus' && adminToken && (
                <AdminCarePlusTab adminToken={adminToken} />
              )}

              {/* TAB 9: Reviews */}
              {activeTab === 'testimonials' && (
                <div className="space-y-8">
                  <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 sm:p-8 space-y-6">
                    <h2 className="font-display text-lg font-bold text-[#23084E]">
                      Showcase Patient Reviews (Built-In CMS)
                    </h2>

                    <form
                      onSubmit={handleAddShowcaseTestimonial}
                      className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-3"
                    >
                      <div className="text-xs font-semibold text-[#170F26]">
                        Add Featured Patient Review
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <input
                          type="text"
                          required
                          value={newRevName}
                          onChange={(e) => setNewRevName(e.target.value)}
                          placeholder="Patient Full Name"
                          className="px-3 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                        />
                        <input
                          type="text"
                          value={newRevRole}
                          onChange={(e) => setNewRevRole(e.target.value)}
                          placeholder="Role / City"
                          className="px-3 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                        />
                        <input
                          type="text"
                          value={newRevCond}
                          onChange={(e) => setNewRevCond(e.target.value)}
                          placeholder="Condition Treated"
                          className="px-3 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                        />
                        <input
                          type="text"
                          value={newRevOutcome}
                          onChange={(e) => setNewRevOutcome(e.target.value)}
                          placeholder="Measured Outcome"
                          className="px-3 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                        />
                      </div>
                      <div className="flex flex-col sm:flex-row gap-3">
                        <input
                          type="text"
                          required
                          value={newRevQuote}
                          onChange={(e) => setNewRevQuote(e.target.value)}
                          placeholder="Patient recovery testimonial quote..."
                          className="flex-1 px-3 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 bg-[#5B21B6] text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                        >
                          Add Testimonial
                        </button>
                      </div>
                    </form>

                    <div className="space-y-3">
                      {draft.showcaseTestimonials.map((item, idx) => (
                        <div
                          key={item.id}
                          className="p-4 rounded-xl border border-[#E5DDF5] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div>
                            <div className="text-sm font-bold text-[#170F26]">
                              {item.patientName} ·{' '}
                              <span className="text-[#5B21B6] font-medium">
                                {item.conditionTag.en}
                              </span>
                            </div>
                            <p className="text-xs text-[#4D3F68] mt-1">{item.quote.en}</p>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <label className="inline-flex items-center gap-1.5 text-xs">
                              <input
                                type="checkbox"
                                checked={item.enabled}
                                onChange={(e) => {
                                  const next = [...draft.showcaseTestimonials];
                                  next[idx] = { ...item, enabled: e.target.checked };
                                  setDraft({ ...draft, showcaseTestimonials: next });
                                }}
                                className="w-4 h-4 accent-[#5B21B6]"
                              />
                              Show
                            </label>
                            <button
                              type="button"
                              onClick={() => setEditingShowcaseTestimonial(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E] rounded-lg"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteShowcaseId(item.id)}
                              className="p-1.5 text-red-700 hover:bg-red-50 rounded-lg"
                              aria-label={`Delete ${item.patientName} testimonial`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {renderGoogleSyncBanner()}
                  {user && isAdmin && (
                    <div className="space-y-4">
                      <h2 className="font-display text-lg font-bold text-[#23084E]">
                        Patient-Submitted Reviews Queue
                      </h2>
                      {testimonials.length === 0 ? (
                        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-8 text-center text-sm text-[#4D3F68]">
                          No patient-submitted reviews in Firestore yet.
                        </div>
                      ) : (
                        testimonials.map((item) => (
                          <div
                            key={item.id}
                            className="bg-white border border-[#E5DDF5] rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                          >
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-bold text-[#170F26]">
                                  {item.patientName}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#5B21B6] font-semibold">
                                  {item.conditionTag}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="uppercase font-mono text-[11px] font-semibold">
                                  {item.status}
                                </span>
                              </div>
                              <p className="text-sm text-[#4D3F68]">&ldquo;{item.quote}&rdquo;</p>
                              <p className="text-xs font-mono text-[#23084E]">
                                Outcome: {item.outcomeMetric}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {item.status !== 'approved' && (
                                <button
                                  type="button"
                                  onClick={() => void updateTestimonialStatus(item, 'approved')}
                                  className="px-3 py-2 text-xs font-semibold bg-[#5B21B6] text-white rounded-lg hover:bg-[#4C1D95]"
                                >
                                  Approve
                                </button>
                              )}
                              {item.status !== 'hidden' && (
                                <button
                                  type="button"
                                  onClick={() => void updateTestimonialStatus(item, 'hidden')}
                                  className="px-3 py-2 text-xs font-semibold bg-[#F3EEFC] text-[#170F26] rounded-lg hover:bg-[#E5DDF5]"
                                >
                                  Hide
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setEditingFirestoreTestimonial(item)}
                                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] rounded-lg"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteFirestoreReview(item)}
                                aria-label="Delete testimonial"
                                className="p-2 text-red-700 hover:bg-red-50 rounded-lg"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* TAB: Clinic Desk & Patient Billing Governance */}
              {activeTab === 'desk' && adminToken && (
                <AdminDeskControlTab
                  draft={draft}
                  setDraft={setDraft}
                  adminToken={adminToken}
                  onSaveCms={saveCmsConfig}
                  savingCms={savingCms}
                  cloudSyncRevision={cloudSyncRevision}
                  onOpenPaymentQrTab={() => setActiveTab('payment-qr')}
                />
              )}

              {/* TAB: Payment QR & UPI Settings */}
              {activeTab === 'payment-qr' && adminToken && (
                <AdminPaymentQrTab
                  draft={draft}
                  setDraft={setDraft}
                  savingCms={savingCms}
                  onSaveCms={saveCmsConfig}
                />
              )}

              {/* TAB: WhatsApp Bill & Bilingual Reviews Manager */}
              {activeTab === 'whatsapp-review' && adminToken && (
                <AdminWhatsAppReviewTab
                  draft={draft}
                  setDraft={setDraft}
                  savingCms={savingCms}
                  onSaveCms={saveCmsConfig}
                  firestoreReviews={testimonials}
                  onOpenTestimonialsTab={() => setActiveTab('testimonials')}
                />
              )}

              {/* TAB: Google Business Profile Manager */}
              {activeTab === 'google-business' && adminToken && (
                <GoogleBusinessProfileManager
                  cms={draft}
                  authToken={adminToken}
                  role="admin"
                  variant="light"
                  onCmsSaved={async (next) => {
                    setDraft(next);
                    onCmsUpdated(next);
                    writeLocalCmsBackup(next);
                    if (canSyncWithFirestore(isAdmin)) {
                      await saveClinicCmsToCloud(next, false);
                    }
                  }}
                />
              )}

              {/* TAB: Patient Demographics & Condition Prevalence Analytics (Recharts) */}
              {activeTab === 'demographics' && adminToken && (
                <AdminDemographicsTab
                  cms={draft}
                  adminToken={adminToken}
                  isAdmin={isAdmin}
                  appointments={appointments}
                  cloudSyncRevision={cloudSyncRevision}
                />
              )}

              {/* TAB 10: Admin Security & Specialist Access */}
              {activeTab === 'security' && (
                <div className="space-y-8">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                    <div className="lg:col-span-6 bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-4">
                      <h2 className="font-display text-lg font-bold text-[#23084E]">
                        Admin Portal Login Credentials
                      </h2>
                      {envManaged && (
                        <p className="text-xs text-[#4D3F68] leading-relaxed">
                          Currently using initial environment secret defaults. Updating below saves a new salted password override on the server.
                        </p>
                      )}
                      <form onSubmit={(e) => void handleChangeCredentials(e)} className="space-y-3">
                        <input
                          type="password"
                          required
                          value={curPass}
                          onChange={(e) => setCurPass(e.target.value)}
                          placeholder="Current Password"
                          className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                        />
                        <input
                          type="text"
                          required
                          value={nextUser}
                          onChange={(e) => setNextUser(e.target.value)}
                          placeholder="New Username (e.g., Admin)"
                          className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                        />
                        <input
                          type="password"
                          required
                          value={nextPass}
                          onChange={(e) => setNextPass(e.target.value)}
                          placeholder="New Password (min 8 chars)"
                          className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                        />
                        {credMsg && <p className="text-xs text-[#5B21B6]">{credMsg}</p>}
                        <button
                          type="submit"
                          className="px-4 py-2.5 bg-[#5B21B6] text-white text-xs font-semibold rounded-lg"
                        >
                          Update Login Credentials
                        </button>
                      </form>
                    </div>

                    <div className="lg:col-span-6 bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-4">
                      <h2 className="font-display text-lg font-bold text-[#23084E]">
                        Website Configuration Reset
                      </h2>
                      <p className="text-xs text-[#4D3F68] leading-relaxed">
                        Restore all clinic copy, images, 10 orthopedic services, fracture rehab phases, and body map nodes back to the original clinic defaults.
                      </p>
                      <button
                        type="button"
                        disabled={savingCms}
                        onClick={() => void handleResetCms()}
                        className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#23084E] text-xs font-semibold rounded-lg"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset Website Content to Defaults
                      </button>
                    </div>
                  </div>

                  {renderGoogleSyncBanner()}
                  {user && isAdmin && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                      <div className="lg:col-span-7 bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="font-display text-lg font-bold text-[#23084E]">
                            Authorized Google Clinic Specialists
                          </h2>
                          <button
                            type="button"
                            onClick={() => void signOutUser()}
                            className="text-xs text-[#4D3F68] hover:text-[#170F26]"
                          >
                            Disconnect Google
                          </button>
                        </div>
                        <div className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="text-sm font-semibold text-[#170F26]">
                              Primary Clinic Owner
                            </div>
                            <div className="text-xs font-mono text-[#4D3F68]">
                              {PRIMARY_ADMIN_EMAIL} (Root Admin — automatic access)
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs pt-0.5">
                              <span className="text-[#4D3F68]">Your Signed-In UID:</span>
                              <code className="font-mono text-[#5B21B6] select-all">{user.uid}</code>
                              <button
                                type="button"
                                onClick={() => void handleCopyUid(user.uid)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#23084E] font-semibold"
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
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-[#5B21B6] shrink-0">
                            Root Admin
                          </span>
                        </div>

                        {admins.map((adm) => (
                          <div
                            key={adm.id}
                            className="p-4 rounded-xl border border-[#E5DDF5] flex items-center justify-between gap-4"
                          >
                            <div>
                              <div className="text-sm font-semibold text-[#170F26]">
                                {adm.name}{' '}
                                <span className="text-[11px] font-mono text-[#5B21B6] uppercase">
                                  ({adm.role})
                                </span>
                              </div>
                              <div className="text-xs font-mono text-[#4D3F68]">
                                {adm.email} · UID: {adm.id}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingSpecialist(adm)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRevokeAdmin(adm)}
                                className="text-xs font-medium text-red-700 hover:text-red-900 px-2 py-1"
                              >
                                Revoke
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      <form
                        onSubmit={(e) => void handleAddSpecialist(e)}
                        className="lg:col-span-5 bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-4 h-fit"
                      >
                        <div className="flex items-center gap-2">
                          <UserPlus className="w-4 h-4 text-[#5B21B6]" />
                          <h2 className="font-display text-base font-bold text-[#23084E]">
                            Add Google Specialist Access
                          </h2>
                        </div>
                        <input
                          type="text"
                          required
                          value={newAdminUid}
                          onChange={(e) => setNewAdminUid(e.target.value)}
                          placeholder="Firebase User UID"
                          className="w-full px-3.5 py-2.5 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                        />
                        <input
                          type="email"
                          required
                          value={newAdminEmail}
                          onChange={(e) => setNewAdminEmail(e.target.value)}
                          placeholder="Specialist Google Email"
                          className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                        />
                        <input
                          type="text"
                          required
                          value={newAdminName}
                          onChange={(e) => setNewAdminName(e.target.value)}
                          placeholder="Doctor / Staff Name"
                          className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                        />
                        <select
                          value={newAdminRole}
                          onChange={(e) =>
                            setNewAdminRole(e.target.value as 'specialist' | 'super_admin')
                          }
                          className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                        >
                          <option value="specialist">Specialist</option>
                          <option value="super_admin">Super Admin</option>
                        </select>
                        {adminActionMsg && (
                          <p className="text-xs text-[#5B21B6]">{adminActionMsg}</p>
                        )}
                        <button
                          type="submit"
                          className="w-full px-4 py-2.5 bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold rounded-lg"
                        >
                          Grant Specialist Access
                        </button>
                        <p className="text-[11px] text-[#4D3F68] leading-relaxed pt-1">
                          How to get a specialist&apos;s UID: ask them to sign in once with Google on the Clinic Desk or Admin Portal so their Firebase User UID appears on screen to copy, or copy it from Firebase Console &rarr; Authentication &rarr; Users. ({PRIMARY_ADMIN_EMAIL} is already Root Admin and does not need to be added here.)
                        </p>
                      </form>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Edit Slot Block Reason Modal */}
      {editingSlotLock && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Edit Hold Reason · {editingSlotLock.timeSlot}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSlotLock(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveSlotLockReason(e)} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Hold / Block Reason</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={editingSlotLock.reason}
                  onChange={(e) =>
                    setEditingSlotLock((l) => (l ? { ...l, reason: e.target.value } : l))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSlotLock(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  Save Reason
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Showcase CMS Testimonial Modal */}
      {editingShowcaseTestimonial && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Edit Showcase Testimonial ({editLang.toUpperCase()})
              </h3>
              <button
                type="button"
                onClick={() => setEditingShowcaseTestimonial(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setDraft({
                  ...draft,
                  showcaseTestimonials: draft.showcaseTestimonials.map((item) =>
                    item.id === editingShowcaseTestimonial.id
                      ? editingShowcaseTestimonial
                      : item
                  ),
                });
                setEditingShowcaseTestimonial(null);
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-semibold mb-1">Patient Name</label>
                <input
                  type="text"
                  required
                  value={editingShowcaseTestimonial.patientName}
                  onChange={(e) =>
                    setEditingShowcaseTestimonial((t) =>
                      t ? { ...t, patientName: e.target.value } : t
                    )
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">
                    Role ({editLang.toUpperCase()})
                  </label>
                  <input
                    type="text"
                    value={editingShowcaseTestimonial.patientRole[editLang]}
                    onChange={(e) =>
                      setEditingShowcaseTestimonial((t) =>
                        t
                          ? {
                              ...t,
                              patientRole: { ...t.patientRole, [editLang]: e.target.value },
                            }
                          : t
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    Condition ({editLang.toUpperCase()})
                  </label>
                  <input
                    type="text"
                    value={editingShowcaseTestimonial.conditionTag[editLang]}
                    onChange={(e) =>
                      setEditingShowcaseTestimonial((t) =>
                        t
                          ? {
                              ...t,
                              conditionTag: { ...t.conditionTag, [editLang]: e.target.value },
                            }
                          : t
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Outcome Metric ({editLang.toUpperCase()})
                </label>
                <input
                  type="text"
                  value={editingShowcaseTestimonial.outcomeMetric[editLang]}
                  onChange={(e) =>
                    setEditingShowcaseTestimonial((t) =>
                      t
                        ? {
                            ...t,
                            outcomeMetric: { ...t.outcomeMetric, [editLang]: e.target.value },
                          }
                        : t
                    )
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Quote ({editLang.toUpperCase()})
                </label>
                <textarea
                  rows={3}
                  required
                  value={editingShowcaseTestimonial.quote[editLang]}
                  onChange={(e) =>
                    setEditingShowcaseTestimonial((t) =>
                      t ? { ...t, quote: { ...t.quote, [editLang]: e.target.value } } : t
                    )
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingShowcaseTestimonial(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  Apply Edit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Firestore Patient Testimonial Modal */}
      {editingFirestoreTestimonial && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Edit Patient Review
              </h3>
              <button
                type="button"
                onClick={() => setEditingFirestoreTestimonial(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleSaveEditedFirestoreTestimonial(e)}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Patient Name</label>
                  <input
                    type="text"
                    required
                    value={editingFirestoreTestimonial.patientName}
                    onChange={(e) =>
                      setEditingFirestoreTestimonial((t) =>
                        t ? { ...t, patientName: e.target.value } : t
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Role / City</label>
                  <input
                    type="text"
                    value={editingFirestoreTestimonial.patientRole}
                    onChange={(e) =>
                      setEditingFirestoreTestimonial((t) =>
                        t ? { ...t, patientRole: e.target.value } : t
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Condition</label>
                  <input
                    type="text"
                    required
                    value={editingFirestoreTestimonial.conditionTag}
                    onChange={(e) =>
                      setEditingFirestoreTestimonial((t) =>
                        t ? { ...t, conditionTag: e.target.value } : t
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Outcome Metric</label>
                  <input
                    type="text"
                    value={editingFirestoreTestimonial.outcomeMetric}
                    onChange={(e) =>
                      setEditingFirestoreTestimonial((t) =>
                        t ? { ...t, outcomeMetric: e.target.value } : t
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Rating (1-5)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={editingFirestoreTestimonial.rating}
                    onChange={(e) =>
                      setEditingFirestoreTestimonial((t) =>
                        t ? { ...t, rating: Number(e.target.value) || 5 } : t
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Moderation Status</label>
                  <select
                    value={editingFirestoreTestimonial.status}
                    onChange={(e) =>
                      setEditingFirestoreTestimonial((t) =>
                        t
                          ? {
                              ...t,
                              status: e.target.value as FirestoreTestimonial['status'],
                            }
                          : t
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="hidden">Hidden</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Patient Quote</label>
                <textarea
                  rows={3}
                  required
                  minLength={12}
                  value={editingFirestoreTestimonial.quote}
                  onChange={(e) =>
                    setEditingFirestoreTestimonial((t) =>
                      t ? { ...t, quote: e.target.value } : t
                    )
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingFirestoreTestimonial(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  Save Review
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Specialist Admin Modal */}
      {editingSpecialist && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Edit Specialist Admin
              </h3>
              <button
                type="button"
                onClick={() => setEditingSpecialist(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEditedSpecialist(e)} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Specialist Name</label>
                <input
                  type="text"
                  required
                  value={editingSpecialist.name}
                  onChange={(e) =>
                    setEditingSpecialist((a) => (a ? { ...a, name: e.target.value } : a))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Google Email</label>
                <input
                  type="email"
                  required
                  value={editingSpecialist.email}
                  onChange={(e) =>
                    setEditingSpecialist((a) => (a ? { ...a, email: e.target.value } : a))
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Role</label>
                <select
                  value={editingSpecialist.role}
                  onChange={(e) =>
                    setEditingSpecialist((a) =>
                      a ? { ...a, role: e.target.value as 'specialist' | 'super_admin' } : a
                    )
                  }
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                >
                  <option value="specialist">Specialist</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSpecialist(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
                >
                  Save Admin
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* In-App Delete Confirmations (Never window.confirm) */}
      {(confirmDeleteTimeSlotKey ||
        confirmDeleteServiceId ||
        confirmDeletePhaseIdx !== null ||
        confirmDeleteZoneId ||
        confirmDeleteShowcaseId ||
        confirmDeleteFirestoreReview ||
        confirmRevokeAdmin) && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-[#23084E]">Confirm Removal</h3>
            <p className="text-xs text-[#4D3F68] leading-relaxed">
              {confirmDeleteTimeSlotKey &&
                'Remove this recurring clinic time slot from the schedule?'}
              {confirmDeleteServiceId && 'Remove this service specialty from the website?'}
              {confirmDeletePhaseIdx !== null &&
                'Remove this post-fracture rehabilitation phase?'}
              {confirmDeleteZoneId && 'Remove this body map hotspot from the anatomical guide?'}
              {confirmDeleteShowcaseId && 'Delete this showcase testimonial from CMS?'}
              {confirmDeleteFirestoreReview &&
                `Permanently delete review by ${confirmDeleteFirestoreReview.patientName}?`}
              {confirmRevokeAdmin &&
                `Revoke Google specialist admin access for ${confirmRevokeAdmin.name} (${confirmRevokeAdmin.email})?`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteTimeSlotKey(null);
                  setConfirmDeleteServiceId(null);
                  setConfirmDeletePhaseIdx(null);
                  setConfirmDeleteZoneId(null);
                  setConfirmDeleteShowcaseId(null);
                  setConfirmDeleteFirestoreReview(null);
                  setConfirmRevokeAdmin(null);
                }}
                className="px-4 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmDeleteTimeSlotKey) {
                    setDraft({
                      ...draft,
                      timeSlots: draft.timeSlots.filter(
                        (s) => s.slotKey !== confirmDeleteTimeSlotKey
                      ),
                    });
                    setConfirmDeleteTimeSlotKey(null);
                  } else if (confirmDeleteServiceId) {
                    setDraft({
                      ...draft,
                      services: draft.services.filter((s) => s.id !== confirmDeleteServiceId),
                    });
                    setConfirmDeleteServiceId(null);
                  } else if (confirmDeletePhaseIdx !== null) {
                    setDraft({
                      ...draft,
                      fracturePhases: draft.fracturePhases.filter(
                        (_, i) => i !== confirmDeletePhaseIdx
                      ),
                    });
                    setConfirmDeletePhaseIdx(null);
                  } else if (confirmDeleteZoneId) {
                    setDraft({
                      ...draft,
                      bodyZones: draft.bodyZones.filter((z) => z.id !== confirmDeleteZoneId),
                    });
                    setConfirmDeleteZoneId(null);
                  } else if (confirmDeleteShowcaseId) {
                    setDraft({
                      ...draft,
                      showcaseTestimonials: draft.showcaseTestimonials.filter(
                        (r) => r.id !== confirmDeleteShowcaseId
                      ),
                    });
                    setConfirmDeleteShowcaseId(null);
                  } else if (confirmDeleteFirestoreReview) {
                    void deleteTestimonial(confirmDeleteFirestoreReview.id);
                  } else if (confirmRevokeAdmin) {
                    void removeSpecialist(confirmRevokeAdmin.id);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
      <FeatureBroadcastModal
        broadcasts={cms.features.featureBroadcasts}
        portal="admin"
      />
    </div>
  );
}
