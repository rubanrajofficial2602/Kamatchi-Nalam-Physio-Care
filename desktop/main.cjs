const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  Notification,
  globalShortcut,
  powerMonitor,
  shell,
  dialog,
  ipcMain,
  session,
  nativeImage,
  clipboard,
} = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const crypto = require('crypto');

const APP_VERSION = '1.5.0';
const DEFAULT_SERVER_URL = 'https://ais-pre-zugmn6eryfxvk7lig4ccmf-625694377939.asia-east1.run.app';
const CUSTOM_DOMAIN_URL = 'https://kamatchinalamphysiocare.com';
const FALLBACK_SERVER_URL =
  'https://ais-pre-zugmn6eryfxvk7lig4ccmf-625694377939.asia-east1.run.app';

const DEFAULT_PROFILE = {
  key: 'clinic',
  appId: 'com.kamatchinalamphysiocare.clinic',
  productName: 'Kamatchi Nalam Clinic Portal',
  shortName: 'Clinic Portal',
  portalPath: '/clinic',
  fileSlug: 'KamatchiNalam-ClinicPortal',
  npmName: 'kamatchi-nalam-clinic-portal',
  userDataFolder: 'KamatchiNalam-ClinicPortal',
  partition: 'persist:kamatchi-clinic',
  exportsFolder: 'KamatchiNalam-Clinic-Exports',
  backupsFolder: 'KamatchiNalam-Clinic-Backups',
  focusShortcut: 'CommandOrControl+Shift+C',
  focusShortcutLabel: 'Ctrl+Shift+C',
  tagline: 'Standalone Clinic Desk Desktop App',
  description: 'Standalone Windows Desktop Application for Kamatchi Nalam Clinic Desk Portal',
  aboutSummary:
    'This standalone Windows application is dedicated exclusively to the Kamatchi Nalam Clinic Desk Portal with isolated local storage, exports, backups, and real-time Firebase Firestore sync.',
  commandDesc: 'Return to Clinic Desk queue, walk-ins, assessments & billing',
  blockedPaths: ['/admin', '/super-admin'],
};

function loadAppProfile() {
  try {
    const profileFile = path.join(__dirname, 'app-profile.json');
    if (fs.existsSync(profileFile)) {
      const parsed = JSON.parse(fs.readFileSync(profileFile, 'utf8'));
      return {
        ...DEFAULT_PROFILE,
        ...parsed,
        blockedPaths: Array.isArray(parsed.blockedPaths)
          ? parsed.blockedPaths.filter((p) => typeof p === 'string' && p.startsWith('/'))
          : DEFAULT_PROFILE.blockedPaths,
      };
    }
  } catch {
    // Use default fallback profile
  }
  return DEFAULT_PROFILE;
}

const PROFILE = loadAppProfile();
const PARTITION_NAME = PROFILE.partition;

// Isolate app identity and userData directory BEFORE requesting the single-instance lock
// so Clinic, Admin, and Super Admin apps run completely independently side-by-side.
app.setName(PROFILE.productName);
try {
  app.setPath('userData', path.join(app.getPath('appData'), PROFILE.userDataFolder));
} catch {
  // Ignore path override errors in restricted environments
}

const CONFIG_FILE = () => path.join(app.getPath('userData'), 'desktop-config.json');
const EXPORTS_ROOT = () => path.join(app.getPath('documents'), PROFILE.exportsFolder);
const BACKUPS_ROOT = () => path.join(app.getPath('documents'), PROFILE.backupsFolder);
const ICON_PNG = path.join(__dirname, 'assets', 'icon.png');
const ICON_ICO = path.join(__dirname, 'assets', 'icon.ico');

let mainWindow = null;
let splashWindow = null;
let lockWindow = null;
let pinDialogWindow = null;
let printPreviewWindow = null;
let printSourceWindow = null;
let aboutWindow = null;
let paletteWindow = null;
let tray = null;
let isQuitting = false;
let trayHintShown = false;
let cachedPrinters = [];
let idleTimer = null;
let lastDailyBackupDate = '';
let eyeComfortCssKey = null;

function logError(label, err) {
  try {
    const dir = BACKUPS_ROOT();
    fs.mkdirSync(dir, { recursive: true });
    const msg = `[${new Date().toISOString()}] ${label}: ${err && err.stack ? err.stack : err}\n`;
    fs.appendFileSync(path.join(dir, 'desktop-error.log'), msg, 'utf8');
  } catch {
    // Ignore log write failure
  }
}

process.on('uncaughtException', (err) => {
  logError('uncaughtException', err);
  try {
    dialog.showErrorBox(
      `${PROFILE.productName} — Startup Error`,
      `An unexpected error occurred:\n\n${err && err.message ? err.message : String(err)}\n\nPlease close and reopen the app, or check Documents\\${PROFILE.backupsFolder}\\desktop-error.log.`
    );
  } catch {
    // Ignore dialog failure
  }
});

process.on('unhandledRejection', (reason) => {
  logError('unhandledRejection', reason);
});

// ---------------------------------------------------------------------------
// Configuration & Secure PIN Hashing
// ---------------------------------------------------------------------------
function hashPin(pin, saltHex) {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pin), salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPinHash(pin, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  const actualBuf = crypto.scryptSync(String(pin), salt, 32);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function normalizeUrl(raw) {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_SERVER_URL;
  if (!/^https?:\/\//i.test(trimmed)) return `https://${trimmed}`;
  try {
    return new URL(trimmed).origin;
  } catch {
    return DEFAULT_SERVER_URL;
  }
}

function defaultConfig() {
  return {
    serverUrl: DEFAULT_SERVER_URL,
    startPortal: PROFILE.portalPath,
    autoLaunch: false,
    minimizeToTray: true,
    defaultPrinter: '',
    silentPrint: false,
    autoSaveExports: true,
    idleLockMinutes: 0, // 0 = disabled
    pinHash: '',
    lastBackupIso: '',
    lastBackupDate: '',
    alwaysOnTop: false,
    eyeComfortMode: false,
    zoomFactor: 1.0,
  };
}

function readConfig() {
  const base = defaultConfig();
  try {
    const file = CONFIG_FILE();
    if (fs.existsSync(file)) {
      const p = JSON.parse(fs.readFileSync(file, 'utf8'));
      const rawZoom = Number(p.zoomFactor);
      return {
        ...base,
        serverUrl: normalizeUrl(p.serverUrl || base.serverUrl),
        startPortal: PROFILE.portalPath,
        autoLaunch: Boolean(p.autoLaunch),
        minimizeToTray: p.minimizeToTray !== false,
        defaultPrinter: typeof p.defaultPrinter === 'string' ? p.defaultPrinter : '',
        silentPrint: Boolean(p.silentPrint),
        autoSaveExports: p.autoSaveExports !== false,
        idleLockMinutes: Number.isFinite(Number(p.idleLockMinutes)) ? Number(p.idleLockMinutes) : 0,
        pinHash: typeof p.pinHash === 'string' ? p.pinHash : '',
        lastBackupIso: typeof p.lastBackupIso === 'string' ? p.lastBackupIso : '',
        lastBackupDate: typeof p.lastBackupDate === 'string' ? p.lastBackupDate : '',
        alwaysOnTop: Boolean(p.alwaysOnTop),
        eyeComfortMode: Boolean(p.eyeComfortMode),
        zoomFactor: Number.isFinite(rawZoom) ? Math.max(0.6, Math.min(1.8, rawZoom)) : 1.0,
      };
    }
  } catch {
    // Return defaults if config is unreadable
  }
  return base;
}

function saveConfig(patch) {
  const current = readConfig();
  const merged = {
    ...current,
    ...patch,
    startPortal: PROFILE.portalPath,
  };
  merged.serverUrl = normalizeUrl(merged.serverUrl);
  try {
    fs.mkdirSync(path.dirname(CONFIG_FILE()), { recursive: true });
    fs.writeFileSync(CONFIG_FILE(), JSON.stringify(merged, null, 2), 'utf8');
  } catch {
    // Ignore write failure
  }
  return merged;
}

function publicConfig() {
  const { pinHash, ...rest } = readConfig();
  return { ...rest, hasPin: Boolean(pinHash) };
}

// ---------------------------------------------------------------------------
// Notifications & Folders
// ---------------------------------------------------------------------------
function showNotification(title, body) {
  try {
    if (!Notification.isSupported()) return;
    const icon = fs.existsSync(ICON_PNG) ? ICON_PNG : undefined;
    new Notification({ title, body, icon }).show();
  } catch {
    // Ignore notification errors on restricted environments
  }
}

function ensureDir(dirPath) {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
  } catch {
    // Ignore
  }
  return dirPath;
}

function todayStamp() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function dateTimeFileStamp() {
  const d = new Date();
  return `${todayStamp()}-${String(d.getHours()).padStart(2, '0')}${String(
    d.getMinutes()
  ).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
}

function getUniqueFilePath(dir, filename) {
  const ext = path.extname(filename);
  const base = path.basename(filename, ext);
  let candidate = path.join(dir, filename);
  let counter = 1;
  while (fs.existsSync(candidate) && counter < 200) {
    candidate = path.join(dir, `${base} (${counter})${ext}`);
    counter += 1;
  }
  return candidate;
}

// ---------------------------------------------------------------------------
// Local Backup Snapshot (Reads localStorage Backup Safely)
// ---------------------------------------------------------------------------
async function performLocalBackup(showToast = true) {
  try {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { ok: false, error: 'Main window is not ready.' };
    }
    const payload = await mainWindow.webContents.executeJavaScript(
      `(() => {
        const data = {};
        try {
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (!k) continue;
            // Never export session auth tokens or passwords in local backup JSON
            if (/token|secret|password|auth/i.test(k)) continue;
            data[k] = localStorage.getItem(k);
          }
        } catch (e) {}
        return { url: location.href, keys: Object.keys(data).length, data };
      })()`,
      true
    );

    const dir = ensureDir(BACKUPS_ROOT());
    const filePath = path.join(dir, `kn-backup-${dateTimeFileStamp()}.json`);
    const content = {
      app: PROFILE.productName,
      appId: PROFILE.appId,
      portal: PROFILE.portalPath,
      version: APP_VERSION,
      createdAtIso: new Date().toISOString(),
      sourceUrl: payload.url || readConfig().serverUrl,
      keyCount: payload.keys || 0,
      storageSnapshot: payload.data || {},
    };
    fs.writeFileSync(filePath, JSON.stringify(content, null, 2), 'utf8');

    // Keep only the 30 newest snapshots
    try {
      const files = fs
        .readdirSync(dir)
        .filter((f) => f.startsWith('kn-backup-') && f.endsWith('.json'))
        .sort()
        .reverse();
      files.slice(30).forEach((old) => {
        try {
          fs.unlinkSync(path.join(dir, old));
        } catch {
          // Ignore cleanup errors
        }
      });
    } catch {
      // Ignore cleanup errors
    }

    lastDailyBackupDate = todayStamp();
    saveConfig({ lastBackupIso: new Date().toISOString(), lastBackupDate: lastDailyBackupDate });
    if (showToast) {
      showNotification('Backup Saved', `Saved local backup snapshot (${payload.keys} items).`);
    }
    return { ok: true, filePath, keyCount: payload.keys };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Backup failed.' };
  }
}

function maybeRunDailyAutoBackup() {
  const today = todayStamp();
  const cfg = readConfig();
  if (lastDailyBackupDate === today || cfg.lastBackupDate === today) return;
  performLocalBackup(false).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Printer Selection & Printing
// ---------------------------------------------------------------------------
async function refreshPrinters() {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      cachedPrinters = await mainWindow.webContents.getPrintersAsync();
      buildAppMenu();
    }
  } catch {
    cachedPrinters = [];
  }
}

function printWindow(targetWin, customOpts) {
  const win = targetWin || mainWindow;
  if (!win || win.isDestroyed()) return Promise.resolve({ ok: false, error: 'Window unavailable' });
  const cfg = readConfig();
  const opts = {
    printBackground: customOpts && typeof customOpts.printBackground === 'boolean' ? customOpts.printBackground : true,
    silent: customOpts ? Boolean(customOpts.silent) : Boolean(cfg.silentPrint && cfg.defaultPrinter),
  };
  if (customOpts && customOpts.deviceName) {
    opts.deviceName = customOpts.deviceName;
  } else if (cfg.defaultPrinter) {
    opts.deviceName = cfg.defaultPrinter;
  }
  if (customOpts && typeof customOpts.landscape === 'boolean') {
    opts.landscape = customOpts.landscape;
  }
  if (customOpts && customOpts.copies) {
    opts.copies = Math.max(1, Math.min(50, Number(customOpts.copies) || 1));
  }
  if (customOpts && customOpts.scaleFactor) {
    opts.scaleFactor = Math.max(60, Math.min(140, Number(customOpts.scaleFactor) || 100));
  }
  if (customOpts && customOpts.pageSize) {
    opts.pageSize = customOpts.pageSize;
  }
  return new Promise((resolve) => {
    win.webContents.print(opts, (success, failureReason) => {
      if (!success && failureReason && failureReason !== 'cancelled') {
        showNotification('Print Warning', `Could not print: ${failureReason}`);
        resolve({ ok: false, error: failureReason });
      } else if (!success) {
        resolve({ ok: false, error: 'cancelled' });
      } else {
        resolve({ ok: true });
      }
    });
  });
}

function buildPrintToPdfOptions(options) {
  const allowedSizes = ['A4', 'Letter', 'Legal', 'A5'];
  const pageSize = allowedSizes.includes(options && options.pageSize) ? options.pageSize : 'A4';
  const allowedMargins = ['default', 'none', 'printableArea'];
  const marginType = allowedMargins.includes(options && options.marginsType)
    ? options.marginsType
    : 'default';
  const scalePct = Math.max(60, Math.min(140, Number(options && options.scaleFactor) || 100));
  return {
    printBackground: options && typeof options.printBackground === 'boolean' ? options.printBackground : true,
    landscape: Boolean(options && options.landscape),
    pageSize,
    scale: scalePct / 100,
    margins: { marginType },
    preferCSSPageSize: false,
  };
}

function openPrintPreview(targetWin) {
  const source =
    targetWin && !targetWin.isDestroyed() && targetWin !== printPreviewWindow
      ? targetWin
      : mainWindow;
  if (!source || source.isDestroyed()) return;
  printSourceWindow = source;

  if (printPreviewWindow && !printPreviewWindow.isDestroyed()) {
    printPreviewWindow.focus();
    printPreviewWindow.webContents.reload();
    return;
  }

  printPreviewWindow = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 860,
    minHeight: 580,
    parent: source,
    autoHideMenuBar: true,
    title: `Print Preview — ${PROFILE.productName}`,
    icon: fs.existsSync(ICON_PNG) ? ICON_PNG : undefined,
    backgroundColor: '#1B0A38',
    webPreferences: {
      preload: path.join(__dirname, 'print-preview-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  printPreviewWindow.loadFile(path.join(__dirname, 'print-preview.html'));
  printPreviewWindow.on('closed', () => {
    printPreviewWindow = null;
  });
}

// ---------------------------------------------------------------------------
// Stylish About, Command Palette, Snapshot, Always-on-Top & Eye-Comfort Mode
// ---------------------------------------------------------------------------
function openAboutWindow() {
  if (aboutWindow && !aboutWindow.isDestroyed()) {
    aboutWindow.focus();
    return;
  }
  aboutWindow = new BrowserWindow({
    width: 680,
    height: 600,
    resizable: false,
    autoHideMenuBar: true,
    parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
    title: `About ${PROFILE.productName}`,
    icon: fs.existsSync(ICON_PNG) ? ICON_PNG : undefined,
    backgroundColor: '#FAF8FF',
    webPreferences: {
      preload: path.join(__dirname, 'about-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  aboutWindow.loadFile(path.join(__dirname, 'about.html'));
  aboutWindow.on('closed', () => {
    aboutWindow = null;
  });
}

function openCommandPalette() {
  if (paletteWindow && !paletteWindow.isDestroyed()) {
    paletteWindow.close();
    return;
  }
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  paletteWindow = new BrowserWindow({
    width: 580,
    height: 440,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    parent,
    center: true,
    webPreferences: {
      preload: path.join(__dirname, 'palette-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  paletteWindow.loadFile(path.join(__dirname, 'command-palette.html'));
  paletteWindow.on('blur', () => {
    if (paletteWindow && !paletteWindow.isDestroyed()) paletteWindow.close();
  });
  paletteWindow.on('closed', () => {
    paletteWindow = null;
  });
}

async function captureWindowSnapshot(targetWin) {
  const win = targetWin && !targetWin.isDestroyed() ? targetWin : mainWindow;
  if (!win || win.isDestroyed()) return { ok: false, error: 'Window unavailable.' };
  try {
    const img = await win.webContents.capturePage();
    const targetDir = ensureDir(path.join(EXPORTS_ROOT(), todayStamp()));
    const dest = getUniqueFilePath(targetDir, `kn-snapshot-${dateTimeFileStamp()}.png`);
    fs.writeFileSync(dest, img.toPNG());
    showNotification('Snapshot Saved', `Saved ${path.basename(dest)} to Exports folder.`);
    return { ok: true, filePath: dest, fileName: path.basename(dest) };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Snapshot failed.' };
  }
}

function applyAlwaysOnTop(enabled) {
  const flag = Boolean(enabled);
  saveConfig({ alwaysOnTop: flag });
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(flag);
  }
  buildAppMenu();
  showNotification(
    flag ? 'Window Pinned on Top' : 'Window Unpinned',
    flag ? `${PROFILE.shortName} stays visible above other windows.` : 'Normal window stacking restored.'
  );
  return flag;
}

async function applyEyeComfortMode(enabled) {
  const flag = Boolean(enabled);
  saveConfig({ eyeComfortMode: flag });
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      if (eyeComfortCssKey) {
        await mainWindow.webContents.removeInsertedCSS(eyeComfortCssKey).catch(() => undefined);
        eyeComfortCssKey = null;
      }
      if (flag) {
        eyeComfortCssKey = await mainWindow.webContents.insertCSS(
          'html::after { content: ""; position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; background: rgba(255, 196, 120, 0.12); mix-blend-mode: multiply; } @media print { html::after { display: none !important; } }'
        );
      }
    } catch {
      // Ignore CSS injection errors
    }
  }
  buildAppMenu();
  return flag;
}

// ---------------------------------------------------------------------------
// Reception Privacy Lock & PIN Dialog
// ---------------------------------------------------------------------------
function openLockScreen() {
  const cfg = readConfig();
  if (!cfg.pinHash) {
    showNotification('Set a Lock PIN First', 'Use Security → Set / Change Lock PIN.');
    openPinDialog();
    return;
  }
  if (lockWindow && !lockWindow.isDestroyed()) {
    lockWindow.focus();
    return;
  }
  if (!mainWindow || mainWindow.isDestroyed()) return;

  lockWindow = new BrowserWindow({
    parent: mainWindow,
    modal: true,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    backgroundColor: '#1E0644',
    width: mainWindow.getBounds().width,
    height: mainWindow.getBounds().height,
    x: mainWindow.getBounds().x,
    y: mainWindow.getBounds().y,
    webPreferences: {
      preload: path.join(__dirname, 'lock-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  lockWindow.loadFile(path.join(__dirname, 'lock.html'));
  lockWindow.on('closed', () => {
    lockWindow = null;
  });
}

function openPinDialog() {
  if (pinDialogWindow && !pinDialogWindow.isDestroyed()) {
    pinDialogWindow.focus();
    return;
  }
  pinDialogWindow = new BrowserWindow({
    parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
    modal: true,
    width: 400,
    height: 360,
    resizable: false,
    autoHideMenuBar: true,
    title: `Set Lock PIN — ${PROFILE.shortName}`,
    icon: fs.existsSync(ICON_PNG) ? ICON_PNG : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'lock-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  pinDialogWindow.loadFile(path.join(__dirname, 'pin-dialog.html'));
  pinDialogWindow.on('closed', () => {
    pinDialogWindow = null;
  });
}

function startIdleLockMonitor() {
  if (idleTimer) clearInterval(idleTimer);
  idleTimer = setInterval(() => {
    const cfg = readConfig();
    if (!cfg.pinHash || !cfg.idleLockMinutes || cfg.idleLockMinutes <= 0) return;
    if (lockWindow && !lockWindow.isDestroyed()) return;
    if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return;
    try {
      const idleSec = powerMonitor.getSystemIdleTime();
      if (idleSec >= cfg.idleLockMinutes * 60) {
        openLockScreen();
      }
    } catch {
      // Ignore powerMonitor errors
    }
  }, 15000);
}

// ---------------------------------------------------------------------------
// Connection Check & Offline Recovery Page
// ---------------------------------------------------------------------------
function pingUrl(targetUrl) {
  return new Promise((resolve) => {
    const start = Date.now();
    try {
      const req = https.request(
        targetUrl,
        { method: 'HEAD', timeout: 6000 },
        (res) => {
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 500,
            statusCode: res.statusCode || 0,
            latencyMs: Date.now() - start,
          });
          res.resume();
        }
      );
      req.on('error', (err) => {
        resolve({ ok: false, statusCode: 0, latencyMs: Date.now() - start, error: err.message });
      });
      req.on('timeout', () => {
        req.destroy();
        resolve({ ok: false, statusCode: 0, latencyMs: Date.now() - start, error: 'Timed out' });
      });
      req.end();
    } catch (err) {
      resolve({ ok: false, statusCode: 0, latencyMs: 0, error: String(err) });
    }
  });
}

async function showConnectionCheckDialog() {
  const cfg = readConfig();
  const primary = await pingUrl(cfg.serverUrl);
  const backup = await pingUrl(FALLBACK_SERVER_URL);
  const statusLine = primary.ok
    ? `ONLINE (HTTP ${primary.statusCode}, ${primary.latencyMs} ms)`
    : `OFFLINE (${primary.error || `HTTP ${primary.statusCode}`})`;
  const backupLine = backup.ok
    ? `ONLINE (HTTP ${backup.statusCode}, ${backup.latencyMs} ms)`
    : `OFFLINE (${backup.error || `HTTP ${backup.statusCode}`})`;

  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const { response } = await dialog.showMessageBox(win, {
    type: primary.ok ? 'info' : 'warning',
    title: `Connection Check — ${PROFILE.shortName}`,
    message: `${PROFILE.productName} v${APP_VERSION}`,
    detail: [
      `App ID: ${PROFILE.appId}`,
      `Dedicated Portal: ${PROFILE.portalPath}`,
      `Active Server: ${cfg.serverUrl}`,
      `Status: ${statusLine}`,
      '',
      `Backup AI Studio URL: ${backupLine}`,
      `Default Printer: ${cfg.defaultPrinter || 'System Default'}`,
      `Idle Auto-Lock: ${cfg.idleLockMinutes > 0 ? `${cfg.idleLockMinutes} min` : 'Off'} (${
        cfg.pinHash ? 'PIN set' : 'No PIN'
      })`,
      `Last Local Backup: ${cfg.lastBackupIso || 'Not yet run'}`,
      `Electron: ${process.versions.electron}  |  Node: ${process.versions.node}`,
    ].join('\n'),
    buttons: ['OK', 'Clear Cache & Reload', 'Open App Data Folder'],
    defaultId: 0,
    cancelId: 0,
  });

  if (response === 1 && mainWindow && !mainWindow.isDestroyed()) {
    await session.fromPartition(PARTITION_NAME).clearCache();
    loadPortal(mainWindow);
    showNotification('Cache Cleared', 'Reloaded fresh files from your live server.');
  } else if (response === 2) {
    shell.openPath(app.getPath('userData'));
  }
}

function buildOfflineHtml(serverUrl, errorDescription) {
  const safeUrl = String(serverUrl).replace(/[<>&"]/g, '');
  const safeFallback = FALLBACK_SERVER_URL.replace(/[<>&"]/g, '');
  const safeErr = String(errorDescription || 'Unable to connect to the live server.').replace(
    /[<>&"]/g,
    ''
  );
  const safeTitle = String(PROFILE.productName).replace(/[<>&"]/g, '');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${safeTitle} — Offline / Reconnect</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; background: #F5F1FC; color: #170F26; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 24px; }
  .card { max-width: 560px; width: 100%; background: #fff; border: 1px solid #D5C7F2; border-radius: 16px; overflow: hidden; box-shadow: 0 12px 32px rgba(35,8,78,0.12); }
  .hdr { background: linear-gradient(135deg, #23084E, #5B21B6); color: #fff; padding: 20px 24px; }
  .hdr h1 { margin: 0 0 4px; font-size: 18px; }
  .hdr p { margin: 0; font-size: 12px; color: #DDD6FE; }
  .body { padding: 22px 24px; font-size: 13px; line-height: 1.5; }
  .err { background: #FEF2F2; border: 1px solid #FECACA; color: #991B1B; padding: 10px 12px; border-radius: 10px; font-size: 12px; margin-bottom: 14px; }
  label { display: block; font-size: 12px; font-weight: 700; color: #23084E; margin-bottom: 6px; }
  input { width: 100%; padding: 10px 12px; border: 1px solid #C4B5FD; border-radius: 10px; font-size: 13px; font-family: Consolas, monospace; margin-bottom: 12px; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
  button { padding: 9px 13px; border-radius: 10px; border: 1px solid #D5C7F2; background: #FAF8FF; color: #23084E; font-size: 12px; font-weight: 700; cursor: pointer; }
  button.primary { background: #5B21B6; border-color: #5B21B6; color: #fff; }
  .note { margin-top: 10px; font-size: 11px; color: #4D3F68; }
</style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <h1>${safeTitle}</h1>
      <p>Standalone Windows Desktop Edition v${APP_VERSION} · Reconnect Assistant</p>
    </div>
    <div class="body">
      <div class="err"><strong>Offline or server unreachable:</strong> ${safeUrl}<br/>${safeErr}</div>
      <label for="url">Live Server URL</label>
      <input id="url" type="text" value="${safeUrl}" />
      <div class="row">
        <button class="primary" onclick="retry()">Retry Connection</button>
        <button onclick="saveAndOpen()">Save &amp; Connect</button>
        <button onclick="useFallback()">Use Published Backup URL</button>
      </div>
      <div class="row">
        <button onclick="openBackups()">Open Backups Folder</button>
        <button onclick="openExports()">Open Exports Folder</button>
      </div>
      <div class="note">
        This application's isolated local backups &amp; exported PDFs remain accessible above while offline. All cloud records remain safely stored in Firebase Firestore and sync automatically once internet returns.
      </div>
    </div>
  </div>
  <script>
    function retry() { window.kamatchiDesktop && window.kamatchiDesktop.retryLoad(); }
    async function saveAndOpen() {
      const val = document.getElementById('url').value;
      if (window.kamatchiDesktop) {
        await window.kamatchiDesktop.openServerSettings(val);
        window.kamatchiDesktop.openPortal();
      }
    }
    async function useFallback() {
      if (window.kamatchiDesktop) {
        await window.kamatchiDesktop.openServerSettings('${safeFallback}');
        window.kamatchiDesktop.openPortal();
      }
    }
    function openBackups() { window.kamatchiDesktop && window.kamatchiDesktop.openBackupsFolder(); }
    function openExports() { window.kamatchiDesktop && window.kamatchiDesktop.openExportsFolder(); }
  </script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Safe Update Check (Prevents cross-overwriting between the 3 separate apps)
// ---------------------------------------------------------------------------
const RELEASES_PAGE_URL =
  'https://github.com/rubanrajofficial2602/Kamatchi-Nalam-Physio-Care/releases/latest';

function setupAutoUpdater() {
  // Silent auto-install is intentionally disabled for the 3-in-1 isolated portal builds
  // so one portal app can never accidentally overwrite itself with a different portal's installer.
}

function fetchLatestReleaseVersion() {
  return new Promise((resolve) => {
    const req = https.get(
      'https://api.github.com/repos/rubanrajofficial2602/Kamatchi-Nalam-Physio-Care/releases/latest',
      {
        timeout: 6000,
        headers: { 'User-Agent': `${PROFILE.fileSlug}/${APP_VERSION}` },
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            const tag = typeof parsed.tag_name === 'string' ? parsed.tag_name.replace(/^v/i, '') : '';
            resolve({ ok: res.statusCode >= 200 && res.statusCode < 300 && Boolean(tag), version: tag });
          } catch {
            resolve({ ok: false, version: '' });
          }
        });
      }
    );
    req.on('error', () => resolve({ ok: false, version: '' }));
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, version: '' });
    });
  });
}

async function manualCheckForUpdates() {
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const result = await fetchLatestReleaseVersion();
  if (result.ok && result.version && result.version !== APP_VERSION) {
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      title: `Update Available — ${PROFILE.shortName}`,
      message: `A newer version (v${result.version}) is available.`,
      detail: `You are currently running ${PROFILE.productName} v${APP_VERSION}.\n\nOpen GitHub Releases to download the latest 3-in-1 Windows ZIP bundle and update only ${PROFILE.shortName}.`,
      buttons: ['Open Releases Page', 'Later'],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) {
      shell.openExternal(RELEASES_PAGE_URL).catch(() => undefined);
    }
    return;
  }

  dialog.showMessageBox(win, {
    type: 'info',
    title: `Updates — ${PROFILE.shortName}`,
    message: result.ok
      ? `${PROFILE.productName} is up to date (v${APP_VERSION}).`
      : `Running ${PROFILE.productName} v${APP_VERSION}`,
    detail: result.ok
      ? 'Regular web portal improvements also update automatically whenever you press Ctrl+R.'
      : 'Could not reach GitHub Releases right now. Check your internet connection or open the releases page manually.',
    buttons: ['OK', 'Open Releases Page'],
    defaultId: 0,
    cancelId: 0,
  }).then(({ response }) => {
    if (response === 1) {
      shell.openExternal(RELEASES_PAGE_URL).catch(() => undefined);
    }
  }).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Isolated Single-Portal Navigation & Dual-Monitor Window Support
// ---------------------------------------------------------------------------
function isBlockedPortalUrl(targetUrl, appOrigin) {
  try {
    const u = new URL(targetUrl);
    const sameAppHost =
      u.origin === appOrigin ||
      u.hostname.toLowerCase() === 'kamatchinalamphysiocare.com' ||
      u.hostname.toLowerCase().endsWith('.run.app');
    if (!sameAppHost) return false;
    const p = (u.pathname || '/').replace(/\/+$/, '') || '/';
    return PROFILE.blockedPaths.some((blocked) => {
      const bp = blocked.replace(/\/+$/, '');
      return p === bp || p.startsWith(`${bp}/`);
    });
  } catch {
    return false;
  }
}

function isSameOriginOrAuth(targetUrl, appOrigin) {
  try {
    const u = new URL(targetUrl);
    if (u.origin === appOrigin) return true;
    const host = u.hostname.toLowerCase();
    return (
      host === 'accounts.google.com' ||
      host.endsWith('.firebaseapp.com') ||
      host.endsWith('.web.app') ||
      host === 'apis.google.com' ||
      host === 'ssl.gstatic.com' ||
      host === 'kamatchinalamphysiocare.com' ||
      host.endsWith('.run.app')
    );
  } catch {
    return false;
  }
}

function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (!mainWindow.isVisible()) mainWindow.show();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
}

function loadPortal(targetWin) {
  const win = targetWin && !targetWin.isDestroyed() ? targetWin : mainWindow;
  if (!win || win.isDestroyed()) {
    createMainWindow();
    return;
  }
  const cfg = readConfig();
  win.loadURL(`${cfg.serverUrl}${PROFILE.portalPath}`).catch(() => {
    // Handled by did-fail-load
  });
}

function notifyBlockedPortal() {
  showNotification(
    `Standalone ${PROFILE.shortName}`,
    `This app only opens ${PROFILE.shortName}. Launch the separate portal app for other modules.`
  );
}

function wireWindowBehavior(win, portalLabel) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    const activeOrigin = readConfig().serverUrl;
    if (isBlockedPortalUrl(url, activeOrigin)) {
      notifyBlockedPortal();
      return { action: 'deny' };
    }
    if (isSameOriginOrAuth(url, activeOrigin)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 580,
          height: 700,
          autoHideMenuBar: true,
          webPreferences: {
            partition: PARTITION_NAME,
            contextIsolation: true,
            nodeIntegration: false,
          },
        },
      };
    }
    shell.openExternal(url).catch(() => undefined);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    const activeOrigin = readConfig().serverUrl;
    if (url.startsWith('data:') || url.startsWith('about:')) return;
    if (isBlockedPortalUrl(url, activeOrigin)) {
      event.preventDefault();
      notifyBlockedPortal();
      return;
    }
    if (isSameOriginOrAuth(url, activeOrigin)) return;
    event.preventDefault();
    shell.openExternal(url).catch(() => undefined);
  });

  // Also block SPA (React Router) client-side navigation into the other portals
  win.webContents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (!isMainFrame || url.startsWith('data:') || url.startsWith('about:')) return;
    const activeOrigin = readConfig().serverUrl;
    if (isBlockedPortalUrl(url, activeOrigin)) {
      notifyBlockedPortal();
      loadPortal(win);
    }
  });

  win.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      if (validatedURL && validatedURL.startsWith('data:')) return;
      const current = readConfig();
      if (
        current.serverUrl !== FALLBACK_SERVER_URL &&
        validatedURL &&
        validatedURL.startsWith(current.serverUrl)
      ) {
        saveConfig({ serverUrl: FALLBACK_SERVER_URL });
        loadPortal(win);
        return;
      }
      const html = buildOfflineHtml(current.serverUrl, errorDescription);
      win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      if (portalLabel === 'main') {
        showNotification('Offline Mode', `Could not reach live server for ${PROFILE.shortName}.`);
      }
    }
  );

  win.webContents.on('did-navigate', (_event, url, httpResponseCode) => {
    if (httpResponseCode && httpResponseCode >= 400 && !url.startsWith('data:')) {
      const current = readConfig();
      if (url.startsWith(CUSTOM_DOMAIN_URL)) {
        saveConfig({ serverUrl: FALLBACK_SERVER_URL });
        loadPortal(win);
        showNotification(
          'Switched to Backup Live URL',
          `Custom domain returned an error, so ${PROFILE.shortName} connected to your live backup URL automatically.`
        );
      } else {
        const html = buildOfflineHtml(
          current.serverUrl,
          `Server returned HTTP ${httpResponseCode}.`
        );
        win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      }
    }
  });
}

function openSecondaryWindow() {
  const cfg = readConfig();
  const child = new BrowserWindow({
    width: 1220,
    height: 780,
    minWidth: 900,
    minHeight: 600,
    title: `${PROFILE.productName} (Secondary Window)`,
    icon: fs.existsSync(ICON_PNG) ? ICON_PNG : undefined,
    backgroundColor: '#23084E',
    webPreferences: {
      partition: PARTITION_NAME,
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  wireWindowBehavior(child, 'secondary');
  child.loadURL(`${cfg.serverUrl}${PROFILE.portalPath}`).catch(() => undefined);
}

function showServerUrlDialog() {
  const cfg = readConfig();
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  dialog
    .showMessageBox(win, {
      type: 'question',
      title: `Choose Live Server URL — ${PROFILE.shortName}`,
      message: `Select which live server ${PROFILE.productName} should connect to:`,
      detail: `Current URL:\n${cfg.serverUrl}\n\nDedicated Portal: ${PROFILE.portalPath}\nAll data stays synced live with Firebase Firestore.`,
      buttons: [
        'Custom Domain (kamatchinalamphysiocare.com)',
        'AI Studio Published URL (Backup)',
        'Cancel',
      ],
      defaultId: 0,
      cancelId: 2,
    })
    .then(({ response }) => {
      if (response === 0) {
        saveConfig({ serverUrl: CUSTOM_DOMAIN_URL });
        loadPortal(mainWindow);
      } else if (response === 1) {
        saveConfig({ serverUrl: FALLBACK_SERVER_URL });
        loadPortal(mainWindow);
      }
    })
    .catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Application Menu & System Tray
// ---------------------------------------------------------------------------
function buildAppMenu() {
  const cfg = readConfig();
  const printerItems = [
    {
      label: 'System Default Printer',
      type: 'radio',
      checked: !cfg.defaultPrinter,
      click: () => {
        saveConfig({ defaultPrinter: '' });
        buildAppMenu();
      },
    },
    ...cachedPrinters.map((pr) => ({
      label: pr.displayName || pr.name,
      type: 'radio',
      checked: cfg.defaultPrinter === pr.name,
      click: () => {
        saveConfig({ defaultPrinter: pr.name });
        buildAppMenu();
      },
    })),
    { type: 'separator' },
    {
      label: 'Silent Print (Skip Preview Dialog)',
      type: 'checkbox',
      checked: cfg.silentPrint,
      click: (item) => {
        saveConfig({ silentPrint: item.checked });
      },
    },
    {
      label: 'Refresh Printers List',
      click: () => {
        refreshPrinters().catch(() => undefined);
      },
    },
  ];

  const template = [
    {
      label: 'Portal',
      submenu: [
        {
          label: `Open ${PROFILE.shortName}`,
          accelerator: PROFILE.focusShortcut,
          click: () => loadPortal(mainWindow),
        },
        {
          label: `New ${PROFILE.shortName} Window (Dual Monitor)`,
          click: () => openSecondaryWindow(),
        },
        { type: 'separator' },
        {
          label: 'Quit Completely',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ],
    },
    {
      label: 'Actions',
      submenu: [
        {
          label: 'Quick Command Palette...',
          accelerator: 'CmdOrCtrl+K',
          click: () => openCommandPalette(),
        },
        {
          label: 'Print Preview Studio...',
          accelerator: 'CmdOrCtrl+P',
          click: () => openPrintPreview(BrowserWindow.getFocusedWindow() || mainWindow),
        },
        {
          label: 'Quick Print (Skip Preview)',
          click: () => printWindow(BrowserWindow.getFocusedWindow() || mainWindow),
        },
        {
          label: 'Capture Snapshot (PNG)',
          click: () => {
            captureWindowSnapshot(BrowserWindow.getFocusedWindow() || mainWindow).catch(() => undefined);
          },
        },
        {
          label: 'Printer Settings',
          submenu: printerItems,
        },
        { type: 'separator' },
        {
          label: 'Auto-Save Exports to Dated Folder',
          type: 'checkbox',
          checked: cfg.autoSaveExports,
          click: (item) => {
            saveConfig({ autoSaveExports: item.checked });
          },
        },
        {
          label: 'Open Exports Folder',
          click: () => shell.openPath(ensureDir(EXPORTS_ROOT())),
        },
        { type: 'separator' },
        {
          label: 'Backup Local Data Now',
          click: () => {
            performLocalBackup(true).catch(() => undefined);
          },
        },
        {
          label: 'Open Backups Folder',
          click: () => shell.openPath(ensureDir(BACKUPS_ROOT())),
        },
        { type: 'separator' },
        {
          label: 'Start Automatically with Windows',
          type: 'checkbox',
          checked: cfg.autoLaunch,
          click: (item) => {
            saveConfig({ autoLaunch: item.checked });
            try {
              app.setLoginItemSettings({ openAtLogin: item.checked });
            } catch {
              // Ignored on non-supported OS
            }
          },
        },
        {
          label: 'Minimize to System Tray on Close',
          type: 'checkbox',
          checked: cfg.minimizeToTray,
          click: (item) => {
            saveConfig({ minimizeToTray: item.checked });
          },
        },
        { type: 'separator' },
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            const win = BrowserWindow.getFocusedWindow() || mainWindow;
            if (win) win.webContents.reload();
          },
        },
        {
          label: 'Hard Reload',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => {
            const win = BrowserWindow.getFocusedWindow() || mainWindow;
            if (win) win.webContents.reloadIgnoringCache();
          },
        },
        {
          label: 'Switch Live Server URL...',
          click: () => showServerUrlDialog(),
        },
      ],
    },
    {
      label: 'Security',
      submenu: [
        {
          label: 'Lock Screen Now',
          accelerator: 'CmdOrCtrl+L',
          click: () => openLockScreen(),
        },
        {
          label: cfg.pinHash ? 'Change / Disable Lock PIN...' : 'Set Lock PIN...',
          click: () => openPinDialog(),
        },
        { type: 'separator' },
        {
          label: 'Auto-Lock After Idle',
          submenu: [
            { label: 'Off', minutes: 0 },
            { label: '5 Minutes', minutes: 5 },
            { label: '10 Minutes', minutes: 10 },
            { label: '15 Minutes', minutes: 15 },
            { label: '30 Minutes', minutes: 30 },
          ].map((opt) => ({
            label: opt.label,
            type: 'radio',
            checked: cfg.idleLockMinutes === opt.minutes,
            click: () => {
              saveConfig({ idleLockMinutes: opt.minutes });
              buildAppMenu();
            },
          })),
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Always on Top (Pin Window)',
          type: 'checkbox',
          accelerator: 'CmdOrCtrl+Shift+T',
          checked: cfg.alwaysOnTop,
          click: (item) => applyAlwaysOnTop(item.checked),
        },
        {
          label: 'Eye-Comfort Reading Mode',
          type: 'checkbox',
          checked: cfg.eyeComfortMode,
          click: (item) => {
            applyEyeComfortMode(item.checked).catch(() => undefined);
          },
        },
        { type: 'separator' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'resetZoom' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Connection Check & Diagnostics',
          click: () => {
            showConnectionCheckDialog().catch(() => undefined);
          },
        },
        {
          label: 'Check for Updates...',
          click: () => {
            manualCheckForUpdates().catch(() => undefined);
          },
        },
        {
          label: 'Open Current Page in Browser',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              shell.openExternal(mainWindow.webContents.getURL()).catch(() => undefined);
            }
          },
        },
        { type: 'separator' },
        {
          label: `About ${PROFILE.shortName}`,
          click: () => openAboutWindow(),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  try {
    const imgPath = fs.existsSync(ICON_ICO) ? ICON_ICO : ICON_PNG;
    const image = fs.existsSync(imgPath)
      ? nativeImage.createFromPath(imgPath).resize({ width: 16, height: 16 })
      : nativeImage.createEmpty();
    tray = new Tray(image);
    tray.setToolTip(PROFILE.productName);
    const contextMenu = Menu.buildFromTemplate([
      { label: `Show ${PROFILE.shortName}`, click: () => focusMainWindow() },
      { label: `Return to ${PROFILE.shortName} Home`, click: () => { focusMainWindow(); loadPortal(mainWindow); } },
      { label: 'New Window (Dual Monitor)', click: () => openSecondaryWindow() },
      { type: 'separator' },
      { label: 'Command Palette (Ctrl+K)', click: () => { focusMainWindow(); openCommandPalette(); } },
      { label: 'Print Preview Studio...', click: () => { focusMainWindow(); openPrintPreview(mainWindow); } },
      { label: 'Capture Snapshot (PNG)', click: () => captureWindowSnapshot(mainWindow).catch(() => undefined) },
      { label: 'Backup Local Data Now', click: () => performLocalBackup(true).catch(() => undefined) },
      { label: 'Open Exports Folder', click: () => shell.openPath(ensureDir(EXPORTS_ROOT())) },
      { label: 'Lock Screen', click: () => openLockScreen() },
      { label: 'Check for Updates', click: () => manualCheckForUpdates().catch(() => undefined) },
      { label: 'About This Application', click: () => { focusMainWindow(); openAboutWindow(); } },
      { type: 'separator' },
      {
        label: 'Quit Completely',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(contextMenu);
    tray.on('click', () => {
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
        if (mainWindow.isFocused()) mainWindow.hide();
        else mainWindow.focus();
      } else {
        focusMainWindow();
      }
    });
  } catch {
    tray = null;
  }
}

function registerGlobalShortcuts() {
  // Register ONLY this standalone app's unique focus shortcut globally so all 3 apps
  // (Clinic, Admin, Super Admin) can run side-by-side with zero shortcut conflicts.
  try {
    globalShortcut.register(PROFILE.focusShortcut, () => {
      focusMainWindow();
    });
  } catch {
    // Ignore shortcut conflicts
  }
}

// ---------------------------------------------------------------------------
// Dynamic Animated Splash & Main Window Creation
// ---------------------------------------------------------------------------
function sendSplashStatus(progress, message) {
  if (splashWindow && !splashWindow.isDestroyed()) {
    try {
      splashWindow.webContents.send('splash:status', {
        progress,
        message,
        version: APP_VERSION,
        productName: PROFILE.productName,
        shortName: PROFILE.shortName,
        tagline: PROFILE.tagline,
        focusShortcutLabel: PROFILE.focusShortcutLabel,
      });
    } catch {
      // Ignore if splash closed
    }
  }
}

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 500,
    height: 340,
    frame: false,
    resizable: false,
    transparent: false,
    alwaysOnTop: true,
    backgroundColor: '#160433',
    center: true,
    show: true,
    icon: fs.existsSync(ICON_PNG) ? ICON_PNG : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'splash-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  splashWindow.loadFile(path.join(__dirname, 'splash.html'));
  splashWindow.webContents.once('did-finish-load', () => {
    sendSplashStatus(22, `Initializing ${PROFILE.shortName}...`);
  });
  splashWindow.on('closed', () => {
    splashWindow = null;
  });
}

function closeSplash() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
    splashWindow = null;
  }
}

function createMainWindow() {
  const ses = session.fromPartition(PARTITION_NAME);

  // Organized dated download folder OR Save As dialog
  ses.removeAllListeners('will-download');
  ses.on('will-download', (_event, item) => {
    const activeCfg = readConfig();
    if (activeCfg.autoSaveExports) {
      const targetDir = ensureDir(path.join(EXPORTS_ROOT(), todayStamp()));
      const dest = getUniqueFilePath(targetDir, item.getFilename());
      item.setSavePath(dest);
      item.once('done', (_e, state) => {
        if (state === 'completed') {
          showNotification('File Exported', `Saved ${path.basename(dest)} to Exports folder.`);
        }
      });
    } else {
      item.setSaveDialogOptions({
        title: 'Save Exported File',
        defaultPath: item.getFilename(),
      });
    }
  });

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: PROFILE.productName,
    icon: fs.existsSync(ICON_PNG) ? ICON_PNG : undefined,
    backgroundColor: '#23084E',
    autoHideMenuBar: false,
    show: false,
    webPreferences: {
      partition: PARTITION_NAME,
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const reveal = () => {
    sendSplashStatus(100, 'Workspace ready!');
    closeSplash();
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (readConfig().alwaysOnTop) {
        mainWindow.setAlwaysOnTop(true);
      }
      if (!mainWindow.isVisible()) {
        mainWindow.maximize();
        mainWindow.show();
      }
      mainWindow.focus();
    }
  };

  mainWindow.once('ready-to-show', () => sendSplashStatus(78, `Rendering ${PROFILE.shortName} interface...`));
  mainWindow.once('ready-to-show', reveal);
  mainWindow.webContents.once('did-finish-load', reveal);
  mainWindow.webContents.once('did-fail-load', reveal);
  // Safety fallback so splash screen never stays stuck forever
  setTimeout(reveal, 4200);

  mainWindow.webContents.on('did-finish-load', () => {
    const activeCfg = readConfig();
    if (activeCfg.zoomFactor && activeCfg.zoomFactor !== 1.0) {
      mainWindow.webContents.setZoomFactor(activeCfg.zoomFactor);
    }
    if (activeCfg.eyeComfortMode) {
      applyEyeComfortMode(true).catch(() => undefined);
    }
    refreshPrinters().catch(() => undefined);
    setTimeout(maybeRunDailyAutoBackup, 4000);
  });

  mainWindow.webContents.on('zoom-changed', () => {
    try {
      const zf = mainWindow.webContents.getZoomFactor();
      saveConfig({ zoomFactor: zf });
    } catch {
      // Ignore
    }
  });

  mainWindow.on('close', (event) => {
    const activeCfg = readConfig();
    if (!isQuitting && activeCfg.minimizeToTray && tray) {
      event.preventDefault();
      mainWindow.hide();
      if (!trayHintShown) {
        trayHintShown = true;
        showNotification(
          `${PROFILE.shortName} Running in System Tray`,
          `Click the ${PROFILE.shortName} icon near the clock to reopen, or choose Quit Completely.`
        );
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  wireWindowBehavior(mainWindow, 'main');
  buildAppMenu();
  loadPortal(mainWindow);
}

// ---------------------------------------------------------------------------
// IPC Handlers
// ---------------------------------------------------------------------------
ipcMain.on('desktop:print', () => printWindow(BrowserWindow.getFocusedWindow() || mainWindow));
ipcMain.on('desktop:print-preview', () => openPrintPreview(BrowserWindow.getFocusedWindow() || mainWindow));
ipcMain.on('desktop:open-palette', () => openCommandPalette());
ipcMain.on('desktop:open-about', () => openAboutWindow());
ipcMain.on('desktop:open-portal', () => loadPortal(mainWindow));
ipcMain.on('desktop:open-new-window', () => openSecondaryWindow());
ipcMain.on('desktop:retry', () => loadPortal(mainWindow));
ipcMain.on('desktop:notify', (_e, payload) => {
  if (payload && payload.title) showNotification(String(payload.title), String(payload.body || ''));
});
ipcMain.on('desktop:open-backups', () => shell.openPath(ensureDir(BACKUPS_ROOT())));
ipcMain.on('desktop:open-exports', () => shell.openPath(ensureDir(EXPORTS_ROOT())));
ipcMain.on('desktop:lock-now', () => openLockScreen());
ipcMain.on('desktop:check-updates', () => {
  manualCheckForUpdates().catch(() => undefined);
});

ipcMain.handle('desktop:get-profile', () => ({
  key: PROFILE.key,
  appId: PROFILE.appId,
  productName: PROFILE.productName,
  shortName: PROFILE.shortName,
  portalPath: PROFILE.portalPath,
  tagline: PROFILE.tagline,
  aboutSummary: PROFILE.aboutSummary,
  commandDesc: PROFILE.commandDesc,
  focusShortcutLabel: PROFILE.focusShortcutLabel,
  version: APP_VERSION,
}));
ipcMain.handle('desktop:get-config', () => publicConfig());
ipcMain.handle('desktop:set-server-url', (_e, url) => {
  saveConfig({ serverUrl: url });
  buildAppMenu();
  return publicConfig();
});
ipcMain.handle('desktop:backup-now', () => performLocalBackup(true));
ipcMain.handle('desktop:capture-snapshot', () => captureWindowSnapshot(mainWindow));
ipcMain.handle('desktop:toggle-pin', () => applyAlwaysOnTop(!readConfig().alwaysOnTop));
ipcMain.handle('desktop:toggle-comfort', () => applyEyeComfortMode(!readConfig().eyeComfortMode));
ipcMain.handle('desktop:connection-check', async () => {
  const cfg = readConfig();
  return { serverUrl: cfg.serverUrl, ...(await pingUrl(cfg.serverUrl)) };
});

// Print Preview Studio IPC
ipcMain.handle('print-preview:init', async () => {
  await refreshPrinters();
  const cfg = readConfig();
  const src = printSourceWindow && !printSourceWindow.isDestroyed() ? printSourceWindow : mainWindow;
  return {
    title: src && !src.isDestroyed() ? src.webContents.getTitle() : 'Clinic Sheet',
    printers: cachedPrinters.map((p) => ({ name: p.name, displayName: p.displayName })),
    defaultPrinter: cfg.defaultPrinter,
  };
});
ipcMain.handle('print-preview:refresh-printers', async () => {
  await refreshPrinters();
  return {
    printers: cachedPrinters.map((p) => ({ name: p.name, displayName: p.displayName })),
    defaultPrinter: readConfig().defaultPrinter,
  };
});
ipcMain.handle('print-preview:render', async (_e, options) => {
  const src = printSourceWindow && !printSourceWindow.isDestroyed() ? printSourceWindow : mainWindow;
  if (!src || src.isDestroyed()) return { ok: false, error: 'Source page is not open.' };
  try {
    const pdfBuffer = await src.webContents.printToPDF(buildPrintToPdfOptions(options));
    return { ok: true, base64: pdfBuffer.toString('base64') };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'PDF preview failed.' };
  }
});
ipcMain.handle('print-preview:print', async (_e, options) => {
  const src = printSourceWindow && !printSourceWindow.isDestroyed() ? printSourceWindow : mainWindow;
  return printWindow(src, {
    ...options,
    silent: Boolean(options && options.deviceName),
  });
});
ipcMain.handle('print-preview:save-pdf', async (_e, options) => {
  const src = printSourceWindow && !printSourceWindow.isDestroyed() ? printSourceWindow : mainWindow;
  if (!src || src.isDestroyed()) return { ok: false, error: 'Source page is not open.' };
  try {
    const pdfBuffer = await src.webContents.printToPDF(buildPrintToPdfOptions(options));
    const targetDir = ensureDir(path.join(EXPORTS_ROOT(), todayStamp()));
    const dest = getUniqueFilePath(targetDir, `kn-print-${dateTimeFileStamp()}.pdf`);
    fs.writeFileSync(dest, pdfBuffer);
    showNotification('PDF Exported', `Saved ${path.basename(dest)} to Exports folder.`);
    return { ok: true, filePath: dest, fileName: path.basename(dest) };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Save PDF failed.' };
  }
});
ipcMain.on('print-preview:close', () => {
  if (printPreviewWindow && !printPreviewWindow.isDestroyed()) printPreviewWindow.close();
});

// About Window IPC
ipcMain.handle('about:get-info', async () => {
  await refreshPrinters();
  const cfg = readConfig();
  return {
    version: APP_VERSION,
    appId: PROFILE.appId,
    productName: PROFILE.productName,
    shortName: PROFILE.shortName,
    tagline: PROFILE.tagline,
    aboutSummary: PROFILE.aboutSummary,
    focusShortcutLabel: PROFILE.focusShortcutLabel,
    osLabel: `Windows ${process.arch === 'ia32' ? '32-bit (ia32)' : '64-bit (x64)'}`,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    serverUrl: cfg.serverUrl,
    startPortal: PROFILE.portalPath,
    defaultPrinter: cfg.defaultPrinter,
    printerCount: cachedPrinters.length,
    lastBackupIso: cfg.lastBackupIso,
    exportsRoot: EXPORTS_ROOT(),
    backupsRoot: BACKUPS_ROOT(),
  };
});
ipcMain.on('about:open-releases', () => {
  shell.openExternal(RELEASES_PAGE_URL).catch(() => undefined);
});
ipcMain.handle('about:copy-text', (_e, text) => {
  clipboard.writeText(String(text || ''));
  return true;
});
ipcMain.on('about:close', () => {
  if (aboutWindow && !aboutWindow.isDestroyed()) aboutWindow.close();
});

// Quick Command Palette IPC
ipcMain.handle('palette:get-state', () => {
  const cfg = readConfig();
  return {
    version: APP_VERSION,
    productName: PROFILE.productName,
    shortName: PROFILE.shortName,
    commandDesc: PROFILE.commandDesc,
    focusShortcutLabel: PROFILE.focusShortcutLabel,
    alwaysOnTop: cfg.alwaysOnTop,
    eyeComfort: cfg.eyeComfortMode,
  };
});
ipcMain.handle('palette:run-action', (_e, actionId) => {
  if (paletteWindow && !paletteWindow.isDestroyed()) paletteWindow.close();
  const id = String(actionId || '');
  if (id === 'portal-home') {
    focusMainWindow();
    loadPortal(mainWindow);
  } else if (id === 'new-window') {
    openSecondaryWindow();
  } else if (id === 'print-preview') {
    openPrintPreview(mainWindow);
  } else if (id === 'quick-print') {
    printWindow(mainWindow);
  } else if (id === 'snapshot') {
    captureWindowSnapshot(mainWindow).catch(() => undefined);
  } else if (id === 'toggle-pin') {
    applyAlwaysOnTop(!readConfig().alwaysOnTop);
  } else if (id === 'toggle-comfort') {
    applyEyeComfortMode(!readConfig().eyeComfortMode).catch(() => undefined);
  } else if (id === 'backup') {
    performLocalBackup(true).catch(() => undefined);
  } else if (id === 'exports') {
    shell.openPath(ensureDir(EXPORTS_ROOT()));
  } else if (id === 'backups') {
    shell.openPath(ensureDir(BACKUPS_ROOT()));
  } else if (id === 'lock') {
    openLockScreen();
  } else if (id === 'diag') {
    showConnectionCheckDialog().catch(() => undefined);
  } else if (id === 'updates') {
    manualCheckForUpdates().catch(() => undefined);
  } else if (id === 'about') {
    openAboutWindow();
  }
  return true;
});
ipcMain.on('palette:close', () => {
  if (paletteWindow && !paletteWindow.isDestroyed()) paletteWindow.close();
});

// Lock / PIN Dialog IPC
ipcMain.handle('lock:has-pin', () => Boolean(readConfig().pinHash));
ipcMain.handle('lock:set-pin', (_e, pin) => {
  if (!/^\d{4,8}$/.test(String(pin || ''))) return false;
  saveConfig({ pinHash: hashPin(pin) });
  buildAppMenu();
  return true;
});
ipcMain.handle('lock:clear-pin', () => {
  saveConfig({ pinHash: '', idleLockMinutes: 0 });
  buildAppMenu();
  return true;
});
ipcMain.handle('lock:verify-pin', (_e, pin) => {
  const ok = verifyPinHash(pin, readConfig().pinHash);
  if (ok && lockWindow && !lockWindow.isDestroyed()) {
    lockWindow.close();
  }
  return ok;
});
ipcMain.on('lock:close-pin-dialog', () => {
  if (pinDialogWindow && !pinDialogWindow.isDestroyed()) pinDialogWindow.close();
});

// ---------------------------------------------------------------------------
// App Lifecycle
// ---------------------------------------------------------------------------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => focusMainWindow());

  app.whenReady().then(() => {
    app.setAppUserModelId(PROFILE.appId);
    createSplashWindow();
    createMainWindow();
    createTray();
    registerGlobalShortcuts();
    startIdleLockMonitor();
    setupAutoUpdater();

    app.on('activate', () => {
      if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
      else focusMainWindow();
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (idleTimer) clearInterval(idleTimer);
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && isQuitting) {
      app.quit();
    }
  });
}
