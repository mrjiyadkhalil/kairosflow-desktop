const { contextBridge, ipcRenderer } = require('electron');

const VALID_LISTENERS = {
  onTimerAction: 'timer:action',
  onTimerState: 'timer:state',
  onWindowFocusChange: 'window:focus-change',
  onWindowStateChange: 'window:state-change',
  onStrictLockState: 'strict:lock-state',
  onDnsStatusChange: 'dns:status-change',
  onAppBlockerStatusChange: 'appblocker:status-change',
  onDndStatusChange: 'dnd:status-change',
  onAuthUserChanged: 'auth:user-changed',
  onUpdaterStatus: 'updater:status',
};

contextBridge.exposeInMainWorld('kairosDesktop', {
  isElectron: true,
  platform: process.platform,

  // Window controls
  minimize: () => ipcRenderer.invoke('window:minimize'),
  maximizeToggle: () => ipcRenderer.invoke('window:maximize-toggle'),
  closeToTray: () => ipcRenderer.invoke('window:close'),
  showMainWindow: () => ipcRenderer.invoke('window:show-main'),
  setFullscreen: (enabled) => ipcRenderer.invoke('window:set-fullscreen', Boolean(enabled)),
  getWindowState: () => ipcRenderer.invoke('window:get-state'),
  toggleAlwaysOnTop: (forceState) => ipcRenderer.invoke('window:toggle-pin', forceState),

  // Mini floating timer window
  toggleMiniTimer: (forceState) => ipcRenderer.invoke('mini:toggle', forceState),
  closeMiniTimer: () => ipcRenderer.invoke('mini:close'),
  isMiniTimerOpen: () => ipcRenderer.invoke('mini:is-open'),

  // Real-time timer sync
  syncTimerState: (state) => ipcRenderer.send('timer:state-update', state),
  sendTimerAction: (action) => ipcRenderer.send('timer:action-from-mini', action),

  // Strict Mode window lock flag
  setStrictLock: (locked) => ipcRenderer.send('strict:set-lock', Boolean(locked)),

  // Website 1-click Login (https://mrjiyadkhalil.me/desktop-auth)
  authGetUser: () => ipcRenderer.invoke('auth:get-user'),
  authSignInViaWebsite: () => ipcRenderer.invoke('auth:sign-in'),
  authSignOut: () => ipcRenderer.invoke('auth:sign-out'),

  // Class Mode Local DNS Whitelist Blocker
  dnsGetStatus: () => ipcRenderer.invoke('dns:get-status'),
  dnsGetPresets: () => ipcRenderer.invoke('dns:get-presets'),
  dnsCheckAdmin: () => ipcRenderer.invoke('dns:check-admin'),
  dnsRelaunchAdmin: () => ipcRenderer.invoke('dns:relaunch-admin'),
  dnsStart: (allowedDomains) => ipcRenderer.invoke('dns:start', allowedDomains),
  dnsStop: () => ipcRenderer.invoke('dns:stop'),
  dnsUpdateAllowed: (allowedDomains) => ipcRenderer.invoke('dns:update-allowed', allowedDomains),

  // Desktop App Blocker
  appBlockerGetStatus: () => ipcRenderer.invoke('appblocker:get-status'),
  appBlockerGetPresets: () => ipcRenderer.invoke('appblocker:get-presets'),
  appBlockerUpdateConfig: (patch) => ipcRenderer.invoke('appblocker:update-config', patch),
  appBlockerStart: () => ipcRenderer.invoke('appblocker:start'),
  appBlockerStop: () => ipcRenderer.invoke('appblocker:stop'),

  // Windows Focus Assist / DND
  dndGetStatus: () => ipcRenderer.invoke('dnd:get-status'),
  dndSetAuto: (enabled) => ipcRenderer.invoke('dnd:set-auto', Boolean(enabled)),
  dndEnable: () => ipcRenderer.invoke('dnd:enable'),
  dndDisable: () => ipcRenderer.invoke('dnd:disable'),

  // Offline Local Backup & Export
  backupExportFile: (payload) => ipcRenderer.invoke('backup:export-file', payload),
  backupImportJson: () => ipcRenderer.invoke('backup:import-json'),

  // Native Windows Notifications
  showNotification: (payload) => ipcRenderer.invoke('notify:show', payload),

  // Auto-launch on Windows startup
  getAutoLaunch: () => ipcRenderer.invoke('app:get-auto-launch'),
  setAutoLaunch: (enabled) => ipcRenderer.invoke('app:set-auto-launch', Boolean(enabled)),

  // In-app Auto-Updater (GitHub Releases)
  updaterGetStatus: () => ipcRenderer.invoke('updater:get-status'),
  updaterCheck: () => ipcRenderer.invoke('updater:check'),
  updaterDownload: () => ipcRenderer.invoke('updater:download'),
  updaterInstall: () => ipcRenderer.invoke('updater:install'),

  // Event subscriptions
  onTimerAction: (callback) => {
    const handler = (_event, action) => callback(action);
    ipcRenderer.on(VALID_LISTENERS.onTimerAction, handler);
    return () => ipcRenderer.removeListener(VALID_LISTENERS.onTimerAction, handler);
  },
  onTimerState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on(VALID_LISTENERS.onTimerState, handler);
    return () => ipcRenderer.removeListener(VALID_LISTENERS.onTimerState, handler);
  },
  onWindowFocusChange: (callback) => {
    const handler = (_event, isFocused) => callback(isFocused);
    ipcRenderer.on(VALID_LISTENERS.onWindowFocusChange, handler);
    return () => ipcRenderer.removeListener(VALID_LISTENERS.onWindowFocusChange, handler);
  },
  onWindowStateChange: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on(VALID_LISTENERS.onWindowStateChange, handler);
    return () => ipcRenderer.removeListener(VALID_LISTENERS.onWindowStateChange, handler);
  },
  onStrictLockState: (callback) => {
    const handler = (_event, locked) => callback(locked);
    ipcRenderer.on(VALID_LISTENERS.onStrictLockState, handler);
    return () => ipcRenderer.removeListener(VALID_LISTENERS.onStrictLockState, handler);
  },
  onDnsStatusChange: (callback) => {
    const handler = (_event, status) => callback(status);
    ipcRenderer.on(VALID_LISTENERS.onDnsStatusChange, handler);
    return () => ipcRenderer.removeListener(VALID_LISTENERS.onDnsStatusChange, handler);
  },
  onAppBlockerStatusChange: (callback) => {
    const handler = (_event, status) => callback(status);
    ipcRenderer.on(VALID_LISTENERS.onAppBlockerStatusChange, handler);
    return () => ipcRenderer.removeListener(VALID_LISTENERS.onAppBlockerStatusChange, handler);
  },
  onDndStatusChange: (callback) => {
    const handler = (_event, status) => callback(status);
    ipcRenderer.on(VALID_LISTENERS.onDndStatusChange, handler);
    return () => ipcRenderer.removeListener(VALID_LISTENERS.onDndStatusChange, handler);
  },
  onAuthUserChanged: (callback) => {
    const handler = (_event, user) => callback(user);
    ipcRenderer.on(VALID_LISTENERS.onAuthUserChanged, handler);
    return () => ipcRenderer.removeListener(VALID_LISTENERS.onAuthUserChanged, handler);
  },
  onUpdaterStatus: (callback) => {
    const handler = (_event, status) => callback(status);
    ipcRenderer.on(VALID_LISTENERS.onUpdaterStatus, handler);
    return () => ipcRenderer.removeListener(VALID_LISTENERS.onUpdaterStatus, handler);
  },
});
