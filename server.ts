import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  DEFAULT_CMS_CONFIG,
  DEFAULT_MEDIA_CONFIG,
  DEFAULT_SECTION_COPY,
  type ClinicCmsConfig,
  type ManagedService,
} from './src/data/defaultCmsConfig.ts';
import { registerClinicAiRoutes } from './serverClinicAi.ts';
import { registerCarePlusRoutes } from './serverCarePlus.ts';
import { registerSuperAdminRoutes } from './serverSuperAdmin.ts';
import {
  registerGoogleBusinessRoutes,
  type GbpStaffSession,
} from './serverGoogleBusiness.ts';

import type {
  ClaimBillFormat,
  ClaimBillLineItem,
  ClaimBillRecord,
  ClaimBillType,
  ClinicBillDueCategory,
  ClinicBillDuePayment,
  ClinicBillDueRecord,
  ClinicBillDueStatus,
  ClinicIncomeCategory,
  ClinicIncomeRecord,
  ClinicInventoryItem,
  ClinicalNoteRecord,
  DeskBookingRecord,
  DeskCollectionKey,
  DeskDeletedIds,
  DeskExpenseRecord,
  DeskSlotBlock,
  DeskStoreSnapshot,
  ExpenseCategory,
  HomeExerciseItem,
  InitialAssessmentPdfDoc,
  InitialAssessmentRecord,
  InventoryCategory,
  InventoryUnit,
  InvoiceLineItem,
  PatientInvoiceRecord,
  PaymentMethod,
  QueueStatus,
  RegisteredPatient,
  RomMeasurement,
} from './src/types/clinicDesk.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');
const DESK_AUTH_FILE = path.join(DATA_DIR, 'desk-auth.json');
const CMS_FILE = path.join(DATA_DIR, 'clinic-cms.json');
const DESK_STORE_FILE = path.join(DATA_DIR, 'clinic-desk-store.json');
const FIREBASE_CONFIG_FILE = path.join(process.cwd(), 'firebase-applet-config.json');
const PRIMARY_ADMIN_EMAIL = 'rubanrajofficial2602@gmail.com';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

// Session signing key: read from env or generate ephemeral in-memory secret
const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16
    ? Buffer.from(process.env.ADMIN_SESSION_SECRET, 'utf8')
    : crypto.randomBytes(32);

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

interface FirebasePublicConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

function readFirebaseConfig(): FirebasePublicConfig | null {
  try {
    if (!fs.existsSync(FIREBASE_CONFIG_FILE)) return null;
    const raw = fs.readFileSync(FIREBASE_CONFIG_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<FirebasePublicConfig>;
    if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
      return {
        projectId: parsed.projectId.trim(),
        firestoreDatabaseId:
          typeof parsed.firestoreDatabaseId === 'string' && parsed.firestoreDatabaseId.trim()
            ? parsed.firestoreDatabaseId.trim()
            : '(default)',
      };
    }
    return null;
  } catch {
    return null;
  }
}

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function fetchGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  if (cachedGoogleCerts && cachedGoogleCerts.expiresAt > Date.now()) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Unable to fetch Google public verification keys.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(21600, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  cachedGoogleCerts = {
    certs,
    expiresAt: Date.now() + maxAgeSec * 1000,
  };
  return certs;
}

interface VerifiedGoogleSpecialist {
  uid: string;
  email: string;
  name: string;
}

async function verifyFirebaseSpecialistIdToken(
  idToken: string
): Promise<VerifiedGoogleSpecialist> {
  const fbCfg = readFirebaseConfig();
  if (!fbCfg) {
    throw new Error('Firebase configuration is not available on server.');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase authentication token.');
  }
  const [encodedHeader, encodedPayload, encodedSig] = parts;
  const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported authentication token algorithm.');
  }

  let certs = await fetchGoogleSecureTokenCerts();
  let certPem = certs[header.kid];
  if (!certPem) {
    cachedGoogleCerts = null;
    certs = await fetchGoogleSecureTokenCerts();
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Signing certificate mismatch.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${encodedHeader}.${encodedPayload}`);
  verifier.end();
  const sigValid = verifier.verify(certPem, Buffer.from(encodedSig, 'base64url'));
  if (!sigValid) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${fbCfg.projectId}`;
  if (
    payload.aud !== fbCfg.projectId ||
    payload.iss !== expectedIssuer ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300
  ) {
    throw new Error('Expired or invalid Firebase token claims.');
  }

  const email = typeof payload.email === 'string' ? payload.email.trim() : '';
  if (!email || payload.email_verified !== true) {
    throw new Error('Verified Google email address is required.');
  }

  let authorized = email.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase();
  if (!authorized) {
    const adminDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      fbCfg.projectId
    )}/databases/${encodeURIComponent(fbCfg.firestoreDatabaseId)}/documents/admins/${encodeURIComponent(
      payload.sub
    )}`;
    const adminCheck = await fetch(adminDocUrl, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    authorized = adminCheck.ok;
  }

  if (!authorized) {
    throw new Error(
      `Google account (${email}) is not authorized for clinic admin/desk access.`
    );
  }

  return {
    uid: payload.sub,
    email,
    name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : email,
  };
}

interface StoredAdminCredential {
  username: string;
  salt: string;
  hash: string;
  createdAt: string;
  updatedAt: string;
}

interface SessionPayload {
  sub: string;
  role: 'admin' | 'desk';
  exp: number;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function readStoredCredential(): StoredAdminCredential | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) return null;
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StoredAdminCredential;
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
}

function writeStoredCredential(cred: StoredAdminCredential): void {
  ensureDataDir();
  fs.writeFileSync(AUTH_FILE, JSON.stringify(cred, null, 2), { mode: 0o600 });
}

function readStoredDeskCredential(): StoredAdminCredential | null {
  try {
    if (!fs.existsSync(DESK_AUTH_FILE)) return null;
    const raw = fs.readFileSync(DESK_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StoredAdminCredential;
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
}

function writeStoredDeskCredential(cred: StoredAdminCredential): void {
  ensureDataDir();
  fs.writeFileSync(DESK_AUTH_FILE, JSON.stringify(cred, null, 2), { mode: 0o600 });
}

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function constantTimeMatch(a: string, b: string): boolean {
  const da = crypto.createHash('sha256').update(a, 'utf8').digest();
  const db = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(da, db);
}

function verifyPasswordHash(password: string, salt: string, expectedHex: string): boolean {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function signSessionToken(username: string, role: 'admin' | 'desk' = 'admin'): string {
  const payload: SessionPayload = {
    sub: username,
    role,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(
  token: string,
  allowedRoles: readonly ('admin' | 'desk')[] = ['admin']
): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  if (!constantTimeMatch(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (
      !allowedRoles.includes(parsed.role) ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function isEnvPasswordConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}

function getEnvUsername(): string {
  return (process.env.ADMIN_USERNAME || 'Admin').trim();
}

function isEnvDeskPasswordConfigured(): boolean {
  return Boolean(process.env.DESK_PASSCODE && process.env.DESK_PASSCODE.trim().length > 0);
}

function getEnvDeskUsername(): string {
  return (process.env.DESK_USERNAME || 'Reception Desk').trim();
}

let cachedCmsConfig: { mtimeMs: number; value: ClinicCmsConfig } | null = null;
let cachedDeskStore: { mtimeMs: number; value: DeskStoreSnapshot } | null = null;

function atomicWriteJson(filePath: string, data: unknown): number {
  ensureDataDir();
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data));
  fs.renameSync(tmpPath, filePath);
  try {
    return fs.statSync(filePath).mtimeMs;
  } catch {
    return Date.now();
  }
}

function readCmsConfig(): ClinicCmsConfig {
  try {
    if (!fs.existsSync(CMS_FILE)) {
      cachedCmsConfig = null;
      return structuredClone(DEFAULT_CMS_CONFIG);
    }
    const stat = fs.statSync(CMS_FILE);
    if (cachedCmsConfig && cachedCmsConfig.mtimeMs === stat.mtimeMs) {
      return structuredClone(cachedCmsConfig.value);
    }
    const raw = fs.readFileSync(CMS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ClinicCmsConfig>;
    const merged: ClinicCmsConfig = {
      ...DEFAULT_CMS_CONFIG,
      ...parsed,
      clinicProfile: {
        ...DEFAULT_CMS_CONFIG.clinicProfile,
        ...(parsed.clinicProfile || {}),
        specialistPillars:
          Array.isArray(parsed.clinicProfile?.specialistPillars) &&
          parsed.clinicProfile.specialistPillars.length > 0
            ? parsed.clinicProfile.specialistPillars
            : DEFAULT_CMS_CONFIG.clinicProfile.specialistPillars,
      },
      media: {
        ...DEFAULT_MEDIA_CONFIG,
        ...(parsed.media || {}),
      },
      sectionCopy: {
        services: { ...DEFAULT_SECTION_COPY.services, ...(parsed.sectionCopy?.services || {}) },
        bodyMap: { ...DEFAULT_SECTION_COPY.bodyMap, ...(parsed.sectionCopy?.bodyMap || {}) },
        fracture: { ...DEFAULT_SECTION_COPY.fracture, ...(parsed.sectionCopy?.fracture || {}) },
        toolkit: { ...DEFAULT_SECTION_COPY.toolkit, ...(parsed.sectionCopy?.toolkit || {}) },
        booking: { ...DEFAULT_SECTION_COPY.booking, ...(parsed.sectionCopy?.booking || {}) },
        testimonials: {
          ...DEFAULT_SECTION_COPY.testimonials,
          ...(parsed.sectionCopy?.testimonials || {}),
        },
        specialist: {
          ...DEFAULT_SECTION_COPY.specialist,
          ...(parsed.sectionCopy?.specialist || {}),
        },
        footer: { ...DEFAULT_SECTION_COPY.footer, ...(parsed.sectionCopy?.footer || {}) },
      },
      features: {
        ...DEFAULT_CMS_CONFIG.features,
        ...(parsed.features || {}),
        enabledLanguages: {
          ...DEFAULT_CMS_CONFIG.features.enabledLanguages,
          ...(parsed.features?.enabledLanguages || {}),
        },
      },
      deskPortal: {
        ...DEFAULT_CMS_CONFIG.deskPortal,
        ...(parsed.deskPortal || {}),
        upiQrConfig: {
          ...DEFAULT_CMS_CONFIG.deskPortal.upiQrConfig!,
          ...(parsed.deskPortal?.upiQrConfig || {}),
          upiId: String(
            parsed.deskPortal?.upiQrConfig?.upiId ?? parsed.deskPortal?.upiId ?? ''
          ),
          merchantName: String(
            parsed.deskPortal?.upiQrConfig?.merchantName ??
              parsed.deskPortal?.upiMerchantName ??
              DEFAULT_CMS_CONFIG.deskPortal.upiMerchantName
          ),
        },
        features: {
          ...DEFAULT_CMS_CONFIG.deskPortal.features,
          ...(parsed.deskPortal?.features || {}),
        },
        serviceFees:
          Array.isArray(parsed.deskPortal?.serviceFees) && parsed.deskPortal.serviceFees.length > 0
            ? parsed.deskPortal.serviceFees
            : DEFAULT_CMS_CONFIG.deskPortal.serviceFees,
        billingProcedures:
          Array.isArray(parsed.deskPortal?.billingProcedures) &&
          parsed.deskPortal.billingProcedures.length > 0
            ? parsed.deskPortal.billingProcedures
            : DEFAULT_CMS_CONFIG.deskPortal.billingProcedures,
        assessmentTypes:
          Array.isArray(parsed.deskPortal?.assessmentTypes) &&
          parsed.deskPortal.assessmentTypes.length > 0
            ? parsed.deskPortal.assessmentTypes
            : DEFAULT_CMS_CONFIG.deskPortal.assessmentTypes,
      },
      services:
        Array.isArray(parsed.services) && parsed.services.length > 0
          ? parsed.services
          : DEFAULT_CMS_CONFIG.services,
      fracturePhases:
        Array.isArray(parsed.fracturePhases) && parsed.fracturePhases.length > 0
          ? parsed.fracturePhases
          : DEFAULT_CMS_CONFIG.fracturePhases,
      bodyZones:
        Array.isArray(parsed.bodyZones) && parsed.bodyZones.length > 0
          ? parsed.bodyZones
          : DEFAULT_CMS_CONFIG.bodyZones,
      timeSlots:
        Array.isArray(parsed.timeSlots) && parsed.timeSlots.length > 0
          ? parsed.timeSlots
          : DEFAULT_CMS_CONFIG.timeSlots,
      showcaseTestimonials: Array.isArray(parsed.showcaseTestimonials)
        ? parsed.showcaseTestimonials
        : DEFAULT_CMS_CONFIG.showcaseTestimonials,
    };
    cachedCmsConfig = { mtimeMs: stat.mtimeMs, value: merged };
    return structuredClone(merged);
  } catch {
    return structuredClone(DEFAULT_CMS_CONFIG);
  }
}

function writeCmsConfig(config: ClinicCmsConfig): void {
  const mtimeMs = atomicWriteJson(CMS_FILE, config);
  cachedCmsConfig = { mtimeMs, value: structuredClone(config) };
}

const DESK_COLLECTION_KEYS: DeskCollectionKey[] = [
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

function normalizeDeletedIds(raw: unknown): DeskDeletedIds {
  const out: DeskDeletedIds = {};
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Record<string, unknown>;
  for (const key of DESK_COLLECTION_KEYS) {
    const arr = obj[key];
    if (!Array.isArray(arr) || arr.length === 0) continue;
    const set = new Set<string>();
    for (const item of arr) {
      if (typeof item === 'string' && item.trim()) {
        set.add(item.trim().slice(0, 200));
      }
    }
    if (set.size > 0) {
      // Cap per-collection tombstone history to keep snapshot lean while preserving recent/all permanent deletes
      out[key] = Array.from(set).slice(-5000);
    }
  }
  return out;
}

function mergeDeletedIds(a?: DeskDeletedIds, b?: DeskDeletedIds): DeskDeletedIds {
  const out: DeskDeletedIds = {};
  for (const key of DESK_COLLECTION_KEYS) {
    const set = new Set<string>([...(a?.[key] || []), ...(b?.[key] || [])]);
    if (set.size > 0) {
      out[key] = Array.from(set).slice(-5000);
    }
  }
  return out;
}

function addDeletedIds(store: DeskStoreSnapshot, key: DeskCollectionKey, ids: string[]): void {
  const valid = ids.map((id) => String(id || '').trim()).filter(Boolean);
  if (valid.length === 0) return;
  const current = normalizeDeletedIds(store.deletedIds);
  const set = new Set<string>([...(current[key] || []), ...valid]);
  current[key] = Array.from(set).slice(-5000);
  store.deletedIds = current;
}

function removeDeletedIds(store: DeskStoreSnapshot, key: DeskCollectionKey, ids: string[]): void {
  if (!store.deletedIds?.[key] || ids.length === 0) return;
  const drop = new Set(ids.map((id) => String(id || '').trim()).filter(Boolean));
  const next = (store.deletedIds[key] || []).filter((id) => !drop.has(id));
  if (next.length > 0) {
    store.deletedIds[key] = next;
  } else {
    delete store.deletedIds[key];
  }
}

function filterOutDeletedIds<T extends { id: string }>(
  list: T[] | undefined,
  deletedIds?: string[]
): T[] {
  const arr = Array.isArray(list) ? list : [];
  if (!deletedIds || deletedIds.length === 0) return arr;
  const skip = new Set(deletedIds);
  return arr.filter((item) => item?.id && !skip.has(item.id));
}

function readDeskStore(): DeskStoreSnapshot {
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
    billDues: [],
    deletedIds: {},
  };
  try {
    if (!fs.existsSync(DESK_STORE_FILE)) {
      cachedDeskStore = null;
      return empty;
    }
    const stat = fs.statSync(DESK_STORE_FILE);
    if (cachedDeskStore && cachedDeskStore.mtimeMs === stat.mtimeMs) {
      return structuredClone(cachedDeskStore.value);
    }
    const raw = fs.readFileSync(DESK_STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DeskStoreSnapshot>;
    const deletedIds = normalizeDeletedIds(parsed.deletedIds);
    const normalized: DeskStoreSnapshot = {
      patients: filterOutDeletedIds(parsed.patients, deletedIds.patients),
      bookings: filterOutDeletedIds(parsed.bookings, deletedIds.bookings),
      slotBlocks: filterOutDeletedIds(parsed.slotBlocks, deletedIds.slotBlocks),
      invoices: filterOutDeletedIds(parsed.invoices, deletedIds.invoices),
      clinicalNotes: filterOutDeletedIds(parsed.clinicalNotes, deletedIds.clinicalNotes),
      expenses: filterOutDeletedIds(parsed.expenses, deletedIds.expenses),
      incomes: filterOutDeletedIds(parsed.incomes, deletedIds.incomes),
      inventory: filterOutDeletedIds(parsed.inventory, deletedIds.inventory),
      initialAssessments: filterOutDeletedIds(
        parsed.initialAssessments,
        deletedIds.initialAssessments
      ),
      claimBills: filterOutDeletedIds(parsed.claimBills, deletedIds.claimBills),
      billDues: filterOutDeletedIds(parsed.billDues, deletedIds.billDues),
      deletedIds,
    };
    cachedDeskStore = { mtimeMs: stat.mtimeMs, value: normalized };
    return structuredClone(normalized);
  } catch {
    return empty;
  }
}

function sanitizeDateOfBirth(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return '';
  const parsed = new Date(`${trimmed}T00:00:00`);
  if (Number.isNaN(parsed.getTime()) || parsed.getTime() > Date.now()) return '';
  return trimmed;
}

function sanitizeRegistrationDate(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return fallback;
  const parsed = new Date(`${trimmed}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return trimmed;
}

function calcAgeFromDob(dob: string): number | null {
  if (!dob) return null;
  const birth = new Date(`${dob}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const mDiff = today.getMonth() - birth.getMonth();
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < birth.getDate())) {
    age -= 1;
  }
  if (age < 0 || age > 115) return null;
  return Math.max(1, age);
}

function writeDeskStore(store: DeskStoreSnapshot): void {
  const mtimeMs = atomicWriteJson(DESK_STORE_FILE, store);
  cachedDeskStore = { mtimeMs, value: structuredClone(store) };
}

function clampMoney(val: unknown, max = 500000): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(max, Math.round(n * 100) / 100);
}

function todayLocalYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sanitizeImagePath(img: unknown): string | undefined {
  if (typeof img !== 'string' || !img.trim()) return undefined;
  const trimmed = img.trim();
  if (
    trimmed.startsWith('/src/assets/images/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('https://')
  ) {
    return trimmed.slice(0, 400);
  }
  if (/^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed.length <= 280000 ? trimmed : undefined;
  }
  return undefined;
}

interface AuthedRequest extends Request {
  adminSession?: SessionPayload;
}

function requireAdminToken(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token, ['admin']);
  if (!payload) {
    res.status(401).json({ error: 'Doctor/Owner admin session required.' });
    return;
  }
  req.adminSession = payload;
  next();
}

function requireDeskOrAdminToken(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Clinic desk authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token, ['desk', 'admin']);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired clinic desk session.' });
    return;
  }
  req.adminSession = payload;
  next();
}

async function startServer() {
  ensureDataDir();
  const app = express();
  app.set('trust proxy', 1);
  // Lightweight ETag (304 Not Modified) + gzip compression for JSON API responses
  app.use('/api', (req, res, next) => {
    const isGet = req.method === 'GET';
    const accept = req.headers['accept-encoding'] || '';
    const wantsGzip = accept.includes('gzip');
    const origJson = res.json.bind(res);
    res.json = (body: unknown) => {
      try {
        if (res.headersSent) return origJson(body);
        const payload = Buffer.from(JSON.stringify(body), 'utf8');

        if (isGet && res.statusCode >= 200 && res.statusCode < 300) {
          const hash = crypto.createHash('sha1').update(payload).digest('base64url').slice(0, 12);
          const etag = `W/"${payload.length}-${hash}"`;
          res.setHeader('ETag', etag);
          if (!res.getHeader('Cache-Control')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
          if (req.headers['if-none-match'] === etag) {
            res.status(304);
            return res.end();
          }
        }

        if (!wantsGzip || payload.length < 1024) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Content-Length', String(payload.length));
          return res.send(payload);
        }
        const compressed = zlib.gzipSync(payload, { level: zlib.constants.Z_BEST_SPEED });
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Length', String(compressed.length));
        return res.send(compressed);
      } catch {
        return origJson(body);
      }
    };
    next();
  });

  app.use('/api/admin/upload-image', express.json({ limit: '6mb' }));
  app.use('/api/admin/upload-video', express.json({ limit: '28mb' }));
  app.use('/api/desk/upload-pdf', express.json({ limit: '12mb' }));
  app.use(express.json({ limit: '8mb' }));
  app.use('/uploads', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    next();
  });
  app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '1d' }));

  // Public Clinic CMS read endpoint (short cache + stale-while-revalidate)
  app.get('/api/clinic-content', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.json(readCmsConfig());
  });

  // Admin auth configuration status (never returns secrets)
  app.get('/api/admin/auth-status', (_req, res) => {
    const stored = readStoredCredential();
    const envConfigured = isEnvPasswordConfigured();
    res.json({
      configured: Boolean(stored) || envConfigured,
      envManaged: !stored && envConfigured,
      defaultUsernameHint:
        stored?.username || (envConfigured ? getEnvUsername() : 'Admin'),
    });
  });

  // One-time admin credential claim when env secret is unset
  app.post('/api/admin/bootstrap', (req, res) => {
    if (isEnvPasswordConfigured() || readStoredCredential() !== null) {
      res.status(409).json({
        error: 'Admin credentials are already configured. Please sign in.',
      });
      return;
    }

    const body = req.body as { username?: unknown; password?: unknown };
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (username.length < 2 || username.length > 80) {
      res.status(400).json({ error: 'Username must be between 2 and 80 characters.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }

    const { salt, hash } = hashPassword(password);
    const now = new Date().toISOString();
    writeStoredCredential({
      username,
      salt,
      hash,
      createdAt: now,
      updatedAt: now,
    });

    const token = signSessionToken(username);
    res.status(201).json({ token, username, envManaged: false });
  });

  // Admin username/password login (stored override takes precedence over env seed secret)
  app.post('/api/admin/login', (req, res) => {
    const body = req.body as { username?: unknown; password?: unknown };
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const stored = readStoredCredential();
    if (stored) {
      const userOk = constantTimeMatch(username, stored.username);
      const passOk = verifyPasswordHash(password, stored.salt, stored.hash);
      if (!userOk || !passOk) {
        res.status(401).json({ error: 'Invalid admin username or password.' });
        return;
      }
      res.json({
        token: signSessionToken(stored.username),
        username: stored.username,
        envManaged: false,
      });
      return;
    }

    if (isEnvPasswordConfigured()) {
      const envUser = getEnvUsername();
      const envPass = (process.env.ADMIN_PASSWORD || '').trim();
      const userOk = constantTimeMatch(username, envUser);
      const passOk = constantTimeMatch(password, envPass);
      if (!userOk || !passOk) {
        res.status(401).json({ error: 'Invalid admin username or password.' });
        return;
      }
      res.json({ token: signSessionToken(envUser), username: envUser, envManaged: true });
      return;
    }

    res.status(428).json({
      error: 'Admin credentials have not been initialized yet.',
    });
  });

  // Seamless cross-device & publish-safe Admin Google sign-in
  app.post('/api/admin/google-login', async (req, res) => {
    const body = (req.body || {}) as { idToken?: unknown };
    const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
    if (!idToken) {
      res.status(400).json({ error: 'Google ID token is required.' });
      return;
    }
    try {
      const specialist = await verifyFirebaseSpecialistIdToken(idToken);
      res.json({
        token: signSessionToken(specialist.email, 'admin'),
        username: specialist.name,
        email: specialist.email,
        envManaged: false,
        authMethod: 'google',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google verification failed.';
      res.status(403).json({ error: msg });
    }
  });

  app.get('/api/admin/session', requireAdminToken, (req: AuthedRequest, res) => {
    const stored = readStoredCredential();
    res.json({
      authenticated: true,
      username: req.adminSession?.sub || 'Admin',
      envManaged: !stored && isEnvPasswordConfigured(),
    });
  });

  app.post('/api/admin/change-credentials', requireAdminToken, (req: AuthedRequest, res) => {
    const stored = readStoredCredential();
    const envConfigured = isEnvPasswordConfigured();
    if (!stored && !envConfigured) {
      res.status(400).json({ error: 'No admin credential configured yet.' });
      return;
    }

    const body = req.body as {
      currentPassword?: unknown;
      newUsername?: unknown;
      newPassword?: unknown;
    };
    const currentPassword =
      typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const fallbackUser = stored?.username || getEnvUsername();
    const newUsername =
      typeof body.newUsername === 'string' && body.newUsername.trim()
        ? body.newUsername.trim()
        : fallbackUser;
    const newPassword =
      typeof body.newPassword === 'string' ? body.newPassword : '';

    const currentMatches = stored
      ? verifyPasswordHash(currentPassword, stored.salt, stored.hash)
      : constantTimeMatch(currentPassword, (process.env.ADMIN_PASSWORD || '').trim());

    if (!currentMatches) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (newUsername.length < 2 || newUsername.length > 80) {
      res.status(400).json({ error: 'Username must be 2–80 characters.' });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be 8–128 characters.' });
      return;
    }

    const { salt, hash } = hashPassword(newPassword);
    const now = new Date().toISOString();
    writeStoredCredential({
      username: newUsername,
      salt,
      hash,
      createdAt: stored?.createdAt || now,
      updatedAt: now,
    });

    res.json({
      token: signSessionToken(newUsername),
      username: newUsername,
      envManaged: false,
    });
  });

  // Admin image upload endpoint (PNG, JPG, WEBP up to 4MB decoded)
  app.post('/api/admin/upload-image', requireAdminToken, (req: AuthedRequest, res) => {
    const body = req.body as { filename?: unknown; dataUrl?: unknown };
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
    const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({ error: 'Only PNG, JPG, or WEBP image uploads are supported.' });
      return;
    }

    const mime = match[1];
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length === 0 || buf.length > 4 * 1024 * 1024) {
      res.status(400).json({ error: 'Image file must be under 4 MB.' });
      return;
    }

    // Store compact images as portable base64 data URLs so they persist across Publish and devices in Firestore CMS
    if (dataUrl.length <= 275000) {
      res.status(201).json({ url: dataUrl });
      return;
    }

    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const rawName = typeof body.filename === 'string' ? body.filename : 'clinic-media';
    const base = rawName
      .replace(/\.[^.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .slice(0, 36) || 'clinic-media';
    const storedName = `${Date.now()}-${base}.${ext}`;

    ensureDataDir();
    fs.writeFileSync(path.join(UPLOADS_DIR, storedName), buf);
    res.status(201).json({ url: `/uploads/${storedName}` });
  });

  // Admin video upload endpoint for Nalam Course demo clips (MP4 / WEBM up to 20MB decoded)
  app.post('/api/admin/upload-video', requireAdminToken, (req: AuthedRequest, res) => {
    const body = req.body as { filename?: unknown; dataUrl?: unknown };
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
    const match = dataUrl.match(/^data:(video\/(?:mp4|webm|ogg));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({ error: 'Only MP4, WEBM, or OGG video uploads are supported.' });
      return;
    }

    const mime = match[1];
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length === 0 || buf.length > 20 * 1024 * 1024) {
      res.status(400).json({
        error: 'Video file must be under 20 MB. For larger videos, paste a YouTube, Vimeo, or Google Drive link.',
      });
      return;
    }

    const ext = mime === 'video/webm' ? 'webm' : mime === 'video/ogg' ? 'ogg' : 'mp4';
    const rawName = typeof body.filename === 'string' ? body.filename : 'course-video';
    const base =
      rawName
        .replace(/\.[^.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .slice(0, 36) || 'course-video';
    const storedName = `${Date.now()}-${base}.${ext}`;

    ensureDataDir();
    fs.writeFileSync(path.join(UPLOADS_DIR, storedName), buf);
    res.status(201).json({ url: `/uploads/${storedName}` });
  });

  // Update website CMS configuration
  app.put('/api/admin/clinic-content', requireAdminToken, (req: AuthedRequest, res) => {
    const incoming = req.body as Partial<ClinicCmsConfig>;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      res.status(400).json({ error: 'Invalid configuration payload.' });
      return;
    }

    const current = readCmsConfig();
    const sanitizedServices = Array.isArray(incoming.services)
      ? incoming.services.slice(0, 50).map((s) => ({
          ...s,
          image: sanitizeImagePath(s.image),
          active: Boolean(s.active),
        }))
      : current.services;

    const nextMedia = incoming.media
      ? {
          logo: sanitizeImagePath(incoming.media.logo) || current.media.logo,
          hero: sanitizeImagePath(incoming.media.hero) || current.media.hero,
          spineManual:
            sanitizeImagePath(incoming.media.spineManual) || current.media.spineManual,
          fractureRehab:
            sanitizeImagePath(incoming.media.fractureRehab) || current.media.fractureRehab,
          jointShoulder:
            sanitizeImagePath(incoming.media.jointShoulder) || current.media.jointShoulder,
          specialist:
            sanitizeImagePath(incoming.media.specialist) || current.media.specialist,
        }
      : current.media;

    const rawMapUrl =
      typeof incoming.clinicProfile?.mapUrl === 'string'
        ? incoming.clinicProfile.mapUrl.trim()
        : '';
    const safeMapUrl =
      rawMapUrl.startsWith('https://') || rawMapUrl.startsWith('http://')
        ? rawMapUrl.slice(0, 400)
        : '';

    const nextClinicProfile = incoming.clinicProfile
      ? {
          ...current.clinicProfile,
          ...incoming.clinicProfile,
          mapUrl: safeMapUrl,
          specialistPillars: Array.isArray(incoming.clinicProfile.specialistPillars)
            ? incoming.clinicProfile.specialistPillars.slice(0, 6)
            : current.clinicProfile.specialistPillars,
        }
      : current.clinicProfile;

    const nextConfig: ClinicCmsConfig = {
      clinicProfile: nextClinicProfile,
      media: nextMedia,
      sectionCopy: incoming.sectionCopy || current.sectionCopy,
      features: (() => {
        const mergedFeatures = {
          ...current.features,
          ...(incoming.features || {}),
          enabledLanguages: {
            ...current.features.enabledLanguages,
            ...(incoming.features?.enabledLanguages || {}),
          },
        };
        const rawDeleted = Array.isArray(incoming.features?.deletedNalamCourseIds)
          ? incoming.features!.deletedNalamCourseIds
          : Array.isArray(current.features.deletedNalamCourseIds)
            ? current.features.deletedNalamCourseIds
            : [];
        const deletedIds = Array.from(
          new Set(
            rawDeleted
              .map((id) => String(id || '').trim().slice(0, 120))
              .filter(Boolean)
          )
        ).slice(-200);
        const deletedSet = new Set(deletedIds);
        if (deletedIds.length > 0 || Array.isArray(incoming.features?.deletedNalamCourseIds)) {
          mergedFeatures.deletedNalamCourseIds = deletedIds;
        }
        if (Array.isArray(mergedFeatures.nalamCourses)) {
          mergedFeatures.nalamCourses = mergedFeatures.nalamCourses.filter(
            (c) => c && typeof c === 'object' && c.id && !deletedSet.has(String(c.id))
          );
        }
        return mergedFeatures;
      })(),
      deskPortal: incoming.deskPortal
        ? {
            enabled: Boolean(incoming.deskPortal.enabled),
            portalTitle:
              typeof incoming.deskPortal.portalTitle === 'string' &&
              incoming.deskPortal.portalTitle.trim()
                ? incoming.deskPortal.portalTitle.trim().slice(0, 120)
                : current.deskPortal.portalTitle,
            deskNotice:
              typeof incoming.deskPortal.deskNotice === 'string'
                ? incoming.deskPortal.deskNotice.trim().slice(0, 300)
                : current.deskPortal.deskNotice,
            currencySymbol:
              typeof incoming.deskPortal.currencySymbol === 'string' &&
              incoming.deskPortal.currencySymbol.trim()
                ? incoming.deskPortal.currencySymbol.trim().slice(0, 4)
                : current.deskPortal.currencySymbol,
            consultationFee: clampMoney(incoming.deskPortal.consultationFee, 50000),
            homeVisitSurcharge: clampMoney(incoming.deskPortal.homeVisitSurcharge, 50000),
            taxPercent: Math.min(30, Math.max(0, Number(incoming.deskPortal.taxPercent) || 0)),
            allowDeskDiscounts: Boolean(incoming.deskPortal.allowDeskDiscounts),
            maxDiscountPercent: Math.min(
              100,
              Math.max(0, Number(incoming.deskPortal.maxDiscountPercent) || 0)
            ),
            invoicePrefix:
              typeof incoming.deskPortal.invoicePrefix === 'string' &&
              incoming.deskPortal.invoicePrefix.trim()
                ? incoming.deskPortal.invoicePrefix
                    .trim()
                    .toUpperCase()
                    .replace(/[^A-Z0-9-]/g, '')
                    .slice(0, 12) || 'KN-INV'
                : current.deskPortal.invoicePrefix,
            upiId:
              typeof incoming.deskPortal.upiQrConfig?.upiId === 'string'
                ? incoming.deskPortal.upiQrConfig.upiId.trim().slice(0, 120)
                : typeof incoming.deskPortal.upiId === 'string'
                  ? incoming.deskPortal.upiId.trim().slice(0, 120)
                  : current.deskPortal.upiId,
            upiMerchantName:
              typeof incoming.deskPortal.upiQrConfig?.merchantName === 'string'
                ? incoming.deskPortal.upiQrConfig.merchantName.trim().slice(0, 120)
                : typeof incoming.deskPortal.upiMerchantName === 'string'
                  ? incoming.deskPortal.upiMerchantName.trim().slice(0, 120)
                  : current.deskPortal.upiMerchantName,
            upiQrConfig: (() => {
              const prevQ =
                current.deskPortal.upiQrConfig || DEFAULT_CMS_CONFIG.deskPortal.upiQrConfig!;
              const inQ = incoming.deskPortal?.upiQrConfig;
              const upiId =
                typeof inQ?.upiId === 'string'
                  ? inQ.upiId.trim().slice(0, 120)
                  : typeof incoming.deskPortal?.upiId === 'string'
                    ? incoming.deskPortal.upiId.trim().slice(0, 120)
                    : prevQ.upiId;
              const merchantName =
                typeof inQ?.merchantName === 'string'
                  ? inQ.merchantName.trim().slice(0, 120)
                  : typeof incoming.deskPortal?.upiMerchantName === 'string'
                    ? incoming.deskPortal.upiMerchantName.trim().slice(0, 120)
                    : prevQ.merchantName;
              const customQrRaw =
                typeof inQ?.customQrDataUrl === 'string' ? inQ.customQrDataUrl.trim() : prevQ.customQrDataUrl;
              const safeCustomQr =
                customQrRaw === '' ||
                (customQrRaw.startsWith('data:image/') && customQrRaw.length <= 240000)
                  ? customQrRaw
                  : prevQ.customQrDataUrl;
              return {
                enabled: inQ ? inQ.enabled !== false : prevQ.enabled,
                upiId,
                merchantName,
                merchantCode:
                  typeof inQ?.merchantCode === 'string'
                    ? inQ.merchantCode.trim().replace(/[^0-9]/g, '').slice(0, 16)
                    : prevQ.merchantCode,
                transactionNote:
                  typeof inQ?.transactionNote === 'string'
                    ? inQ.transactionNote.trim().slice(0, 80)
                    : prevQ.transactionNote,
                qrMode:
                  inQ?.qrMode === 'static_qr' || inQ?.qrMode === 'custom_uploaded'
                    ? inQ.qrMode
                    : 'dynamic_amount',
                customQrDataUrl: safeCustomQr,
                showOnBillForm: inQ ? inQ.showOnBillForm !== false : prevQ.showOnBillForm,
                showOnBalanceModal: inQ
                  ? inQ.showOnBalanceModal !== false
                  : prevQ.showOnBalanceModal,
                showOnReceipt: inQ ? inQ.showOnReceipt !== false : prevQ.showOnReceipt,
                instructions:
                  typeof inQ?.instructions === 'string'
                    ? inQ.instructions.trim().slice(0, 240)
                    : prevQ.instructions,
              };
            })(),
            features: {
              ...current.deskPortal.features,
              ...(incoming.deskPortal.features || {}),
            },
            serviceFees: Array.isArray(incoming.deskPortal.serviceFees)
              ? incoming.deskPortal.serviceFees.slice(0, 30).map((sf) => ({
                  serviceId: String(sf.serviceId || '').slice(0, 60),
                  singleSessionFee: clampMoney(sf.singleSessionFee, 50000),
                  fiveSessionPackageFee: clampMoney(sf.fiveSessionPackageFee, 200000),
                  tenSessionPackageFee: clampMoney(sf.tenSessionPackageFee, 400000),
                }))
              : current.deskPortal.serviceFees,
            billingProcedures: Array.isArray(incoming.deskPortal.billingProcedures)
              ? incoming.deskPortal.billingProcedures.slice(0, 40).map((bp, idx) => ({
                  id:
                    typeof bp.id === 'string' && bp.id.trim()
                      ? bp.id.trim().slice(0, 50)
                      : `proc-${idx + 1}`,
                  label:
                    typeof bp.label === 'string' && bp.label.trim()
                      ? bp.label.trim().slice(0, 100)
                      : 'Physiotherapy Procedure',
                  category:
                    typeof bp.category === 'string' && bp.category.trim()
                      ? bp.category.trim().slice(0, 40)
                      : 'General',
                  defaultPrice: clampMoney(bp.defaultPrice, 100000),
                }))
              : current.deskPortal.billingProcedures,
            assessmentTypes: Array.isArray(incoming.deskPortal.assessmentTypes)
              ? incoming.deskPortal.assessmentTypes
                  .slice(0, 20)
                  .map((t) => String(t || '').trim().slice(0, 80))
                  .filter(Boolean)
              : current.deskPortal.assessmentTypes,
          }
        : current.deskPortal,
      services: sanitizedServices,
      fracturePhases: Array.isArray(incoming.fracturePhases)
        ? incoming.fracturePhases.slice(0, 8)
        : current.fracturePhases,
      bodyZones: Array.isArray(incoming.bodyZones)
        ? incoming.bodyZones.slice(0, 20)
        : current.bodyZones,
      timeSlots: Array.isArray(incoming.timeSlots)
        ? incoming.timeSlots.slice(0, 24)
        : current.timeSlots,
      showcaseTestimonials: Array.isArray(incoming.showcaseTestimonials)
        ? incoming.showcaseTestimonials.slice(0, 30)
        : current.showcaseTestimonials,
      updatedAt: new Date().toISOString(),
    };

    writeCmsConfig(nextConfig);
    res.json(nextConfig);
  });

  app.post('/api/admin/clinic-content/reset', requireAdminToken, (_req, res) => {
    const resetConfig: ClinicCmsConfig = {
      ...DEFAULT_CMS_CONFIG,
      updatedAt: new Date().toISOString(),
    };
    writeCmsConfig(resetConfig);
    res.json(resetConfig);
  });

  // =========================================================================
  // Clinic Front-Desk Portal Auth & Admin Oversight Routes
  // =========================================================================

  app.get('/api/desk/auth-status', (_req, res) => {
    const cms = readCmsConfig();
    const envManaged = isEnvDeskPasswordConfigured();
    const stored = readStoredDeskCredential();
    res.json({
      enabled: cms.deskPortal?.enabled !== false,
      configured: envManaged || Boolean(stored),
      envManaged,
      defaultUsernameHint: envManaged
        ? getEnvDeskUsername()
        : stored?.username || 'Reception Desk',
    });
  });

  app.post('/api/desk/bootstrap', (req, res) => {
    const cms = readCmsConfig();
    if (cms.deskPortal?.enabled === false) {
      res.status(403).json({ error: 'Clinic Front-Desk portal is disabled by Doctor/Owner.' });
      return;
    }
    if (isEnvDeskPasswordConfigured() || readStoredDeskCredential() !== null) {
      res.status(409).json({
        error: 'Front-desk credentials are already configured. Please sign in.',
      });
      return;
    }
    const body = req.body as { username?: unknown; password?: unknown };
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (username.length < 2 || username.length > 80) {
      res.status(400).json({ error: 'Staff username must be 2–80 characters.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Staff passcode must be 6–128 characters.' });
      return;
    }
    const { salt, hash } = hashPassword(password);
    const now = new Date().toISOString();
    writeStoredDeskCredential({ username, salt, hash, createdAt: now, updatedAt: now });
    res.status(201).json({
      token: signSessionToken(username, 'desk'),
      username,
      role: 'desk',
    });
  });

  app.post('/api/desk/login', (req, res) => {
    const cms = readCmsConfig();
    if (cms.deskPortal?.enabled === false) {
      res.status(403).json({ error: 'Clinic Front-Desk portal is disabled by Doctor/Owner.' });
      return;
    }
    const body = req.body as { username?: unknown; password?: unknown };
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password) {
      res.status(400).json({ error: 'Username and passcode are required.' });
      return;
    }

    if (isEnvDeskPasswordConfigured()) {
      const envUser = getEnvDeskUsername();
      const envPass = (process.env.DESK_PASSCODE || '').trim();
      if (!constantTimeMatch(username, envUser) || !constantTimeMatch(password, envPass)) {
        res.status(401).json({ error: 'Invalid front-desk credentials.' });
        return;
      }
      res.json({ token: signSessionToken(envUser, 'desk'), username: envUser, role: 'desk' });
      return;
    }

    const stored = readStoredDeskCredential();
    if (!stored) {
      res.status(428).json({ error: 'Front-desk passcode has not been initialized yet.' });
      return;
    }
    if (
      !constantTimeMatch(username, stored.username) ||
      !verifyPasswordHash(password, stored.salt, stored.hash)
    ) {
      res.status(401).json({ error: 'Invalid front-desk credentials.' });
      return;
    }
    res.json({
      token: signSessionToken(stored.username, 'desk'),
      username: stored.username,
      role: 'desk',
    });
  });

  // Seamless cross-device & publish-safe Front-Desk Google sign-in for authorized clinic accounts
  app.post('/api/desk/google-login', async (req, res) => {
    const cms = readCmsConfig();
    if (cms.deskPortal?.enabled === false) {
      res.status(403).json({ error: 'Clinic Front-Desk portal is disabled by Doctor/Owner.' });
      return;
    }
    const body = (req.body || {}) as { idToken?: unknown };
    const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
    if (!idToken) {
      res.status(400).json({ error: 'Google ID token is required.' });
      return;
    }
    try {
      const specialist = await verifyFirebaseSpecialistIdToken(idToken);
      res.json({
        token: signSessionToken(specialist.email, 'desk'),
        username: specialist.name,
        email: specialist.email,
        role: 'desk',
        authMethod: 'google',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google verification failed.';
      res.status(403).json({ error: msg });
    }
  });

  // Doctor & Owner can set or reset Front-Desk staff credentials directly from Admin Portal
  app.post('/api/admin/desk-credentials', requireAdminToken, (req, res) => {
    if (isEnvDeskPasswordConfigured()) {
      res.status(400).json({
        error: 'Desk credentials are currently controlled via DESK_USERNAME / DESK_PASSCODE secrets.',
      });
      return;
    }
    const body = req.body as { username?: unknown; password?: unknown };
    const username =
      typeof body.username === 'string' && body.username.trim()
        ? body.username.trim()
        : 'Reception Desk';
    const password = typeof body.password === 'string' ? body.password : '';
    if (username.length < 2 || username.length > 80) {
      res.status(400).json({ error: 'Staff username must be 2–80 characters.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Staff passcode must be 6–128 characters.' });
      return;
    }
    const prev = readStoredDeskCredential();
    const { salt, hash } = hashPassword(password);
    const now = new Date().toISOString();
    writeStoredDeskCredential({
      username,
      salt,
      hash,
      createdAt: prev?.createdAt || now,
      updatedAt: now,
    });
    res.json({ configured: true, username });
  });

  // PII-free slot availability feed from Clinic Desk so online patient booking avoids double-booking
  app.get('/api/public/desk-slot-locks', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    const store = readDeskStore();
    const locks: { appointmentDate: string; slotKey: string; lockType: 'booked' | 'blocked' }[] = [];
    for (const blk of store.slotBlocks) {
      locks.push({
        appointmentDate: blk.appointmentDate,
        slotKey: blk.slotKey,
        lockType: 'blocked',
      });
    }
    for (const b of store.bookings) {
      if (b.queueStatus !== 'cancelled') {
        locks.push({
          appointmentDate: b.appointmentDate,
          slotKey: b.slotKey,
          lockType: 'booked',
        });
      }
    }
    res.json({ locks });
  });

  // Desk snapshot (requires Desk or Doctor/Owner token)
  app.get('/api/desk/snapshot', requireDeskOrAdminToken, (_req, res) => {
    const store = readDeskStore();
    res.json(store);
  });

  // Admin snapshot for Doctor & Owner billing audit
  app.get('/api/admin/desk/snapshot', requireAdminToken, (_req, res) => {
    const store = readDeskStore();
    res.json(store);
  });

  // Cloud / Local Backup Hydration Endpoint (repopulates ephemeral server store after restarts)
  const mergeListById = <T extends { id: string; createdAt?: string; updatedAt?: string }>(
    current: T[] | undefined,
    incoming: T[] | undefined,
    deletedIds?: string[]
  ): T[] => {
    const skip = deletedIds && deletedIds.length > 0 ? new Set(deletedIds) : null;
    const map = new Map<string, T>();
    for (const item of current || []) {
      if (item?.id && (!skip || !skip.has(item.id))) map.set(item.id, item);
    }
    for (const item of incoming || []) {
      if (!item?.id || (skip && skip.has(item.id))) continue;
      const prev = map.get(item.id);
      if (!prev) {
        map.set(item.id, item);
      } else {
        const pTime = Date.parse(prev.updatedAt || prev.createdAt || '') || 0;
        const iTime = Date.parse(item.updatedAt || item.createdAt || '') || 0;
        if (iTime >= pTime) {
          map.set(item.id, item);
        }
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  };

  app.post('/api/desk/hydrate', requireDeskOrAdminToken, (req, res) => {
    const body = (req.body || {}) as Partial<DeskStoreSnapshot>;
    const store = readDeskStore();
    const deletedIds = mergeDeletedIds(
      normalizeDeletedIds(store.deletedIds),
      normalizeDeletedIds(body.deletedIds)
    );
    const merged: DeskStoreSnapshot = {
      patients: mergeListById(
        store.patients,
        Array.isArray(body.patients) ? body.patients : undefined,
        deletedIds.patients
      ),
      bookings: mergeListById(
        store.bookings,
        Array.isArray(body.bookings) ? body.bookings : undefined,
        deletedIds.bookings
      ),
      slotBlocks: mergeListById(
        store.slotBlocks,
        Array.isArray(body.slotBlocks) ? body.slotBlocks : undefined,
        deletedIds.slotBlocks
      ),
      invoices: mergeListById(
        store.invoices,
        Array.isArray(body.invoices) ? body.invoices : undefined,
        deletedIds.invoices
      ),
      clinicalNotes: mergeListById(
        store.clinicalNotes,
        Array.isArray(body.clinicalNotes) ? body.clinicalNotes : undefined,
        deletedIds.clinicalNotes
      ),
      expenses: mergeListById(
        store.expenses,
        Array.isArray(body.expenses) ? body.expenses : undefined,
        deletedIds.expenses
      ),
      incomes: mergeListById(
        store.incomes,
        Array.isArray(body.incomes) ? body.incomes : undefined,
        deletedIds.incomes
      ),
      inventory: mergeListById(
        store.inventory,
        Array.isArray(body.inventory) ? body.inventory : undefined,
        deletedIds.inventory
      ),
      initialAssessments: mergeListById(
        store.initialAssessments,
        Array.isArray(body.initialAssessments) ? body.initialAssessments : undefined,
        deletedIds.initialAssessments
      ),
      claimBills: mergeListById(
        store.claimBills,
        Array.isArray(body.claimBills) ? body.claimBills : undefined,
        deletedIds.claimBills
      ),
      billDues: mergeListById(
        store.billDues,
        Array.isArray(body.billDues) ? body.billDues : undefined,
        deletedIds.billDues
      ),
      deletedIds,
    };
    writeDeskStore(merged);
    res.json(merged);
  });

  // Register New Patient
  app.post('/api/desk/patients', requireDeskOrAdminToken, (req, res) => {
    const body = req.body as Partial<RegisteredPatient>;
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 100) : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 24) : '';
    if (fullName.length < 2 || phone.length < 7) {
      res.status(400).json({ error: 'Patient full name (min 2 chars) and phone number are required.' });
      return;
    }

    const store = readDeskStore();
    const nextNum = store.patients.length + 1;
    const now = new Date().toISOString();
    const totalSessions = Math.min(60, Math.max(1, Math.round(Number(body.totalSessions) || 1)));
    const completedSessions = Math.min(
      totalSessions,
      Math.max(0, Math.round(Number(body.completedSessions) || 0))
    );

    const dob = sanitizeDateOfBirth(body.dateOfBirth);
    const derivedAge = dob ? calcAgeFromDob(dob) : null;
    const finalAge = derivedAge ?? Math.min(115, Math.max(1, Math.round(Number(body.age) || 35)));
    const regDate = sanitizeRegistrationDate(body.registrationDate, todayLocalYmd());

    const record: RegisteredPatient = {
      id: crypto.randomUUID(),
      patientCode: `KN-PT-${String(nextNum).padStart(4, '0')}`,
      fullName,
      dateOfBirth: dob,
      age: finalAge,
      gender:
        body.gender === 'Male' || body.gender === 'Other' ? body.gender : 'Female',
      phone,
      email: typeof body.email === 'string' ? body.email.trim().slice(0, 140) : '',
      address: typeof body.address === 'string' ? body.address.trim().slice(0, 240) : '',
      referredBy: typeof body.referredBy === 'string' ? body.referredBy.trim().slice(0, 100) : '',
      primaryCondition:
        typeof body.primaryCondition === 'string'
          ? body.primaryCondition.trim().slice(0, 120)
          : '',
      serviceId:
        typeof body.serviceId === 'string' ? body.serviceId.trim().slice(0, 60) : 'neck-pain',
      painScore: Math.min(10, Math.max(1, Math.round(Number(body.painScore) || 5))),
      isPostFracture: Boolean(body.isPostFracture),
      medicalFlags:
        typeof body.medicalFlags === 'string' ? body.medicalFlags.trim().slice(0, 200) : '',
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 600) : '',
      packageName:
        typeof body.packageName === 'string' && body.packageName.trim()
          ? body.packageName.trim().slice(0, 80)
          : 'Single Evaluation',
      totalSessions,
      completedSessions,
      registrationDate: regDate,
      lastVisitDate:
        typeof body.lastVisitDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.lastVisitDate)
          ? body.lastVisitDate
          : regDate,
      createdAt: now,
      updatedAt: now,
    };

    store.patients = [record, ...store.patients];
    writeDeskStore(store);
    res.status(201).json(record);
  });

  // Add Custom Orthopedic Discipline from Clinic Desk Patient Registration
  app.post('/api/desk/disciplines', requireDeskOrAdminToken, (req, res) => {
    const body = (req.body || {}) as {
      title?: unknown;
      category?: unknown;
      showOnPublic?: unknown;
    };
    const rawTitle = typeof body.title === 'string' ? body.title.trim().slice(0, 100) : '';
    if (rawTitle.length < 2) {
      res.status(400).json({ error: 'Custom orthopedic discipline name must be at least 2 characters.' });
      return;
    }
    const category: 'spine' | 'limbs' | 'fracture' =
      body.category === 'spine' || body.category === 'fracture' ? body.category : 'limbs';

    const current = readCmsConfig();
    const existing = current.services.find(
      (s) => s.title.en.trim().toLowerCase() === rawTitle.toLowerCase()
    );
    if (existing) {
      res.json({ service: existing, cms: current, alreadyExists: true });
      return;
    }
    if (current.services.length >= 50) {
      res.status(400).json({ error: 'Maximum 50 orthopedic disciplines reached.' });
      return;
    }

    const slug = rawTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const id = `${slug || 'custom-ortho'}-${Date.now().toString(36).slice(-4)}`.slice(0, 60);
    const numStr = String(current.services.length + 1).padStart(2, '0');
    const created: ManagedService = {
      id,
      number: numStr,
      category,
      bodyZoneId: category === 'spine' ? 'spine' : 'knee',
      active: Boolean(body.showOnPublic),
      title: { en: rawTitle, ta: rawTitle, hi: rawTitle },
      subtitle: {
        en: 'Custom Clinic Orthopedic Discipline',
        ta: 'தனிப்பயன் எலும்பு பிசியோதெரபி',
        hi: 'कस्टम ऑर्थोपेडिक फिजियोथेरेपी',
      },
      description: {
        en: 'Custom orthopedic physiotherapy discipline added at Clinic Desk Patient Registration.',
        ta: 'சிகிச்சை மையப் பதிவில் சேர்க்கப்பட்ட சிறப்பு எலும்பு சிகிச்சைப் பிரிவு.',
        hi: 'क्लिनिक पंजीकरण में जोड़ा गया विशेष ऑर्थोपेडिक फिजियोथेरेपी विभाग।',
      },
      modalities: [
        { en: 'Targeted Physiotherapy', ta: 'இயன்முறை சிகிச்சை', hi: 'लक्षित फिजियोथेरेपी' },
        { en: 'Guided Rehabilitation', ta: 'மறுவாழ்வு பயிற்சி', hi: 'पुनर्वास अभ्यास' },
      ],
      recoveryWindow: { en: '3–6 Weeks', ta: '3–6 வாரங்கள்', hi: '3–6 सप्ताह' },
    };

    const nextConfig: ClinicCmsConfig = {
      ...current,
      services: [...current.services, created],
      updatedAt: new Date().toISOString(),
    };
    writeCmsConfig(nextConfig);
    res.status(201).json({ service: created, cms: nextConfig, alreadyExists: false });
  });

  // Update Patient Profile or Session Progress
  app.put('/api/desk/patients/:id', requireDeskOrAdminToken, (req, res) => {
    const store = readDeskStore();
    const idx = store.patients.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Patient record not found.' });
      return;
    }
    const existing = store.patients[idx];
    const body = req.body as Partial<RegisteredPatient>;
    const nextTotal =
      body.totalSessions !== undefined
        ? Math.min(10000, Math.max(1, Math.round(Number(body.totalSessions) || 1)))
        : existing.totalSessions;
    const nextCompleted =
      body.completedSessions !== undefined
        ? Math.min(10000, Math.max(0, Math.round(Number(body.completedSessions) || 0)))
        : existing.completedSessions;
    const effectiveTotal = Math.max(nextTotal, nextCompleted);

    const nextDob =
      body.dateOfBirth !== undefined
        ? sanitizeDateOfBirth(body.dateOfBirth)
        : existing.dateOfBirth || '';
    const dobAge = nextDob ? calcAgeFromDob(nextDob) : null;

    const updated: RegisteredPatient = {
      ...existing,
      fullName:
        typeof body.fullName === 'string' && body.fullName.trim().length >= 2
          ? body.fullName.trim().slice(0, 100)
          : existing.fullName,
      dateOfBirth: nextDob,
      age:
        dobAge !== null && body.dateOfBirth !== undefined
          ? dobAge
          : body.age !== undefined
            ? Math.min(115, Math.max(1, Math.round(Number(body.age) || existing.age)))
            : existing.age,
      gender:
        body.gender === 'Male' || body.gender === 'Female' || body.gender === 'Other'
          ? body.gender
          : existing.gender,
      phone:
        typeof body.phone === 'string' && body.phone.trim().length >= 7
          ? body.phone.trim().slice(0, 24)
          : existing.phone,
      email: typeof body.email === 'string' ? body.email.trim().slice(0, 140) : existing.email,
      address:
        typeof body.address === 'string' ? body.address.trim().slice(0, 240) : existing.address,
      referredBy:
        typeof body.referredBy === 'string'
          ? body.referredBy.trim().slice(0, 100)
          : existing.referredBy,
      primaryCondition:
        typeof body.primaryCondition === 'string'
          ? body.primaryCondition.trim().slice(0, 120)
          : existing.primaryCondition,
      serviceId:
        typeof body.serviceId === 'string' ? body.serviceId.trim().slice(0, 60) : existing.serviceId,
      painScore:
        body.painScore !== undefined
          ? Math.min(10, Math.max(1, Math.round(Number(body.painScore) || existing.painScore)))
          : existing.painScore,
      isPostFracture:
        body.isPostFracture !== undefined ? Boolean(body.isPostFracture) : existing.isPostFracture,
      medicalFlags:
        typeof body.medicalFlags === 'string'
          ? body.medicalFlags.trim().slice(0, 200)
          : existing.medicalFlags,
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 600) : existing.notes,
      packageName:
        typeof body.packageName === 'string' && body.packageName.trim()
          ? body.packageName.trim().slice(0, 80)
          : existing.packageName,
      totalSessions: effectiveTotal,
      completedSessions: nextCompleted,
      registrationDate:
        body.registrationDate !== undefined
          ? sanitizeRegistrationDate(
              body.registrationDate,
              existing.registrationDate || existing.createdAt?.slice(0, 10) || todayLocalYmd()
            )
          : existing.registrationDate || existing.createdAt?.slice(0, 10) || todayLocalYmd(),
      lastVisitDate:
        typeof body.lastVisitDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.lastVisitDate)
          ? body.lastVisitDate
          : existing.lastVisitDate,
      updatedAt: new Date().toISOString(),
    };

    store.patients[idx] = updated;
    writeDeskStore(store);
    res.json(updated);
  });

  const removePatientsFromStore = (
    store: DeskStoreSnapshot,
    targetIds: Set<string>,
    cascade: boolean
  ) => {
    const matchedPatients = store.patients.filter((p) => targetIds.has(p.id));
    if (matchedPatients.length === 0) {
      // Still tombstone requested IDs so stale cloud copies cannot resurrect deleted patients
      if (targetIds.size > 0) {
        addDeletedIds(store, 'patients', Array.from(targetIds));
      }
      return {
        deletedCount: 0,
        removedLinked: { assessments: 0, notes: 0, bookings: 0, invoices: 0 },
        removedIds: {
          patients: Array.from(targetIds),
          initialAssessments: [] as string[],
          clinicalNotes: [] as string[],
          bookings: [] as string[],
          invoices: [] as string[],
        },
      };
    }
    const targetCodes = new Set(
      matchedPatients.map((p) => p.patientCode).filter((code) => Boolean(code))
    );
    const removedPatientIds = matchedPatients.map((p) => p.id);
    store.patients = store.patients.filter((p) => !targetIds.has(p.id));
    addDeletedIds(store, 'patients', removedPatientIds);

    const removedAssessmentIds: string[] = [];
    const removedNoteIds: string[] = [];
    const removedBookingIds: string[] = [];
    const removedInvoiceIds: string[] = [];

    if (cascade) {
      const matchesRecord = (rec: { patientId?: string; patientCode?: string }) =>
        Boolean(rec.patientId && targetIds.has(rec.patientId)) ||
        Boolean(rec.patientCode && targetCodes.has(rec.patientCode));

      const nextIa: InitialAssessmentRecord[] = [];
      for (const ia of store.initialAssessments || []) {
        if (matchesRecord(ia)) removedAssessmentIds.push(ia.id);
        else nextIa.push(ia);
      }
      store.initialAssessments = nextIa;
      addDeletedIds(store, 'initialAssessments', removedAssessmentIds);

      const nextNotes: ClinicalNoteRecord[] = [];
      for (const n of store.clinicalNotes || []) {
        if (matchesRecord(n)) removedNoteIds.push(n.id);
        else nextNotes.push(n);
      }
      store.clinicalNotes = nextNotes;
      addDeletedIds(store, 'clinicalNotes', removedNoteIds);

      const nextBookings: DeskBookingRecord[] = [];
      for (const b of store.bookings) {
        if (b.patientId && targetIds.has(b.patientId)) removedBookingIds.push(b.id);
        else nextBookings.push(b);
      }
      store.bookings = nextBookings;
      addDeletedIds(store, 'bookings', removedBookingIds);

      const nextInvoices: PatientInvoiceRecord[] = [];
      for (const inv of store.invoices) {
        if (matchesRecord(inv)) removedInvoiceIds.push(inv.id);
        else nextInvoices.push(inv);
      }
      store.invoices = nextInvoices;
      addDeletedIds(store, 'invoices', removedInvoiceIds);
    }

    return {
      deletedCount: matchedPatients.length,
      removedLinked: {
        assessments: removedAssessmentIds.length,
        notes: removedNoteIds.length,
        bookings: removedBookingIds.length,
        invoices: removedInvoiceIds.length,
      },
      removedIds: {
        patients: removedPatientIds,
        initialAssessments: removedAssessmentIds,
        clinicalNotes: removedNoteIds,
        bookings: removedBookingIds,
        invoices: removedInvoiceIds,
      },
    };
  };

  app.post('/api/desk/patients/bulk-delete', requireDeskOrAdminToken, (req, res) => {
    const body = req.body as { mode?: unknown; ids?: unknown; cascade?: unknown };
    const mode = body?.mode === 'all' ? 'all' : 'selected';
    const cascade = body?.cascade !== false;
    const store = readDeskStore();

    const targetIds =
      mode === 'all'
        ? new Set(store.patients.map((p) => p.id))
        : new Set(
            Array.isArray(body?.ids)
              ? body.ids.filter((id): id is string => typeof id === 'string' && id.length > 0)
              : []
          );

    const result = removePatientsFromStore(store, targetIds, cascade);
    writeDeskStore(store);
    res.json({
      deletedCount: result.deletedCount,
      remainingPatients: store.patients.length,
      removedLinked: result.removedLinked,
      removedIds: result.removedIds,
    });
  });

  app.post('/api/admin/desk/patients/bulk-delete', requireAdminToken, (req, res) => {
    const body = req.body as { mode?: unknown; ids?: unknown; cascade?: unknown };
    const mode = body?.mode === 'all' ? 'all' : 'selected';
    const cascade = body?.cascade !== false;
    const store = readDeskStore();

    const targetIds =
      mode === 'all'
        ? new Set(store.patients.map((p) => p.id))
        : new Set(
            Array.isArray(body?.ids)
              ? body.ids.filter((id): id is string => typeof id === 'string' && id.length > 0)
              : []
          );

    const result = removePatientsFromStore(store, targetIds, cascade);
    writeDeskStore(store);
    res.json({
      deletedCount: result.deletedCount,
      remainingPatients: store.patients.length,
      removedLinked: result.removedLinked,
      removedIds: result.removedIds,
    });
  });

  app.delete('/api/desk/patients/:id', requireDeskOrAdminToken, (req, res) => {
    const store = readDeskStore();
    const cascade =
      req.query.cascade === 'true' ||
      (req.body && typeof req.body === 'object' && (req.body as { cascade?: unknown }).cascade === true);
    const result = removePatientsFromStore(store, new Set([req.params.id]), Boolean(cascade));
    writeDeskStore(store);
    res.json({
      deleted: true,
      removedLinked: result.removedLinked,
      removedIds: result.removedIds,
    });
  });

  app.delete('/api/admin/desk/patients/:id', requireAdminToken, (req, res) => {
    const store = readDeskStore();
    const cascade =
      req.query.cascade === 'true' ||
      (req.body && typeof req.body === 'object' && (req.body as { cascade?: unknown }).cascade === true);
    const result = removePatientsFromStore(store, new Set([req.params.id]), Boolean(cascade));
    writeDeskStore(store);
    res.json({
      deleted: true,
      removedLinked: result.removedLinked,
      removedIds: result.removedIds,
    });
  });

  // Walk-In / Front-Desk Slot Booking
  app.post('/api/desk/bookings', requireDeskOrAdminToken, (req, res) => {
    const body = req.body as Partial<DeskBookingRecord>;
    const patientName =
      typeof body.patientName === 'string' ? body.patientName.trim().slice(0, 100) : '';
    const patientPhone =
      typeof body.patientPhone === 'string' ? body.patientPhone.trim().slice(0, 24) : '';
    const appointmentDate =
      typeof body.appointmentDate === 'string' ? body.appointmentDate.trim() : '';
    const slotKey = typeof body.slotKey === 'string' ? body.slotKey.trim() : '';
    const timeSlot = typeof body.timeSlot === 'string' ? body.timeSlot.trim() : '';

    if (
      patientName.length < 2 ||
      patientPhone.length < 7 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate) ||
      !slotKey ||
      !timeSlot
    ) {
      res.status(400).json({ error: 'Valid patient name, phone, date, and slot are required.' });
      return;
    }

    const store = readDeskStore();
    const isBlocked = store.slotBlocks.some(
      (b) => b.appointmentDate === appointmentDate && b.slotKey === slotKey
    );
    const isAlreadyBooked = store.bookings.some(
      (b) =>
        b.appointmentDate === appointmentDate &&
        b.slotKey === slotKey &&
        b.queueStatus !== 'cancelled'
    );
    if (isBlocked || isAlreadyBooked) {
      res.status(409).json({ error: 'That time slot is blocked or already booked.' });
      return;
    }

    const now = new Date().toISOString();
    const bookingCode = `KN-DSK-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const record: DeskBookingRecord = {
      id: crypto.randomUUID(),
      bookingCode,
      patientId: typeof body.patientId === 'string' ? body.patientId : undefined,
      patientName,
      patientPhone,
      serviceId: typeof body.serviceId === 'string' ? body.serviceId.slice(0, 60) : 'neck-pain',
      serviceTitle:
        typeof body.serviceTitle === 'string'
          ? body.serviceTitle.trim().slice(0, 120)
          : 'Orthopedic Physiotherapy',
      appointmentDate,
      timeSlot,
      slotKey,
      visitType:
        body.visitType === 'Phone Desk' ||
        body.visitType === 'Home Visit' ||
        body.visitType === 'Follow-Up'
          ? body.visitType
          : 'Walk-In',
      queueStatus: 'checked_in',
      painScore: Math.min(10, Math.max(1, Math.round(Number(body.painScore) || 5))),
      isPostFracture: Boolean(body.isPostFracture),
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 600) : '',
      createdAt: now,
      updatedAt: now,
    };

    store.bookings = [record, ...store.bookings];
    writeDeskStore(store);
    res.status(201).json(record);
  });

  app.patch('/api/desk/bookings/:id', requireDeskOrAdminToken, (req: AuthedRequest, res) => {
    const store = readDeskStore();
    const idx = store.bookings.findIndex((b) => b.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Booking record not found.' });
      return;
    }
    const existing = store.bookings[idx];
    const body = req.body as Partial<DeskBookingRecord>;
    const allowedStatuses: QueueStatus[] = [
      'waiting',
      'checked_in',
      'in_session',
      'completed',
      'cancelled',
    ];
    let nextStatus =
      body.queueStatus && allowedStatuses.includes(body.queueStatus)
        ? body.queueStatus
        : existing.queueStatus;

    let finalSubmitted = Boolean(existing.finalSubmitted);
    let finalSubmittedAt = existing.finalSubmittedAt || '';
    let finalSubmittedBy = existing.finalSubmittedBy || '';

    if (typeof body.finalSubmitted === 'boolean') {
      finalSubmitted = body.finalSubmitted;
      if (finalSubmitted) {
        nextStatus = 'completed';
        finalSubmittedAt =
          typeof body.finalSubmittedAt === 'string' && body.finalSubmittedAt.trim()
            ? body.finalSubmittedAt.trim().slice(0, 64)
            : existing.finalSubmittedAt || new Date().toISOString();
        finalSubmittedBy =
          typeof body.finalSubmittedBy === 'string' && body.finalSubmittedBy.trim()
            ? body.finalSubmittedBy.trim().slice(0, 100)
            : existing.finalSubmittedBy || req.adminSession?.sub || 'Reception Desk';
      } else {
        finalSubmittedAt = '';
        finalSubmittedBy = '';
      }
    }

    const updated: DeskBookingRecord = {
      ...existing,
      queueStatus: nextStatus,
      finalSubmitted,
      finalSubmittedAt: finalSubmittedAt || undefined,
      finalSubmittedBy: finalSubmittedBy || undefined,
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 600) : existing.notes,
      updatedAt: new Date().toISOString(),
    };
    store.bookings[idx] = updated;
    writeDeskStore(store);
    res.json(updated);
  });

  app.put('/api/desk/bookings/:id', requireDeskOrAdminToken, (req, res) => {
    const store = readDeskStore();
    const idx = store.bookings.findIndex((b) => b.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Booking record not found.' });
      return;
    }
    const existing = store.bookings[idx];
    const body = req.body as Partial<DeskBookingRecord>;

    const nextDate =
      typeof body.appointmentDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.appointmentDate)
        ? body.appointmentDate
        : existing.appointmentDate;
    const nextSlotKey =
      typeof body.slotKey === 'string' && body.slotKey.trim()
        ? body.slotKey.trim()
        : existing.slotKey;
    const nextTimeSlot =
      typeof body.timeSlot === 'string' && body.timeSlot.trim()
        ? body.timeSlot.trim()
        : existing.timeSlot;

    const allowedStatuses: QueueStatus[] = [
      'waiting',
      'checked_in',
      'in_session',
      'completed',
      'cancelled',
    ];
    const nextStatus =
      body.queueStatus && allowedStatuses.includes(body.queueStatus)
        ? body.queueStatus
        : existing.queueStatus;

    if (
      nextStatus !== 'cancelled' &&
      (nextDate !== existing.appointmentDate || nextSlotKey !== existing.slotKey)
    ) {
      const blocked = store.slotBlocks.some(
        (b) => b.appointmentDate === nextDate && b.slotKey === nextSlotKey
      );
      const conflict = store.bookings.some(
        (b) =>
          b.id !== existing.id &&
          b.appointmentDate === nextDate &&
          b.slotKey === nextSlotKey &&
          b.queueStatus !== 'cancelled'
      );
      if (blocked || conflict) {
        res.status(409).json({ error: 'Target date/time slot is blocked or already booked.' });
        return;
      }
    }

    const updated: DeskBookingRecord = {
      ...existing,
      patientId: typeof body.patientId === 'string' ? body.patientId : existing.patientId,
      patientName:
        typeof body.patientName === 'string' && body.patientName.trim().length >= 2
          ? body.patientName.trim().slice(0, 100)
          : existing.patientName,
      patientPhone:
        typeof body.patientPhone === 'string' && body.patientPhone.trim().length >= 7
          ? body.patientPhone.trim().slice(0, 24)
          : existing.patientPhone,
      serviceId:
        typeof body.serviceId === 'string' && body.serviceId.trim()
          ? body.serviceId.trim().slice(0, 60)
          : existing.serviceId,
      serviceTitle:
        typeof body.serviceTitle === 'string' && body.serviceTitle.trim()
          ? body.serviceTitle.trim().slice(0, 120)
          : existing.serviceTitle,
      appointmentDate: nextDate,
      timeSlot: nextTimeSlot,
      slotKey: nextSlotKey,
      visitType:
        body.visitType === 'Phone Desk' ||
        body.visitType === 'Home Visit' ||
        body.visitType === 'Follow-Up' ||
        body.visitType === 'Walk-In'
          ? body.visitType
          : existing.visitType,
      queueStatus: nextStatus,
      painScore:
        body.painScore !== undefined
          ? Math.min(10, Math.max(1, Math.round(Number(body.painScore) || existing.painScore)))
          : existing.painScore,
      isPostFracture:
        body.isPostFracture !== undefined ? Boolean(body.isPostFracture) : existing.isPostFracture,
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 600) : existing.notes,
      finalSubmitted:
        typeof body.finalSubmitted === 'boolean'
          ? body.finalSubmitted
          : Boolean(existing.finalSubmitted),
      finalSubmittedAt:
        typeof body.finalSubmitted === 'boolean'
          ? body.finalSubmitted
            ? existing.finalSubmittedAt || new Date().toISOString()
            : undefined
          : existing.finalSubmittedAt,
      finalSubmittedBy:
        typeof body.finalSubmitted === 'boolean'
          ? body.finalSubmitted
            ? existing.finalSubmittedBy || 'Reception Desk'
            : undefined
          : existing.finalSubmittedBy,
      updatedAt: new Date().toISOString(),
    };

    store.bookings[idx] = updated;
    writeDeskStore(store);
    res.json(updated);
  });

  app.delete('/api/desk/bookings/:id', requireDeskOrAdminToken, (req, res) => {
    const store = readDeskStore();
    store.bookings = store.bookings.filter((b) => b.id !== req.params.id);
    addDeletedIds(store, 'bookings', [req.params.id]);
    writeDeskStore(store);
    res.json({ deleted: true });
  });

  app.post('/api/desk/slot-blocks/toggle', requireDeskOrAdminToken, (req, res) => {
    const body = req.body as {
      appointmentDate?: unknown;
      slotKey?: unknown;
      timeSlot?: unknown;
      reason?: unknown;
    };
    const appointmentDate =
      typeof body.appointmentDate === 'string' ? body.appointmentDate.trim() : '';
    const slotKey = typeof body.slotKey === 'string' ? body.slotKey.trim() : '';
    const timeSlot = typeof body.timeSlot === 'string' ? body.timeSlot.trim() : '';
    const reason =
      typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim().slice(0, 120)
        : 'Held by Clinic Desk';

    if (!/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate) || !slotKey || !timeSlot) {
      res.status(400).json({ error: 'Valid date and slot are required.' });
      return;
    }

    const store = readDeskStore();
    const blockId = `${appointmentDate}_${slotKey}`;
    const existingIdx = store.slotBlocks.findIndex((b) => b.id === blockId);

    if (existingIdx !== -1) {
      store.slotBlocks.splice(existingIdx, 1);
      addDeletedIds(store, 'slotBlocks', [blockId]);
      writeDeskStore(store);
      res.json({ blocked: false, slotBlocks: store.slotBlocks });
      return;
    }

    removeDeletedIds(store, 'slotBlocks', [blockId]);
    const newBlock: DeskSlotBlock = {
      id: blockId,
      appointmentDate,
      timeSlot,
      slotKey,
      reason,
      createdAt: new Date().toISOString(),
    };
    store.slotBlocks = [newBlock, ...store.slotBlocks];
    writeDeskStore(store);
    res.json({ blocked: true, slotBlocks: store.slotBlocks });
  });

  app.patch('/api/desk/slot-blocks/:id', requireDeskOrAdminToken, (req, res) => {
    const store = readDeskStore();
    const idx = store.slotBlocks.findIndex((b) => b.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Slot block not found.' });
      return;
    }
    const body = req.body as { reason?: unknown };
    const reason =
      typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim().slice(0, 120)
        : store.slotBlocks[idx].reason;
    store.slotBlocks[idx] = { ...store.slotBlocks[idx], reason };
    writeDeskStore(store);
    res.json(store.slotBlocks[idx]);
  });

  // Patient Amount & Invoice Billing Creation
  app.post('/api/desk/invoices', requireDeskOrAdminToken, (req: AuthedRequest, res) => {
    const cms = readCmsConfig();
    const body = req.body as Partial<PatientInvoiceRecord>;
    const patientName =
      typeof body.patientName === 'string' ? body.patientName.trim().slice(0, 100) : '';
    if (patientName.length < 2) {
      res.status(400).json({ error: 'Patient name is required for billing.' });
      return;
    }

    const rawItems = Array.isArray(body.items) ? body.items.slice(0, 15) : [];
    const items: InvoiceLineItem[] = rawItems
      .map((item) => {
        const qty = Math.min(30, Math.max(1, Math.round(Number(item.qty) || 1)));
        const unitPrice = clampMoney(item.unitPrice, 200000);
        return {
          description:
            typeof item.description === 'string' && item.description.trim()
              ? item.description.trim().slice(0, 120)
              : 'Physiotherapy Charge',
          qty,
          unitPrice,
          total: Math.round(qty * unitPrice * 100) / 100,
        };
      })
      .filter((i) => i.total >= 0);

    if (items.length === 0) {
      res.status(400).json({ error: 'At least one billing line item is required.' });
      return;
    }

    const subtotal = Math.round(items.reduce((acc, i) => acc + i.total, 0) * 100) / 100;
    const requestedDiscount = clampMoney(body.discountAmount, subtotal);
    const isAdminUser = req.adminSession?.role === 'admin';
    const maxAllowedDiscount = isAdminUser
      ? subtotal
      : cms.deskPortal?.allowDeskDiscounts
        ? Math.round(
            (subtotal * Math.min(100, Math.max(0, cms.deskPortal.maxDiscountPercent || 0))) / 100
          )
        : 0;
    const discountAmount = Math.min(subtotal, requestedDiscount, maxAllowedDiscount);
    const discountMode = body.discountMode === 'amount' ? 'amount' : 'percent';
    const discountPercent =
      subtotal > 0 ? Math.round(((discountAmount / subtotal) * 100) * 100) / 100 : 0;
    const taxable = Math.max(0, subtotal - discountAmount);
    const defaultTaxPct = Math.min(30, Math.max(0, Number(cms.deskPortal?.taxPercent) || 0));
    const taxPct =
      body.taxPercent !== undefined
        ? Math.min(30, Math.max(0, Number(body.taxPercent) || 0))
        : defaultTaxPct;
    const taxAmount = Math.round(((taxable * taxPct) / 100) * 100) / 100;
    const totalAmount = Math.round((taxable + taxAmount) * 100) / 100;
    const amountPaid = Math.min(totalAmount, clampMoney(body.amountPaid, totalAmount));
    const balanceDue = Math.max(0, Math.round((totalAmount - amountPaid) * 100) / 100);
    const paymentStatus =
      balanceDue <= 0 ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid';

    const allowedMethods: PaymentMethod[] = ['Cash', 'UPI', 'Card', 'Bank Transfer', 'Insurance'];
    const method =
      body.paymentMethod && allowedMethods.includes(body.paymentMethod)
        ? body.paymentMethod
        : 'Cash';

    const store = readDeskStore();
    const now = new Date().toISOString();
    const yr = now.slice(0, 4);
    const seq = String(store.invoices.length + 1).padStart(4, '0');
    const prefix = cms.deskPortal?.invoicePrefix || 'KN-INV';
    const initialRef =
      typeof body.initialReference === 'string' && body.initialReference.trim()
        ? body.initialReference.trim().slice(0, 80)
        : 'Initial Receipt';

    const record: PatientInvoiceRecord = {
      id: crypto.randomUUID(),
      invoiceNumber: `${prefix}-${yr}-${seq}`,
      patientId: typeof body.patientId === 'string' ? body.patientId : '',
      patientCode:
        typeof body.patientCode === 'string' ? body.patientCode.slice(0, 30) : 'WALK-IN',
      patientName,
      patientPhone:
        typeof body.patientPhone === 'string' ? body.patientPhone.trim().slice(0, 24) : '',
      serviceId: typeof body.serviceId === 'string' ? body.serviceId.slice(0, 60) : 'neck-pain',
      serviceTitle:
        typeof body.serviceTitle === 'string'
          ? body.serviceTitle.trim().slice(0, 120)
          : 'Orthopedic Physiotherapy',
      visitDate:
        typeof body.visitDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.visitDate)
          ? body.visitDate
          : todayLocalYmd(),
      dueDate:
        typeof body.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate)
          ? body.dueDate
          : undefined,
      packageType:
        body.packageType === '5-Session Pack' ||
        body.packageType === '10-Session Pack' ||
        body.packageType === 'Assessment Only' ||
        body.packageType === 'Home Visit' ||
        body.packageType === 'Custom Plan'
          ? body.packageType
          : 'Single Session',
      items,
      subtotal,
      discountMode,
      discountPercent,
      discountAmount,
      taxPercent: taxPct,
      taxAmount,
      totalAmount,
      amountPaid,
      balanceDue,
      paymentMethod: method,
      paymentStatus,
      referringDoctor:
        typeof body.referringDoctor === 'string'
          ? body.referringDoctor.trim().slice(0, 100)
          : '',
      initialReference: initialRef,
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : '',
      payments:
        amountPaid > 0
          ? [
              {
                id: crypto.randomUUID(),
                amount: amountPaid,
                method,
                reference: initialRef,
                recordedAt: now,
                recordedBy: req.adminSession?.sub || 'Clinic Desk',
              },
            ]
          : [],
      createdAt: now,
      updatedAt: now,
    };

    store.invoices = [record, ...store.invoices];
    writeDeskStore(store);
    res.status(201).json(record);
  });

  // Edit an existing Patient Invoice (recalculates totals & balance)
  app.put('/api/desk/invoices/:id', requireDeskOrAdminToken, (req: AuthedRequest, res) => {
    const cms = readCmsConfig();
    const store = readDeskStore();
    const idx = store.invoices.findIndex((inv) => inv.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const existing = store.invoices[idx];
    const body = req.body as Partial<PatientInvoiceRecord>;

    const rawItems = Array.isArray(body.items) ? body.items.slice(0, 20) : existing.items;
    const items: InvoiceLineItem[] = rawItems
      .map((item) => {
        const qty = Math.min(30, Math.max(1, Math.round(Number(item.qty) || 1)));
        const unitPrice = clampMoney(item.unitPrice, 200000);
        return {
          description:
            typeof item.description === 'string' && item.description.trim()
              ? item.description.trim().slice(0, 120)
              : 'Physiotherapy Charge',
          qty,
          unitPrice,
          total: Math.round(qty * unitPrice * 100) / 100,
        };
      })
      .filter((i) => i.total >= 0);

    if (items.length === 0) {
      res.status(400).json({ error: 'At least one billing line item is required.' });
      return;
    }

    const subtotal = Math.round(items.reduce((acc, i) => acc + i.total, 0) * 100) / 100;
    const requestedDiscount =
      body.discountAmount !== undefined
        ? clampMoney(body.discountAmount, subtotal)
        : existing.discountAmount;
    const isAdminUser = req.adminSession?.role === 'admin';
    const maxAllowedDiscount = isAdminUser
      ? subtotal
      : cms.deskPortal?.allowDeskDiscounts
        ? Math.round(
            (subtotal * Math.min(100, Math.max(0, cms.deskPortal.maxDiscountPercent || 0))) / 100
          )
        : 0;
    const discountAmount = Math.min(subtotal, requestedDiscount, maxAllowedDiscount);
    const discountMode =
      body.discountMode === 'amount' || body.discountMode === 'percent'
        ? body.discountMode
        : existing.discountMode || 'percent';
    const discountPercent =
      subtotal > 0 ? Math.round(((discountAmount / subtotal) * 100) * 100) / 100 : 0;

    const taxable = Math.max(0, subtotal - discountAmount);
    const taxPct =
      body.taxPercent !== undefined
        ? Math.min(30, Math.max(0, Number(body.taxPercent) || 0))
        : existing.taxPercent ?? Math.min(30, Math.max(0, Number(cms.deskPortal?.taxPercent) || 0));
    const taxAmount = Math.round(((taxable * taxPct) / 100) * 100) / 100;
    const totalAmount = Math.round((taxable + taxAmount) * 100) / 100;

    const amountPaid =
      body.amountPaid !== undefined
        ? Math.min(totalAmount, clampMoney(body.amountPaid, totalAmount))
        : Math.min(totalAmount, existing.amountPaid);

    const nextStatus =
      body.paymentStatus === 'void'
        ? 'void'
        : Math.max(0, Math.round((totalAmount - amountPaid) * 100) / 100) <= 0
          ? 'paid'
          : amountPaid > 0
            ? 'partial'
            : 'unpaid';
    const balanceDue =
      nextStatus === 'void'
        ? 0
        : Math.max(0, Math.round((totalAmount - amountPaid) * 100) / 100);

    const allowedMethods: PaymentMethod[] = ['Cash', 'UPI', 'Card', 'Bank Transfer', 'Insurance'];
    const method =
      body.paymentMethod && allowedMethods.includes(body.paymentMethod)
        ? body.paymentMethod
        : existing.paymentMethod;

    let updatedPayments = Array.isArray(existing.payments) ? [...existing.payments] : [];
    const totalRecordedPayments =
      Math.round(updatedPayments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0) * 100) / 100;
    const paidChanged =
      body.amountPaid !== undefined && Math.abs(amountPaid - totalRecordedPayments) > 0.009;
    const methodChanged =
      body.paymentMethod !== undefined && body.paymentMethod !== existing.paymentMethod;
    if (amountPaid <= 0) {
      updatedPayments = [];
    } else if (updatedPayments.length === 0) {
      updatedPayments = [
        {
          id: crypto.randomUUID(),
          amount: amountPaid,
          method,
          reference: existing.initialReference || existing.invoiceNumber,
          recordedAt: `${
            typeof body.visitDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.visitDate)
              ? body.visitDate
              : existing.visitDate
          }T12:00:00.000Z`,
          recordedBy: req.adminSession?.sub || 'Admin',
        },
      ];
    } else if (updatedPayments.length === 1 && (paidChanged || methodChanged)) {
      updatedPayments = [
        {
          ...updatedPayments[0],
          amount: amountPaid,
          method,
        },
      ];
    } else if (paidChanged && updatedPayments.length > 1) {
      const diff = Math.round((amountPaid - totalRecordedPayments) * 100) / 100;
      const last = updatedPayments[updatedPayments.length - 1];
      const nextLastAmt = Math.round((Number(last.amount) + diff) * 100) / 100;
      if (nextLastAmt > 0) {
        updatedPayments[updatedPayments.length - 1] = {
          ...last,
          amount: nextLastAmt,
          method: methodChanged ? method : last.method,
        };
      } else {
        updatedPayments = [
          {
            id: updatedPayments[0].id,
            amount: amountPaid,
            method,
            reference: existing.invoiceNumber,
            recordedAt: last.recordedAt || new Date().toISOString(),
            recordedBy: req.adminSession?.sub || 'Admin',
          },
        ];
      }
    }

    const updated: PatientInvoiceRecord = {
      ...existing,
      patientName:
        typeof body.patientName === 'string' && body.patientName.trim().length >= 2
          ? body.patientName.trim().slice(0, 100)
          : existing.patientName,
      patientPhone:
        typeof body.patientPhone === 'string'
          ? body.patientPhone.trim().slice(0, 24)
          : existing.patientPhone,
      serviceId:
        typeof body.serviceId === 'string' ? body.serviceId.slice(0, 60) : existing.serviceId,
      serviceTitle:
        typeof body.serviceTitle === 'string' && body.serviceTitle.trim()
          ? body.serviceTitle.trim().slice(0, 120)
          : existing.serviceTitle,
      visitDate:
        typeof body.visitDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.visitDate)
          ? body.visitDate
          : existing.visitDate,
      dueDate:
        typeof body.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate)
          ? body.dueDate
          : body.dueDate === ''
            ? undefined
            : existing.dueDate,
      packageType:
        body.packageType === '5-Session Pack' ||
        body.packageType === '10-Session Pack' ||
        body.packageType === 'Assessment Only' ||
        body.packageType === 'Home Visit' ||
        body.packageType === 'Custom Plan' ||
        body.packageType === 'Single Session'
          ? body.packageType
          : existing.packageType,
      items,
      subtotal,
      discountMode,
      discountPercent,
      discountAmount,
      taxPercent: taxPct,
      taxAmount,
      totalAmount,
      amountPaid,
      balanceDue,
      paymentMethod: method,
      paymentStatus: nextStatus,
      payments: updatedPayments,
      referringDoctor:
        typeof body.referringDoctor === 'string'
          ? body.referringDoctor.trim().slice(0, 100)
          : existing.referringDoctor,
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : existing.notes,
      updatedAt: new Date().toISOString(),
    };

    store.invoices[idx] = updated;
    writeDeskStore(store);
    res.json(updated);
  });

  app.delete('/api/desk/invoices/:id', requireDeskOrAdminToken, (req, res) => {
    const store = readDeskStore();
    store.invoices = store.invoices.filter((inv) => inv.id !== req.params.id);
    addDeletedIds(store, 'invoices', [req.params.id]);
    writeDeskStore(store);
    res.json({ deleted: true });
  });

  // Record installment or balance settlement on an existing patient bill
  app.post('/api/desk/invoices/:id/payment', requireDeskOrAdminToken, (req: AuthedRequest, res) => {
    const store = readDeskStore();
    const idx = store.invoices.findIndex((inv) => inv.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const existing = store.invoices[idx];
    if (existing.paymentStatus === 'void') {
      res.status(400).json({ error: 'Cannot record payment on a voided invoice.' });
      return;
    }
    const body = req.body as { amount?: unknown; method?: unknown; reference?: unknown };
    const addAmount = Math.min(existing.balanceDue, clampMoney(body.amount, existing.balanceDue));
    if (addAmount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      return;
    }

    const allowedMethods: PaymentMethod[] = ['Cash', 'UPI', 'Card', 'Bank Transfer', 'Insurance'];
    const method =
      typeof body.method === 'string' && allowedMethods.includes(body.method as PaymentMethod)
        ? (body.method as PaymentMethod)
        : existing.paymentMethod;
    const reference =
      typeof body.reference === 'string' && body.reference.trim()
        ? body.reference.trim().slice(0, 80)
        : 'Balance Settlement';

    const now = new Date().toISOString();
    const nextPaid = Math.round((existing.amountPaid + addAmount) * 100) / 100;
    const nextBalance = Math.max(0, Math.round((existing.totalAmount - nextPaid) * 100) / 100);
    const updated: PatientInvoiceRecord = {
      ...existing,
      amountPaid: nextPaid,
      balanceDue: nextBalance,
      paymentMethod: method,
      paymentStatus: nextBalance <= 0 ? 'paid' : 'partial',
      payments: [
        ...existing.payments,
        {
          id: crypto.randomUUID(),
          amount: addAmount,
          method,
          reference,
          recordedAt: now,
          recordedBy: req.adminSession?.sub || 'Clinic Desk',
        },
      ],
      updatedAt: now,
    };

    store.invoices[idx] = updated;
    writeDeskStore(store);
    res.json(updated);
  });

  // Void an erroneous invoice (Strictly Doctor & Owner Admin only)
  app.post('/api/admin/desk/invoices/:id/void', requireAdminToken, (req, res) => {
    const store = readDeskStore();
    const idx = store.invoices.findIndex((inv) => inv.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    store.invoices[idx] = {
      ...store.invoices[idx],
      paymentStatus: 'void',
      balanceDue: 0,
      updatedAt: new Date().toISOString(),
    };
    writeDeskStore(store);
    res.json(store.invoices[idx]);
  });

  // Official Insurance & Reimbursement Claim Bills CRUD
  app.post('/api/desk/claim-bills', requireDeskOrAdminToken, (req: AuthedRequest, res) => {
    const body = (req.body || {}) as Partial<ClaimBillRecord>;
    const patientName =
      typeof body.patientName === 'string' ? body.patientName.trim().slice(0, 120) : '';
    if (patientName.length < 2) {
      res.status(400).json({ error: 'Patient name is required for issuing an official claim bill.' });
      return;
    }

    const store = readDeskStore();
    const list = Array.isArray(store.claimBills) ? store.claimBills : [];
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const items: ClaimBillLineItem[] = rawItems
      .map((it) => {
        const sessionsQty = Math.min(200, Math.max(1, Math.round(Number(it?.sessionsQty) || 1)));
        const unitRate = clampMoney(it?.unitRate, 0);
        const amount = Math.round(sessionsQty * unitRate * 100) / 100;
        return {
          dateLabel:
            typeof it?.dateLabel === 'string' ? it.dateLabel.trim().slice(0, 40) : '',
          description:
            typeof it?.description === 'string' && it.description.trim()
              ? it.description.trim().slice(0, 200)
              : 'Orthopedic Physiotherapy Treatment',
          sessionsQty,
          unitRate,
          amount,
        };
      })
      .slice(0, 40);

    const grossTotal =
      Math.round(items.reduce((s, it) => s + it.amount, 0) * 100) / 100 ||
      clampMoney(body.grossTotal, 0);
    const discountAmount = Math.min(grossTotal, clampMoney(body.discountAmount, 0));
    const taxAmount = clampMoney(body.taxAmount, 0);
    const netClaimAmount = Math.max(
      0,
      Math.round((grossTotal - discountAmount + taxAmount) * 100) / 100
    );
    const amountPaid = Math.min(netClaimAmount, clampMoney(body.amountPaid, netClaimAmount));
    const balanceDue = Math.max(0, Math.round((netClaimAmount - amountPaid) * 100) / 100);

    const allowedFormats: ClaimBillFormat[] = [
      'a4_official',
      'a5_compact',
      'consolidated_clinical',
    ];
    const preferredFormat =
      typeof body.preferredFormat === 'string' &&
      allowedFormats.includes(body.preferredFormat as ClaimBillFormat)
        ? (body.preferredFormat as ClaimBillFormat)
        : 'a4_official';

    const allowedClaimTypes: ClaimBillType[] = [
      'Health Insurance / Mediclaim',
      'Corporate Reimbursement',
      'Personal Accident / Ortho',
      'Govt / CGHS / ESI',
      'Self / Employer Claim',
    ];
    const claimType =
      typeof body.claimType === 'string' &&
      allowedClaimTypes.includes(body.claimType as ClaimBillType)
        ? (body.claimType as ClaimBillType)
        : 'Health Insurance / Mediclaim';

    const allowedMethods: PaymentMethod[] = ['Cash', 'UPI', 'Card', 'Bank Transfer', 'Insurance'];
    const paymentMode =
      typeof body.paymentMode === 'string' &&
      allowedMethods.includes(body.paymentMode as PaymentMethod)
        ? (body.paymentMode as PaymentMethod)
        : 'UPI';

    const todayStr = new Date().toISOString().slice(0, 10);
    const year = new Date().getFullYear();
    const seq = String(list.length + 1).padStart(4, '0');
    const now = new Date().toISOString();

    const record: ClaimBillRecord = {
      id: crypto.randomUUID(),
      claimNumber:
        typeof body.claimNumber === 'string' && body.claimNumber.trim()
          ? body.claimNumber.trim().slice(0, 40)
          : `KN-CLM-${year}-${seq}`,
      issueDate:
        typeof body.issueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.issueDate)
          ? body.issueDate
          : todayStr,
      claimType,
      preferredFormat,
      sourceInvoiceId:
        typeof body.sourceInvoiceId === 'string' && body.sourceInvoiceId.trim()
          ? body.sourceInvoiceId.trim().slice(0, 128)
          : undefined,
      sourceInvoiceNumbers:
        typeof body.sourceInvoiceNumbers === 'string' && body.sourceInvoiceNumbers.trim()
          ? body.sourceInvoiceNumbers.trim().slice(0, 200)
          : undefined,
      patientId: typeof body.patientId === 'string' ? body.patientId.trim().slice(0, 128) : '',
      patientCode:
        typeof body.patientCode === 'string' && body.patientCode.trim()
          ? body.patientCode.trim().slice(0, 40)
          : 'WALK-IN',
      patientName,
      patientAge:
        body.patientAge !== undefined
          ? Math.min(120, Math.max(0, Math.round(Number(body.patientAge) || 0)))
          : undefined,
      patientGender:
        body.patientGender === 'Male' || body.patientGender === 'Female' || body.patientGender === 'Other'
          ? body.patientGender
          : undefined,
      patientPhone: typeof body.patientPhone === 'string' ? body.patientPhone.trim().slice(0, 24) : '',
      patientAddress:
        typeof body.patientAddress === 'string' ? body.patientAddress.trim().slice(0, 300) : '',
      insurerName:
        typeof body.insurerName === 'string' ? body.insurerName.trim().slice(0, 160) : '',
      policyNumber:
        typeof body.policyNumber === 'string' ? body.policyNumber.trim().slice(0, 100) : '',
      employeeOrClaimId:
        typeof body.employeeOrClaimId === 'string'
          ? body.employeeOrClaimId.trim().slice(0, 100)
          : '',
      referringDoctor:
        typeof body.referringDoctor === 'string' ? body.referringDoctor.trim().slice(0, 120) : '',
      diagnosis:
        typeof body.diagnosis === 'string' ? body.diagnosis.trim().slice(0, 400) : '',
      treatmentFromDate:
        typeof body.treatmentFromDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.treatmentFromDate)
          ? body.treatmentFromDate
          : todayStr,
      treatmentToDate:
        typeof body.treatmentToDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.treatmentToDate)
          ? body.treatmentToDate
          : todayStr,
      totalSessions: Math.min(500, Math.max(1, Math.round(Number(body.totalSessions) || 1))),
      clinicRegNumber:
        typeof body.clinicRegNumber === 'string' ? body.clinicRegNumber.trim().slice(0, 120) : '',
      doctorRegNumber:
        typeof body.doctorRegNumber === 'string' ? body.doctorRegNumber.trim().slice(0, 120) : '',
      items,
      grossTotal,
      discountAmount,
      taxAmount,
      netClaimAmount,
      amountPaid,
      balanceDue,
      paymentMode,
      paymentReference:
        typeof body.paymentReference === 'string' ? body.paymentReference.trim().slice(0, 120) : '',
      clinicalSummaryNote:
        typeof body.clinicalSummaryNote === 'string'
          ? body.clinicalSummaryNote.trim().slice(0, 1500)
          : '',
      declarationNote:
        typeof body.declarationNote === 'string' && body.declarationNote.trim()
          ? body.declarationNote.trim().slice(0, 800)
          : 'Certified that the above-named patient underwent medically necessary orthopedic physiotherapy treatment during the stated period and the billed charges are genuine for insurance / reimbursement claim purposes.',
      issuedBy: req.adminSession?.sub || 'Clinic Desk',
      createdAt: now,
      updatedAt: now,
    };

    store.claimBills = [record, ...list];
    writeDeskStore(store);
    res.status(201).json(record);
  });

  app.put('/api/desk/claim-bills/:id', requireDeskOrAdminToken, (req: AuthedRequest, res) => {
    const store = readDeskStore();
    const list = Array.isArray(store.claimBills) ? store.claimBills : [];
    const idx = list.findIndex((cb) => cb.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Claim bill not found.' });
      return;
    }
    const existing = list[idx];
    const body = (req.body || {}) as Partial<ClaimBillRecord>;
    const rawItems = Array.isArray(body.items) ? body.items : existing.items;
    const items: ClaimBillLineItem[] = rawItems
      .map((it) => {
        const sessionsQty = Math.min(200, Math.max(1, Math.round(Number(it?.sessionsQty) || 1)));
        const unitRate = clampMoney(it?.unitRate, 0);
        return {
          dateLabel:
            typeof it?.dateLabel === 'string' ? it.dateLabel.trim().slice(0, 40) : '',
          description:
            typeof it?.description === 'string' && it.description.trim()
              ? it.description.trim().slice(0, 200)
              : 'Orthopedic Physiotherapy Treatment',
          sessionsQty,
          unitRate,
          amount: Math.round(sessionsQty * unitRate * 100) / 100,
        };
      })
      .slice(0, 40);

    const grossTotal = Math.round(items.reduce((s, it) => s + it.amount, 0) * 100) / 100;
    const discountAmount = Math.min(
      grossTotal,
      body.discountAmount !== undefined ? clampMoney(body.discountAmount, 0) : existing.discountAmount
    );
    const taxAmount =
      body.taxAmount !== undefined ? clampMoney(body.taxAmount, 0) : existing.taxAmount;
    const netClaimAmount = Math.max(
      0,
      Math.round((grossTotal - discountAmount + taxAmount) * 100) / 100
    );
    const amountPaid = Math.min(
      netClaimAmount,
      body.amountPaid !== undefined ? clampMoney(body.amountPaid, existing.amountPaid) : existing.amountPaid
    );
    const balanceDue = Math.max(0, Math.round((netClaimAmount - amountPaid) * 100) / 100);

    const updated: ClaimBillRecord = {
      ...existing,
      claimNumber:
        typeof body.claimNumber === 'string' && body.claimNumber.trim()
          ? body.claimNumber.trim().slice(0, 40)
          : existing.claimNumber,
      issueDate:
        typeof body.issueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.issueDate)
          ? body.issueDate
          : existing.issueDate,
      claimType: (body.claimType as ClaimBillType) || existing.claimType,
      preferredFormat: (body.preferredFormat as ClaimBillFormat) || existing.preferredFormat,
      patientName:
        typeof body.patientName === 'string' && body.patientName.trim().length >= 2
          ? body.patientName.trim().slice(0, 120)
          : existing.patientName,
      patientAge:
        body.patientAge !== undefined ? Number(body.patientAge) : existing.patientAge,
      patientGender:
        body.patientGender === 'Male' || body.patientGender === 'Female' || body.patientGender === 'Other'
          ? body.patientGender
          : existing.patientGender,
      patientPhone:
        typeof body.patientPhone === 'string'
          ? body.patientPhone.trim().slice(0, 24)
          : existing.patientPhone,
      patientAddress:
        typeof body.patientAddress === 'string'
          ? body.patientAddress.trim().slice(0, 300)
          : existing.patientAddress,
      insurerName:
        typeof body.insurerName === 'string'
          ? body.insurerName.trim().slice(0, 160)
          : existing.insurerName,
      policyNumber:
        typeof body.policyNumber === 'string'
          ? body.policyNumber.trim().slice(0, 100)
          : existing.policyNumber,
      employeeOrClaimId:
        typeof body.employeeOrClaimId === 'string'
          ? body.employeeOrClaimId.trim().slice(0, 100)
          : existing.employeeOrClaimId,
      referringDoctor:
        typeof body.referringDoctor === 'string'
          ? body.referringDoctor.trim().slice(0, 120)
          : existing.referringDoctor,
      diagnosis:
        typeof body.diagnosis === 'string' ? body.diagnosis.trim().slice(0, 400) : existing.diagnosis,
      treatmentFromDate:
        typeof body.treatmentFromDate === 'string'
          ? body.treatmentFromDate.trim().slice(0, 20)
          : existing.treatmentFromDate,
      treatmentToDate:
        typeof body.treatmentToDate === 'string'
          ? body.treatmentToDate.trim().slice(0, 20)
          : existing.treatmentToDate,
      totalSessions:
        body.totalSessions !== undefined
          ? Math.min(500, Math.max(1, Math.round(Number(body.totalSessions) || 1)))
          : existing.totalSessions,
      clinicRegNumber:
        typeof body.clinicRegNumber === 'string'
          ? body.clinicRegNumber.trim().slice(0, 120)
          : existing.clinicRegNumber,
      doctorRegNumber:
        typeof body.doctorRegNumber === 'string'
          ? body.doctorRegNumber.trim().slice(0, 120)
          : existing.doctorRegNumber,
      items,
      grossTotal,
      discountAmount,
      taxAmount,
      netClaimAmount,
      amountPaid,
      balanceDue,
      paymentMode: (body.paymentMode as PaymentMethod) || existing.paymentMode,
      paymentReference:
        typeof body.paymentReference === 'string'
          ? body.paymentReference.trim().slice(0, 120)
          : existing.paymentReference,
      clinicalSummaryNote:
        typeof body.clinicalSummaryNote === 'string'
          ? body.clinicalSummaryNote.trim().slice(0, 1500)
          : existing.clinicalSummaryNote,
      declarationNote:
        typeof body.declarationNote === 'string'
          ? body.declarationNote.trim().slice(0, 800)
          : existing.declarationNote,
      updatedAt: new Date().toISOString(),
    };

    list[idx] = updated;
    store.claimBills = list;
    writeDeskStore(store);
    res.json(updated);
  });

  app.delete('/api/desk/claim-bills/:id', requireDeskOrAdminToken, (req, res) => {
    const store = readDeskStore();
    const list = Array.isArray(store.claimBills) ? store.claimBills : [];
    store.claimBills = list.filter((cb) => cb.id !== req.params.id);
    addDeletedIds(store, 'claimBills', [req.params.id]);
    writeDeskStore(store);
    res.json({ deleted: true });
  });

  // Clinical Assessment, SOAP Notes, ROM Goniometer & Home Exercise Prescriptions
  app.post('/api/desk/clinical-notes', requireDeskOrAdminToken, (req: AuthedRequest, res) => {
    const body = req.body as Partial<ClinicalNoteRecord>;
    const patientId = typeof body.patientId === 'string' ? body.patientId.trim().slice(0, 80) : '';
    const patientName =
      typeof body.patientName === 'string' ? body.patientName.trim().slice(0, 100) : '';
    if (!patientId || patientName.length < 2) {
      res.status(400).json({ error: 'Valid registered patient is required for clinical notes.' });
      return;
    }

    const store = readDeskStore();
    const matchedPatient = store.patients.find((p) => p.id === patientId);
    if (!matchedPatient) {
      res.status(404).json({ error: 'Patient record not found.' });
      return;
    }

    const rawRom = Array.isArray(body.romMeasurements) ? body.romMeasurements.slice(0, 25) : [];
    const romMeasurements: RomMeasurement[] = rawRom
      .map((r) => ({
        joint: typeof r.joint === 'string' ? r.joint.trim().slice(0, 60) : '',
        motion: typeof r.motion === 'string' ? r.motion.trim().slice(0, 60) : '',
        measuredDeg: Math.min(360, Math.max(0, Math.round(Number(r.measuredDeg) || 0))),
        targetDeg: Math.min(360, Math.max(1, Math.round(Number(r.targetDeg) || 120))),
      }))
      .filter((r) => r.joint.length > 0);

    const rawHep = Array.isArray(body.homeExercises) ? body.homeExercises.slice(0, 40) : [];
    const homeExercises: HomeExerciseItem[] = rawHep
      .map((ex) => {
        const item: HomeExerciseItem = {
          name: typeof ex.name === 'string' ? ex.name.trim().slice(0, 120) : '',
          sets: Math.min(20, Math.max(1, Math.round(Number(ex.sets) || 3))),
          reps: Math.min(200, Math.max(1, Math.round(Number(ex.reps) || 10))),
          holdSec: Math.min(600, Math.max(0, Math.round(Number(ex.holdSec) || 5))),
          frequency:
            typeof ex.frequency === 'string' && ex.frequency.trim()
              ? ex.frequency.trim().slice(0, 40)
              : 'Twice Daily',
          precaution:
            typeof ex.precaution === 'string' ? ex.precaution.trim().slice(0, 160) : '',
        };
        if (typeof ex.bodyPart === 'string' && ex.bodyPart.trim()) {
          item.bodyPart = ex.bodyPart.trim().slice(0, 50);
        }
        if (typeof ex.category === 'string' && ex.category.trim()) {
          item.category = ex.category.trim().slice(0, 40);
        }
        if (
          ex.chainType === 'OKC' ||
          ex.chainType === 'CKC' ||
          ex.chainType === 'Both' ||
          ex.chainType === 'N/A'
        ) {
          item.chainType = ex.chainType;
        }
        return item;
      })
      .filter((ex) => ex.name.length > 0);

    const now = new Date().toISOString();
    const visitDate =
      typeof body.visitDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.visitDate)
        ? body.visitDate
        : todayLocalYmd();
    const nextFollowUpDate =
      typeof body.nextFollowUpDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(body.nextFollowUpDate)
        ? body.nextFollowUpDate
        : '';

    const painScore = Math.min(10, Math.max(1, Math.round(Number(body.painScore) || 5)));

    const functionalStatus = Array.isArray(body.functionalStatus)
      ? body.functionalStatus.slice(0, 10)
      : undefined;
    const patientEducation =
      body.patientEducation && typeof body.patientEducation === 'object'
        ? {
            rehabStage: String(body.patientEducation.rehabStage || '').slice(0, 100),
            selectedPillars: Array.isArray(body.patientEducation.selectedPillars)
              ? body.patientEducation.selectedPillars.map((k) => String(k || '').slice(0, 40)).slice(0, 10)
              : [],
            patientGoals: String(body.patientEducation.patientGoals || '').slice(0, 1000),
            impairmentBaseline: String(body.patientEducation.impairmentBaseline || '').slice(0, 1000),
            homeErgonomicsNote: String(body.patientEducation.homeErgonomicsNote || '').slice(0, 1000),
            customEducationText: String(body.patientEducation.customEducationText || '').slice(0, 4000),
          }
        : undefined;

    const record: ClinicalNoteRecord = {
      id: crypto.randomUUID(),
      patientId: matchedPatient.id,
      patientCode: matchedPatient.patientCode,
      patientName: matchedPatient.fullName,
      visitDate,
      therapistName:
        typeof body.therapistName === 'string' && body.therapistName.trim()
          ? body.therapistName.trim().slice(0, 100)
          : req.adminSession?.sub || 'Dr. Kamatchi Nalam',
      painScore,
      subjective: typeof body.subjective === 'string' ? body.subjective.trim().slice(0, 800) : '',
      objective: typeof body.objective === 'string' ? body.objective.trim().slice(0, 800) : '',
      assessment: typeof body.assessment === 'string' ? body.assessment.trim().slice(0, 800) : '',
      plan: typeof body.plan === 'string' ? body.plan.trim().slice(0, 800) : '',
      nextFollowUpDate,
      romMeasurements,
      homeExercises,
      ...(functionalStatus ? { functionalStatus } : {}),
      ...(patientEducation ? { patientEducation } : {}),
      createdAt: now,
      updatedAt: now,
    };

    // Sync patient's latest painScore & lastVisitDate
    matchedPatient.painScore = painScore;
    matchedPatient.lastVisitDate = visitDate;
    matchedPatient.updatedAt = now;

    store.clinicalNotes = [record, ...(store.clinicalNotes || [])];
    writeDeskStore(store);
    res.status(201).json(record);
  });

  app.put('/api/desk/clinical-notes/:id', requireDeskOrAdminToken, (req: AuthedRequest, res) => {
    const store = readDeskStore();
    const list = store.clinicalNotes || [];
    const idx = list.findIndex((n) => n.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Clinical note not found.' });
      return;
    }
    const existing = list[idx];
    const body = req.body as Partial<ClinicalNoteRecord>;

    const rawRom = Array.isArray(body.romMeasurements)
      ? body.romMeasurements.slice(0, 25)
      : existing.romMeasurements;
    const romMeasurements: RomMeasurement[] = rawRom
      .map((r) => ({
        joint: typeof r.joint === 'string' ? r.joint.trim().slice(0, 60) : '',
        motion: typeof r.motion === 'string' ? r.motion.trim().slice(0, 60) : '',
        measuredDeg: Math.min(360, Math.max(0, Math.round(Number(r.measuredDeg) || 0))),
        targetDeg: Math.min(360, Math.max(1, Math.round(Number(r.targetDeg) || 120))),
      }))
      .filter((r) => r.joint.length > 0);

    const rawHep = Array.isArray(body.homeExercises)
      ? body.homeExercises.slice(0, 40)
      : existing.homeExercises;
    const homeExercises: HomeExerciseItem[] = rawHep
      .map((ex) => {
        const item: HomeExerciseItem = {
          name: typeof ex.name === 'string' ? ex.name.trim().slice(0, 120) : '',
          sets: Math.min(20, Math.max(1, Math.round(Number(ex.sets) || 3))),
          reps: Math.min(200, Math.max(1, Math.round(Number(ex.reps) || 10))),
          holdSec: Math.min(600, Math.max(0, Math.round(Number(ex.holdSec) || 5))),
          frequency:
            typeof ex.frequency === 'string' && ex.frequency.trim()
              ? ex.frequency.trim().slice(0, 40)
              : 'Twice Daily',
          precaution:
            typeof ex.precaution === 'string' ? ex.precaution.trim().slice(0, 160) : '',
        };
        if (typeof ex.bodyPart === 'string' && ex.bodyPart.trim()) {
          item.bodyPart = ex.bodyPart.trim().slice(0, 50);
        }
        if (typeof ex.category === 'string' && ex.category.trim()) {
          item.category = ex.category.trim().slice(0, 40);
        }
        if (
          ex.chainType === 'OKC' ||
          ex.chainType === 'CKC' ||
          ex.chainType === 'Both' ||
          ex.chainType === 'N/A'
        ) {
          item.chainType = ex.chainType;
        }
        return item;
      })
      .filter((ex) => ex.name.length > 0);

    const painScore =
      body.painScore !== undefined
        ? Math.min(10, Math.max(1, Math.round(Number(body.painScore) || existing.painScore)))
        : existing.painScore;

    const updated: ClinicalNoteRecord = {
      ...existing,
      visitDate:
        typeof body.visitDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.visitDate)
          ? body.visitDate
          : existing.visitDate,
      therapistName:
        typeof body.therapistName === 'string' && body.therapistName.trim()
          ? body.therapistName.trim().slice(0, 100)
          : existing.therapistName,
      painScore,
      subjective:
        typeof body.subjective === 'string'
          ? body.subjective.trim().slice(0, 800)
          : existing.subjective,
      objective:
        typeof body.objective === 'string'
          ? body.objective.trim().slice(0, 800)
          : existing.objective,
      assessment:
        typeof body.assessment === 'string'
          ? body.assessment.trim().slice(0, 800)
          : existing.assessment,
      plan: typeof body.plan === 'string' ? body.plan.trim().slice(0, 800) : existing.plan,
      nextFollowUpDate:
        typeof body.nextFollowUpDate === 'string' &&
        (/^\d{4}-\d{2}-\d{2}$/.test(body.nextFollowUpDate) || body.nextFollowUpDate === '')
          ? body.nextFollowUpDate
          : existing.nextFollowUpDate,
      romMeasurements,
      homeExercises,
      functionalStatus: Array.isArray(body.functionalStatus)
        ? body.functionalStatus.slice(0, 10)
        : existing.functionalStatus,
      patientEducation:
        body.patientEducation && typeof body.patientEducation === 'object'
          ? {
              rehabStage: String(body.patientEducation.rehabStage || '').slice(0, 100),
              selectedPillars: Array.isArray(body.patientEducation.selectedPillars)
                ? body.patientEducation.selectedPillars.map((k) => String(k || '').slice(0, 40)).slice(0, 10)
                : [],
              patientGoals: String(body.patientEducation.patientGoals || '').slice(0, 1000),
              impairmentBaseline: String(body.patientEducation.impairmentBaseline || '').slice(0, 1000),
              homeErgonomicsNote: String(body.patientEducation.homeErgonomicsNote || '').slice(0, 1000),
              customEducationText: String(body.patientEducation.customEducationText || '').slice(0, 4000),
            }
          : existing.patientEducation,
      updatedAt: new Date().toISOString(),
    };

    list[idx] = updated;
    store.clinicalNotes = list;
    writeDeskStore(store);
    res.json(updated);
  });

  app.delete('/api/desk/clinical-notes/:id', requireDeskOrAdminToken, (req, res) => {
    const store = readDeskStore();
    const list = store.clinicalNotes || [];
    store.clinicalNotes = list.filter((n) => n.id !== req.params.id);
    addDeletedIds(store, 'clinicalNotes', [req.params.id]);
    writeDeskStore(store);
    res.json({ deleted: true });
  });

  // PDF Upload for Initial Assessments / Clinical Referrals (max 8 MB)
  app.post('/api/desk/upload-pdf', requireDeskOrAdminToken, (req, res) => {
    const body = req.body as { filename?: unknown; dataUrl?: unknown };
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
    const match = dataUrl.match(/^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({ error: 'Only valid PDF files (application/pdf) are supported.' });
      return;
    }

    const buf = Buffer.from(match[1], 'base64');
    if (buf.length === 0 || buf.length > 8 * 1024 * 1024) {
      res.status(400).json({ error: 'PDF file must be between 1 byte and 8 MB.' });
      return;
    }
    if (buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
      res.status(400).json({ error: 'Uploaded file does not have a valid PDF signature.' });
      return;
    }

    const rawName = typeof body.filename === 'string' ? body.filename : 'initial-assessment.pdf';
    const base =
      rawName
        .replace(/\.pdf$/i, '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .slice(0, 48) || 'initial-assessment';
    const storedName = `${Date.now()}-${crypto.randomUUID().slice(0, 6)}-${base}.pdf`;

    ensureDataDir();
    const resolvedDir = path.resolve(UPLOADS_DIR);
    const destPath = path.resolve(resolvedDir, storedName);
    if (!destPath.startsWith(resolvedDir + path.sep)) {
      res.status(400).json({ error: 'Invalid upload file path.' });
      return;
    }

    fs.writeFileSync(destPath, buf);
    res.status(201).json({
      url: `/uploads/${storedName}`,
      fileName: `${base}.pdf`,
      fileSize: buf.length,
      uploadedAt: new Date().toISOString(),
    });
  });

  // Helper to sanitize InitialAssessmentRecord payload
  const sanitizeAssessmentPayload = (
    body: Partial<InitialAssessmentRecord>,
    matchedPatient: RegisteredPatient | undefined,
    existing?: InitialAssessmentRecord
  ): Omit<InitialAssessmentRecord, 'id' | 'assessmentCode' | 'createdAt' | 'updatedAt'> => {
    const str = (v: unknown, max = 500, fallback = ''): string =>
      typeof v === 'string' ? v.trim().slice(0, max) : fallback;

    const cleanPdf = (raw: unknown): InitialAssessmentPdfDoc | null => {
      if (raw === null) return null;
      if (!raw || typeof raw !== 'object') return existing?.pdfDocument ?? null;
      const obj = raw as Partial<InitialAssessmentPdfDoc>;
      const url = typeof obj.url === 'string' && obj.url.startsWith('/uploads/') ? obj.url.slice(0, 300) : '';
      if (!url) return null;
      return {
        url,
        fileName: str(obj.fileName, 120, 'assessment.pdf'),
        fileSize: Math.max(0, Number(obj.fileSize) || 0),
        uploadedAt: str(obj.uploadedAt, 40, new Date().toISOString()),
      };
    };

    const cleanStrokes = (raw: unknown, max = 120) =>
      Array.isArray(raw)
        ? raw.slice(0, max).map((s) => {
            const obj = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
            return {
              id: str(obj.id, 40) || crypto.randomUUID(),
              color: str(obj.color, 20, '#DC2626'),
              width: Math.min(4, Math.max(0.2, Number(obj.width) || 0.85)),
              points: str(obj.points, 6000),
            };
          }).filter((s) => s.points.length > 0)
        : [];

    const rawVitals = body.vitals || existing?.vitals;
    const rawPain = body.painHistory || existing?.painHistory;
    const rawExam = body.examination || existing?.examination;
    const rawPalpDiag = body.palpationDiagrams || existing?.palpationDiagrams;
    const rawStruct = rawExam?.structuredExam;

    return {
      patientId: matchedPatient?.id || str(body.patientId, 80, existing?.patientId || ''),
      patientCode:
        matchedPatient?.patientCode || str(body.patientCode, 40, existing?.patientCode || 'WALK-IN'),
      patientName:
        matchedPatient?.fullName || str(body.patientName, 100, existing?.patientName || ''),
      patientAge:
        matchedPatient?.age ??
        Math.min(115, Math.max(1, Math.round(Number(body.patientAge) || existing?.patientAge || 35))),
      patientGender:
        matchedPatient?.gender ||
        (body.patientGender === 'Male' || body.patientGender === 'Other' || body.patientGender === 'Female'
          ? body.patientGender
          : existing?.patientGender || 'Female'),
      patientPhone:
        matchedPatient?.phone || str(body.patientPhone, 24, existing?.patientPhone || ''),
      assessmentType: str(
        body.assessmentType,
        100,
        existing?.assessmentType || 'Outpatient Orthopedic Assessment'
      ),
      ipOpNumber: str(body.ipOpNumber, 60, existing?.ipOpNumber || ''),
      wardBedNo: str(body.wardBedNo, 60, existing?.wardBedNo || ''),
      referredBy: str(
        body.referredBy,
        100,
        matchedPatient?.referredBy || existing?.referredBy || ''
      ),
      dateOfReference: str(
        body.dateOfReference,
        20,
        existing?.dateOfReference || todayLocalYmd()
      ),
      provisionalDiagnosis: str(
        body.provisionalDiagnosis,
        250,
        matchedPatient?.primaryCondition || existing?.provisionalDiagnosis || ''
      ),
      vitals: {
        bp: str(rawVitals?.bp, 24),
        hr: str(rawVitals?.hr, 24),
        pulseRate: str(rawVitals?.pulseRate, 24),
        respiratoryRate: str(rawVitals?.respiratoryRate, 24),
        spo2: str(rawVitals?.spo2, 16),
        temp: str(rawVitals?.temp, 24),
        weightKg: str(rawVitals?.weightKg, 20),
        heightCm: str(rawVitals?.heightCm, 20),
        bmi: str(rawVitals?.bmi, 20),
      },
      chiefComplaints: str(body.chiefComplaints, 1200, existing?.chiefComplaints || ''),
      consciousnessLevel:
        body.consciousnessLevel === 'Unconscious' ||
        body.consciousnessLevel === 'Disoriented' ||
        body.consciousnessLevel === 'Oriented' ||
        body.consciousnessLevel === 'Conscious'
          ? body.consciousnessLevel
          : existing?.consciousnessLevel || 'Conscious',
      traumaType:
        body.traumaType === 'Traumatic' || body.traumaType === 'Non-Traumatic'
          ? body.traumaType
          : existing?.traumaType || 'Non-Traumatic',
      pastMedicalSurgicalHistory: str(
        body.pastMedicalSurgicalHistory,
        1200,
        existing?.pastMedicalSurgicalHistory || ''
      ),
      personalHistory: str(body.personalHistory, 800, existing?.personalHistory || ''),
      modeOfAmbulation: str(body.modeOfAmbulation, 200, existing?.modeOfAmbulation || ''),
      painHistory: {
        site: str(rawPain?.site, 160),
        side: str(rawPain?.side, 60),
        onset: str(rawPain?.onset, 120),
        duration: str(rawPain?.duration, 120),
        type: str(rawPain?.type, 120),
        aggravatingFactors: str(rawPain?.aggravatingFactors, 300),
        relievingFactors: str(rawPain?.relievingFactors, 300),
        pattern: str(rawPain?.pattern, 160),
        intensity: str(rawPain?.intensity, 120),
        score: Math.min(10, Math.max(0, Math.round(Number(rawPain?.score) || 0))),
        ...(rawPain?.painDiagram && typeof rawPain.painDiagram === 'object'
          ? {
              painDiagram: {
                marks: Array.isArray(rawPain.painDiagram.marks)
                  ? rawPain.painDiagram.marks
                      .slice(0, 150)
                      .map((m) => ({
                        id: str(m?.id, 40) || crypto.randomUUID(),
                        symbol: (
                          ['aching', 'numbness', 'pins_needles', 'burning', 'stabbing', 'throbbing'].includes(
                            String(m?.symbol)
                          )
                            ? m.symbol
                            : 'aching'
                        ) as
                          | 'aching'
                          | 'numbness'
                          | 'pins_needles'
                          | 'burning'
                          | 'stabbing'
                          | 'throbbing',
                        x: Math.min(100, Math.max(0, Number(m?.x) || 0)),
                        y: Math.min(100, Math.max(0, Number(m?.y) || 0)),
                      }))
                  : [],
                arrows: Array.isArray(rawPain.painDiagram.arrows)
                  ? rawPain.painDiagram.arrows.slice(0, 40).map((a) => ({
                      id: str(a?.id, 40) || crypto.randomUUID(),
                      x1: Math.min(100, Math.max(0, Number(a?.x1) || 0)),
                      y1: Math.min(100, Math.max(0, Number(a?.y1) || 0)),
                      x2: Math.min(100, Math.max(0, Number(a?.x2) || 0)),
                      y2: Math.min(100, Math.max(0, Number(a?.y2) || 0)),
                    }))
                  : [],
                pins: Array.isArray(rawPain.painDiagram.pins)
                  ? rawPain.painDiagram.pins.slice(0, 6).map((p) => ({
                      id: str(p?.id, 40) || crypto.randomUUID(),
                      num: Math.min(3, Math.max(1, Math.round(Number(p?.num) || 1))) as 1 | 2 | 3,
                      x: Math.min(100, Math.max(0, Number(p?.x) || 0)),
                      y: Math.min(100, Math.max(0, Number(p?.y) || 0)),
                    }))
                  : [],
                freehand: cleanStrokes(rawPain.painDiagram.freehand, 120),
                vasLines: Array.isArray(rawPain.painDiagram.vasLines)
                  ? rawPain.painDiagram.vasLines.slice(0, 3).map((v, idx) => ({
                      num: (idx + 1) as 1 | 2 | 3,
                      label: str(v?.label, 140),
                      value:
                        v?.value === null || v?.value === undefined
                          ? null
                          : Math.min(100, Math.max(0, Math.round(Number(v.value) || 0))),
                    }))
                  : [],
              },
            }
          : {}),
      },
      sleepDisturbance:
        body.sleepDisturbance === 'Present' || body.sleepDisturbance === 'Absent'
          ? body.sleepDisturbance
          : existing?.sleepDisturbance || 'Absent',
      observation: str(body.observation, 600, existing?.observation || ''),
      generalInspection: str(body.generalInspection, 600, existing?.generalInspection || ''),
      posture: str(body.posture, 900, existing?.posture || ''),
      attitudeOfLimb: str(body.attitudeOfLimb, 400, existing?.attitudeOfLimb || ''),
      breathingPattern: str(body.breathingPattern, 300, existing?.breathingPattern || ''),
      localInspectionFlags: Array.isArray(body.localInspectionFlags)
        ? body.localInspectionFlags.slice(0, 12).map((x) => String(x).slice(0, 60))
        : existing?.localInspectionFlags || [],
      localInspectionDetails: Array.isArray(body.localInspectionDetails)
        ? body.localInspectionDetails.slice(0, 30).map((d) => ({
            id: str(d?.id, 40) || crypto.randomUUID(),
            side: str(d?.side, 60),
            muscle: str(d?.muscle, 100),
            skinTexture: str(d?.skinTexture, 80),
            skinTextureOther: str(d?.skinTextureOther, 160),
          }))
        : existing?.localInspectionDetails || [],
      localInspectionNotes: str(body.localInspectionNotes, 600, existing?.localInspectionNotes || ''),
      palpationFlags: Array.isArray(body.palpationFlags)
        ? body.palpationFlags.slice(0, 10).map((x) => String(x).slice(0, 60))
        : existing?.palpationFlags || [],
      ...(rawPalpDiag && typeof rawPalpDiag === 'object'
        ? {
            palpationDiagrams: {
              torsoStrokes: cleanStrokes(rawPalpDiag.torsoStrokes, 120),
              extremitiesStrokes: cleanStrokes(rawPalpDiag.extremitiesStrokes, 120),
              torsoNotes: str(rawPalpDiag.torsoNotes, 600),
              extremitiesNotes: str(rawPalpDiag.extremitiesNotes, 600),
            },
          }
        : {}),
      palpationNotes: str(body.palpationNotes, 600, existing?.palpationNotes || ''),
      examination: {
        movementExam: str(rawExam?.movementExam, 800),
        chestExpansion: str(rawExam?.chestExpansion, 300),
        musclePower: str(rawExam?.musclePower, 600),
        muscleTone: str(rawExam?.muscleTone, 300),
        reflex: str(rawExam?.reflex, 300),
        limbLength: str(rawExam?.limbLength, 300),
        girthMeasurement: str(rawExam?.girthMeasurement, 300),
        lungAuscultation: str(rawExam?.lungAuscultation, 400),
        functionalEvaluation: str(rawExam?.functionalEvaluation, 800),
        ...(rawExam?.postureAnalysis && typeof rawExam.postureAnalysis === 'object'
          ? {
              postureAnalysis: {
                findings: Array.isArray(rawExam.postureAnalysis.findings)
                  ? rawExam.postureAnalysis.findings
                      .slice(0, 30)
                      .map((x) => str(x, 80))
                      .filter(Boolean)
                  : [],
                findingSides:
                  rawExam.postureAnalysis.findingSides &&
                  typeof rawExam.postureAnalysis.findingSides === 'object'
                    ? Object.fromEntries(
                        Object.entries(rawExam.postureAnalysis.findingSides)
                          .slice(0, 30)
                          .map(([k, v]) => [
                            str(k, 80),
                            (v === 'L' || v === 'R' || v === 'B/L' ? v : '') as
                              | 'L'
                              | 'R'
                              | 'B/L'
                              | '',
                          ])
                      )
                    : {},
                assessmentDate: str(rawExam.postureAnalysis.assessmentDate, 24),
                notes: str(rawExam.postureAnalysis.notes, 800),
                marks: Array.isArray(rawExam.postureAnalysis.marks)
                  ? rawExam.postureAnalysis.marks.slice(0, 60).map((m) => ({
                      id: str(m?.id, 40) || crypto.randomUUID(),
                      label: str(m?.label, 40) || 'Deviation',
                      x: Math.min(100, Math.max(0, Number(m?.x) || 0)),
                      y: Math.min(100, Math.max(0, Number(m?.y) || 0)),
                    }))
                  : [],
                lines: Array.isArray(rawExam.postureAnalysis.lines)
                  ? rawExam.postureAnalysis.lines.slice(0, 30).map((l) => ({
                      id: str(l?.id, 40) || crypto.randomUUID(),
                      x1: Math.min(100, Math.max(0, Number(l?.x1) || 0)),
                      y1: Math.min(100, Math.max(0, Number(l?.y1) || 0)),
                      x2: Math.min(100, Math.max(0, Number(l?.x2) || 0)),
                      y2: Math.min(100, Math.max(0, Number(l?.y2) || 0)),
                    }))
                  : [],
                freehand: cleanStrokes(rawExam.postureAnalysis.freehand, 120),
              },
            }
          : {}),
        ...(rawStruct && typeof rawStruct === 'object'
          ? {
              structuredExam: {
                endFeelJoint: str(rawStruct.endFeelJoint, 120),
                endFeelJointOther: str(rawStruct.endFeelJointOther, 160),
                endFeel: str(rawStruct.endFeel, 120),
                endFeelOther: str(rawStruct.endFeelOther, 200),
                capsularPatterns: str(rawStruct.capsularPatterns, 160),
                capsularPatternsOther: str(rawStruct.capsularPatternsOther, 200),
                mmtMrcGrading: str(rawStruct.mmtMrcGrading, 160),
                mmtNotes: str(rawStruct.mmtNotes, 500),
                mmtEntries: Array.isArray(rawStruct.mmtEntries)
                  ? rawStruct.mmtEntries.slice(0, 40).map((m) => ({
                      id: str(m?.id, 60) || crypto.randomUUID(),
                      joint: str(m?.joint, 100),
                      muscle: str(m?.muscle, 120),
                      muscleOther: str(m?.muscleOther, 120),
                      side: str(m?.side, 40),
                      grade: str(m?.grade, 120),
                      notes: str(m?.notes, 240),
                    }))
                  : [],
                resistedMuscle: str(rawStruct.resistedMuscle, 120),
                resistedMuscleOther: str(rawStruct.resistedMuscleOther, 160),
                resistedPainQuality: str(rawStruct.resistedPainQuality, 160),
                resistedPainQualityOther: str(rawStruct.resistedPainQualityOther, 200),
                resistedStrength: str(rawStruct.resistedStrength, 160),
                resistedContractionType: str(rawStruct.resistedContractionType, 100),
                jointMovements: str(rawStruct.jointMovements, 160),
                jointMovementsOther: str(rawStruct.jointMovementsOther, 200),
                sensorySide: str(rawStruct.sensorySide, 40),
                sensorySite: str(rawStruct.sensorySite, 120),
                sensorySiteOther: str(rawStruct.sensorySiteOther, 160),
                sensorySuperficial: str(rawStruct.sensorySuperficial, 160),
                sensoryDeep: str(rawStruct.sensoryDeep, 160),
                sensoryCombined: str(rawStruct.sensoryCombined, 200),
                sensoryMrcGrading: str(rawStruct.sensoryMrcGrading, 200),
                reflexSide: str(rawStruct.reflexSide, 40),
                reflexSite: str(rawStruct.reflexSite, 120),
                reflexSiteOther: str(rawStruct.reflexSiteOther, 160),
                reflexSuperficial: str(rawStruct.reflexSuperficial, 160),
                reflexDeep: str(rawStruct.reflexDeep, 160),
                reflexClonus: str(rawStruct.reflexClonus, 120),
                reflexGrading: str(rawStruct.reflexGrading, 80),
                dermatomesMyotomes: str(rawStruct.dermatomesMyotomes, 160),
                dermatomesMyotomesOther: str(rawStruct.dermatomesMyotomesOther, 200),
                dermatomesMyotomesNotes: str(rawStruct.dermatomesMyotomesNotes, 500),
                dermatomeStrokes: cleanStrokes(rawStruct.dermatomeStrokes, 120),
                dermatomeNotes: str(rawStruct.dermatomeNotes, 600),
                limbLengthApparent: str(rawStruct.limbLengthApparent, 120),
                limbLengthApparentCm: str(rawStruct.limbLengthApparentCm, 40),
                limbLengthTrue: str(rawStruct.limbLengthTrue, 120),
                limbLengthTrueCm: str(rawStruct.limbLengthTrueCm, 40),
                specialTests: str(rawStruct.specialTests, 1200),
                myotomeStrokes: cleanStrokes(rawStruct.myotomeStrokes, 120),
                myotomeNotes: str(rawStruct.myotomeNotes, 600),
              },
            }
          : {}),
      },
      investigation: str(body.investigation, 1000, existing?.investigation || ''),
      postOpComplications: str(body.postOpComplications, 800, existing?.postOpComplications || ''),
      managementType:
        body.managementType === 'Complication Preventive' ||
        body.managementType === 'Curative Management' ||
        body.managementType === 'Preventive & Curative'
          ? body.managementType
          : existing?.managementType || 'Curative Management',
      physiotherapyManagement: str(
        body.physiotherapyManagement,
        1200,
        existing?.physiotherapyManagement || ''
      ),
      treatmentPlan: str(body.treatmentPlan, 1200, existing?.treatmentPlan || ''),
      courseOfTreatment: str(body.courseOfTreatment, 1000, existing?.courseOfTreatment || ''),
      prognosis: str(body.prognosis, 600, existing?.prognosis || ''),
      assessedBy: str(body.assessedBy, 120, existing?.assessedBy || ''),
      assessedDateTime: str(body.assessedDateTime, 40, existing?.assessedDateTime || ''),
      consultantPhysiotherapist: str(
        body.consultantPhysiotherapist,
        120,
        existing?.consultantPhysiotherapist || ''
      ),
      consultantDateTime: str(body.consultantDateTime, 40, existing?.consultantDateTime || ''),
      pdfDocument: cleanPdf(body.pdfDocument),
    };
  };

  // Initial Physiotherapy Assessments (Create / Edit / Delete)
  app.post('/api/desk/initial-assessments', requireDeskOrAdminToken, (req: AuthedRequest, res) => {
    const body = req.body as Partial<InitialAssessmentRecord>;
    const store = readDeskStore();
    const matchedPatient =
      typeof body.patientId === 'string' && body.patientId
        ? store.patients.find((p) => p.id === body.patientId)
        : undefined;

    const clean = sanitizeAssessmentPayload(body, matchedPatient);
    if (!clean.patientName || clean.patientName.length < 2) {
      res.status(400).json({ error: 'Select a patient or enter a valid patient name.' });
      return;
    }

    const now = new Date().toISOString();
    const seq = String((store.initialAssessments || []).length + 1).padStart(4, '0');
    const record: InitialAssessmentRecord = {
      id: crypto.randomUUID(),
      assessmentCode: `KN-IA-${now.slice(0, 4)}-${seq}`,
      ...clean,
      assessedBy: clean.assessedBy || req.adminSession?.sub || 'Physiotherapist',
      assessedDateTime: clean.assessedDateTime || now.slice(0, 16).replace('T', ' '),
      createdAt: now,
      updatedAt: now,
    };

    store.initialAssessments = [record, ...(store.initialAssessments || [])];
    writeDeskStore(store);
    res.status(201).json(record);
  });

  app.put('/api/desk/initial-assessments/:id', requireDeskOrAdminToken, (req, res) => {
    const store = readDeskStore();
    const list = store.initialAssessments || [];
    const idx = list.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Initial assessment not found.' });
      return;
    }
    const existing = list[idx];
    const body = req.body as Partial<InitialAssessmentRecord>;
    const matchedPatient =
      typeof body.patientId === 'string' && body.patientId
        ? store.patients.find((p) => p.id === body.patientId)
        : store.patients.find((p) => p.id === existing.patientId);

    const clean = sanitizeAssessmentPayload(body, matchedPatient, existing);
    const updated: InitialAssessmentRecord = {
      ...existing,
      ...clean,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    store.initialAssessments = list;
    writeDeskStore(store);
    res.json(updated);
  });

  app.delete('/api/desk/initial-assessments/:id', requireDeskOrAdminToken, (req, res) => {
    const store = readDeskStore();
    const list = store.initialAssessments || [];
    store.initialAssessments = list.filter((a) => a.id !== req.params.id);
    addDeletedIds(store, 'initialAssessments', [req.params.id]);
    writeDeskStore(store);
    res.json({ deleted: true });
  });

  // Clinic Petty Cash, Operational Expenses, Manual Clinic Income & Inventory Management
  const allowedExpenseCategories: ExpenseCategory[] = [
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
  const allowedExpenseVia: DeskExpenseRecord['paidVia'][] = [
    'Cash',
    'UPI',
    'Card',
    'Bank Transfer',
  ];

  app.post('/api/desk/expenses', requireDeskOrAdminToken, (req: AuthedRequest, res) => {
    const body = req.body as Partial<DeskExpenseRecord>;
    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 140) : '';
    const amount = clampMoney(body.amount, 500000);
    if (description.length < 2 || amount <= 0) {
      res.status(400).json({ error: 'Expense description and valid amount are required.' });
      return;
    }

    const category =
      body.category && allowedExpenseCategories.includes(body.category)
        ? body.category
        : 'Consumables';

    const paidVia =
      body.paidVia && allowedExpenseVia.includes(body.paidVia) ? body.paidVia : 'Cash';

    const now = new Date().toISOString();
    const record: DeskExpenseRecord = {
      id: crypto.randomUUID(),
      expenseDate:
        typeof body.expenseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.expenseDate)
          ? body.expenseDate
          : todayLocalYmd(),
      category,
      description,
      amount,
      paidVia,
      recordedBy: req.adminSession?.sub || 'Clinic Desk',
      createdAt: now,
      updatedAt: now,
    };

    const store = readDeskStore();
    store.expenses = [record, ...(store.expenses || [])];
    writeDeskStore(store);
    res.status(201).json(record);
  });

  app.put('/api/desk/expenses/:id', requireDeskOrAdminToken, (req, res) => {
    const store = readDeskStore();
    const list = store.expenses || [];
    const idx = list.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Expense record not found.' });
      return;
    }
    const existing = list[idx];
    const body = req.body as Partial<DeskExpenseRecord>;

    const updated: DeskExpenseRecord = {
      ...existing,
      expenseDate:
        typeof body.expenseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.expenseDate)
          ? body.expenseDate
          : existing.expenseDate,
      category:
        body.category && allowedExpenseCategories.includes(body.category)
          ? body.category
          : existing.category,
      description:
        typeof body.description === 'string' && body.description.trim().length >= 2
          ? body.description.trim().slice(0, 140)
          : existing.description,
      amount:
        body.amount !== undefined
          ? Math.max(1, clampMoney(body.amount, 500000))
          : existing.amount,
      paidVia:
        body.paidVia && allowedExpenseVia.includes(body.paidVia) ? body.paidVia : existing.paidVia,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    store.expenses = list;
    writeDeskStore(store);
    res.json(updated);
  });

  app.delete('/api/desk/expenses/:id', requireDeskOrAdminToken, (req, res) => {
    const store = readDeskStore();
    const list = store.expenses || [];
    store.expenses = list.filter((e) => e.id !== req.params.id);
    addDeletedIds(store, 'expenses', [req.params.id]);
    writeDeskStore(store);
    res.json({ deleted: true });
  });

  // Admin Clinic Income Ledger (Direct / Non-Invoice Revenue & Manual Income Entries)
  const allowedIncomeCategories: ClinicIncomeCategory[] = [
    'Consultation',
    'Therapy Package',
    'Home Visit',
    'Equipment Sale',
    'Insurance Claim',
    'Other',
  ];
  const allowedPaymentMethods: PaymentMethod[] = [
    'Cash',
    'UPI',
    'Card',
    'Bank Transfer',
    'Insurance',
  ];

  app.post('/api/admin/desk/incomes', requireAdminToken, (req: AuthedRequest, res) => {
    const body = req.body as Partial<ClinicIncomeRecord>;
    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 140) : '';
    const amount = clampMoney(body.amount, 500000);
    if (description.length < 2 || amount <= 0) {
      res.status(400).json({ error: 'Income description and valid amount are required.' });
      return;
    }

    const now = new Date().toISOString();
    const record: ClinicIncomeRecord = {
      id: crypto.randomUUID(),
      incomeDate:
        typeof body.incomeDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.incomeDate)
          ? body.incomeDate
          : todayLocalYmd(),
      category:
        body.category && allowedIncomeCategories.includes(body.category)
          ? body.category
          : 'Consultation',
      description,
      amount,
      receivedVia:
        body.receivedVia && allowedPaymentMethods.includes(body.receivedVia)
          ? body.receivedVia
          : 'UPI',
      reference: typeof body.reference === 'string' ? body.reference.trim().slice(0, 80) : '',
      patientName: typeof body.patientName === 'string' ? body.patientName.trim().slice(0, 100) : '',
      recordedBy: req.adminSession?.sub || 'Admin',
      createdAt: now,
      updatedAt: now,
    };

    const store = readDeskStore();
    store.incomes = [record, ...(store.incomes || [])];
    writeDeskStore(store);
    res.status(201).json(record);
  });

  app.put('/api/admin/desk/incomes/:id', requireAdminToken, (req, res) => {
    const store = readDeskStore();
    const list = store.incomes || [];
    const idx = list.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Income record not found.' });
      return;
    }
    const existing = list[idx];
    const body = req.body as Partial<ClinicIncomeRecord>;

    const updated: ClinicIncomeRecord = {
      ...existing,
      incomeDate:
        typeof body.incomeDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.incomeDate)
          ? body.incomeDate
          : existing.incomeDate,
      category:
        body.category && allowedIncomeCategories.includes(body.category)
          ? body.category
          : existing.category,
      description:
        typeof body.description === 'string' && body.description.trim().length >= 2
          ? body.description.trim().slice(0, 140)
          : existing.description,
      amount:
        body.amount !== undefined
          ? Math.max(1, clampMoney(body.amount, 500000))
          : existing.amount,
      receivedVia:
        body.receivedVia && allowedPaymentMethods.includes(body.receivedVia)
          ? body.receivedVia
          : existing.receivedVia,
      reference:
        typeof body.reference === 'string'
          ? body.reference.trim().slice(0, 80)
          : existing.reference,
      patientName:
        typeof body.patientName === 'string'
          ? body.patientName.trim().slice(0, 100)
          : existing.patientName,
      updatedAt: new Date().toISOString(),
    };

    list[idx] = updated;
    store.incomes = list;
    writeDeskStore(store);
    res.json(updated);
  });

  app.delete('/api/admin/desk/incomes/:id', requireAdminToken, (req, res) => {
    const store = readDeskStore();
    const list = store.incomes || [];
    store.incomes = list.filter((i) => i.id !== req.params.id);
    addDeletedIds(store, 'incomes', [req.params.id]);
    writeDeskStore(store);
    res.json({ deleted: true });
  });

  // Admin Clinic-Side Bill Dues & Vendor Payables
  const allowedBillDueCategories: ClinicBillDueCategory[] = [
    'Rent & Lease',
    'Electricity & Water',
    'Internet & Phone',
    'Equipment EMI / AMC',
    'Consumables & Vendor',
    'Staff Salary / Stipend',
    'Insurance & License',
    'Marketing & Software',
    'Tax / Compliance',
    'Other',
  ];
  const allowedBillDueMethods: ClinicBillDuePayment['method'][] = [
    'Cash',
    'UPI',
    'Card',
    'Bank Transfer',
  ];
  const allowedBillDueRecurring: ClinicBillDueRecord['recurring'][] = [
    'One-Time',
    'Monthly',
    'Quarterly',
    'Yearly',
  ];

  function computeBillDueStatus(
    totalAmount: number,
    amountPaid: number,
    dueDate: string
  ): ClinicBillDueStatus {
    const balance = Math.max(0, Math.round((totalAmount - amountPaid) * 100) / 100);
    if (balance <= 0 && totalAmount > 0) return 'paid';
    if (dueDate && dueDate < todayLocalYmd()) return 'overdue';
    if (amountPaid > 0) return 'partial';
    return 'pending';
  }

  function mapBillDueCategoryToExpense(category: ClinicBillDueCategory): ExpenseCategory {
    if (category === 'Rent & Lease') return 'Rent & Facility';
    if (category === 'Electricity & Water' || category === 'Internet & Phone') return 'Utilities';
    if (category === 'Equipment EMI / AMC') return 'Equipment';
    if (category === 'Consumables & Vendor') return 'Consumables';
    if (category === 'Staff Salary / Stipend') return 'Salary & Stipend';
    if (category === 'Marketing & Software') return 'Marketing';
    return 'Other';
  }

  app.post('/api/admin/desk/bill-dues', requireAdminToken, (req: AuthedRequest, res) => {
    const body = req.body as Partial<ClinicBillDueRecord>;
    const vendorName =
      typeof body.vendorName === 'string' ? body.vendorName.trim().slice(0, 140) : '';
    const totalAmount = clampMoney(body.totalAmount, 5000000);
    if (vendorName.length < 2 || totalAmount <= 0) {
      res.status(400).json({ error: 'Vendor name and valid total bill amount are required.' });
      return;
    }

    const now = new Date().toISOString();
    const today = todayLocalYmd();
    const billDate =
      typeof body.billDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.billDate)
        ? body.billDate
        : today;
    const dueDate =
      typeof body.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate)
        ? body.dueDate
        : today;
    const initialPaid = Math.min(totalAmount, Math.max(0, clampMoney(body.amountPaid || 0, 5000000)));
    const balanceDue = Math.max(0, Math.round((totalAmount - initialPaid) * 100) / 100);
    const payments: ClinicBillDuePayment[] =
      initialPaid > 0
        ? [
            {
              id: crypto.randomUUID(),
              amount: initialPaid,
              paidDate: billDate,
              method: 'Bank Transfer',
              reference: 'Initial Payment',
              recordedBy: req.adminSession?.sub || 'Admin',
            },
          ]
        : [];

    const store = readDeskStore();
    const nextSeq = String((store.billDues?.length || 0) + 1).padStart(4, '0');
    const record: ClinicBillDueRecord = {
      id: crypto.randomUUID(),
      billRef:
        typeof body.billRef === 'string' && body.billRef.trim()
          ? body.billRef.trim().slice(0, 60)
          : `KN-DUE-${nextSeq}`,
      vendorName,
      category:
        body.category && allowedBillDueCategories.includes(body.category)
          ? body.category
          : 'Other',
      description:
        typeof body.description === 'string' ? body.description.trim().slice(0, 300) : '',
      billDate,
      dueDate,
      totalAmount,
      amountPaid: initialPaid,
      balanceDue,
      status: computeBillDueStatus(totalAmount, initialPaid, dueDate),
      recurring:
        body.recurring && allowedBillDueRecurring.includes(body.recurring)
          ? body.recurring
          : 'One-Time',
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 600) : '',
      payments,
      recordedBy: req.adminSession?.sub || 'Admin',
      createdAt: now,
      updatedAt: now,
    };

    store.billDues = [record, ...(store.billDues || [])];
    writeDeskStore(store);
    res.status(201).json(record);
  });

  app.put('/api/admin/desk/bill-dues/:id', requireAdminToken, (req, res) => {
    const store = readDeskStore();
    const list = store.billDues || [];
    const idx = list.findIndex((d) => d.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Bill due record not found.' });
      return;
    }
    const existing = list[idx];
    const body = req.body as Partial<ClinicBillDueRecord>;
    const totalAmount =
      body.totalAmount !== undefined
        ? Math.max(1, clampMoney(body.totalAmount, 5000000))
        : existing.totalAmount;
    const dueDate =
      typeof body.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate)
        ? body.dueDate
        : existing.dueDate;
    const amountPaid = Math.min(totalAmount, Math.max(0, existing.amountPaid));
    const balanceDue = Math.max(0, Math.round((totalAmount - amountPaid) * 100) / 100);

    const updated: ClinicBillDueRecord = {
      ...existing,
      billRef:
        typeof body.billRef === 'string' && body.billRef.trim()
          ? body.billRef.trim().slice(0, 60)
          : existing.billRef,
      vendorName:
        typeof body.vendorName === 'string' && body.vendorName.trim().length >= 2
          ? body.vendorName.trim().slice(0, 140)
          : existing.vendorName,
      category:
        body.category && allowedBillDueCategories.includes(body.category)
          ? body.category
          : existing.category,
      description:
        typeof body.description === 'string'
          ? body.description.trim().slice(0, 300)
          : existing.description,
      billDate:
        typeof body.billDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.billDate)
          ? body.billDate
          : existing.billDate,
      dueDate,
      totalAmount,
      amountPaid,
      balanceDue,
      status: computeBillDueStatus(totalAmount, amountPaid, dueDate),
      recurring:
        body.recurring && allowedBillDueRecurring.includes(body.recurring)
          ? body.recurring
          : existing.recurring,
      notes:
        typeof body.notes === 'string' ? body.notes.trim().slice(0, 600) : existing.notes,
      updatedAt: new Date().toISOString(),
    };

    list[idx] = updated;
    store.billDues = list;
    writeDeskStore(store);
    res.json(updated);
  });

  app.post('/api/admin/desk/bill-dues/:id/payments', requireAdminToken, (req: AuthedRequest, res) => {
    const store = readDeskStore();
    const list = store.billDues || [];
    const idx = list.findIndex((d) => d.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Bill due record not found.' });
      return;
    }
    const existing = list[idx];
    const body = req.body as {
      amount?: number;
      paidDate?: string;
      method?: ClinicBillDuePayment['method'];
      reference?: string;
      logAsExpense?: boolean;
    };
    const payAmount = clampMoney(body.amount, 5000000);
    if (payAmount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      return;
    }
    const remaining = Math.max(0, Math.round((existing.totalAmount - existing.amountPaid) * 100) / 100);
    if (remaining <= 0) {
      res.status(400).json({ error: 'This bill due is already fully paid.' });
      return;
    }
    const applied = Math.min(remaining, payAmount);
    const paidDate =
      typeof body.paidDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.paidDate)
        ? body.paidDate
        : todayLocalYmd();
    const method: ClinicBillDuePayment['method'] =
      body.method && allowedBillDueMethods.includes(body.method)
        ? body.method
        : 'Bank Transfer';
    const reference =
      typeof body.reference === 'string' ? body.reference.trim().slice(0, 80) : '';
    const recordedBy = req.adminSession?.sub || 'Admin';

    const paymentEntry: ClinicBillDuePayment = {
      id: crypto.randomUUID(),
      amount: applied,
      paidDate,
      method,
      reference,
      recordedBy,
    };

    const nextAmountPaid = Math.round((existing.amountPaid + applied) * 100) / 100;
    const nextBalance = Math.max(0, Math.round((existing.totalAmount - nextAmountPaid) * 100) / 100);
    const updated: ClinicBillDueRecord = {
      ...existing,
      amountPaid: nextAmountPaid,
      balanceDue: nextBalance,
      status: computeBillDueStatus(existing.totalAmount, nextAmountPaid, existing.dueDate),
      payments: [...(existing.payments || []), paymentEntry].slice(-50),
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    store.billDues = list;

    let expenseRecord: DeskExpenseRecord | null = null;
    if (body.logAsExpense) {
      const now = new Date().toISOString();
      expenseRecord = {
        id: crypto.randomUUID(),
        expenseDate: paidDate,
        category: mapBillDueCategoryToExpense(existing.category),
        description: `Bill Due Paid (${existing.billRef}): ${existing.vendorName}${existing.description ? ` · ${existing.description}` : ''}`.slice(0, 140),
        amount: applied,
        paidVia: method,
        recordedBy,
        createdAt: now,
        updatedAt: now,
      };
      store.expenses = [expenseRecord, ...(store.expenses || [])];
    }

    writeDeskStore(store);
    res.json({ billDue: updated, expense: expenseRecord });
  });

  app.delete('/api/admin/desk/bill-dues/:id', requireAdminToken, (req, res) => {
    const store = readDeskStore();
    const list = store.billDues || [];
    store.billDues = list.filter((d) => d.id !== req.params.id);
    addDeletedIds(store, 'billDues', [req.params.id]);
    writeDeskStore(store);
    res.json({ deleted: true });
  });

  // Admin Inventory Management (Physiotherapy Consumables, Modalities & Rehab Stock)
  const allowedInventoryCategories: InventoryCategory[] = [
    'Consumables',
    'Electrotherapy',
    'Exercise Rehab',
    'Supports & Braces',
    'Linens & Hygiene',
    'Other',
  ];
  const allowedInventoryUnits: InventoryUnit[] = [
    'Units',
    'Boxes',
    'Bottles',
    'Rolls',
    'Packs',
    'Pairs',
    'Sets',
  ];

  app.post('/api/admin/desk/inventory', requireAdminToken, (req, res) => {
    const body = req.body as Partial<ClinicInventoryItem>;
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
    if (name.length < 2) {
      res.status(400).json({ error: 'Inventory item name is required.' });
      return;
    }

    const store = readDeskStore();
    const existingList = store.inventory || [];
    const nextSeq = String(existingList.length + 1).padStart(3, '0');
    const now = new Date().toISOString();

    const item: ClinicInventoryItem = {
      id: crypto.randomUUID(),
      sku:
        typeof body.sku === 'string' && body.sku.trim()
          ? body.sku.trim().toUpperCase().slice(0, 32)
          : `KN-STK-${nextSeq}`,
      name,
      category:
        body.category && allowedInventoryCategories.includes(body.category)
          ? body.category
          : 'Consumables',
      unit:
        body.unit && allowedInventoryUnits.includes(body.unit) ? body.unit : 'Units',
      quantity: Math.min(100000, Math.max(0, Math.round(Number(body.quantity) || 0))),
      minStockLevel: Math.min(10000, Math.max(0, Math.round(Number(body.minStockLevel) || 5))),
      unitCost: clampMoney(body.unitCost, 200000),
      supplier: typeof body.supplier === 'string' ? body.supplier.trim().slice(0, 100) : '',
      lastRestockedDate:
        typeof body.lastRestockedDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(body.lastRestockedDate)
          ? body.lastRestockedDate
          : todayLocalYmd(),
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : '',
      createdAt: now,
      updatedAt: now,
    };

    store.inventory = [item, ...existingList];
    writeDeskStore(store);
    res.status(201).json(item);
  });

  app.put('/api/admin/desk/inventory/:id', requireAdminToken, (req, res) => {
    const store = readDeskStore();
    const list = store.inventory || [];
    const idx = list.findIndex((item) => item.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }
    const existing = list[idx];
    const body = req.body as Partial<ClinicInventoryItem>;

    const updated: ClinicInventoryItem = {
      ...existing,
      sku:
        typeof body.sku === 'string' && body.sku.trim()
          ? body.sku.trim().toUpperCase().slice(0, 32)
          : existing.sku,
      name:
        typeof body.name === 'string' && body.name.trim().length >= 2
          ? body.name.trim().slice(0, 120)
          : existing.name,
      category:
        body.category && allowedInventoryCategories.includes(body.category)
          ? body.category
          : existing.category,
      unit:
        body.unit && allowedInventoryUnits.includes(body.unit) ? body.unit : existing.unit,
      quantity:
        body.quantity !== undefined
          ? Math.min(100000, Math.max(0, Math.round(Number(body.quantity) || 0)))
          : existing.quantity,
      minStockLevel:
        body.minStockLevel !== undefined
          ? Math.min(10000, Math.max(0, Math.round(Number(body.minStockLevel) || 0)))
          : existing.minStockLevel,
      unitCost: body.unitCost !== undefined ? clampMoney(body.unitCost, 200000) : existing.unitCost,
      supplier:
        typeof body.supplier === 'string' ? body.supplier.trim().slice(0, 100) : existing.supplier,
      lastRestockedDate:
        typeof body.lastRestockedDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(body.lastRestockedDate)
          ? body.lastRestockedDate
          : existing.lastRestockedDate,
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : existing.notes,
      updatedAt: new Date().toISOString(),
    };

    list[idx] = updated;
    store.inventory = list;
    writeDeskStore(store);
    res.json(updated);
  });

  app.post('/api/admin/desk/inventory/:id/adjust', requireAdminToken, (req, res) => {
    const store = readDeskStore();
    const list = store.inventory || [];
    const idx = list.findIndex((item) => item.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }
    const body = req.body as { delta?: unknown };
    const delta = Math.round(Number(body.delta) || 0);
    const existing = list[idx];
    const nextQty = Math.min(100000, Math.max(0, existing.quantity + delta));
    const updated: ClinicInventoryItem = {
      ...existing,
      quantity: nextQty,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    store.inventory = list;
    writeDeskStore(store);
    res.json(updated);
  });

  app.post('/api/admin/desk/inventory/:id/restock', requireAdminToken, (req: AuthedRequest, res) => {
    const store = readDeskStore();
    const list = store.inventory || [];
    const idx = list.findIndex((item) => item.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }
    const body = req.body as {
      addQuantity?: unknown;
      unitCost?: unknown;
      supplier?: unknown;
      restockDate?: unknown;
      paidVia?: unknown;
      logAsExpense?: unknown;
    };
    const addQty = Math.min(50000, Math.max(1, Math.round(Number(body.addQuantity) || 0)));
    if (addQty < 1) {
      res.status(400).json({ error: 'Restock quantity must be at least 1.' });
      return;
    }
    const existing = list[idx];
    const nextUnitCost =
      body.unitCost !== undefined ? clampMoney(body.unitCost, 200000) : existing.unitCost;
    const now = new Date().toISOString();
    const restockDate =
      typeof body.restockDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.restockDate)
        ? body.restockDate
        : todayLocalYmd();

    const updated: ClinicInventoryItem = {
      ...existing,
      quantity: Math.min(100000, existing.quantity + addQty),
      unitCost: nextUnitCost,
      supplier:
        typeof body.supplier === 'string' && body.supplier.trim()
          ? body.supplier.trim().slice(0, 100)
          : existing.supplier,
      lastRestockedDate: restockDate,
      updatedAt: now,
    };
    list[idx] = updated;
    store.inventory = list;

    let loggedExpense: DeskExpenseRecord | null = null;
    const totalPurchase = clampMoney(addQty * nextUnitCost, 500000);
    if (body.logAsExpense === true && totalPurchase > 0) {
      const paidVia =
        typeof body.paidVia === 'string' &&
        allowedExpenseVia.includes(body.paidVia as DeskExpenseRecord['paidVia'])
          ? (body.paidVia as DeskExpenseRecord['paidVia'])
          : 'Cash';
      loggedExpense = {
        id: crypto.randomUUID(),
        expenseDate: restockDate,
        category: 'Inventory Restock',
        description: `Restock ${updated.name} (+${addQty} ${updated.unit})${updated.supplier ? ` from ${updated.supplier}` : ''}`,
        amount: totalPurchase,
        paidVia,
        recordedBy: req.adminSession?.sub || 'Admin',
        createdAt: now,
      };
      store.expenses = [loggedExpense, ...(store.expenses || [])];
    }

    writeDeskStore(store);
    res.json({ item: updated, loggedExpense });
  });

  app.delete('/api/admin/desk/inventory/:id', requireAdminToken, (req, res) => {
    const store = readDeskStore();
    const list = store.inventory || [];
    store.inventory = list.filter((item) => item.id !== req.params.id);
    addDeletedIds(store, 'inventory', [req.params.id]);
    writeDeskStore(store);
    res.json({ deleted: true });
  });

  registerClinicAiRoutes(app, {
    requireDeskOrAdminToken,
    readCmsConfig,
  });

  registerCarePlusRoutes(app, {
    dataDir: DATA_DIR,
    requireAdminToken,
  });

  registerSuperAdminRoutes(app, {
    dataDir: DATA_DIR,
    uploadsDir: UPLOADS_DIR,
    firebaseConfigFile: FIREBASE_CONFIG_FILE,
    sessionSecret: SESSION_SECRET,
    tokenTtlMs: TOKEN_TTL_MS,
    ensureDataDir,
    hashPassword,
    verifyPasswordHash,
    constantTimeMatch,
    verifyFirebaseSpecialistIdToken,
    readCmsConfig,
    writeCmsConfig,
    readDeskStore,
    writeDeskStore,
  });

  const resolveManagerAuth = (req: Request): GbpStaffSession | null => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    if (!token) return null;

    const adminPayload = verifySessionToken(token, ['admin']);
    if (adminPayload) {
      return { sub: adminPayload.sub, role: adminPayload.role };
    }

    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(encoded)
      .digest('base64url');
    if (!constantTimeMatch(sig, expectedSig)) return null;
    try {
      const parsed = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8')
      ) as { sub?: unknown; role?: unknown; exp?: unknown };
      if (
        parsed.role === 'superadmin' &&
        typeof parsed.sub === 'string' &&
        typeof parsed.exp === 'number' &&
        parsed.exp > Date.now()
      ) {
        return { sub: parsed.sub, role: 'superadmin' };
      }
      return null;
    } catch {
      return null;
    }
  };

  registerGoogleBusinessRoutes(app, {
    readCmsConfig,
    writeCmsConfig,
    resolveManagerAuth,
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '365d',
        immutable: true,
      })
    );
    app.use(
      express.static(distDir, {
        maxAge: '1h',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kamatchi Nalam Physio Care server listening on port ${PORT}`);
  });
}

void startServer();
