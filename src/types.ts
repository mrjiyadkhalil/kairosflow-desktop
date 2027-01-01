export type TimerMode = 'work' | 'shortBreak' | 'longBreak';

export type ThemeMode = 'dark' | 'light';

export type ColorPaletteId =
  | 'warm-amber'
  | 'forest-sage'
  | 'nordic-blue'
  | 'soft-lavender'
  | 'espresso'
  | 'monochrome-ink';

export type TreeTypeId = 'oak' | 'sakura' | 'pine' | 'maple' | 'bonsai';

export type AmbientSoundId =
  | 'rain'
  | 'ocean'
  | 'forest'
  | 'fireplace'
  | 'brownNoise'
  | 'singingBowl';

export type ChimeSoundId =
  | 'uplifting-bell'
  | 'gentle-chime'
  | 'zen-bowl'
  | 'digital-alert'
  | 'forest-marimba';

export type TabLeaveBehavior = 'auto-pause' | 'keep-running';

export type NavTab = 'timer' | 'forest' | 'tasks' | 'audio' | 'summary' | 'analytics';

export interface TimerPreset {
  id: string;
  label: string;
  work: number; // minutes
  shortBreak: number; // minutes
  longBreak: number; // minutes
}

export interface UserSettings {
  workDuration: number; // minutes
  shortBreakDuration: number; // minutes
  longBreakDuration: number; // minutes
  longBreakInterval: number; // sessions before long break
  autoStartBreaks: boolean;
  autoStartWork: boolean;
  hideSeconds: boolean;
  autoZenMode: boolean;
  autoFullscreen: boolean;
  preventSleep?: boolean;
  theme: ThemeMode;
  colorPalette: ColorPaletteId;
  // Audio & notification preferences
  selectedChime: ChimeSoundId;
  chimeVolume: number; // 0-1
  ambientVolume: number; // 0-1
  activeAmbientSound: AmbientSoundId | null;
  notificationsEnabled: boolean;
  notifyOnFocusComplete: boolean;
  notifyOnBreakComplete: boolean;
  notifyOnDailyGoal: boolean;
  notifyOnStreak: boolean;
  // Strict mode & honest focus
  strictMode: boolean;
  strictMaxEmergencyPauses: number;
  tabLeaveBehavior: TabLeaveBehavior;
  // Goals & Forest
  dailyGoalMinutes: number;
  weeklyGoalMinutes: number;
  selectedTree: TreeTypeId;
  // My Tracks audio preferences
  customTrackAutoPlay: boolean;
  customTrackAutoPause: boolean;
  customTrackLoop: boolean;
  customTrackVolume: number; // 0-1
}

export interface DailyStat {
  date: string; // YYYY-MM-DD
  focusMinutes: number;
  sessions: number;
  necessaryAwaySeconds: number;
  unnecessaryAwaySeconds: number;
}

export interface UserStats {
  totalFocusMinutes: number;
  totalSessions: number;
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null; // YYYY-MM-DD
  dailyHistory: Record<string, DailyStat>;
}

export interface TaskItem {
  id: string;
  title: string;
  completed: boolean;
  createdAt: string; // ISO string
  completedAt: string | null; // ISO string
  estimatedPomodoros?: number;
  completedPomodoros?: number;
}

export interface SessionRecord {
  id: string;
  mode: TimerMode;
  durationMinutes: number; // planned
  actualMinutes: number; // actual focused minutes
  completed: boolean;
  startedAt: string; // ISO string
  endedAt: string; // ISO string
  date: string; // YYYY-MM-DD
  hour: number; // 0-23
  intention?: string;
  taskId?: string | null;
  taskTitle?: string | null;
  treeType?: TreeTypeId;
  awayCount: number;
  necessaryAwaySeconds: number;
  unnecessaryAwaySeconds: number;
  focusPurity: number; // 0-100
  strictModeUsed?: boolean;
}

export interface UserCloudDocument {
  settings: UserSettings;
  stats: UserStats;
  tasks: TaskItem[];
  activeTaskId: string | null;
  sessions: SessionRecord[];
  achievements: string[];
  updatedAt?: string;
}

export interface CustomTrackMeta {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  addedAt: string;
}

export interface MiniTimerSyncPayload {
  mode: TimerMode;
  timeLeft: number;
  totalTime: number;
  isRunning: boolean;
  progress: number;
  theme: ThemeMode;
  colorPalette: ColorPaletteId;
  activeTaskTitle: string;
  hideSeconds: boolean;
}

export interface DnsStatus {
  isActive: boolean;
  allowedDomains: string[];
  blockedCount: number;
  allowedCount: number;
  recentBlocked: Array<{ domain: string; timestamp: number }>;
  lastError: string | null;
}

export interface DnsPresetSite {
  id: string;
  label: string;
  domain: string;
}

export interface AppBlockerPreset {
  id: string;
  label: string;
  processName: string;
}

export interface AppBlockerStatus {
  isActive: boolean;
  enabledWithFocus: boolean;
  blockedApps: string[];
  blockedCount: number;
  recentBlocked: Array<{ app: string; timestamp: number }>;
}

export interface FocusDndStatus {
  isActive: boolean;
  enabledWithFocus: boolean;
  supported: boolean;
}

export interface DesktopAuthUser {
  id: string;
  fullName: string;
  firstName: string;
  email: string;
  imageUrl: string;
  connectedAt?: string;
}

export type UpdaterState =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error';

export interface UpdaterStatus {
  state: UpdaterState;
  currentVersion: string;
  availableVersion?: string;
  progress?: number;
  bytesPerSecond?: number;
  error?: string;
}

export interface KairosDesktopBridge {
  isTauri: boolean;
  platform: string;
  minimize: () => Promise<void>;
  maximizeToggle: () => Promise<boolean>;
  closeToTray: () => Promise<void>;
  showMainWindow: () => Promise<void>;
  setFullscreen: (enabled: boolean) => Promise<boolean>;
  getWindowState: () => Promise<{ isMaximized: boolean; isFullScreen: boolean; isStrictLocked?: boolean; isAlwaysOnTop?: boolean }>;
  toggleAlwaysOnTop: (forceState?: boolean) => Promise<boolean>;
  toggleMiniTimer: (forceState?: boolean) => Promise<boolean>;
  closeMiniTimer: () => Promise<boolean>;
  isMiniTimerOpen: () => Promise<boolean>;
  syncTimerState: (state: MiniTimerSyncPayload) => void;
  sendTimerAction: (action: 'toggle' | 'reset' | 'expand' | 'close-mini') => void;
  setStrictLock: (locked: boolean) => void;
  setPreventSleep: (enabled: boolean) => Promise<boolean>;
  getPreventSleep: () => Promise<boolean>;
  authGetUser: () => Promise<DesktopAuthUser | null>;
  authSignInViaWebsite: () => Promise<boolean>;
  authSignOut: () => Promise<boolean>;
  dnsGetStatus: () => Promise<DnsStatus>;
  dnsGetPresets: () => Promise<DnsPresetSite[]>;
  dnsCheckAdmin: () => Promise<boolean>;
  dnsRelaunchAdmin: () => Promise<boolean>;
  dnsStart: (allowedDomains: string[]) => Promise<{ ok: boolean; needsAdmin?: boolean; error?: string; status?: DnsStatus }>;
  dnsStop: () => Promise<{ ok: boolean; status?: DnsStatus }>;
  dnsUpdateAllowed: (allowedDomains: string[]) => Promise<DnsStatus | null>;
  appBlockerGetStatus: () => Promise<AppBlockerStatus>;
  appBlockerGetPresets: () => Promise<AppBlockerPreset[]>;
  appBlockerUpdateConfig: (patch: { enabledWithFocus?: boolean; blockedApps?: string[] }) => Promise<AppBlockerStatus | null>;
  appBlockerStart: () => Promise<AppBlockerStatus | null>;
  appBlockerStop: () => Promise<AppBlockerStatus | null>;
  dndGetStatus: () => Promise<FocusDndStatus>;
  dndSetAuto: (enabled: boolean) => Promise<FocusDndStatus | null>;
  dndEnable: () => Promise<FocusDndStatus | null>;
  dndDisable: () => Promise<FocusDndStatus | null>;
  backupExportFile: (payload: {
    defaultName: string;
    content: string;
    filters?: Array<{ name: string; extensions: string[] }>;
  }) => Promise<{ ok: boolean; canceled?: boolean; filePath?: string; error?: string }>;
  backupImportJson: () => Promise<{ ok: boolean; canceled?: boolean; filePath?: string; content?: string; error?: string }>;
  showNotification: (payload: { title: string; body: string; silent?: boolean }) => Promise<boolean>;
  getAutoLaunch: () => Promise<boolean>;
  setAutoLaunch: (enabled: boolean) => Promise<boolean>;
  updaterGetStatus: () => Promise<UpdaterStatus>;
  updaterCheck: () => Promise<{ ok: boolean; error?: string }>;
  updaterDownload: () => Promise<{ ok: boolean; error?: string }>;
  updaterInstall: () => Promise<{ ok: boolean; error?: string }>;
  onTimerAction: (cb: (action: string) => void) => () => void;
  onTimerState: (cb: (state: MiniTimerSyncPayload) => void) => () => void;
  onWindowFocusChange: (cb: (isFocused: boolean) => void) => () => void;
  onWindowStateChange: (cb: (state: { isMaximized: boolean; isFullScreen: boolean; isStrictLocked?: boolean }) => void) => () => void;
  onStrictLockState: (cb: (locked: boolean) => void) => () => void;
  onDnsStatusChange: (cb: (status: DnsStatus) => void) => () => void;
  onAppBlockerStatusChange: (cb: (status: AppBlockerStatus) => void) => () => void;
  onDndStatusChange: (cb: (status: FocusDndStatus) => void) => () => void;
  onAuthUserChanged: (cb: (user: DesktopAuthUser | null) => void) => () => void;
  onUpdaterStatus: (cb: (status: UpdaterStatus) => void) => () => void;
}

declare global {
  interface Window {
    kairosDesktop?: KairosDesktopBridge;
  }
}
