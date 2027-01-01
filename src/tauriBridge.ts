import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  AppBlockerPreset,
  AppBlockerStatus,
  DesktopAuthUser,
  DnsPresetSite,
  DnsStatus,
  FocusDndStatus,
  KairosDesktopBridge,
  MiniTimerSyncPayload,
  UpdaterStatus,
} from './types';

function detectPlatform(): string {
  if (typeof navigator === 'undefined') return 'win32';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('win')) return 'win32';
  if (ua.includes('mac')) return 'darwin';
  return 'linux';
}

function subscribeEvent<T>(eventName: string, cb: (payload: T) => void): () => void {
  let active = true;
  let unlistenFn: UnlistenFn | null = null;

  listen<T>(eventName, (event: { payload: T }) => {
    if (active) {
      cb(event.payload);
    }
  })
    .then((fn: UnlistenFn) => {
      if (!active) {
        fn();
      } else {
        unlistenFn = fn;
      }
    })
    .catch(() => {});

  return () => {
    active = false;
    if (unlistenFn) {
      unlistenFn();
      unlistenFn = null;
    }
  };
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function initTauriBridge(): void {
  if (!isTauriRuntime()) return;
  if (window.kairosDesktop) return;

  const bridge: KairosDesktopBridge = {
    isTauri: true,
    platform: detectPlatform(),

    // Window controls
    minimize: () => invoke<void>('window_minimize'),
    maximizeToggle: () => invoke<boolean>('window_maximize_toggle'),
    closeToTray: () => invoke<void>('window_close'),
    showMainWindow: () => invoke<void>('window_show_main'),
    setFullscreen: (enabled: boolean) =>
      invoke<boolean>('window_set_fullscreen', { enabled: Boolean(enabled) }),
    getWindowState: () =>
      invoke<{
        isMaximized: boolean;
        isFullScreen: boolean;
        isStrictLocked?: boolean;
        isAlwaysOnTop?: boolean;
      }>('window_get_state'),
    toggleAlwaysOnTop: (forceState?: boolean) =>
      invoke<boolean>('window_toggle_pin', { forceState }),

    // Mini floating timer window
    toggleMiniTimer: (forceState?: boolean) =>
      invoke<boolean>('mini_toggle', { forceState }),
    closeMiniTimer: () => invoke<boolean>('mini_close'),
    isMiniTimerOpen: () => invoke<boolean>('mini_is_open'),

    // Real-time timer sync
    syncTimerState: (state: MiniTimerSyncPayload) => {
      invoke<void>('timer_state_update', { state }).catch(() => {});
    },
    sendTimerAction: (action: 'toggle' | 'reset' | 'expand' | 'close-mini') => {
      invoke<void>('timer_action_from_mini', { action }).catch(() => {});
    },

    // Strict Mode window lock flag
    setStrictLock: (locked: boolean) => {
      invoke<void>('strict_set_lock', { locked: Boolean(locked) }).catch(() => {});
    },

    // Prevent OS Auto Sleep during Focus
    setPreventSleep: (enabled: boolean) =>
      invoke<boolean>('power_set_prevent_sleep', { enabled: Boolean(enabled) }),
    getPreventSleep: () => invoke<boolean>('power_get_prevent_sleep'),

    // Website 1-click Login (https://mrjiyadkhalil.me/desktop-auth)
    authGetUser: () => invoke<DesktopAuthUser | null>('auth_get_user'),
    authSignInViaWebsite: () => invoke<boolean>('auth_sign_in'),
    authSignOut: () => invoke<boolean>('auth_sign_out'),

    // Class Mode Local DNS Whitelist Blocker
    dnsGetStatus: () => invoke<DnsStatus>('dns_get_status'),
    dnsGetPresets: () => invoke<DnsPresetSite[]>('dns_get_presets'),
    dnsCheckAdmin: () => invoke<boolean>('dns_check_admin'),
    dnsRelaunchAdmin: () => invoke<boolean>('dns_relaunch_admin'),
    dnsStart: (allowedDomains: string[]) =>
      invoke<{ ok: boolean; needsAdmin?: boolean; error?: string; status?: DnsStatus }>(
        'dns_start',
        { allowedDomains }
      ),
    dnsStop: () => invoke<{ ok: boolean; status?: DnsStatus }>('dns_stop'),
    dnsUpdateAllowed: (allowedDomains: string[]) =>
      invoke<DnsStatus | null>('dns_update_allowed', { allowedDomains }),

    // Desktop App Blocker
    appBlockerGetStatus: () => invoke<AppBlockerStatus>('appblocker_get_status'),
    appBlockerGetPresets: () => invoke<AppBlockerPreset[]>('appblocker_get_presets'),
    appBlockerUpdateConfig: (patch: { enabledWithFocus?: boolean; blockedApps?: string[] }) =>
      invoke<AppBlockerStatus | null>('appblocker_update_config', { patch }),
    appBlockerStart: () => invoke<AppBlockerStatus | null>('appblocker_start'),
    appBlockerStop: () => invoke<AppBlockerStatus | null>('appblocker_stop'),

    // Windows Focus Assist / DND
    dndGetStatus: () => invoke<FocusDndStatus>('dnd_get_status'),
    dndSetAuto: (enabled: boolean) =>
      invoke<FocusDndStatus | null>('dnd_set_auto', { enabled: Boolean(enabled) }),
    dndEnable: () => invoke<FocusDndStatus | null>('dnd_enable'),
    dndDisable: () => invoke<FocusDndStatus | null>('dnd_disable'),

    // Offline Local Backup & Export
    backupExportFile: (payload) =>
      invoke<{ ok: boolean; canceled?: boolean; filePath?: string; error?: string }>(
        'backup_export_file',
        { payload }
      ),
    backupImportJson: () =>
      invoke<{ ok: boolean; canceled?: boolean; filePath?: string; content?: string; error?: string }>(
        'backup_import_json'
      ),

    // Native Desktop Notifications
    showNotification: (payload) => invoke<boolean>('notify_show', { payload }),

    // Auto-launch on OS startup
    getAutoLaunch: () => invoke<boolean>('app_get_auto_launch'),
    setAutoLaunch: (enabled: boolean) =>
      invoke<boolean>('app_set_auto_launch', { enabled: Boolean(enabled) }),

    // In-app Auto-Updater (GitHub Releases)
    updaterGetStatus: () => invoke<UpdaterStatus>('updater_get_status'),
    updaterCheck: () => invoke<{ ok: boolean; error?: string }>('updater_check'),
    updaterDownload: () => invoke<{ ok: boolean; error?: string }>('updater_download'),
    updaterInstall: () => invoke<{ ok: boolean; error?: string }>('updater_install'),

    // Event subscriptions
    onTimerAction: (cb) => subscribeEvent<string>('timer:action', cb),
    onTimerState: (cb) => {
      let active = true;
      const unsub = subscribeEvent<MiniTimerSyncPayload>('timer:state', cb);
      // Immediately hydrate with the latest state so Mini Timer never starts stale
      invoke<MiniTimerSyncPayload>('timer_get_state')
        .then((initial: MiniTimerSyncPayload) => {
          if (active && initial) cb(initial);
        })
        .catch(() => {});
      return () => {
        active = false;
        unsub();
      };
    },
    onWindowFocusChange: (cb) => subscribeEvent<boolean>('window:focus-change', cb),
    onWindowStateChange: (cb) =>
      subscribeEvent<{ isMaximized: boolean; isFullScreen: boolean; isStrictLocked?: boolean }>(
        'window:state-change',
        cb
      ),
    onStrictLockState: (cb) => subscribeEvent<boolean>('strict:lock-state', cb),
    onDnsStatusChange: (cb) => subscribeEvent<DnsStatus>('dns:status-change', cb),
    onAppBlockerStatusChange: (cb) =>
      subscribeEvent<AppBlockerStatus>('appblocker:status-change', cb),
    onDndStatusChange: (cb) => subscribeEvent<FocusDndStatus>('dnd:status-change', cb),
    onAuthUserChanged: (cb) => subscribeEvent<DesktopAuthUser | null>('auth:user-changed', cb),
    onUpdaterStatus: (cb) => subscribeEvent<UpdaterStatus>('updater:status', cb),
  };

  window.kairosDesktop = bridge;
}
