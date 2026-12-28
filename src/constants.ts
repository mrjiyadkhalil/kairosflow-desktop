import {
  AmbientSoundId,
  ChimeSoundId,
  ColorPaletteId,
  TimerPreset,
  TreeTypeId,
  UserSettings,
  UserStats,
} from './types';

export const TIMER_PRESETS: TimerPreset[] = [
  { id: '5-1-5', label: '5 / 1 / 5', work: 5, shortBreak: 1, longBreak: 5 },
  { id: '25-5-15', label: '25 / 5 / 15', work: 25, shortBreak: 5, longBreak: 15 },
  { id: '30-5-15', label: '30 / 5 / 15', work: 30, shortBreak: 5, longBreak: 15 },
  { id: '40-10-20', label: '40 / 10 / 20', work: 40, shortBreak: 10, longBreak: 20 },
  { id: '50-10-20', label: '50 / 10 / 20', work: 50, shortBreak: 10, longBreak: 20 },
  { id: '60-10-25', label: '60 / 10 / 25', work: 60, shortBreak: 10, longBreak: 25 },
  { id: '75-15-25', label: '75 / 15 / 25', work: 75, shortBreak: 15, longBreak: 25 },
  { id: '90-15-30', label: '90 / 15 / 30', work: 90, shortBreak: 15, longBreak: 30 },
  { id: '120-20-30', label: '120 / 20 / 30', work: 120, shortBreak: 20, longBreak: 30 },
  { id: '180-30-45', label: '180 / 30 / 45', work: 180, shortBreak: 30, longBreak: 45 },
];

export interface TreeDefinition {
  id: TreeTypeId;
  name: string;
  recommendedMinutes: number;
  tagline: string;
  accentColor: string;
}

export const FOCUS_TREES: TreeDefinition[] = [
  {
    id: 'oak',
    name: 'Oak Tree',
    recommendedMinutes: 25,
    tagline: 'Steady classic Pomodoro focus',
    accentColor: '#4ade80',
  },
  {
    id: 'sakura',
    name: 'Sakura Blossom',
    recommendedMinutes: 40,
    tagline: 'Calm spring mindfulness & flow',
    accentColor: '#f472b6',
  },
  {
    id: 'pine',
    name: 'Pine Tree',
    recommendedMinutes: 50,
    tagline: 'Evergreen deep-work endurance',
    accentColor: '#34d399',
  },
  {
    id: 'maple',
    name: 'Maple Tree',
    recommendedMinutes: 60,
    tagline: 'Rich autumn hour of mastery',
    accentColor: '#fb923c',
  },
  {
    id: 'bonsai',
    name: 'Bonsai Tree',
    recommendedMinutes: 15,
    tagline: 'Intentional micro-sprint craft',
    accentColor: '#a3e635',
  },
];

export const FOREST_LEVELS = [
  { level: 1, name: 'Quiet Clearing', minTrees: 0 },
  { level: 2, name: 'Morning Grove', minTrees: 3 },
  { level: 3, name: 'Sunlit Glade', minTrees: 8 },
  { level: 4, name: 'Whispering Woods', minTrees: 18 },
  { level: 5, name: 'Ancient Sanctuary', minTrees: 35 },
  { level: 6, name: 'Eternal Canopy', minTrees: 60 },
  { level: 7, name: 'Zen Master Forest', minTrees: 100 },
];

export interface PaletteDefinition {
  id: ColorPaletteId;
  name: string;
  swatch: string;
  dark: {
    bg: string;
    bgElevated: string;
    bgCard: string;
    text: string;
    textMuted: string;
    border: string;
    accent: string;
    accentSoft: string;
    accentText: string;
    glow1: string;
    glow2: string;
  };
  light: {
    bg: string;
    bgElevated: string;
    bgCard: string;
    text: string;
    textMuted: string;
    border: string;
    accent: string;
    accentSoft: string;
    accentText: string;
    glow1: string;
    glow2: string;
  };
}

export const COLOR_PALETTES: PaletteDefinition[] = [
  {
    id: 'warm-amber',
    name: 'Warm Amber',
    swatch: '#f59e0b',
    dark: {
      bg: '#0f0d0b',
      bgElevated: '#171411',
      bgCard: 'rgba(26, 22, 18, 0.78)',
      text: '#f7f3ed',
      textMuted: '#a69c91',
      border: 'rgba(245, 158, 11, 0.14)',
      accent: '#f59e0b',
      accentSoft: 'rgba(245, 158, 11, 0.14)',
      accentText: '#140f07',
      glow1: 'rgba(245, 158, 11, 0.14)',
      glow2: 'rgba(234, 88, 12, 0.08)',
    },
    light: {
      bg: '#fbf8f3',
      bgElevated: '#f4eee4',
      bgCard: 'rgba(255, 253, 249, 0.85)',
      text: '#1f1a14',
      textMuted: '#6d6255',
      border: 'rgba(180, 120, 40, 0.16)',
      accent: '#d97706',
      accentSoft: 'rgba(217, 119, 6, 0.12)',
      accentText: '#ffffff',
      glow1: 'rgba(245, 158, 11, 0.16)',
      glow2: 'rgba(251, 146, 60, 0.1)',
    },
  },
  {
    id: 'forest-sage',
    name: 'Forest Sage',
    swatch: '#34d399',
    dark: {
      bg: '#0b100e',
      bgElevated: '#121916',
      bgCard: 'rgba(19, 28, 24, 0.78)',
      text: '#edf6f1',
      textMuted: '#92a89d',
      border: 'rgba(52, 211, 153, 0.14)',
      accent: '#34d399',
      accentSoft: 'rgba(52, 211, 153, 0.14)',
      accentText: '#062016',
      glow1: 'rgba(52, 211, 153, 0.13)',
      glow2: 'rgba(16, 185, 129, 0.08)',
    },
    light: {
      bg: '#f4f9f6',
      bgElevated: '#e8f2ec',
      bgCard: 'rgba(255, 255, 255, 0.86)',
      text: '#12221b',
      textMuted: '#536d60',
      border: 'rgba(16, 125, 86, 0.16)',
      accent: '#059669',
      accentSoft: 'rgba(5, 150, 105, 0.12)',
      accentText: '#ffffff',
      glow1: 'rgba(52, 211, 153, 0.18)',
      glow2: 'rgba(16, 185, 129, 0.1)',
    },
  },
  {
    id: 'nordic-blue',
    name: 'Nordic Blue',
    swatch: '#60a5fa',
    dark: {
      bg: '#0b0e14',
      bgElevated: '#111621',
      bgCard: 'rgba(18, 24, 36, 0.78)',
      text: '#edf2fa',
      textMuted: '#8f9eb8',
      border: 'rgba(96, 165, 250, 0.15)',
      accent: '#60a5fa',
      accentSoft: 'rgba(96, 165, 250, 0.14)',
      accentText: '#091526',
      glow1: 'rgba(96, 165, 250, 0.14)',
      glow2: 'rgba(59, 130, 246, 0.08)',
    },
    light: {
      bg: '#f4f7fc',
      bgElevated: '#e9eff8',
      bgCard: 'rgba(255, 255, 255, 0.86)',
      text: '#131d2e',
      textMuted: '#566782',
      border: 'rgba(59, 130, 246, 0.16)',
      accent: '#2563eb',
      accentSoft: 'rgba(37, 99, 235, 0.11)',
      accentText: '#ffffff',
      glow1: 'rgba(96, 165, 250, 0.18)',
      glow2: 'rgba(59, 130, 246, 0.1)',
    },
  },
  {
    id: 'soft-lavender',
    name: 'Soft Lavender',
    swatch: '#c084fc',
    dark: {
      bg: '#0e0b14',
      bgElevated: '#161220',
      bgCard: 'rgba(25, 20, 36, 0.78)',
      text: '#f5f1fa',
      textMuted: '#a295b8',
      border: 'rgba(192, 132, 252, 0.15)',
      accent: '#c084fc',
      accentSoft: 'rgba(192, 132, 252, 0.14)',
      accentText: '#1a0b29',
      glow1: 'rgba(192, 132, 252, 0.14)',
      glow2: 'rgba(168, 85, 247, 0.08)',
    },
    light: {
      bg: '#f9f6fc',
      bgElevated: '#efe9f7',
      bgCard: 'rgba(255, 255, 255, 0.86)',
      text: '#1f152c',
      textMuted: '#68587d',
      border: 'rgba(147, 51, 234, 0.15)',
      accent: '#9333ea',
      accentSoft: 'rgba(147, 51, 234, 0.11)',
      accentText: '#ffffff',
      glow1: 'rgba(192, 132, 252, 0.18)',
      glow2: 'rgba(168, 85, 247, 0.1)',
    },
  },
  {
    id: 'espresso',
    name: 'Espresso',
    swatch: '#d6a276',
    dark: {
      bg: '#120e0c',
      bgElevated: '#1b1512',
      bgCard: 'rgba(31, 24, 20, 0.82)',
      text: '#f5ede6',
      textMuted: '#aa988a',
      border: 'rgba(214, 162, 118, 0.16)',
      accent: '#d6a276',
      accentSoft: 'rgba(214, 162, 118, 0.15)',
      accentText: '#1d130c',
      glow1: 'rgba(214, 162, 118, 0.14)',
      glow2: 'rgba(154, 102, 65, 0.09)',
    },
    light: {
      bg: '#faf6f2',
      bgElevated: '#f0e7df',
      bgCard: 'rgba(255, 252, 249, 0.88)',
      text: '#241913',
      textMuted: '#6e5c4f',
      border: 'rgba(145, 97, 63, 0.18)',
      accent: '#9a5b32',
      accentSoft: 'rgba(154, 91, 50, 0.12)',
      accentText: '#ffffff',
      glow1: 'rgba(214, 162, 118, 0.18)',
      glow2: 'rgba(154, 102, 65, 0.1)',
    },
  },
  {
    id: 'monochrome-ink',
    name: 'Monochrome Ink',
    swatch: '#e5e5e5',
    dark: {
      bg: '#0a0a0a',
      bgElevated: '#141414',
      bgCard: 'rgba(22, 22, 22, 0.82)',
      text: '#f5f5f5',
      textMuted: '#999999',
      border: 'rgba(255, 255, 255, 0.12)',
      accent: '#f5f5f5',
      accentSoft: 'rgba(255, 255, 255, 0.12)',
      accentText: '#0a0a0a',
      glow1: 'rgba(255, 255, 255, 0.06)',
      glow2: 'rgba(160, 160, 160, 0.04)',
    },
    light: {
      bg: '#fafafa',
      bgElevated: '#efefef',
      bgCard: 'rgba(255, 255, 255, 0.9)',
      text: '#111111',
      textMuted: '#666666',
      border: 'rgba(0, 0, 0, 0.12)',
      accent: '#171717',
      accentSoft: 'rgba(0, 0, 0, 0.08)',
      accentText: '#ffffff',
      glow1: 'rgba(0, 0, 0, 0.05)',
      glow2: 'rgba(0, 0, 0, 0.03)',
    },
  },
];

export const AMBIENT_SOUNDS: {
  id: AmbientSoundId;
  name: string;
  description: string;
}[] = [
  { id: 'rain', name: 'Gentle Rain', description: 'Soft rainfall against a studio window' },
  { id: 'ocean', name: 'Ocean Waves', description: 'Slow rhythmic coastal surf' },
  { id: 'forest', name: 'Deep Forest', description: 'Breeze through pines & distant birds' },
  { id: 'fireplace', name: 'Cozy Fireplace', description: 'Warm hearth crackle & ember glow' },
  { id: 'brownNoise', name: 'Deep Brown Noise', description: 'Rich low-frequency acoustic blanket' },
  { id: 'singingBowl', name: 'Tibetan Singing Bowl', description: 'Meditative harmonic resonance' },
];

export const CHIME_SOUNDS: {
  id: ChimeSoundId;
  name: string;
  description: string;
}[] = [
  { id: 'uplifting-bell', name: 'Uplifting Bell', description: 'Clear warm harmonic chime' },
  { id: 'gentle-chime', name: 'Gentle Chime', description: 'Soft wind-chime triad' },
  { id: 'zen-bowl', name: 'Zen Singing Bowl', description: 'Deep resonant temple strike' },
  { id: 'digital-alert', name: 'Digital Alert', description: 'Crisp minimalist studio pulse' },
  { id: 'forest-marimba', name: 'Forest Marimba', description: 'Warm wooden acoustic arpeggio' },
];

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  icon: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-session', title: 'First Spark', description: 'Complete your first focus session', icon: 'flame' },
  { id: 'five-sessions', title: 'Rhythm Builder', description: 'Complete 5 focus sessions', icon: 'zap' },
  { id: 'twenty-five-sessions', title: 'Deep Practitioner', description: 'Complete 25 focus sessions', icon: 'award' },
  { id: 'hundred-minutes', title: 'Century of Focus', description: 'Accumulate 100 total focus minutes', icon: 'clock' },
  { id: 'ten-hours', title: 'Ten-Hour Artisan', description: 'Accumulate 600 total focus minutes', icon: 'trophy' },
  { id: 'streak-3', title: 'Three-Day Flow', description: 'Maintain a 3-day focus streak', icon: 'calendar' },
  { id: 'streak-7', title: 'Weekly Discipline', description: 'Maintain a 7-day focus streak', icon: 'star' },
  { id: 'pure-focus', title: 'Honest Purity', description: 'Finish a session with 98%+ Focus Purity', icon: 'shield' },
  { id: 'strict-master', title: 'Iron Will', description: 'Complete a focus session in Strict Mode', icon: 'lock' },
  { id: 'forest-keeper', title: 'Forest Keeper', description: 'Grow 10 full trees in your Focus Garden', icon: 'trees' },
];

export const DEFAULT_SETTINGS: UserSettings = {
  workDuration: 25,
  shortBreakDuration: 5,
  longBreakDuration: 15,
  longBreakInterval: 4,
  autoStartBreaks: false,
  autoStartWork: false,
  hideSeconds: false,
  autoZenMode: false,
  autoFullscreen: false,
  theme: 'dark',
  colorPalette: 'warm-amber',
  selectedChime: 'uplifting-bell',
  chimeVolume: 0.7,
  ambientVolume: 0.45,
  activeAmbientSound: null,
  notificationsEnabled: true,
  notifyOnFocusComplete: true,
  notifyOnBreakComplete: true,
  notifyOnDailyGoal: true,
  notifyOnStreak: true,
  strictMode: false,
  strictMaxEmergencyPauses: 2,
  tabLeaveBehavior: 'keep-running',
  dailyGoalMinutes: 120,
  weeklyGoalMinutes: 600,
  selectedTree: 'oak',
  customTrackAutoPlay: true,
  customTrackAutoPause: true,
  customTrackLoop: true,
  customTrackVolume: 0.6,
};

export const DEFAULT_STATS: UserStats = {
  totalFocusMinutes: 0,
  totalSessions: 0,
  currentStreak: 0,
  longestStreak: 0,
  lastActiveDate: null,
  dailyHistory: {},
};
