"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Show, SignInButton, SignUpButton, UserButton, useUser } from "@clerk/nextjs";
import {
  doc,
  getDoc,
  setDoc,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import TreeVisualizer, { TREE_TYPES } from "../lib/TreeVisualizer";
import {
  notifyExtension,
  addExtensionListener,
  getCurrentSessionId,
  isExtensionInstalled,
  requestExtension,
  pingExtension,
  EXTENSION_INSTALLED_TYPE,
  EXTENSION_ACTIVE_TAB_TYPE,
} from "../lib/kairosflow-extension-bridge";
import {
  SESSION_STORAGE_KEY,
  createSessionId,
  createSessionRecord,
  normalizeSessionRecord,
  readStoredSessions,
  sortSessionsDescending,
  upsertSession,
  writeStoredSessions,
  mergeSessionHistories,
} from "../lib/sessionData";
import {
  ACHIEVEMENTS_STORAGE_KEY,
  GOAL_CELEBRATION_STORAGE_KEY,
} from "../lib/goalTracker";
import { formatMinutesAxis, formatMinutesShort, formatMinutesLong } from "../lib/focusFormatting";
import { formatDurationSeconds, formatDurationMinutes } from "../lib/durationFormat";
import { getElapsedDaysInSaturdayFridayWeek } from "../lib/analytics";
import {
  createAwayEventId,
  calculateHonestStats,
  summarizeSessionDistractions,
} from "../lib/distraction";
import { publishSessionState } from "../lib/sessionState";
import {
  resolveInitialSessionIntention,
  resolveStartSessionIntention,
} from "../lib/sessionIntention";
import {
  createNotificationPayload,
  getNotificationPermission,
  getNotificationSettings,
  isNotificationSupported,
  markNotificationShown,
  requestNotificationPermission,
  shouldNotifyForKey,
  showAppNotification,
} from "../lib/notifications";
import {
  SOUND_PRESETS,
  CHIME_PRESETS,
  playAmbientSound,
  stopAmbientSound,
  setAmbientVolume,
  getActiveSoundId,
  isAmbientPlaying,
  playNotificationChime,
  downloadSoundFile,
  downloadChimeFile,
  saveCustomAudioFile,
  getAllCustomAudioFiles,
  deleteCustomAudioFile,
  ensurePersistentStorage,
  playCustomAudio,
  pauseCustomAudio,
  seekCustomAudio,
  setCustomAudioLoop,
  stopCustomAudio
} from "../lib/soundEngine";

// --- Global Settings & Defaults ---
const DEFAULT_SETTINGS = {
  workDuration: 25,   // minutes
  shortDuration: 5,   // minutes
  longDuration: 15,   // minutes
  autoStartBreaks: false,
  autoStartWork: false,
  enableSound: true,
  theme: "dark",
  musicAutoPlay: false,
  musicAutoPause: true,
  musicVolume: 50,
  musicVideoShown: false,
  musicActiveTrack: { type: "video", id: "mPZkdNFkNps", title: "Rain Study" },
  selectedTreeType: "oak",
  notificationChime: "bell",
  notificationsEnabled: true,
  notifyOnFocusComplete: true,
  notifyOnBreakComplete: true,
  notifyOnDailyGoal: true,
  notifyOnStreakMilestone: true,
  notificationCooldownMs: 300000,
  audioMode: "ambient",
  offlineSoundId: "rain",
  // Phase 2 distraction control (all backward compatible: old saved
  // settings simply take these defaults).
  strictMode: false,
  strictEmergencyPauses: 2,
  tabLeaveBehavior: "auto-pause", // "auto-pause" (default) | "keep-running"
  // Ultra-Minimal Zen Studio preferences
  autoZenMode: true,
  hideSeconds: false,
  autoFullscreen: true,
  preventSleep: true,
  colorPalette: "amber"
};

const COLOR_PALETTES = [
  { id: "amber", name: "Warm Amber (Default)", darkBg: "#121210", darkAccent: "#c9a26b", lightBg: "#f6f3ec", lightAccent: "#52735b" },
  { id: "sage", name: "Forest Sage", darkBg: "#101512", darkAccent: "#7ba888", lightBg: "#f3f6f2", lightAccent: "#3f6b4e" },
  { id: "nordic", name: "Nordic Blue", darkBg: "#0f131a", darkAccent: "#6c98d9", lightBg: "#f4f6f9", lightAccent: "#2e5b9a" },
  { id: "lavender", name: "Soft Lavender", darkBg: "#141218", darkAccent: "#a794d4", lightBg: "#f6f4fa", lightAccent: "#624e96" },
  { id: "espresso", name: "Espresso", darkBg: "#171311", darkAccent: "#d48a6a", lightBg: "#f6efe7", lightAccent: "#a8583b" },
  { id: "mono", name: "Monochrome Ink", darkBg: "#111111", darkAccent: "#e6e6e2", lightBg: "#f4f3ee", lightAccent: "#191918" }
];

const PRESETS = [
  { type: "video", id: "mPZkdNFkNps", title: "Rain Study", icon: "🌧️" },
  { type: "video", id: "qQzf-xzZO7M", title: "Exam Study", icon: "📚" },
  { type: "video", id: "r6IURwLzTX4", title: "Meditation", icon: "🧘" },
  { type: "video", id: "BVePFk1GE4k", title: "Deep Meditation", icon: "✨" }
];

const TIMER_PRESETS = [
  { work: 5, short: 1, long: 5, workLabel: "5 min", shortLabel: "1 min", longLabel: "5 min" },
  { work: 25, short: 5, long: 15, workLabel: "25 min", shortLabel: "5 min", longLabel: "15–30 min" },
  { work: 30, short: 5, long: 15, workLabel: "30 min", shortLabel: "5 min", longLabel: "15–20 min" },
  { work: 40, short: 10, long: 20, workLabel: "40 min", shortLabel: "10 min", longLabel: "20–25 min" },
  { work: 50, short: 10, long: 20, workLabel: "50 min", shortLabel: "10 min", longLabel: "20–30 min" },
  { work: 60, short: 10, long: 25, workLabel: "60 min", shortLabel: "10–15 min", longLabel: "25–30 min" },
  { work: 75, short: 15, long: 25, workLabel: "75 min", shortLabel: "15 min", longLabel: "25–30 min" },
  { work: 90, short: 15, long: 30, workLabel: "90 min", shortLabel: "15–20 min", longLabel: "30 min" },
  { work: 120, short: 20, long: 30, workLabel: "120 min", shortLabel: "20 min", longLabel: "30–45 min" },
  { work: 180, short: 30, long: 45, workLabel: "180 min", shortLabel: "30 min", longLabel: "45–60 min" }
];

// YouTube IFrame player state codes -> the single UI state used everywhere.
const YOUTUBE_STATE_MAP = {
  "-1": "ready", // unstarted
  0: "ended",
  1: "playing",
  2: "paused",
  3: "buffering",
  5: "ready", // video cued
};

const cleanExpiredTasks = (tasksList) => {
  if (!tasksList || !Array.isArray(tasksList)) return { cleaned: [], modified: false };
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let modified = false;
  const cleaned = [];

  for (const task of tasksList) {
    if (task.completed) {
      if (!task.completedAt) {
        cleaned.push({
          ...task,
          completedAt: now.toISOString()
        });
        modified = true;
      } else {
        const completedAtTime = new Date(task.completedAt);
        const isBeforeTodayMidnight = completedAtTime < todayMidnight;
        const isOlderThan24Hours = (now - completedAtTime) >= 24 * 60 * 60 * 1000;
        
        if (isBeforeTodayMidnight || isOlderThan24Hours) {
          modified = true;
        } else {
          cleaned.push(task);
        }
      }
    } else {
      cleaned.push(task);
    }
  }

  return { cleaned, modified };
};

const TIMER_STORAGE_KEY = "Pomodoro_timerState";
const CUSTOM_TRACK_STORAGE_KEY = "Pomodoro_activeCustomTrackId";
const INTENTION_STORAGE_KEY = "Pomodoro_sessionIntention";
const OPEN_AWAY_STORAGE_KEY = "Pomodoro_openAway";
const PENDING_AWAY_STORAGE_KEY = "Pomodoro_pendingAway";

const readStoredJson = (key) => {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
};

const writeStoredJson = (key, value) => {
  if (typeof window === "undefined") return;
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {}
};
const TIMER_MODES = ["work", "short", "long"];
const TIMER_STATUSES = ["idle", "running", "paused"];

const readPersistedTimerState = () => {
  if (typeof window === "undefined") return null;

  try {
    const saved = localStorage.getItem(TIMER_STORAGE_KEY);
    if (!saved) return null;

    const parsed = JSON.parse(saved);
    if (!parsed || !TIMER_MODES.includes(parsed.timerMode) || !TIMER_STATUSES.includes(parsed.timerStatus)) {
      return null;
    }

    const parsedTimeLeft = Number(parsed.timeLeft);
    const parsedTotalSeconds = Number(parsed.totalSeconds);
    if (!Number.isFinite(parsedTimeLeft) || !Number.isFinite(parsedTotalSeconds)) {
      return null;
    }

    const parsedEndTime = Number(parsed.endTime);
    const endTime = Number.isFinite(parsedEndTime) && parsedEndTime > 0 ? parsedEndTime : null;
    const parsedLastTickAt = Number(parsed.lastTickAt);
    const lastTickAt = Number.isFinite(parsedLastTickAt) && parsedLastTickAt > 0 ? parsedLastTickAt : null;
    const sessionId = typeof parsed.sessionId === "string" && parsed.sessionId.trim()
      ? parsed.sessionId.trim()
      : null;
    const sessionStartedAt = typeof parsed.sessionStartedAt === "string" && !Number.isNaN(new Date(parsed.sessionStartedAt).getTime())
      ? new Date(parsed.sessionStartedAt).toISOString()
      : null;
    const parsedSessionFocusedSeconds = Number(parsed.sessionFocusedSeconds);
    const sessionFocusedSeconds = Number.isFinite(parsedSessionFocusedSeconds) && parsedSessionFocusedSeconds >= 0
      ? parsedSessionFocusedSeconds
      : 0;
    const timeLeft = parsed.timerStatus === "running" && endTime
      ? Math.max(0, Math.ceil((endTime - Date.now()) / 1000))
      : Math.max(0, Math.floor(parsedTimeLeft));

    // A running timer without a deadline cannot be resumed safely. Treat it
    // as stale instead of inventing a new end time after a reload.
    if (parsed.timerStatus === "running" && !endTime) return null;

    // Phase 2 fields are optional: states saved before they existed load
    // with defaults (a paused timer saved by the old build stays paused).
    const textOrNull = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
    const nonNegativeInt = (v, fallback) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
    };

    return {
      timerMode: parsed.timerMode,
      timerStatus: parsed.timerStatus,
      timeLeft,
      totalSeconds: Math.max(1, Math.floor(parsedTotalSeconds)),
      endTime,
      lastTickAt,
      sessionId,
      sessionStartedAt,
      sessionFocusedSeconds,
      subject: textOrNull(parsed.subject),
      chapter: textOrNull(parsed.chapter),
      intentionTaskId: textOrNull(parsed.intentionTaskId || parsed.taskId),
      plannedDurationMinutes: Number.isFinite(Number(parsed.plannedDurationMinutes)) && Number(parsed.plannedDurationMinutes) >= 0
        ? Number(parsed.plannedDurationMinutes)
        : null,
      strictMode: parsed.strictMode === true,
      allowTabLeave: parsed.allowTabLeave === true,
      emergencyPausesTotal: nonNegativeInt(parsed.emergencyPausesTotal, 2),
      emergencyPausesUsed: nonNegativeInt(parsed.emergencyPausesUsed, 0),
      awayEvents: Array.isArray(parsed.awayEvents) ? parsed.awayEvents : [],
      emergencyPauses: Array.isArray(parsed.emergencyPauses) ? parsed.emergencyPauses : []
    };
  } catch (error) {
    console.warn("Failed to restore timer state:", error);
    return null;
  }
};

const writePersistedTimerState = (timerState) => {
  if (typeof window === "undefined") return;

  try {
    localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify({
      ...timerState,
      savedAt: Date.now()
    }));
  } catch (error) {
    console.warn("Failed to persist timer state:", error);
  }
};

const clearPersistedTimerState = () => {
  if (typeof window === "undefined") return;

  try {
    localStorage.removeItem(TIMER_STORAGE_KEY);
  } catch (error) {}
};

export default function Home() {
  const { isLoaded, isSignedIn, user } = useUser();
  const router = useRouter();

  // --- Persistent Storage State ---
  const [mounted, setMounted] = useState(false);
  const [settings, setSettings] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("Pomodoro_settings");
      if (saved) {
        try {
          return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
        } catch (e) {}
      }
    }
    return DEFAULT_SETTINGS;
  });
  const persistedTimerStateRef = useRef(null);
  if (persistedTimerStateRef.current === null) {
    persistedTimerStateRef.current = readPersistedTimerState();
  }
  const persistedTimerState = persistedTimerStateRef.current;
  const [stats, setStats] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("Pomodoro_stats");
      if (saved) {
        try {
          return JSON.parse(saved);
        } catch (e) {}
      }
    }
    return {};
  });
  const [sessionHistory, setSessionHistory] = useState(() => readStoredSessions());

  // --- Timer State ---
  const [timerMode, setTimerMode] = useState(() => persistedTimerState?.timerMode || "work"); // 'work', 'short', 'long'
  const [timerStatus, setTimerStatus] = useState(() => persistedTimerState?.timerStatus || "idle"); // 'idle', 'running', 'paused'
  const [timeLeft, setTimeLeft] = useState(() => {
    if (persistedTimerState) return persistedTimerState.timeLeft;
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("Pomodoro_settings");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          const workDuration = parsed.workDuration !== undefined ? parsed.workDuration : DEFAULT_SETTINGS.workDuration;
          return workDuration * 60;
        } catch (e) {}
      }
    }
    return DEFAULT_SETTINGS.workDuration * 60;
  });
  const [totalSeconds, setTotalSeconds] = useState(() => {
    if (persistedTimerState) return persistedTimerState.totalSeconds;
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("Pomodoro_settings");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          const workDuration = parsed.workDuration !== undefined ? parsed.workDuration : DEFAULT_SETTINGS.workDuration;
          return workDuration * 60;
        } catch (e) {}
      }
    }
    return DEFAULT_SETTINGS.workDuration * 60;
  });

  // --- YouTube Music State ---
  const [ytApiReady, setYtApiReady] = useState(() => {
    return typeof window !== "undefined" && !!(window.YT && window.YT.Player);
  });
  // Single source of truth for the player: loading / playing / paused /
  // buffering can never be shown at the same time. `isPlaying` and the
  // status label below are derived from this, never set independently.
  const [ytPlayerState, setYtPlayerState] = useState("loading"); // loading|ready|playing|paused|buffering|ended|error
  const isPlaying = ytPlayerState === "playing";
  const trackStatus = {
    loading: "Loading...",
    ready: "Ready",
    playing: "Playing",
    paused: "Paused",
    buffering: "Buffering...",
    ended: "Ended",
    error: "Error",
  }[ytPlayerState] || "Ready";
  const [volume, setVolume] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("Pomodoro_settings");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          return parsed.musicVolume !== undefined ? parsed.musicVolume : DEFAULT_SETTINGS.musicVolume;
        } catch (e) {}
      }
    }
    return DEFAULT_SETTINGS.musicVolume;
  });
  const [isMuted, setIsMuted] = useState(false);
  const [videoShown, setVideoShown] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("Pomodoro_settings");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          return parsed.musicVideoShown !== undefined ? parsed.musicVideoShown : DEFAULT_SETTINGS.musicVideoShown;
        } catch (e) {}
      }
    }
    return DEFAULT_SETTINGS.musicVideoShown;
  });
  const [activeTrack, setActiveTrack] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("Pomodoro_settings");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          return parsed.musicActiveTrack !== undefined ? parsed.musicActiveTrack : DEFAULT_SETTINGS.musicActiveTrack;
        } catch (e) {}
      }
    }
    return DEFAULT_SETTINGS.musicActiveTrack;
  });
  const [customUrl, setCustomUrl] = useState("");

  // --- Offline & Sound Engine State ---
  const [isOnline, setIsOnline] = useState(() => {
    return typeof navigator !== "undefined" ? navigator.onLine : true;
  });
  const [audioModeTab, setAudioModeTab] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("Pomodoro_settings");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (parsed.audioMode) return parsed.audioMode;
        } catch (e) {}
      }
    }
    return DEFAULT_SETTINGS.audioMode;
  });
  const [activeOfflineSound, setActiveOfflineSound] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("Pomodoro_settings");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (parsed.offlineSoundId && SOUND_PRESETS.some(s => s.id === parsed.offlineSoundId)) return parsed.offlineSoundId;
        } catch (e) {}
      }
    }
    return DEFAULT_SETTINGS.offlineSoundId;
  });
  const [isOfflineSoundPlaying, setIsOfflineSoundPlaying] = useState(false);
  const [downloadingSoundId, setDownloadingSoundId] = useState(null);
  const [customAudioTracks, setCustomAudioTracks] = useState([]);
  const [activeCustomTrackId, setActiveCustomTrackId] = useState(null);
  const [isCustomAudioPlaying, setIsCustomAudioPlaying] = useState(false);
  const [customAudioProgress, setCustomAudioProgress] = useState({ currentTime: 0, duration: 0 });
  const [customAudioLoop, setCustomAudioLoopState] = useState(true);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  // --- UI Elements State ---
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  const [activeRightTab, setActiveRightTab] = useState("tasks"); // 'stats' or 'tasks'
  const [activeDrawer, setActiveDrawer] = useState(null); // null | 'tasks' | 'stats' | 'audio'
  const [intentionEditorOpen, setIntentionEditorOpen] = useState(false);
  const [hoveredStatsBar, setHoveredStatsBar] = useState(null);
  const [notificationPermission, setNotificationPermission] = useState(() => getNotificationPermission());
  const [notificationSupported, setNotificationSupported] = useState(() => isNotificationSupported());
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  // Notification choices mirrored for controlled inputs. Browser permission
  // (not these stored choices) decides whether the checkboxes are usable.
  const [notifPrefs, setNotifPrefs] = useState(() => ({
    enabled: settings.notificationsEnabled !== false,
    focusComplete: settings.notifyOnFocusComplete !== false,
    breakComplete: settings.notifyOnBreakComplete !== false,
  }));
  const [pendingDiscard, setPendingDiscard] = useState(null); // { kind: 'switch'|'reset'|'skip', mode? }
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [strictFullscreenWarning, setStrictFullscreenWarning] = useState(false);

  // --- Phase 2: session intention, strict mode, tab-leave handling ---
  const [sessionIntention, setSessionIntention] = useState(() => (
    resolveInitialSessionIntention(readStoredJson(INTENTION_STORAGE_KEY), persistedTimerState)
  ));
  const [strictSession, setStrictSession] = useState(() => ({
    strictMode: persistedTimerState?.strictMode === true,
    emergencyTotal: persistedTimerState?.emergencyPausesTotal ?? 2,
    emergencyUsed: persistedTimerState?.emergencyPausesUsed ?? 0,
  }));
  const [strictEndRequest, setStrictEndRequest] = useState(null); // { kind, mode? }
  const [strictEndText, setStrictEndText] = useState("");
  const [emergencyPauseOpen, setEmergencyPauseOpen] = useState(false);
  const [emergencyReason, setEmergencyReason] = useState("");
  const [awayDialog, setAwayDialog] = useState(null); // pending away event awaiting a reason
  const [awayReason, setAwayReason] = useState("");
  const [awayNote, setAwayNote] = useState("");
  const [completedSummary, setCompletedSummary] = useState(null);
  const [extensionConnected, setExtensionConnected] = useState(false);
  const [extensionWhitelist, setExtensionWhitelist] = useState([]);
  const [newWhitelistDomain, setNewWhitelistDomain] = useState("");
  const [whitelistError, setWhitelistError] = useState("");
  const [allowedSiteNow, setAllowedSiteNow] = useState(null);

  // --- Task Manager State ---
  const [tasks, setTasks] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("Pomodoro_tasks");
      if (saved) {
        try {
          return JSON.parse(saved);
        } catch (e) {}
      }
    }
    return [];
  });
  const [activeTaskId, setActiveTaskId] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("Pomodoro_activeTaskId") || null;
    }
    return null;
  });
  const [taskTitleInput, setTaskTitleInput] = useState("");
  const [taskEstInput, setTaskEstInput] = useState(1);
  const [taskCatInput, setTaskCatInput] = useState("Work");
  const [taskNotesInput, setTaskNotesInput] = useState("");
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [isTaskFormOpen, setIsTaskFormOpen] = useState(false);

  // --- Manual Log State ---
  const [logDate, setLogDate] = useState(() => {
    if (typeof window !== "undefined") {
      const today = new Date();
      const year = today.getFullYear();
      const month = String(today.getMonth() + 1).padStart(2, "0");
      const day = String(today.getDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    }
    return "";
  });
  const [logMinutes, setLogMinutes] = useState("");
  const [logTopic, setLogTopic] = useState("");
  const [logCategory, setLogCategory] = useState("Study");

  // --- Refs ---
  const timerIntervalRef = useRef(null);
  const playerRef = useRef(null);
  const audioCtxRef = useRef(null);
  const pendingPlayRef = useRef(false);

  // --- Clerk Syncing & Lifecycle Refs ---
  const initialSyncRef = useRef(false);
  const syncTimeoutRef = useRef(null);
  const pendingSettingsRef = useRef(null);
  const pendingStatsRef = useRef(null);
  const pendingTasksRef = useRef(null);
  const pendingSessionsRef = useRef(null);
  const pendingAchievementsRef = useRef(null);
  const previouslyUnlockedIdsRef = useRef(null);
  const pendingActiveTaskIdRef = useRef(undefined);
  const sessionHistoryRef = useRef(sessionHistory);

  // --- Focus Tracking Refs ---
  const secondsFocusedRef = useRef(0);
  const addStudyMinutesRef = useRef(null);
  const timerDeadlineRef = useRef(persistedTimerState?.endTime || null);
  const timerLastTickAtRef = useRef(persistedTimerState?.lastTickAt || Date.now());
  const restoredFocusSession = sessionHistory.find((session) => (
    session.id === persistedTimerState?.sessionId
  )) || null;
  const focusSessionRef = useRef(restoredFocusSession || (
    persistedTimerState?.sessionId
      ? createSessionRecord({
          id: persistedTimerState.sessionId,
          startedAt: persistedTimerState.sessionStartedAt || new Date().toISOString(),
          focusedSeconds: persistedTimerState.sessionFocusedSeconds || 0,
          durationMinutes: 0,
          status: persistedTimerState.timerStatus === "paused" ? "paused" : "running",
          source: "timer",
          subject: persistedTimerState.subject,
          chapter: persistedTimerState.chapter,
          plannedDurationMinutes: persistedTimerState.plannedDurationMinutes,
          strictMode: persistedTimerState.strictMode === true,
          allowTabLeave: persistedTimerState.allowTabLeave === true,
          emergencyPausesUsed: persistedTimerState.emergencyPausesUsed || 0,
          emergencyPauses: persistedTimerState.emergencyPauses || [],
          awayEvents: persistedTimerState.awayEvents || []
        })
      : null
  ));
  const settingsRef = useRef(settings);
  const strictSessionRef = useRef(strictSession);
  const sessionIntentionRef = useRef(sessionIntention);
  const openAwayRef = useRef(readStoredJson(OPEN_AWAY_STORAGE_KEY));
  const pendingAwayRef = useRef(readStoredJson(PENDING_AWAY_STORAGE_KEY));
  const awayCheckTimeoutRef = useRef(null);
  const awayCheckSeqRef = useRef(0);
  const extensionConnectedRef = useRef(false);

  const clearPendingAwayCheck = () => {
    awayCheckSeqRef.current += 1;
    if (awayCheckTimeoutRef.current !== null) {
      clearTimeout(awayCheckTimeoutRef.current);
      awayCheckTimeoutRef.current = null;
    }
  };
  const focusSessionSecondsRef = useRef(
    restoredFocusSession?.focusedSeconds || persistedTimerState?.sessionFocusedSeconds || 0
  );
  const timerStateRef = useRef({
    timerMode,
    timerStatus,
    timeLeft,
    totalSeconds,
    endTime: persistedTimerState?.endTime || null,
    lastTickAt: persistedTimerState?.lastTickAt || Date.now(),
    sessionId: persistedTimerState?.sessionId || null,
    sessionStartedAt: persistedTimerState?.sessionStartedAt || null,
    sessionFocusedSeconds: persistedTimerState?.sessionFocusedSeconds || 0,
    subject: persistedTimerState?.subject || null,
    chapter: persistedTimerState?.chapter || null,
    intentionTaskId: persistedTimerState?.intentionTaskId || null,
    plannedDurationMinutes: persistedTimerState?.plannedDurationMinutes ?? null,
    strictMode: persistedTimerState?.strictMode === true,
    allowTabLeave: persistedTimerState?.allowTabLeave === true,
    emergencyPausesTotal: persistedTimerState?.emergencyPausesTotal ?? 2,
    emergencyPausesUsed: persistedTimerState?.emergencyPausesUsed || 0,
    awayEvents: persistedTimerState?.awayEvents || [],
    emergencyPauses: persistedTimerState?.emergencyPauses || []
  });

  const persistCurrentTimerState = (overrides = {}) => {
    const current = timerStateRef.current || {};
    const hasOverride = (key) => Object.prototype.hasOwnProperty.call(overrides, key);
    const pick = (key, fallback) => (hasOverride(key) ? overrides[key] : (current[key] !== undefined ? current[key] : fallback));
    const nextState = {
      timerMode: hasOverride("timerMode") ? overrides.timerMode : current.timerMode,
      timerStatus: hasOverride("timerStatus") ? overrides.timerStatus : current.timerStatus,
      timeLeft: hasOverride("timeLeft") ? overrides.timeLeft : current.timeLeft,
      totalSeconds: hasOverride("totalSeconds") ? overrides.totalSeconds : current.totalSeconds,
      endTime: hasOverride("endTime") ? overrides.endTime : timerDeadlineRef.current,
      lastTickAt: hasOverride("lastTickAt") ? overrides.lastTickAt : timerLastTickAtRef.current,
      sessionId: hasOverride("sessionId") ? overrides.sessionId : current.sessionId,
      sessionStartedAt: hasOverride("sessionStartedAt") ? overrides.sessionStartedAt : current.sessionStartedAt,
      sessionFocusedSeconds: hasOverride("sessionFocusedSeconds") ? overrides.sessionFocusedSeconds : current.sessionFocusedSeconds,
      subject: pick("subject", null),
      chapter: pick("chapter", null),
      intentionTaskId: pick("intentionTaskId", null),
      plannedDurationMinutes: pick("plannedDurationMinutes", null),
      strictMode: pick("strictMode", false),
      allowTabLeave: pick("allowTabLeave", false),
      emergencyPausesTotal: pick("emergencyPausesTotal", 2),
      emergencyPausesUsed: pick("emergencyPausesUsed", 0),
      awayEvents: pick("awayEvents", []),
      emergencyPauses: pick("emergencyPauses", [])
    };

    timerStateRef.current = nextState;
    writePersistedTimerState(nextState);
  };

  const advanceTimerClock = () => {
    const current = timerStateRef.current;
    if (!current || current.timerStatus !== "running") return;

    const now = Date.now();
    const previousTickAt = timerLastTickAtRef.current || now;
    const rawElapsedSeconds = Math.max(0, Math.floor((now - previousTickAt) / 1000));
    const elapsedSeconds = Math.min(rawElapsedSeconds, Math.max(0, current.timeLeft));
    // Only move the accounting clock by the whole seconds that were credited.
    // Resetting it to `now` discarded sub-second time on every tick, so normal
    // timer jitter could prevent a full minute from ever being recorded.
    timerLastTickAtRef.current = previousTickAt + elapsedSeconds * 1000;

    // While a tab-leave is open in "keep running but log away time" mode the
    // deadline still moves, but those seconds never credit as focus time.
    if (current.timerMode === "work" && elapsedSeconds > 0 && !openAwayRef.current) {
      secondsFocusedRef.current += elapsedSeconds;
      focusSessionSecondsRef.current += elapsedSeconds;

      const completedMinutes = Math.floor(secondsFocusedRef.current / 60);
      if (completedMinutes > 0) {
        secondsFocusedRef.current -= completedMinutes * 60;
        if (addStudyMinutesRef.current) {
          // Timer-earned minutes should not create a new session/tree. A
          // completed session adds its session count in timerCompleted().
          addStudyMinutesRef.current(completedMinutes, null, false, false, false);
        }
        if (focusSessionRef.current) {
          const updatedSessions = upsertSession(sessionHistoryRef.current, {
            ...focusSessionRef.current,
            focusedSeconds: focusSessionSecondsRef.current,
            durationMinutes: Math.round(focusSessionSecondsRef.current / 60)
          });
          sessionHistoryRef.current = updatedSessions;
          writeStoredSessions(updatedSessions);
        }
      }

      if (focusSessionRef.current) {
        focusSessionRef.current = {
          ...focusSessionRef.current,
          focusedSeconds: focusSessionSecondsRef.current,
          durationMinutes: Math.round(focusSessionSecondsRef.current / 60)
        };
      }

      try {
        localStorage.setItem("Pomodoro_secondsFocused", secondsFocusedRef.current.toString());
      } catch (e) {}
    }

    const endTime = timerDeadlineRef.current || (now + Math.max(0, current.timeLeft) * 1000);
    const nextTimeLeft = Math.max(0, Math.ceil((endTime - now) / 1000));
    const nextState = {
      ...current,
      timeLeft: nextTimeLeft,
      endTime,
      lastTickAt: timerLastTickAtRef.current,
      sessionId: focusSessionRef.current?.id || current.sessionId || null,
      sessionStartedAt: focusSessionRef.current?.startedAt || current.sessionStartedAt || null,
      sessionFocusedSeconds: focusSessionSecondsRef.current
    };

    timerStateRef.current = nextState;
    setTimeLeft(nextTimeLeft);
    writePersistedTimerState(nextState);
  };

  useEffect(() => {
    timerStateRef.current = {
      ...timerStateRef.current,
      timerMode,
      timerStatus,
      timeLeft,
      totalSeconds,
      endTime: timerDeadlineRef.current,
      lastTickAt: timerLastTickAtRef.current
    };
  }, [timerMode, timerStatus, timeLeft, totalSeconds]);

  // Latest-value mirrors for event handlers/effects with no dependency array.
  useEffect(() => {
    settingsRef.current = settings;
    strictSessionRef.current = strictSession;
    sessionIntentionRef.current = sessionIntention;
  });

  // Keep addStudyMinutesRef up to date with the latest closure of addStudyMinutes
  useEffect(() => {
    addStudyMinutesRef.current = addStudyMinutes;
  });

  // Load initial accumulated seconds from localStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("Pomodoro_secondsFocused");
      if (saved) {
        secondsFocusedRef.current = parseInt(saved, 10) || 0;
      }
    }
  }, []);

  // --- Network Online/Offline Listeners & Offline Storage ---
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleOnlineStatus = () => {
      setIsOnline(true);
      showToast("🟢 Back online! Cloud sync active.");
      if (isSignedIn && user) {
        queueFirebaseSync(settings, stats, tasks, activeTaskId);
      }
    };

    const handleOfflineStatus = () => {
      setIsOnline(false);
      showToast("⚡ Offline Mode: All sessions and sounds work locally!");
    };

    window.addEventListener("online", handleOnlineStatus);
    window.addEventListener("offline", handleOfflineStatus);

    // Load custom uploaded audio tracks from IndexedDB (request persistent
    // storage first so the browser does not evict the audio blobs), and
    // restore the last selected track so it survives reloads.
    ensurePersistentStorage();
    getAllCustomAudioFiles()
      .then((items) => {
        if (Array.isArray(items)) {
          setCustomAudioTracks(items);
          try {
            const savedActiveId = localStorage.getItem(CUSTOM_TRACK_STORAGE_KEY);
            if (savedActiveId && items.some((t) => t.id === savedActiveId)) {
              setActiveCustomTrackId(savedActiveId);
            }
          } catch (e) {}
        }
      })
      .catch((e) => console.warn("Failed to load custom audio:", e));

    return () => {
      window.removeEventListener("online", handleOnlineStatus);
      window.removeEventListener("offline", handleOfflineStatus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn, user, settings, stats, tasks, activeTaskId]);




  // --- Theme Application ---
  useEffect(() => {
    if (mounted) {
      // Let the CSS theme/mode selectors own the palette. Inline overrides can
      // shadow them and make --color-work self-referential on a return to Focus.
      document.documentElement.setAttribute("data-theme", settings.theme);
      document.documentElement.setAttribute("data-palette", settings.colorPalette || "amber");
      document.documentElement.setAttribute("data-timer-mode", timerMode);
    }
  }, [settings.theme, settings.colorPalette, timerMode, mounted]);

  // --- HTML Title Sync ---
  useEffect(() => {
    if (mounted) {
      const modeLabel = timerMode === "work" ? "Focus" : "Break";
      const remaining = `(${formatDurationSeconds(timeLeft)}) `;
      // Running and paused titles both keep showing the remaining time,
      // e.g. "(2:19:41) Paused | Pomodoro".
      if (timerStatus === "running") {
        document.title = `${remaining}${modeLabel} | Pomodoro`;
      } else if (timerStatus === "paused") {
        document.title = `${remaining}Paused | Pomodoro`;
      } else {
        document.title = `${modeLabel} | Pomodoro`;
      }
    }
  }, [timeLeft, timerMode, timerStatus, mounted]);

  // --- Phase 2E: extension-ready session state ---
  // Publishes to localStorage key "KairosFlow_currentSessionState" and the
  // "kairosflow:session-state-changed" window event on every change
  // (see src/lib/sessionState.js for the documented payload shape).
  useEffect(() => {
    if (!mounted) return;
    const session = focusSessionRef.current;
    const strictActive = timerMode === "work" && timerStatus !== "idle" && (strictSession.strictMode === true || session?.strictMode === true);
    publishSessionState({
      sessionId: timerMode === "work" ? (session?.id || timerStateRef.current?.sessionId || null) : null,
      mode: timerMode,
      status: timerStatus,
      endTime: timerStatus === "running" ? timerDeadlineRef.current : null,
      timeLeftSeconds: timeLeft,
      totalSeconds,
      startedAt: timerMode === "work" ? (session?.startedAt || null) : null,
      subject: timerStatus === "idle" ? sessionIntention.subject : (session?.subject || ""),
      chapter: timerStatus === "idle" ? sessionIntention.chapter : (session?.chapter || ""),
      taskId: session?.taskId || activeTaskId || null,
      taskTitle: session?.taskTitle || null,
      strictMode: strictActive,
      allowTabLeave: timerMode === "work" && timerStatus !== "idle" && (session?.allowTabLeave === true || timerStateRef.current?.allowTabLeave === true),
      emergencyPausesRemaining: strictActive
        ? Math.max(0, (strictSession.emergencyTotal ?? 2) - (session?.emergencyPausesUsed ?? strictSession.emergencyUsed ?? 0))
        : null,
    });
  }, [mounted, timerMode, timerStatus, timeLeft, totalSeconds, sessionIntention, activeTaskId, strictSession]);

  // --- Audio Context Auto-Resume on User Gesture ---
  useEffect(() => {
    const handleGesture = () => {
      initAudio();
      // Remove listeners after first interaction
      window.removeEventListener("click", handleGesture);
      window.removeEventListener("keydown", handleGesture);
      window.removeEventListener("touchstart", handleGesture);
    };
    if (typeof window !== "undefined") {
      window.addEventListener("click", handleGesture);
      window.addEventListener("keydown", handleGesture);
      window.addEventListener("touchstart", handleGesture);
    }
    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("click", handleGesture);
        window.removeEventListener("keydown", handleGesture);
        window.removeEventListener("touchstart", handleGesture);
      }
    };
  }, []);

  // --- Timer Ticking Interval Hook ---
  useEffect(() => {
    if (timerStatus === "running") {
      if (!timerDeadlineRef.current) {
        timerDeadlineRef.current = Date.now() + Math.max(0, timerStateRef.current?.timeLeft || 0) * 1000;
      }
      if (!timerLastTickAtRef.current) {
        timerLastTickAtRef.current = Date.now();
      }
      timerIntervalRef.current = setInterval(() => {
        advanceTimerClock();
      }, 1000);
    } else {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    }

    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [timerStatus]);

  // Background tabs can throttle timers. Reconcile against the wall clock
  // whenever the page becomes visible again instead of trusting missed ticks.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        advanceTimerClock();
      }
    };

    const handlePageShow = () => advanceTimerClock();
    const handlePageHide = () => {
      if (timerStateRef.current?.timerStatus === "running") {
        advanceTimerClock();
      } else {
        writePersistedTimerState(timerStateRef.current);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, []);

  // --- Timer Completion Hook ---
  useEffect(() => {
    if (timeLeft === 0 && timerStatus === "running") {
      timerCompleted();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, timerStatus]);

  // --- YouTube IFrame API Initialization Loader ---
  useEffect(() => {
    if (mounted && ytApiReady) {
      initPlayer(activeTrack);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTrack, ytApiReady, mounted]);

  // --- Audio Context Helper & Synthesis Chime (Bell Sound) ---
  const initAudio = () => {
    if (typeof window === "undefined") return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
    }
    const audioCtx = audioCtxRef.current;
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch((err) => console.warn("Failed to resume AudioContext:", err));
    }
  };

  const playNotificationSound = (type = "work") => {
    if (!settings.enableSound) return;

    initAudio();
    const audioCtx = audioCtxRef.current;
    if (!audioCtx) return;

    try {
      const now = audioCtx.currentTime;
      
      if (type === "work") {
        // --- Focus Session Completed (Success/Reward) ---
        // Uplifting ascending major chime: C5, E5, G5, C6
        const notes = [523.25, 659.25, 783.99, 1046.50];
        notes.forEach((freq, index) => {
          const osc = audioCtx.createOscillator();
          const gainNode = audioCtx.createGain();

          osc.connect(gainNode);
          gainNode.connect(audioCtx.destination);

          // Triangle wave is softer, warmer, lofi bell tone
          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, now + index * 0.12);

          gainNode.gain.setValueAtTime(0, now + index * 0.12);
          gainNode.gain.linearRampToValueAtTime(0.25, now + index * 0.12 + 0.03);
          gainNode.gain.exponentialRampToValueAtTime(0.001, now + index * 0.12 + 0.8);

          osc.start(now + index * 0.12);
          osc.stop(now + index * 0.12 + 0.8);
        });
      } else {
        // --- Break Session Completed (Gentle Alert) ---
        // Clean, dual tone chime: G5, E5 (ding-dong chime)
        const notes = [783.99, 659.25];
        notes.forEach((freq, index) => {
          const osc = audioCtx.createOscillator();
          const gainNode = audioCtx.createGain();

          osc.connect(gainNode);
          gainNode.connect(audioCtx.destination);

          // Sine wave is clean glass-like chime
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now + index * 0.25);

          gainNode.gain.setValueAtTime(0, now + index * 0.25);
          gainNode.gain.linearRampToValueAtTime(0.3, now + index * 0.25 + 0.04);
          gainNode.gain.exponentialRampToValueAtTime(0.001, now + index * 0.25 + 0.9);

          osc.start(now + index * 0.25);
          osc.stop(now + index * 0.25 + 0.9);
        });
      }
    } catch (e) {
      console.error("Audio Context bell synthesis failed:", e);
    }
  };

  // --- Debounced Firebase Synchronizer ---
  const queueFirebaseSync = (updatedSettings, updatedStats, updatedTasks, updatedActiveTaskId, updatedSessions, updatedAchievements) => {
    if (!isSignedIn || !user) return;

    if (updatedSettings) pendingSettingsRef.current = updatedSettings;
    if (updatedStats) pendingStatsRef.current = updatedStats;
    if (updatedTasks) pendingTasksRef.current = updatedTasks;
    if (updatedActiveTaskId !== undefined) pendingActiveTaskIdRef.current = updatedActiveTaskId;
    if (updatedSessions !== undefined && updatedSessions !== null) pendingSessionsRef.current = updatedSessions;
    if (updatedAchievements !== undefined && updatedAchievements !== null) pendingAchievementsRef.current = updatedAchievements;

    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
    }

    syncTimeoutRef.current = setTimeout(async () => {
      try {
        const updateData = {
          displayName: user.fullName || user.username || "Anonymous User",
          photoURL: user.imageUrl || "",
          updatedAt: new Date().toISOString()
        };
        if (pendingSettingsRef.current) {
          updateData.settings = pendingSettingsRef.current;
        }
        if (pendingStatsRef.current) {
          updateData.stats = pendingStatsRef.current;
        }
        if (pendingTasksRef.current !== null) {
          updateData.tasks = pendingTasksRef.current;
        }
        if (pendingActiveTaskIdRef.current !== undefined) {
          updateData.activeTaskId = pendingActiveTaskIdRef.current;
        }
        if (pendingSessionsRef.current !== null && pendingSessionsRef.current !== undefined) {
          updateData.sessions = pendingSessionsRef.current;
        }
        if (pendingAchievementsRef.current !== null && pendingAchievementsRef.current !== undefined) {
          updateData.achievements = pendingAchievementsRef.current;
        }

        if (Object.keys(updateData).length > 3) {
          const docRef = doc(db, "users", user.id);
          await setDoc(docRef, updateData, { merge: true });
          console.log("Firebase sync successful:", updateData);
          pendingSettingsRef.current = null;
          pendingStatsRef.current = null;
          pendingTasksRef.current = null;
          pendingActiveTaskIdRef.current = undefined;
          pendingSessionsRef.current = null;
          pendingAchievementsRef.current = null;
        }
      } catch (err) {
        console.error("Firebase sync failed:", err);
      }
    }, 2000);
  };

  // --- LocalStorage & Firebase Save Helpers ---
  const saveSettingsObject = (newSettings) => {
    setSettings(newSettings);
    try {
      localStorage.setItem("Pomodoro_settings", JSON.stringify(newSettings));
    } catch (e) {
      console.error("Failed to save settings:", e);
    }
    queueFirebaseSync(newSettings, null, null, undefined);
  };

  const saveStatsObject = (newStats) => {
    setStats(newStats);
    try {
      localStorage.setItem("Pomodoro_stats", JSON.stringify(newStats));
    } catch (e) {
      console.error("Failed to save stats:", e);
    }
    queueFirebaseSync(null, newStats, null, undefined);
  };

  const saveTasksObject = (newTasks) => {
    setTasks(newTasks);
    try {
      localStorage.setItem("Pomodoro_tasks", JSON.stringify(newTasks));
    } catch (e) {
      console.error("Failed to save tasks:", e);
    }
    queueFirebaseSync(null, null, newTasks, undefined);
  };

  const saveActiveTaskId = (newActiveTaskId) => {
    setActiveTaskId(newActiveTaskId);
    try {
      if (newActiveTaskId === null) {
        localStorage.removeItem("Pomodoro_activeTaskId");
      } else {
        localStorage.setItem("Pomodoro_activeTaskId", newActiveTaskId);
      }
    } catch (e) {
      console.error("Failed to save active task ID:", e);
    }
    queueFirebaseSync(null, null, null, newActiveTaskId);
  };

  const saveSessionHistory = (nextSessions) => {
    const normalized = sortSessionsDescending(nextSessions);
    setSessionHistory(normalized);
    sessionHistoryRef.current = normalized;
    writeStoredSessions(normalized);
    queueFirebaseSync(null, null, null, undefined, normalized);
  };

  // Strict Mode locks engage only for a Focus session that started in strict
  // mode, whether it is currently running or emergency/auto paused.
  const isStrictSessionActive = () => {
    const ts = timerStateRef.current;
    if (!ts || ts.timerMode !== "work" || ts.timerStatus === "idle") return false;
    return strictSessionRef.current?.strictMode === true || focusSessionRef.current?.strictMode === true;
  };

  // Class / Background Mode is locked when a Focus session starts; while active,
  // switching tabs or apps does not pause the timer or log away time.
  const isClassModeActive = () => {
    const ts = timerStateRef.current;
    if (!ts || ts.timerMode !== "work" || ts.timerStatus === "idle") return false;
    return ts.allowTabLeave === true || focusSessionRef.current?.allowTabLeave === true;
  };

  const strictEmergencyRemaining = () => {
    const total = strictSessionRef.current?.emergencyTotal ?? settingsRef.current?.strictEmergencyPauses ?? 2;
    const used = focusSessionRef.current?.emergencyPausesUsed ?? strictSessionRef.current?.emergencyUsed ?? 0;
    return Math.max(0, total - used);
  };

  const updateIntention = (next) => {
    sessionIntentionRef.current = next;
    setSessionIntention(next);
    writeStoredJson(INTENTION_STORAGE_KEY, next);
  };

  const appendAwayEventToSession = (sessionId, event) => {
    if (!sessionId) return;
    if (focusSessionRef.current?.id === sessionId) {
      const updated = normalizeSessionRecord({
        ...focusSessionRef.current,
        awayEvents: [...(focusSessionRef.current.awayEvents || []), event],
      });
      focusSessionRef.current = updated;
      saveSessionHistory(upsertSession(sessionHistoryRef.current, updated));
      persistCurrentTimerState({ awayEvents: updated.awayEvents });
      return;
    }
    const existing = sessionHistoryRef.current.find((s) => s.id === sessionId);
    if (existing) {
      const updated = normalizeSessionRecord({
        ...existing,
        awayEvents: [...(existing.awayEvents || []), event],
      });
      saveSessionHistory(upsertSession(sessionHistoryRef.current, updated));
    }
  };

  // --- Helper Date Strings ---
  const getLocalDateString = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  // --- Add Study Minutes ---
  const addStudyMinutes = (minutes, dateStr, isSession = true, shouldPlantTree = true, shouldCountSession = true) => {
    const targetDate = dateStr || getLocalDateString(new Date());
    const existing = stats[targetDate];
    let existingMins = 0;
    let existingSessions = 0;
    let existingTrees = [];
    if (typeof existing === "object" && existing !== null) {
      existingMins = existing.minutes || 0;
      existingSessions = existing.sessions || 0;
      existingTrees = existing.trees || [];
    } else if (typeof existing === "number") {
      existingMins = existing;
      existingSessions = Math.floor(existing / (settings.workDuration || 25));
    }
    
    let sessionsToAdd = 0;
    const newTrees = [...existingTrees];
    const treeToPlant = settings.selectedTreeType || "oak";
    
    if (isSession) {
      sessionsToAdd = 1;
      if (shouldPlantTree) {
        newTrees.push({
          id: Math.random().toString(36).substring(2, 9),
          type: treeToPlant,
          plantedAt: new Date().toISOString(),
          duration: parseInt(minutes, 10) || settings.workDuration
        });
      }
    } else {
      const parsedMinutes = parseInt(minutes, 10) || 0;
      sessionsToAdd = (shouldCountSession && parsedMinutes > 0)
        ? Math.max(1, Math.floor(parsedMinutes / (settings.workDuration || 25)))
        : 0;
      if (shouldPlantTree && parsedMinutes > 0) {
        const treesCount = Math.max(1, sessionsToAdd);
        for (let i = 0; i < treesCount; i++) {
          const baseDate = targetDate ? new Date(`${targetDate}T12:00:00`) : new Date();
          const mockPlantedTime = !Number.isNaN(baseDate.getTime()) ? new Date(baseDate) : new Date();
          mockPlantedTime.setHours(mockPlantedTime.getHours() - i);
          newTrees.push({
            id: Math.random().toString(36).substring(2, 9),
            type: "oak",
            plantedAt: mockPlantedTime.toISOString(),
            duration: Math.round(parsedMinutes / treesCount)
          });
        }
      }
    }

    const validMinutes = parseInt(minutes, 10) || 0;
    const newStats = {
      ...stats,
      [targetDate]: {
        minutes: existingMins + validMinutes,
        sessions: existingSessions + sessionsToAdd,
        trees: newTrees
      }
    };
    saveStatsObject(newStats);
  };

  // --- Weekly Helpers (Saturday to Friday Cycle) ---
  const getStartOfWeekDate = () => {
    const today = new Date();
    const day = today.getDay(); // 0: Sun, 1: Mon, ..., 6: Sat
    const diff = day === 6 ? 0 : -(day + 1);
    const saturday = new Date(today);
    saturday.setDate(today.getDate() + diff);
    saturday.setHours(0, 0, 0, 0);
    return saturday;
  };

  const getWeekDatesArray = () => {
    const dates = [];
    const saturday = getStartOfWeekDate();
    for (let i = 0; i < 7; i++) {
      const d = new Date(saturday);
      d.setDate(saturday.getDate() + i);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      dates.push(`${year}-${month}-${day}`);
    }
    return dates;
  };

  // --- Get Stats Analytics ---
  const getStatsMinutesForDate = (dateKey) => {
    const dayData = stats[dateKey];
    if (typeof dayData === "object" && dayData !== null) {
      return Math.max(0, Number(dayData.minutes) || 0);
    }
    return typeof dayData === "number" ? Math.max(0, dayData) : 0;
  };

  const getWeeklyStatsData = () => getWeekDatesArray().map((dateKey) => {
    const date = new Date(`${dateKey}T12:00:00`);
    return {
      dateKey,
      dayLabel: Number.isNaN(date.getTime())
        ? dateKey
        : date.toLocaleDateString(undefined, { weekday: "short" }),
      mins: getStatsMinutesForDate(dateKey),
    };
  });

  const calculateStats = () => {
    const todayStr = getLocalDateString(new Date());
    const todayData = stats[todayStr];
    const todayMinutes = getStatsMinutesForDate(todayStr);
    let sessionsToday = 0;
    if (typeof todayData === "object" && todayData !== null) {
      sessionsToday = Number(todayData.sessions) || 0;
    } else if (typeof todayData === "number") {
      sessionsToday = Math.floor(todayMinutes / (settings.workDuration || 25));
    }

    const weeklyData = getWeeklyStatsData();
    const totalMins7Days = weeklyData.reduce((total, day) => total + day.mins, 0);
    // Divide by the days already elapsed in this Saturday-Friday week, so
    // future days do not dilute the average early in the week.
    const elapsedWeekDays = getElapsedDaysInSaturdayFridayWeek(new Date());
    const weeklyAverage = Math.round(totalMins7Days / Math.max(1, elapsedWeekDays));

    return {
      todayMinutes,
      sessionsToday,
      weeklyAverage,
      elapsedWeekDays,
      totalMins7Days,
      weeklyData,
      honest: calculateHonestStats({ sessions: sessionHistory, stats, referenceDate: new Date() }),
    };
  };

  // --- Focus Forest Gamification Helpers ---
  const [gardenFilter, setGardenFilter] = useState("today"); // 'today' or 'week'

  const growthProgress = Math.min(100, Math.max(0, Math.round(((totalSeconds - timeLeft) / totalSeconds) * 100)));

  const getGrowthStage = (progress) => {
    if (progress < 15) return 0; // Seed
    if (progress < 40) return 1; // Sprout
    if (progress < 70) return 2; // Sapling
    if (progress < 95) return 3; // Young Tree
    return 4; // Fully Grown
  };

  const getGardenTrees = () => {
    if (gardenFilter === "today") {
      const todayStr = getLocalDateString(new Date());
      const todayData = stats[todayStr];
      return (todayData && todayData.trees) || [];
    } else {
      const allTrees = [];
      const weekDates = getWeekDatesArray();
      weekDates.forEach((dateKey) => {
        const dayData = stats[dateKey];
        if (dayData && dayData.trees) {
          allTrees.push(...dayData.trees);
        }
      });
      return allTrees.sort((a, b) => new Date(a.plantedAt) - new Date(b.plantedAt));
    }
  };

  const getLifetimeTreesCount = () => {
    let count = 0;
    for (const dateKey in stats) {
      const dayData = stats[dateKey];
      if (dayData && dayData.trees) {
        count += dayData.trees.length;
      } else if (typeof dayData === "number") {
        count += Math.floor(dayData / (settings.workDuration || 25));
      } else if (dayData && typeof dayData === "object" && dayData.sessions) {
        count += dayData.sessions;
      }
    }
    return count;
  };

  const calculateForestLevel = (totalTrees) => {
    if (totalTrees < 5) {
      return { level: 1, name: "Meadow", nextThreshold: 5, prevThreshold: 0 };
    } else if (totalTrees < 10) {
      return { level: 2, name: "Copse", nextThreshold: 10, prevThreshold: 5 };
    } else if (totalTrees < 20) {
      return { level: 3, name: "Woodland", nextThreshold: 20, prevThreshold: 10 };
    } else if (totalTrees < 35) {
      return { level: 4, name: "Dense Forest", nextThreshold: 35, prevThreshold: 20 };
    } else {
      return { level: 5, name: "Sacred Grove", nextThreshold: Infinity, prevThreshold: 35 };
    }
  };

  const selectTree = (treeId, recommendedMins) => {
    const updated = {
      ...settings,
      selectedTreeType: treeId,
      workDuration: recommendedMins
    };
    saveSettingsObject(updated);
    
    if (timerStatus === "idle" && timerMode === "work") {
      setTimeLeft(recommendedMins * 60);
      setTotalSeconds(recommendedMins * 60);
    }
    const treeName = TREE_TYPES.find(t => t.id === treeId)?.name || "Tree";
    showToast(`Selected ${treeName} seed! Timer duration set to ${recommendedMins} mins.`);
  };

  // --- Timer Actions ---
  const startTimer = (notify = true) => {
    initAudio();
    const prevStatus = timerStatus;
    const currentTimerTimeLeft = timerStateRef.current?.timeLeft ?? timeLeft;
    const currentTimerTotalSeconds = timerStateRef.current?.totalSeconds ?? totalSeconds;
    const modeDurationSeconds = (timerMode === "work"
      ? settings.workDuration
      : timerMode === "short"
        ? settings.shortDuration
        : settings.longDuration) * 60;
    const startTimeLeft = currentTimerTimeLeft > 0 ? currentTimerTimeLeft : modeDurationSeconds;
    const endTime = Date.now() + startTimeLeft * 1000;
    timerDeadlineRef.current = endTime;
    timerLastTickAtRef.current = Date.now();
    setTimerStatus("running");
    if (currentTimerTimeLeft <= 0) {
      setTimeLeft(startTimeLeft);
      setTotalSeconds(modeDurationSeconds);
    }

    let currentSession = focusSessionRef.current;
    if (timerMode === "work") {
      if (prevStatus === "idle" || !currentSession || currentSession.status === "completed" || currentSession.status === "abandoned" || currentSession.status === "skipped") {
        const {
          intentionTask,
          subject: resolvedSubject,
          chapter: resolvedChapter,
          allowTabLeave: resolvedAllowTabLeave,
        } = resolveStartSessionIntention(sessionIntentionRef.current, tasks, activeTaskId);
        const sid = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : createSessionId();
        currentSession = createSessionRecord({
          id: sid,
          startedAt: new Date().toISOString(),
          durationMinutes: 0,
          focusedSeconds: 0,
          status: "running",
          taskId: intentionTask ? intentionTask.id : null,
          taskTitle: intentionTask ? intentionTask.title : null,
          category: (intentionTask && intentionTask.category) ? intentionTask.category : "General",
          source: "timer",
          subject: resolvedSubject,
          chapter: resolvedChapter,
          plannedDurationMinutes: Math.round(modeDurationSeconds / 60),
          strictMode: settings.strictMode === true,
          allowTabLeave: resolvedAllowTabLeave,
          emergencyPausesUsed: 0,
          emergencyPauses: [],
          awayEvents: []
        });
        focusSessionRef.current = currentSession;
        focusSessionSecondsRef.current = 0;
      } else {
        currentSession = normalizeSessionRecord({
          ...currentSession,
          status: "running"
        });
        focusSessionRef.current = currentSession;
      }
      saveSessionHistory(upsertSession(sessionHistoryRef.current, currentSession));
    }

    if (timerMode === "work" && currentSession) {
      setStrictSession({
        strictMode: currentSession.strictMode === true,
        emergencyTotal: settings.strictEmergencyPauses ?? 2,
        emergencyUsed: currentSession.emergencyPausesUsed || 0,
      });
    }

    persistCurrentTimerState({
      timerMode,
      timerStatus: "running",
      timeLeft: startTimeLeft,
      totalSeconds: currentTimerTotalSeconds > 0 ? currentTimerTotalSeconds : modeDurationSeconds,
      endTime,
      lastTickAt: timerLastTickAtRef.current,
      sessionId: currentSession?.id || null,
      sessionStartedAt: currentSession?.startedAt || null,
      sessionFocusedSeconds: focusSessionSecondsRef.current,
      subject: currentSession?.subject || null,
      chapter: currentSession?.chapter || null,
      intentionTaskId: currentSession?.taskId || null,
      plannedDurationMinutes: currentSession?.plannedDurationMinutes ?? null,
      strictMode: currentSession?.strictMode === true,
      allowTabLeave: currentSession?.allowTabLeave === true,
      emergencyPausesTotal: settings.strictEmergencyPauses ?? 2,
      emergencyPausesUsed: currentSession?.emergencyPausesUsed || 0,
      awayEvents: currentSession?.awayEvents || [],
      emergencyPauses: currentSession?.emergencyPauses || []
    });

    if (timerMode === "work" && settings.autoFullscreen !== false && currentSession?.allowTabLeave !== true) {
      setStrictFullscreenWarning(false);
      enterFullscreenQuietly();
    }

    if (notify && timerMode === "work") {
      const workDurationSec = (settings.workDuration || 25) * 60;
      const sessionId = currentSession?.id || ((typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()));
      if (prevStatus === "idle") {
        notifyExtension("FOCUS_START", {
          endTime,
          sessionMode: timerMode,
          duration: workDurationSec,
          sessionId,
          timeLeft: startTimeLeft,
          mode: timerMode,
          activeTaskId: activeTaskId || null,
          allowTabLeave: currentSession?.allowTabLeave === true
        });
      } else if (prevStatus === "paused") {
        notifyExtension("FOCUS_RESUME", {
          endTime,
          sessionMode: timerMode,
          duration: workDurationSec,
          sessionId,
          timeLeft: startTimeLeft,
          mode: timerMode,
          activeTaskId: activeTaskId || null,
          allowTabLeave: currentSession?.allowTabLeave === true
        });
      }
    }
    
    // Sync Autoplay trigger (Ambient, Custom Audio, or YouTube)
    if (timerMode === "work" && settings.musicAutoPlay) {
      if (audioModeTab === "ambient") {
        playAmbientSound(activeOfflineSound, volume);
        setIsOfflineSoundPlaying(true);
      } else if (audioModeTab === "custom" && activeCustomTrackId) {
        const track = customAudioTracks.find(t => t.id === activeCustomTrackId);
        if (track && track.blob) {
          startCustomAudioTrack(track);
        }
      } else if (audioModeTab === "youtube" && isOnline) {
        if (ytApiReady && playerRef.current && typeof playerRef.current.playVideo === "function") {
          try {
            playerRef.current.playVideo();
          } catch (e) {
            console.error("YT Autoplay failed:", e);
          }
        } else {
          pendingPlayRef.current = true;
        }
      }
    }
  };

  const pauseTimer = (notify = true) => {
    // Account for all complete seconds since the last interval before stopping
    // the clock. Without this, pausing between callbacks can miss a completed
    // minute.
    if (timerStatus === "running") {
      advanceTimerClock();
    }
    const remainingTime = timerStatus === "running" && timerDeadlineRef.current
      ? Math.max(0, Math.ceil((timerDeadlineRef.current - Date.now()) / 1000))
      : timeLeft;

    if (notify && timerStatus === "running" && timerMode === "work") {
      notifyExtension("FOCUS_PAUSE", {
        timeLeft: remainingTime,
        sessionMode: timerMode,
        mode: timerMode,
        sessionId: focusSessionRef.current?.id || undefined
      });
    }
    if (timerStatus === "running") {
      setTimeLeft(remainingTime);
    }
    timerDeadlineRef.current = null;
    timerLastTickAtRef.current = Date.now();
    setTimerStatus("paused");

    if (timerMode === "work" && focusSessionRef.current) {
      const pausedSession = normalizeSessionRecord({
        ...focusSessionRef.current,
        status: "paused",
        focusedSeconds: focusSessionSecondsRef.current,
        durationMinutes: Math.round(focusSessionSecondsRef.current / 60)
      });
      focusSessionRef.current = pausedSession;
      saveSessionHistory(upsertSession(sessionHistoryRef.current, pausedSession));
    }

    persistCurrentTimerState({
      timerStatus: "paused",
      timeLeft: remainingTime,
      endTime: null,
      lastTickAt: timerLastTickAtRef.current,
      sessionId: focusSessionRef.current?.id || null,
      sessionStartedAt: focusSessionRef.current?.startedAt || null,
      sessionFocusedSeconds: focusSessionSecondsRef.current
    });
    pendingPlayRef.current = false;

    // Sync Autopause trigger
    if (settings.musicAutoPause) {
      if (audioModeTab === "ambient") {
        stopAmbientSound();
        setIsOfflineSoundPlaying(false);
      } else if (audioModeTab === "custom") {
        pauseCustomAudio();
        setIsCustomAudioPlaying(false);
      }
      if (ytApiReady && playerRef.current && typeof playerRef.current.pauseVideo === "function") {
        try {
          playerRef.current.pauseVideo();
        } catch (e) {
          console.error("YT Autopause failed:", e);
        }
      }
    }
  };

  // Play/pause used by the button and the Space shortcut. In Strict Mode a
  // manual pause needs an emergency-pause reason and spends one of the
  // session's limited emergency pauses; internal pauses (completion,
  // tab-leave auto-pause, extension) call pauseTimer directly and are
  // unaffected.
  const handlePlayPauseToggle = () => {
    if (timerStatus === "running") {
      if (timerMode === "work" && isStrictSessionActive()) {
        if (strictEmergencyRemaining() <= 0) {
          showToast("Strict Mode: no emergency pauses left for this session. Let the timer finish, or end the session early by typing END (Reset/Skip).");
          return;
        }
        setEmergencyReason("");
        setEmergencyPauseOpen(true);
        return;
      }
      pauseTimer();
    } else {
      startTimer();
    }
  };

  const submitEmergencyPause = () => {
    const reason = emergencyReason.trim();
    if (!reason) {
      showToast("Please give a short reason for this emergency pause.");
      return;
    }
    const session = focusSessionRef.current;
    const pauseEvent = { id: createAwayEventId(), at: new Date().toISOString(), reason };
    const nextUsed = (session?.emergencyPausesUsed || 0) + 1;
    if (session) {
      const updated = normalizeSessionRecord({
        ...session,
        emergencyPauses: [...(session.emergencyPauses || []), pauseEvent],
        emergencyPausesUsed: nextUsed,
      });
      focusSessionRef.current = updated;
      saveSessionHistory(upsertSession(sessionHistoryRef.current, updated));
      persistCurrentTimerState({
        emergencyPauses: updated.emergencyPauses,
        emergencyPausesUsed: updated.emergencyPausesUsed,
      });
    }
    setStrictSession((prev) => ({ ...prev, emergencyUsed: nextUsed }));
    setEmergencyPauseOpen(false);
    setEmergencyReason("");
    pauseTimer();
  };

  // A session has progress worth protecting when it is running, or paused
  // after time has actually elapsed. An idle timer at full duration needs
  // no confirmation to discard.
  const hasSessionProgress = () => {
    if (timerStatus !== "running" && timerStatus !== "paused") return false;
    if (timerStatus === "running") return true;
    return timeLeft < totalSeconds || focusSessionSecondsRef.current > 0;
  };

  const executeResetTimer = () => {
    if (timerMode === "work" && timerStatus !== "idle") {
      notifyExtension("FOCUS_END", {
        reason: "reset",
        timeLeft: timeLeft,
        sessionMode: timerMode,
        mode: timerMode,
        sessionId: focusSessionRef.current?.id || undefined
      });
    }

    if (timerMode === "work" && focusSessionRef.current && (timerStatus === "running" || timerStatus === "paused")) {
      if (timerStatus === "running") {
        advanceTimerClock();
      }
      const abandonedSession = normalizeSessionRecord({
        ...focusSessionRef.current,
        status: "abandoned",
        endedAt: new Date().toISOString(),
        focusedSeconds: focusSessionSecondsRef.current,
        durationMinutes: Math.round(focusSessionSecondsRef.current / 60)
      });
      saveSessionHistory(upsertSession(sessionHistoryRef.current, abandonedSession));
      focusSessionRef.current = null;
      focusSessionSecondsRef.current = 0;
    }

    pauseTimer(false);
    setStrictFullscreenWarning(false);
    exitFullscreenQuietly();
    executeSwitchMode(timerMode, true);
  };

  // Public entry points: with progress on the clock these ask first (the
  // confirmation handles mouse and keyboard identically, since shortcuts
  // call these same functions). Cancelling changes nothing.
  const resetTimer = () => {
    if (isStrictSessionActive()) {
      setStrictEndText("");
      setStrictEndRequest({ kind: "reset" });
      return;
    }
    if (hasSessionProgress()) {
      setPendingDiscard({ kind: "reset" });
      return;
    }
    executeResetTimer();
  };

  const executeSkipSession = () => {
    if (timerMode === "work" && focusSessionRef.current) {
      if (timerStatus === "running") {
        advanceTimerClock();
      }
      const skippedSession = normalizeSessionRecord({
        ...focusSessionRef.current,
        status: "skipped",
        endedAt: new Date().toISOString(),
        focusedSeconds: focusSessionSecondsRef.current,
        durationMinutes: Math.round(focusSessionSecondsRef.current / 60)
      });
      saveSessionHistory(upsertSession(sessionHistoryRef.current, skippedSession));
      focusSessionRef.current = null;
      focusSessionSecondsRef.current = 0;
      persistCurrentTimerState({
        sessionId: null,
        sessionStartedAt: null,
        sessionFocusedSeconds: 0,
        subject: null,
        chapter: null,
        intentionTaskId: null
      });
    }
    setStrictFullscreenWarning(false);
    exitFullscreenQuietly();
    handleSessionTransition();
  };

  const skipSession = () => {
    if (isStrictSessionActive()) {
      setStrictEndText("");
      setStrictEndRequest({ kind: "skip" });
      return;
    }
    if (hasSessionProgress()) {
      setPendingDiscard({ kind: "skip" });
      return;
    }
    executeSkipSession();
  };

  function timerCompleted() {
    if (timerMode === "work") {
      setStrictFullscreenWarning(false);
      exitFullscreenQuietly();
      notifyExtension("FOCUS_END", {
        reason: "completed",
        timeLeft: 0,
        sessionMode: timerMode,
        mode: timerMode,
        sessionId: focusSessionRef.current?.id || undefined
      });
    }
    pauseTimer(false);
    playNotificationChime(
      settings.notificationChime || (timerMode === "work" ? "bell" : "gentle"),
      settings.enableSound
    );

    // If the session completed while the user was away, close the open
    // tab-leave event as unclassified so it is logged and never counted
    // as focus time.
    let completedSessionForSummary = null;
    if (timerMode === "work" && openAwayRef.current && focusSessionRef.current?.id === openAwayRef.current.sessionId) {
      const startedMs = openAwayRef.current.startedAtMs || new Date(openAwayRef.current.startedAt).getTime();
      appendAwayEventToSession(openAwayRef.current.sessionId, {
        id: createAwayEventId(),
        startedAt: openAwayRef.current.startedAt,
        endedAt: new Date().toISOString(),
        durationSeconds: Math.max(0, Math.round((Date.now() - startedMs) / 1000)),
        reason: "unclassified",
        note: "Session completed while away",
      });
      openAwayRef.current = null;
      writeStoredJson(OPEN_AWAY_STORAGE_KEY, null);
    }

    if (timerMode === "work") {
      const studyMins = Math.max(1, Math.round(totalSeconds / 60));
      void notifyBrowser(
        "focus-complete",
        {
          durationMinutes: studyMins,
          taskTitle: focusSessionRef.current?.taskTitle || null,
          sessionId: focusSessionRef.current?.id || null,
          actions: [{ action: "open", title: "Open KairosFlow" }],
        },
        `focus-complete-${focusSessionRef.current?.id || Date.now()}`
      );
      // Minutes are already added incrementally. Add 1 session count (+0 minutes).
      addStudyMinutes(0, null, true);

      // Record completed session in history
      if (focusSessionRef.current) {
        const awaySecondsSoFar = (focusSessionRef.current.awayEvents || [])
          .reduce((sum, e) => sum + (Number(e.durationSeconds) || 0), 0);
        // With away time, the honest focused time is what was actually
        // credited while present; otherwise keep the existing behaviour of
        // crediting the full planned duration on completion.
        const finalFocusedSeconds = awaySecondsSoFar > 0
          ? Math.max(0, Math.round(focusSessionSecondsRef.current))
          : Math.max(focusSessionSecondsRef.current, Math.round(totalSeconds));
        const finalDurationMinutes = Math.max(1, Math.round(totalSeconds / 60));
        const completedSession = normalizeSessionRecord({
          ...focusSessionRef.current,
          status: "completed",
          endedAt: new Date().toISOString(),
          focusedSeconds: finalFocusedSeconds,
          durationMinutes: finalDurationMinutes
        });
        completedSessionForSummary = completedSession;
        saveSessionHistory(upsertSession(sessionHistoryRef.current, completedSession));
        focusSessionRef.current = null;
        focusSessionSecondsRef.current = 0;
      } else {
        const activeTask = tasks.find((t) => t.id === activeTaskId);
        const finalFocusedSeconds = Math.round(totalSeconds);
        const finalDurationMinutes = Math.max(1, Math.round(totalSeconds / 60));
        const completedSession = createSessionRecord({
          status: "completed",
          startedAt: new Date(Date.now() - totalSeconds * 1000).toISOString(),
          endedAt: new Date().toISOString(),
          focusedSeconds: finalFocusedSeconds,
          durationMinutes: finalDurationMinutes,
          taskId: activeTask ? activeTask.id : null,
          taskTitle: activeTask ? activeTask.title : null,
          category: (activeTask && activeTask.category) ? activeTask.category : "General",
          source: "timer"
        });
        completedSessionForSummary = completedSession;
        saveSessionHistory(upsertSession(sessionHistoryRef.current, completedSession));
      }
      if (completedSessionForSummary) {
        setCompletedSummary(summarizeSessionDistractions(completedSessionForSummary));
      }
      setStrictSession({ strictMode: false, emergencyTotal: settings.strictEmergencyPauses ?? 2, emergencyUsed: 0 });
      clearPendingAwayCheck();
      setAllowedSiteNow(null);
      persistCurrentTimerState({
        sessionId: null,
        sessionStartedAt: null,
        sessionFocusedSeconds: 0,
        subject: null,
        chapter: null,
        intentionTaskId: null,
        strictMode: false,
        allowTabLeave: false,
        emergencyPausesUsed: 0,
        awayEvents: [],
        emergencyPauses: []
      });

      // If there is an active task, increment its completed pomodoros
      if (activeTaskId) {
        const updatedTasks = tasks.map((task) => {
          if (task.id === activeTaskId) {
            const nextCompletedCount = (task.completedPomodoros || 0) + 1;
            const isFinished = nextCompletedCount >= task.estimatedPomodoros;
            if (isFinished) {
              showToast(`Fantastic! You've finished all estimated sessions for "${task.title}"!`);
            }
            return {
              ...task,
              completedPomodoros: nextCompletedCount
            };
          }
          return task;
        });
        saveTasksObject(updatedTasks);
      }

      showToast(`Great job! You completed a ${studyMins}-minute focus session!`);
    } else {
      void notifyBrowser(
        "break-complete",
        { durationMinutes: Math.max(1, Math.round(totalSeconds / 60)) },
        `break-complete-${Date.now()}`
      );
      showToast("Break has ended. Ready to focus again?");
    }

    handleSessionTransition();
  }

  const handleSessionTransition = () => {
    let nextMode = "work";
    const currentMode = timerMode;
    if (currentMode === "work") {
      // Switch to breaks. Decide between short and long break based on count.
      const workDur = settings.workDuration || 25;
      const todayData = stats[getLocalDateString(new Date())];
      let todaySessions = 0;
      if (typeof todayData === "object" && todayData !== null) {
        todaySessions = (todayData.sessions || 0) + 1;
      } else if (typeof todayData === "number") {
        todaySessions = Math.floor(todayData / workDur) + 1;
      } else {
        todaySessions = 1;
      }
      const needsLongBreak = todaySessions > 0 && todaySessions % 4 === 0;
      nextMode = needsLongBreak ? "long" : "short";
    }

    // Switch mode and set durations
    const nextDuration = nextMode === "work" 
      ? settings.workDuration 
      : nextMode === "short" 
        ? settings.shortDuration 
        : settings.longDuration;
    const nextTotalSeconds = nextDuration * 60;
    timerDeadlineRef.current = null;
    timerLastTickAtRef.current = Date.now();
    setTimerMode(nextMode);
    setTimeLeft(nextTotalSeconds);
    setTotalSeconds(nextTotalSeconds);
    setTimerStatus("idle");
    persistCurrentTimerState({
      timerMode: nextMode,
      timerStatus: "idle",
      timeLeft: nextTotalSeconds,
      totalSeconds: nextTotalSeconds,
      endTime: null,
      lastTickAt: timerLastTickAtRef.current,
      sessionId: null,
      sessionStartedAt: null,
      sessionFocusedSeconds: 0,
      subject: null,
      chapter: null,
      intentionTaskId: null
    });
    secondsFocusedRef.current = 0;
    try {
      localStorage.setItem("Pomodoro_secondsFocused", "0");
    } catch (e) {}

    // Auto start checks
    if (currentMode === "work" && settings.autoStartBreaks) {
      setTimeout(() => {
        const breakEndTime = Date.now() + nextTotalSeconds * 1000;
        timerDeadlineRef.current = breakEndTime;
        timerLastTickAtRef.current = Date.now();
        setTimerStatus("running");
        persistCurrentTimerState({
          timerMode: nextMode,
          timerStatus: "running",
          timeLeft: nextTotalSeconds,
          totalSeconds: nextTotalSeconds,
          endTime: breakEndTime,
          lastTickAt: timerLastTickAtRef.current,
          sessionId: null,
          sessionStartedAt: null,
          sessionFocusedSeconds: 0
        });
      }, 200);
    } else if (currentMode !== "work" && settings.autoStartWork) {
      setTimeout(() => {
        const workDurSec = (settings.workDuration || 25) * 60;
        const workEndTime = Date.now() + workDurSec * 1000;
        timerDeadlineRef.current = workEndTime;
        timerLastTickAtRef.current = Date.now();
        setTimerStatus("running");
        setTimeLeft(workDurSec);
        setTotalSeconds(workDurSec);
        const sid = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : createSessionId();
        const {
          intentionTask,
          subject: resolvedSubject,
          chapter: resolvedChapter,
          allowTabLeave: resolvedAllowTabLeave,
        } = resolveStartSessionIntention(sessionIntentionRef.current, tasks, activeTaskId);
        const newSession = createSessionRecord({
          id: sid,
          startedAt: new Date().toISOString(),
          durationMinutes: 0,
          focusedSeconds: 0,
          status: "running",
          taskId: intentionTask ? intentionTask.id : null,
          taskTitle: intentionTask ? intentionTask.title : null,
          category: (intentionTask && intentionTask.category) ? intentionTask.category : "General",
          source: "timer",
          subject: resolvedSubject,
          chapter: resolvedChapter,
          plannedDurationMinutes: Math.round(workDurSec / 60),
          strictMode: settings.strictMode === true,
          allowTabLeave: resolvedAllowTabLeave,
          emergencyPausesUsed: 0,
          emergencyPauses: [],
          awayEvents: []
        });
        focusSessionRef.current = newSession;
        focusSessionSecondsRef.current = 0;
        setStrictSession({
          strictMode: newSession.strictMode === true,
          emergencyTotal: settings.strictEmergencyPauses ?? 2,
          emergencyUsed: 0,
        });
        saveSessionHistory(upsertSession(sessionHistoryRef.current, newSession));
        persistCurrentTimerState({
          timerMode: "work",
          timerStatus: "running",
          timeLeft: workDurSec,
          totalSeconds: workDurSec,
          endTime: workEndTime,
          lastTickAt: timerLastTickAtRef.current,
          sessionId: newSession.id,
          sessionStartedAt: newSession.startedAt,
          sessionFocusedSeconds: 0,
          subject: newSession.subject || null,
          chapter: newSession.chapter || null,
          intentionTaskId: newSession.taskId || null,
          plannedDurationMinutes: newSession.plannedDurationMinutes ?? null,
          strictMode: newSession.strictMode === true,
          allowTabLeave: newSession.allowTabLeave === true,
          emergencyPausesTotal: settings.strictEmergencyPauses ?? 2,
          emergencyPausesUsed: 0,
          awayEvents: [],
          emergencyPauses: []
        });
        notifyExtension("FOCUS_START", {
          endTime: workEndTime,
          sessionMode: "work",
          duration: workDurSec,
          sessionId: sid,
          timeLeft: workDurSec,
          mode: "work",
          activeTaskId: activeTaskId || null,
          allowTabLeave: newSession.allowTabLeave === true
        });
      }, 200);
    }
  };

  const switchMode = (mode, force = false) => {
    if (timerMode === mode && !force) return;
    if (!force && isStrictSessionActive()) {
      setStrictEndText("");
      setStrictEndRequest({ kind: "switch", mode });
      return;
    }
    if (!force && hasSessionProgress()) {
      setPendingDiscard({ kind: "switch", mode });
      return;
    }
    executeSwitchMode(mode, force);
  };

  const executeSwitchMode = (mode, force = false) => {
    if (timerMode === mode && !force) return;

    if (timerMode === "work" && timerStatus !== "idle" && mode !== "work") {
      notifyExtension("FOCUS_END", {
        reason: "switch_mode",
        targetMode: mode,
        timeLeft: timeLeft,
        sessionMode: timerMode,
        mode: timerMode,
        sessionId: focusSessionRef.current?.id || undefined
      });
    }

    if (timerMode === "work" && mode !== "work" && focusSessionRef.current && (timerStatus === "running" || timerStatus === "paused")) {
      if (timerStatus === "running") {
        advanceTimerClock();
      }
      const abandonedSession = normalizeSessionRecord({
        ...focusSessionRef.current,
        status: "abandoned",
        endedAt: new Date().toISOString(),
        focusedSeconds: focusSessionSecondsRef.current,
        durationMinutes: Math.round(focusSessionSecondsRef.current / 60)
      });
      saveSessionHistory(upsertSession(sessionHistoryRef.current, abandonedSession));
      focusSessionRef.current = null;
      focusSessionSecondsRef.current = 0;
      persistCurrentTimerState({
        sessionId: null,
        sessionStartedAt: null,
        sessionFocusedSeconds: 0,
        subject: null,
        chapter: null,
        intentionTaskId: null
      });
    }

    pauseTimer(false);
    if (mode !== "work") {
      setStrictFullscreenWarning(false);
      exitFullscreenQuietly();
    }
    setTimerMode(mode);

    const duration = mode === "work" 
      ? settings.workDuration 
      : mode === "short" 
        ? settings.shortDuration 
        : settings.longDuration;
    const nextTotalSeconds = duration * 60;
    timerDeadlineRef.current = null;
    timerLastTickAtRef.current = Date.now();
    setTimeLeft(nextTotalSeconds);
    setTotalSeconds(nextTotalSeconds);
    setTimerStatus("idle");
    persistCurrentTimerState({
      timerMode: mode,
      timerStatus: "idle",
      timeLeft: nextTotalSeconds,
      totalSeconds: nextTotalSeconds,
      endTime: null,
      lastTickAt: timerLastTickAtRef.current,
      sessionId: null,
      sessionStartedAt: null,
      sessionFocusedSeconds: 0,
      subject: null,
      chapter: null,
      intentionTaskId: null,
      allowTabLeave: false
    });
    clearPendingAwayCheck();
    setAllowedSiteNow(null);
    secondsFocusedRef.current = 0;
    try {
      localStorage.setItem("Pomodoro_secondsFocused", "0");
    } catch (e) {}
    // Any mode switch (or forced reset) ends the previous session, so its
    // Strict Mode lock no longer applies; the next Focus start re-reads the
    // Strict Mode setting.
    setStrictSession({ strictMode: false, emergencyTotal: settings.strictEmergencyPauses ?? 2, emergencyUsed: 0 });
  };

  // --- KairosFlow Extension Two-Way State Synchronization ---
  const timerStatusRef = useRef(timerStatus);
  const timerModeRef = useRef(timerMode);
  const timeLeftRef = useRef(timeLeft);
  const pauseTimerRef = useRef(pauseTimer);
  const startTimerRef = useRef(startTimer);
  // Extension-driven changes bypass the website confirmation dialog.
  const switchModeRef = useRef(executeSwitchMode);

  useEffect(() => {
    timerStatusRef.current = timerStatus;
  });
  useEffect(() => {
    timerModeRef.current = timerMode;
  });
  useEffect(() => {
    timeLeftRef.current = timeLeft;
  });
  useEffect(() => {
    pauseTimerRef.current = pauseTimer;
    startTimerRef.current = startTimer;
    switchModeRef.current = executeSwitchMode;
  });

  const fetchExtensionWhitelist = async () => {
    const res = await requestExtension("GET_WHITELIST", {}, 1200);
    if (res && res.success && Array.isArray(res.customNavigable)) {
      setExtensionWhitelist(res.customNavigable);
    }
  };

  const handleAddWhitelistDomain = async () => {
    const domain = newWhitelistDomain.trim();
    if (!domain) return;
    setWhitelistError("");
    const res = await requestExtension("ADD_WHITELIST", { domain }, 1500);
    if (!res) {
      setWhitelistError("Extension did not respond.");
      return;
    }
    if (!res.success) {
      setWhitelistError(res.error || "Could not add site.");
      return;
    }
    if (Array.isArray(res.customNavigable)) {
      setExtensionWhitelist(res.customNavigable);
    }
    setNewWhitelistDomain("");
  };

  const handleRemoveWhitelistDomain = async (domain) => {
    setWhitelistError("");
    const res = await requestExtension("REMOVE_WHITELIST", { domain }, 1500);
    if (!res || !res.success) {
      setWhitelistError(res?.error || "Could not remove site.");
      return;
    }
    if (Array.isArray(res.customNavigable)) {
      setExtensionWhitelist(res.customNavigable);
    }
  };

  useEffect(() => {
    if (settingsOpen && extensionConnected) {
      fetchExtensionWhitelist();
    }
  }, [settingsOpen, extensionConnected]);

  useEffect(() => {
    const markConnected = () => {
      extensionConnectedRef.current = true;
      setExtensionConnected(true);
    };

    if (isExtensionInstalled()) {
      markConnected();
      fetchExtensionWhitelist();
    } else {
      pingExtension(900).then((res) => {
        if (res && res.installed !== false) {
          markConnected();
          if (Array.isArray(res.customNavigable)) {
            setExtensionWhitelist(res.customNavigable);
          } else {
            fetchExtensionWhitelist();
          }
        }
      });
    }

    const unsubscribe = addExtensionListener((event) => {
      if (event.type === EXTENSION_INSTALLED_TYPE) {
        markConnected();
        fetchExtensionWhitelist();
        return;
      }

      if (event.type === EXTENSION_ACTIVE_TAB_TYPE) {
        markConnected();
        const info = event.payload || {};
        if (info.isAllowed) {
          clearPendingAwayCheck();
          setAllowedSiteNow(info.isKairosFlow ? null : (info.hostname || "allowed site"));
        } else {
          setAllowedSiteNow(null);
          const isPageAway = typeof document !== "undefined" && (document.visibilityState === "hidden" || !document.hasFocus());
          if (isPageAway) {
            awayHandlersRef.current.commit();
          }
        }
        return;
      }

      if (event.type === "KAIROSFLOW_EXTENSION_STATE") {
        markConnected();
        const state = event.payload;
        if (!state) return;

        const currentStatus = timerStatusRef.current;
        const currentMode = timerModeRef.current;
        const incomingSessionId = state.sessionId || event.sessionId;
        const currentSessionId = getCurrentSessionId();

        // Do not let a delayed event from an older extension session reset a
        // newer website timer. Events without IDs remain compatible with
        // older extension versions.
        if (incomingSessionId && currentSessionId && incomingSessionId !== currentSessionId) {
          return;
        }

        if (state.focusActive) {
          // Extension is active and paused
          if (state.focusPaused) {
            if (currentStatus === "running") {
              if (isStrictSessionActive()) {
                showToast("Strict Mode: pause from the extension is blocked. Use an emergency pause instead.");
                return;
              }
              if (state.pausedRemaining > 0) {
                const remSecs = Math.max(0, Math.ceil(state.pausedRemaining / 1000));
                timerDeadlineRef.current = Date.now() + remSecs * 1000;
                timerLastTickAtRef.current = Date.now();
                setTimeLeft(remSecs);
              }
              if (pauseTimerRef.current) {
                pauseTimerRef.current(false);
              }
              showToast("⏸ Focus paused from extension");
            }
          } else {
            // Extension is active and running (resumed or started)
            if (currentStatus === "paused") {
              if (state.endTime > 0) {
                const remSecs = Math.max(0, Math.ceil((state.endTime - Date.now()) / 1000));
                if (remSecs > 0) {
                  timerDeadlineRef.current = Date.now() + remSecs * 1000;
                  timerLastTickAtRef.current = Date.now();
                  timerStateRef.current = {
                    ...timerStateRef.current,
                    timeLeft: remSecs,
                    totalSeconds: Math.max(timerStateRef.current.totalSeconds || 0, remSecs)
                  };
                  setTimeLeft(remSecs);
                }
              }
              if (startTimerRef.current) {
                startTimerRef.current(false);
              }
              showToast("▶ Focus resumed from extension");
            } else if (currentStatus === "idle" && currentMode === "work") {
              if (state.endTime > 0) {
                const remSecs = Math.max(0, Math.ceil((state.endTime - Date.now()) / 1000));
                if (remSecs > 0) {
                  timerDeadlineRef.current = Date.now() + remSecs * 1000;
                  timerLastTickAtRef.current = Date.now();
                  timerStateRef.current = {
                    ...timerStateRef.current,
                    timerMode: "work",
                    timeLeft: remSecs,
                    totalSeconds: remSecs
                  };
                  setTimeLeft(remSecs);
                  setTotalSeconds(remSecs);
                }
              }
              if (startTimerRef.current) {
                startTimerRef.current(false);
              }
              showToast("▶ Focus started from extension");
            }
          }
        } else {
          // Extension session ended
          const eventAction = event.action || state.action;
          if (eventAction === "FOCUS_END" && currentStatus !== "idle" && currentMode === "work") {
            if (pauseTimerRef.current) {
              pauseTimerRef.current(false);
            }
            if (switchModeRef.current) {
              switchModeRef.current("work", true);
            }
            showToast("⏹ Focus ended from extension");
          }
        }
      }
    });

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, []);

  // --- Phase 2: tab-leave detection ---
  // Leaving the tab/window during a running Focus opens an away event unless
  // Class / Background Mode is enabled for the session or the connected
  // KairosFlow extension confirms the user switched to an allowed study site.
  // "auto-pause" pauses immediately; "keep-running" lets the deadline move
  // but advanceTimerClock refuses to credit those seconds as focus. On
  // return the timer is frozen at the returned-to moment and the return
  // dialog asks whether the browsing was necessary, then Resume restarts.
  const commitAwayLeave = (capturedStartedAtMs) => {
    clearPendingAwayCheck();
    const ts = timerStateRef.current;
    if (!ts || ts.timerMode !== "work" || ts.timerStatus !== "running") return;
    if (isClassModeActive()) return;
    if (openAwayRef.current) return;
    const startedAtMs = Number.isFinite(capturedStartedAtMs) ? capturedStartedAtMs : Date.now();
    const open = {
      sessionId: focusSessionRef.current?.id || ts.sessionId || null,
      startedAt: new Date(startedAtMs).toISOString(),
      startedAtMs,
      behavior: settingsRef.current?.tabLeaveBehavior === "keep-running" ? "keep-running" : "auto-pause",
    };
    openAwayRef.current = open;
    writeStoredJson(OPEN_AWAY_STORAGE_KEY, open);
    setAllowedSiteNow(null);
    if (open.behavior === "auto-pause") {
      pauseTimerRef.current?.(false);
    }
  };

  const startAwayLeave = () => {
    const ts = timerStateRef.current;
    if (!ts || ts.timerMode !== "work" || ts.timerStatus !== "running") return;
    if (isClassModeActive()) return;
    if (openAwayRef.current) return;
    if (awayCheckTimeoutRef.current !== null) return;

    const startedAtMs = Date.now();
    if (!extensionConnectedRef.current && !isExtensionInstalled()) {
      commitAwayLeave(startedAtMs);
      return;
    }

    // Give the extension a brief window to confirm whether the user switched
    // to a whitelisted study site (e.g. Meet, Zoom, YouTube) so we never
    // falsely pause on tab-switch race conditions.
    const seq = ++awayCheckSeqRef.current;
    awayCheckTimeoutRef.current = setTimeout(() => {
      if (seq !== awayCheckSeqRef.current) return;
      awayCheckTimeoutRef.current = null;
      const isPageAway = typeof document !== "undefined" && (document.visibilityState === "hidden" || !document.hasFocus());
      if (isPageAway) {
        commitAwayLeave(startedAtMs);
      }
    }, 300);

    requestExtension("CHECK_ACTIVE_TAB", {}, 280).then((res) => {
      if (seq !== awayCheckSeqRef.current) return;
      clearPendingAwayCheck();
      if (res && res.isAllowed === true) {
        setAllowedSiteNow(res.isKairosFlow ? null : (res.hostname || "allowed site"));
        return;
      }
      const isPageAway = typeof document !== "undefined" && (document.visibilityState === "hidden" || !document.hasFocus());
      if (isPageAway) {
        commitAwayLeave(startedAtMs);
      }
    });
  };

  const returnFromAway = () => {
    clearPendingAwayCheck();
    setAllowedSiteNow(null);
    const open = openAwayRef.current;
    if (!open) return;
    const returnedAtMs = Date.now();
    const durationSeconds = Math.max(0, Math.round((returnedAtMs - (open.startedAtMs || new Date(open.startedAt).getTime())) / 1000));
    if (durationSeconds <= 0) {
      // A sub-second blur/focus pair (e.g. a transient OS focus steal) is
      // not a tab leave: undo the auto-pause and log nothing.
      openAwayRef.current = null;
      writeStoredJson(OPEN_AWAY_STORAGE_KEY, null);
      if (open.behavior === "auto-pause") startTimerRef.current?.(false);
      return;
    }
    const pending = {
      ...open,
      returnedAt: new Date(returnedAtMs).toISOString(),
      returnedAtMs,
      durationSeconds,
    };
    if (open.behavior === "keep-running") {
      // Freeze the remaining time as of the return moment (credit stays
      // suppressed while openAwayRef is set, inside pauseTimer).
      pauseTimerRef.current?.(false);
    }
    openAwayRef.current = null;
    writeStoredJson(OPEN_AWAY_STORAGE_KEY, null);
    pendingAwayRef.current = pending;
    writeStoredJson(PENDING_AWAY_STORAGE_KEY, pending);

    const activeSessionId = focusSessionRef.current?.id || timerStateRef.current?.sessionId;
    if (pending.sessionId && pending.sessionId === activeSessionId) {
      setAwayReason("");
      setAwayNote("");
      setAwayDialog(pending);
    } else {
      // Session already ended (e.g. completed) - log without a dialog.
      appendAwayEventToSession(pending.sessionId, {
        id: createAwayEventId(),
        startedAt: pending.startedAt,
        endedAt: pending.returnedAt,
        durationSeconds: pending.durationSeconds,
        reason: "unclassified",
        note: "Returned after session ended",
      });
      pendingAwayRef.current = null;
      writeStoredJson(PENDING_AWAY_STORAGE_KEY, null);
    }
  };

  const finalizeAwayDialog = () => {
    const pending = awayDialog;
    if (!pending || !awayReason) return;
    appendAwayEventToSession(pending.sessionId, {
      id: createAwayEventId(),
      startedAt: pending.startedAt,
      endedAt: pending.returnedAt,
      durationSeconds: pending.durationSeconds,
      reason: awayReason,
      note: awayNote.trim() || null,
    });
    pendingAwayRef.current = null;
    writeStoredJson(PENDING_AWAY_STORAGE_KEY, null);
    setAwayDialog(null);
    setAwayReason("");
    setAwayNote("");
    if (timerMode === "work" && focusSessionRef.current?.id === pending.sessionId) {
      startTimer();
    }
  };

  const awayHandlersRef = useRef({ start: () => {}, back: () => {}, commit: () => {} });
  useEffect(() => {
    awayHandlersRef.current = { start: startAwayLeave, back: returnFromAway, commit: commitAwayLeave };
  });

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") awayHandlersRef.current.start();
      else if (document.visibilityState === "visible") awayHandlersRef.current.back();
    };
    const handleBlur = () => awayHandlersRef.current.start();
    const handleFocus = () => awayHandlersRef.current.back();
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      clearPendingAwayCheck();
    };
  }, []);

  // Recovery after reload/navigation: a still-open away event becomes a
  // return (the user is back), and an unanswered pending one reopens.
  useEffect(() => {
    if (openAwayRef.current) {
      returnFromAway();
    } else if (pendingAwayRef.current) {
      const pending = pendingAwayRef.current;
      const activeSessionId = focusSessionRef.current?.id || timerStateRef.current?.sessionId;
      if (pending.sessionId && pending.sessionId === activeSessionId && timerStateRef.current?.timerMode === "work") {
        setAwayDialog(pending);
      } else {
        pendingAwayRef.current = null;
        writeStoredJson(PENDING_AWAY_STORAGE_KEY, null);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- YouTube Player API Helpers ---
  function initPlayer(track) {
    if (!window.YT || !window.YT.Player) return;

    if (playerRef.current) {
      try {
        playerRef.current.destroy();
      } catch (e) {}
      playerRef.current = null;
    }

    const container = document.getElementById("iframe-container-target");
    if (!container) return;
    container.innerHTML = '<div id="yt-player"></div>';

    setYtPlayerState("loading");

    const onPlayerReady = (event) => {
      // Reconcile with the real player rather than assuming a state.
      let actualState = "ready";
      try {
        const playerState = typeof event.target.getPlayerState === "function"
          ? event.target.getPlayerState()
          : -1;
        if (YOUTUBE_STATE_MAP[playerState]) actualState = YOUTUBE_STATE_MAP[playerState];
      } catch (e) {}
      setYtPlayerState(actualState === "loading" ? "ready" : actualState);
      event.target.setVolume(settings.musicVolume);
      if (isMuted) {
        event.target.mute();
      } else {
        event.target.unMute();
      }

      if (pendingPlayRef.current) {
        pendingPlayRef.current = false;
        setYtPlayerState("buffering");
        event.target.playVideo();
      }
    };

    const onPlayerStateChange = (event) => {
      // Every player event maps onto the one state machine, including
      // buffering and unstarted/cued, so the UI can never show two
      // contradictory states at once.
      setYtPlayerState(YOUTUBE_STATE_MAP[event.data] || "ready");
    };

    const onPlayerError = () => {
      setYtPlayerState("error");
      showToast("Could not load track. Video might restrict embedding.");
    };

    try {
      if (track.type === "live-channel") {
        const iframe = document.createElement("iframe");
        iframe.id = "yt-player";
        iframe.src = `https://www.youtube.com/embed/live_stream?channel=${track.id}&enablejsapi=1&autoplay=0&controls=1&rel=0&iv_load_policy=3&modestbranding=1&origin=${encodeURIComponent(window.location.origin)}`;
        iframe.allow = "autoplay; encrypted-media; picture-in-picture";
        iframe.allowFullscreen = true;
        container.appendChild(iframe);

        playerRef.current = new window.YT.Player("yt-player", {
          events: {
            "onReady": onPlayerReady,
            "onStateChange": onPlayerStateChange,
            "onError": onPlayerError
          }
        });
      } else {
        playerRef.current = new window.YT.Player("yt-player", {
          videoId: track.id,
          playerVars: {
            autoplay: 0,
            controls: 1,
            enablejsapi: 1,
            rel: 0,
            origin: window.location.origin,
            iv_load_policy: 3,
            modestbranding: 1
          },
          events: {
            "onReady": onPlayerReady,
            "onStateChange": onPlayerStateChange,
            "onError": onPlayerError
          }
        });
      }
    } catch (e) {
      console.error("Player creation error:", e);
      setYtPlayerState("error");
    }
  };

  const loadTrack = (type, id, title) => {
    if (activeTrack.id === id && ytApiReady && playerRef.current) {
      toggleMusicPlay();
      return;
    }

    const newTrack = { type, id, title };
    setActiveTrack(newTrack);
    saveSettingsObject({ ...settings, musicActiveTrack: newTrack });

    pendingPlayRef.current = true;
  };

  const toggleMusicPlay = () => {
    if (!ytApiReady || !playerRef.current || typeof playerRef.current.getPlayerState !== "function") {
      showToast("YouTube player is still loading. Please wait...");
      return;
    }

    try {
      const state = playerRef.current.getPlayerState();
      if (state === 1) {
        playerRef.current.pauseVideo();
      } else {
        playerRef.current.playVideo();
      }
    } catch (e) {
      console.error("Playback toggle failed:", e);
    }
  };

  const handleMusicVolume = (val) => {
    const vol = parseInt(val, 10);
    setVolume(vol);
    saveSettingsObject({ ...settings, musicVolume: vol });
    setAmbientVolume(vol);

    if (ytApiReady && playerRef.current && typeof playerRef.current.setVolume === "function") {
      try {
        playerRef.current.setVolume(vol);
        if (vol > 0 && isMuted) {
          setIsMuted(false);
          playerRef.current.unMute();
        }
      } catch (e) {
        console.error("Volume adjustment failed:", e);
      }
    }
  };

  const toggleMusicMute = () => {
    if (isMuted) {
      setIsMuted(false);
      const restoreVol = settings.musicVolume > 0 ? settings.musicVolume : 50;
      setVolume(restoreVol);
      setAmbientVolume(restoreVol);
      if (ytApiReady && playerRef.current && typeof playerRef.current.unMute === "function") {
        try {
          playerRef.current.unMute();
          playerRef.current.setVolume(restoreVol);
        } catch (e) {}
      }
    } else {
      setIsMuted(true);
      setVolume(0);
      setAmbientVolume(0);
      if (ytApiReady && playerRef.current && typeof playerRef.current.mute === "function") {
        try {
          playerRef.current.mute();
        } catch (e) {}
      }
    }
  };

  const toggleVideoScreen = () => {
    const newVal = !videoShown;
    setVideoShown(newVal);
    saveSettingsObject({ ...settings, musicVideoShown: newVal });
  };

  const extractYouTubeId = (url) => {
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
    const match = url.match(regExp);
    if (match && match[2].length === 11) {
      return match[2];
    }
    if (url.trim().length === 11) {
      return url.trim();
    }
    return null;
  };

  const handleCustomTrackLoad = () => {
    if (!customUrl.trim()) return;
    const videoId = extractYouTubeId(customUrl);
    if (videoId) {
      loadTrack("video", videoId, "Custom YouTube Audio");
      setCustomUrl("");
      showToast("Loading custom YouTube track...");
    } else {
      showToast("Invalid YouTube link or ID. Please check the URL.");
    }
  };

  // --- Offline Ambient Sounds & Custom Audio Handlers ---
  const handleToggleOfflineSound = (soundId) => {
    if (isPlaying && playerRef.current && typeof playerRef.current.pauseVideo === "function") {
      try {
        playerRef.current.pauseVideo();
      } catch (e) {}
    }
    stopCustomAudio();
    setIsCustomAudioPlaying(false);

    if (isOfflineSoundPlaying && activeOfflineSound === soundId) {
      stopAmbientSound();
      setIsOfflineSoundPlaying(false);
      showToast("Paused ambient sound.");
    } else {
      setActiveOfflineSound(soundId);
      saveSettingsObject({ ...settings, offlineSoundId: soundId, audioMode: "ambient" });
      playAmbientSound(soundId, volume);
      setIsOfflineSoundPlaying(true);
      const soundObj = SOUND_PRESETS.find((s) => s.id === soundId);
      showToast(`Playing ${soundObj ? soundObj.name : soundId} (Offline Ready)`);
    }
  };

  const handleDownloadSound = async (e, soundId) => {
    e.stopPropagation();
    setDownloadingSoundId(soundId);
    showToast("Generating high-fidelity .wav audio file...");
    try {
      const success = await downloadSoundFile(soundId);
      if (success) {
        showToast("✅ Audio file downloaded to your device!");
      } else {
        showToast("⚠️ Could not generate audio download.");
      }
    } catch (err) {
      console.error(err);
      showToast("⚠️ Error exporting audio file.");
    } finally {
      setDownloadingSoundId(null);
    }
  };

  const handleFilesUpload = async (filesList) => {
    if (!filesList || filesList.length === 0) return;
    const validFiles = Array.from(filesList).filter((f) =>
      f.type.startsWith("audio/") || f.name.match(/\.(mp3|wav|ogg|m4a|flac|aac|webm)$/i)
    );

    if (validFiles.length === 0) {
      showToast("⚠️ Please choose valid audio files (.mp3, .wav, .ogg, .m4a, .flac)");
      return;
    }

    showToast(`Saving ${validFiles.length} focus ${validFiles.length === 1 ? "track" : "tracks"} to offline storage...`);
    const newItems = [];
    for (const file of validFiles) {
      try {
        const saved = await saveCustomAudioFile(file);
        newItems.push(saved);
      } catch (err) {
        console.error("Error saving file:", file.name, err);
      }
    }
    if (newItems.length > 0) {
      setCustomAudioTracks((prev) => [...newItems, ...prev]);
      showToast(`✅ Added ${newItems.length} ${newItems.length === 1 ? "track" : "tracks"} to your offline library!`);
    } else {
      showToast("❌ Could not save the audio files in this browser (storage unavailable or quota exceeded).");
    }
  };

  const startCustomAudioTrack = (track) => {
    setActiveCustomTrackId(track.id);
    try {
      localStorage.setItem(CUSTOM_TRACK_STORAGE_KEY, track.id);
    } catch (e) {}
    const audio = playCustomAudio(
      track.blob,
      volume,
      (progress) => setCustomAudioProgress(progress),
      () => setIsCustomAudioPlaying(false),
      customAudioLoop,
      track.id,
      track.name
    );
    if (audio) {
      audio.onplay = () => setIsCustomAudioPlaying(true);
      audio.onpause = () => {
        if (!audio._isRecovering) {
          setIsCustomAudioPlaying(false);
        }
      };
      audio.onerror = () => {
        setIsCustomAudioPlaying(false);
        showToast("Could not play this audio file. Try another format.");
      };
    }
    setIsCustomAudioPlaying(!!audio && !audio.paused);
  };

  const handlePlayCustomAudioTrack = (track) => {
    if (isPlaying && playerRef.current && typeof playerRef.current.pauseVideo === "function") {
      try {
        playerRef.current.pauseVideo();
      } catch (e) {}
    }
    stopAmbientSound();
    setIsOfflineSoundPlaying(false);

    if (isCustomAudioPlaying && activeCustomTrackId === track.id) {
      pauseCustomAudio();
      setIsCustomAudioPlaying(false);
      showToast("Paused custom audio.");
    } else {
      startCustomAudioTrack(track);
      showToast(`Playing "${track.name}" (Offline)`);
    }
  };

  const handleSeekCustomAudio = (val) => {
    const timeSec = parseFloat(val);
    seekCustomAudio(timeSec);
    setCustomAudioProgress((prev) => ({ ...prev, currentTime: timeSec }));
  };

  const toggleCustomAudioLoop = () => {
    const nextVal = !customAudioLoop;
    setCustomAudioLoopState(nextVal);
    setCustomAudioLoop(nextVal);
    showToast(nextVal ? "Track repeat enabled" : "Track repeat disabled");
  };

  const formatStorageSize = (bytes) => {
    const value = Math.max(0, Number(bytes) || 0);
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
    if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
    return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  };

  const formatAudioTime = (sec) => {
    if (isNaN(sec) || sec <= 0) return "00:00";
    return formatDurationSeconds(sec);
  };

  const handleDeleteCustomAudioTrack = async (e, trackId) => {
    e.stopPropagation();
    if (activeCustomTrackId === trackId) {
      stopCustomAudio();
      setIsCustomAudioPlaying(false);
      setActiveCustomTrackId(null);
      try {
        localStorage.removeItem(CUSTOM_TRACK_STORAGE_KEY);
      } catch (e) {}
      setCustomAudioProgress({ currentTime: 0, duration: 0 });
    }
    try {
      await deleteCustomAudioFile(trackId);
      setCustomAudioTracks((prev) => prev.filter((t) => t.id !== trackId));
      showToast("Removed custom audio track.");
    } catch (err) {
      console.error(err);
      showToast("Failed to remove audio track.");
    }
  };

  const handleDownloadCustomTrack = (e, track) => {
    e.stopPropagation();
    if (!track || !track.blob) return;
    const url = URL.createObjectURL(track.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = track.name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    showToast(`Downloading "${track.name}"...`);
  };

  // --- Manual Session Log Form ---
  const handleManualLog = (e) => {
    e.preventDefault();
    const minutesVal = parseInt(logMinutes, 10);
    const targetDate = logDate || getLocalDateString(new Date());

    if (!targetDate || isNaN(minutesVal) || minutesVal <= 0) {
      showToast("Please enter a valid date and minutes.");
      return;
    }

    addStudyMinutes(minutesVal, targetDate, false, true, true);
    const activeTask = tasks.find((t) => t.id === activeTaskId);
    const dateForSession = new Date(`${targetDate}T12:00:00`);
    const validDate = !Number.isNaN(dateForSession.getTime()) ? dateForSession : new Date();
    const startedAt = new Date(validDate.getTime() - minutesVal * 60 * 1000).toISOString();
    const endedAt = validDate.toISOString();

    const taskTitle = logTopic.trim() || (activeTask ? activeTask.title : "Offline Study");
    const category = logCategory || (activeTask?.category || "Study");

    const manualSession = createSessionRecord({
      startedAt,
      endedAt,
      durationMinutes: minutesVal,
      focusedSeconds: minutesVal * 60,
      status: "manual",
      taskId: activeTask ? activeTask.id : null,
      taskTitle,
      category,
      source: "manual"
    });

    saveSessionHistory(upsertSession(sessionHistoryRef.current, manualSession));
    setLogMinutes("");
    setLogTopic("");
    showToast(`Logged ${minutesVal} min offline session for "${taskTitle}"!`);
  };

  // --- Task Manager CRUD Operations & Render Helper ---
  const handleAddTask = (e) => {
    e.preventDefault();
    if (!taskTitleInput.trim()) {
      showToast("Please enter a task title!");
      return;
    }

    if (editingTaskId) {
      const updatedTasks = tasks.map((task) => {
        if (task.id === editingTaskId) {
          return {
            ...task,
            title: taskTitleInput.trim(),
            estimatedPomodoros: parseInt(taskEstInput, 10) || 1,
            category: taskCatInput,
            notes: taskNotesInput.trim()
          };
        }
        return task;
      });
      saveTasksObject(updatedTasks);
      setEditingTaskId(null);
      showToast("Task updated successfully!");
    } else {
      const newTask = {
        id: Math.random().toString(36).substring(2, 9),
        title: taskTitleInput.trim(),
        estimatedPomodoros: parseInt(taskEstInput, 10) || 1,
        completedPomodoros: 0,
        completed: false,
        category: taskCatInput,
        notes: taskNotesInput.trim(),
        createdAt: new Date().toISOString()
      };
      saveTasksObject([...tasks, newTask]);
      showToast("Task added successfully!");
    }

    setTaskTitleInput("");
    setTaskEstInput(1);
    setTaskCatInput("Work");
    setTaskNotesInput("");
    setIsTaskFormOpen(false);
  };

  const handleEditTask = (task) => {
    setEditingTaskId(task.id);
    setTaskTitleInput(task.title);
    setTaskEstInput(task.estimatedPomodoros);
    setTaskCatInput(task.category || "Work");
    setTaskNotesInput(task.notes || "");
    setIsTaskFormOpen(true);
  };

  const handleDeleteTask = (id) => {
    if (confirm("Are you sure you want to delete this task?")) {
      const updatedTasks = tasks.filter((task) => task.id !== id);
      saveTasksObject(updatedTasks);
      if (activeTaskId === id) {
        saveActiveTaskId(null);
      }
      if (sessionIntentionRef.current.taskId === id) {
        updateIntention({ ...sessionIntentionRef.current, taskId: null });
      }
      showToast("Task deleted.");
    }
  };

  const handleToggleComplete = (id) => {
    const updatedTasks = tasks.map((task) => {
      if (task.id === id) {
        const nextCompleted = !task.completed;
        if (nextCompleted && activeTaskId === id) {
          saveActiveTaskId(null);
        }
        if (nextCompleted && sessionIntentionRef.current.taskId === id) {
          updateIntention({ ...sessionIntentionRef.current, taskId: null });
        }
        return {
          ...task,
          completed: nextCompleted,
          completedAt: nextCompleted ? new Date().toISOString() : null
        };
      }
      return task;
    });
    saveTasksObject(updatedTasks);
  };

  const handleSetActiveTask = (id) => {
    if (activeTaskId === id) {
      saveActiveTaskId(null);
      if (sessionIntentionRef.current.taskId === id) {
        updateIntention({ ...sessionIntentionRef.current, taskId: null });
      }
      showToast("Deselected active task.");
    } else {
      const task = tasks.find(t => t.id === id);
      if (task && task.completed) {
        showToast("Cannot activate a completed task!");
        return;
      }
      saveActiveTaskId(id);
      if (sessionIntentionRef.current.taskId && sessionIntentionRef.current.taskId !== id) {
        updateIntention({ ...sessionIntentionRef.current, taskId: id });
      }
      showToast(`Activated task: ${task ? task.title : ""}`);
    }
  };

  const renderTaskItem = (task) => {
    const isActive = activeTaskId === task.id;
    const isCompleted = task.completed;

    return (
      <div 
        key={task.id} 
        className={`task-item ${isActive ? "active" : ""} ${isCompleted ? "completed" : ""}`}
      >
        <div className="task-item-left">
          <button 
            type="button"
            className={`btn-checkbox ${isCompleted ? "checked" : ""}`}
            onClick={() => handleToggleComplete(task.id)}
            title={isCompleted ? "Mark Incomplete" : "Mark Complete"}
          >
            {isCompleted ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="check-icon">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            ) : null}
          </button>

          <div className="task-details">
            <span className="task-title-text-display">{task.title}</span>
            {task.notes && <span className="task-notes-display">{task.notes}</span>}
            <div className="task-meta">
              <span className="task-category-badge" data-category={task.category || "Work"}>
                {task.category || "Work"}
              </span>
              <span className="task-date-badge">
                {new Date(task.createdAt || Date.now()).toLocaleDateString(undefined, {month: "short", day: "numeric"})}
              </span>
            </div>
          </div>
        </div>

        <div className="task-item-right">
          <div className="task-pomodoros">
            {Array.from({ length: task.estimatedPomodoros || 1 }).map((_, idx) => {
              const isFilled = idx < (task.completedPomodoros || 0);
              return (
                <span 
                  key={idx} 
                  className={`pomodoro-dot ${isFilled ? "filled" : ""}`}
                  title={`${task.completedPomodoros || 0}/${task.estimatedPomodoros || 1} Pomodoros`}
                >
                  🍅
                </span>
              );
            })}
          </div>

          <div className="task-actions">
            {!isCompleted && (
              <button 
                type="button"
                className={`btn-action-task btn-activate-task ${isActive ? "active" : ""}`}
                onClick={() => handleSetActiveTask(task.id)}
                title={isActive ? "Deactivate" : "Activate"}
              >
                <svg viewBox="0 0 24 24" fill="currentColor" className="action-svg">
                  <polygon points="5 3 19 12 5 21 5 3"></polygon>
                </svg>
              </button>
            )}

            <button 
              type="button"
              className="btn-action-task btn-edit-task"
              onClick={() => handleEditTask(task)}
              title="Edit Task"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="action-svg">
                <path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
              </svg>
            </button>

            <button 
              type="button"
              className="btn-action-task btn-delete-task"
              onClick={() => handleDeleteTask(task.id)}
              title="Delete Task"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="action-svg">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </button>
          </div>
        </div>
      </div>
    );
  };

  const applyTimerPreset = (workVal, shortVal, longVal) => {
    if (timerMode === "work" && timerStatus !== "idle") {
      showToast("Focus settings are locked while a Focus session is active.");
      return;
    }
    if (isStrictSessionActive()) {
      showToast("Strict Mode: timer settings are locked while this Focus session is active.");
      return;
    }
    const workInput = document.getElementById("duration-work");
    const shortInput = document.getElementById("duration-short");
    const longInput = document.getElementById("duration-long");
    if (workInput) workInput.value = workVal;
    if (shortInput) shortInput.value = shortVal;
    if (longInput) longInput.value = longVal;
    showToast("Preset loaded! Click 'Save Changes' to apply.");
  };

  // --- Modal Settings Save ---
  const handleSaveSettings = (e) => {
    e.preventDefault();
    if (isStrictSessionActive()) {
      showToast("Strict Mode: timer settings are locked while this Focus session is active.");
      return;
    }

    const focusLocked = timerMode === "work" && timerStatus !== "idle";

    const workDur = focusLocked ? settings.workDuration : parseInt(e.target.elements["duration-work"].value, 10);
    const shortDur = focusLocked ? settings.shortDuration : parseInt(e.target.elements["duration-short"].value, 10);
    const longDur = focusLocked ? settings.longDuration : parseInt(e.target.elements["duration-long"].value, 10);
    const autoBreak = focusLocked ? settings.autoStartBreaks : e.target.elements["pref-auto-break"].checked;
    const autoWork = focusLocked ? settings.autoStartWork : e.target.elements["pref-auto-work"].checked;
    const soundEnabled = e.target.elements["pref-sound"].checked;
    const chimeSelected = e.target.elements["pref-chime"] ? e.target.elements["pref-chime"].value : (settings.notificationChime || "bell");
    // Notification.permission is the source of truth: without a grant the
    // checkboxes are disabled, so preserve the saved choices untouched
    // instead of persisting a misleading unchecked state.
    const permissionGranted = notificationSupported && notificationPermission === "granted";
    const browserNotifications = permissionGranted ? notifPrefs.enabled : settings.notificationsEnabled;
    const notifyFocusComplete = permissionGranted ? notifPrefs.focusComplete : settings.notifyOnFocusComplete;
    const notifyBreakComplete = permissionGranted ? notifPrefs.breakComplete : settings.notifyOnBreakComplete;
    if (
      isNaN(workDur) || workDur < 1 ||
      isNaN(shortDur) || shortDur < 1 ||
      isNaN(longDur) || longDur < 1
    ) {
      alert("Please enter valid positive numbers for durations.");
      return;
    }

    const strictEnabled = focusLocked
      ? settings.strictMode
      : e.target.elements["pref-strict-mode"]
        ? e.target.elements["pref-strict-mode"].checked
        : settings.strictMode;
    const strictEmergency = focusLocked
      ? (settings.strictEmergencyPauses ?? 2)
      : e.target.elements["pref-strict-emergency"]
        ? Math.max(0, Math.min(10, parseInt(e.target.elements["pref-strict-emergency"].value, 10) || 0))
        : (settings.strictEmergencyPauses ?? 2);
    const tabLeaveBehavior = focusLocked
      ? settings.tabLeaveBehavior
      : e.target.elements["pref-tab-leave"]
        ? e.target.elements["pref-tab-leave"].value
        : settings.tabLeaveBehavior;
    const autoZenMode = focusLocked
      ? settings.autoZenMode !== false
      : e.target.elements["pref-auto-zen"]
        ? e.target.elements["pref-auto-zen"].checked
        : settings.autoZenMode !== false;
    const hideSeconds = focusLocked
      ? settings.hideSeconds === true
      : e.target.elements["pref-hide-seconds"]
        ? e.target.elements["pref-hide-seconds"].checked
        : settings.hideSeconds === true;
    const autoFullscreen = focusLocked
      ? settings.autoFullscreen !== false
      : e.target.elements["pref-auto-fullscreen"]
        ? e.target.elements["pref-auto-fullscreen"].checked
        : settings.autoFullscreen !== false;
    const preventSleep = focusLocked
      ? settings.preventSleep !== false
      : e.target.elements["pref-prevent-sleep"]
        ? e.target.elements["pref-prevent-sleep"].checked
        : settings.preventSleep !== false;

    const updated = {
      ...settings,
      workDuration: workDur,
      shortDuration: shortDur,
      longDuration: longDur,
      autoStartBreaks: autoBreak,
      autoStartWork: autoWork,
      enableSound: soundEnabled,
      notificationChime: chimeSelected,
      notificationsEnabled: browserNotifications,
      notifyOnFocusComplete: notifyFocusComplete,
      notifyOnBreakComplete: notifyBreakComplete,
      strictMode: strictEnabled === true,
      strictEmergencyPauses: strictEmergency,
      tabLeaveBehavior: tabLeaveBehavior === "keep-running" ? "keep-running" : "auto-pause",
      autoZenMode,
      hideSeconds,
      autoFullscreen,
      preventSleep,
    };

    saveSettingsObject(updated);
    setSettingsOpen(false);

    if (timerStatus === "idle") {
      const nextDur = timerMode === "work"
        ? workDur
        : timerMode === "short"
          ? shortDur
          : longDur;
      const nextTotalSeconds = nextDur * 60;
      timerDeadlineRef.current = null;
      timerLastTickAtRef.current = Date.now();
      setTimeLeft(nextTotalSeconds);
      setTotalSeconds(nextTotalSeconds);
      setTimerStatus("idle");
      persistCurrentTimerState({
        timerMode,
        timerStatus: "idle",
        timeLeft: nextTotalSeconds,
        totalSeconds: nextTotalSeconds,
        endTime: null,
        lastTickAt: timerLastTickAtRef.current
      });
      secondsFocusedRef.current = 0;
      try {
        localStorage.setItem("Pomodoro_secondsFocused", "0");
      } catch (e) {}
      showToast("Settings saved successfully!");
    } else {
      showToast("Settings saved. Your current session will continue; new durations apply next session.");
    }
  };

  // Enter in any numeric timer field saves immediately, so the user never
  // has to scroll down to the Save button after editing a duration.
  const handleSettingsFormKeyDown = (e) => {
    if (e.key !== "Enter") return;
    const target = e.target;
    if (target?.tagName === "INPUT" && target.type === "number") {
      e.preventDefault();
      e.currentTarget.requestSubmit();
    }
  };

  const handleResetData = () => {
    if (confirm("WARNING: Are you sure you want to delete all study history and preferences? This action cannot be undone.")) {
      if (timerMode === "work" && timerStatus !== "idle") {
        notifyExtension("FOCUS_END", {
          reason: "data_reset",
          timeLeft: timeLeft,
          sessionMode: timerMode,
          mode: timerMode
        });
      }
      localStorage.removeItem("Pomodoro_stats");
      localStorage.removeItem("Pomodoro_settings");
      localStorage.removeItem("Pomodoro_sessions");
      localStorage.removeItem(ACHIEVEMENTS_STORAGE_KEY);
      localStorage.removeItem(GOAL_CELEBRATION_STORAGE_KEY);
      previouslyUnlockedIdsRef.current = new Set();
      setStats({});
      setSettings(DEFAULT_SETTINGS);
      setSessionHistory([]);
      sessionHistoryRef.current = [];
      focusSessionRef.current = null;
      focusSessionSecondsRef.current = 0;
      setVolume(DEFAULT_SETTINGS.musicVolume);
      setVideoShown(DEFAULT_SETTINGS.musicVideoShown);
      setActiveTrack(DEFAULT_SETTINGS.musicActiveTrack);
      setSettingsOpen(false);
      
      // Apply defaults immediately
      const defaultTotalSeconds = DEFAULT_SETTINGS.workDuration * 60;
      timerDeadlineRef.current = null;
      timerLastTickAtRef.current = Date.now();
      setTimeLeft(defaultTotalSeconds);
      setTotalSeconds(defaultTotalSeconds);
      setTimerStatus("idle");
      setTimerMode("work");
      clearPersistedTimerState();
      timerStateRef.current = {
        timerMode: "work",
        timerStatus: "idle",
        timeLeft: defaultTotalSeconds,
        totalSeconds: defaultTotalSeconds,
        endTime: null,
        lastTickAt: timerLastTickAtRef.current
      };
      secondsFocusedRef.current = 0;
      try {
        localStorage.setItem("Pomodoro_secondsFocused", "0");
      } catch (e) {}
      showToast("All data cleared successfully.");
    }
  };

  // --- Show Toast Notification ---
  function showToast(message) {
    setToastMessage(message);
  }

  const getNotificationStorage = () => {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage;
    } catch (e) {
      return null;
    }
  };

  async function notifyBrowser(kind, data = {}, dedupeKey = kind) {
    const notificationSettings = getNotificationSettings(settings);
    const kindSetting = {
      "focus-complete": notificationSettings.focusComplete,
      "break-complete": notificationSettings.breakComplete,
      "daily-goal": notificationSettings.dailyGoal,
      "streak-milestone": notificationSettings.streakMilestone,
    }[kind];

    if (!notificationSettings.enabled || kindSetting === false) return false;
    if (getNotificationPermission() !== "granted") return false;

    const storage = getNotificationStorage();
    const key = `KairosFlow_notification_${dedupeKey}`;
    if (!shouldNotifyForKey(key, storage, Date.now(), notificationSettings.cooldownMs)) return false;
    markNotificationShown(key, storage, Date.now());

    try {
      return await showAppNotification(
        createNotificationPayload(kind, data),
        { background: true, tag: key }
      );
    } catch (error) {
      console.warn("Browser notification failed:", error);
      return false;
    }
  }

  async function enableBrowserNotifications() {
    if (!isNotificationSupported()) {
      showToast("Browser notifications are not supported here.");
      setNotificationSupported(false);
      return;
    }

    const permission = await requestNotificationPermission();
    setNotificationPermission(permission);
    if (permission === "granted") {
      setNotifPrefs((prev) => ({ ...prev, enabled: true }));
      saveSettingsObject({ ...settings, notificationsEnabled: true });
      showToast("Browser notifications enabled.");
    } else if (permission === "denied") {
      showToast("Notifications are blocked. Allow them in your browser settings.");
    } else {
      showToast("Notification permission was not granted.");
    }
  }

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 3500);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  // Keep the controlled notification checkboxes in step with the saved
  // choices whenever settings change or the modal is reopened.
  useEffect(() => {
    setNotifPrefs({
      enabled: settings.notificationsEnabled !== false,
      focusComplete: settings.notifyOnFocusComplete !== false,
      breakComplete: settings.notifyOnBreakComplete !== false,
    });
  }, [settings.notificationsEnabled, settings.notifyOnFocusComplete, settings.notifyOnBreakComplete, settingsOpen]);

  useEffect(() => {
    const refreshNotificationState = () => {
      setNotificationSupported(isNotificationSupported());
      setNotificationPermission(getNotificationPermission());
    };

    refreshNotificationState();
    document.addEventListener("visibilitychange", refreshNotificationState);
    return () => document.removeEventListener("visibilitychange", refreshNotificationState);
  }, []);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.serviceWorker) return undefined;

    const handleNotificationAction = (event) => {
      if (event.data?.type !== "KAIROSFLOW_NOTIFICATION_ACTION") return;
      if (event.data.action === "open-stats") {
        setActiveRightTab("stats");
        setActiveDrawer("stats");
      }
    };

    navigator.serviceWorker.addEventListener("message", handleNotificationAction);
    return () => navigator.serviceWorker.removeEventListener("message", handleNotificationAction);
  }, []);

  const enterFullscreenQuietly = () => {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch?.(() => {});
    }
  };

  const exitFullscreenQuietly = () => {
    if (typeof document === "undefined") return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch?.(() => {});
    }
  };

  const isStrictFullscreenLocked = () => {
    const t = timerStateRef.current;
    const s = settingsRef.current;
    if (!t || !s) return false;
    const isFocusRunning = t.timerMode === "work" && t.timerStatus === "running";
    const isStrict = t.strictMode === true || strictSessionRef.current?.strictMode === true || focusSessionRef.current?.strictMode === true;
    const allowLeave = t.allowTabLeave === true || focusSessionRef.current?.allowTabLeave === true;
    return isFocusRunning && isStrict && s.autoFullscreen !== false && !allowLeave;
  };

  const toggleFullscreen = () => {
    if (typeof document === "undefined") return;
    if (document.fullscreenElement) {
      if (isStrictFullscreenLocked()) {
        showToast("Strict Mode: Fullscreen is locked during this Focus session. Turn on Class / Background Mode before starting if you need to exit.");
        return;
      }
      document.exitFullscreen?.().catch?.(() => {});
    } else {
      document.documentElement.requestFullscreen?.().catch?.(() => {
        showToast("Fullscreen is not available in this browser.");
      });
    }
  };

  useEffect(() => {
    const syncFullscreen = () => {
      const nowFull = Boolean(document.fullscreenElement);
      setIsFullscreen(nowFull);
      if (nowFull) {
        setStrictFullscreenWarning(false);
      } else if (isStrictFullscreenLocked()) {
        setStrictFullscreenWarning(true);
      }
    };
    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const isEditableTarget = (target) => {
      if (!target) return false;
      const tagName = target.tagName?.toLowerCase();
      return target.isContentEditable || ["input", "textarea", "select"].includes(tagName);
    };

    const handleShortcut = (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;

      if (event.key === "Escape") {
        // Strict fullscreen lock: Escape must not exit fullscreen or dismiss
        // dialogs. Note: browsers reserve Esc for exiting fullscreen, so if
        // the browser still leaves fullscreen, the fullscreenchange sync
        // above shows the "Stay in Fullscreen" prompt instead.
        if (document.fullscreenElement && isStrictFullscreenLocked()) {
          event.preventDefault();
          showToast("Strict Mode: Fullscreen is locked during this Focus session. Escape will not exit fullscreen.");
        } else if (pendingDiscard) {
          event.preventDefault();
          setPendingDiscard(null);
        } else if (strictEndRequest) {
          event.preventDefault();
          setStrictEndRequest(null);
          setStrictEndText("");
        } else if (emergencyPauseOpen) {
          event.preventDefault();
          setEmergencyPauseOpen(false);
          setEmergencyReason("");
        } else if (completedSummary) {
          event.preventDefault();
          setCompletedSummary(null);
        } else if (settingsOpen || shortcutHelpOpen) {
          event.preventDefault();
          setSettingsOpen(false);
          setShortcutHelpOpen(false);
        } else if (activeDrawer) {
          event.preventDefault();
          setActiveDrawer(null);
        } else if (intentionEditorOpen) {
          event.preventDefault();
          setIntentionEditorOpen(false);
        }
        // The away dialog intentionally has no Escape dismissal: the user
        // must classify the absence, then press Resume.
        return;
      }

      // While any of these dialogs is open, timer shortcuts must not act.
      if (pendingDiscard || strictEndRequest || emergencyPauseOpen || awayDialog || completedSummary || strictFullscreenWarning) return;

      if (isEditableTarget(event.target)) return;

      const key = event.key.toLowerCase();
      if (key === "?") {
        event.preventDefault();
        setShortcutHelpOpen(true);
        return;
      }

      if (key === " ") {
        event.preventDefault();
        handlePlayPauseToggle();
        return;
      }

      const tabByShortcut = { t: "tasks", d: "stats" };
      if (tabByShortcut[key]) {
        event.preventDefault();
        const targetTab = tabByShortcut[key];
        setActiveRightTab(targetTab);
        setActiveDrawer((prev) => (prev === targetTab ? null : targetTab));
        return;
      }
      if (key === "a") {
        event.preventDefault();
        setActiveDrawer((prev) => (prev === "audio" ? null : "audio"));
        return;
      }

      if (key === "1" || key === "2" || key === "3") {
        event.preventDefault();
        switchMode({ "1": "work", "2": "short", "3": "long" }[key]);
      } else if (key === "r") {
        event.preventDefault();
        resetTimer();
      } else if (key === "s") {
        event.preventDefault();
        skipSession();
      } else if (key === "m") {
        event.preventDefault();
        toggleMusicMute();
      } else if (key === "f") {
        event.preventDefault();
        if (document.fullscreenElement && isStrictFullscreenLocked()) {
          showToast("Strict Mode: Fullscreen is locked during this Focus session. The F shortcut is disabled until the session ends.");
          return;
        }
        toggleFullscreen();
      }
    };

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsOpen, shortcutHelpOpen, activeDrawer, intentionEditorOpen, strictFullscreenWarning, timerStatus, timerMode, pendingDiscard, strictEndRequest, emergencyPauseOpen, awayDialog, completedSummary, strictSession, sessionIntention, activeTaskId, tasks]);

  // --- Initial Mount Load ---
  useEffect(() => {
    // Check if in iframe to prevent double scrollbars
    if (typeof window !== "undefined" && window.self !== window.top) {
      document.documentElement.classList.add("in-iframe");
    }
    
    // Load YouTube API script
    if (!window.YT) {
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      const firstScriptTag = document.getElementsByTagName("script")[0];
      firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
    }

    // Bind YouTube API ready callback
    window.onYouTubeIframeAPIReady = () => {
      setYtApiReady(true);
    };

    // Set mounted state in next tick to avoid cascading renders warning
    const timer = setTimeout(() => {
      setMounted(true);
      setLogDate((prev) => prev || getLocalDateString(new Date()));
    }, 0);

    return () => {
      clearTimeout(timer);
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    };
  }, []);

  // --- Initial Firebase Synchronizer ---
  useEffect(() => {
    if (!mounted || !isLoaded) return;

    if (isSignedIn && user && !initialSyncRef.current) {
      initialSyncRef.current = true;
      
      const fetchAndSync = async () => {
        try {
          const userDocRef = doc(db, "users", user.id);
          const userDocSnap = await getDoc(userDocRef);

          let cloudSettings = {};
          let cloudStats = {};
          let cloudTasks = [];
          let cloudActiveTaskId = null;
          let cloudSessions = [];
          let cloudAchievements = [];

          if (userDocSnap.exists()) {
            const userData = userDocSnap.data();
            cloudSettings = userData.settings || {};
            cloudStats = userData.stats || {};
            cloudTasks = userData.tasks || [];
            cloudActiveTaskId = userData.activeTaskId || null;
            cloudSessions = Array.isArray(userData.sessions) ? userData.sessions : [];
            cloudAchievements = Array.isArray(userData.achievements) ? userData.achievements : [];
          }

          const localSettingsStr = localStorage.getItem("Pomodoro_settings");
          const localStatsStr = localStorage.getItem("Pomodoro_stats");
          const localTasksStr = localStorage.getItem("Pomodoro_tasks");
          const localSessions = readStoredSessions();

          let localSettings = {};
          let localStats = {};
          let localTasks = [];

          try {
            if (localSettingsStr) localSettings = JSON.parse(localSettingsStr);
          } catch (e) {
            console.error("Failed to parse local settings:", e);
          }

          try {
            if (localStatsStr) localStats = JSON.parse(localStatsStr);
          } catch (e) {
            console.error("Failed to parse local stats:", e);
          }

          try {
            if (localTasksStr) localTasks = JSON.parse(localTasksStr);
          } catch (e) {
            console.error("Failed to parse local tasks:", e);
          }

          // Merge Settings: cloud takes precedence, fallback to local, then DEFAULT_SETTINGS
          const mergedSettings = { ...DEFAULT_SETTINGS, ...localSettings, ...cloudSettings };

          // Merge Stats: merge days, take max of minutes/sessions for overlaps
          const mergedStats = { ...localStats };
          if (cloudStats) {
            for (const dateKey in cloudStats) {
              const cloudDay = typeof cloudStats[dateKey] === "object" && cloudStats[dateKey] !== null
                ? cloudStats[dateKey]
                : { minutes: cloudStats[dateKey] || 0, sessions: 0 };

              const localDay = mergedStats[dateKey]
                ? (typeof mergedStats[dateKey] === "object" && mergedStats[dateKey] !== null
                    ? mergedStats[dateKey]
                    : { minutes: mergedStats[dateKey] || 0, sessions: 0 })
                : null;

              if (!localDay) {
                mergedStats[dateKey] = cloudDay;
              } else {
                const localTrees = localDay.trees || [];
                const cloudTrees = cloudDay.trees || [];
                const combinedTrees = [...localTrees];
                
                cloudTrees.forEach((cTree) => {
                  const exists = combinedTrees.some(
                    (lTree) => lTree.plantedAt === cTree.plantedAt || lTree.id === cTree.id
                  );
                  if (!exists) {
                    combinedTrees.push(cTree);
                  }
                });

                mergedStats[dateKey] = {
                  minutes: Math.max(localDay.minutes || 0, cloudDay.minutes || 0),
                  sessions: Math.max(localDay.sessions || 0, cloudDay.sessions || 0),
                  trees: combinedTrees
                };
              }
            }
          }

          // Merge Tasks
          const mergedTasks = [...localTasks];
          cloudTasks.forEach((cTask) => {
            const idx = mergedTasks.findIndex((lTask) => lTask.id === cTask.id);
            if (idx === -1) {
              mergedTasks.push(cTask);
            } else {
              const lTask = mergedTasks[idx];
              mergedTasks[idx] = {
                ...lTask,
                ...cTask,
                completedPomodoros: Math.max(lTask.completedPomodoros || 0, cTask.completedPomodoros || 0),
                completed: lTask.completed || cTask.completed,
                completedAt: lTask.completedAt || cTask.completedAt || null
              };
            }
          });

          // Clean expired tasks immediately after merge
          const { cleaned: cleanedTasks } = cleanExpiredTasks(mergedTasks);

          const localActiveTaskId = localStorage.getItem("Pomodoro_activeTaskId") || null;
          const mergedActiveTaskId = cloudActiveTaskId || localActiveTaskId;

          // Merge Sessions
          const mergedSessions = mergeSessionHistories(localSessions, cloudSessions);

          // Update state
          setSettings(mergedSettings);
          setStats(mergedStats);
           setTasks(cleanedTasks);
           setActiveTaskId(mergedActiveTaskId);
            setSessionHistory(mergedSessions);
            sessionHistoryRef.current = mergedSessions;

           // Update local storage
          try {
            localStorage.setItem("Pomodoro_settings", JSON.stringify(mergedSettings));
            localStorage.setItem("Pomodoro_stats", JSON.stringify(mergedStats));
            localStorage.setItem("Pomodoro_tasks", JSON.stringify(cleanedTasks));
            writeStoredSessions(mergedSessions);
            if (mergedActiveTaskId) {
              localStorage.setItem("Pomodoro_activeTaskId", mergedActiveTaskId);
            } else {
              localStorage.removeItem("Pomodoro_activeTaskId");
            }

            // Merge Achievements
            let localAchievements = [];
            try {
              const rawAch = localStorage.getItem(ACHIEVEMENTS_STORAGE_KEY);
              if (rawAch) localAchievements = JSON.parse(rawAch);
            } catch (e) {}
            const mergedAchievements = Array.from(new Set([...(Array.isArray(localAchievements) ? localAchievements : []), ...cloudAchievements]));
            previouslyUnlockedIdsRef.current = new Set(mergedAchievements);
            localStorage.setItem(ACHIEVEMENTS_STORAGE_KEY, JSON.stringify(mergedAchievements));
          } catch (e) {
            console.error("Failed to save merged data to localStorage:", e);
           }

           // Sync UI states with merged settings
           if (timerStateRef.current?.timerStatus === "idle") {
             const mergedWorkSeconds = mergedSettings.workDuration * 60;
             timerDeadlineRef.current = null;
             timerLastTickAtRef.current = Date.now();
             setTimeLeft(mergedWorkSeconds);
             setTotalSeconds(mergedWorkSeconds);
             persistCurrentTimerState({
               timerMode: "work",
               timerStatus: "idle",
               timeLeft: mergedWorkSeconds,
               totalSeconds: mergedWorkSeconds,
               endTime: null,
               lastTickAt: timerLastTickAtRef.current
             });
           }
           setVolume(mergedSettings.musicVolume);
          setVideoShown(mergedSettings.musicVideoShown);
          setActiveTrack(mergedSettings.musicActiveTrack);

          // Upload merged settings/stats/tasks/sessions/achievements to Firebase
          await setDoc(userDocRef, {
            settings: mergedSettings,
            stats: mergedStats,
            tasks: cleanedTasks,
             activeTaskId: mergedActiveTaskId,
             sessions: mergedSessions,
             achievements: Array.from(previouslyUnlockedIdsRef.current || []),
            displayName: user.fullName || user.username || "Anonymous User",
            photoURL: user.imageUrl || "",
            updatedAt: new Date().toISOString()
          }, { merge: true });
        } catch (err) {
          console.error("Failed to fetch/sync from Firebase:", err);
        }
      };

      fetchAndSync();
    }
  }, [mounted, isLoaded, isSignedIn, user]);

  // --- Clean Expired Tasks Hook ---
  useEffect(() => {
    if (!mounted) return;
    const runCleanup = () => {
      setTasks((prevTasks) => {
        const { cleaned, modified } = cleanExpiredTasks(prevTasks);
        if (modified) {
          try {
            localStorage.setItem("Pomodoro_tasks", JSON.stringify(cleaned));
          } catch (e) {}
          queueFirebaseSync(null, null, cleaned, undefined);
        }
        return cleaned;
      });
    };
    
    // Run cleanup once on mount
    runCleanup();
    
    const interval = setInterval(runCleanup, 60000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);

  // --- Sign Out Cleanup ---
  useEffect(() => {
    if (mounted && isLoaded && !isSignedIn && (typeof navigator === "undefined" || navigator.onLine)) {
      if (initialSyncRef.current) {
        initialSyncRef.current = false;

        const activeTimer = timerStateRef.current?.timerStatus === "running" || timerStateRef.current?.timerStatus === "paused";
        if (activeTimer) {
          persistCurrentTimerState();
          showToast("Your sign-in session ended, but the focus timer will continue locally.");
          return;
        }
        
        // Clear local storage data to prevent leakage on shared devices
        try {
          localStorage.removeItem("Pomodoro_settings");
          localStorage.removeItem("Pomodoro_stats");
          localStorage.removeItem("Pomodoro_tasks");
          localStorage.removeItem("Pomodoro_activeTaskId");
          localStorage.removeItem(SESSION_STORAGE_KEY);
          localStorage.removeItem(ACHIEVEMENTS_STORAGE_KEY);
          localStorage.removeItem(GOAL_CELEBRATION_STORAGE_KEY);
          clearPersistedTimerState();
        } catch (e) {
          console.error(e);
        }

        // Reset to guest defaults
        setSettings(DEFAULT_SETTINGS);
        setStats({});
        setTasks([]);
        setActiveTaskId(null);
        setSessionHistory([]);
        sessionHistoryRef.current = [];
        focusSessionRef.current = null;
        focusSessionSecondsRef.current = 0;
        previouslyUnlockedIdsRef.current = new Set();
        setTimeLeft(DEFAULT_SETTINGS.workDuration * 60);
        setTotalSeconds(DEFAULT_SETTINGS.workDuration * 60);
        setVolume(DEFAULT_SETTINGS.musicVolume);
        setVideoShown(DEFAULT_SETTINGS.musicVideoShown);
        setActiveTrack(DEFAULT_SETTINGS.musicActiveTrack);
        showToast("Signed out. Local session reset.");
      }
    }
  }, [mounted, isLoaded, isSignedIn]);

  // --- KairosFlow Desktop (Tauri) Native Integrations (must run before any early return!) ---
  const isFocusSessionActive = mounted && timerMode === "work" && timerStatus !== "idle";
  const isAnyOverlayOpen = Boolean(activeDrawer !== null || settingsOpen || shortcutHelpOpen);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent("kairosflow-focus-session-change", { detail: { isFocusSessionActive } })
    );
  }, [isFocusSessionActive]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent("kairosflow-overlay-change", { detail: { isOverlayOpen: isAnyOverlayOpen } })
    );
    return () => {
      window.dispatchEvent(
        new CustomEvent("kairosflow-overlay-change", { detail: { isOverlayOpen: false } })
      );
    };
  }, [isAnyOverlayOpen]);

  const desktopFocusSession = timerMode === "work" ? focusSessionRef.current : null;
  const desktopStrictActiveNow =
    mounted &&
    timerMode === "work" &&
    timerStatus !== "idle" &&
    (strictSession.strictMode === true || desktopFocusSession?.strictMode === true);
  const desktopClassModeActiveNow =
    mounted &&
    timerMode === "work" &&
    timerStatus !== "idle" &&
    (timerStateRef.current?.allowTabLeave === true || desktopFocusSession?.allowTabLeave === true);
  const desktopActiveTaskObj = activeTaskId ? tasks.find((t) => t.id === activeTaskId) : null;

  // 1. Strict Mode Full Window Lock
  useEffect(() => {
    const desktop = typeof window !== "undefined" ? window.kairosDesktop : null;
    if (!desktop || typeof desktop.setStrictLock !== "function") return;
    const shouldLockWindow = Boolean(desktopStrictActiveNow && !desktopClassModeActiveNow);
    desktop.setStrictLock(shouldLockWindow);
    return () => {
      desktop.setStrictLock(false);
    };
  }, [desktopStrictActiveNow, desktopClassModeActiveNow]);

  // 1b. Prevent Auto Sleep while Focus Mode is running
  useEffect(() => {
    const desktop = typeof window !== "undefined" ? window.kairosDesktop : null;
    if (!desktop || typeof desktop.setPreventSleep !== "function") return;
    const shouldPreventSleep = Boolean(
      mounted &&
      timerMode === "work" &&
      timerStatus === "running" &&
      settings.preventSleep !== false
    );
    desktop.setPreventSleep(shouldPreventSleep).catch(() => {});
    return () => {
      desktop.setPreventSleep(false).catch(() => {});
    };
  }, [mounted, timerMode, timerStatus, settings.preventSleep]);

  // 2. Class Mode Local DNS Whitelist Blocker
  useEffect(() => {
    const desktop = typeof window !== "undefined" ? window.kairosDesktop : null;
    if (!desktop || typeof desktop.dnsStart !== "function") return;

    const autoEnableRaw = localStorage.getItem("kairosflow_dns_auto_enable");
    const autoEnable = autoEnableRaw === null ? true : autoEnableRaw === "true";

    if (desktopClassModeActiveNow && autoEnable) {
      let allowed = ["youtube.com", "meet.google.com", "classroom.google.com", "zoom.us", "docs.google.com", "wikipedia.org"];
      try {
        const stored = JSON.parse(localStorage.getItem("kairosflow_dns_allowed_sites") || "null");
        if (Array.isArray(stored) && stored.length > 0) allowed = stored;
      } catch {}
      desktop.dnsStart(allowed).then((res) => {
        if (res && !res.ok && res.needsAdmin) {
          window.dispatchEvent(new CustomEvent("kairosflow-open-dns-modal"));
        }
      }).catch(() => {});
    } else if (!desktopClassModeActiveNow) {
      desktop.dnsStop().catch(() => {});
    }
  }, [desktopClassModeActiveNow]);

  // 3. Sync Timer State to Windows Taskbar Progress, System Tray & Mini Floating Timer
  useEffect(() => {
    if (!mounted) return;
    const desktop = typeof window !== "undefined" ? window.kairosDesktop : null;
    if (!desktop || typeof desktop.syncTimerState !== "function") return;
    const modeMinutes =
      timerMode === "short"
        ? settings.shortDuration
        : timerMode === "long"
          ? settings.longDuration
          : settings.workDuration;
    const totalSeconds = Math.max(1, (Number(modeMinutes) || 25) * 60);
    const progress = Math.max(0, Math.min(1, (totalSeconds - timeLeft) / totalSeconds));
    desktop.syncTimerState({
      mode: timerMode === "short" ? "shortBreak" : timerMode === "long" ? "longBreak" : "work",
      timeLeft,
      totalTime: totalSeconds,
      isRunning: timerStatus === "running",
      progress,
      theme: settings.theme === "light" ? "light" : "dark",
      colorPalette: "warm-amber",
      activeTaskTitle: desktopActiveTaskObj?.title || sessionIntention?.subject || "",
      hideSeconds: Boolean(settings.hideSeconds),
    });
  }, [mounted, timerMode, timeLeft, timerStatus, settings.workDuration, settings.shortDuration, settings.longDuration, settings.theme, settings.hideSeconds, desktopActiveTaskObj, sessionIntention]);

  // 4. Listen to Global Shortcuts & Mini Floating Timer Actions
  const desktopActionHandlersRef = useRef({ toggle: handlePlayPauseToggle, reset: resetTimer });
  desktopActionHandlersRef.current = { toggle: handlePlayPauseToggle, reset: resetTimer };
  useEffect(() => {
    const desktop = typeof window !== "undefined" ? window.kairosDesktop : null;
    if (!desktop || typeof desktop.onTimerAction !== "function") return;
    return desktop.onTimerAction((action) => {
      if (action === "toggle") desktopActionHandlersRef.current.toggle();
      if (action === "reset") desktopActionHandlersRef.current.reset();
    });
  }, []);

  // --- Return early if not mounted to prevent hydration errors ---
  if (!mounted) {
    return (
      <div style={{ display: "flex", minHeight: "100vh", alignItems: "center", justifyContent: "center" }}>
        <div style={{ fontSize: "1.2rem", fontWeight: "600", color: "#9ca3af" }}>Loading Pomodoro...</div>
      </div>
    );
  }

  // --- Calculations for Timer Circle Ring ---
  const isZenActive = timerStatus === "running" && settings.autoZenMode !== false;
  const timeFormatted = settings.hideSeconds
    ? `${Math.max(1, Math.ceil(timeLeft / 60))} min`
    : formatDurationSeconds(timeLeft);
  const circumference = 552.92;
  const progressRatio = totalSeconds > 0 ? timeLeft / totalSeconds : 0;
  const strokeDashoffset = circumference - progressRatio * circumference;

  const isAnyAudioPlaying =
    (audioModeTab === "ambient" && isOfflineSoundPlaying) ||
    (audioModeTab === "youtube" && isPlaying) ||
    (audioModeTab === "custom" && isCustomAudioPlaying);

  const activeAudioLabel =
    audioModeTab === "ambient"
      ? (SOUND_PRESETS.find((s) => s.id === activeOfflineSound)?.name || "Ambient")
      : audioModeTab === "youtube"
        ? (activeTrack?.title || "YouTube Audio")
        : (customAudioTracks.find((t) => t.id === activeCustomTrackId)?.name || "My Tracks");

  const activeTaskObj = activeTaskId ? tasks.find((t) => t.id === activeTaskId) : null;
  const intentionSummaryText =
    [sessionIntention.subject, sessionIntention.chapter].filter(Boolean).join(" — ") ||
    activeTaskObj?.title ||
    "";
  const remainingTasksCount = tasks.filter((t) => !t.completed).length;

  const openZenDrawer = (drawerName) => {
    if (drawerName === "tasks" || drawerName === "stats") {
      setActiveRightTab(drawerName);
    }
    setActiveDrawer((prev) => (prev === drawerName ? null : drawerName));
  };

  const handleZenPlayPause = () => {
    if (timerStatus !== "running" && settings.autoZenMode !== false) {
      setActiveDrawer(null);
      setIntentionEditorOpen(false);
    }
    handlePlayPauseToggle();
  };

  const statsAnalytics = calculateStats();
  const activeFocusSession = timerMode === "work" ? focusSessionRef.current : null;
  const isStrictActiveNow = timerMode === "work" && timerStatus !== "idle" && (strictSession.strictMode === true || activeFocusSession?.strictMode === true);
  const isClassModeActiveNow = timerMode === "work" && timerStatus !== "idle" && (timerStateRef.current?.allowTabLeave === true || activeFocusSession?.allowTabLeave === true);
  const isFullscreenButtonLocked = isFullscreen && timerStatus === "running" && isStrictActiveNow && !isClassModeActiveNow && settings.autoFullscreen !== false;
  const emergencyRemainingNow = Math.max(0, (strictSession.emergencyTotal ?? settings.strictEmergencyPauses ?? 2) - (activeFocusSession?.emergencyPausesUsed ?? strictSession.emergencyUsed ?? 0));

  const renderWeeklyStatsChart = () => {
    const chartData = statsAnalytics.weeklyData;
    const maxVal = Math.max(...chartData.map((day) => day.mins), 60);
    const topMargin = 20;
    const chartHeight = 115;
    const leftMargin = 30;
    const chartWidth = 355;
    const colWidth = chartWidth / chartData.length;
    const barWidth = 18;

    return (
      <svg
        id="stats-chart"
        className="stats-chart-svg"
        viewBox="0 0 400 160"
        role="img"
        aria-labelledby="stats-chart-title"
      >
        <title id="stats-chart-title">Weekly focus activity from Saturday through Friday</title>
        <defs>
          <linearGradient id="barGrad" x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="var(--color-work)" stopOpacity="0.6" />
            <stop offset="100%" stopColor="var(--color-work)" stopOpacity="1" />
          </linearGradient>
        </defs>

        {[0, 1, 2, 3].map((division) => {
          const gridValue = Math.round((maxVal / 3) * division);
          const y = topMargin + chartHeight - (division / 3) * chartHeight;
          return (
            <g key={division}>
              <line className="chart-grid-line" x1={leftMargin} y1={y} x2={leftMargin + chartWidth} y2={y} />
              <text className="chart-text-y" x={leftMargin - 6} y={y + 3}>
                {formatMinutesAxis(gridValue)}
              </text>
            </g>
          );
        })}

        {chartData.map((day, index) => {
          const x = leftMargin + (index * colWidth) + (colWidth - barWidth) / 2;
          const ratio = day.mins / maxVal;
          const barHeight = Math.max(ratio * chartHeight, 2);
          const y = topMargin + chartHeight - barHeight;

          return (
            <g
              key={day.dateKey}
              className="chart-tooltip-trigger"
              tabIndex={0}
              onMouseEnter={() => setHoveredStatsBar(day)}
              onMouseLeave={() => setHoveredStatsBar(null)}
              onFocus={() => setHoveredStatsBar(day)}
              onBlur={() => setHoveredStatsBar(null)}
            >
              <title>{`${day.dayLabel}, ${day.dateKey}: ${formatMinutesLong(day.mins)}`}</title>
              <rect x={leftMargin + index * colWidth} y={topMargin} width={colWidth} height={chartHeight} fill="transparent" />
              <rect className="chart-bar-fg" x={x} y={y} width={barWidth} height={barHeight} />
              {day.mins > 0 && (
                <text className="chart-text-value" x={leftMargin + (index * colWidth) + colWidth / 2} y={Math.max(12, y - 5)}>
                  {formatMinutesShort(day.mins)}
                </text>
              )}
              <text className="chart-text-x" x={leftMargin + (index * colWidth) + colWidth / 2} y={154}>
                {day.dayLabel}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  return (
    <div className={`app-container zen-studio-app${isZenActive ? " zen-active" : ""}`}>
      {/* Header */}
      <header className="app-header zen-fade zen-hide">
        <div className="logo">
          <img src="/icon.png" alt="" className="zen-logo-img" aria-hidden="true" />
          <h1 className="logo-text">KairosFlow <span>Zen</span></h1>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className={`zen-header-pill${activeDrawer === "tasks" ? " active" : ""}`}
            onClick={() => openZenDrawer("tasks")}
            aria-keyshortcuts="T"
            title="Tasks (T)"
          >
            <span>Tasks</span>
            {remainingTasksCount > 0 && <span className="zen-pill-count">{remainingTasksCount}</span>}
          </button>

          <button
            type="button"
            className={`zen-header-pill${activeDrawer === "stats" ? " active" : ""}`}
            onClick={() => openZenDrawer("stats")}
            aria-keyshortcuts="D"
            title="My Stats (D)"
          >
            <span>Stats</span>
          </button>

          <Link href="/summary" className="header-page-link">Summary</Link>

          {/* Theme Toggle */}
          <button 
            id="theme-toggle" 
            className="btn-icon" 
            aria-label="Toggle Theme" 
            title="Toggle Theme"
            onClick={() => saveSettingsObject({ ...settings, theme: settings.theme === "light" ? "dark" : "light" })}
          >
            {/* Sun Icon (shown in dark mode) */}
            <svg className="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="5"></circle>
              <line x1="12" y1="1" x2="12" y2="3"></line>
              <line x1="12" y1="21" x2="12" y2="23"></line>
              <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
              <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
              <line x1="1" y1="12" x2="3" y2="12"></line>
              <line x1="21" y1="12" x2="23" y2="12"></line>
              <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
              <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
            </svg>
            {/* Moon Icon (shown in light mode) */}
            <svg className="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
            </svg>
          </button>
          
          {/* Settings Toggle */}
          <button 
            id="settings-toggle" 
            className="btn-icon" 
            aria-label="Open Settings" 
            title="Timer Settings"
            aria-disabled={isStrictSessionActive()}
            onClick={() => {
              if (isStrictSessionActive()) {
                showToast("Strict Mode: timer settings are locked while this Focus session is active.");
                return;
              }
              setSettingsOpen(true);
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3"></circle>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
             </svg>
           </button>

          <button
            type="button"
            className="btn-icon shortcut-help-trigger"
            aria-label="Show keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            aria-keyshortcuts="?"
            onClick={() => setShortcutHelpOpen(true)}
          >
            ?
          </button>

          {/* Clerk Auth Buttons */}
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button className="btn btn-auth btn-signin">Sign In</button>
            </SignInButton>
            <SignUpButton mode="modal">
              <button className="btn btn-auth btn-signup">Sign Up</button>
            </SignUpButton>
          </Show>
          <Show when="signed-in">
            <div className="user-button-wrapper">
              <UserButton 
                appearance={{
                  elements: {
                    userButtonTrigger: "user-button-trigger",
                    avatarBox: "user-avatar-box"
                  }
                }}
              />
            </div>
          </Show>
        </div>
      </header>

      {/* Main Zen Center Stage */}
      <main className="app-main zen-main">
        {/* Centered Minimal Timer Stage */}
        <section className="panel timer-panel zen-timer-stage">
          {/* Timer Modes Tabs */}
          <div className="timer-modes zen-fade zen-hide" role="tablist">
              <button 
                id="mode-work" 
                className={`mode-btn ${timerMode === "work" ? "active" : ""}`} 
                role="tab" 
                aria-selected={timerMode === "work"}
                onClick={() => switchMode("work")}
              >
                Focus
              </button>
              <button 
                id="mode-short" 
                className={`mode-btn ${timerMode === "short" ? "active" : ""}`} 
                role="tab" 
                aria-selected={timerMode === "short"}
                onClick={() => switchMode("short")}
              >
                Short Break
              </button>
              <button 
                id="mode-long" 
                className={`mode-btn ${timerMode === "long" ? "active" : ""}`} 
                role="tab" 
                aria-selected={timerMode === "long"}
                onClick={() => switchMode("long")}
              >
                Long Break
              </button>
            </div>

            {/* Circular Progress Ring */}
            <div className="timer-display-wrapper zen-ring-wrapper">
              <svg className="progress-ring" viewBox="0 0 200 200">
                <circle className="progress-ring-bg" cx="100" cy="100" r="88" strokeWidth="2.5"></circle>
                <circle
                  id="progress-bar"
                  className="progress-ring-fg"
                  cx="100"
                  cy="100"
                  r="88"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  transform="rotate(-90 100 100)"
                  style={{ strokeDashoffset: strokeDashoffset }}
                ></circle>
              </svg>
              <div className="timer-text-container">
                <span id="timer-status" className="timer-label" role="status" aria-live="polite">
                  {timerStatus === "running" ? (timerMode === "work" ? "Deep Focus" : "Relaxing") : timerStatus === "paused" ? "Paused" : "Ready"}
                </span>
                <span id="timer-time" className={`timer-digits${timeLeft >= 3600 && !settings.hideSeconds ? " timer-digits-long" : ""}`} aria-live="off">{timeFormatted}</span>
                {isStrictActiveNow && (
                  <span className="zen-strict-pill">Strict Mode</span>
                )}
              </div>
            </div>

            {/* Session Intention (Clean Single-Line Pill + Expandable Editor) */}
            {timerMode === "work" && (
              <div className="session-intention zen-intention-wrap">
                {timerStatus === "idle" ? (
                  <>
                    <button
                      type="button"
                      className={`zen-intention-pill${intentionEditorOpen ? " open" : ""}`}
                      onClick={() => setIntentionEditorOpen((prev) => !prev)}
                      aria-expanded={intentionEditorOpen}
                    >
                      <span className="zen-intention-dot" aria-hidden="true"></span>
                      <span className="zen-intention-pill-text">
                        {intentionSummaryText || "Set study intention (Subject / Chapter)..."}
                      </span>
                      <span className="zen-intention-edit-hint">{intentionEditorOpen ? "Done" : "Edit"}</span>
                    </button>

                    {intentionEditorOpen && (
                      <div className="zen-intention-editor animate-fade-in">
                        <div className="intention-row">
                          <input
                            type="text"
                            className="intention-input"
                            aria-label="Subject"
                            placeholder="Subject (e.g. Physics)"
                            value={sessionIntention.subject}
                            onChange={(e) => updateIntention({ ...sessionIntention, subject: e.target.value })}
                          />
                          <input
                            type="text"
                            className="intention-input"
                            aria-label="Chapter or topic"
                            placeholder="Chapter / topic (e.g. Optics)"
                            value={sessionIntention.chapter}
                            onChange={(e) => updateIntention({ ...sessionIntention, chapter: e.target.value })}
                          />
                        </div>
                        <select
                          className="custom-select intention-task-select"
                          aria-label="Pick an existing task"
                          value={sessionIntention.taskId || activeTaskId || ""}
                          onChange={(e) => {
                            const taskId = e.target.value || null;
                            saveActiveTaskId(taskId);
                            const picked = taskId ? tasks.find((t) => t.id === taskId) : null;
                            updateIntention({
                              ...sessionIntention,
                              taskId,
                              subject: picked ? picked.title : sessionIntention.subject,
                            });
                          }}
                        >
                          <option value="">Pick an existing task (optional)</option>
                          {tasks.filter((t) => !t.completed).map((task) => (
                            <option key={task.id} value={task.id}>{task.title}</option>
                          ))}
                        </select>
                        <label className="toggle-control class-mode-toggle" htmlFor="intention-class-mode">
                          <input
                            type="checkbox"
                            id="intention-class-mode"
                            checked={sessionIntention.allowTabLeave === true}
                            onChange={(e) => updateIntention({ ...sessionIntention, allowTabLeave: e.target.checked })}
                          />
                          <span className="toggle-slider"></span>
                          <span className="toggle-label">Class / Background Mode</span>
                        </label>
                        <p className="class-mode-help">
                          Timer keeps counting on allowed study sites (online classes, course sites) when you switch tabs. In KairosFlow Desktop, the built-in Local DNS Blocker automatically allows ONLY your study sites and blocks everything else.
                        </p>
                        {typeof window !== "undefined" && window.kairosDesktop && (
                          <button
                            type="button"
                            className="kf-inline-dns-btn"
                            onClick={() => window.dispatchEvent(new CustomEvent("kairosflow-open-dns-modal"))}
                          >
                            🛡️ Manage Allowed Websites (Local DNS Blocker)
                          </button>
                        )}
                      </div>
                    )}

                    {settings.strictMode && (
                      <p className="strict-note zen-fade zen-hide">Strict Mode is on: mode switching, Reset, Skip and timer settings lock during Focus.</p>
                    )}
                  </>
                ) : (
                  <div className="active-intention-banner zen-active-intention animate-fade-in">
                    <span
                      className="active-intention-text"
                      title={[activeFocusSession?.subject, activeFocusSession?.chapter].filter(Boolean).join(" — ") || ""}
                    >
                      <span className="zen-intention-dot" aria-hidden="true"></span>
                      {[activeFocusSession?.subject, activeFocusSession?.chapter].filter(Boolean).join(" — ") || activeTaskObj?.title || "Deep Focus Session"}
                    </span>
                    {isClassModeActiveNow && (
                      <span className="class-mode-badge">🎓 Class Mode</span>
                    )}
                    {!isClassModeActiveNow && allowedSiteNow && (
                      <span className="class-mode-badge">✓ {allowedSiteNow}</span>
                    )}
                    {isStrictActiveNow && (
                      <span className="strict-badge">Emergency pauses: {emergencyRemainingNow}</span>
                    )}
                    {(activeFocusSession?.awayEvents?.length || 0) > 0 && (
                      <span className="away-count-note">🚶 {activeFocusSession.awayEvents.length} away</span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Timer Controls */}
            <div className="timer-controls zen-controls">
              <button id="ctrl-reset" className="btn btn-secondary zen-dim" aria-label="Reset Timer" aria-keyshortcuts="R" title="Reset (R)" onClick={resetTimer}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"></path>
                </svg>
              </button>
              <button 
                id="ctrl-play" 
                className="btn btn-primary zen-play-btn" 
                aria-label="Start or pause timer"
                aria-keyshortcuts="Space"
                title="Start or pause (Space)"
                onClick={handleZenPlayPause}
              >
                {timerStatus === "running" ? (
                  <>
                    <svg id="pause-icon" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="6" y="4" width="4" height="16" rx="1"></rect>
                      <rect x="14" y="4" width="4" height="16" rx="1"></rect>
                    </svg>
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <svg id="play-icon" viewBox="0 0 24 24" fill="currentColor">
                      <polygon points="5 3 19 12 5 21 5 3"></polygon>
                    </svg>
                    <span>{timerStatus === "paused" ? "Resume" : timerMode === "work" ? "Start Focus" : "Start Break"}</span>
                  </>
                )}
              </button>
              <button id="ctrl-skip" className="btn btn-secondary zen-dim" aria-label="Skip Session" aria-keyshortcuts="S" title="Skip Session (S)" onClick={skipSession}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <polygon points="5 4 15 12 5 20 5 4" fill="currentColor"></polygon>
                  <line x1="19" y1="5" x2="19" y2="19"></line>
                </svg>
              </button>
              <button
                id="ctrl-fullscreen"
                type="button"
                className={`btn btn-secondary zen-dim${isFullscreen ? " btn-fullscreen-active" : ""}${isFullscreenButtonLocked ? " btn-fullscreen-locked" : ""}`}
                aria-label={isFullscreenButtonLocked ? "Fullscreen locked in Strict Mode" : isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
                aria-pressed={isFullscreen}
                aria-disabled={isFullscreenButtonLocked}
                aria-keyshortcuts="F"
                title={isFullscreenButtonLocked ? "Fullscreen locked in Strict Mode (F)" : "Fullscreen (F)"}
                onClick={toggleFullscreen}
              >
                {isFullscreen ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"></path>
                    <path d="M3 3l7 7M21 3l-7 7M3 21l7-7M21 21l-7-7"></path>
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"></path>
                  </svg>
                )}
              </button>
            </div>

            {/* Active Task Banner (shown compactly when an active task is selected) */}
            {activeTaskObj && (
              <div className="active-task-banner zen-active-task zen-fade zen-hide animate-fade-in">
                <div className="active-task-left">
                  <span className="active-task-badge" data-category={activeTaskObj.category || "Work"}>
                    {activeTaskObj.category || "Work"}
                  </span>
                  <span className="active-task-title">{activeTaskObj.title}</span>
                </div>
                <div className="active-task-right">
                  <span className="active-task-pomodoro-count">
                    🍅 {activeTaskObj.completedPomodoros} / {activeTaskObj.estimatedPomodoros}
                  </span>
                  <button 
                    type="button"
                    className="btn-complete-active-task"
                    onClick={() => handleToggleComplete(activeTaskObj.id)}
                    title="Mark Complete"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="check-svg">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                  </button>
                  <button 
                    type="button"
                    className="btn-clear-active-task"
                    onClick={() => {
                      saveActiveTaskId(null);
                      if (sessionIntentionRef.current.taskId === activeTaskObj.id) {
                        updateIntention({ ...sessionIntentionRef.current, taskId: null });
                      }
                    }}
                    title="Clear Active Task"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="clear-svg">
                      <line x1="18" y1="6" x2="6" y2="18"></line>
                      <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                  </button>
                </div>
              </div>
            )}
          </section>
      </main>

      {/* Bottom Floating Zen Bar: Compact Audio Pill + Subtle Hints */}
      <div className="zen-bottom-bar">
        <button
          id="zen-audio-pill"
          type="button"
          className={`zen-audio-pill zen-dim${isAnyAudioPlaying ? " playing" : ""}`}
          onClick={() => openZenDrawer("audio")}
          aria-keyshortcuts="A"
          title="Focus Soundscape & Music (A)"
        >
          <span className={`zen-audio-dot${isAnyAudioPlaying ? " active" : ""}`} aria-hidden="true"></span>
          <span className="zen-audio-name">{activeAudioLabel}</span>
          <span className="zen-audio-state">· {isAnyAudioPlaying ? "On" : "Off"}</span>
        </button>

        <div className="zen-bottom-right zen-fade zen-hide">
          <span className="zen-shortcut-hint">Space Start · T Tasks · D Stats · A Audio</span>
          {!(timerMode === "work" && timerStatus === "running") && (
            <Link href="/about" className="home-about-link">About</Link>
          )}
        </div>
      </div>

      {/* Drawer Backdrop */}
      {activeDrawer && (
        <div
          className="zen-drawer-backdrop"
          aria-hidden="true"
          onClick={() => setActiveDrawer(null)}
        />
      )}

      {/* Slide-Over Audio Drawer (Always mounted in DOM so YouTube IFrame keeps playing smoothly) */}
      <aside
        className={`zen-drawer zen-drawer-audio${activeDrawer === "audio" ? " open" : ""}`}
        aria-label="Focus Soundtrack and Sounds"
        aria-hidden={activeDrawer !== "audio"}
      >
        <div className="zen-drawer-header">
          <h2 className="zen-drawer-title">Focus Soundscape</h2>
          <button
            type="button"
            className="btn-icon zen-drawer-close"
            aria-label="Close Soundscape Drawer"
            onClick={() => setActiveDrawer(null)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
        <div className="zen-drawer-body">
          {/* Focus Soundtrack & Ambient Sounds Panel */}
          <section className="panel music-panel zen-drawer-panel">
            <h2 className="panel-title">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="title-icon">
                <path d="M9 18V5l12-2v13"></path>
                <circle cx="6" cy="18" r="3"></circle>
                <circle cx="18" cy="16" r="3"></circle>
              </svg>
              Focus Soundtrack & Sounds
            </h2>

            {/* Sound Mode Switcher Tabs */}
            <div className="sound-mode-tabs" role="tablist">
              <button
                type="button"
                className={`sound-tab-btn ${audioModeTab === "ambient" ? "active" : ""}`}
                onClick={() => {
                  setAudioModeTab("ambient");
                  saveSettingsObject({ ...settings, audioMode: "ambient" });
                }}
              >
                <span>🌧️ Ambient</span>
                <span className="tab-badge">Offline</span>
              </button>
              <button
                type="button"
                className={`sound-tab-btn ${audioModeTab === "youtube" ? "active" : ""}`}
                onClick={() => {
                  setAudioModeTab("youtube");
                  saveSettingsObject({ ...settings, audioMode: "youtube" });
                }}
              >
                <span>📺 YouTube</span>
                <span className="tab-badge">{isOnline ? "Online" : "Offline"}</span>
              </button>
              <button
                type="button"
                className={`sound-tab-btn ${audioModeTab === "custom" ? "active" : ""}`}
                onClick={() => {
                  setAudioModeTab("custom");
                  saveSettingsObject({ ...settings, audioMode: "custom" });
                }}
              >
                <span>📂 My Tracks</span>
                <span className="tab-badge">{customAudioTracks.length}</span>
              </button>
            </div>

            {/* TAB 1: Offline Procedural Ambient Soundscapes */}
            {audioModeTab === "ambient" && (
              <div className="soundscapes-grid">
                {SOUND_PRESETS.map((snd) => {
                  const isThisPlaying = isOfflineSoundPlaying && activeOfflineSound === snd.id;
                  const isDownloading = downloadingSoundId === snd.id;
                  return (
                    <div key={snd.id} className={`soundscape-card ${isThisPlaying ? "active" : ""}`}>
                      <div className="soundscape-header">
                        <div className="soundscape-icon-title">
                          <span className="soundscape-icon">{snd.icon}</span>
                          <div>
                            <h3 className="soundscape-title">{snd.name}</h3>
                            <p className="soundscape-desc">{snd.description}</p>
                          </div>
                        </div>
                      </div>
                      <div className="soundscape-actions">
                        <button
                          type="button"
                          className={`btn-sound-play ${isThisPlaying ? "playing" : ""}`}
                          onClick={() => handleToggleOfflineSound(snd.id)}
                        >
                          {isThisPlaying ? (
                            <>
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                                <rect x="6" y="4" width="4" height="16" rx="1"></rect>
                                <rect x="14" y="4" width="4" height="16" rx="1"></rect>
                              </svg>
                              <span>Pause</span>
                            </>
                          ) : (
                            <>
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                                <polygon points="5 3 19 12 5 21 5 3"></polygon>
                              </svg>
                              <span>Play</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          className="btn-sound-download"
                          title={`Download ${snd.name} .wav audio to your device`}
                          disabled={isDownloading}
                          onClick={(e) => handleDownloadSound(e, snd.id)}
                        >
                          {isDownloading ? (
                            "⏳"
                          ) : (
                            <>
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                                <polyline points="7 10 12 15 17 10"></polyline>
                                <line x1="12" y1="15" x2="12" y2="3"></line>
                              </svg>
                              <span>Download</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* TAB 2: YouTube Online Music */}
            {audioModeTab === "youtube" && (
              <>
                {!isOnline && (
                  <div className="offline-music-notice">
                    <span className="offline-music-notice-icon">⚡</span>
                    <div>
                      <strong>Offline Mode:</strong> YouTube streaming requires internet connection.
                      Switch to the <strong>Ambient</strong> or <strong>My Tracks</strong> tab to focus with offline audio!
                    </div>
                  </div>
                )}

                {/* Custom URL Input */}
                <div className="music-input-group">
                  <div className="input-icon-wrapper">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="search-icon">
                      <circle cx="11" cy="11" r="8"></circle>
                      <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                    </svg>
                    <input 
                      type="text" 
                      id="yt-url-input" 
                      placeholder="Paste YouTube link or Video ID..."
                      value={customUrl}
                      onChange={(e) => setCustomUrl(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") handleCustomTrackLoad(); }}
                    />
                  </div>
                  <button id="yt-load-btn" className="btn-load" onClick={handleCustomTrackLoad}>Load</button>
                </div>

                {/* Presets List */}
                <div className="music-presets">
                  {PRESETS.map((preset) => (
                    <button 
                      key={preset.id} 
                      className={`preset-btn ${activeTrack.id === preset.id ? "active" : ""}`}
                      onClick={() => loadTrack(preset.type, preset.id, preset.title)}
                      title={`${preset.title} Preset`}
                    >
                      {preset.icon} {preset.title}
                    </button>
                  ))}
                </div>

                {/* YouTube Player Wrapper */}
                <div className={`yt-player-wrapper ${videoShown ? "" : "hidden-video"} ${isPlaying ? "playing" : ""}`}>
                  <div id="player-visualizer" className="visualizer-container">
                    <div className="vinyl-record">
                      <div className="vinyl-center"></div>
                    </div>
                    <div className="bars-container">
                      <div className="bar"></div>
                      <div className="bar"></div>
                      <div className="bar"></div>
                      <div className="bar"></div>
                      <div className="bar"></div>
                      <div className="bar"></div>
                      <div className="bar"></div>
                    </div>
                    <span className="visualizer-hint">
                      {ytPlayerState === "playing"
                        ? "Playing in Audio Mode"
                        : ytPlayerState === "buffering"
                          ? "Buffering..."
                          : ytPlayerState === "loading"
                            ? "Loading..."
                            : ytPlayerState === "error"
                              ? "Could not load this track"
                              : "Paused"}
                    </span>
                  </div>

                  <div className="iframe-container">
                    <div id="iframe-container-target">
                      <div id="yt-player"></div>
                    </div>
                  </div>
                </div>

                <div className="track-info" style={{ marginTop: "10px" }}>
                  <span id="track-title" className="track-title-text">{activeTrack.title}</span>
                  <span id="track-status" className="track-status-text">{trackStatus}</span>
                </div>
              </>
            )}

            {/* TAB 3: Custom Offline User Audio Tracks */}
            {audioModeTab === "custom" && (
              <div className="custom-audio-section">
                {/* Drag & Drop Zone */}
                <label 
                  className={`audio-dropzone ${isDraggingOver ? "drag-over" : ""}`}
                  htmlFor="custom-audio-upload"
                  onDragOver={(e) => { e.preventDefault(); setIsDraggingOver(true); }}
                  onDragLeave={() => setIsDraggingOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingOver(false);
                    if (e.dataTransfer && e.dataTransfer.files) {
                      handleFilesUpload(e.dataTransfer.files);
                    }
                  }}
                >
                  <input
                    id="custom-audio-upload"
                    className="audio-upload-input"
                    type="file"
                    accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac,.aac,.webm"
                    multiple
                    aria-label="Upload focus audio tracks"
                    onChange={(e) => {
                      if (e.target.files) {
                        handleFilesUpload(e.target.files);
                      }
                      e.target.value = "";
                    }}
                  />
                  <span className="dropzone-icon" aria-hidden="true">📁</span>
                  <span className="dropzone-text">Click or Drag & Drop Focus Audio Tracks</span>
                  <span className="dropzone-subtext">Supports .mp3, .wav, .ogg, .m4a, .flac · Stored in browser for 100% offline play!</span>
                </label>

                {/* Now Playing Active Track Bar */}
                {activeCustomTrackId && (() => {
                  const currentTrack = customAudioTracks.find((t) => t.id === activeCustomTrackId);
                  if (!currentTrack) return null;
                  return (
                    <div className="custom-audio-player-bar animate-fade-in">
                      <div className="custom-player-top">
                        <div className="custom-player-title" title={currentTrack.name} aria-label={currentTrack.name} tabIndex={0}>
                          {isCustomAudioPlaying ? "▶️ Now Playing: " : "⏸️ Paused: "}
                          <strong>{currentTrack.name}</strong>
                        </div>
                        <div className="custom-player-controls">
                          <button
                            type="button"
                            className={`track-loop-btn ${customAudioLoop ? "active" : ""}`}
                            onClick={toggleCustomAudioLoop}
                            title="Toggle Repeat Loop"
                            aria-pressed={customAudioLoop}
                          >
                            {customAudioLoop ? "🔁 Loop ON" : "➡️ Loop OFF"}
                          </button>
                        </div>
                      </div>

                      {/* Seekable Progress Bar */}
                      <div className="track-progress-container">
                        <input
                          type="range"
                          className="track-progress-slider"
                          min="0"
                          max={customAudioProgress.duration || 100}
                          step="0.1"
                           value={customAudioProgress.currentTime || 0}
                           disabled={!customAudioProgress.duration}
                          onChange={(e) => handleSeekCustomAudio(e.target.value)}
                          aria-label="Track Progress Slider"
                        />
                      </div>
                      <div className="track-time-labels">
                        <span>{formatAudioTime(customAudioProgress.currentTime)}</span>
                        <span>{formatAudioTime(customAudioProgress.duration)}</span>
                      </div>
                    </div>
                  );
                })()}

                {/* Stored Offline Tracks List */}
                {customAudioTracks.length === 0 ? (
                  <p style={{ textAlign: "center", color: "var(--text-muted)", fontSize: "0.8rem", padding: "12px 0" }}>
                    No custom audio in your offline library yet. Drop your study playlists above!
                  </p>
                ) : (
                  <div className="custom-audio-list">
                    <div className="custom-audio-storage-total" style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginBottom: "4px", fontWeight: 600 }}>
                      Offline Tracks ({customAudioTracks.length}) · {formatStorageSize(customAudioTracks.reduce((sum, t) => sum + (Number(t.size) || t.blob?.size || 0), 0))} used in this browser
                    </div>
                    {customAudioTracks.map((trk) => {
                      const isThisPlaying = isCustomAudioPlaying && activeCustomTrackId === trk.id;
                      const isThisSelected = activeCustomTrackId === trk.id;
                      return (
                        <div key={trk.id} className={`custom-audio-item ${isThisSelected ? "active" : ""}`}>
                          <div className="custom-audio-info">
                            <span className="custom-audio-name" title={trk.name} aria-label={trk.name} tabIndex={0}>🎵 {trk.name}</span>
                            <span className="custom-audio-meta">{formatStorageSize(trk.size || trk.blob?.size)} · Saved in IndexedDB</span>
                          </div>
                          <div className="custom-audio-actions">
                            <button
                              type="button"
                              className={`btn btn-secondary ${isThisPlaying ? "btn-playing" : ""}`}
                              style={{ 
                                padding: "5px 10px", 
                                fontSize: "0.75rem",
                                background: isThisPlaying ? "#8b5cf6" : undefined,
                                color: isThisPlaying ? "#ffffff" : undefined
                              }}
                              onClick={() => handlePlayCustomAudioTrack(trk)}
                            >
                              {isThisPlaying ? "⏸️ Pause" : "▶️ Play"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: "5px 8px", fontSize: "0.75rem" }}
                              title="Download track back to your device"
                              onClick={(e) => handleDownloadCustomTrack(e, trk)}
                            >
                              ⬇️
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: "5px 8px", fontSize: "0.75rem", color: "#ef4444" }}
                              title="Delete track from offline storage"
                              onClick={(e) => handleDeleteCustomAudioTrack(e, trk.id)}
                            >
                              🗑️
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Soundtrack Controls & Sync Settings */}
            <div className="player-controls">
              <div className="controls-row">
                {audioModeTab === "youtube" && (
                  <button id="yt-play-btn" className="btn btn-play-music" onClick={toggleMusicPlay} disabled={ytPlayerState === "loading" || ytPlayerState === "error"} aria-label={isPlaying ? "Pause Music" : "Play Music"} title={ytPlayerState === "loading" ? "Loading..." : ytPlayerState === "buffering" ? "Buffering..." : isPlaying ? "Pause" : "Play"}>
                    {isPlaying ? (
                      <svg id="yt-pause-icon" className="control-svg" viewBox="0 0 24 24" fill="currentColor">
                        <rect x="6" y="4" width="4" height="16" rx="1"></rect>
                        <rect x="14" y="4" width="4" height="16" rx="1"></rect>
                      </svg>
                    ) : (
                      <svg id="yt-play-icon" className="control-svg" viewBox="0 0 24 24" fill="currentColor">
                        <polygon points="5 3 19 12 5 21 5 3"></polygon>
                      </svg>
                    )}
                  </button>
                )}

                {/* Master Volume Bar */}
                <div className="volume-container">
                  <button id="yt-mute-btn" className="mute-btn" onClick={toggleMusicMute} aria-label="Mute Music">
                    {isMuted || volume === 0 ? (
                      <svg id="mute-icon" className="volume-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                        <line x1="23" y1="9" x2="17" y2="15"></line>
                        <line x1="17" y1="9" x2="23" y2="15"></line>
                      </svg>
                    ) : (
                      <svg id="volume-icon" className="volume-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                        <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                      </svg>
                    )}
                  </button>
                  <input 
                    type="range" 
                    id="yt-volume-slider" 
                    min="0" 
                    max="100" 
                    value={volume} 
                    className="volume-slider" 
                    aria-label="Volume Slider"
                    onChange={(e) => handleMusicVolume(e.target.value)}
                  />
                </div>

                {/* Toggle Video (Visible for YouTube) */}
                {audioModeTab === "youtube" && (
                  <button id="yt-toggle-video" className="btn btn-video-toggle" onClick={toggleVideoScreen} title="Toggle video display screen">
                    <svg className="video-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect>
                      <line x1="8" y1="21" x2="16" y2="21"></line>
                      <line x1="12" y1="17" x2="12" y2="21"></line>
                    </svg>
                    <span id="video-toggle-label">{videoShown ? "Hide Video" : "Show Video"}</span>
                  </button>
                )}
              </div>

              {/* Sync settings */}
              <div className="sync-preferences">
                <div className="settings-group-title">Timer Sync (All Audio Modes)</div>
                <div className="toggle-group">
                  <label className="toggle-control">
                    <input 
                      type="checkbox" 
                      id="sync-auto-play" 
                      checked={settings.musicAutoPlay}
                      onChange={(e) => saveSettingsObject({ ...settings, musicAutoPlay: e.target.checked })}
                    />
                    <span className="toggle-slider"></span>
                    <span className="toggle-label">Auto-play on Focus</span>
                  </label>
                </div>
                <div className="toggle-group mt-3">
                  <label className="toggle-control">
                    <input 
                      type="checkbox" 
                      id="sync-auto-pause" 
                      checked={settings.musicAutoPause}
                      onChange={(e) => saveSettingsObject({ ...settings, musicAutoPause: e.target.checked })}
                    />
                    <span className="toggle-slider"></span>
                    <span className="toggle-label">Auto-pause on Break</span>
                  </label>
                </div>
              </div>
            </div>
          </section>
        </div>
      </aside>

      {/* Slide-Over Tasks & Stats Drawer */}
      <aside
        className={`zen-drawer zen-drawer-dashboard${activeDrawer === "tasks" || activeDrawer === "stats" ? " open" : ""}`}
        aria-label="Tasks and Statistics"
        aria-hidden={activeDrawer !== "tasks" && activeDrawer !== "stats"}
      >
        <div className="zen-drawer-header">
          <h2 className="zen-drawer-title">{activeRightTab === "tasks" ? "Study Tasks" : "My Focus Stats"}</h2>
          <button
            type="button"
            className="btn-icon zen-drawer-close"
            aria-label="Close Drawer"
            onClick={() => setActiveDrawer(null)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
        <div className="zen-drawer-body">
          <section className="panel dashboard-panel zen-drawer-panel">
          <div className="dashboard-header-container">
            <div className="dashboard-tabs" role="tablist" aria-label="Productivity dashboard">
              <button 
                type="button"
                className={`dashboard-tab-btn ${activeRightTab === "tasks" ? "active" : ""}`}
                role="tab"
                aria-selected={activeRightTab === "tasks"}
                aria-keyshortcuts="T"
                onClick={() => setActiveRightTab("tasks")}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="tab-icon">
                  <rect x="3" y="4" width="18" height="15" rx="2" ry="2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"></rect>
                  <line x1="9" y1="9" x2="15" y2="9" strokeWidth="2" strokeLinecap="round"></line>
                  <line x1="9" y1="13" x2="15" y2="13" strokeWidth="2" strokeLinecap="round"></line>
                </svg>
                Tasks
              </button>
              <button 
                type="button"
                className={`dashboard-tab-btn ${activeRightTab === "stats" ? "active" : ""}`}
                role="tab"
                aria-selected={activeRightTab === "stats"}
                aria-keyshortcuts="D"
                onClick={() => setActiveRightTab("stats")}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="tab-icon">
                  <path d="M18 20V10M12 20V4M6 20v-6"></path>
                </svg>
                My Stats
              </button>
            </div>
          </div>

          {activeRightTab === "stats" && (
            <>
              {/* Quick Stats Grid */}
              <div className="quick-stats-grid">
                <div className="stat-card">
                  <span className="stat-value">{formatMinutesShort(statsAnalytics.todayMinutes)}</span>
                  <span className="stat-label">Studied Today</span>
                </div>
                <div className="stat-card">
                  <span className="stat-value">{statsAnalytics.sessionsToday}</span>
                  <span className="stat-label">Sessions Completed</span>
                </div>
                <div className="stat-card">
                  <span className="stat-value" title={`${formatMinutesLong(statsAnalytics.weeklyAverage)} (${statsAnalytics.elapsedWeekDays} day${statsAnalytics.elapsedWeekDays === 1 ? "" : "s"} elapsed this Sat-Fri week)`}>{formatMinutesShort(statsAnalytics.weeklyAverage)}</span>
                  <span className="stat-label">Daily Average (This Week)</span>
                </div>
              </div>

              <div className="chart-section" aria-labelledby="weekly-focus-chart-heading">
                <div className="chart-header">
                  <span id="weekly-focus-chart-heading" className="chart-title">Weekly Focus (Sat - Fri)</span>
                  <span className="chart-subtitle">
                    {hoveredStatsBar ? (
                      <>
                        <span style={{ color: "var(--color-short)" }}>
                          {hoveredStatsBar.dayLabel} ({hoveredStatsBar.dateKey}):
                        </span>{" "}
                        <strong>{formatMinutesLong(hoveredStatsBar.mins)}</strong>
                      </>
                    ) : (
                      `Total: ${formatMinutesLong(statsAnalytics.totalMins7Days)}`
                    )}
                  </span>
                </div>
                <div className="chart-wrapper">
                  {renderWeeklyStatsChart()}
                </div>
              </div>

              {/* Honest distraction stats (Phase 2D) */}
              <div className="chart-section honest-stats-panel" aria-labelledby="honest-stats-title">
                <div className="chart-header">
                  <span id="honest-stats-title" className="chart-title">Tab Leaves &amp; Focus Purity</span>
                </div>
                <div className="honest-stats-grid">
                  <div>
                    <span className="honest-stats-value">{statsAnalytics.honest.today.leaveCount}</span>
                    <span className="honest-stats-label">Tab leaves today</span>
                    <span className="honest-stats-sub">
                      Away {formatDurationSeconds(statsAnalytics.honest.today.awaySeconds)} · Necessary {formatDurationSeconds(statsAnalytics.honest.today.necessarySeconds)} · Unnecessary {formatDurationSeconds(statsAnalytics.honest.today.unnecessarySeconds)}
                    </span>
                  </div>
                  <div>
                    <span className="honest-stats-value">{statsAnalytics.honest.week.leaveCount}</span>
                    <span className="honest-stats-label">Tab leaves this week</span>
                    <span className="honest-stats-sub">
                      Away {formatDurationSeconds(statsAnalytics.honest.week.awaySeconds)} · Necessary {formatDurationSeconds(statsAnalytics.honest.week.necessarySeconds)} · Unnecessary {formatDurationSeconds(statsAnalytics.honest.week.unnecessarySeconds)}
                    </span>
                  </div>
                  <div>
                    <span className="honest-stats-value">{statsAnalytics.honest.today.purityPercent === null ? "—" : `${statsAnalytics.honest.today.purityPercent}%`}</span>
                    <span className="honest-stats-label">Focus purity today</span>
                    <span className="honest-stats-sub">
                      This week {statsAnalytics.honest.week.purityPercent === null ? "—" : `${statsAnalytics.honest.week.purityPercent}%`} · focused ÷ (focused + away)
                      {(statsAnalytics.honest.today.classSeconds > 0 || statsAnalytics.honest.week.classSeconds > 0) && (
                        <> · Class mode: {formatDurationSeconds(statsAnalytics.honest.today.classSeconds)} today / {formatDurationSeconds(statsAnalytics.honest.week.classSeconds)} week</>
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* Manual Log Section */}
              <div className="manual-log-section">
                <h3 className="section-subtitle">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="subtitle-icon">
                    <path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
                  </svg>
                  Log Offline / Adjust Study Time
                </h3>
                <form id="manual-log-form" className="manual-form" onSubmit={handleManualLog}>
                  <div className="form-group-row">
                    <div className="form-control-wrap">
                      <label htmlFor="log-date">Date</label>
                      <input 
                        type="date" 
                        id="log-date" 
                        required 
                        value={logDate}
                        max={getLocalDateString(new Date())}
                        onChange={(e) => setLogDate(e.target.value)}
                      />
                    </div>
                    <div className="form-control-wrap">
                      <label htmlFor="log-minutes">Duration (mins)</label>
                      <input 
                        type="number" 
                        id="log-minutes" 
                        min="1" 
                        max="1440" 
                        placeholder="e.g. 45" 
                        required
                        value={logMinutes}
                        onChange={(e) => setLogMinutes(e.target.value)}
                      />
                    </div>
                    <div className="form-control-wrap">
                      <label htmlFor="log-category">Category</label>
                      <select
                        id="log-category"
                        className="custom-select"
                        value={logCategory}
                        onChange={(e) => setLogCategory(e.target.value)}
                      >
                        <option value="Study">Study</option>
                        <option value="Reading">Reading</option>
                        <option value="Work">Work</option>
                        <option value="Personal">Personal</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-group-row">
                    <div className="form-control-wrap" style={{ flex: 1 }}>
                      <label htmlFor="log-topic">Topic / Activity (optional)</label>
                      <input
                        type="text"
                        id="log-topic"
                        placeholder={
                          tasks.find((t) => t.id === activeTaskId)
                            ? `e.g. ${tasks.find((t) => t.id === activeTaskId).title}`
                            : "e.g. Offline Reading, Chapter 4..."
                        }
                        value={logTopic}
                        onChange={(e) => setLogTopic(e.target.value)}
                      />
                    </div>
                    <button type="submit" className="btn btn-primary btn-submit">
                      Log Time
                    </button>
                  </div>
                </form>
              </div>

              <div className="stats-next-step">
                <div>
                  <strong>Need more detail?</strong>
                  <span>Open Advanced Analytics for trends, breakdowns, heatmaps, or exports.</span>
                </div>
                <div className="stats-next-step-actions">
                  <Link href="/analytics" className="btn btn-secondary">Open Analytics</Link>
                </div>
              </div>
            </>
          )}

          {activeRightTab === "tasks" && (
            <div className="tasks-section animate-fade-in">
              <div className="tasks-header">
                <div className="tasks-header-info">
                  <span className="tasks-subtitle">My Tasks</span>
                  <span className="tasks-count-info">
                    {tasks.filter(t => !t.completed).length} remaining / {tasks.length} total
                  </span>
                </div>
                <button 
                  type="button"
                  className={`btn-add-task-toggle ${isTaskFormOpen ? "active" : ""}`}
                  onClick={() => {
                    setIsTaskFormOpen(!isTaskFormOpen);
                    setEditingTaskId(null);
                    setTaskTitleInput("");
                    setTaskEstInput(1);
                    setTaskCatInput("Work");
                    setTaskNotesInput("");
                  }}
                >
                  {isTaskFormOpen ? "Cancel" : "Add Task"}
                </button>
              </div>

              {/* Task Add / Edit Form */}
              {isTaskFormOpen && (
                <form onSubmit={handleAddTask} className="task-form-card animate-fade-in">
                  <div className="form-group-column">
                    <label htmlFor="task-title">Task Title</label>
                    <input 
                      type="text" 
                      id="task-title" 
                      placeholder="What are you working on?" 
                      required 
                      value={taskTitleInput}
                      onChange={(e) => setTaskTitleInput(e.target.value)}
                    />
                  </div>

                  <div className="form-row-double">
                    <div className="form-group-column">
                      <label htmlFor="task-category">Category</label>
                      <select 
                        id="task-category"
                        value={taskCatInput}
                        onChange={(e) => setTaskCatInput(e.target.value)}
                        className="custom-select"
                      >
                        <option value="Work">Work</option>
                        <option value="Study">Study</option>
                        <option value="Personal">Personal</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>

                    <div className="form-group-column">
                      <label>Est. Pomodoros (🍅)</label>
                      <div className="est-pomodoro-selector">
                        {[1, 2, 3, 4, 5].map((num) => (
                          <button
                            key={num}
                            type="button"
                            className={`est-pomodoro-btn ${taskEstInput === num ? "active" : ""}`}
                            onClick={() => setTaskEstInput(num)}
                          >
                            {num}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="form-group-column">
                    <label htmlFor="task-notes">Notes (optional)</label>
                    <input 
                      type="text" 
                      id="task-notes" 
                      placeholder="Add details or notes..." 
                      value={taskNotesInput}
                      onChange={(e) => setTaskNotesInput(e.target.value)}
                    />
                  </div>

                  <button type="submit" className="btn btn-primary btn-submit-task">
                    {editingTaskId ? "Update Task" : "Create Task"}
                  </button>
                </form>
              )}

              {/* Task List */}
              {tasks.length === 0 ? (
                <div className="tasks-empty animate-fade-in">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="empty-icon">
                    <rect x="3" y="4" width="18" height="15" rx="2" ry="2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"></rect>
                    <line x1="9" y1="9" x2="15" y2="9" strokeWidth="2" strokeLinecap="round"></line>
                    <line x1="9" y1="13" x2="15" y2="13" strokeWidth="2" strokeLinecap="round"></line>
                  </svg>
                  <p>No tasks yet. Click &quot;Add Task&quot; to start planning and tracking your work!</p>
                </div>
              ) : (
                <div className="tasks-list scrollable-container">
                  {/* Active / Incomplete Tasks first */}
                  {tasks.filter(t => !t.completed).map((task) => renderTaskItem(task))}
                  
                  {/* Completed Tasks section */}
                  {tasks.filter(t => t.completed).length > 0 && (
                    <div className="completed-divider">
                      <span>Completed Tasks</span>
                    </div>
                  )}
                  {tasks.filter(t => t.completed).map((task) => renderTaskItem(task))}
                </div>
              )}
            </div>
          )}

          {/* Focus Forest tab view has been removed */}
        </section>
        </div>
      </aside>

      {strictFullscreenWarning && !strictEndRequest && (
        <div
          id="strict-fullscreen-modal"
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="strict-fullscreen-title"
        >
          <div className="modal-card discard-session-card">
            <div className="modal-header">
              <h2 id="strict-fullscreen-title" className="modal-headline">Stay in Fullscreen 🔒</h2>
            </div>
            <div className="modal-body">
              <p className="discard-session-text">
                Strict Mode is active and Class / Background Mode is off. Return to Fullscreen to continue your focus session without distractions.
              </p>
            </div>
            <div className="modal-footer discard-session-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setStrictEndText("");
                  setStrictEndRequest({ kind: "reset" });
                }}
              >
                End session early
              </button>
              <button
                type="button"
                className="btn btn-primary away-resume-btn"
                autoFocus
                onClick={() => {
                  enterFullscreenQuietly();
                  setStrictFullscreenWarning(false);
                }}
              >
                Return to Fullscreen
              </button>
            </div>
          </div>
        </div>
      )}

      {strictEndRequest && (
        <div
          id="strict-end-modal"
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="strict-end-title"
        >
          <div className="modal-card discard-session-card">
            <div className="modal-header">
              <h2 id="strict-end-title" className="modal-headline">Strict Mode is on 🔒</h2>
            </div>
            <div className="modal-body">
              <p className="discard-session-text">
                Mode switching, Reset, Skip and timer settings are locked during this Focus session. To end the session early, type <strong>END</strong> below. Your focused time so far will be kept as an {strictEndRequest.kind === "skip" ? "skipped" : "abandoned"} session.
              </p>
              <input
                type="text"
                className="intention-input strict-end-input"
                aria-label="Type END to confirm ending the session early"
                placeholder="Type END to confirm"
                value={strictEndText}
                autoFocus
                onChange={(e) => setStrictEndText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && strictEndText.trim().toUpperCase() === "END") {
                    const action = strictEndRequest;
                    setStrictEndRequest(null);
                    setStrictEndText("");
                    if (action.kind === "switch") executeSwitchMode(action.mode, true);
                    else if (action.kind === "reset") executeResetTimer();
                    else executeSkipSession();
                  }
                }}
              />
            </div>
            <div className="modal-footer discard-session-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => { setStrictEndRequest(null); setStrictEndText(""); }}
              >
                Keep focusing
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={strictEndText.trim().toUpperCase() !== "END"}
                onClick={() => {
                  const action = strictEndRequest;
                  setStrictEndRequest(null);
                  setStrictEndText("");
                  if (action.kind === "switch") executeSwitchMode(action.mode, true);
                  else if (action.kind === "reset") executeResetTimer();
                  else executeSkipSession();
                }}
              >
                End session early
              </button>
            </div>
          </div>
        </div>
      )}

      {emergencyPauseOpen && (
        <div
          id="emergency-pause-modal"
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="emergency-pause-title"
        >
          <div className="modal-card discard-session-card">
            <div className="modal-header">
              <h2 id="emergency-pause-title" className="modal-headline">Emergency pause</h2>
            </div>
            <div className="modal-body">
              <p className="discard-session-text">
                Strict Mode allows a limited number of emergency pauses per session. Remaining after this one: {Math.max(0, emergencyRemainingNow - 1)} of {strictSession.emergencyTotal ?? 2}. Please give a short reason.
              </p>
              <input
                type="text"
                className="intention-input strict-end-input"
                aria-label="Reason for emergency pause"
                placeholder="Short reason (e.g. phone call)"
                value={emergencyReason}
                autoFocus
                onChange={(e) => setEmergencyReason(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && emergencyReason.trim()) submitEmergencyPause(); }}
              />
            </div>
            <div className="modal-footer discard-session-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => { setEmergencyPauseOpen(false); setEmergencyReason(""); }}
              >
                Keep focusing
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={!emergencyReason.trim()}
                onClick={submitEmergencyPause}
              >
                Pause session
              </button>
            </div>
          </div>
        </div>
      )}

      {awayDialog && (
        <div
          id="away-return-modal"
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="away-return-title"
        >
          <div className="modal-card discard-session-card">
            <div className="modal-header">
              <h2 id="away-return-title" className="modal-headline">Welcome back</h2>
            </div>
            <div className="modal-body">
              <p className="discard-session-text">
                You were away for <strong>{formatDurationSeconds(awayDialog.durationSeconds)}</strong>. That time was not counted as focus time. Was the browsing necessary?
              </p>
              <div className="away-reason-options" role="radiogroup" aria-label="Was this browsing necessary?">
                <label className="away-reason-option">
                  <input
                    type="radio"
                    name="away-reason"
                    value="necessary"
                    checked={awayReason === "necessary"}
                    onChange={() => setAwayReason("necessary")}
                  />
                  <span>Necessary</span>
                </label>
                <label className="away-reason-option">
                  <input
                    type="radio"
                    name="away-reason"
                    value="unnecessary"
                    checked={awayReason === "unnecessary"}
                    onChange={() => setAwayReason("unnecessary")}
                  />
                  <span>Unnecessary</span>
                </label>
              </div>
              <input
                type="text"
                className="intention-input strict-end-input"
                aria-label="Optional note about this absence"
                placeholder="Optional note (e.g. checked messages)"
                value={awayNote}
                onChange={(e) => setAwayNote(e.target.value)}
              />
            </div>
            <div className="modal-footer discard-session-footer">
              <button
                type="button"
                className="btn btn-primary away-resume-btn"
                disabled={!awayReason}
                onClick={finalizeAwayDialog}
              >
                Resume
              </button>
            </div>
          </div>
        </div>
      )}

      {completedSummary && (
        <div
          id="session-summary-modal"
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="session-summary-title"
        >
          <div className="modal-card discard-session-card">
            <div className="modal-header">
              <h2 id="session-summary-title" className="modal-headline">Session complete 🎉</h2>
            </div>
            <div className="modal-body">
              {(completedSummary.subject || completedSummary.chapter || completedSummary.taskTitle) && (
                <p className="discard-session-text">
                  {[completedSummary.subject, completedSummary.chapter].filter(Boolean).join(" — ") || completedSummary.taskTitle}
                </p>
              )}
              <dl className="session-summary-list">
                {completedSummary.allowTabLeave && (
                  <div><dt>Mode</dt><dd>🎓 Class / Background Mode</dd></div>
                )}
                <div><dt>Planned time</dt><dd>{formatDurationMinutes(completedSummary.plannedMinutes)}</dd></div>
                <div><dt>Actual focused time</dt><dd>{formatDurationSeconds(completedSummary.focusedSeconds)}</dd></div>
                <div><dt>Away time</dt><dd>{formatDurationSeconds(completedSummary.awaySeconds)}</dd></div>
                <div><dt>Distractions</dt><dd>{completedSummary.distractions} (Necessary {formatDurationSeconds(completedSummary.necessarySeconds)} · Unnecessary {formatDurationSeconds(completedSummary.unnecessarySeconds)})</dd></div>
                <div><dt>Focus purity</dt><dd>{completedSummary.purityPercent === null ? "—" : `${completedSummary.purityPercent}%`}</dd></div>
              </dl>
            </div>
            <div className="modal-footer discard-session-footer">
              <button
                type="button"
                className="btn btn-primary away-resume-btn"
                autoFocus
                onClick={() => setCompletedSummary(null)}
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingDiscard && (
        <div
          id="discard-session-modal"
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="discard-session-title"
        >
          <div className="modal-card discard-session-card">
            <div className="modal-header">
              <h2 id="discard-session-title" className="modal-headline">Discard this session?</h2>
            </div>
            <div className="modal-body">
              <p className="discard-session-text">
                {pendingDiscard.kind === "switch"
                  ? `Switching to ${pendingDiscard.mode === "work" ? "Focus" : pendingDiscard.mode === "short" ? "Short Break" : "Long Break"} will discard the ${timerMode === "work" ? "Focus" : "Break"} session in progress (${formatDurationSeconds(timeLeft)} left).`
                  : pendingDiscard.kind === "reset"
                    ? `Resetting will discard this session (${formatDurationSeconds(timeLeft)} left) and restore the full duration.`
                    : `Skipping will discard this session (${formatDurationSeconds(timeLeft)} left) and move on. Focused time so far is kept in your history as a skipped session.`}
              </p>
            </div>
            <div className="modal-footer discard-session-footer">
              <button
                type="button"
                className="btn btn-secondary discard-keep-btn"
                autoFocus
                onClick={() => setPendingDiscard(null)}
              >
                Keep session
              </button>
              <button
                type="button"
                className="btn btn-danger discard-confirm-btn"
                onClick={() => {
                  const action = pendingDiscard;
                  setPendingDiscard(null);
                  if (action.kind === "switch") executeSwitchMode(action.mode, true);
                  else if (action.kind === "reset") executeResetTimer();
                  else executeSkipSession();
                }}
              >
                Discard session
              </button>
            </div>
          </div>
        </div>
      )}

      {shortcutHelpOpen && (
        <div
          id="shortcut-help-modal"
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcut-help-title"
          onClick={(e) => { if (e.target.id === "shortcut-help-modal") setShortcutHelpOpen(false); }}
        >
          <div className="modal-card shortcut-help-card">
            <div className="modal-header">
              <h2 id="shortcut-help-title" className="modal-headline">Keyboard Shortcuts</h2>
              <button type="button" className="btn-icon modal-close-btn" aria-label="Close keyboard shortcuts" onClick={() => setShortcutHelpOpen(false)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
            <div className="shortcut-list">
              {[
                ["Space", "Start or pause timer"],
                ["R", "Reset timer"],
                ["S", "Skip session"],
                ["1 / 2 / 3", "Focus / short break / long break"],
                ["M", "Mute or unmute audio"],
                ["F", "Toggle fullscreen (locked in Strict Mode)"],
                ["T / D", "Toggle Tasks / Stats drawer"],
                ["A", "Toggle Audio drawer"],
                ["?", "Open this help"],
                ["Escape", "Close an open dialog (locked in Strict fullscreen)"],
              ].map(([key, description]) => (
                <div key={key} className="shortcut-row">
                  <kbd>{key}</kbd>
                  <span>{description}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal (conditional rendering overlay) */}
      <div 
        id="settings-modal" 
        className={`modal-overlay ${settingsOpen ? "" : "hidden"}`} 
        role="dialog" 
        aria-modal="true" 
        aria-labelledby="modal-title"
        onClick={(e) => { if (e.target.id === "settings-modal") setSettingsOpen(false); }}
      >
        <div className="modal-card settings-modal-card">
          <div className="modal-header">
            <h2 id="modal-title" className="modal-headline">Timer Settings</h2>
            <button 
              id="settings-close" 
              className="btn-icon modal-close-btn" 
              aria-label="Close Settings"
              onClick={() => setSettingsOpen(false)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
          <form id="settings-form" onSubmit={handleSaveSettings} onKeyDown={handleSettingsFormKeyDown}>
            <div className="modal-body">
              {isFocusSessionActive && (
                <div className="focus-settings-locked-banner" role="status">
                  🔒 Focus session is active — all focus settings are locked until you end or finish this session.
                </div>
              )}
              <div className="settings-two-col">
                <div className="settings-col">
              {/* Session Durations */}
              <div className={`settings-section${isFocusSessionActive ? " settings-section-locked" : ""}`}>
                <h3 className="settings-group-title">Session Durations (minutes)</h3>
                <div className="settings-grid">
                  <div className="form-group">
                    <label htmlFor="duration-work">Focus Mode</label>
                    <input type="number" id="duration-work" name="duration-work" min="1" max="180" defaultValue={settings.workDuration} disabled={isFocusSessionActive} />
                  </div>
                  <div className="form-group">
                    <label htmlFor="duration-short">Short Break</label>
                    <input type="number" id="duration-short" name="duration-short" min="1" max="60" defaultValue={settings.shortDuration} disabled={isFocusSessionActive} />
                  </div>
                  <div className="form-group">
                    <label htmlFor="duration-long">Long Break</label>
                    <input type="number" id="duration-long" name="duration-long" min="1" max="120" defaultValue={settings.longDuration} disabled={isFocusSessionActive} />
                  </div>
                </div>
                <p className="settings-help-text">
                  Press <kbd>Enter</kbd> in a duration field to save instantly — no need to scroll to Save.
                </p>
              </div>

              {/* Timer Presets Section */}
              <div className={`settings-section${isFocusSessionActive ? " settings-section-locked" : ""}`}>
                <h3 className="settings-group-title">Quick Presets</h3>
                <div className="timer-presets-container">
                  <table className="presets-table">
                    <thead>
                      <tr>
                        <th>Focus</th>
                        <th>Short Break</th>
                        <th>Long Break</th>
                      </tr>
                    </thead>
                    <tbody>
                      {TIMER_PRESETS.map((preset, idx) => (
                        <tr
                          key={idx}
                          className={`preset-row${isFocusSessionActive ? " preset-row-disabled" : ""}`}
                          aria-disabled={isFocusSessionActive}
                          onClick={() => applyTimerPreset(preset.work, preset.short, preset.long)}
                        >
                          <td>
                            <span className="preset-val">{formatDurationSeconds(preset.work * 60)}</span>
                            <span className="preset-desc-label">{preset.workLabel}</span>
                          </td>
                          <td>
                            <span className="preset-val">{formatDurationSeconds(preset.short * 60)}</span>
                            <span className="preset-desc-label">{preset.shortLabel}</span>
                          </td>
                          <td>
                            <span className="preset-val">{formatDurationSeconds(preset.long * 60)}</span>
                            <span className="preset-desc-label">{preset.longLabel}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
                </div>
                <div className="settings-col">
              <div className="settings-section analytics-settings-section">
                <h3 className="settings-group-title">Analytics</h3>
                <p className="settings-help-text">
                  Keep detailed reports out of My Stats. Open them only when you need trends, breakdowns, heatmaps, or an export.
                </p>
                <button
                  type="button"
                  className="btn btn-secondary settings-analytics-btn"
                  onClick={() => {
                    setSettingsOpen(false);
                    router.push("/analytics");
                  }}
                >
                  Show advanced analytics
                </button>
              </div>

              {/* Preferences */}
              <div className="settings-section">
                <h3 className="settings-group-title">Preferences</h3>
                <div className="toggle-group">
                  <label className="toggle-control">
                    <input type="checkbox" id="pref-auto-break" name="pref-auto-break" defaultChecked={settings.autoStartBreaks} disabled={isFocusSessionActive} />
                    <span className="toggle-slider"></span>
                    <span className="toggle-label">Auto-start Breaks</span>
                  </label>
                </div>
                <div className="toggle-group mt-3">
                  <label className="toggle-control">
                    <input type="checkbox" id="pref-auto-work" name="pref-auto-work" defaultChecked={settings.autoStartWork} disabled={isFocusSessionActive} />
                    <span className="toggle-slider"></span>
                    <span className="toggle-label">Auto-start Focus</span>
                  </label>
                </div>
                <div className="toggle-group mt-3">
                  <label className="toggle-control">
                    <input type="checkbox" id="pref-sound" name="pref-sound" defaultChecked={settings.enableSound} />
                    <span className="toggle-slider"></span>
                    <span className="toggle-label">Enable Notification Sound</span>
                  </label>
                </div>
                <div className="settings-field mt-3">
                  <label htmlFor="pref-chime" style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--text-main)", display: "block", marginBottom: "6px" }}>
                    Notification Chime Style:
                  </label>
                  <select
                    id="pref-chime"
                    name="pref-chime"
                    defaultValue={settings.notificationChime || "bell"}
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      borderRadius: "8px",
                      background: "var(--input-bg)",
                      border: "1px solid var(--panel-border)",
                      color: "var(--text-main)",
                      fontSize: "0.85rem"
                    }}
                  >
                    {CHIME_PRESETS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icon} {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sound-test-buttons mt-2" style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  {CHIME_PRESETS.map((c) => (
                    <div key={c.id} style={{ display: "inline-flex", gap: "2px" }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          initAudio();
                          playNotificationChime(c.id, true);
                        }}
                        style={{ fontSize: "0.72rem", padding: "5px 9px", width: "auto", height: "auto", borderRadius: "8px 0 0 8px" }}
                        title={`Test ${c.name}`}
                      >
                        {c.icon} Test {c.name}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => downloadChimeFile(c.id)}
                        style={{ fontSize: "0.72rem", padding: "5px 7px", width: "auto", height: "auto", borderRadius: "0 8px 8px 0", borderLeft: "none" }}
                        title={`Download ${c.name} .wav sound file`}
                      >
                        ⬇️
                      </button>
                    </div>
                  ))}
                </div>
                <div className="browser-notification-settings mt-3">
                  <div className="settings-group-title">Browser Notifications</div>
                  <div className="notification-permission-row">
                    <div>
                      <strong className="notification-permission-title">
                        {!notificationSupported
                          ? "Not supported in this browser"
                          : notificationPermission === "granted"
                            ? "Notifications enabled"
                            : notificationPermission === "denied"
                              ? "Notifications blocked"
                              : "Permission needed"}
                      </strong>
                      <span className="notification-permission-help">
                        {!notificationSupported
                          ? "This browser does not support notifications, so session-end alerts cannot appear here."
                          : notificationPermission === "granted"
                            ? "Alerts can appear when focus or break sessions finish, even when this tab is in the background."
                            : notificationPermission === "denied"
                              ? "To re-enable: open your browser's site settings for this site (the lock/site icon in the address bar → Site settings or Permissions → Notifications → Allow), then reload this page. The choices below stay disabled until permission is granted."
                              : "Browser permission is needed before these alerts can fire. Enable notifications, then choose below when to notify."}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary notification-permission-btn"
                      disabled={!notificationSupported || notificationPermission === "granted" || notificationPermission === "denied"}
                      onClick={enableBrowserNotifications}
                    >
                      {!notificationSupported
                        ? "Not supported"
                        : notificationPermission === "granted"
                          ? "Enabled"
                          : notificationPermission === "denied"
                            ? "Blocked"
                            : "Enable Notifications"}
                    </button>
                  </div>
                  <div className="toggle-group mt-3">
                    <label className="toggle-control">
                      <input type="checkbox" id="pref-browser-notifications" name="pref-browser-notifications" checked={notificationSupported && notificationPermission === "granted" && notifPrefs.enabled} disabled={!(notificationSupported && notificationPermission === "granted")} onChange={(e) => setNotifPrefs((prev) => ({ ...prev, enabled: e.target.checked }))} />
                      <span className="toggle-slider"></span>
                      <span className="toggle-label">Use browser notifications</span>
                    </label>
                  </div>
                  <div className="toggle-group mt-3">
                    <label className="toggle-control">
                      <input type="checkbox" id="pref-notify-focus" name="pref-notify-focus" checked={notificationSupported && notificationPermission === "granted" && notifPrefs.focusComplete} disabled={!(notificationSupported && notificationPermission === "granted")} onChange={(e) => setNotifPrefs((prev) => ({ ...prev, focusComplete: e.target.checked }))} />
                      <span className="toggle-slider"></span>
                      <span className="toggle-label">Notify when Focus completes</span>
                    </label>
                  </div>
                  <div className="toggle-group mt-3">
                    <label className="toggle-control">
                      <input type="checkbox" id="pref-notify-break" name="pref-notify-break" checked={notificationSupported && notificationPermission === "granted" && notifPrefs.breakComplete} disabled={!(notificationSupported && notificationPermission === "granted")} onChange={(e) => setNotifPrefs((prev) => ({ ...prev, breakComplete: e.target.checked }))} />
                      <span className="toggle-slider"></span>
                      <span className="toggle-label">Notify when Break completes</span>
                    </label>
                  </div>
                </div>
                <div className="toggle-group mt-3">
                  <label className="toggle-control">
                    <input 
                      type="checkbox" 
                      id="pref-theme" 
                      name="pref-theme" 
                      checked={settings.theme === "light"}
                      onChange={(e) => saveSettingsObject({ ...settings, theme: e.target.checked ? "light" : "dark" })}
                    />
                    <span className="toggle-slider"></span>
                    <span className="toggle-label">Warm Paper Light Theme</span>
                  </label>
                </div>
                <div className="settings-field mt-3">
                  <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--text-main)", marginBottom: "4px" }}>
                    Color Palette
                  </div>
                  <div className="palette-picker-grid" role="radiogroup" aria-label="Color Palette">
                    {COLOR_PALETTES.map((pal) => {
                      const activePalette = settings.colorPalette || "amber";
                      const isSelected = activePalette === pal.id;
                      const swatchBg = settings.theme === "light" ? pal.lightBg : pal.darkBg;
                      const swatchDot = settings.theme === "light" ? pal.lightAccent : pal.darkAccent;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          className={`palette-option-btn${isSelected ? " active" : ""}`}
                          onClick={() => saveSettingsObject({ ...settings, colorPalette: pal.id })}
                        >
                          <span className="palette-swatch" style={{ background: swatchBg }}>
                            <span className="palette-swatch-dot" style={{ background: swatchDot }}></span>
                          </span>
                          <span className="palette-option-name">{pal.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="toggle-group mt-3">
                  <label className="toggle-control">
                    <input
                      type="checkbox"
                      id="pref-auto-fullscreen"
                      name="pref-auto-fullscreen"
                      defaultChecked={settings.autoFullscreen !== false}
                      disabled={isFocusSessionActive}
                    />
                    <span className="toggle-slider"></span>
                    <span className="toggle-label">Auto-Fullscreen on Focus</span>
                  </label>
                </div>
                <div className="toggle-group mt-3">
                  <label className="toggle-control">
                    <input
                      type="checkbox"
                      id="pref-prevent-sleep"
                      name="pref-prevent-sleep"
                      defaultChecked={settings.preventSleep !== false}
                      disabled={isFocusSessionActive}
                    />
                    <span className="toggle-slider"></span>
                    <span className="toggle-label">Prevent Auto Sleep during Focus</span>
                  </label>
                </div>
                <div className="toggle-group mt-3">
                  <label className="toggle-control">
                    <input
                      type="checkbox"
                      id="pref-auto-zen"
                      name="pref-auto-zen"
                      defaultChecked={settings.autoZenMode !== false}
                      disabled={isFocusSessionActive}
                    />
                    <span className="toggle-slider"></span>
                    <span className="toggle-label">Auto Zen Mode (hide distractions while focusing)</span>
                  </label>
                </div>
                <div className="toggle-group mt-3">
                  <label className="toggle-control">
                    <input
                      type="checkbox"
                      id="pref-hide-seconds"
                      name="pref-hide-seconds"
                      defaultChecked={settings.hideSeconds === true}
                      disabled={isFocusSessionActive}
                    />
                    <span className="toggle-slider"></span>
                    <span className="toggle-label">Calm Timer (hide seconds)</span>
                  </label>
                </div>

                <div className="settings-field mt-3">
                  <label className="toggle-control">
                    <input type="checkbox" id="pref-strict-mode" name="pref-strict-mode" defaultChecked={settings.strictMode === true} disabled={isFocusSessionActive} />
                    <span className="toggle-slider"></span>
                    <span className="toggle-label">Strict Mode</span>
                  </label>
                  <p className="settings-help-text">
                    While a Strict Focus session runs, mode switching, Reset, Skip and timer settings are locked. Ending it early requires typing END, and pausing needs an emergency pause (each with a short reason).
                  </p>
                  <label htmlFor="pref-strict-emergency" style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--text-main)", display: "block", marginTop: "10px", marginBottom: "6px" }}>
                    Emergency pauses per session:
                  </label>
                  <input
                    type="number"
                    id="pref-strict-emergency"
                    name="pref-strict-emergency"
                    min="0"
                    max="10"
                    defaultValue={settings.strictEmergencyPauses ?? 2}
                    disabled={isFocusSessionActive}
                    style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", background: "var(--input-bg)", border: "1px solid var(--panel-border)", color: "var(--text-main)", fontSize: "0.85rem" }}
                  />
                  <label htmlFor="pref-tab-leave" style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--text-main)", display: "block", marginTop: "12px", marginBottom: "6px" }}>
                    When I leave the tab:
                  </label>
                  <select
                    id="pref-tab-leave"
                    name="pref-tab-leave"
                    defaultValue={settings.tabLeaveBehavior === "keep-running" ? "keep-running" : "auto-pause"}
                    disabled={isFocusSessionActive}
                    style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", background: "var(--input-bg)", border: "1px solid var(--panel-border)", color: "var(--text-main)", fontSize: "0.85rem" }}
                  >
                    <option value="auto-pause">Auto-pause (default)</option>
                    <option value="keep-running">Keep running but log away time</option>
                  </select>
                  <p className="settings-help-text">
                    On return you will be asked whether the browsing was necessary. Away time never counts as focus time.
                  </p>
                  <div className="whitelist-settings mt-3">
                    <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--text-main)", marginBottom: "6px" }}>
                      Allowed Study Sites (Extension)
                    </div>
                    {extensionConnected ? (
                      <>
                        <div className="whitelist-input-row">
                          <input
                            type="text"
                            id="pref-whitelist-input"
                            className="intention-input"
                            placeholder="e.g. meet.google.com, zoom.us"
                            value={newWhitelistDomain}
                            disabled={timerMode === "work" && timerStatus !== "idle"}
                            onChange={(e) => setNewWhitelistDomain(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddWhitelistDomain();
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={timerMode === "work" && timerStatus !== "idle"}
                            onClick={handleAddWhitelistDomain}
                          >
                            Add
                          </button>
                        </div>
                        {whitelistError && <p className="whitelist-error">{whitelistError}</p>}
                        {extensionWhitelist.length > 0 ? (
                          <ul className="whitelist-list">
                            {extensionWhitelist.map((domain) => (
                              <li key={domain} className="whitelist-item">
                                <span>{domain}</span>
                                <button
                                  type="button"
                                  className="whitelist-remove-btn"
                                  aria-label={`Remove ${domain}`}
                                  disabled={timerMode === "work" && timerStatus !== "idle"}
                                  onClick={() => handleRemoveWhitelistDomain(domain)}
                                >
                                  ×
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="settings-help-text" style={{ marginTop: "6px" }}>
                            No custom study sites added yet.
                          </p>
                        )}
                        <p className="settings-help-text" style={{ marginTop: "6px" }}>
                          Switching to these sites (or YouTube, up to 2 tabs) won&apos;t pause your timer or count as a tab leave.
                          {timerMode === "work" && timerStatus !== "idle" ? " End the active session to edit." : ""}
                        </p>
                      </>
                    ) : (
                      <p className="settings-help-text">
                        Connect the KairosFlow Focus Lock browser extension to automatically allow specific study sites without pausing.
                      </p>
                    )}
                  </div>
                </div>
              </div>

                </div>
              </div>
            </div>
              {/* Footer — pinned below the scroll area so Save is always visible */}
              <div className="modal-footer">
                <button type="button" id="settings-reset-data" className="btn btn-danger" onClick={handleResetData}>Clear All History</button>
                <button type="submit" className="btn btn-primary" title="Save (or press Enter in a duration field)">Save Changes</button>
              </div>
          </form>
        </div>
      </div>

      {/* Styled Help Toast Component */}
      {toastMessage && (
        <div className="toast-notification" style={{
          position: "fixed",
          bottom: "30px",
          left: "50%",
          transform: "translate(-50%, 0)",
          background: "var(--panel-bg)",
          color: "var(--text-main)",
          border: "1px solid var(--panel-border)",
          padding: "12px 24px",
          borderRadius: "12px",
          boxShadow: "0 8px 30px rgba(0, 0, 0, 0.25)",
          backdropFilter: "blur(10px)",
          WebkitBackdropFilter: "blur(10px)",
          zIndex: 1000,
          fontWeight: "500",
          fontSize: "0.9rem",
          pointerEvents: "none",
          transition: "all 0.4s ease"
        }}>
          {toastMessage}
        </div>
      )}
    </div>
  );
}
