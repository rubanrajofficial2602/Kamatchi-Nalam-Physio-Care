import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import type { Express, NextFunction, Request, Response } from 'express';
import type {
  ClinicCmsConfig,
  FeatureUpdateBroadcast,
} from './src/data/defaultCmsConfig.ts';
import type { DeskStoreSnapshot } from './src/types/clinicDesk.ts';

interface StoredSuperAdminCredential {
  username: string;
  salt: string;
  hash: string;
  createdAt: string;
  updatedAt: string;
}

export interface SuperAdminAuditEntry {
  id: string;
  ts: string;
  category:
    | 'auth'
    | 'broadcast'
    | 'controls'
    | 'sync'
    | 'cms'
    | 'diagnostics'
    | 'security';
  actor: string;
  action: string;
  detail: string;
}

interface SuperAdminSessionPayload {
  sub: string;
  role: 'superadmin';
  exp: number;
}

interface SuperAdminAuthedRequest extends Request {
  superAdminSession?: SuperAdminSessionPayload;
}

export interface SuperAdminDeps {
  dataDir: string;
  uploadsDir: string;
  firebaseConfigFile: string;
  sessionSecret: Buffer;
  tokenTtlMs: number;
  ensureDataDir: () => void;
  hashPassword: (password: string, saltHex?: string) => { salt: string; hash: string };
  verifyPasswordHash: (password: string, salt: string, expectedHex: string) => boolean;
  constantTimeMatch: (a: string, b: string) => boolean;
  verifyFirebaseSpecialistIdToken: (
    idToken: string
  ) => Promise<{ uid: string; email: string; name: string }>;
  readCmsConfig: () => ClinicCmsConfig;
  writeCmsConfig: (cfg: ClinicCmsConfig) => void;
  readDeskStore: () => DeskStoreSnapshot;
  writeDeskStore: (store: DeskStoreSnapshot) => void;
}

function isSafeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function safeFileStatBytes(filePath: string): number {
  try {
    return fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;
  } catch {
    return 0;
  }
}

function sanitizeBroadcast(
  raw: Record<string, unknown>,
  existing?: FeatureUpdateBroadcast
): FeatureUpdateBroadcast {
  const now = new Date().toISOString();
  const audience =
    raw.audience === 'public' || raw.audience === 'clinic' || raw.audience === 'admin'
      ? raw.audience
      : 'all';
  const severity =
    raw.severity === 'important' || raw.severity === 'maintenance'
      ? raw.severity
      : 'feature';
  const ctaUrlRaw = typeof raw.ctaUrl === 'string' ? raw.ctaUrl.trim().slice(0, 300) : '';
  const highlights = Array.isArray(raw.highlights)
    ? raw.highlights
        .map((h) => (typeof h === 'string' ? h.trim().slice(0, 180) : ''))
        .filter(Boolean)
        .slice(0, 8)
    : existing?.highlights || [];

  return {
    id: existing?.id || `fb-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    title:
      typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim().slice(0, 120)
        : existing?.title || 'New Feature Update',
    version:
      typeof raw.version === 'string'
        ? raw.version.trim().slice(0, 24)
        : existing?.version || 'v2.0',
    message:
      typeof raw.message === 'string'
        ? raw.message.trim().slice(0, 800)
        : existing?.message || '',
    highlights,
    audience,
    severity,
    ctaLabel:
      typeof raw.ctaLabel === 'string' ? raw.ctaLabel.trim().slice(0, 48) : existing?.ctaLabel || '',
    ctaUrl: isSafeUrl(ctaUrlRaw) ? ctaUrlRaw : '',
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : existing?.enabled ?? true,
    requireAcknowledge:
      typeof raw.requireAcknowledge === 'boolean'
        ? raw.requireAcknowledge
        : existing?.requireAcknowledge ?? true,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
}

export function registerSuperAdminRoutes(app: Express, deps: SuperAdminDeps): void {
  const authFile = path.join(deps.dataDir, 'superadmin-auth.json');
  const auditFile = path.join(deps.dataDir, 'superadmin-audit-log.json');
  const cmsFile = path.join(deps.dataDir, 'clinic-cms.json');
  const deskStoreFile = path.join(deps.dataDir, 'clinic-desk-store.json');

  const isEnvPasswordConfigured = (): boolean =>
    Boolean(process.env.SUPER_ADMIN_PASSWORD && process.env.SUPER_ADMIN_PASSWORD.trim().length > 0);

  const getEnvUsername = (): string =>
    (process.env.SUPER_ADMIN_USERNAME || 'Super Admin').trim();

  const readStoredCred = (): StoredSuperAdminCredential | null => {
    try {
      if (!fs.existsSync(authFile)) return null;
      const parsed = JSON.parse(fs.readFileSync(authFile, 'utf8')) as StoredSuperAdminCredential;
      if (
        typeof parsed?.username === 'string' &&
        typeof parsed?.salt === 'string' &&
        typeof parsed?.hash === 'string'
      ) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  };

  const writeStoredCred = (cred: StoredSuperAdminCredential): void => {
    deps.ensureDataDir();
    fs.writeFileSync(authFile, JSON.stringify(cred, null, 2), { mode: 0o600 });
  };

  const readAuditLog = (): SuperAdminAuditEntry[] => {
    try {
      if (!fs.existsSync(auditFile)) return [];
      const parsed = JSON.parse(fs.readFileSync(auditFile, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const appendAudit = (
    category: SuperAdminAuditEntry['category'],
    actor: string,
    action: string,
    detail: string
  ): void => {
    try {
      deps.ensureDataDir();
      const prev = readAuditLog();
      const entry: SuperAdminAuditEntry = {
        id: `sa-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        ts: new Date().toISOString(),
        category,
        actor: String(actor || 'Super Admin').slice(0, 80),
        action: String(action || '').slice(0, 120),
        detail: String(detail || '').slice(0, 260),
      };
      fs.writeFileSync(auditFile, JSON.stringify([entry, ...prev].slice(0, 250), null, 2), {
        mode: 0o600,
      });
    } catch {
      // non-fatal
    }
  };

  const signToken = (sub: string): string => {
    const payload: SuperAdminSessionPayload = {
      sub,
      role: 'superadmin',
      exp: Date.now() + deps.tokenTtlMs,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', deps.sessionSecret)
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  };

  const verifyToken = (token: string): SuperAdminSessionPayload | null => {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', deps.sessionSecret)
      .update(encoded)
      .digest('base64url');
    if (!deps.constantTimeMatch(sig, expectedSig)) return null;
    try {
      const parsed = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8')
      ) as SuperAdminSessionPayload;
      if (
        parsed.role !== 'superadmin' ||
        typeof parsed.exp !== 'number' ||
        parsed.exp < Date.now()
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  };

  const requireSuperAdminToken = (
    req: SuperAdminAuthedRequest,
    res: Response,
    next: NextFunction
  ): void => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Super Admin authentication required.' });
      return;
    }
    const payload = verifyToken(authHeader.slice(7).trim());
    if (!payload) {
      res.status(401).json({ error: 'Invalid or expired Super Admin session.' });
      return;
    }
    req.superAdminSession = payload;
    next();
  };

  // Public auth status (never returns secrets)
  app.get('/api/superadmin/auth-status', (_req, res) => {
    const stored = readStoredCred();
    const envConfigured = isEnvPasswordConfigured();
    res.json({
      configured: Boolean(stored) || envConfigured,
      envManaged: envConfigured,
      defaultUsernameHint: envConfigured
        ? getEnvUsername()
        : stored?.username || 'Super Admin',
    });
  });

  // First-run Super Admin claim when env secret is unset
  app.post('/api/superadmin/bootstrap', (req, res) => {
    if (isEnvPasswordConfigured() || readStoredCred() !== null) {
      res.status(409).json({
        error: 'Super Admin credentials are already configured. Please sign in.',
      });
      return;
    }
    const body = (req.body || {}) as { username?: unknown; password?: unknown };
    const username =
      typeof body.username === 'string' && body.username.trim()
        ? body.username.trim()
        : 'Super Admin';
    const password = typeof body.password === 'string' ? body.password : '';
    if (username.length < 2 || username.length > 80) {
      res.status(400).json({ error: 'Username must be between 2 and 80 characters.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }
    const { salt, hash } = deps.hashPassword(password);
    const now = new Date().toISOString();
    writeStoredCred({ username, salt, hash, createdAt: now, updatedAt: now });
    appendAudit(
      'security',
      username,
      'Super Admin Claimed',
      'Initial Super Admin credentials configured securely with scrypt hashing.'
    );
    res.json({ token: signToken(username), username, envManaged: false });
  });

  // Password login
  app.post('/api/superadmin/login', (req, res) => {
    const body = (req.body || {}) as { username?: unknown; password?: unknown };
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    if (isEnvPasswordConfigured()) {
      const envUser = getEnvUsername();
      const envPass = process.env.SUPER_ADMIN_PASSWORD!.trim();
      const userOk = deps.constantTimeMatch(username.toLowerCase(), envUser.toLowerCase());
      const passOk = deps.constantTimeMatch(password, envPass);
      if (!userOk || !passOk) {
        appendAudit('auth', username, 'Failed Login', 'Invalid Super Admin credentials.');
        res.status(401).json({ error: 'Invalid Super Admin username or password.' });
        return;
      }
      appendAudit('auth', envUser, 'Super Admin Signed In', 'Password login (env secret).');
      res.json({ token: signToken(envUser), username: envUser, envManaged: true });
      return;
    }

    const stored = readStoredCred();
    if (!stored) {
      res.status(409).json({
        error: 'Super Admin account is not set up yet. Please complete first-time setup.',
      });
      return;
    }
    const userOk = deps.constantTimeMatch(username.toLowerCase(), stored.username.toLowerCase());
    const passOk = deps.verifyPasswordHash(password, stored.salt, stored.hash);
    if (!userOk || !passOk) {
      appendAudit('auth', username, 'Failed Login', 'Invalid Super Admin credentials.');
      res.status(401).json({ error: 'Invalid Super Admin username or password.' });
      return;
    }
    appendAudit('auth', stored.username, 'Super Admin Signed In', 'Password login succeeded.');
    res.json({ token: signToken(stored.username), username: stored.username, envManaged: false });
  });

  // Google Owner login
  app.post('/api/superadmin/google-login', async (req, res) => {
    const body = (req.body || {}) as { idToken?: unknown };
    const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
    if (!idToken) {
      res.status(400).json({ error: 'Google authentication token is required.' });
      return;
    }
    try {
      const verified = await deps.verifyFirebaseSpecialistIdToken(idToken);
      appendAudit(
        'auth',
        verified.email,
        'Google Super Admin Sign-In',
        'Verified owner Google session with Cloud Firestore access.'
      );
      res.json({
        token: signToken(verified.email),
        username: verified.name || verified.email,
        email: verified.email,
        authMode: 'google',
      });
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Google verification failed.',
      });
    }
  });

  app.get('/api/superadmin/session', requireSuperAdminToken, (req: SuperAdminAuthedRequest, res) => {
    res.json({
      username: req.superAdminSession?.sub || 'Super Admin',
      role: 'superadmin',
      envManaged: isEnvPasswordConfigured(),
    });
  });

  // Rotate credentials
  app.post(
    '/api/superadmin/change-credentials',
    requireSuperAdminToken,
    (req: SuperAdminAuthedRequest, res) => {
      if (isEnvPasswordConfigured()) {
        res.status(409).json({
          error:
            'SUPER_ADMIN_PASSWORD is managed via Settings -> Secrets. Update it there.',
        });
        return;
      }
      const body = (req.body || {}) as {
        currentPassword?: unknown;
        newUsername?: unknown;
        newPassword?: unknown;
      };
      const stored = readStoredCred();
      if (!stored) {
        res.status(404).json({ error: 'No stored Super Admin credentials found.' });
        return;
      }
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newUsername =
        typeof body.newUsername === 'string' && body.newUsername.trim()
          ? body.newUsername.trim()
          : stored.username;
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      if (!deps.verifyPasswordHash(currentPassword, stored.salt, stored.hash)) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
      if (newUsername.length < 2 || newUsername.length > 80) {
        res.status(400).json({ error: 'Username must be between 2 and 80 characters.' });
        return;
      }
      if (newPassword.length < 8 || newPassword.length > 128) {
        res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
        return;
      }
      const { salt, hash } = deps.hashPassword(newPassword);
      writeStoredCred({
        username: newUsername,
        salt,
        hash,
        createdAt: stored.createdAt,
        updatedAt: new Date().toISOString(),
      });
      appendAudit(
        'security',
        req.superAdminSession?.sub || newUsername,
        'Credentials Rotated',
        `Updated Super Admin username to ${newUsername}.`
      );
      res.json({ token: signToken(newUsername), username: newUsername });
    }
  );

  // Unified overview across User Website + Clinic Desk + Admin + Runtime
  app.get('/api/superadmin/overview', requireSuperAdminToken, (_req, res) => {
    const store = deps.readDeskStore();
    const cms = deps.readCmsConfig();
    const mem = process.memoryUsage();
    let firebaseMeta: { projectId: string; firestoreDatabaseId: string } | null = null;
    try {
      if (fs.existsSync(deps.firebaseConfigFile)) {
        const raw = JSON.parse(fs.readFileSync(deps.firebaseConfigFile, 'utf8')) as {
          projectId?: string;
          firestoreDatabaseId?: string;
        };
        if (raw.projectId && raw.firestoreDatabaseId) {
          firebaseMeta = {
            projectId: raw.projectId,
            firestoreDatabaseId: raw.firestoreDatabaseId,
          };
        }
      }
    } catch {
      firebaseMeta = null;
    }

    const totalRevenue = store.invoices
      .filter((i) => i.paymentStatus !== 'void')
      .reduce((sum, i) => sum + (Number(i.amountPaid) || 0), 0);
    const totalPendingDue = store.invoices
      .filter((i) => i.paymentStatus !== 'void')
      .reduce((sum, i) => sum + (Number(i.balanceDue) || 0), 0);

    res.json({
      runtime: {
        nodeVersion: process.version,
        platform: `${os.platform()} ${os.arch()}`,
        env: process.env.NODE_ENV || 'development',
        uptimeSec: Math.floor(process.uptime()),
        rssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
        heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
        serverTime: new Date().toISOString(),
      },
      envStatus: {
        geminiApiKey: Boolean((process.env.GEMINI_API_KEY || '').trim()),
        superAdminPassword: isEnvPasswordConfigured(),
        adminPassword: Boolean((process.env.ADMIN_PASSWORD || '').trim()),
        deskPasscode: Boolean((process.env.DESK_PASSCODE || '').trim()),
        sessionSecret: Boolean(
          process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16
        ),
      },
      firebase: firebaseMeta,
      storage: {
        cmsFileBytes: safeFileStatBytes(cmsFile),
        deskStoreBytes: safeFileStatBytes(deskStoreFile),
        cmsUpdatedAt: cms.updatedAt || '',
      },
      serverCounts: {
        patients: store.patients.length,
        bookings: store.bookings.length,
        slotBlocks: store.slotBlocks.length,
        invoices: store.invoices.length,
        clinicalNotes: (store.clinicalNotes || []).length,
        initialAssessments: (store.initialAssessments || []).length,
        expenses: (store.expenses || []).length,
        incomes: (store.incomes || []).length,
        inventory: (store.inventory || []).length,
        claimBills: (store.claimBills || []).length,
        services: (cms.services || []).filter((s) => s.active !== false).length,
        broadcasts: (cms.features.featureBroadcasts || []).length,
        activeBroadcasts: (cms.features.featureBroadcasts || []).filter((b) => b.enabled).length,
        totalRevenue,
        totalPendingDue,
      },
    });
  });

  // Feature Update Broadcast CRUD (controls Big Popup Banner across User/Clinic/Admin portals)
  app.post(
    '/api/superadmin/feature-broadcasts',
    requireSuperAdminToken,
    (req: SuperAdminAuthedRequest, res) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const ctaUrl = typeof body.ctaUrl === 'string' ? body.ctaUrl.trim() : '';
      if (!isSafeUrl(ctaUrl)) {
        res.status(400).json({ error: 'CTA link must start with https://, http://, /, or #.' });
        return;
      }
      const current = deps.readCmsConfig();
      const created = sanitizeBroadcast(body);
      const nextList = [created, ...(current.features.featureBroadcasts || [])].slice(0, 25);
      const updated: ClinicCmsConfig = {
        ...current,
        features: {
          ...current.features,
          featureBroadcasts: nextList,
        },
        updatedAt: new Date().toISOString(),
      };
      deps.writeCmsConfig(updated);
      appendAudit(
        'broadcast',
        req.superAdminSession?.sub || 'Super Admin',
        'Feature Update Banner Published',
        `${created.title} (${created.version}) -> audience: ${created.audience}`
      );
      res.json({ broadcast: created, cms: updated });
    }
  );

  app.put(
    '/api/superadmin/feature-broadcasts/:id',
    requireSuperAdminToken,
    (req: SuperAdminAuthedRequest, res) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const ctaUrl = typeof body.ctaUrl === 'string' ? body.ctaUrl.trim() : '';
      if (!isSafeUrl(ctaUrl)) {
        res.status(400).json({ error: 'CTA link must start with https://, http://, /, or #.' });
        return;
      }
      const current = deps.readCmsConfig();
      const list = current.features.featureBroadcasts || [];
      const idx = list.findIndex((b) => b.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Feature update broadcast not found.' });
        return;
      }
      const updatedItem = sanitizeBroadcast(body, list[idx]);
      const nextList = list.map((b, i) => (i === idx ? updatedItem : b));
      const updated: ClinicCmsConfig = {
        ...current,
        features: {
          ...current.features,
          featureBroadcasts: nextList,
        },
        updatedAt: new Date().toISOString(),
      };
      deps.writeCmsConfig(updated);
      appendAudit(
        'broadcast',
        req.superAdminSession?.sub || 'Super Admin',
        'Feature Update Banner Modified',
        `${updatedItem.title} · enabled=${updatedItem.enabled}`
      );
      res.json({ broadcast: updatedItem, cms: updated });
    }
  );

  app.delete(
    '/api/superadmin/feature-broadcasts/:id',
    requireSuperAdminToken,
    (req: SuperAdminAuthedRequest, res) => {
      const current = deps.readCmsConfig();
      const list = current.features.featureBroadcasts || [];
      const nextList = list.filter((b) => b.id !== req.params.id);
      if (nextList.length === list.length) {
        res.status(404).json({ error: 'Feature update broadcast not found.' });
        return;
      }
      const updated: ClinicCmsConfig = {
        ...current,
        features: {
          ...current.features,
          featureBroadcasts: nextList,
        },
        updatedAt: new Date().toISOString(),
      };
      deps.writeCmsConfig(updated);
      appendAudit(
        'broadcast',
        req.superAdminSession?.sub || 'Super Admin',
        'Feature Update Banner Deleted',
        `Removed broadcast ${req.params.id}.`
      );
      res.json({ deleted: true, cms: updated });
    }
  );

  // Unified User Website + Clinic Desk + Admin Controls
  app.post(
    '/api/superadmin/site-controls',
    requireSuperAdminToken,
    (req: SuperAdminAuthedRequest, res) => {
      const body = (req.body || {}) as {
        features?: Record<string, unknown>;
        deskPortal?: Record<string, unknown>;
      };
      const current = deps.readCmsConfig();

      let nextFeatures = { ...current.features };
      if (body.features && typeof body.features === 'object') {
        const f = body.features;
        const ctaUrl =
          typeof f.announcementCtaUrl === 'string'
            ? f.announcementCtaUrl.trim().slice(0, 300)
            : current.features.announcementCtaUrl || '';
        if (!isSafeUrl(ctaUrl)) {
          res.status(400).json({ error: 'Announcement link must start with https://, http://, /, or #.' });
          return;
        }
        const tone =
          f.announcementTone === 'promo' || f.announcementTone === 'alert'
            ? f.announcementTone
            : 'info';
        const langs =
          f.enabledLanguages && typeof f.enabledLanguages === 'object'
            ? {
                en: Boolean((f.enabledLanguages as Record<string, unknown>).en ?? true),
                ta: Boolean((f.enabledLanguages as Record<string, unknown>).ta ?? true),
                hi: Boolean((f.enabledLanguages as Record<string, unknown>).hi ?? true),
              }
            : current.features.enabledLanguages;
        if (!langs.en && !langs.ta && !langs.hi) langs.en = true;

        nextFeatures = {
          ...current.features,
          maintenanceMode:
            typeof f.maintenanceMode === 'boolean'
              ? f.maintenanceMode
              : current.features.maintenanceMode,
          maintenanceMessage:
            typeof f.maintenanceMessage === 'string'
              ? f.maintenanceMessage.trim().slice(0, 400)
              : current.features.maintenanceMessage,
          announcementEnabled:
            typeof f.announcementEnabled === 'boolean'
              ? f.announcementEnabled
              : current.features.announcementEnabled,
          announcementText:
            typeof f.announcementText === 'string'
              ? f.announcementText.trim().slice(0, 240)
              : current.features.announcementText,
          announcementTone: tone,
          announcementCtaLabel:
            typeof f.announcementCtaLabel === 'string'
              ? f.announcementCtaLabel.trim().slice(0, 40)
              : current.features.announcementCtaLabel,
          announcementCtaUrl: ctaUrl,
          enableAiChatbot:
            typeof f.enableAiChatbot === 'boolean'
              ? f.enableAiChatbot
              : current.features.enableAiChatbot,
          portalChristmasTheme:
            typeof f.portalChristmasTheme === 'boolean'
              ? f.portalChristmasTheme
              : current.features.portalChristmasTheme,
          portalThemeSettings:
            f.portalThemeSettings && typeof f.portalThemeSettings === 'object'
              ? (f.portalThemeSettings as ClinicCmsConfig['features']['portalThemeSettings'])
              : current.features.portalThemeSettings,
          enableBodyMap:
            typeof f.enableBodyMap === 'boolean'
              ? f.enableBodyMap
              : current.features.enableBodyMap,
          enableFractureRehab:
            typeof f.enableFractureRehab === 'boolean'
              ? f.enableFractureRehab
              : current.features.enableFractureRehab,
          enableTriageEstimator:
            typeof f.enableTriageEstimator === 'boolean'
              ? f.enableTriageEstimator
              : current.features.enableTriageEstimator,
          enableOnlineBooking:
            typeof f.enableOnlineBooking === 'boolean'
              ? f.enableOnlineBooking
              : current.features.enableOnlineBooking,
          enableTestimonials:
            typeof f.enableTestimonials === 'boolean'
              ? f.enableTestimonials
              : current.features.enableTestimonials,
          enablePatientTestimonialSubmission:
            typeof f.enablePatientTestimonialSubmission === 'boolean'
              ? f.enablePatientTestimonialSubmission
              : current.features.enablePatientTestimonialSubmission,
          enableRehabToolkit:
            typeof f.enableRehabToolkit === 'boolean'
              ? f.enableRehabToolkit
              : current.features.enableRehabToolkit,
          enabledLanguages: langs,
        };
      }

      let nextDesk = { ...current.deskPortal };
      if (body.deskPortal && typeof body.deskPortal === 'object') {
        const d = body.deskPortal;
        const incomingFeats =
          d.features && typeof d.features === 'object'
            ? (d.features as Record<string, unknown>)
            : {};
        nextDesk = {
          ...current.deskPortal,
          enabled: typeof d.enabled === 'boolean' ? d.enabled : current.deskPortal.enabled,
          portalTitle:
            typeof d.portalTitle === 'string' && d.portalTitle.trim()
              ? d.portalTitle.trim().slice(0, 120)
              : current.deskPortal.portalTitle,
          deskNotice:
            typeof d.deskNotice === 'string'
              ? d.deskNotice.trim().slice(0, 400)
              : current.deskPortal.deskNotice,
          consultationFee:
            d.consultationFee !== undefined
              ? Math.max(0, Math.min(500000, Number(d.consultationFee) || 0))
              : current.deskPortal.consultationFee,
          homeVisitSurcharge:
            d.homeVisitSurcharge !== undefined
              ? Math.max(0, Math.min(500000, Number(d.homeVisitSurcharge) || 0))
              : current.deskPortal.homeVisitSurcharge,
          taxPercent:
            d.taxPercent !== undefined
              ? Math.max(0, Math.min(30, Number(d.taxPercent) || 0))
              : current.deskPortal.taxPercent,
          allowDeskDiscounts:
            typeof d.allowDeskDiscounts === 'boolean'
              ? d.allowDeskDiscounts
              : current.deskPortal.allowDeskDiscounts,
          maxDiscountPercent:
            d.maxDiscountPercent !== undefined
              ? Math.max(0, Math.min(100, Number(d.maxDiscountPercent) || 0))
              : current.deskPortal.maxDiscountPercent,
          features: {
            ...current.deskPortal.features,
            ...Object.fromEntries(
              Object.entries(incomingFeats)
                .filter(([, v]) => typeof v === 'boolean')
                .map(([k, v]) => [k, Boolean(v)])
            ),
          },
        };
      }

      const updated: ClinicCmsConfig = {
        ...current,
        features: nextFeatures,
        deskPortal: nextDesk,
        updatedAt: new Date().toISOString(),
      };
      deps.writeCmsConfig(updated);
      appendAudit(
        'controls',
        req.superAdminSession?.sub || 'Super Admin',
        'All-Portal Controls Updated',
        `Maintenance=${Boolean(nextFeatures.maintenanceMode)}, Desk=${nextDesk.enabled}, AI Chat=${nextFeatures.enableAiChatbot !== false}`
      );
      res.json(updated);
    }
  );

  // Portal Themes & Festivals (Super Admin, Admin & Clinic Portals Only)
  const ALLOWED_THEME_MOTIFS = new Set([
    'none',
    'christmas',
    'fireworks',
    'pongal',
    'diyas',
    'tricolor',
    'petals',
    'lanterns',
    'wellness',
  ]);
  const ALLOWED_THEME_PARTICLES = new Set([
    'none',
    'snow',
    'confetti',
    'sparkles',
    'petals',
    'hearts',
  ]);
  const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
  const safeHex = (val: unknown, fallback: string): string =>
    typeof val === 'string' && HEX_COLOR_RE.test(val.trim()) ? val.trim() : fallback;

  app.post(
    '/api/superadmin/portal-themes',
    requireSuperAdminToken,
    (req: SuperAdminAuthedRequest, res) => {
      const body = (req.body || {}) as {
        activeThemeId?: unknown;
        showDecorations?: unknown;
        customThemes?: unknown;
      };
      const current = deps.readCmsConfig();
      const existingSettings = current.features.portalThemeSettings;

      const rawCustom = Array.isArray(body.customThemes)
        ? body.customThemes.slice(0, 20)
        : Array.isArray(existingSettings?.customThemes)
          ? existingSettings.customThemes.slice(0, 20)
          : [];

      const sanitizedCustom = rawCustom
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map((item, idx) => {
          const rawId = typeof item.id === 'string' ? item.id.trim().toLowerCase() : '';
          const id = rawId.replace(/[^a-z0-9_-]/g, '-').slice(0, 48) || `custom-${Date.now()}-${idx}`;
          const name = (typeof item.name === 'string' ? item.name.trim() : '').slice(0, 60) || 'Custom Festival';
          const shortGreeting =
            (typeof item.shortGreeting === 'string' ? item.shortGreeting.trim() : '').slice(0, 60) ||
            name;
          const badgeEmoji =
            (typeof item.badgeEmoji === 'string' ? item.badgeEmoji.trim() : '').slice(0, 12) || '🎉';
          const description =
            (typeof item.description === 'string' ? item.description.trim() : '').slice(0, 160) ||
            'Custom festival theme created in Super Admin.';
          const seasonHint =
            (typeof item.seasonHint === 'string' ? item.seasonHint.trim() : '').slice(0, 40) ||
            'Custom';

          const sidebarFrom = safeHex(item.sidebarFrom, '#23084E');
          const sidebarTo = safeHex(item.sidebarTo, '#170536');
          const lightCanvas = safeHex(item.lightCanvas, '#FAF8FF');
          const darkCanvas = safeHex(item.darkCanvas, '#0F0824');
          const darkCard = safeHex(item.darkCard, '#180E38');
          const accent = safeHex(item.accent, '#5B21B6');
          const accentSecondary = safeHex(item.accentSecondary, '#6D28D9');
          const goldAccent = safeHex(item.goldAccent, '#F59E0B');

          const motifRaw = typeof item.motif === 'string' ? item.motif : 'none';
          const motif = ALLOWED_THEME_MOTIFS.has(motifRaw) ? motifRaw : 'none';
          const particleRaw = typeof item.particleStyle === 'string' ? item.particleStyle : 'none';
          const particleStyle = ALLOWED_THEME_PARTICLES.has(particleRaw) ? particleRaw : 'none';

          const lightBulbColors = Array.isArray(item.lightBulbColors)
            ? item.lightBulbColors.slice(0, 6).map((c) => safeHex(c, goldAccent))
            : [goldAccent, accent, accentSecondary, '#FFFFFF'];

          const garlandGradient = `linear-gradient(90deg, ${sidebarFrom} 0%, ${accent} 30%, ${goldAccent} 55%, ${accentSecondary} 80%, ${sidebarFrom} 100%)`;

          return {
            id,
            name,
            shortGreeting,
            badgeEmoji,
            description,
            seasonHint,
            builtIn: false,
            sidebarFrom,
            sidebarTo,
            lightCanvas,
            darkCanvas,
            darkCard,
            accent,
            accentSecondary,
            goldAccent,
            garlandGradient,
            lightBulbColors: lightBulbColors.length > 0 ? lightBulbColors : [goldAccent, accent],
            motif: motif as NonNullable<ClinicCmsConfig['features']['portalThemeSettings']>['customThemes'][number]['motif'],
            particleStyle: particleStyle as NonNullable<ClinicCmsConfig['features']['portalThemeSettings']>['customThemes'][number]['particleStyle'],
          };
        });

      const activeThemeId =
        typeof body.activeThemeId === 'string' && body.activeThemeId.trim()
          ? body.activeThemeId.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 60)
          : existingSettings?.activeThemeId || 'default';

      const showDecorations =
        typeof body.showDecorations === 'boolean'
          ? body.showDecorations
          : existingSettings?.showDecorations !== false;

      const updated: ClinicCmsConfig = {
        ...current,
        features: {
          ...current.features,
          portalChristmasTheme: activeThemeId === 'christmas',
          portalThemeSettings: {
            activeThemeId,
            showDecorations,
            customThemes: sanitizedCustom,
          },
        },
        updatedAt: new Date().toISOString(),
      };
      deps.writeCmsConfig(updated);
      appendAudit(
        'controls',
        req.superAdminSession?.sub || 'Super Admin',
        'Portal Festival Theme Updated',
        `Theme=${activeThemeId}, Decorations=${showDecorations}, CustomCount=${sanitizedCustom.length}`
      );
      res.json(updated);
    }
  );

  // Full backup download
  app.get('/api/superadmin/backup', requireSuperAdminToken, (req: SuperAdminAuthedRequest, res) => {
    const payload = {
      format: 'kamatchi-nalam-superadmin-backup-v1',
      exportedAt: new Date().toISOString(),
      cms: deps.readCmsConfig(),
      deskSnapshot: deps.readDeskStore(),
    };
    appendAudit(
      'sync',
      req.superAdminSession?.sub || 'Super Admin',
      'Full System Backup Exported',
      `Patients: ${payload.deskSnapshot.patients.length}, Invoices: ${payload.deskSnapshot.invoices.length}.`
    );
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="kamatchi-nalam-full-backup-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(payload, null, 2));
  });

  // Safe merge restore
  app.post('/api/superadmin/restore', requireSuperAdminToken, (req: SuperAdminAuthedRequest, res) => {
    const body = (req.body || {}) as {
      cms?: Partial<ClinicCmsConfig>;
      deskSnapshot?: Partial<DeskStoreSnapshot>;
    };
    let restoredCms = false;
    if (body.cms && typeof body.cms === 'object' && body.cms.clinicProfile) {
      const current = deps.readCmsConfig();
      deps.writeCmsConfig({
        ...current,
        ...body.cms,
        features: {
          ...current.features,
          ...(body.cms.features || {}),
          enabledLanguages: {
            ...current.features.enabledLanguages,
            ...(body.cms.features?.enabledLanguages || {}),
          },
        },
        updatedAt: new Date().toISOString(),
      });
      restoredCms = true;
    }
    if (body.deskSnapshot && typeof body.deskSnapshot === 'object') {
      const current = deps.readDeskStore();
      const mergeArr = <T extends { id?: string }>(existing: T[] = [], incoming: unknown): T[] => {
        if (!Array.isArray(incoming)) return existing;
        const map = new Map<string, T>();
        for (const item of existing) if (item && typeof item.id === 'string') map.set(item.id, item);
        for (const item of incoming as T[]) {
          if (item && typeof item === 'object' && typeof item.id === 'string') map.set(item.id, item);
        }
        return Array.from(map.values());
      };
      const inc = body.deskSnapshot;
      deps.writeDeskStore({
        patients: mergeArr(current.patients, inc.patients),
        bookings: mergeArr(current.bookings, inc.bookings),
        slotBlocks: mergeArr(current.slotBlocks, inc.slotBlocks),
        invoices: mergeArr(current.invoices, inc.invoices),
        clinicalNotes: mergeArr(current.clinicalNotes, inc.clinicalNotes),
        expenses: mergeArr(current.expenses, inc.expenses),
        incomes: mergeArr(current.incomes, inc.incomes),
        inventory: mergeArr(current.inventory, inc.inventory),
        initialAssessments: mergeArr(current.initialAssessments, inc.initialAssessments),
        claimBills: mergeArr(current.claimBills, inc.claimBills),
      });
    }
    appendAudit(
      'sync',
      req.superAdminSession?.sub || 'Super Admin',
      'Full Backup Restored',
      `CMS restored=${restoredCms}.`
    );
    res.json({
      ok: true,
      cms: deps.readCmsConfig(),
      deskSnapshot: deps.readDeskStore(),
    });
  });

  // Raw CMS JSON save
  app.put(
    '/api/superadmin/clinic-content',
    requireSuperAdminToken,
    (req: SuperAdminAuthedRequest, res) => {
      const incoming = req.body as Partial<ClinicCmsConfig>;
      if (!incoming || typeof incoming !== 'object' || !incoming.clinicProfile) {
        res.status(400).json({ error: 'Valid ClinicCmsConfig JSON with clinicProfile required.' });
        return;
      }
      const current = deps.readCmsConfig();
      const updated: ClinicCmsConfig = {
        ...current,
        ...incoming,
        clinicProfile: { ...current.clinicProfile, ...incoming.clinicProfile },
        features: {
          ...current.features,
          ...(incoming.features || {}),
          enabledLanguages: {
            ...current.features.enabledLanguages,
            ...(incoming.features?.enabledLanguages || {}),
          },
        },
        updatedAt: new Date().toISOString(),
      };
      deps.writeCmsConfig(updated);
      appendAudit(
        'cms',
        req.superAdminSession?.sub || 'Super Admin',
        'Raw CMS JSON Saved',
        'Updated configuration from Super Admin JSON editor.'
      );
      res.json(updated);
    }
  );

  // Storage & Config Integrity Check
  app.post(
    '/api/superadmin/cache-health',
    requireSuperAdminToken,
    (req: SuperAdminAuthedRequest, res) => {
      const checks: { name: string; ok: boolean; detail: string }[] = [];
      for (const [label, fp] of [
        ['CMS Store JSON', cmsFile],
        ['Desk Store JSON', deskStoreFile],
      ] as const) {
        if (!fs.existsSync(fp)) {
          checks.push({ name: label, ok: true, detail: 'Empty locally (using Cloud or defaults).' });
        } else {
          try {
            JSON.parse(fs.readFileSync(fp, 'utf8'));
            checks.push({
              name: label,
              ok: true,
              detail: `Healthy JSON (${safeFileStatBytes(fp).toLocaleString()} bytes).`,
            });
          } catch {
            checks.push({ name: label, ok: false, detail: 'Corrupted JSON detected.' });
          }
        }
      }
      checks.push({
        name: 'Firebase Cloud Link',
        ok: fs.existsSync(deps.firebaseConfigFile),
        detail: fs.existsSync(deps.firebaseConfigFile)
          ? 'Linked to Firestore.'
          : 'Missing firebase-applet-config.json.',
      });
      checks.push({
        name: 'Gemini AI Secret',
        ok: Boolean((process.env.GEMINI_API_KEY || '').trim()),
        detail: Boolean((process.env.GEMINI_API_KEY || '').trim())
          ? 'Configured on server.'
          : 'Not set in environment secrets.',
      });
      appendAudit(
        'diagnostics',
        req.superAdminSession?.sub || 'Super Admin',
        'System Health Check',
        `${checks.filter((c) => c.ok).length}/${checks.length} healthy.`
      );
      res.json({ checkedAt: new Date().toISOString(), checks });
    }
  );

  // Live Gemini AI Health Ping
  app.post(
    '/api/superadmin/diagnostics/ai-ping',
    requireSuperAdminToken,
    async (req: SuperAdminAuthedRequest, res) => {
      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        res.status(503).json({
          ok: false,
          error: 'GEMINI_API_KEY is not configured in Settings -> Secrets.',
        });
        return;
      }
      const start = Date.now();
      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: 'Reply with OK',
          system_instruction: 'Respond with exactly OK.',
          generation_config: { thinking_level: 'low' },
          store: false,
        });
        const latencyMs = Date.now() - start;
        appendAudit(
          'diagnostics',
          req.superAdminSession?.sub || 'Super Admin',
          'AI Ping Healthy',
          `gemini-helium responded in ${latencyMs}ms.`
        );
        res.json({
          ok: true,
          model: 'gemini-helium',
          latencyMs,
          reply: String(interaction.output_text || 'OK').trim().slice(0, 60),
        });
      } catch (err) {
        res.status(502).json({
          ok: false,
          error: err instanceof Error ? err.message : 'AI ping failed.',
        });
      }
    }
  );

  app.get('/api/superadmin/audit-log', requireSuperAdminToken, (_req, res) => {
    res.json({ entries: readAuditLog() });
  });
}
