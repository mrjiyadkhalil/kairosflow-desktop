import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from 'react';
import {
  AmbientSoundId,
  CustomTrackMeta,
  NavTab,
  SessionRecord,
  TaskItem,
  TimerMode,
  UserCloudDocument,
  UserSettings,
  UserStats,
} from '../types';
import {
  COLOR_PALETTES,
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  TIMER_PRESETS,
} from '../constants';
import {
  fetchUserDataFromFirestore,
  isFirebaseConfigured,
  mergeLocalAndCloudData,
  subscribeToUserDoc,
  syncUserDataToFirestore,
} from '../services/firebase';
import { audioEngine } from '../services/audioEngine';
import {
  deleteCustomTrack,
  getCustomTrackBlob,
  listCustomTracks,
  saveCustomTrack,
} from '../services/tracksDb';
import {
  getLocalDateKey,
  getStartOfTodayMs,
  isDateKeyYesterday,
} from '../utils/dateUtils';

const LOCAL_STORAGE_KEY = 'kairosflow_desktop_state_v1';

interface LocalPersistedState {
  settings: UserSettings;
  stats: UserStats;
  tasks: TaskItem[];
  activeTaskId: string | null;
  sessions: SessionRecord[];
  achievements: string[];
}

function cleanCompletedTasks(tasks: TaskItem[]): TaskItem[] {
  const now = Date.now();
  const startOfToday = getStartOfTodayMs();
  const twentyFourHoursMs = 24 * 60 * 60 * 1000;
  return tasks.filter((t) => {
    if (!t.completed) return true;
    if (!t.completedAt) return true;
    const completedMs = new Date(t.completedAt).getTime();
    if (Number.isNaN(completedMs)) return true;
    // Remove if older than 24h OR completed before today's midnight
    if (now - completedMs > twentyFourHoursMs || completedMs < startOfToday) {
      return false;
    }
    return true;
  });
}

function loadLocalState(): LocalPersistedState {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      return {
        settings: DEFAULT_SETTINGS,
        stats: DEFAULT_STATS,
        tasks: [],
        activeTaskId: null,
        sessions: [],
        achievements: [],
      };
    }
    const parsed = JSON.parse(raw);
    return {
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
      stats: { ...DEFAULT_STATS, ...(parsed.stats || {}) },
      tasks: cleanCompletedTasks(Array.isArray(parsed.tasks) ? parsed.tasks : []),
      activeTaskId: parsed.activeTaskId ?? null,
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
    };
  } catch {
    return {
      settings: DEFAULT_SETTINGS,
      stats: DEFAULT_STATS,
      tasks: [],
      activeTaskId: null,
      sessions: [],
      achievements: [],
    };
  }
}

export interface PendingAwayPrompt {
  durationSeconds: number;
}

export interface AppContextValue {
  // Navigation & UI
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  zenMode: boolean;
  setZenMode: (enabled: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  strictEndModalOpen: boolean;
  setStrictEndModalOpen: (open: boolean) => void;
  pendingAwayPrompt: PendingAwayPrompt | null;
  resolveAwayPrompt: (classification: 'necessary' | 'unnecessary') => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;

  // Sync & Auth Status
  clerkUserId: string | null;
  syncStatus: 'offline' | 'syncing' | 'synced' | 'guest';

  // Core Persisted Data
  settings: UserSettings;
  updateSettings: (patch: Partial<UserSettings>) => void;
  applyPreset: (presetId: string) => void;
  stats: UserStats;
  tasks: TaskItem[];
  activeTaskId: string | null;
  setActiveTaskId: (id: string | null) => void;
  addTask: (title: string, estimatedPomodoros?: number) => void;
  editTask: (id: string, title: string) => void;
  deleteTask: (id: string) => void;
  toggleTaskComplete: (id: string) => void;
  sessions: SessionRecord[];
  achievements: string[];

  // Timer State & Controls
  mode: TimerMode;
  setMode: (mode: TimerMode) => void;
  timeLeft: number;
  totalTime: number;
  isRunning: boolean;
  progress: number;
  completedWorkCycleCount: number;
  intention: string;
  setIntention: (text: string) => void;
  startTimer: () => void;
  pauseTimer: () => void;
  toggleTimer: () => void;
  resetTimer: (force?: boolean) => void;
  skipSession: () => void;

  // Strict Mode & Honest Focus Live Metrics
  isStrictLocked: boolean;
  emergencyPausesUsed: number;
  emergencyPausesRemaining: number;
  sessionAwayCount: number;
  sessionNecessaryAwaySec: number;
  sessionUnnecessaryAwaySec: number;
  liveFocusPurity: number;

  // Ambient & Custom Tracks Audio
  selectAmbientSound: (sound: AmbientSoundId | null) => void;
  previewChime: (chimeId?: UserSettings['selectedChime']) => void;
  customTracks: CustomTrackMeta[];
  activeTrackId: string | null;
  trackPlaying: boolean;
  trackCurrentTime: number;
  trackDuration: number;
  importCustomTrack: (file: File) => Promise<void>;
  removeCustomTrack: (id: string) => Promise<void>;
  selectCustomTrack: (id: string) => Promise<void>;
  toggleCustomTrackPlay: () => void;
  seekCustomTrack: (seconds: number) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{
  clerkUserId: string | null;
  children: React.ReactNode;
}> = ({ clerkUserId, children }) => {
  const initial = useMemo(() => loadLocalState(), []);

  const [settings, setSettings] = useState<UserSettings>(initial.settings);
  const [stats, setStats] = useState<UserStats>(initial.stats);
  const [tasks, setTasks] = useState<TaskItem[]>(initial.tasks);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(initial.activeTaskId);
  const [sessions, setSessions] = useState<SessionRecord[]>(initial.sessions);
  const [achievements, setAchievements] = useState<string[]>(initial.achievements);

  const [activeTab, setActiveTab] = useState<NavTab>('timer');
  const [zenMode, setZenMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [strictEndModalOpen, setStrictEndModalOpen] = useState(false);
  const [pendingAwayPrompt, setPendingAwayPrompt] = useState<PendingAwayPrompt | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<'offline' | 'syncing' | 'synced' | 'guest'>(
    clerkUserId ? 'syncing' : 'guest'
  );

  // Timer state
  const [mode, setModeState] = useState<TimerMode>('work');
  const [timeLeft, setTimeLeft] = useState<number>(initial.settings.workDuration * 60);
  const [totalTime, setTotalTime] = useState<number>(initial.settings.workDuration * 60);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [completedWorkCycleCount, setCompletedWorkCycleCount] = useState<number>(0);
  const [intention, setIntention] = useState<string>('');

  // Strict Mode & Honest Focus per-session counters
  const [emergencyPausesUsed, setEmergencyPausesUsed] = useState(0);
  const [sessionAwayCount, setSessionAwayCount] = useState(0);
  const [sessionNecessaryAwaySec, setSessionNecessaryAwaySec] = useState(0);
  const [sessionUnnecessaryAwaySec, setSessionUnnecessaryAwaySec] = useState(0);

  // Refs for accurate timestamp-based timer & callbacks
  const endTimeMsRef = useRef<number | null>(null);
  const sessionStartedAtRef = useRef<string | null>(null);
  const awayStartedAtRef = useRef<number | null>(null);
  const autoPausedByLeaveRef = useRef<boolean>(false);
  const lastNotificationAtRef = useRef<Record<string, number>>({});
  const toastTimerRef = useRef<number | null>(null);
  const isRemoteApplyingRef = useRef<boolean>(false);

  // Custom Tracks HTML5 Audio Player
  const [customTracks, setCustomTracks] = useState<CustomTrackMeta[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [trackPlaying, setTrackPlaying] = useState(false);
  const [trackCurrentTime, setTrackCurrentTime] = useState(0);
  const [trackDuration, setTrackDuration] = useState(0);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3400);
  }, []);

  const getDurationForMode = useCallback(
    (m: TimerMode, s: UserSettings = settings) => {
      if (m === 'shortBreak') return Math.max(1, s.shortBreakDuration) * 60;
      if (m === 'longBreak') return Math.max(1, s.longBreakDuration) * 60;
      return Math.max(1, s.workDuration) * 60;
    },
    [settings]
  );

  // Apply theme & CSS custom properties dynamically
  useEffect(() => {
    const palette =
      COLOR_PALETTES.find((p) => p.id === settings.colorPalette) || COLOR_PALETTES[0];
    const tokens = settings.theme === 'light' ? palette.light : palette.dark;
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.style.setProperty('--bg', tokens.bg);
    root.style.setProperty('--bg-elevated', tokens.bgElevated);
    root.style.setProperty('--bg-card', tokens.bgCard);
    root.style.setProperty('--text', tokens.text);
    root.style.setProperty('--text-muted', tokens.textMuted);
    root.style.setProperty('--border', tokens.border);
    root.style.setProperty('--accent', tokens.accent);
    root.style.setProperty('--accent-soft', tokens.accentSoft);
    root.style.setProperty('--accent-text', tokens.accentText);
    root.style.setProperty('--glow-1', tokens.glow1);
    root.style.setProperty('--glow-2', tokens.glow2);
  }, [settings.theme, settings.colorPalette]);

  // Persist to localStorage
  useEffect(() => {
    const payload: LocalPersistedState = {
      settings,
      stats,
      tasks,
      activeTaskId,
      sessions,
      achievements,
    };
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  }, [settings, stats, tasks, activeTaskId, sessions, achievements]);

  // Periodic task auto-clean (every 10 minutes)
  useEffect(() => {
    const interval = window.setInterval(() => {
      setTasks((prev) => cleanCompletedTasks(prev));
    }, 10 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, []);

  // Firestore sign-in merge & real-time listener
  useEffect(() => {
    if (!clerkUserId) {
      setSyncStatus('guest');
      return;
    }
    if (!isFirebaseConfigured) {
      setSyncStatus('offline');
      return;
    }

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    const initCloudSync = async () => {
      setSyncStatus('syncing');
      const cloudData = await fetchUserDataFromFirestore(clerkUserId);
      if (cancelled) return;

      const localDoc: UserCloudDocument = {
        settings,
        stats,
        tasks,
        activeTaskId,
        sessions,
        achievements,
      };
      const merged = mergeLocalAndCloudData(localDoc, cloudData);

      isRemoteApplyingRef.current = true;
      setSettings(merged.settings);
      setStats(merged.stats);
      setTasks(cleanCompletedTasks(merged.tasks));
      setActiveTaskId(merged.activeTaskId);
      setSessions(merged.sessions);
      setAchievements(merged.achievements);
      window.setTimeout(() => {
        isRemoteApplyingRef.current = false;
      }, 200);

      const ok = await syncUserDataToFirestore(clerkUserId, merged);
      if (!cancelled) {
        setSyncStatus(ok ? 'synced' : 'offline');
      }

      unsubscribe = subscribeToUserDoc(clerkUserId, (remote) => {
        isRemoteApplyingRef.current = true;
        if (remote.settings) setSettings((prev) => ({ ...prev, ...remote.settings }));
        if (remote.stats) setStats((prev) => ({ ...prev, ...remote.stats }));
        if (remote.tasks) setTasks(cleanCompletedTasks(remote.tasks));
        if (remote.activeTaskId !== undefined) setActiveTaskId(remote.activeTaskId);
        if (remote.sessions) setSessions(remote.sessions);
        if (remote.achievements) setAchievements(remote.achievements);
        window.setTimeout(() => {
          isRemoteApplyingRef.current = false;
        }, 200);
      });
    };

    initCloudSync();

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clerkUserId]);

  // Debounced Firestore sync on local state changes
  useEffect(() => {
    if (!clerkUserId || !isFirebaseConfigured || isRemoteApplyingRef.current) return;

    setSyncStatus('syncing');
    const timer = window.setTimeout(async () => {
      const ok = await syncUserDataToFirestore(clerkUserId, {
        settings,
        stats,
        tasks,
        activeTaskId,
        sessions,
        achievements,
      });
      setSyncStatus(ok ? 'synced' : 'offline');
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [clerkUserId, settings, stats, tasks, activeTaskId, sessions, achievements]);

  // Native Windows Notification helper with cooldown
  const sendDesktopNotification = useCallback(
    (key: string, title: string, body: string, cooldownMs = 5000) => {
      if (!settings.notificationsEnabled) return;
      const now = Date.now();
      const last = lastNotificationAtRef.current[key] || 0;
      if (now - last < cooldownMs) return;
      lastNotificationAtRef.current[key] = now;

      if (window.kairosDesktop?.showNotification) {
        window.kairosDesktop.showNotification({ title, body, silent: false });
      } else if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body });
      }
    },
    [settings.notificationsEnabled]
  );

  // Strict Mode Lock calculation
  const isStrictLocked = Boolean(settings.strictMode && mode === 'work' && isRunning);
  const emergencyPausesRemaining = Math.max(
    0,
    settings.strictMaxEmergencyPauses - emergencyPausesUsed
  );

  useEffect(() => {
    window.kairosDesktop?.setStrictLock(isStrictLocked);
  }, [isStrictLocked]);

  // Live Focus Purity = focusedTime / (focusedTime + awayTime)
  const elapsedSeconds = Math.max(0, totalTime - timeLeft);
  const totalAwaySeconds = sessionNecessaryAwaySec + sessionUnnecessaryAwaySec;
  const liveFocusPurity = useMemo(() => {
    if (elapsedSeconds <= 0 && totalAwaySeconds <= 0) return 100;
    const focused = Math.max(0, elapsedSeconds);
    const denom = focused + totalAwaySeconds;
    if (denom <= 0) return 100;
    return Math.max(0, Math.min(100, Math.round((focused / denom) * 100)));
  }, [elapsedSeconds, totalAwaySeconds]);

  // Custom Tracks initialization & audio element wiring
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audioElRef.current = audio;

    const onTimeUpdate = () => setTrackCurrentTime(audio.currentTime || 0);
    const onLoadedMeta = () => setTrackDuration(audio.duration || 0);
    const onPlay = () => setTrackPlaying(true);
    const onPause = () => setTrackPlaying(false);
    const onEnded = () => setTrackPlaying(false);

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMeta);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);

    listCustomTracks()
      .then((list) => {
        setCustomTracks(list);
      })
      .catch(() => {});

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMeta);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (audioElRef.current) {
      audioElRef.current.loop = settings.customTrackLoop;
      audioElRef.current.volume = settings.customTrackVolume;
    }
  }, [settings.customTrackLoop, settings.customTrackVolume]);

  // Ambient volume sync
  useEffect(() => {
    audioEngine.setAmbientVolume(settings.ambientVolume);
  }, [settings.ambientVolume]);

  // Evaluate and unlock new achievements
  const evaluateAchievements = useCallback(
    (nextStats: UserStats, nextSessions: SessionRecord[], currentUnlocked: string[]) => {
      const unlocked = new Set(currentUnlocked);
      const newlyUnlocked: string[] = [];

      const unlock = (id: string) => {
        if (!unlocked.has(id)) {
          unlocked.add(id);
          newlyUnlocked.push(id);
        }
      };

      const completedWorkSessions = nextSessions.filter(
        (s) => s.mode === 'work' && s.completed
      );

      if (nextStats.totalSessions >= 1) unlock('first-session');
      if (nextStats.totalSessions >= 5) unlock('five-sessions');
      if (nextStats.totalSessions >= 25) unlock('twenty-five-sessions');
      if (nextStats.totalFocusMinutes >= 100) unlock('hundred-minutes');
      if (nextStats.totalFocusMinutes >= 600) unlock('ten-hours');
      if (nextStats.currentStreak >= 3) unlock('streak-3');
      if (nextStats.currentStreak >= 7) unlock('streak-7');
      if (completedWorkSessions.some((s) => s.focusPurity >= 98)) unlock('pure-focus');
      if (completedWorkSessions.some((s) => s.strictModeUsed)) unlock('strict-master');
      if (completedWorkSessions.length >= 10) unlock('forest-keeper');

      if (newlyUnlocked.length > 0) {
        setAchievements(Array.from(unlocked));
        showToast(`Achievement unlocked!`);
      }
    },
    [showToast]
  );

  // Record a completed (or ended) focus session
  const completeCurrentSession = useCallback(
    (wasCompletedNaturally: boolean) => {
      const now = new Date();
      const dateKey = getLocalDateKey(now);
      const plannedMins = Math.round(totalTime / 60);
      const actualSecs = wasCompletedNaturally ? totalTime : Math.max(0, totalTime - timeLeft);
      const actualMins = Math.max(0, Math.round(actualSecs / 60));

      audioEngine.playChime(settings.selectedChime, settings.chimeVolume);

      if (mode === 'work' && (wasCompletedNaturally || actualMins >= 1)) {
        const activeTask = tasks.find((t) => t.id === activeTaskId) || null;
        const totalAway = sessionNecessaryAwaySec + sessionUnnecessaryAwaySec;
        const purity =
          actualSecs + totalAway > 0
            ? Math.round((actualSecs / (actualSecs + totalAway)) * 100)
            : 100;

        const record: SessionRecord = {
          id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          mode: 'work',
          durationMinutes: plannedMins,
          actualMinutes: wasCompletedNaturally ? plannedMins : actualMins,
          completed: wasCompletedNaturally,
          startedAt: sessionStartedAtRef.current || new Date(Date.now() - actualSecs * 1000).toISOString(),
          endedAt: now.toISOString(),
          date: dateKey,
          hour: now.getHours(),
          intention: intention.trim() || undefined,
          taskId: activeTask?.id || null,
          taskTitle: activeTask?.title || null,
          treeType: settings.selectedTree,
          awayCount: sessionAwayCount,
          necessaryAwaySeconds: sessionNecessaryAwaySec,
          unnecessaryAwaySeconds: sessionUnnecessaryAwaySec,
          focusPurity: purity,
          strictModeUsed: settings.strictMode,
        };

        const nextSessions = [record, ...sessions];
        setSessions(nextSessions);

        // Increment active task completed pomodoros
        if (activeTask && wasCompletedNaturally) {
          setTasks((prev) =>
            prev.map((t) =>
              t.id === activeTask.id
                ? { ...t, completedPomodoros: (t.completedPomodoros || 0) + 1 }
                : t
            )
          );
        }

        // Update stats & streaks
        const prevDay = stats.dailyHistory[dateKey] || {
          date: dateKey,
          focusMinutes: 0,
          sessions: 0,
          necessaryAwaySeconds: 0,
          unnecessaryAwaySeconds: 0,
        };
        const prevTodayMinutes = prevDay.focusMinutes;
        const addedMinutes = wasCompletedNaturally ? plannedMins : actualMins;
        const newTodayMinutes = prevTodayMinutes + addedMinutes;

        let nextStreak = stats.currentStreak;
        if (stats.lastActiveDate === dateKey) {
          nextStreak = Math.max(1, stats.currentStreak);
        } else if (stats.lastActiveDate && isDateKeyYesterday(stats.lastActiveDate, dateKey)) {
          nextStreak = stats.currentStreak + 1;
        } else {
          nextStreak = 1;
        }

        const nextStats: UserStats = {
          totalFocusMinutes: stats.totalFocusMinutes + addedMinutes,
          totalSessions: stats.totalSessions + (wasCompletedNaturally ? 1 : 0),
          currentStreak: nextStreak,
          longestStreak: Math.max(stats.longestStreak, nextStreak),
          lastActiveDate: dateKey,
          dailyHistory: {
            ...stats.dailyHistory,
            [dateKey]: {
              date: dateKey,
              focusMinutes: newTodayMinutes,
              sessions: prevDay.sessions + (wasCompletedNaturally ? 1 : 0),
              necessaryAwaySeconds: prevDay.necessaryAwaySeconds + sessionNecessaryAwaySec,
              unnecessaryAwaySeconds: prevDay.unnecessaryAwaySeconds + sessionUnnecessaryAwaySec,
            },
          },
        };
        setStats(nextStats);
        evaluateAchievements(nextStats, nextSessions, achievements);

        // Notifications
        if (wasCompletedNaturally && settings.notifyOnFocusComplete) {
          sendDesktopNotification(
            'focus-complete',
            'Focus Session Complete',
            `You focused for ${plannedMins} min (${purity}% purity). Time for a restorative break!`
          );
        }
        if (
          settings.notifyOnDailyGoal &&
          prevTodayMinutes < settings.dailyGoalMinutes &&
          newTodayMinutes >= settings.dailyGoalMinutes
        ) {
          sendDesktopNotification(
            'daily-goal',
            'Daily Focus Goal Reached!',
            `You hit ${newTodayMinutes} min today — well done!`,
            60_000
          );
        }
        if (
          settings.notifyOnStreak &&
          nextStreak !== stats.currentStreak &&
          [3, 7, 14, 30, 50, 100].includes(nextStreak)
        ) {
          sendDesktopNotification(
            'streak-milestone',
            `${nextStreak}-Day Focus Streak!`,
            `Incredible consistency. Keep your momentum alive!`,
            60_000
          );
        }
      } else if (mode !== 'work' && wasCompletedNaturally && settings.notifyOnBreakComplete) {
        sendDesktopNotification(
          'break-complete',
          'Break Complete',
          'Ready to return to deep focus?'
        );
      }

      // Pause custom track on break if configured
      if (settings.customTrackAutoPause && audioElRef.current && !audioElRef.current.paused) {
        audioElRef.current.pause();
      }

      // Exit auto-zen / auto-fullscreen when leaving focus
      if (settings.autoZenMode) setZenMode(false);
      if (settings.autoFullscreen) window.kairosDesktop?.setFullscreen(false);

      // Reset per-session counters
      setEmergencyPausesUsed(0);
      setSessionAwayCount(0);
      setSessionNecessaryAwaySec(0);
      setSessionUnnecessaryAwaySec(0);
      sessionStartedAtRef.current = null;

      // Determine next mode
      let nextMode: TimerMode = 'work';
      let nextCycleCount = completedWorkCycleCount;
      if (mode === 'work') {
        nextCycleCount = completedWorkCycleCount + 1;
        setCompletedWorkCycleCount(nextCycleCount);
        nextMode =
          nextCycleCount % Math.max(1, settings.longBreakInterval) === 0
            ? 'longBreak'
            : 'shortBreak';
      } else {
        nextMode = 'work';
      }

      const nextDuration = getDurationForMode(nextMode);
      setModeState(nextMode);
      setTotalTime(nextDuration);
      setTimeLeft(nextDuration);

      const shouldAutoStart =
        (nextMode !== 'work' && settings.autoStartBreaks) ||
        (nextMode === 'work' && settings.autoStartWork);

      if (wasCompletedNaturally && shouldAutoStart) {
        endTimeMsRef.current = Date.now() + nextDuration * 1000;
        sessionStartedAtRef.current = new Date().toISOString();
        setIsRunning(true);
      } else {
        endTimeMsRef.current = null;
        setIsRunning(false);
      }
    },
    [
      totalTime,
      timeLeft,
      settings,
      mode,
      tasks,
      activeTaskId,
      sessionNecessaryAwaySec,
      sessionUnnecessaryAwaySec,
      intention,
      sessionAwayCount,
      sessions,
      stats,
      evaluateAchievements,
      achievements,
      sendDesktopNotification,
      completedWorkCycleCount,
      getDurationForMode,
    ]
  );

  // Non-throttled timestamp-based timer loop
  useEffect(() => {
    if (!isRunning) return;

    if (!endTimeMsRef.current) {
      endTimeMsRef.current = Date.now() + timeLeft * 1000;
    }

    const tick = () => {
      if (!endTimeMsRef.current) return;
      const remaining = Math.max(0, Math.ceil((endTimeMsRef.current - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining <= 0) {
        endTimeMsRef.current = null;
        completeCurrentSession(true);
      }
    };

    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, completeCurrentSession]);

  // Start / Pause / Toggle / Reset / Skip
  const startTimer = useCallback(() => {
    if (isRunning) return;
    if (!sessionStartedAtRef.current) {
      sessionStartedAtRef.current = new Date().toISOString();
    }
    endTimeMsRef.current = Date.now() + timeLeft * 1000;
    setIsRunning(true);

    if (mode === 'work') {
      if (settings.autoZenMode) setZenMode(true);
      if (settings.autoFullscreen) window.kairosDesktop?.setFullscreen(true);
      if (settings.customTrackAutoPlay && activeTrackId && audioElRef.current) {
        audioElRef.current.play().catch(() => {});
      }
    }
  }, [
    isRunning,
    timeLeft,
    mode,
    settings.autoZenMode,
    settings.autoFullscreen,
    settings.customTrackAutoPlay,
    activeTrackId,
  ]);

  const pauseTimer = useCallback(() => {
    if (!isRunning) return;

    // Strict Mode emergency pause check
    if (settings.strictMode && mode === 'work') {
      if (emergencyPausesUsed >= settings.strictMaxEmergencyPauses) {
        showToast('No emergency pauses left in Strict Mode. Type END to stop early.');
        return;
      }
      const nextUsed = emergencyPausesUsed + 1;
      setEmergencyPausesUsed(nextUsed);
      showToast(
        `Emergency pause used (${nextUsed}/${settings.strictMaxEmergencyPauses})`
      );
    }

    if (endTimeMsRef.current) {
      const remaining = Math.max(0, Math.ceil((endTimeMsRef.current - Date.now()) / 1000));
      setTimeLeft(remaining);
    }
    endTimeMsRef.current = null;
    setIsRunning(false);

    if (settings.customTrackAutoPause && audioElRef.current && !audioElRef.current.paused) {
      audioElRef.current.pause();
    }
  }, [
    isRunning,
    settings.strictMode,
    settings.strictMaxEmergencyPauses,
    settings.customTrackAutoPause,
    mode,
    emergencyPausesUsed,
    showToast,
  ]);

  const toggleTimer = useCallback(() => {
    if (isRunning) {
      pauseTimer();
    } else {
      startTimer();
    }
  }, [isRunning, pauseTimer, startTimer]);

  const resetTimer = useCallback(
    (force = false) => {
      if (!force && settings.strictMode && mode === 'work' && (isRunning || timeLeft < totalTime)) {
        setStrictEndModalOpen(true);
        return;
      }
      endTimeMsRef.current = null;
      sessionStartedAtRef.current = null;
      setIsRunning(false);
      const dur = getDurationForMode(mode);
      setTotalTime(dur);
      setTimeLeft(dur);
      setEmergencyPausesUsed(0);
      setSessionAwayCount(0);
      setSessionNecessaryAwaySec(0);
      setSessionUnnecessaryAwaySec(0);
      if (settings.autoZenMode) setZenMode(false);
      if (settings.autoFullscreen) window.kairosDesktop?.setFullscreen(false);
      if (settings.customTrackAutoPause && audioElRef.current && !audioElRef.current.paused) {
        audioElRef.current.pause();
      }
    },
    [
      settings.strictMode,
      settings.autoZenMode,
      settings.autoFullscreen,
      settings.customTrackAutoPause,
      mode,
      isRunning,
      timeLeft,
      totalTime,
      getDurationForMode,
    ]
  );

  const setMode = useCallback(
    (nextMode: TimerMode) => {
      if (isStrictLocked) {
        showToast('Mode switching is locked during Strict Mode.');
        return;
      }
      endTimeMsRef.current = null;
      sessionStartedAtRef.current = null;
      setIsRunning(false);
      setModeState(nextMode);
      const dur = getDurationForMode(nextMode);
      setTotalTime(dur);
      setTimeLeft(dur);
      setEmergencyPausesUsed(0);
      setSessionAwayCount(0);
      setSessionNecessaryAwaySec(0);
      setSessionUnnecessaryAwaySec(0);
    },
    [isStrictLocked, getDurationForMode, showToast]
  );

  const skipSession = useCallback(() => {
    if (isStrictLocked) {
      setStrictEndModalOpen(true);
      return;
    }
    completeCurrentSession(false);
  }, [isStrictLocked, completeCurrentSession]);

  // Honest Focus: Window-leave / focus-loss tracking
  useEffect(() => {
    const handleFocusChange = (isFocused: boolean) => {
      if (mode !== 'work') return;

      if (!isFocused) {
        if (isRunning && !awayStartedAtRef.current) {
          awayStartedAtRef.current = Date.now();
          if (settings.tabLeaveBehavior === 'auto-pause') {
            autoPausedByLeaveRef.current = true;
            if (endTimeMsRef.current) {
              setTimeLeft(Math.max(0, Math.ceil((endTimeMsRef.current - Date.now()) / 1000)));
            }
            endTimeMsRef.current = null;
            setIsRunning(false);
          }
        }
      } else {
        if (awayStartedAtRef.current) {
          const awaySec = Math.round((Date.now() - awayStartedAtRef.current) / 1000);
          awayStartedAtRef.current = null;

          if (autoPausedByLeaveRef.current) {
            autoPausedByLeaveRef.current = false;
            // Resume automatically on return
            endTimeMsRef.current = Date.now() + timeLeft * 1000;
            setIsRunning(true);
          }

          if (awaySec >= 3) {
            setSessionAwayCount((c) => c + 1);
            setPendingAwayPrompt({ durationSeconds: awaySec });
          }
        }
      }
    };

    const onBlur = () => handleFocusChange(false);
    const onFocus = () => handleFocusChange(true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);

    const unsubElectron = window.kairosDesktop?.onWindowFocusChange(handleFocusChange);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      if (unsubElectron) unsubElectron();
    };
  }, [mode, isRunning, settings.tabLeaveBehavior, timeLeft]);

  const resolveAwayPrompt = useCallback(
    (classification: 'necessary' | 'unnecessary') => {
      if (!pendingAwayPrompt) return;
      if (classification === 'necessary') {
        setSessionNecessaryAwaySec((s) => s + pendingAwayPrompt.durationSeconds);
      } else {
        setSessionUnnecessaryAwaySec((s) => s + pendingAwayPrompt.durationSeconds);
      }
      setPendingAwayPrompt(null);
    },
    [pendingAwayPrompt]
  );

  // Electron IPC: Listen to Tray / Global Shortcut / Mini Timer actions
  useEffect(() => {
    const unsub = window.kairosDesktop?.onTimerAction((action) => {
      if (action === 'toggle') toggleTimer();
      else if (action === 'reset') resetTimer(false);
    });
    return () => {
      if (unsub) unsub();
    };
  }, [toggleTimer, resetTimer]);

  // Electron IPC: Broadcast timer state to Main Process (Taskbar, Tray, Mini Timer)
  const progress = totalTime > 0 ? Math.max(0, Math.min(1, (totalTime - timeLeft) / totalTime)) : 0;
  const activeTaskTitle = useMemo(
    () => tasks.find((t) => t.id === activeTaskId)?.title || '',
    [tasks, activeTaskId]
  );

  useEffect(() => {
    window.kairosDesktop?.syncTimerState({
      mode,
      timeLeft,
      totalTime,
      isRunning,
      progress,
      theme: settings.theme,
      colorPalette: settings.colorPalette,
      activeTaskTitle,
      hideSeconds: settings.hideSeconds,
    });
  }, [
    mode,
    timeLeft,
    totalTime,
    isRunning,
    progress,
    settings.theme,
    settings.colorPalette,
    settings.hideSeconds,
    activeTaskTitle,
  ]);

  // Settings updater
  const updateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        // If timer is idle and duration for current mode changed, update timer immediately
        if (!isRunning) {
          if (mode === 'work' && patch.workDuration !== undefined) {
            const dur = Math.max(1, patch.workDuration) * 60;
            setTotalTime(dur);
            setTimeLeft(dur);
          } else if (mode === 'shortBreak' && patch.shortBreakDuration !== undefined) {
            const dur = Math.max(1, patch.shortBreakDuration) * 60;
            setTotalTime(dur);
            setTimeLeft(dur);
          } else if (mode === 'longBreak' && patch.longBreakDuration !== undefined) {
            const dur = Math.max(1, patch.longBreakDuration) * 60;
            setTotalTime(dur);
            setTimeLeft(dur);
          }
        }
        return next;
      });
    },
    [isRunning, mode]
  );

  const applyPreset = useCallback(
    (presetId: string) => {
      if (isStrictLocked) {
        showToast('Presets are locked during Strict Mode.');
        return;
      }
      const preset = TIMER_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      updateSettings({
        workDuration: preset.work,
        shortBreakDuration: preset.shortBreak,
        longBreakDuration: preset.longBreak,
      });
      if (!isRunning) {
        const dur =
          mode === 'work'
            ? preset.work * 60
            : mode === 'shortBreak'
            ? preset.shortBreak * 60
            : preset.longBreak * 60;
        setTotalTime(dur);
        setTimeLeft(dur);
      }
      showToast(`Preset ${preset.label} applied`);
    },
    [isStrictLocked, updateSettings, isRunning, mode, showToast]
  );

  // Task CRUD
  const addTask = useCallback((title: string, estimatedPomodoros = 1) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const item: TaskItem = {
      id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: trimmed,
      completed: false,
      createdAt: new Date().toISOString(),
      completedAt: null,
      estimatedPomodoros,
      completedPomodoros: 0,
    };
    setTasks((prev) => [item, ...prev]);
    setActiveTaskId((curr) => curr || item.id);
  }, []);

  const editTask = useCallback((id: string, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, title: trimmed } : t)));
  }, []);

  const deleteTask = useCallback((id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
    setActiveTaskId((curr) => (curr === id ? null : curr));
  }, []);

  const toggleTaskComplete = useCallback((id: string) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const nextCompleted = !t.completed;
        return {
          ...t,
          completed: nextCompleted,
          completedAt: nextCompleted ? new Date().toISOString() : null,
        };
      })
    );
  }, []);

  // Ambient & Chime controls
  const selectAmbientSound = useCallback(
    (sound: AmbientSoundId | null) => {
      const next = settings.activeAmbientSound === sound ? null : sound;
      updateSettings({ activeAmbientSound: next });
      audioEngine.playAmbient(next, settings.ambientVolume);
    },
    [settings.activeAmbientSound, settings.ambientVolume, updateSettings]
  );

  const previewChime = useCallback(
    (chimeId?: UserSettings['selectedChime']) => {
      audioEngine.playChime(chimeId || settings.selectedChime, settings.chimeVolume);
    },
    [settings.selectedChime, settings.chimeVolume]
  );

  // Custom Track actions
  const importCustomTrack = useCallback(
    async (file: File) => {
      const meta = await saveCustomTrack(file);
      setCustomTracks((prev) => [meta, ...prev]);
      showToast(`Imported "${meta.name}"`);
    },
    [showToast]
  );

  const selectCustomTrack = useCallback(async (id: string) => {
    const blob = await getCustomTrackBlob(id);
    if (!blob || !audioElRef.current) return;
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
    }
    const url = URL.createObjectURL(blob);
    activeObjectUrlRef.current = url;
    audioElRef.current.src = url;
    audioElRef.current.currentTime = 0;
    setActiveTrackId(id);
    setTrackCurrentTime(0);
    await audioElRef.current.play().catch(() => {});
  }, []);

  const removeCustomTrack = useCallback(
    async (id: string) => {
      await deleteCustomTrack(id);
      setCustomTracks((prev) => prev.filter((t) => t.id !== id));
      if (activeTrackId === id && audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current.src = '';
        setActiveTrackId(null);
        setTrackPlaying(false);
        setTrackCurrentTime(0);
        setTrackDuration(0);
      }
    },
    [activeTrackId]
  );

  const toggleCustomTrackPlay = useCallback(() => {
    const audio = audioElRef.current;
    if (!audio || !activeTrackId) return;
    if (audio.paused) {
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [activeTrackId]);

  const seekCustomTrack = useCallback((seconds: number) => {
    const audio = audioElRef.current;
    if (!audio) return;
    audio.currentTime = Math.max(0, Math.min(seconds, audio.duration || 0));
    setTrackCurrentTime(audio.currentTime);
  }, []);

  const value: AppContextValue = {
    activeTab,
    setActiveTab,
    zenMode,
    setZenMode,
    settingsOpen,
    setSettingsOpen,
    authModalOpen,
    setAuthModalOpen,
    strictEndModalOpen,
    setStrictEndModalOpen,
    pendingAwayPrompt,
    resolveAwayPrompt,
    toastMessage,
    showToast,
    clerkUserId,
    syncStatus,
    settings,
    updateSettings,
    applyPreset,
    stats,
    tasks,
    activeTaskId,
    setActiveTaskId,
    addTask,
    editTask,
    deleteTask,
    toggleTaskComplete,
    sessions,
    achievements,
    mode,
    setMode,
    timeLeft,
    totalTime,
    isRunning,
    progress,
    completedWorkCycleCount,
    intention,
    setIntention,
    startTimer,
    pauseTimer,
    toggleTimer,
    resetTimer,
    skipSession,
    isStrictLocked,
    emergencyPausesUsed,
    emergencyPausesRemaining,
    sessionAwayCount,
    sessionNecessaryAwaySec,
    sessionUnnecessaryAwaySec,
    liveFocusPurity,
    selectAmbientSound,
    previewChime,
    customTracks,
    activeTrackId,
    trackPlaying,
    trackCurrentTime,
    trackDuration,
    importCustomTrack,
    removeCustomTrack,
    selectCustomTrack,
    toggleCustomTrackPlay,
    seekCustomTrack,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
