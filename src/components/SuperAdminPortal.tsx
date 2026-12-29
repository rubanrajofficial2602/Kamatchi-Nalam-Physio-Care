import React, { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  BellRing,
  Building2,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Crown,
  Database,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileJson,
  Globe,
  HardDrive,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  Palette,
  Plus,
  RefreshCw,
  ScrollText,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  ClinicCmsConfig,
  DEFAULT_CMS_CONFIG,
  FeatureUpdateBroadcast,
} from '../data/defaultCmsConfig';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  areClinicCmsConfigsEqual,
  canSyncWithFirestore,
  fetchAllClinicCloudData,
  fetchPublicClinicCmsFromCloud,
  FullCloudFetchResult,
  hydrateServerDeskStore,
  mergeClinicCmsPreferNewest,
  parseFullClinicBackupJson,
  pushMissingRecordsToCloud,
  readLocalCmsBackup,
  readLocalDeskBackup,
  saveClinicCmsToCloud,
  writeLocalCmsBackup,
  writeLocalDeskBackup,
} from '../lib/clinicFirestoreSync';
import type { DeskStoreSnapshot } from '../types/clinicDesk';
import {
  buildThemeCssVars,
  getActivePortalTheme,
  PortalThemeSettings,
} from '../lib/portalThemes';
import { FeatureBroadcastModal } from './FeatureBroadcastModal';
import { PortalFestivalLayer, PortalGreetingPill } from './PortalFestivalLayer';
import { SuperAdminThemesTab } from './SuperAdminThemesTab';
import { GoogleBusinessProfileManager } from './GoogleBusinessProfileManager';

interface SuperAdminPortalProps {
  cms: ClinicCmsConfig;
  onCmsUpdated: (cms: ClinicCmsConfig) => void;
  onSwitchPortal: (target: 'public' | 'clinic' | 'admin' | 'super-admin') => void;
}

type SuperTab =
  | 'overview'
  | 'broadcasts'
  | 'themes'
  | 'google_business'
  | 'user_controls'
  | 'clinic_controls'
  | 'sync'
  | 'explorer'
  | 'cms_json'
  | 'security';

interface AuthStatus {
  configured: boolean;
  envManaged: boolean;
  defaultUsernameHint: string;
}

interface OverviewPayload {
  runtime: {
    nodeVersion: string;
    platform: string;
    env: string;
    uptimeSec: number;
    rssMb: number;
    heapUsedMb: number;
    serverTime: string;
  };
  envStatus: {
    geminiApiKey: boolean;
    superAdminPassword: boolean;
    adminPassword: boolean;
    deskPasscode: boolean;
    sessionSecret: boolean;
  };
  firebase: {
    projectId: string;
    firestoreDatabaseId: string;
  } | null;
  storage: {
    cmsFileBytes: number;
    deskStoreBytes: number;
    cmsUpdatedAt: string;
  };
  serverCounts: Record<string, number>;
}

interface AuditEntry {
  id: string;
  ts: string;
  category: string;
  actor: string;
  action: string;
  detail: string;
}

const COLLECTION_META: { key: keyof DeskStoreSnapshot; label: string; firestoreCol: string }[] = [
  { key: 'patients', label: 'Patients', firestoreCol: 'clinicPatients' },
  { key: 'bookings', label: 'Desk Bookings', firestoreCol: 'deskBookings' },
  { key: 'slotBlocks', label: 'Slot Blocks', firestoreCol: 'clinicSlotBlocks' },
  { key: 'invoices', label: 'Invoices', firestoreCol: 'clinicInvoices' },
  { key: 'clinicalNotes', label: 'Clinical SOAP Notes', firestoreCol: 'clinicClinicalNotes' },
  { key: 'initialAssessments', label: 'Initial Assessments', firestoreCol: 'clinicAssessments' },
  { key: 'claimBills', label: 'Claim Bills', firestoreCol: 'clinicClaimBills' },
  { key: 'expenses', label: 'Expenses', firestoreCol: 'clinicExpenses' },
  { key: 'incomes', label: 'Incomes', firestoreCol: 'clinicIncomes' },
  { key: 'inventory', label: 'Inventory', firestoreCol: 'clinicInventory' },
];

export const SuperAdminPortal: React.FC<SuperAdminPortalProps> = ({
  cms,
  onCmsUpdated,
  onSwitchPortal,
}) => {
  const { isAdmin, signInWithGoogle, authReady } = useFirebase();
  const [token, setToken] = useState('');
  const [currentUser, setCurrentUser] = useState('');
  const [envManaged, setEnvManaged] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [username, setUsername] = useState('Super Admin');
  const [password, setPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<SuperTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [overviewBusy, setOverviewBusy] = useState(false);
  const [cloudData, setCloudData] = useState<FullCloudFetchResult | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [cloudLatencyMs, setCloudLatencyMs] = useState<number | null>(null);
  const [aiPing, setAiPing] = useState<{ ok: boolean; msg: string } | null>(null);
  const [aiPingBusy, setAiPingBusy] = useState(false);
  const [checks, setChecks] = useState<{ name: string; ok: boolean; detail: string }[] | null>(null);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditFilter, setAuditFilter] = useState('all');

  // Broadcast Editor
  const [editingBroadcastId, setEditingBroadcastId] = useState<string | null>(null);
  const [bcTitle, setBcTitle] = useState('');
  const [bcVersion, setBcVersion] = useState('v2.5');
  const [bcMessage, setBcMessage] = useState('');
  const [bcHighlightsText, setBcHighlightsText] = useState('');
  const [bcAudience, setBcAudience] = useState<'all' | 'public' | 'clinic' | 'admin'>('all');
  const [bcSeverity, setBcSeverity] = useState<'feature' | 'important' | 'maintenance'>('feature');
  const [bcCtaLabel, setBcCtaLabel] = useState('Explore Now');
  const [bcCtaUrl, setBcCtaUrl] = useState('#booking');
  const [bcEnabled, setBcEnabled] = useState(true);
  const [bcRequireAck, setBcRequireAck] = useState(true);
  const [bcBusy, setBcBusy] = useState(false);
  const [previewBroadcast, setPreviewBroadcast] = useState<FeatureUpdateBroadcast | null>(null);

  // Unified User + Clinic Controls
  const [featuresDraft, setFeaturesDraft] = useState<ClinicCmsConfig['features']>(cms.features);
  const [deskDraft, setDeskDraft] = useState<ClinicCmsConfig['deskPortal']>(cms.deskPortal);
  const [controlsBusy, setControlsBusy] = useState(false);
  const [themesBusy, setThemesBusy] = useState(false);

  // Explorer & Raw JSON
  const [explorerCol, setExplorerCol] = useState('patients');
  const [explorerQuery, setExplorerQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [rawJson, setRawJson] = useState(() => JSON.stringify(cms, null, 2));
  const [rawJsonError, setRawJsonError] = useState<string | null>(null);
  const [rawJsonBusy, setRawJsonBusy] = useState(false);

  // Credential Rotation
  const [curPwd, setCurPwd] = useState('');
  const [newUser, setNewUser] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [credBusy, setCredBusy] = useState(false);

  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const googleConnected = canSyncWithFirestore(isAdmin);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    setFeaturesDraft({
      ...DEFAULT_CMS_CONFIG.features,
      ...cms.features,
      enabledLanguages: {
        ...DEFAULT_CMS_CONFIG.features.enabledLanguages,
        ...cms.features.enabledLanguages,
      },
    });
    setDeskDraft({
      ...DEFAULT_CMS_CONFIG.deskPortal,
      ...cms.deskPortal,
      features: {
        ...DEFAULT_CMS_CONFIG.deskPortal.features,
        ...(cms.deskPortal?.features || {}),
      },
    });
    setRawJson(JSON.stringify(cms, null, 2));
  }, [cms]);

  useEffect(() => {
    let active = true;
    fetch('/api/superadmin/auth-status')
      .then((res) => res.json() as Promise<AuthStatus>)
      .then((data) => {
        if (!active) return;
        setAuthStatus(data);
        setEnvManaged(Boolean(data.envManaged));
        setUsername(data.defaultUsernameHint || 'Super Admin');
      })
      .catch(() => {
        if (active) setAuthError('Unable to reach Super Admin auth server.');
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchOverview = useCallback(async (tok: string) => {
    setOverviewBusy(true);
    try {
      const res = await fetch('/api/superadmin/overview', {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (res.status === 401) {
        setToken('');
        return;
      }
      if (res.ok) setOverview((await res.json()) as OverviewPayload);
    } finally {
      setOverviewBusy(false);
    }
  }, []);

  const fetchAudit = useCallback(async (tok: string) => {
    try {
      const res = await fetch('/api/superadmin/audit-log', {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { entries?: AuditEntry[] };
      if (Array.isArray(data.entries)) setAuditEntries(data.entries);
    } catch {
      // ignore
    }
  }, []);

  const refreshCloud = useCallback(async () => {
    setCloudBusy(true);
    const start = Date.now();
    try {
      if (canSyncWithFirestore(isAdmin)) {
        const [full] = await Promise.all([
          fetchAllClinicCloudData(),
          fetchPublicClinicCmsFromCloud(),
        ]);
        setCloudData(full);
        setCloudLatencyMs(Date.now() - start);
      } else {
        await fetchPublicClinicCmsFromCloud();
        setCloudLatencyMs(Date.now() - start);
        setCloudData(null);
      }
    } catch {
      setCloudData(null);
    } finally {
      setCloudBusy(false);
    }
  }, [isAdmin]);

  const hydrateServerCmsFromBestSource = useCallback(
    async (tok: string): Promise<ClinicCmsConfig> => {
      const [cloudCms, serverRes] = await Promise.all([
        fetchPublicClinicCmsFromCloud().catch(() => null),
        fetch('/api/clinic-content').catch(() => null),
      ]);
      const serverCms =
        serverRes && serverRes.ok ? ((await serverRes.json()) as ClinicCmsConfig) : null;
      const localCms = readLocalCmsBackup();
      const bestCms = mergeClinicCmsPreferNewest(cms, localCms, serverCms, cloudCms);
      if (!areClinicCmsConfigsEqual(cms, bestCms)) {
        onCmsUpdated(bestCms);
        writeLocalCmsBackup(bestCms);
      }
      const bestTs = Date.parse(bestCms.updatedAt || '') || 0;
      const serverTs = Date.parse(serverCms?.updatedAt || '') || 0;
      if (tok && bestTs > serverTs) {
        await fetch('/api/superadmin/clinic-content', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tok}`,
          },
          body: JSON.stringify(bestCms),
        }).catch(() => undefined);
      }
      return bestCms;
    },
    [cms, onCmsUpdated]
  );

  useEffect(() => {
    if (!token) return;
    void (async () => {
      await hydrateServerCmsFromBestSource(token);
      void fetchOverview(token);
      void fetchAudit(token);
      if (authReady) void refreshCloud();
    })();
  }, [token, authReady, fetchOverview, fetchAudit, refreshCloud, hydrateServerCmsFromBestSource]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoginBusy(true);
    try {
      const isBootstrap = authStatus && !authStatus.configured;
      const res = await fetch(isBootstrap ? '/api/superadmin/bootstrap' : '/api/superadmin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await res.json()) as {
        token?: string;
        username?: string;
        envManaged?: boolean;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setToken(data.token);
      setCurrentUser(data.username || username.trim());
      setEnvManaged(Boolean(data.envManaged));
      setPassword('');
      setAuthStatus((prev) => ({
        configured: true,
        envManaged: Boolean(data.envManaged),
        defaultUsernameHint: data.username || prev?.defaultUsernameHint || 'Super Admin',
      }));
    } catch {
      setAuthError('Network error connecting to Super Admin portal.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setGoogleBusy(true);
    try {
      const fbUser = await signInWithGoogle();
      if (!fbUser) {
        setAuthError('Google sign-in was cancelled.');
        return;
      }
      const idToken = await fbUser.getIdToken();
      const res = await fetch('/api/superadmin/google-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const data = (await res.json()) as {
        token?: string;
        username?: string;
        email?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Google account is not authorized.');
        return;
      }
      setToken(data.token);
      setCurrentUser(data.email || data.username || 'Super Admin');
      notify('ok', 'Signed in with Google & connected live Cloud Firestore sync!');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const syncCmsToCloudIfConnected = async (nextCms: ClinicCmsConfig, saveDeskToo = true) => {
    onCmsUpdated(nextCms);
    writeLocalCmsBackup(nextCms);
    if (canSyncWithFirestore(isAdmin)) {
      await saveClinicCmsToCloud(nextCms, saveDeskToo);
      return true;
    }
    return false;
  };

  const resetBroadcastForm = () => {
    setEditingBroadcastId(null);
    setBcTitle('');
    setBcVersion('v2.5');
    setBcMessage('');
    setBcHighlightsText('');
    setBcAudience('all');
    setBcSeverity('feature');
    setBcCtaLabel('Explore Now');
    setBcCtaUrl('#booking');
    setBcEnabled(true);
    setBcRequireAck(true);
  };

  const loadBroadcastToEdit = (b: FeatureUpdateBroadcast) => {
    setEditingBroadcastId(b.id);
    setBcTitle(b.title);
    setBcVersion(b.version);
    setBcMessage(b.message);
    setBcHighlightsText((b.highlights || []).join('\n'));
    setBcAudience(b.audience);
    setBcSeverity(b.severity);
    setBcCtaLabel(b.ctaLabel || '');
    setBcCtaUrl(b.ctaUrl || '');
    setBcEnabled(b.enabled);
    setBcRequireAck(b.requireAcknowledge);
  };

  const handleSaveBroadcast = async (e: FormEvent) => {
    e.preventDefault();
    if (!bcTitle.trim() || !bcMessage.trim()) {
      notify('err', 'Please enter a notification title and message.');
      return;
    }
    setBcBusy(true);
    try {
      const baseCms = await hydrateServerCmsFromBestSource(token);
      const payload = {
        title: bcTitle.trim(),
        version: bcVersion.trim() || 'v2.5',
        message: bcMessage.trim(),
        highlights: bcHighlightsText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean),
        audience: bcAudience,
        severity: bcSeverity,
        ctaLabel: bcCtaLabel.trim(),
        ctaUrl: bcCtaUrl.trim(),
        enabled: bcEnabled,
        requireAcknowledge: bcRequireAck,
      };
      const url = editingBroadcastId
        ? `/api/superadmin/feature-broadcasts/${encodeURIComponent(editingBroadcastId)}`
        : '/api/superadmin/feature-broadcasts';
      const res = await fetch(url, {
        method: editingBroadcastId ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { cms?: ClinicCmsConfig; error?: string };
      if (!res.ok || !data.cms) throw new Error(data.error || 'Could not save notification.');
      const safeMergedCms: ClinicCmsConfig = {
        ...baseCms,
        features: {
          ...baseCms.features,
          featureBroadcasts: data.cms.features.featureBroadcasts || [],
        },
        updatedAt: data.cms.updatedAt || new Date().toISOString(),
      };
      const synced = await syncCmsToCloudIfConnected(safeMergedCms, false);
      notify(
        synced ? 'ok' : 'err',
        synced
          ? 'Big feature popup saved & pushed live to Cloud Firestore!'
          : 'Saved locally only. Connect Google to push popup live to all devices & Publish.'
      );
      resetBroadcastForm();
      void fetchOverview(token);
      void fetchAudit(token);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed saving feature popup.');
    } finally {
      setBcBusy(false);
    }
  };

  const handleToggleBroadcast = async (b: FeatureUpdateBroadcast) => {
    try {
      const baseCms = await hydrateServerCmsFromBestSource(token);
      const res = await fetch(`/api/superadmin/feature-broadcasts/${encodeURIComponent(b.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ enabled: !b.enabled }),
      });
      const data = (await res.json()) as { cms?: ClinicCmsConfig };
      if (!res.ok || !data.cms) return;
      const safeMergedCms: ClinicCmsConfig = {
        ...baseCms,
        features: {
          ...baseCms.features,
          featureBroadcasts: data.cms.features.featureBroadcasts || [],
        },
        updatedAt: data.cms.updatedAt || new Date().toISOString(),
      };
      const synced = await syncCmsToCloudIfConnected(safeMergedCms, false);
      notify(synced ? 'ok' : 'err', synced ? `Popup ${!b.enabled ? 'activated' : 'paused'} & synced.` : 'Updated locally only.');
      void fetchAudit(token);
    } catch {
      notify('err', 'Could not toggle notification.');
    }
  };

  const handleDeleteBroadcast = async (id: string) => {
    try {
      const baseCms = await hydrateServerCmsFromBestSource(token);
      const res = await fetch(`/api/superadmin/feature-broadcasts/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { cms?: ClinicCmsConfig };
      if (!res.ok || !data.cms) return;
      const safeMergedCms: ClinicCmsConfig = {
        ...baseCms,
        features: {
          ...baseCms.features,
          featureBroadcasts: data.cms.features.featureBroadcasts || [],
        },
        updatedAt: data.cms.updatedAt || new Date().toISOString(),
      };
      await syncCmsToCloudIfConnected(safeMergedCms, false);
      notify('ok', 'Feature popup removed.');
      void fetchOverview(token);
      void fetchAudit(token);
    } catch {
      notify('err', 'Could not delete notification.');
    }
  };

  const handleSaveAllControls = async () => {
    setControlsBusy(true);
    try {
      const baseCms = await hydrateServerCmsFromBestSource(token);
      const res = await fetch('/api/superadmin/site-controls', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ features: featuresDraft, deskPortal: deskDraft }),
      });
      const data = (await res.json()) as ClinicCmsConfig & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not save controls.');
      const safeMergedCms: ClinicCmsConfig = {
        ...baseCms,
        features: {
          ...baseCms.features,
          ...data.features,
          featureBroadcasts: baseCms.features.featureBroadcasts,
          nalamCourses: baseCms.features.nalamCourses,
          deletedNalamCourseIds: baseCms.features.deletedNalamCourseIds,
          googleBusinessProfile: baseCms.features.googleBusinessProfile,
          whatsappBillReview: baseCms.features.whatsappBillReview,
        },
        deskPortal: data.deskPortal || baseCms.deskPortal,
        updatedAt: data.updatedAt || new Date().toISOString(),
      };
      const synced = await syncCmsToCloudIfConnected(safeMergedCms, true);
      notify(
        synced ? 'ok' : 'err',
        synced
          ? 'All User, Clinic & Admin controls saved & synced to Cloud Firestore!'
          : 'Controls saved locally only. Connect Google to persist across Publish.'
      );
      void fetchAudit(token);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setControlsBusy(false);
    }
  };

  const {
    theme: activePortalTheme,
    showDecorations: showPortalDecorations,
    isDefault: isDefaultPortalTheme,
  } = getActivePortalTheme(cms.features);
  const portalThemeStyle = isDefaultPortalTheme
    ? undefined
    : (buildThemeCssVars(activePortalTheme) as React.CSSProperties);

  const handleSaveThemeSettings = async (
    next: PortalThemeSettings,
    toastMessage: string
  ) => {
    setThemesBusy(true);
    try {
      const baseCms = await hydrateServerCmsFromBestSource(token);
      const res = await fetch('/api/superadmin/portal-themes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(next),
      });
      const data = (await res.json()) as ClinicCmsConfig & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not update festival theme.');
      const safeMergedCms: ClinicCmsConfig = {
        ...baseCms,
        features: {
          ...baseCms.features,
          portalThemeSettings: data.features.portalThemeSettings,
          portalChristmasTheme: data.features.portalChristmasTheme,
        },
        updatedAt: data.updatedAt || new Date().toISOString(),
      };
      await syncCmsToCloudIfConnected(safeMergedCms, false);
      notify('ok', toastMessage);
      void fetchAudit(token);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Theme update failed.');
    } finally {
      setThemesBusy(false);
    }
  };

  const handlePushLocalToCloud = async () => {
    if (!canSyncWithFirestore(isAdmin)) {
      notify('err', 'Connect your authorized Google account first to write to Cloud Firestore.');
      return;
    }
    setSyncBusy(true);
    try {
      const localBackup = readLocalDeskBackup();
      const srvRes = await fetch('/api/superadmin/backup', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const srvBundle = srvRes.ok
        ? ((await srvRes.json()) as { deskSnapshot?: DeskStoreSnapshot })
        : null;
      const sourceSnap = srvBundle?.deskSnapshot || localBackup;
      let pushed = 0;
      if (sourceSnap) {
        const cloudExisting = (await fetchAllClinicCloudData()).snapshot;
        pushed = await pushMissingRecordsToCloud(sourceSnap, cloudExisting);
      }
      await saveClinicCmsToCloud(cms, true);
      await refreshCloud();
      await fetchOverview(token);
      void fetchAudit(token);
      notify('ok', `Cloud sync complete! Pushed ${pushed} record(s) + all CMS & popup settings.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Cloud push failed.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePullCloudToLocal = async () => {
    if (!canSyncWithFirestore(isAdmin)) {
      notify('err', 'Connect your authorized Google account first.');
      return;
    }
    setSyncBusy(true);
    try {
      const [full, cloudCms] = await Promise.all([
        fetchAllClinicCloudData(),
        fetchPublicClinicCmsFromCloud(),
      ]);
      writeLocalDeskBackup(full.snapshot);
      await hydrateServerDeskStore(token, full.snapshot);
      if (cloudCms) {
        const nextCms = { ...cms, ...cloudCms };
        onCmsUpdated(nextCms);
        writeLocalCmsBackup(nextCms);
      }
      setCloudData(full);
      await fetchOverview(token);
      void fetchAudit(token);
      notify('ok', `Pulled ${full.snapshot.patients.length} patient(s) & latest popups from Cloud.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Cloud pull failed.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleDownloadBackup = async () => {
    try {
      const res = await fetch('/api/superadmin/backup', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Backup failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kamatchi-nalam-superadmin-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      void fetchAudit(token);
      notify('ok', 'Full backup JSON downloaded.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handleRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSyncBusy(true);
    try {
      const parsed = parseFullClinicBackupJson(await file.text());
      const res = await fetch('/api/superadmin/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ cms: parsed.cms || undefined, deskSnapshot: parsed.deskSnapshot }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        cms?: ClinicCmsConfig;
        deskSnapshot?: DeskStoreSnapshot;
        error?: string;
      };
      if (!res.ok || !data.ok) throw new Error(data.error || 'Restore failed.');
      if (data.deskSnapshot) writeLocalDeskBackup(data.deskSnapshot);
      if (data.cms) {
        await syncCmsToCloudIfConnected(data.cms, true);
      }
      if (canSyncWithFirestore(isAdmin) && data.deskSnapshot) {
        const existing = (await fetchAllClinicCloudData()).snapshot;
        await pushMissingRecordsToCloud(data.deskSnapshot, existing);
        await refreshCloud();
        notify('ok', 'Backup restored & permanently synced to Cloud Firestore!');
      } else {
        notify('err', 'Restored locally only. Connect Google & click Push Local → Cloud.');
      }
      await fetchOverview(token);
      void fetchAudit(token);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Invalid backup file.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleSaveRawJson = async () => {
    setRawJsonError(null);
    let parsed: ClinicCmsConfig;
    try {
      parsed = JSON.parse(rawJson) as ClinicCmsConfig;
      if (!parsed || !parsed.clinicProfile) throw new Error('JSON must contain clinicProfile.');
    } catch (err) {
      setRawJsonError(err instanceof Error ? err.message : 'Invalid JSON syntax.');
      return;
    }
    setRawJsonBusy(true);
    try {
      const res = await fetch('/api/superadmin/clinic-content', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(parsed),
      });
      const data = (await res.json()) as ClinicCmsConfig & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Save failed.');
      const synced = await syncCmsToCloudIfConnected(data, true);
      notify(synced ? 'ok' : 'err', synced ? 'CMS JSON saved & synced to Cloud!' : 'Saved locally only.');
      void fetchAudit(token);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setRawJsonBusy(false);
    }
  };

  const explorerRecords = useMemo(() => {
    const src = cloudData
      ? explorerCol === 'appointments'
        ? cloudData.appointments
        : (cloudData.snapshot[explorerCol as keyof DeskStoreSnapshot] as unknown[]) || []
      : [];
    const q = explorerQuery.trim().toLowerCase();
    return q ? src.filter((x) => JSON.stringify(x).toLowerCase().includes(q)).slice(0, 50) : src.slice(0, 50);
  }, [cloudData, explorerCol, explorerQuery]);

  const filteredAudit = useMemo(
    () => (auditFilter === 'all' ? auditEntries : auditEntries.filter((e) => e.category === auditFilter)),
    [auditEntries, auditFilter]
  );

  const broadcastsList = cms.features.featureBroadcasts || [];

  const navItems: {
    id: SuperTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'overview', label: 'Command Overview', icon: Activity },
    {
      id: 'broadcasts',
      label: 'Feature Popups & Alerts',
      icon: BellRing,
      badge: broadcastsList.filter((b) => b.enabled).length || undefined,
    },
    { id: 'themes', label: 'Themes & Festivals', icon: Palette },
    { id: 'google_business', label: 'Google Business Profile', icon: MapPin },
    { id: 'user_controls', label: 'User Website Controls', icon: Globe },
    { id: 'clinic_controls', label: 'Clinic & Admin Controls', icon: Building2 },
    { id: 'sync', label: 'Publish & Cloud Sync', icon: Cloud },
    { id: 'explorer', label: 'Master Data Explorer', icon: Database },
    { id: 'cms_json', label: 'Raw CMS JSON', icon: FileJson },
    { id: 'security', label: 'Security & Audit Log', icon: ScrollText },
  ];

  // LOGIN GATE
  if (!token) {
    return (
      <div
        style={portalThemeStyle}
        className={`min-h-screen bg-gradient-to-br from-[#0F0724] via-[#1A0D3B] to-[#0B061A] text-white flex items-center justify-center p-4 ${
          !isDefaultPortalTheme ? 'portal-theme-active-dark' : ''
        }`}
      >
        <PortalFestivalLayer
          theme={activePortalTheme}
          showDecorations={showPortalDecorations}
          variant="dark"
        />
        <div
          className={`relative z-10 w-full max-w-md rounded-3xl bg-[#160D2E]/95 border border-amber-300/20 shadow-2xl overflow-hidden ${
            !isDefaultPortalTheme ? 'portal-theme-active-dark-card' : ''
          }`}
        >
          <div
            className={`px-7 py-6 bg-gradient-to-r from-[#23084E] via-[#4C1D95] to-[#6D28D9] border-b border-white/10 ${
              !isDefaultPortalTheme ? 'portal-theme-active-banner' : ''
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-400/20 border border-amber-300/40 flex items-center justify-center text-amber-300">
                <Crown className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-amber-300">
                  Master Governance Console
                </p>
                <h1 className="text-xl font-extrabold tracking-tight">Super Admin Portal</h1>
              </div>
            </div>
            <p className="text-xs text-purple-100/85 mt-3 leading-relaxed">
              Full control over the User Website, Clinic Portal, Admin Portal, Feature Update Big Popup Banners, and Cloud Sync Publish Protection.
            </p>
          </div>

          <div className="p-6 space-y-5">
            {authLoading ? (
              <div className="py-8 flex flex-col items-center gap-2 text-xs text-purple-200">
                <Loader2 className="w-5 h-5 animate-spin text-amber-300" />
                Checking Super Admin security...
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={googleBusy}
                  className="w-full py-3 rounded-xl bg-white hover:bg-purple-50 text-[#23084E] font-extrabold text-xs flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
                >
                  {googleBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4 text-[#5B21B6]" />}
                  Sign In with Authorized Google Account
                </button>

                <div className="flex items-center gap-3 text-[10px] uppercase tracking-wider text-purple-300/70">
                  <div className="h-px flex-1 bg-white/10" />
                  <span>
                    {authStatus && !authStatus.configured
                      ? 'Or First-Run Super Admin Setup'
                      : 'Or Super Admin Password'}
                  </span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>

                {authStatus && !authStatus.configured && (
                  <div className="rounded-xl bg-amber-500/15 border border-amber-300/35 px-3.5 py-2.5 text-[11px] text-amber-100 leading-relaxed">
                    Claim your <strong>Super Admin</strong> password below (stored securely with server-side hashing) or set <code className="font-mono">SUPER_ADMIN_PASSWORD</code> in <strong>Settings → Secrets</strong>.
                  </div>
                )}

                <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-purple-200 mb-1">
                      Username
                    </label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0E0720] border border-white/15 text-xs text-white focus:outline-none focus:border-amber-300"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-purple-200 mb-1">
                      {authStatus && !authStatus.configured ? 'Create Password (min 8 chars)' : 'Password'}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={authStatus && !authStatus.configured ? 8 : 1}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0E0720] border border-white/15 text-xs text-white focus:outline-none focus:border-amber-300"
                    />
                  </div>
                  {authError && (
                    <div className="rounded-xl bg-rose-500/20 border border-rose-400/35 px-3 py-2 text-xs text-rose-100">
                      {authError}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={loginBusy}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-[#1F0B42] font-extrabold text-xs flex items-center justify-center gap-2 shadow-md"
                  >
                    {loginBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                    {authStatus && !authStatus.configured
                      ? 'Set Password & Enter Super Admin'
                      : 'Sign In to Super Admin'}
                  </button>
                </form>

                <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-purple-200/80">
                  <button type="button" onClick={() => onSwitchPortal('public')} className="hover:text-white">
                    ← Website
                  </button>
                  <div className="flex gap-3">
                    <button type="button" onClick={() => onSwitchPortal('clinic')} className="hover:text-amber-300">
                      Clinic Portal
                    </button>
                    <button type="button" onClick={() => onSwitchPortal('admin')} className="hover:text-amber-300">
                      Admin Portal
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={portalThemeStyle}
      className={`min-h-screen bg-[#0F0824] text-slate-100 flex ${
        !isDefaultPortalTheme ? 'portal-theme-active-dark' : ''
      }`}
    >
      <PortalFestivalLayer
        theme={activePortalTheme}
        showDecorations={showPortalDecorations}
        variant="dark"
      />
      {/* Live Preview Modal */}
      <FeatureBroadcastModal
        previewBroadcast={previewBroadcast}
        portal="public"
        onClosePreview={() => setPreviewBroadcast(null)}
      />

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl px-4 py-3 shadow-2xl border text-xs font-semibold flex items-center gap-2 ${
            toast.type === 'ok'
              ? 'bg-emerald-950/95 border-emerald-400/40 text-emerald-100'
              : 'bg-rose-950/95 border-rose-400/40 text-rose-100'
          }`}
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Sidebar */}
      <aside className="hidden lg:flex w-68 shrink-0 flex-col bg-[#140B30] border-r border-white/10">
        <div className="p-5 border-b border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-300/40 flex items-center justify-center text-amber-300">
            <Crown className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-white truncate">Super Admin</p>
            <p className="text-[10px] font-mono text-amber-300 truncate">{currentUser}</p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                  active
                    ? 'bg-gradient-to-r from-[#5B21B6]/50 to-amber-500/20 text-white border border-amber-300/35'
                    : 'text-purple-200/75 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 ${active ? 'text-amber-300' : ''}`} />
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-400 text-[#1F0B42] text-[10px] font-extrabold">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2">
          <div className="grid grid-cols-3 gap-1">
            {(['public', 'clinic', 'admin'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onSwitchPortal(t)}
                className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[10px] font-bold text-purple-100 capitalize"
              >
                {t}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setToken('');
              setOverview(null);
            }}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/25 text-rose-200 text-xs font-bold"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-[#140B30]/95 backdrop-blur border-b border-white/10 px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 rounded-lg bg-white/10 text-white"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                Kamatchi Nalam · All-Portal Control
              </p>
              <h1 className="text-sm sm:text-base font-extrabold text-white truncate">
                {navItems.find((n) => n.id === activeTab)?.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PortalGreetingPill theme={activePortalTheme} variant="dark" />
            <button
              type="button"
              onClick={() => setActiveTab('themes')}
              title="Open Themes & Festivals manager for Super Admin, Admin & Clinic portals"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-[11px] font-bold text-amber-200 transition"
            >
              <Palette className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {activePortalTheme.badgeEmoji} {isDefaultPortalTheme ? 'Themes' : activePortalTheme.name}
              </span>
            </button>
            {googleConnected ? (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-bold text-emerald-300">
                <Cloud className="w-3.5 h-3.5" />
                Cloud Synced
              </span>
            ) : (
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-[11px] font-bold text-amber-200"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Connect Google for Cloud
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void fetchOverview(token);
                void refreshCloud();
                void fetchAudit(token);
              }}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white"
              aria-label="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${overviewBusy || cloudBusy ? 'animate-spin text-amber-300' : ''}`} />
            </button>
          </div>
        </header>

        {mobileMenuOpen && (
          <div className="lg:hidden bg-[#140B30] border-b border-white/10 p-3 grid grid-cols-2 gap-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold ${
                    activeTab === item.id ? 'bg-amber-400/20 text-white border border-amber-300/35' : 'bg-white/5 text-purple-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl bg-[#180E38] border border-white/10 p-4">
                  <p className="text-[11px] font-bold text-purple-300">Total Patients</p>
                  <p className="text-2xl font-extrabold font-mono text-white mt-1">
                    {cloudData?.snapshot.patients.length ?? overview?.serverCounts.patients ?? 0}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#180E38] border border-white/10 p-4">
                  <p className="text-[11px] font-bold text-purple-300">Total Revenue Collected</p>
                  <p className="text-2xl font-extrabold font-mono text-emerald-300 mt-1">
                    ₹{(overview?.serverCounts.totalRevenue ?? 0).toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#180E38] border border-white/10 p-4">
                  <p className="text-[11px] font-bold text-purple-300">Active Feature Popups</p>
                  <p className="text-2xl font-extrabold font-mono text-amber-300 mt-1">
                    {broadcastsList.filter((b) => b.enabled).length}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#180E38] border border-white/10 p-4">
                  <p className="text-[11px] font-bold text-purple-300">Firestore Latency</p>
                  <p className="text-2xl font-extrabold font-mono text-cyan-300 mt-1">
                    {cloudLatencyMs !== null ? `${cloudLatencyMs} ms` : '—'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-2xl bg-[#180E38] border border-white/10 p-5 space-y-3">
                  <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    Quick Portal Access &amp; Diagnostics
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {(['public', 'clinic', 'admin'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => onSwitchPortal(t)}
                        className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold capitalize inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-amber-300" />
                        Open {t} Portal
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      disabled={aiPingBusy}
                      onClick={async () => {
                        setAiPingBusy(true);
                        try {
                          const res = await fetch('/api/superadmin/diagnostics/ai-ping', {
                            method: 'POST',
                            headers: { Authorization: `Bearer ${token}` },
                          });
                          const d = (await res.json()) as { ok?: boolean; latencyMs?: number; error?: string };
                          setAiPing({ ok: Boolean(d.ok), msg: d.ok ? `Gemini AI responded in ${d.latencyMs}ms` : d.error || 'AI check failed' });
                        } finally {
                          setAiPingBusy(false);
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#6D28D9] text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      {aiPingBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      Test Gemini AI
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await fetch('/api/superadmin/cache-health', {
                          method: 'POST',
                          headers: { Authorization: `Bearer ${token}` },
                        });
                        const d = (await res.json()) as { checks?: { name: string; ok: boolean; detail: string }[] };
                        if (d.checks) setChecks(d.checks);
                      }}
                      className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <HardDrive className="w-3.5 h-3.5" />
                      Run Storage Check
                    </button>
                  </div>
                  {aiPing && (
                    <div className={`rounded-xl px-3 py-2 text-xs ${aiPing.ok ? 'bg-emerald-500/15 text-emerald-200' : 'bg-rose-500/15 text-rose-200'}`}>
                      {aiPing.msg}
                    </div>
                  )}
                  {checks && (
                    <div className="space-y-1.5">
                      {checks.map((c) => (
                        <div key={c.name} className="flex justify-between px-3 py-1.5 rounded-lg bg-[#0F0824] text-xs">
                          <span>{c.name}</span>
                          <span className={c.ok ? 'text-emerald-300' : 'text-rose-300'}>{c.detail}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-[#180E38] border border-white/10 p-5 space-y-2.5">
                  <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-amber-300" />
                    Security &amp; Environment Status
                  </h2>
                  {[
                    { label: 'GEMINI_API_KEY (AI Assistant & Chatbot)', ok: overview?.envStatus.geminiApiKey },
                    { label: 'SUPER_ADMIN_PASSWORD (Env Secret)', ok: overview?.envStatus.superAdminPassword },
                    { label: 'ADMIN_PASSWORD (Env Secret)', ok: overview?.envStatus.adminPassword },
                    { label: 'DESK_PASSCODE (Env Secret)', ok: overview?.envStatus.deskPasscode },
                    { label: 'Google Cloud Firestore Owner Session', ok: googleConnected },
                  ].map((r) => (
                    <div key={r.label} className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#0F0824] border border-white/5 text-xs">
                      <span className="text-purple-100">{r.label}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${r.ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>
                        {r.ok ? 'Active' : 'Unset / Optional'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* FEATURE UPDATE POPUPS & BIG NOTIFICATIONS */}
          {activeTab === 'broadcasts' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={(e) => void handleSaveBroadcast(e)}
                className="lg:col-span-5 rounded-2xl bg-[#180E38] border border-white/10 p-5 space-y-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                    <BellRing className="w-4 h-4 text-amber-300" />
                    {editingBroadcastId ? 'Edit Feature Popup' : 'Push New Feature Popup'}
                  </h2>
                </div>

                <div className="rounded-xl bg-[#0F0824] border border-white/10 p-2.5 space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Ready-to-Publish Templates
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        resetBroadcastForm();
                        setBcTitle('New Clinic Upgrades: AI Chatbot, Notifications & Existing Patients!');
                        setBcVersion('v2.6');
                        setBcMessage(
                          'We have introduced three major upgrades across the clinic portal and website to make patient care, follow-ups, and daily desk management faster and smarter across every device.'
                        );
                        setBcHighlightsText(
                          '24×7 AI Chatbot & Clinic AI Copilot — Instant patient help (English, Tamil & Hindi) plus smart AI auto-fill for assessments, SOAP notes, and claims\nLive Notifications & Alerts — Header bell icon & dedicated Notifications center for follow-ups, pending balances, appointments, and WhatsApp reminders\nNew Existing Patients Menu — Separate Patient Registration & Existing Patients directory with full visit history, instant search, and one-click profile access\nCloud-Synced Across Every Device — All patients, notes, bills, and settings stay safely synced'
                        );
                        setBcAudience('all');
                        setBcSeverity('feature');
                        setBcCtaLabel('Open Clinic Portal');
                        setBcCtaUrl('/clinic');
                        setBcEnabled(true);
                        setBcRequireAck(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/30 text-[11px] font-bold text-amber-200 transition"
                    >
                      All 3 Features (Bundle)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetBroadcastForm();
                        setBcTitle('Meet Our 24×7 AI Support Chatbot & Clinic AI Copilot');
                        setBcVersion('v2.6');
                        setBcMessage(
                          'Patients can now get instant 24×7 answers about clinic timings, services, location, and booking in English, Tamil, and Hindi—while clinic staff save time with built-in AI assistance.'
                        );
                        setBcHighlightsText(
                          '24×7 AI Chatbot on the home screen for instant clinic timings & treatment info\nMultilingual support in English, தமிழ் (Tamil) & हिन्दी (Hindi)\nAI Smart Fill for Initial Assessments, Clinical Notes & ROM, and Insurance Claim Bills\nDedicated AI Copilot tab inside the Clinic Portal for quick clinical drafting'
                        );
                        setBcAudience('all');
                        setBcSeverity('feature');
                        setBcCtaLabel('Try AI Assistant');
                        setBcCtaUrl('#booking');
                        setBcEnabled(true);
                        setBcRequireAck(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-300/25 text-[11px] font-bold text-violet-200 transition"
                    >
                      AI Chatbot
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetBroadcastForm();
                        setBcTitle('New Live Notifications & Alerts Center Added');
                        setBcVersion('v2.6');
                        setBcMessage(
                          'Stay on top of every appointment, patient follow-up, and pending payment with our new real-time Notification Center and header alert bell inside the Clinic Portal.'
                        );
                        setBcHighlightsText(
                          'Live header bell icon with unread alert counts\nDedicated Notifications & Alerts menu to track daily clinic tasks\nInstant alerts for upcoming bookings, pending dues, and follow-up visits\nOne-click WhatsApp reminders and read/unread tracking'
                        );
                        setBcAudience('clinic');
                        setBcSeverity('important');
                        setBcCtaLabel('Go to Clinic Portal');
                        setBcCtaUrl('/clinic');
                        setBcEnabled(true);
                        setBcRequireAck(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-300/25 text-[11px] font-bold text-emerald-200 transition"
                    >
                      Notifications
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetBroadcastForm();
                        setBcTitle('New Existing Patients Menu Now Live in Clinic Portal');
                        setBcVersion('v2.6');
                        setBcMessage(
                          'Patient registration and returning patient records are now cleanly separated into two dedicated menus so your front desk can register new patients faster and look up existing records effortlessly.'
                        );
                        setBcHighlightsText(
                          'Separate Patient Registration menu for clean new-patient onboarding\nDedicated Existing Patients menu showing all registered patient details in one view\nFast search, visit history preview, and full treatment profile access\nSeamless sync across computers, tablets, and mobile devices'
                        );
                        setBcAudience('clinic');
                        setBcSeverity('feature');
                        setBcCtaLabel('Open Clinic Portal');
                        setBcCtaUrl('/clinic');
                        setBcEnabled(true);
                        setBcRequireAck(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-300/25 text-[11px] font-bold text-sky-200 transition"
                    >
                      Existing Patients
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetBroadcastForm();
                        setBcTitle('New Final Summary & Clearance Report Live in Clinic Portal!');
                        setBcVersion('v2.7');
                        setBcMessage(
                          'When a patient completes all prescribed sessions, you can now generate an official Final Summary & Treatment Clearance Report in one click. Select any clinic patient to automatically analyse their full treatment journey, Initial Assessment, SOAP notes, pain & ROM progress, home exercises, and billing—ready as both a Patient Copy and a Doctor Copy with official seal & signature.'
                        );
                        setBcHighlightsText(
                          'Auto-Clearance Detection — Automatically marks patients as Cleared when all sessions are completed, with quick Cleared Report button in Existing Patients\nFull Automatic Case Analysis — Pulls Initial Assessment, chronological SOAP notes, pain relief %, ROM gain table, home exercises, visits & billing clearance\nAI Analyse & Enhance (English + தமிழ்) — One-click AI summary polishing for both Patient Copy and Doctor Copy\nTwo Official Copies — Friendly Patient Copy plus formal Doctor Copy with customizable circular/rectangular clinic seal, image upload, or hand-drawn signature pad\nPrint, WhatsApp Share & 7 Download Formats — Export as PDF, Word (.doc), Excel (.xls), CSV, HTML, TXT, or JSON'
                        );
                        setBcAudience('clinic');
                        setBcSeverity('feature');
                        setBcCtaLabel('Open Clinic Portal');
                        setBcCtaUrl('/clinic');
                        setBcEnabled(true);
                        setBcRequireAck(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-300/30 text-[11px] font-bold text-teal-200 transition"
                    >
                      Final Summary &amp; Clearance
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetBroadcastForm();
                        setBcTitle('New Certificates & ID Menu Live in Clinic Portal!');
                        setBcVersion('v2.8');
                        setBcMessage(
                          'You can now issue licensed-clinic Medical Certificates, Fitness Certificates, Treatment Attendance Certificates, and CR80 Front & Back Patient Clinic ID Cards directly from the new Certificates & ID menu—auto-filled from each patient chart with QR verification, official Doctor Seal & Signature, Print, WhatsApp Share, and multi-format downloads.'
                        );
                        setBcHighlightsText(
                          'Dedicated Certificates & ID Menu + Cert / ID Quick Button — Available in Clinical Care menu and on every Existing Patients row\n4 Official Clinic Documents — Medical Certificate (sick leave/rest), Fitness Certificate (duty/sports/travel), Attendance Proof & Patient Clinic ID Card (front & back with photo)\nLicensed Formats & Verification — Classic Navy & Gold, Royal Violet, or Clinical Emerald templates with clinic watermark, QR verification code & shared Doctor Seal & Signature\nIssued Register & Instant Sharing — Save, search, filter, void/restore certificates, Print, share via WhatsApp, or download as PDF, Word (.doc), HTML, TXT & JSON'
                        );
                        setBcAudience('clinic');
                        setBcSeverity('feature');
                        setBcCtaLabel('Open Clinic Portal');
                        setBcCtaUrl('/clinic');
                        setBcEnabled(true);
                        setBcRequireAck(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-300/30 text-[11px] font-bold text-rose-200 transition"
                    >
                      Certificates &amp; ID
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={bcTitle}
                    onChange={(e) => setBcTitle(e.target.value)}
                    placeholder="Big Banner Headline"
                    className="col-span-2 px-3 py-2.5 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={bcVersion}
                    onChange={(e) => setBcVersion(e.target.value)}
                    placeholder="v2.5"
                    className="px-3 py-2.5 rounded-xl bg-[#0F0824] border border-white/15 text-xs font-mono text-amber-300"
                  />
                </div>

                <textarea
                  rows={3}
                  required
                  value={bcMessage}
                  onChange={(e) => setBcMessage(e.target.value)}
                  placeholder="Write full feature update details that users must read before continuing..."
                  className="w-full px-3 py-2.5 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
                />

                <textarea
                  rows={3}
                  value={bcHighlightsText}
                  onChange={(e) => setBcHighlightsText(e.target.value)}
                  placeholder="Bullet highlights (one per line)..."
                  className="w-full px-3 py-2.5 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
                />

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={bcAudience}
                    onChange={(e) => setBcAudience(e.target.value as typeof bcAudience)}
                    className="px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
                  >
                    <option value="all">All Portals (Home + Clinic + Admin)</option>
                    <option value="public">Home Screen Only</option>
                    <option value="clinic">Clinic Portal Only</option>
                    <option value="admin">Admin Portal Only</option>
                  </select>
                  <select
                    value={bcSeverity}
                    onChange={(e) => setBcSeverity(e.target.value as typeof bcSeverity)}
                    className="px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
                  >
                    <option value="feature">New Feature (Violet)</option>
                    <option value="important">Important (Amber/Rose)</option>
                    <option value="maintenance">Maintenance (Slate)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={bcCtaLabel}
                    onChange={(e) => setBcCtaLabel(e.target.value)}
                    placeholder="CTA Button Label"
                    className="px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={bcCtaUrl}
                    onChange={(e) => setBcCtaUrl(e.target.value)}
                    placeholder="#booking or https://..."
                    className="px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
                  />
                </div>

                <div className="flex flex-wrap gap-4 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bcEnabled}
                      onChange={(e) => setBcEnabled(e.target.checked)}
                    />
                    <span>Show Popup Immediately</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bcRequireAck}
                      onChange={(e) => setBcRequireAck(e.target.checked)}
                    />
                    <span>Require “I Have Read” Tick</span>
                  </label>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewBroadcast({
                        id: 'preview',
                        title: bcTitle || 'Feature Update Preview',
                        version: bcVersion || 'v2.5',
                        message: bcMessage || 'This is how your big notification banner popup will appear to users.',
                        highlights: bcHighlightsText.split('\n').map((l) => l.trim()).filter(Boolean),
                        audience: bcAudience,
                        severity: bcSeverity,
                        ctaLabel: bcCtaLabel,
                        ctaUrl: bcCtaUrl,
                        enabled: true,
                        requireAcknowledge: bcRequireAck,
                        createdAt: new Date().toISOString(),
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview
                  </button>
                  <button
                    type="submit"
                    disabled={bcBusy}
                    className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-[#1F0B42] text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                  >
                    {bcBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                    {editingBroadcastId ? 'Update Popup' : 'Publish Popup'}
                  </button>
                  {editingBroadcastId && (
                    <button
                      type="button"
                      onClick={resetBroadcastForm}
                      className="px-3 py-2.5 rounded-xl bg-white/10 text-xs"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>

              <div className="lg:col-span-7 rounded-2xl bg-[#180E38] border border-white/10 p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-white">
                  Managed Feature Popups ({broadcastsList.length})
                </h2>
                {broadcastsList.length === 0 ? (
                  <div className="rounded-xl bg-[#0F0824] border border-dashed border-white/15 p-10 text-center text-xs text-purple-200/70">
                    No feature update popups created yet. Click any <strong>Ready-to-Publish Template</strong> on the left to load AI Chatbot, Notifications, or Existing Patients popup content!
                  </div>
                ) : (
                  <div className="space-y-3">
                    {broadcastsList.map((b) => (
                      <div key={b.id} className="rounded-2xl bg-[#0F0824] border border-white/10 p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${b.enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-600/30 text-slate-300'}`}>
                              {b.enabled ? 'Live' : 'Paused'}
                            </span>
                            <span className="font-mono text-[10px] text-amber-300">{b.version}</span>
                            <span className="text-xs font-extrabold text-white truncate">{b.title}</span>
                          </div>
                          <span className="text-[10px] uppercase font-bold text-purple-300">
                            {b.audience}
                          </span>
                        </div>
                        <p className="text-xs text-purple-100/80 line-clamp-2">{b.message}</p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button type="button" onClick={() => setPreviewBroadcast(b)} className="px-2.5 py-1 rounded-lg bg-white/10 text-[11px] font-bold inline-flex items-center gap-1">
                            <Eye className="w-3 h-3" /> Preview
                          </button>
                          <button type="button" onClick={() => void handleToggleBroadcast(b)} className="px-2.5 py-1 rounded-lg bg-violet-600/40 text-[11px] font-bold">
                            {b.enabled ? 'Pause' : 'Activate'}
                          </button>
                          <button type="button" onClick={() => loadBroadcastToEdit(b)} className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1">
                            <Edit3 className="w-3 h-3" /> Edit
                          </button>
                          <button type="button" onClick={() => void handleDeleteBroadcast(b.id)} className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-200 text-[11px] font-bold inline-flex items-center gap-1">
                            <Trash2 className="w-3 h-3" /> Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* USER WEBSITE CONTROLS */}
          {activeTab === 'user_controls' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-2xl bg-[#180E38] border border-white/10 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                      <Wrench className="w-4 h-4 text-amber-300" /> Maintenance Mode
                    </h2>
                    <input
                      type="checkbox"
                      checked={Boolean(featuresDraft.maintenanceMode)}
                      onChange={(e) => setFeaturesDraft((p) => ({ ...p, maintenanceMode: e.target.checked }))}
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={featuresDraft.maintenanceMessage || ''}
                    onChange={(e) => setFeaturesDraft((p) => ({ ...p, maintenanceMessage: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
                  />
                </div>

                <div className="rounded-2xl bg-[#180E38] border border-white/10 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                      <Megaphone className="w-4 h-4 text-amber-300" /> Top Announcement Strip
                    </h2>
                    <input
                      type="checkbox"
                      checked={Boolean(featuresDraft.announcementEnabled)}
                      onChange={(e) => setFeaturesDraft((p) => ({ ...p, announcementEnabled: e.target.checked }))}
                    />
                  </div>
                  <input
                    type="text"
                    value={featuresDraft.announcementText || ''}
                    onChange={(e) => setFeaturesDraft((p) => ({ ...p, announcementText: e.target.value }))}
                    placeholder="Short top announcement message..."
                    className="w-full px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-[#180E38] border border-white/10 p-5 space-y-4">
                <h2 className="text-sm font-extrabold text-white">Every Public Website Feature</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    { key: 'enableAiChatbot' as const, label: '24×7 AI Chatbot' },
                    { key: 'enableOnlineBooking' as const, label: 'Online Booking' },
                    { key: 'enableBodyMap' as const, label: 'Interactive Body Map' },
                    { key: 'enableFractureRehab' as const, label: 'Fracture Rehab Guide' },
                    { key: 'enableTriageEstimator' as const, label: 'Triage Estimator' },
                    { key: 'enableRehabToolkit' as const, label: 'Rehab Toolkit' },
                    { key: 'enableTestimonials' as const, label: 'Testimonials' },
                    { key: 'enablePatientTestimonialSubmission' as const, label: 'Patient Reviews Form' },
                  ].map((f) => (
                    <label key={f.key} className="flex items-center justify-between px-3.5 py-3 rounded-xl bg-[#0F0824] border border-white/10 text-xs font-semibold cursor-pointer">
                      <span>{f.label}</span>
                      <input
                        type="checkbox"
                        checked={f.key === 'enableAiChatbot' || f.key === 'enableRehabToolkit' ? featuresDraft[f.key] !== false : Boolean(featuresDraft[f.key])}
                        onChange={(e) => setFeaturesDraft((p) => ({ ...p, [f.key]: e.target.checked }))}
                      />
                    </label>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={controlsBusy}
                    onClick={() => void handleSaveAllControls()}
                    className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-[#1F0B42] text-xs font-extrabold inline-flex items-center gap-2"
                  >
                    {controlsBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    Save &amp; Sync All Website Controls
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* CLINIC & ADMIN CONTROLS */}
          {activeTab === 'clinic_controls' && (
            <div className="rounded-2xl bg-[#180E38] border border-white/10 p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-extrabold text-white">Clinic Desk &amp; Admin Governance</h2>
                  <p className="text-xs text-purple-200/75">Enable or disable any clinic module and control core clinic billing rules from Super Admin.</p>
                </div>
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0F0824] border border-amber-300/30 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deskDraft.enabled !== false}
                    onChange={(e) => setDeskDraft((p) => ({ ...p, enabled: e.target.checked }))}
                  />
                  <span>Clinic Portal Active</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  { key: 'enablePatientRegistration' as const, label: 'Patient Registration' },
                  { key: 'enableSlotManagement' as const, label: 'Slots & Walk-Ins' },
                  { key: 'enableInitialAssessment' as const, label: 'Initial Assessment' },
                  { key: 'enableClinicalNotes' as const, label: 'Clinical Notes & ROM' },
                  { key: 'enableBillingManager' as const, label: 'Patient Billing' },
                  { key: 'enablePackageTracker' as const, label: 'Package Tracker' },
                  { key: 'enableShiftAnalytics' as const, label: 'Shift Close & Analytics' },
                ].map((f) => (
                  <label key={f.key} className="flex items-center justify-between px-3.5 py-3 rounded-xl bg-[#0F0824] border border-white/10 text-xs font-semibold cursor-pointer">
                    <span>{f.label}</span>
                    <input
                      type="checkbox"
                      checked={deskDraft.features?.[f.key] !== false}
                      onChange={(e) =>
                        setDeskDraft((p) => ({
                          ...p,
                          features: { ...p.features, [f.key]: e.target.checked },
                        }))
                      }
                    />
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10">
                <div>
                  <label className="block text-[11px] font-bold text-purple-200 mb-1">Consultation Fee (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={deskDraft.consultationFee}
                    onChange={(e) => setDeskDraft((p) => ({ ...p, consultationFee: Number(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-purple-200 mb-1">Home Visit Surcharge (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={deskDraft.homeVisitSurcharge}
                    onChange={(e) => setDeskDraft((p) => ({ ...p, homeVisitSurcharge: Number(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-purple-200 mb-1">Max Discount %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={deskDraft.maxDiscountPercent}
                    onChange={(e) => setDeskDraft((p) => ({ ...p, maxDiscountPercent: Number(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={controlsBusy}
                  onClick={() => void handleSaveAllControls()}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-[#1F0B42] text-xs font-extrabold inline-flex items-center gap-2"
                >
                  {controlsBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  Save &amp; Sync Clinic Controls
                </button>
              </div>
            </div>
          )}

          {/* PUBLISH WITHOUT DATA LOSS */}
          {activeTab === 'sync' && (
            <div className="space-y-6">
              <div className="rounded-2xl bg-gradient-to-br from-[#23084E] to-[#3A1478] border border-amber-300/25 p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-2xl">
                    <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                      <Shield className="w-5 h-5 text-amber-300" />
                      Publish Without Data Loss — Cloud Sync Shield
                    </h2>
                    <p className="text-xs text-purple-100/85 mt-1.5 leading-relaxed">
                      Publishing starts a fresh server container and a new browser URL. Only data synced to <strong>Cloud Firestore</strong> carries over permanently. Click <strong>Push Local → Cloud</strong> before publishing!
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={syncBusy} onClick={() => void handlePushLocalToCloud()} className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5">
                      {syncBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUpFromLine className="w-4 h-4" />}
                      Push Local → Cloud
                    </button>
                    <button type="button" disabled={syncBusy} onClick={() => void handlePullCloudToLocal()} className="px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5">
                      <ArrowDownToLine className="w-4 h-4" />
                      Pull Cloud → Local
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                  <button type="button" onClick={() => void handleDownloadBackup()} className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5" /> Download Full JSON Backup
                  </button>
                  <button type="button" onClick={() => restoreInputRef.current?.click()} className="px-3.5 py-2 rounded-xl bg-amber-400 text-[#1F0B42] text-xs font-extrabold inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" /> Restore / Merge Backup
                  </button>
                  <input ref={restoreInputRef} type="file" accept="application/json,.json" onChange={(e) => void handleRestoreFile(e)} className="hidden" />
                </div>
              </div>

              <div className="rounded-2xl bg-[#180E38] border border-white/10 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#0F0824] text-purple-300 uppercase text-[10px]">
                    <tr>
                      <th className="text-left px-5 py-3">Module</th>
                      <th className="text-left px-4 py-3">Firestore Collection</th>
                      <th className="text-right px-4 py-3">Local Server</th>
                      <th className="text-right px-4 py-3">Cloud Firestore</th>
                      <th className="text-right px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {COLLECTION_META.map((row) => {
                      const srv = overview?.serverCounts[row.key] ?? 0;
                      const cld = cloudData ? ((cloudData.snapshot[row.key] as unknown[]) || []).length : null;
                      return (
                        <tr key={row.key}>
                          <td className="px-5 py-3 font-semibold text-white">{row.label}</td>
                          <td className="px-4 py-3 font-mono text-purple-300/80">{row.firestoreCol}</td>
                          <td className="px-4 py-3 text-right font-mono">{srv}</td>
                          <td className="px-4 py-3 text-right font-mono text-cyan-300">{cld === null ? '—' : cld}</td>
                          <td className="px-5 py-3 text-right">
                            {cld === null ? (
                              <span className="text-amber-300">Connect Google</span>
                            ) : srv <= cld ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">Safe</span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold">Push Needed</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* MASTER DATA EXPLORER */}
          {activeTab === 'explorer' && (
            <div className="rounded-2xl bg-[#180E38] border border-white/10 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-white">Master Firestore Data Explorer</h2>
                <div className="flex flex-wrap gap-2">
                  <select value={explorerCol} onChange={(e) => setExplorerCol(e.target.value)} className="px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white">
                    {COLLECTION_META.map((m) => (
                      <option key={m.key} value={m.key}>{m.firestoreCol}</option>
                    ))}
                    <option value="appointments">appointments</option>
                  </select>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-purple-300 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input value={explorerQuery} onChange={(e) => setExplorerQuery(e.target.value)} placeholder="Search..." className="pl-8 pr-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white" />
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(JSON.stringify(explorerRecords, null, 2));
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                    className="px-3 py-2 rounded-xl bg-white/10 text-xs font-bold inline-flex items-center gap-1"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />} Copy
                  </button>
                </div>
              </div>
              {!googleConnected ? (
                <div className="p-6 rounded-xl bg-amber-500/10 border border-amber-300/30 text-xs text-amber-100 text-center">
                  Connect Google in the top bar to browse live Firestore records.
                </div>
              ) : (
                <pre className="rounded-xl bg-[#0F0824] border border-white/10 p-4 text-[11px] font-mono text-cyan-100 max-h-[480px] overflow-auto">
                  {JSON.stringify(explorerRecords, null, 2)}
                </pre>
              )}
            </div>
          )}

          {/* RAW CMS JSON */}
          {activeTab === 'cms_json' && (
            <div className="rounded-2xl bg-[#180E38] border border-white/10 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-white">Raw CMS JSON Editor</h2>
                <div className="flex gap-2">
                  <button type="button" onClick={() => { try { setRawJson(JSON.stringify(JSON.parse(rawJson), null, 2)); setRawJsonError(null); } catch (err) { setRawJsonError(err instanceof Error ? err.message : 'Invalid JSON'); } }} className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-bold">Format</button>
                  <button type="button" disabled={rawJsonBusy} onClick={() => void handleSaveRawJson()} className="px-4 py-1.5 rounded-xl bg-amber-400 text-[#1F0B42] text-xs font-extrabold">Save JSON</button>
                </div>
              </div>
              {rawJsonError && <div className="rounded-xl bg-rose-500/20 px-3 py-2 text-xs text-rose-100">{rawJsonError}</div>}
              <textarea rows={20} spellCheck={false} value={rawJson} onChange={(e) => setRawJson(e.target.value)} className="w-full px-4 py-3 rounded-xl bg-[#0F0824] border border-white/15 text-[11px] font-mono text-emerald-100" />
            </div>
          )}

          {/* SECURITY & AUDIT */}
          {activeTab === 'security' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 rounded-2xl bg-[#180E38] border border-white/10 p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-white">Super Admin Credentials</h2>
                {envManaged ? (
                  <p className="text-xs text-purple-200">Managed via <code className="font-mono text-amber-300">SUPER_ADMIN_PASSWORD</code> in Settings → Secrets.</p>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setCredBusy(true);
                      try {
                        const res = await fetch('/api/superadmin/change-credentials', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                          body: JSON.stringify({ currentPassword: curPwd, newUsername: newUser.trim() || undefined, newPassword: newPwd }),
                        });
                        const data = (await res.json()) as { token?: string; username?: string; error?: string };
                        if (!res.ok || !data.token) throw new Error(data.error || 'Failed');
                        setToken(data.token);
                        if (data.username) setCurrentUser(data.username);
                        setCurPwd(''); setNewUser(''); setNewPwd('');
                        notify('ok', 'Super Admin credentials updated.');
                      } catch (err) {
                        notify('err', err instanceof Error ? err.message : 'Failed.');
                      } finally {
                        setCredBusy(false);
                      }
                    }}
                    className="space-y-2.5"
                  >
                    <input type="password" required value={curPwd} onChange={(e) => setCurPwd(e.target.value)} placeholder="Current Password" className="w-full px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white" />
                    <input type="text" value={newUser} onChange={(e) => setNewUser(e.target.value)} placeholder="New Username (optional)" className="w-full px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white" />
                    <input type="password" required minLength={8} value={newPwd} onChange={(e) => setNewPwd(e.target.value)} placeholder="New Password (min 8 chars)" className="w-full px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white" />
                    <button type="submit" disabled={credBusy} className="w-full py-2.5 rounded-xl bg-amber-400 text-[#1F0B42] text-xs font-extrabold">Rotate Password</button>
                  </form>
                )}
              </div>

              <div className="lg:col-span-7 rounded-2xl bg-[#180E38] border border-white/10 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-extrabold text-white">Activity &amp; Audit Log ({filteredAudit.length})</h2>
                  <select value={auditFilter} onChange={(e) => setAuditFilter(e.target.value)} className="px-3 py-1.5 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white">
                    <option value="all">All</option>
                    <option value="auth">Auth</option>
                    <option value="broadcast">Feature Popups</option>
                    <option value="controls">Controls</option>
                    <option value="sync">Sync &amp; Backup</option>
                    <option value="security">Security</option>
                  </select>
                </div>
                <div className="space-y-2 max-h-[420px] overflow-y-auto">
                  {filteredAudit.length === 0 ? (
                    <p className="text-xs text-purple-200/70 py-6 text-center">No audit events yet.</p>
                  ) : (
                    filteredAudit.map((entry) => (
                      <div key={entry.id} className="rounded-xl bg-[#0F0824] border border-white/5 px-3.5 py-2.5 text-xs">
                        <div className="flex justify-between gap-2">
                          <span className="font-bold text-white">{entry.action}</span>
                          <span className="text-[10px] font-mono text-amber-300 uppercase">{entry.category}</span>
                        </div>
                        <p className="text-[11px] text-purple-200/80">{entry.detail}</p>
                        <p className="text-[10px] font-mono text-purple-300/60">{entry.actor} · {new Date(entry.ts).toLocaleString()}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* THEMES & FESTIVALS */}
          {activeTab === 'themes' && (
            <SuperAdminThemesTab
              cms={cms}
              saving={themesBusy}
              onSaveThemeSettings={handleSaveThemeSettings}
            />
          )}

          {/* GOOGLE BUSINESS PROFILE MANAGER */}
          {activeTab === 'google_business' && (
            <GoogleBusinessProfileManager
              cms={cms}
              authToken={token}
              role="superadmin"
              variant="dark"
              onCmsSaved={async (next) => {
                const baseCms = await hydrateServerCmsFromBestSource(token);
                const safeMergedCms: ClinicCmsConfig = {
                  ...baseCms,
                  features: {
                    ...baseCms.features,
                    googleBusinessProfile: next.features.googleBusinessProfile,
                  },
                  updatedAt: next.updatedAt || new Date().toISOString(),
                };
                await syncCmsToCloudIfConnected(safeMergedCms, false);
                void fetchAudit(token);
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
};
