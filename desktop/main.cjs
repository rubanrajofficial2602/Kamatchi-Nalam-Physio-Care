const { app, BrowserWindow, Menu, shell, dialog, ipcMain, session } = require('electron');
const path = require('path');
const fs = require('fs');

const DEFAULT_SERVER_URL = 'https://kamatchinalamphysiocare.com';
const FALLBACK_SERVER_URL = 'https://ais-pre-zugmn6eryfxvk7lig4ccmf-625694377939.asia-east1.run.app';
const PORTALS = [
  { label: 'Clinic Portal', path: '/clinic' },
  { label: 'Admin Portal', path: '/admin' },
  { label: 'Super Admin Portal', path: '/super-admin' },
  { label: 'User Website', path: '/' },
];

const CONFIG_FILE = () => path.join(app.getPath('userData'), 'desktop-config.json');

let mainWindow = null;

function normalizeUrl(raw) {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_SERVER_URL;
  if (!/^https?:\/\//i.test(trimmed)) return `https://${trimmed}`;
  try {
    const parsed = new URL(trimmed);
    return parsed.origin;
  } catch {
    return DEFAULT_SERVER_URL;
  }
}

function readConfig() {
  try {
    const file = CONFIG_FILE();
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      return {
        serverUrl: normalizeUrl(parsed.serverUrl || DEFAULT_SERVER_URL),
        startPortal: PORTALS.some((p) => p.path === parsed.startPortal)
          ? parsed.startPortal
          : '/clinic',
      };
    }
  } catch {
    // Ignore malformed config and use defaults
  }
  return { serverUrl: DEFAULT_SERVER_URL, startPortal: '/clinic' };
}

function saveConfig(next) {
  try {
    const current = readConfig();
    const merged = {
      serverUrl: normalizeUrl(next.serverUrl ?? current.serverUrl),
      startPortal: PORTALS.some((p) => p.path === next.startPortal)
        ? next.startPortal
        : current.startPortal,
    };
    fs.mkdirSync(path.dirname(CONFIG_FILE()), { recursive: true });
    fs.writeFileSync(CONFIG_FILE(), JSON.stringify(merged, null, 2), 'utf8');
    return merged;
  } catch {
    return readConfig();
  }
}

function isSameOriginOrAuth(targetUrl, appOrigin) {
  try {
    const u = new URL(targetUrl);
    if (u.origin === appOrigin) return true;
    const host = u.hostname.toLowerCase();
    // Allow Firebase Auth / Google Sign-In popups to complete cleanly inside desktop window
    if (
      host === 'accounts.google.com' ||
      host.endsWith('.firebaseapp.com') ||
      host.endsWith('.web.app') ||
      host === 'apis.google.com' ||
      host === 'ssl.gstatic.com' ||
      host === 'kamatchinalamphysiocare.com' ||
      host.endsWith('.run.app')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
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
<title>Kamatchi Nalam Physio Care — Connection</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; background: #F5F1FC; color: #170F26; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 24px; }
  .card { max-width: 520px; width: 100%; background: #fff; border: 1px solid #D5C7F2; border-radius: 16px; overflow: hidden; box-shadow: 0 12px 32px rgba(35,8,78,0.12); }
  .hdr { background: linear-gradient(135deg, #23084E, #5B21B6); color: #fff; padding: 20px 24px; }
  .hdr h1 { margin: 0 0 4px; font-size: 18px; }
  .hdr p { margin: 0; font-size: 12px; color: #DDD6FE; }
  .body { padding: 22px 24px; font-size: 13px; line-height: 1.5; }
  .err { background: #FEF2F2; border: 1px solid #FECACA; color: #991B1B; padding: 10px 12px; border-radius: 10px; font-size: 12px; margin-bottom: 14px; }
  label { display: block; font-size: 12px; font-weight: 700; color: #23084E; margin-bottom: 6px; }
  input { width: 100%; padding: 10px 12px; border: 1px solid #C4B5FD; border-radius: 10px; font-size: 13px; font-family: Consolas, monospace; margin-bottom: 12px; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; }
  button { padding: 10px 14px; border-radius: 10px; border: 1px solid #D5C7F2; background: #FAF8FF; color: #23084E; font-size: 12px; font-weight: 700; cursor: pointer; }
  button.primary { background: #5B21B6; border-color: #5B21B6; color: #fff; }
  .note { margin-top: 14px; font-size: 11px; color: #4D3F68; }
</style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <h1>Kamatchi Nalam Physio Care</h1>
      <p>Windows Desktop App · Clinic, Admin &amp; Super Admin</p>
    </div>
    <div class="body">
      <div class="err"><strong>Could not reach server:</strong> ${safeUrl}<br/>${safeErr}</div>
      <label for="url">Live Server URL</label>
      <input id="url" type="text" value="${safeUrl}" />
      <div class="row">
        <button class="primary" onclick="retry()">Retry Connection</button>
        <button onclick="saveAndOpen()">Save &amp; Connect</button>
        <button onclick="useFallback()">Use Published Backup URL</button>
      </div>
      <div class="note">
        Check your internet connection, or click <strong>Use Published Backup URL</strong> to connect directly to your hosted AI Studio app while your custom domain finishes setup. All data stays safely stored in Firebase Firestore.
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
  </script>
</body>
</html>`;
}

function loadPortal(portalPath) {
  if (!mainWindow) return;
  const cfg = readConfig();
  const safePath = PORTALS.some((p) => p.path === portalPath) ? portalPath : cfg.startPortal;
  const fullUrl = `${cfg.serverUrl}${safePath}`;
  mainWindow.loadURL(fullUrl).catch(() => {
    // Handled by did-fail-load listener
  });
}

function showServerUrlDialog() {
  if (!mainWindow) return;
  const cfg = readConfig();
  dialog
    .showMessageBox(mainWindow, {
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
        saveConfig({ serverUrl: DEFAULT_SERVER_URL });
        loadPortal(readConfig().startPortal);
      } else if (response === 1) {
        saveConfig({ serverUrl: FALLBACK_SERVER_URL });
        loadPortal(readConfig().startPortal);
      }
    })
    .catch(() => undefined);
}

function buildAppMenu() {
  const cfg = readConfig();
  const template = [
    {
      label: 'Portals',
      submenu: [
        ...PORTALS.map((p) => ({
          label: p.label,
          click: () => loadPortal(p.path),
        })),
        { type: 'separator' },
        {
          label: 'Startup Portal',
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
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: 'Actions',
      submenu: [
        {
          label: 'Print Current Sheet',
          accelerator: 'CmdOrCtrl+P',
          click: () => {
            if (mainWindow) mainWindow.webContents.print({ printBackground: true });
          },
        },
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (mainWindow) mainWindow.webContents.reload();
          },
        },
        {
          label: 'Hard Reload',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => {
            if (mainWindow) mainWindow.webContents.reloadIgnoringCache();
          },
        },
        { type: 'separator' },
        {
          label: 'Switch Live Server URL...',
          click: () => showServerUrlDialog(),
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
          label: 'Open Current Page in Browser',
          click: () => {
            if (mainWindow) shell.openExternal(mainWindow.webContents.getURL());
          },
        },
        {
          label: 'About Kamatchi Nalam Desktop',
          click: () => {
            const current = readConfig();
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'About Kamatchi Nalam Physio Care',
              message: 'Kamatchi Nalam Physio Care — Desktop Edition v1.0.0',
              detail: `Connected Server: ${current.serverUrl}\nDefault Startup Portal: ${current.startPortal}\n\nAll updates published to your live web app appear automatically inside this desktop app with zero data loss.`,
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  const cfg = readConfig();

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'Kamatchi Nalam Physio Care',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#23084E',
    autoHideMenuBar: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.maximize();
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const activeOrigin = readConfig().serverUrl;
    if (isSameOriginOrAuth(url, activeOrigin)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 560,
          height: 680,
          autoHideMenuBar: true,
          webPreferences: { contextIsolation: true, nodeIntegration: false },
        },
      };
    }
    shell.openExternal(url).catch(() => undefined);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const activeOrigin = readConfig().serverUrl;
    if (url.startsWith('data:') || url.startsWith('about:') || isSameOriginOrAuth(url, activeOrigin)) {
      return;
    }
    event.preventDefault();
    shell.openExternal(url).catch(() => undefined);
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return; // -3 is aborted navigation
    const current = readConfig();
    if (validatedURL && validatedURL.startsWith('data:')) return;
    const html = buildOfflineHtml(current.serverUrl, current.startPortal, errorDescription);
    mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  });

  // Enable clean Save As dialog for PDF, Word, Excel, CSV exports
  session.defaultSession.on('will-download', (_event, item) => {
    item.setSaveDialogOptions({
      title: 'Save Exported File',
      defaultPath: item.getFilename(),
    });
  });

  buildAppMenu();
  loadPortal(cfg.startPortal);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC handlers for offline screen & safe bridge
ipcMain.on('desktop:print', () => {
  if (mainWindow) mainWindow.webContents.print({ printBackground: true });
});

ipcMain.on('desktop:open-portal', (_event, portalPath) => {
  loadPortal(portalPath);
});

ipcMain.on('desktop:retry', () => {
  loadPortal(readConfig().startPortal);
});

ipcMain.handle('desktop:get-config', () => readConfig());

ipcMain.handle('desktop:set-server-url', (_event, url) => {
  const next = saveConfig({ serverUrl: url });
  buildAppMenu();
  return next;
});

// Single-instance lock so clicking the Desktop icon focuses the open window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
