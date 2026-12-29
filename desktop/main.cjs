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
} = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const crypto = require('crypto');

// Safely load electron-updater (works cleanly in packaged builds)
let autoUpdater = null;
try {
  autoUpdater = require('electron-updater').autoUpdater;
} catch {
  autoUpdater = null;
}

const APP_VERSION = '1.1.2';
const DEFAULT_SERVER_URL = 'https://ais-pre-zugmn6eryfxvk7lig4ccmf-625694377939.asia-east1.run.app';
const CUSTOM_DOMAIN_URL = 'https://kamatchinalamphysiocare.com';
const FALLBACK_SERVER_URL =
  'https://ais-pre-zugmn6eryfxvk7lig4ccmf-625694377939.asia-east1.run.app';
const PARTITION_NAME = 'persist:kamatchi';

const PORTALS = [
  { label: 'Clinic Portal', path: '/clinic', accelerator: 'CmdOrCtrl+Shift+C' },
  { label: 'Admin Portal', path: '/admin', accelerator: 'CmdOrCtrl+Shift+A' },
  { label: 'Super Admin Portal', path: '/super-admin', accelerator: 'CmdOrCtrl+Shift+S' },
  { label: 'User Website', path: '/', accelerator: undefined },
];

const CONFIG_FILE = () => path.join(app.getPath('userData'), 'desktop-config.json');
const EXPORTS_ROOT = () => path.join(app.getPath('documents'), 'KamatchiNalam-Exports');
const BACKUPS_ROOT = () => path.join(app.getPath('documents'), 'KamatchiNalam-Backups');
const ICON_PNG = path.join(__dirname, 'assets', 'icon.png');
const ICON_ICO = path.join(__dirname, 'assets', 'icon.ico');

let mainWindow = null;
let splashWindow = null;
let lockWindow = null;
let pinDialogWindow = null;
let tray = null;
let isQuitting = false;
let trayHintShown = false;
let cachedPrinters = [];
let idleTimer = null;
let lastDailyBackupDate = '';

function logError(label, err) {
  try {
    const dir = path.join(app.getPath('documents'), 'KamatchiNalam-Backups');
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
      'Kamatchi Nalam Desktop — Startup Error',
      `An unexpected error occurred:\n\n${err && err.message ? err.message : String(err)}\n\nPlease close and reopen the app, or check Documents\\KamatchiNalam-Backups\\desktop-error.log.`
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
    startPortal: '/clinic',
    autoLaunch: false,
    minimizeToTray: true,
    defaultPrinter: '',
    silentPrint: false,
    autoSaveExports: true,
    idleLockMinutes: 0, // 0 = disabled
    pinHash: '',
    lastBackupIso: '',
    lastBackupDate: '',
  };
}

function readConfig() {
  const base = defaultConfig();
  try {
    const file = CONFIG_FILE();
    if (fs.existsSync(file)) {
      const p = JSON.parse(fs.readFileSync(file, 'utf8'));
      return {
        ...base,
        serverUrl: normalizeUrl(p.serverUrl || base.serverUrl),
        startPortal: PORTALS.some((x) => x.path === p.startPortal) ? p.startPortal : '/clinic',
        autoLaunch: Boolean(p.autoLaunch),
        minimizeToTray: p.minimizeToTray !== false,
        defaultPrinter: typeof p.defaultPrinter === 'string' ? p.defaultPrinter : '',
        silentPrint: Boolean(p.silentPrint),
        autoSaveExports: p.autoSaveExports !== false,
        idleLockMinutes: Number.isFinite(Number(p.idleLockMinutes)) ? Number(p.idleLockMinutes) : 0,
        pinHash: typeof p.pinHash === 'string' ? p.pinHash : '',
        lastBackupIso: typeof p.lastBackupIso === 'string' ? p.lastBackupIso : '',
        lastBackupDate: typeof p.lastBackupDate === 'string' ? p.lastBackupDate : '',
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
  };
  merged.serverUrl = normalizeUrl(merged.serverUrl);
  if (!PORTALS.some((x) => x.path === merged.startPortal)) {
    merged.startPortal = '/clinic';
  }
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
      app: 'Kamatchi Nalam Physio Care Desktop',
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

function printWindow(targetWin) {
  const win = targetWin || mainWindow;
  if (!win || win.isDestroyed()) return;
  const cfg = readConfig();
  const opts = {
    printBackground: true,
    silent: Boolean(cfg.silentPrint && cfg.defaultPrinter),
  };
  if (cfg.defaultPrinter) {
    opts.deviceName = cfg.defaultPrinter;
  }
  win.webContents.print(opts, (success, failureReason) => {
    if (!success && failureReason && failureReason !== 'cancelled') {
      showNotification('Print Warning', `Could not print: ${failureReason}`);
    }
  });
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
    title: 'Set Reception Lock PIN',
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
    title: 'Connection Check & Diagnostics',
    message: `Kamatchi Nalam Desktop v${APP_VERSION}`,
    detail: [
      `Active Server: ${cfg.serverUrl}`,
      `Status: ${statusLine}`,
      '',
      `Backup AI Studio URL: ${backupLine}`,
      `Startup Portal: ${cfg.startPortal}`,
      `Default Printer: ${cfg.defaultPrinter || 'System Default'}`,
      `Idle Auto-Lock: ${cfg.idleLockMinutes > 0 ? `${cfg.idleLockMinutes} min` : 'Off'} (${
        cfg.pinHash ? 'PIN set' : 'No PIN'
      })`,
      `Last Local Backup: ${cfg.lastBackupIso || 'Not yet run'}`,
      `Electron: ${process.versions.electron}  |  Node: ${process.versions.node}`,
    ].join('\n'),
    buttons: ['OK', 'Clear Cache & Reload', 'Open User Data Folder'],
    defaultId: 0,
    cancelId: 0,
  });

  if (response === 1 && mainWindow && !mainWindow.isDestroyed()) {
    await session.fromPartition(PARTITION_NAME).clearCache();
    loadPortal(cfg.startPortal);
    showNotification('Cache Cleared', 'Reloaded fresh files from your live server.');
  } else if (response === 2) {
    shell.openPath(app.getPath('userData'));
  }
}

function buildOfflineHtml(serverUrl, portalPath, errorDescription) {
  const safeUrl = String(serverUrl).replace(/[<>&"]/g, '');
  const safeFallback = FALLBACK_SERVER_URL.replace(/[<>&"]/g, '');
  const safeErr = String(errorDescription || 'Unable to connect to the live server.').replace(
    /[<>&"]/g,
    ''
  );
  const safePortal = String(portalPath || '/clinic').replace(/[<>&"]/g, '');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Kamatchi Nalam Physio Care — Offline / Reconnect</title>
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
      <h1>Kamatchi Nalam Physio Care</h1>
      <p>Windows Desktop Edition v${APP_VERSION} · Reconnect Assistant</p>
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
        Your local backups &amp; exported PDFs are still accessible above while offline. All cloud records remain safely stored in Firebase Firestore and sync automatically once internet returns.
      </div>
    </div>
  </div>
  <script>
    function retry() { window.kamatchiDesktop && window.kamatchiDesktop.retryLoad(); }
    async function saveAndOpen() {
      const val = document.getElementById('url').value;
      if (window.kamatchiDesktop) {
        await window.kamatchiDesktop.openServerSettings(val);
        window.kamatchiDesktop.openPortal('${safePortal}');
      }
    }
    async function useFallback() {
      if (window.kamatchiDesktop) {
        await window.kamatchiDesktop.openServerSettings('${safeFallback}');
        window.kamatchiDesktop.openPortal('${safePortal}');
      }
    }
    function openBackups() { window.kamatchiDesktop && window.kamatchiDesktop.openBackupsFolder(); }
    function openExports() { window.kamatchiDesktop && window.kamatchiDesktop.openExportsFolder(); }
  </script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Auto-Updater (GitHub Releases via electron-updater)
// ---------------------------------------------------------------------------
function setupAutoUpdater() {
  if (!autoUpdater || !app.isPackaged) return;
  try {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('update-available', (info) => {
      showNotification(
        'Update Available',
        `Downloading Kamatchi Nalam Desktop v${info.version} in the background...`
      );
    });

    autoUpdater.on('update-downloaded', (info) => {
      const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
      dialog
        .showMessageBox(win, {
          type: 'info',
          title: 'Update Ready to Install',
          message: `Version ${info.version} has finished downloading.`,
          detail:
            'Click "Restart to Update" to apply the update safely. All patient, billing, and clinic data stays intact.',
          buttons: ['Restart to Update', 'Later'],
          defaultId: 0,
          cancelId: 1,
        })
        .then(({ response }) => {
          if (response === 0) {
            isQuitting = true;
            autoUpdater.quitAndInstall();
          }
        })
        .catch(() => undefined);
    });

    // Silent background check 12 seconds after launch
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch(() => undefined);
    }, 12000);
  } catch {
    // Never crash on updater errors
  }
}

async function manualCheckForUpdates() {
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  if (!autoUpdater || !app.isPackaged) {
    dialog.showMessageBox(win, {
      type: 'info',
      title: 'Check for Updates',
      message: `Running version ${APP_VERSION}`,
      detail:
        'Automatic updates are checked on installed Windows builds when new versions are published to GitHub Releases. Regular portal edits update automatically with Ctrl+R!',
    });
    return;
  }
  try {
    const result = await autoUpdater.checkForUpdates();
    if (!result || !result.updateInfo || result.updateInfo.version === APP_VERSION) {
      dialog.showMessageBox(win, {
        type: 'info',
        title: 'Up to Date',
        message: `You are on the latest version (v${APP_VERSION}).`,
      });
    }
  } catch {
    dialog.showMessageBox(win, {
      type: 'info',
      title: 'Update Check',
      message: 'Could not check for updates right now.',
      detail: 'Make sure you have internet access and a release exists on GitHub Releases.',
    });
  }
}

// ---------------------------------------------------------------------------
// Portal Navigation & Multi-Window Support
// ---------------------------------------------------------------------------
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

function loadPortal(portalPath, targetWin) {
  const win = targetWin || mainWindow;
  if (!win || win.isDestroyed()) {
    createMainWindow(portalPath);
    return;
  }
  const cfg = readConfig();
  const safePath = PORTALS.some((p) => p.path === portalPath) ? portalPath : cfg.startPortal;
  win.loadURL(`${cfg.serverUrl}${safePath}`).catch(() => {
    // Handled by did-fail-load
  });
}

function wireWindowBehavior(win, portalLabel) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    const activeOrigin = readConfig().serverUrl;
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
    if (
      url.startsWith('data:') ||
      url.startsWith('about:') ||
      isSameOriginOrAuth(url, activeOrigin)
    ) {
      return;
    }
    event.preventDefault();
    shell.openExternal(url).catch(() => undefined);
  });

  win.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      if (validatedURL && validatedURL.startsWith('data:')) return;
      const current = readConfig();
      // Auto-fallback to working AI Studio URL if custom domain fails
      if (
        current.serverUrl !== FALLBACK_SERVER_URL &&
        validatedURL &&
        validatedURL.startsWith(current.serverUrl)
      ) {
        saveConfig({ serverUrl: FALLBACK_SERVER_URL });
        loadPortal(current.startPortal, win);
        return;
      }
      const html = buildOfflineHtml(current.serverUrl, current.startPortal, errorDescription);
      win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      if (portalLabel === 'main') {
        showNotification('Offline Mode', 'Could not reach live clinic server. Use Reconnect Assistant.');
      }
    }
  );

  // Detect HTTP 404/5xx (e.g. custom domain not yet routing) so user never gets a blank/404 page
  win.webContents.on('did-navigate', (_event, url, httpResponseCode) => {
    if (httpResponseCode && httpResponseCode >= 400 && !url.startsWith('data:')) {
      const current = readConfig();
      if (url.startsWith(CUSTOM_DOMAIN_URL)) {
        saveConfig({ serverUrl: FALLBACK_SERVER_URL });
        loadPortal(current.startPortal, win);
        showNotification(
          'Switched to Backup Live URL',
          'Custom domain returned an error, so the desktop app connected to your live clinic URL automatically.'
        );
      } else {
        const html = buildOfflineHtml(
          current.serverUrl,
          current.startPortal,
          `Server returned HTTP ${httpResponseCode}.`
        );
        win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      }
    }
  });
}

function openSecondaryWindow(portalPath) {
  const cfg = readConfig();
  const safePath = PORTALS.some((p) => p.path === portalPath) ? portalPath : '/clinic';
  const meta = PORTALS.find((p) => p.path === safePath);
  const child = new BrowserWindow({
    width: 1220,
    height: 780,
    minWidth: 900,
    minHeight: 600,
    title: `${meta ? meta.label : 'Portal'} — Kamatchi Nalam Physio Care`,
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
  child.loadURL(`${cfg.serverUrl}${safePath}`).catch(() => undefined);
}

function showServerUrlDialog() {
  const cfg = readConfig();
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  dialog
    .showMessageBox(win, {
      type: 'question',
      title: 'Choose Live Server URL',
      message: 'Select which live server your Windows desktop app should connect to:',
      detail: `Current URL:\n${cfg.serverUrl}\n\nAll patient, billing, assessment, and Care+ data is safely synced from the live server + Firebase Firestore.`,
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
        loadPortal(readConfig().startPortal);
      } else if (response === 1) {
        saveConfig({ serverUrl: FALLBACK_SERVER_URL });
        loadPortal(readConfig().startPortal);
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
      label: 'Portals',
      submenu: [
        ...PORTALS.map((p) => ({
          label: p.label,
          accelerator: p.accelerator,
          click: () => loadPortal(p.path),
        })),
        { type: 'separator' },
        {
          label: 'Open in New Window (Dual Monitor)',
          submenu: PORTALS.map((p) => ({
            label: `${p.label} (New Window)`,
            click: () => openSecondaryWindow(p.path),
          })),
        },
        {
          label: 'Default Startup Portal',
          submenu: PORTALS.map((p) => ({
            label: p.label,
            type: 'radio',
            checked: cfg.startPortal === p.path,
            click: () => {
              saveConfig({ startPortal: p.path });
              buildAppMenu();
            },
          })),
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
          label: 'Print Current Sheet',
          accelerator: 'CmdOrCtrl+P',
          click: () => printWindow(BrowserWindow.getFocusedWindow() || mainWindow),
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
          label: 'About Kamatchi Nalam Desktop',
          click: () => {
            const current = readConfig();
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'About Kamatchi Nalam Physio Care',
              message: `Kamatchi Nalam Physio Care — Desktop Edition v${APP_VERSION}`,
              detail: [
                `Connected Server: ${current.serverUrl}`,
                `Startup Portal: ${current.startPortal}`,
                `Exports Folder: ${EXPORTS_ROOT()}`,
                `Backups Folder: ${BACKUPS_ROOT()}`,
                '',
                'Includes System Tray, Dual-Monitor Windows, Smart Printing, Auto-Backup, Reception PIN Lock, Hybrid Offline Recovery & Auto-Updater.',
              ].join('\n'),
            });
          },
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
    tray.setToolTip('Kamatchi Nalam Physio Care — Desktop');
    const contextMenu = Menu.buildFromTemplate([
      { label: 'Show Window', click: () => focusMainWindow() },
      { type: 'separator' },
      ...PORTALS.map((p) => ({
        label: `Open ${p.label}`,
        click: () => {
          focusMainWindow();
          loadPortal(p.path);
        },
      })),
      {
        label: 'New Window (Dual Monitor)',
        click: () => openSecondaryWindow('/clinic'),
      },
      { type: 'separator' },
      { label: 'Print Current Sheet', click: () => printWindow(mainWindow) },
      { label: 'Backup Local Data Now', click: () => performLocalBackup(true).catch(() => undefined) },
      { label: 'Open Exports Folder', click: () => shell.openPath(ensureDir(EXPORTS_ROOT())) },
      { label: 'Lock Screen', click: () => openLockScreen() },
      { label: 'Check for Updates', click: () => manualCheckForUpdates().catch(() => undefined) },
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
  const shortcuts = [
    ['CommandOrControl+Shift+C', '/clinic'],
    ['CommandOrControl+Shift+A', '/admin'],
    ['CommandOrControl+Shift+S', '/super-admin'],
  ];
  shortcuts.forEach(([accel, portalPath]) => {
    try {
      globalShortcut.register(accel, () => {
        focusMainWindow();
        loadPortal(portalPath);
      });
    } catch {
      // Ignore shortcut conflicts
    }
  });
  try {
    globalShortcut.register('CommandOrControl+Shift+P', () => {
      focusMainWindow();
      printWindow(mainWindow);
    });
  } catch {
    // Ignore shortcut conflicts
  }
}

// ---------------------------------------------------------------------------
// Splash & Main Window Creation
// ---------------------------------------------------------------------------
function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 440,
    height: 290,
    frame: false,
    resizable: false,
    transparent: false,
    alwaysOnTop: true,
    backgroundColor: '#23084E',
    center: true,
    show: true,
    icon: fs.existsSync(ICON_PNG) ? ICON_PNG : undefined,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  splashWindow.loadFile(path.join(__dirname, 'splash.html'));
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

function createMainWindow(initialPortal) {
  const cfg = readConfig();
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
    title: 'Kamatchi Nalam Physio Care',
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
    closeSplash();
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (!mainWindow.isVisible()) {
        mainWindow.maximize();
        mainWindow.show();
      }
      mainWindow.focus();
    }
  };

  mainWindow.once('ready-to-show', reveal);
  mainWindow.webContents.once('did-finish-load', reveal);
  mainWindow.webContents.once('did-fail-load', reveal);
  // Safety fallback so splash screen never stays stuck forever
  setTimeout(reveal, 3500);

  mainWindow.webContents.on('did-finish-load', () => {
    refreshPrinters().catch(() => undefined);
    setTimeout(maybeRunDailyAutoBackup, 4000);
  });

  mainWindow.on('close', (event) => {
    const activeCfg = readConfig();
    if (!isQuitting && activeCfg.minimizeToTray && tray) {
      event.preventDefault();
      mainWindow.hide();
      if (!trayHintShown) {
        trayHintShown = true;
        showNotification(
          'Still Running in System Tray',
          'Click the Kamatchi Nalam icon near the clock to reopen, or choose Quit Completely.'
        );
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  wireWindowBehavior(mainWindow, 'main');
  buildAppMenu();
  loadPortal(initialPortal || cfg.startPortal, mainWindow);
}

// ---------------------------------------------------------------------------
// IPC Handlers
// ---------------------------------------------------------------------------
ipcMain.on('desktop:print', () => printWindow(BrowserWindow.getFocusedWindow() || mainWindow));
ipcMain.on('desktop:open-portal', (_e, portalPath) => loadPortal(portalPath));
ipcMain.on('desktop:open-new-window', (_e, portalPath) => openSecondaryWindow(portalPath));
ipcMain.on('desktop:retry', () => loadPortal(readConfig().startPortal));
ipcMain.on('desktop:notify', (_e, payload) => {
  if (payload && payload.title) showNotification(String(payload.title), String(payload.body || ''));
});
ipcMain.on('desktop:open-backups', () => shell.openPath(ensureDir(BACKUPS_ROOT())));
ipcMain.on('desktop:open-exports', () => shell.openPath(ensureDir(EXPORTS_ROOT())));
ipcMain.on('desktop:lock-now', () => openLockScreen());
ipcMain.on('desktop:check-updates', () => {
  manualCheckForUpdates().catch(() => undefined);
});

ipcMain.handle('desktop:get-config', () => publicConfig());
ipcMain.handle('desktop:set-server-url', (_e, url) => {
  saveConfig({ serverUrl: url });
  buildAppMenu();
  return publicConfig();
});
ipcMain.handle('desktop:backup-now', () => performLocalBackup(true));
ipcMain.handle('desktop:connection-check', async () => {
  const cfg = readConfig();
  return { serverUrl: cfg.serverUrl, ...(await pingUrl(cfg.serverUrl)) };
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
    app.setAppUserModelId('com.kamatchinalamphysiocare.desktop');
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
