const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  globalShortcut,
  Notification,
  shell,
  nativeImage,
  screen,
  dialog,
} = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { autoUpdater } = require('electron-updater');
const { LocalDnsBlocker, checkIsAdminWindows } = require('./dnsBlocker.cjs');
const { DesktopAppBlocker } = require('./appBlocker.cjs');
const { WindowsFocusAssist } = require('./focusAssist.cjs');

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
const DEV_URL = 'http://localhost:5173';
const WEBSITE_ORIGIN = 'https://mrjiyadkhalil.me';
const SESSION_PARTITION = 'persist:kairosflow';
const PREFERRED_LOCAL_PORT = 41735;

let mainWindow = null;
let miniWindow = null;
let tray = null;
let isQuitting = false;
let isStrictLocked = false;
let isUserPinnedOnTop = false;
let strictFocusWatchdog = null;
let dnsBlocker = null;
let appBlocker = null;
let focusAssist = null;
let localHttpServer = null;
let localServerPort = PREFERRED_LOCAL_PORT;
let pendingAuthState = null;
let lastNotifiedUpdateVersion = null;

let updaterStatus = {
  state: 'idle',
  currentVersion: app.getVersion(),
  availableVersion: undefined,
  progress: 0,
  bytesPerSecond: 0,
  error: undefined,
};

function setUpdaterStatus(patch) {
  const prevState = updaterStatus.state;
  updaterStatus = {
    ...updaterStatus,
    currentVersion: app.getVersion(),
    ...patch,
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updater:status', updaterStatus);
  }
  if (prevState !== updaterStatus.state) {
    updateTrayMenu();
  }
}

function setupAutoUpdater() {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  // Unsigned Windows builds from public GitHub Releases do not have a paid Authenticode certificate
  autoUpdater.verifyUpdateCodeSignature = async () => null;
  autoUpdater.setFeedURL({
    provider: 'github',
    owner: 'mrjiyadkhalil',
    repo: 'kairosflow-desktop',
  });

  autoUpdater.on('checking-for-update', () => {
    setUpdaterStatus({ state: 'checking', error: undefined });
  });

  autoUpdater.on('update-available', (info) => {
    const nextVersion = info && info.version ? info.version : undefined;
    setUpdaterStatus({
      state: 'available',
      availableVersion: nextVersion,
      progress: 0,
      error: undefined,
    });

    if (
      nextVersion &&
      lastNotifiedUpdateVersion !== nextVersion &&
      Notification.isSupported()
    ) {
      lastNotifiedUpdateVersion = nextVersion;
      try {
        const notification = new Notification({
          title: 'KairosFlow Update Available',
          body: `Version v${nextVersion} is ready to download. Click to open KairosFlow.`,
          icon: getAppIcon(),
        });
        notification.on('click', () => {
          showMainWindow();
        });
        notification.show();
      } catch (err) {
        console.error('Failed to show update notification:', err);
      }
    }
  });

  autoUpdater.on('update-not-available', () => {
    setUpdaterStatus({
      state: 'not-available',
      availableVersion: undefined,
      progress: 0,
      error: undefined,
    });
  });

  autoUpdater.on('download-progress', (progressObj) => {
    setUpdaterStatus({
      state: 'downloading',
      progress: Math.round((progressObj && progressObj.percent) || 0),
      bytesPerSecond: (progressObj && progressObj.bytesPerSecond) || 0,
      error: undefined,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    setUpdaterStatus({
      state: 'downloaded',
      availableVersion: (info && info.version) || updaterStatus.availableVersion,
      progress: 100,
      error: undefined,
    });
  });

  autoUpdater.on('error', (err) => {
    setUpdaterStatus({
      state: 'error',
      error: err && err.message ? err.message : 'Failed to check for updates',
    });
  });
}

async function installDownloadedUpdate() {
  if (isStrictLocked) {
    return { ok: false, error: 'Cannot install updates while Strict Mode is active.' };
  }
  if (dnsBlocker && dnsBlocker.isActive) {
    await dnsBlocker.stop();
  }
  if (appBlocker && appBlocker.isActive) {
    appBlocker.stop();
  }
  if (focusAssist && focusAssist.isActive) {
    await focusAssist.disableDnd();
  }
  isQuitting = true;
  autoUpdater.quitAndInstall(false, true);
  return { ok: true };
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

function getAuthStorePath() {
  return path.join(app.getPath('userData'), 'desktop-auth.json');
}

function loadSavedDesktopUser() {
  try {
    const p = getAuthStorePath();
    if (!fs.existsSync(p)) return null;
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (data && typeof data.id === 'string' && data.id.length > 0) {
      return data;
    }
  } catch {}
  return null;
}

function saveDesktopUser(user) {
  try {
    const p = getAuthStorePath();
    if (!user) {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } else {
      fs.writeFileSync(p, JSON.stringify(user, null, 2), 'utf8');
    }
  } catch (err) {
    console.error('Failed to persist desktop auth user:', err);
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('auth:user-changed', user || null);
  }
}

function startLocalHttpServer() {
  return new Promise((resolve) => {
    const distDir = path.join(__dirname, '..', 'dist');

    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${localServerPort}`);

        // Handle 1-click website login callback from https://mrjiyadkhalil.me/desktop-auth
        if (reqUrl.pathname === '/auth-callback') {
          const uid = reqUrl.searchParams.get('uid') || '';
          const name = reqUrl.searchParams.get('name') || 'KairosFlow User';
          const email = reqUrl.searchParams.get('email') || '';
          const image = reqUrl.searchParams.get('image') || '';
          const state = reqUrl.searchParams.get('state') || '';

          if (!uid || (pendingAuthState && state && state !== pendingAuthState)) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end('<h2>Invalid login callback. Please click Sign In again from KairosFlow Desktop.</h2>');
            return;
          }

          pendingAuthState = null;
          const userObj = {
            id: uid,
            fullName: name,
            firstName: name.split(' ')[0] || name,
            email,
            imageUrl: image,
            connectedAt: new Date().toISOString(),
          };
          saveDesktopUser(userObj);
          showMainWindow();

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<!doctype html>
            <html>
              <head>
                <meta charset="utf-8" />
                <title>KairosFlow Desktop Connected</title>
                <style>
                  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; background:#121210; color:#eae6df; font-family:system-ui,sans-serif; }
                  .card { background:#1b1a17; border:1px solid rgba(234,230,223,0.12); border-radius:18px; padding:28px 32px; text-align:center; max-width:400px; }
                  h2 { margin:0 0 8px; color:#c9a26b; }
                  p { margin:0; color:#98938a; font-size:14px; line-height:1.5; }
                </style>
              </head>
              <body>
                <div class="card">
                  <h2>✓ Connected to KairosFlow Desktop</h2>
                  <p>Signed in as <strong>${name.replace(/</g, '&lt;')}</strong>.<br/>Your stats & sessions are now syncing with mrjiyadkhalil.me. You can close this tab.</p>
                </div>
                <script>setTimeout(() => { try { window.close(); } catch {} }, 1500);</script>
              </body>
            </html>`);
          return;
        }

        // Serve bundled dist/ files in production on a proper http://127.0.0.1 origin
        let filePath = path.join(distDir, reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname);
        if (!filePath.startsWith(distDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(distDir, 'index.html');
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        fs.createReadStream(filePath).pipe(res);
      } catch (err) {
        res.writeHead(500);
        res.end('Internal server error');
      }
    });

    server.on('error', () => {
      // Fallback to any available ephemeral port on 127.0.0.1
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        localServerPort = addr && typeof addr === 'object' ? addr.port : PREFERRED_LOCAL_PORT;
        localHttpServer = server;
        resolve(localServerPort);
      });
    });

    server.listen(PREFERRED_LOCAL_PORT, '127.0.0.1', () => {
      localServerPort = PREFERRED_LOCAL_PORT;
      localHttpServer = server;
      resolve(localServerPort);
    });
  });
}

let lastTimerState = {
  mode: 'work',
  timeLeft: 25 * 60,
  totalTime: 25 * 60,
  isRunning: false,
  progress: 0,
  theme: 'dark',
  colorPalette: 'warm-amber',
  activeTaskTitle: '',
  hideSeconds: false,
};

// Single-instance lock
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });
}

// Set Windows AppUserModelId for native Windows notifications
if (process.platform === 'win32') {
  app.setAppUserModelId('com.kairosflow.desktop');
}

function getAssetPath(...segments) {
  if (app.isPackaged) {
    const unpackedPath = path.join(process.resourcesPath, 'app.asar.unpacked', ...segments);
    if (fs.existsSync(unpackedPath)) {
      return unpackedPath;
    }
    return path.join(process.resourcesPath, 'app.asar', ...segments);
  }
  return path.join(__dirname, '..', ...segments);
}

function getAppIconPath() {
  if (process.platform === 'win32') {
    const icoPath = getAssetPath('build', 'icon.ico');
    if (fs.existsSync(icoPath)) {
      return icoPath;
    }
  }
  const pngPath = getAssetPath('build', 'icon.png');
  if (fs.existsSync(pngPath)) {
    return pngPath;
  }
  return undefined;
}

function getAppIcon() {
  const iconPath = getAppIconPath();
  if (iconPath) {
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) return img;
  }
  const pngPath = getAssetPath('build', 'icon.png');
  if (fs.existsSync(pngPath)) {
    return nativeImage.createFromPath(pngPath);
  }
  return undefined;
}

function getTrayIcon() {
  const trayPath = getAssetPath('build', 'tray-icon.png');
  if (fs.existsSync(trayPath)) {
    return nativeImage.createFromPath(trayPath).resize({ width: 16, height: 16 });
  }
  const pngPath = getAssetPath('build', 'icon.png');
  if (fs.existsSync(pngPath)) {
    return nativeImage.createFromPath(pngPath).resize({ width: 16, height: 16 });
  }
  return nativeImage.createEmpty();
}

function formatTime(seconds, hideSeconds = false) {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hideSeconds) {
    const totalMins = Math.ceil(s / 60);
    return `${totalMins}m`;
  }
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function modeLabel(mode) {
  if (mode === 'shortBreak') return 'Short Break';
  if (mode === 'longBreak') return 'Long Break';
  return 'Focus';
}

function isOAuthOrClerkUrl(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return (
      host.includes('clerk') ||
      host.includes('accounts.google.com') ||
      host.includes('github.com') ||
      host.includes('appleid.apple.com') ||
      host.includes('login.microsoftonline.com') ||
      host.includes('discord.com') ||
      parsed.pathname.includes('/oauth') ||
      parsed.pathname.includes('/sign-in') ||
      parsed.pathname.includes('/sign-up')
    );
  } catch {
    return false;
  }
}

function enforceStrictFocus() {
  if (!isStrictLocked || !mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }
  if (!mainWindow.isKiosk()) {
    mainWindow.setKiosk(true);
  }
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  if (!mainWindow.isFocused()) {
    mainWindow.focus();
    mainWindow.moveTop();
  }
}

function applyStrictWindowLock(locked) {
  const nextLocked = Boolean(locked);
  if (isStrictLocked === nextLocked) return;
  isStrictLocked = nextLocked;

  if (strictFocusWatchdog) {
    clearInterval(strictFocusWatchdog);
    strictFocusWatchdog = null;
  }

  if (mainWindow && !mainWindow.isDestroyed()) {
    if (isStrictLocked) {
      // Close mini timer during strict fullscreen lock so focus stays 100% inside main window
      if (miniWindow && !miniWindow.isDestroyed()) {
        miniWindow.close();
      }
      mainWindow.setClosable(false);
      mainWindow.setMinimizable(false);
      mainWindow.setAlwaysOnTop(true, 'screen-saver');
      mainWindow.setKiosk(true);
      mainWindow.show();
      mainWindow.focus();
      mainWindow.moveTop();

      strictFocusWatchdog = setInterval(() => {
        enforceStrictFocus();
      }, 250);
    } else {
      mainWindow.setClosable(true);
      mainWindow.setMinimizable(true);
      mainWindow.setAlwaysOnTop(isUserPinnedOnTop, isUserPinnedOnTop ? 'floating' : 'normal');
      if (mainWindow.isKiosk()) {
        mainWindow.setKiosk(false);
      }
      if (mainWindow.isFullScreen()) {
        mainWindow.setFullScreen(false);
      }
    }

    mainWindow.webContents.send('strict:lock-state', isStrictLocked);
    mainWindow.webContents.send('window:state-change', {
      isMaximized: mainWindow.isMaximized(),
      isFullScreen: mainWindow.isFullScreen() || mainWindow.isKiosk(),
      isStrictLocked,
    });
  }

  updateTrayMenu();
}

function createMainWindow() {
  const appIcon = getAppIcon();
  mainWindow = new BrowserWindow({
    width: 1220,
    height: 820,
    minWidth: 920,
    minHeight: 640,
    frame: false,
    backgroundColor: '#121210',
    icon: getAppIconPath() || appIcon,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      partition: SESSION_PARTITION,
    },
  });

  if (appIcon && process.platform === 'win32') {
    try {
      mainWindow.setIcon(appIcon);
    } catch {}
  }

  // Block closing/escape keyboard shortcuts while Strict Mode Lock is active
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (!isStrictLocked) return;
    const key = (input.key || '').toLowerCase();
    const isAltF4 = input.alt && key === 'f4';
    const isCtrlW = (input.control || input.meta) && key === 'w';
    const isCtrlQ = (input.control || input.meta) && key === 'q';
    const isF11 = key === 'f11';
    if (isAltF4 || isCtrlW || isCtrlQ || isF11) {
      event.preventDefault();
      enforceStrictFocus();
    }
  });

  // Cleanly handle Clerk OAuth popups while opening regular external links in system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isOAuthOrClerkUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          parent: mainWindow,
          modal: false,
          icon: getAppIcon(),
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            partition: SESSION_PARTITION,
          },
        },
      };
    }
    if (!isStrictLocked) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (isDev) {
    mainWindow.loadURL(DEV_URL);
  } else {
    mainWindow.loadURL(`http://127.0.0.1:${localServerPort}/`);
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('close', (event) => {
    if (isStrictLocked) {
      event.preventDefault();
      enforceStrictFocus();
      return;
    }
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('blur', () => {
    if (isStrictLocked) {
      setTimeout(() => enforceStrictFocus(), 30);
      return;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:focus-change', false);
    }
  });

  mainWindow.on('focus', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:focus-change', true);
    }
  });

  mainWindow.on('minimize', (event) => {
    if (isStrictLocked) {
      event.preventDefault();
      enforceStrictFocus();
      return;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:focus-change', false);
    }
  });

  const emitWindowState = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:state-change', {
        isMaximized: mainWindow.isMaximized(),
        isFullScreen: mainWindow.isFullScreen() || mainWindow.isKiosk(),
        isStrictLocked,
      });
    }
  };

  mainWindow.on('maximize', emitWindowState);
  mainWindow.on('unmaximize', emitWindowState);
  mainWindow.on('enter-full-screen', emitWindowState);
  mainWindow.on('leave-full-screen', emitWindowState);
}

function createMiniWindow() {
  if (isStrictLocked) return null;
  if (miniWindow && !miniWindow.isDestroyed()) {
    miniWindow.show();
    miniWindow.focus();
    return miniWindow;
  }

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: workW, height: workH } = primaryDisplay.workAreaSize;
  const winW = 284;
  const winH = 112;

  miniWindow = new BrowserWindow({
    width: winW,
    height: winH,
    x: workW - winW - 24,
    y: workH - winH - 24,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      partition: SESSION_PARTITION,
    },
  });

  miniWindow.setAlwaysOnTop(true, 'floating');

  if (isDev) {
    miniWindow.loadURL(`${DEV_URL}/#mini`);
  } else {
    miniWindow.loadURL(`http://127.0.0.1:${localServerPort}/#mini`);
  }

  miniWindow.webContents.once('did-finish-load', () => {
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.webContents.send('timer:state', lastTimerState);
    }
  });

  miniWindow.on('closed', () => {
    miniWindow = null;
    updateTrayMenu();
  });

  updateTrayMenu();
  return miniWindow;
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function toggleMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (isStrictLocked) {
    enforceStrictFocus();
    return;
  }
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    showMainWindow();
  }
}

function toggleMiniTimer(forceState) {
  if (isStrictLocked) return false;
  const isOpen = Boolean(miniWindow && !miniWindow.isDestroyed());
  const shouldOpen = typeof forceState === 'boolean' ? forceState : !isOpen;
  if (shouldOpen) {
    createMiniWindow();
    return true;
  } else if (isOpen) {
    miniWindow.close();
    return false;
  }
  return false;
}

function sendActionToRenderer(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('timer:action', action);
  }
}

function updateTrayMenu() {
  if (!tray) return;

  const autoLaunch = app.getLoginItemSettings().openAtLogin;
  const isMiniOpen = Boolean(miniWindow && !miniWindow.isDestroyed());
  const timeText = formatTime(lastTimerState.timeLeft, lastTimerState.hideSeconds);
  const statusText = `${modeLabel(lastTimerState.mode)} · ${timeText}`;
  const dnsActive = Boolean(dnsBlocker && dnsBlocker.isActive);

  tray.setToolTip(
    `KairosFlow — ${statusText}${lastTimerState.isRunning ? '' : ' (Paused)'}${
      isStrictLocked ? ' [Strict Locked]' : dnsActive ? ' [Class DNS Active]' : ''
    }`
  );

  const contextMenu = Menu.buildFromTemplate([
    { label: `KairosFlow · ${statusText}`, enabled: false },
    ...(isStrictLocked
      ? [{ label: '🔒 Strict Window Lock Active', enabled: false }]
      : []),
    ...(dnsActive
      ? [{ label: '🛡️ Class Mode DNS Whitelist Active', enabled: false }]
      : []),
    { type: 'separator' },
    {
      label: lastTimerState.isRunning ? 'Pause Timer' : 'Start / Resume Timer',
      enabled: !isStrictLocked,
      click: () => sendActionToRenderer('toggle'),
    },
    {
      label: 'Reset Timer',
      enabled: !isStrictLocked,
      click: () => sendActionToRenderer('reset'),
    },
    { type: 'separator' },
    {
      label: isMiniOpen ? 'Hide Mini Timer' : 'Show Mini Timer',
      enabled: !isStrictLocked,
      click: () => toggleMiniTimer(),
    },
    {
      label: 'Show KairosFlow',
      click: () => showMainWindow(),
    },
    { type: 'separator' },
    {
      label:
        updaterStatus.state === 'downloaded'
          ? `Restart & Update${updaterStatus.availableVersion ? ` (v${updaterStatus.availableVersion})` : ''}`
          : updaterStatus.state === 'available'
            ? `Download Update (v${updaterStatus.availableVersion})`
            : updaterStatus.state === 'downloading'
              ? `Downloading Update (${updaterStatus.progress || 0}%)...`
              : updaterStatus.state === 'checking'
                ? 'Checking for Updates...'
                : `Check for Updates (v${app.getVersion()})`,
      enabled:
        !isStrictLocked &&
        updaterStatus.state !== 'checking' &&
        updaterStatus.state !== 'downloading',
      click: async () => {
        if (isStrictLocked) return;
        if (updaterStatus.state === 'downloaded') {
          await installDownloadedUpdate();
        } else if (updaterStatus.state === 'available') {
          autoUpdater.downloadUpdate().catch(() => {});
        } else if (app.isPackaged) {
          autoUpdater.checkForUpdates().catch(() => {});
        }
      },
    },
    {
      label: 'Launch on Windows Startup',
      type: 'checkbox',
      checked: autoLaunch,
      click: (menuItem) => {
        app.setLoginItemSettings({ openAtLogin: menuItem.checked });
        updateTrayMenu();
      },
    },
    { type: 'separator' },
    {
      label: isStrictLocked ? 'Quit Locked (Strict Mode Active)' : 'Quit KairosFlow',
      enabled: !isStrictLocked,
      click: async () => {
        if (isStrictLocked) return;
        if (dnsBlocker && dnsBlocker.isActive) {
          await dnsBlocker.stop();
        }
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
}

function createTray() {
  tray = new Tray(getTrayIcon());
  tray.setToolTip('KairosFlow Desktop');
  tray.on('double-click', () => showMainWindow());
  tray.on('click', () => showMainWindow());
  updateTrayMenu();
}

function registerGlobalShortcuts() {
  globalShortcut.register('CommandOrControl+Shift+P', () => {
    if (!isStrictLocked) sendActionToRenderer('toggle');
  });
  globalShortcut.register('CommandOrControl+Shift+M', () => {
    if (!isStrictLocked) toggleMiniTimer();
  });
  globalShortcut.register('CommandOrControl+Shift+K', () => {
    toggleMainWindow();
  });
}

function checkIsAdminFast() {
  if (process.platform !== 'win32') return Promise.resolve(true);
  return checkIsAdminWindows();
}

function relaunchAsAdminAsync(extraArgs = []) {
  if (process.platform !== 'win32') return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      const exePath = process.execPath.replace(/'/g, "''");
      const cwdPath = process.cwd().replace(/'/g, "''");
      const allArgs = [...process.argv.slice(1), ...extraArgs].filter(
        (a, idx, arr) => arr.indexOf(a) === idx
      );
      const argsStr = allArgs
        .map((a) => `'${String(a).replace(/'/g, "''")}'`)
        .join(', ');
      const argPart = argsStr ? `-ArgumentList @(${argsStr})` : '';
      const cmd = `Start-Process -FilePath '${exePath}' ${argPart} -WorkingDirectory '${cwdPath}' -Verb RunAs`;
      const encoded = Buffer.from(cmd, 'utf16le').toString('base64');

      // Release single-instance lock before spawning elevated process so the new instance never gets blocked
      app.releaseSingleInstanceLock();

      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
        { windowsHide: true },
        (err) => {
          if (!err) {
            resolve(true);
          } else {
            // Re-acquire lock if user declined UAC prompt
            app.requestSingleInstanceLock();
            resolve(false);
          }
        }
      );
    } catch {
      resolve(false);
    }
  });
}

function relaunchAsAdmin() {
  relaunchAsAdminAsync(['--elevate-attempted']).then((ok) => {
    if (ok) {
      isQuitting = true;
      app.quit();
    }
  });
  return true;
}

function setupIpcHandlers() {
  ipcMain.handle('window:minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed() && !isStrictLocked) {
      mainWindow.minimize();
    }
  });

  ipcMain.handle('window:maximize-toggle', () => {
    if (!mainWindow || mainWindow.isDestroyed() || isStrictLocked) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
    return mainWindow.isMaximized();
  });

  ipcMain.handle('window:close', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (isStrictLocked) {
        enforceStrictFocus();
        return;
      }
      mainWindow.hide();
    }
  });

  ipcMain.handle('window:show-main', () => {
    showMainWindow();
  });

  ipcMain.handle('window:set-fullscreen', (_event, enabled) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (isStrictLocked && !enabled) {
        enforceStrictFocus();
        return true;
      }
      mainWindow.setFullScreen(Boolean(enabled));
      return mainWindow.isFullScreen();
    }
    return false;
  });

  ipcMain.handle('window:get-state', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { isMaximized: false, isFullScreen: false, isStrictLocked, isAlwaysOnTop: isUserPinnedOnTop };
    }
    return {
      isMaximized: mainWindow.isMaximized(),
      isFullScreen: mainWindow.isFullScreen() || mainWindow.isKiosk(),
      isStrictLocked,
      isAlwaysOnTop: isUserPinnedOnTop,
    };
  });

  ipcMain.handle('window:toggle-pin', (_event, forceState) => {
    if (!mainWindow || mainWindow.isDestroyed() || isStrictLocked) {
      return isUserPinnedOnTop;
    }
    isUserPinnedOnTop = typeof forceState === 'boolean' ? forceState : !isUserPinnedOnTop;
    mainWindow.setAlwaysOnTop(isUserPinnedOnTop, isUserPinnedOnTop ? 'floating' : 'normal');
    return isUserPinnedOnTop;
  });

  ipcMain.handle('mini:toggle', (_event, forceState) => {
    return toggleMiniTimer(forceState);
  });

  ipcMain.handle('mini:close', () => {
    return toggleMiniTimer(false);
  });

  ipcMain.handle('mini:is-open', () => {
    return Boolean(miniWindow && !miniWindow.isDestroyed());
  });

  ipcMain.on('strict:set-lock', (_event, locked) => {
    applyStrictWindowLock(Boolean(locked));
  });

  // 1-Click Website Auth (https://mrjiyadkhalil.me/desktop-auth)
  ipcMain.handle('auth:get-user', () => {
    return loadSavedDesktopUser();
  });

  ipcMain.handle('auth:sign-in', () => {
    pendingAuthState = crypto.randomBytes(16).toString('hex');
    const callback = `http://127.0.0.1:${localServerPort}/auth-callback`;
    const authUrl = `${WEBSITE_ORIGIN}/desktop-auth?callback=${encodeURIComponent(callback)}&state=${encodeURIComponent(pendingAuthState)}`;
    shell.openExternal(authUrl);
    return true;
  });

  ipcMain.handle('auth:sign-out', () => {
    saveDesktopUser(null);
    return true;
  });

  // Local DNS Whitelist Blocker IPC
  ipcMain.handle('dns:get-status', () => {
    return dnsBlocker ? dnsBlocker.getStatus() : { isActive: false, allowedDomains: [], blockedCount: 0, allowedCount: 0, recentBlocked: [], lastError: null };
  });

  ipcMain.handle('dns:get-presets', () => {
    return LocalDnsBlocker.getPresets();
  });

  ipcMain.handle('dns:check-admin', async () => {
    return dnsBlocker ? dnsBlocker.checkIsAdmin() : false;
  });

  ipcMain.handle('dns:relaunch-admin', () => {
    return relaunchAsAdmin();
  });

  ipcMain.handle('dns:start', async (_event, allowedDomains) => {
    if (!dnsBlocker) return { ok: false, error: 'DNS Blocker not initialized' };
    const result = await dnsBlocker.start(allowedDomains || []);
    updateTrayMenu();
    return result;
  });

  ipcMain.handle('dns:stop', async () => {
    if (!dnsBlocker) return { ok: true };
    const result = await dnsBlocker.stop();
    updateTrayMenu();
    return result;
  });

  ipcMain.handle('dns:update-allowed', (_event, allowedDomains) => {
    if (!dnsBlocker) return null;
    return dnsBlocker.updateAllowedDomains(allowedDomains || []);
  });

  // Desktop App Blocker IPC
  ipcMain.handle('appblocker:get-status', () => {
    return appBlocker
      ? appBlocker.getStatus()
      : { isActive: false, enabledWithFocus: false, blockedApps: [], blockedCount: 0, recentBlocked: [] };
  });

  ipcMain.handle('appblocker:get-presets', () => {
    return DesktopAppBlocker.getPresets();
  });

  ipcMain.handle('appblocker:update-config', (_event, patch) => {
    if (!appBlocker) return null;
    return appBlocker.updateConfig(patch || {});
  });

  ipcMain.handle('appblocker:start', () => {
    if (!appBlocker) return null;
    return appBlocker.start();
  });

  ipcMain.handle('appblocker:stop', () => {
    if (!appBlocker) return null;
    return appBlocker.stop();
  });

  // Windows Focus Assist / DND IPC
  ipcMain.handle('dnd:get-status', () => {
    return focusAssist
      ? focusAssist.getStatus()
      : { isActive: false, enabledWithFocus: false, supported: process.platform === 'win32' };
  });

  ipcMain.handle('dnd:set-auto', (_event, enabled) => {
    if (!focusAssist) return null;
    return focusAssist.setEnabledWithFocus(Boolean(enabled));
  });

  ipcMain.handle('dnd:enable', async () => {
    if (!focusAssist) return null;
    return focusAssist.enableDnd();
  });

  ipcMain.handle('dnd:disable', async () => {
    if (!focusAssist) return null;
    return focusAssist.disableDnd();
  });

  // Offline Local Backup & Export (JSON / CSV)
  ipcMain.handle('backup:export-file', async (_event, { defaultName, content, filters }) => {
    try {
      const result = await dialog.showSaveDialog(mainWindow || undefined, {
        title: 'Save KairosFlow Backup / Export',
        defaultPath: defaultName || 'kairosflow-backup.json',
        filters: Array.isArray(filters) && filters.length > 0
          ? filters
          : [{ name: 'All Files', extensions: ['*'] }],
      });
      if (result.canceled || !result.filePath) {
        return { ok: false, canceled: true };
      }
      fs.writeFileSync(result.filePath, String(content || ''), 'utf8');
      return { ok: true, filePath: result.filePath };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Failed to save file' };
    }
  });

  ipcMain.handle('backup:import-json', async () => {
    try {
      const result = await dialog.showOpenDialog(mainWindow || undefined, {
        title: 'Restore KairosFlow JSON Backup',
        properties: ['openFile'],
        filters: [{ name: 'KairosFlow Backup (JSON)', extensions: ['json'] }],
      });
      if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
        return { ok: false, canceled: true };
      }
      const raw = fs.readFileSync(result.filePaths[0], 'utf8');
      return { ok: true, filePath: result.filePaths[0], content: raw };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Failed to read backup file' };
    }
  });

  ipcMain.on('timer:state-update', (_event, state) => {
    if (!state) return;
    const runningChanged = lastTimerState.isRunning !== state.isRunning;
    const modeChanged = lastTimerState.mode !== state.mode;
    lastTimerState = { ...lastTimerState, ...state };

    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.webContents.send('timer:state', lastTimerState);
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      const progress = Math.max(0, Math.min(1, Number(state.progress) || 0));
      if (state.isRunning) {
        mainWindow.setProgressBar(progress > 0 ? progress : 0.01, { mode: 'normal' });
      } else if (progress > 0 && progress < 1) {
        mainWindow.setProgressBar(progress, { mode: 'paused' });
      } else {
        mainWindow.setProgressBar(-1);
      }
    }

    if (runningChanged || modeChanged) {
      const isFocusRunning = Boolean(state.isRunning && state.mode === 'work');
      if (appBlocker && appBlocker.config.enabledWithFocus) {
        if (isFocusRunning && !appBlocker.isActive) {
          appBlocker.start();
        } else if (!isFocusRunning && appBlocker.isActive) {
          appBlocker.stop();
        }
      }
      if (focusAssist && focusAssist.config.enabledWithFocus) {
        if (isFocusRunning && !focusAssist.isActive) {
          focusAssist.enableDnd().catch(() => {});
        } else if (!isFocusRunning && focusAssist.isActive) {
          focusAssist.disableDnd().catch(() => {});
        }
      }
    }

    if (tray) {
      const timeText = formatTime(lastTimerState.timeLeft, lastTimerState.hideSeconds);
      tray.setToolTip(
        `KairosFlow — ${modeLabel(lastTimerState.mode)} · ${timeText}${lastTimerState.isRunning ? '' : ' (Paused)'}`
      );
      if (runningChanged || modeChanged) {
        updateTrayMenu();
      }
    }
  });

  ipcMain.on('timer:action-from-mini', (_event, action) => {
    if (action === 'expand') {
      showMainWindow();
      return;
    }
    if (action === 'close-mini') {
      toggleMiniTimer(false);
      return;
    }
    sendActionToRenderer(action);
  });

  ipcMain.handle('notify:show', (_event, { title, body, silent }) => {
    if (!Notification.isSupported()) return false;
    const notification = new Notification({
      title: title || 'KairosFlow',
      body: body || '',
      icon: getAppIcon(),
      silent: Boolean(silent),
    });
    notification.on('click', () => showMainWindow());
    notification.show();
    return true;
  });

  ipcMain.handle('app:get-auto-launch', () => {
    return app.getLoginItemSettings().openAtLogin;
  });

  ipcMain.handle('app:set-auto-launch', (_event, enabled) => {
    app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
    updateTrayMenu();
    return app.getLoginItemSettings().openAtLogin;
  });

  // In-app Auto-Updater IPC
  ipcMain.handle('updater:get-status', () => {
    return updaterStatus;
  });

  ipcMain.handle('updater:check', async () => {
    if (!app.isPackaged) {
      setUpdaterStatus({ state: 'not-available', error: undefined });
      return { ok: true, devMode: true };
    }
    try {
      await autoUpdater.checkForUpdates();
      return { ok: true };
    } catch (err) {
      const msg = err && err.message ? err.message : 'Update check failed';
      setUpdaterStatus({ state: 'error', error: msg });
      return { ok: false, error: msg };
    }
  });

  ipcMain.handle('updater:download', async () => {
    if (!app.isPackaged) {
      return { ok: false, error: 'Updates can only be downloaded in packaged builds.' };
    }
    try {
      await autoUpdater.downloadUpdate();
      return { ok: true };
    } catch (err) {
      const msg = err && err.message ? err.message : 'Update download failed';
      setUpdaterStatus({ state: 'error', error: msg });
      return { ok: false, error: msg };
    }
  });

  ipcMain.handle('updater:install', async () => {
    return installDownloadedUpdate();
  });
}

app.whenReady().then(async () => {
  // Request Administrator privileges right on startup (packaged Windows builds)
  // so Focus / Class Mode DNS Blocker activates immediately with zero restart delay.
  const shouldAutoElevate =
    process.platform === 'win32' &&
    app.isPackaged &&
    !process.argv.includes('--elevate-attempted') &&
    !process.argv.includes('--no-elevate');

  if (shouldAutoElevate) {
    const isAdmin = await checkIsAdminFast();
    if (!isAdmin) {
      const elevated = await relaunchAsAdminAsync(['--elevate-attempted']);
      if (elevated) {
        isQuitting = true;
        app.quit();
        return;
      }
    }
  }

  await startLocalHttpServer();

  dnsBlocker = new LocalDnsBlocker(app.getPath('userData'), (status) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('dns:status-change', status);
    }
  });

  // Crash recovery: if a previous Class Mode session didn't restore DNS, fix it now
  await dnsBlocker.recoverFromCrashIfNeeded();

  appBlocker = new DesktopAppBlocker(
    app.getPath('userData'),
    (status) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('appblocker:status-change', status);
      }
    },
    (exeName) => {
      if (Notification.isSupported()) {
        try {
          new Notification({
            title: 'KairosFlow App Blocker',
            body: `Blocked ${exeName} during your Focus session.`,
            icon: getAppIcon(),
            silent: true,
          }).show();
        } catch {}
      }
    }
  );

  focusAssist = new WindowsFocusAssist(app.getPath('userData'), (status) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('dnd:status-change', status);
    }
  });
  await focusAssist.recoverFromCrashIfNeeded();

  setupAutoUpdater();
  setupIpcHandlers();
  createMainWindow();
  createTray();
  registerGlobalShortcuts();

  // Automatically check GitHub Releases in the background shortly after startup
  if (app.isPackaged) {
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch(() => {});
    }, 5000);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    } else {
      showMainWindow();
    }
  });
});

app.on('before-quit', async (event) => {
  if (isStrictLocked) {
    event.preventDefault();
    enforceStrictFocus();
    return;
  }
  if ((dnsBlocker && dnsBlocker.isActive) || (focusAssist && focusAssist.isActive) || (appBlocker && appBlocker.isActive)) {
    event.preventDefault();
    if (appBlocker && appBlocker.isActive) {
      appBlocker.stop();
    }
    if (dnsBlocker && dnsBlocker.isActive) {
      await dnsBlocker.stop();
    }
    if (focusAssist && focusAssist.isActive) {
      await focusAssist.disableDnd();
    }
    isQuitting = true;
    app.quit();
    return;
  }
  isQuitting = true;
});

app.on('will-quit', () => {
  if (strictFocusWatchdog) {
    clearInterval(strictFocusWatchdog);
    strictFocusWatchdog = null;
  }
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});
