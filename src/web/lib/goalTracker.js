/**
 * Goals, Streaks, and Achievements tracking engine for KairosFlow Pomodoro.
 * Evaluates session records and daily stats to compute daily goal progress,
 * streak metrics, weekly summaries, and achievement badge unlocking.
 */

export const ACHIEVEMENTS_STORAGE_KEY = 'Pomodoro_achievements';
export const GOAL_CELEBRATION_STORAGE_KEY = 'Pomodoro_lastGoalCelebratedDate';

/**
 * Format date to YYYY-MM-DD in local time.
 */
export function getLocalDateString(inputDate = new Date()) {
  const d = inputDate instanceof Date ? inputDate : new Date(inputDate);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Get the date of Saturday starting the week (Saturday to Friday cycle)
 * matching the app's established analytics cycle.
 */
export function getStartOfWeekDate(referenceDate = new Date()) {
  const target = new Date(referenceDate);
  if (Number.isNaN(target.getTime())) return new Date();
  const day = target.getDay(); // 0: Sun, 1: Mon, ..., 6: Sat
  const diff = day === 6 ? 0 : -(day + 1);
  const saturday = new Date(target);
  saturday.setDate(target.getDate() + diff);
  saturday.setHours(0, 0, 0, 0);
  return saturday;
}

/**
 * Resolves total focus minutes for a given YYYY-MM-DD date key
 * reconciling both sessionHistory records and daily stats object.
 */
export function getMinutesForDate(sessions = [], stats = {}, dateKey) {
  if (!dateKey) return 0;

  // Minutes from daily stats object
  let statsMins = 0;
  if (stats && typeof stats === 'object') {
    const dayStat = stats[dateKey];
    if (typeof dayStat === 'object' && dayStat !== null) {
      statsMins = Number(dayStat.minutes) || 0;
    } else if (typeof dayStat === 'number' && Number.isFinite(dayStat)) {
      statsMins = dayStat;
    }
  }

  // Minutes from sessions array
  let sessionMins = 0;
  if (Array.isArray(sessions)) {
    for (const session of sessions) {
      if (!session || typeof session !== 'object') continue;
      const sessionDateStr = getLocalDateString(session.startedAt || session.endedAt);
      if (sessionDateStr === dateKey) {
        const status = session.status || 'manual';
        if (status === 'completed' || status === 'manual' || status === 'running' || status === 'paused') {
          const focusedSecs = Number(session.focusedSeconds) || 0;
          const durMins = Number(session.durationMinutes) || 0;
          sessionMins += focusedSecs > 0 ? focusedSecs / 60 : durMins;
        }
      }
    }
  }

  return Math.max(statsMins, Math.round(sessionMins));
}

/**
 * Calculates daily goal progress.
 */
export function calculateDailyGoalProgress(sessions = [], stats = {}, dailyTargetMinutes = 120, targetDate = new Date()) {
  const dateKey = getLocalDateString(targetDate);
  const targetMinutes = Math.max(1, Number(dailyTargetMinutes) || 120);
  const todayMinutes = getMinutesForDate(sessions, stats, dateKey);

  const progressPercent = Math.min(100, Math.round((todayMinutes / targetMinutes) * 100));
  const remainingMinutes = Math.max(0, targetMinutes - todayMinutes);
  const isCompleted = todayMinutes >= targetMinutes;

  return {
    date: dateKey,
    targetMinutes,
    todayMinutes,
    progressPercent,
    remainingMinutes,
    isCompleted,
  };
}

/**
 * Calculates current and longest active streaks.
 * An active day has > 0 focus minutes or at least 1 completed/manual session.
 */
export function calculateStreaks(sessions = [], stats = {}, referenceDate = new Date()) {
  const ref = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const activeDates = new Set();

  // Collect active dates from stats
  if (stats && typeof stats === 'object') {
    for (const dateKey in stats) {
      const dayData = stats[dateKey];
      const mins = typeof dayData === 'object' && dayData !== null
        ? Number(dayData.minutes) || 0
        : (typeof dayData === 'number' ? dayData : 0);
      const sessCount = typeof dayData === 'object' && dayData !== null
        ? Number(dayData.sessions) || 0
        : 0;
      if (mins > 0 || sessCount > 0) {
        activeDates.add(dateKey);
      }
    }
  }

  // Collect active dates from sessions
  if (Array.isArray(sessions)) {
    for (const session of sessions) {
      if (!session || typeof session !== 'object') continue;
      const dateKey = getLocalDateString(session.startedAt || session.endedAt);
      if (!dateKey) continue;
      const focusedSecs = Number(session.focusedSeconds) || 0;
      const durMins = Number(session.durationMinutes) || 0;
      const isQualifiedStatus = ['completed', 'manual', 'running', 'paused'].includes(session.status);
      if (isQualifiedStatus && (focusedSecs > 0 || durMins > 0)) {
        activeDates.add(dateKey);
      }
    }
  }

  const todayStr = getLocalDateString(ref);
  const yesterday = new Date(ref);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = getLocalDateString(yesterday);

  const isActiveToday = activeDates.has(todayStr);

  // Determine current streak
  let currentStreak = 0;
  const streakDates = [];

  // If active today, count backwards starting from today.
  // If not active today but active yesterday, streak is alive from yesterday.
  const startOffset = isActiveToday ? 0 : (activeDates.has(yesterdayStr) ? 1 : null);

  if (startOffset !== null) {
    let offset = startOffset;
    while (true) {
      const checkDate = new Date(ref);
      checkDate.setDate(checkDate.getDate() - offset);
      const checkStr = getLocalDateString(checkDate);
      if (activeDates.has(checkStr)) {
        currentStreak += 1;
        streakDates.push(checkStr);
        offset += 1;
      } else {
        break;
      }
    }
  }

  // Determine longest streak ever
  const sortedDates = Array.from(activeDates)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();

  let longestStreak = 0;
  let runningStreak = 0;
  let previousDate = null;

  for (const dateStr of sortedDates) {
    const [year, month, day] = dateStr.split('-').map(Number);
    const currentDate = new Date(year, month - 1, day);

    if (!previousDate) {
      runningStreak = 1;
    } else {
      const diffMs = currentDate.getTime() - previousDate.getTime();
      const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

      if (diffDays === 1) {
        runningStreak += 1;
      } else if (diffDays > 1) {
        runningStreak = 1;
      }
    }

    if (runningStreak > longestStreak) {
      longestStreak = runningStreak;
    }
    previousDate = currentDate;
  }

  longestStreak = Math.max(longestStreak, currentStreak);

  return {
    currentStreak,
    longestStreak,
    isActiveToday,
    streakDates,
  };
}

/**
 * Calculates 7-day weekly goal summary (Saturday to Friday cycle).
 */
export function calculateWeeklyGoalSummary(sessions = [], stats = {}, dailyTargetMinutes = 120, referenceDate = new Date()) {
  const ref = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const target = Math.max(1, Number(dailyTargetMinutes) || 120);
  const saturday = getStartOfWeekDate(ref);
  const todayStr = getLocalDateString(ref);

  const dayLabels = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const dailyBreakdown = [];
  let totalWeeklyMinutes = 0;
  let daysActive = 0;
  let daysGoalMet = 0;

  for (let i = 0; i < 7; i++) {
    const d = new Date(saturday);
    d.setDate(saturday.getDate() + i);
    const dateStr = getLocalDateString(d);
    const dayLabel = dayLabels[i];
    const minutes = getMinutesForDate(sessions, stats, dateStr);
    const goalMet = minutes >= target;
    const isToday = dateStr === todayStr;

    if (minutes > 0) daysActive += 1;
    if (goalMet) daysGoalMet += 1;
    totalWeeklyMinutes += minutes;

    dailyBreakdown.push({
      date: dateStr,
      dayLabel,
      minutes,
      targetMinutes: target,
      goalMet,
      isToday,
    });
  }

  const weeklyTargetMinutes = target * 7;
  const weeklyProgressPercent = Math.min(100, Math.round((totalWeeklyMinutes / weeklyTargetMinutes) * 100));

  return {
    weeklyTargetMinutes,
    totalWeeklyMinutes,
    weeklyProgressPercent,
    daysActive,
    daysGoalMet,
    dailyBreakdown,
  };
}

/**
 * Achievement badge definitions with criteria and metadata.
 */
export const ACHIEVEMENT_DEFINITIONS = [
  {
    id: 'first_session',
    title: 'First Focus',
    description: 'Complete your first focus session',
    icon: '🌱',
    category: 'sessions',
    targetValue: 1,
  },
  {
    id: 'first_goal',
    title: 'Goal Getter',
    description: 'Reach your daily focus goal',
    icon: '🎯',
    category: 'goals',
    targetValue: 1,
  },
  {
    id: 'streak_3',
    title: 'Streak Starter',
    description: 'Maintain a 3-day focus streak',
    icon: '🔥',
    category: 'streaks',
    targetValue: 3,
  },
  {
    id: 'streak_7',
    title: 'Weekly Warrior',
    description: 'Maintain a 7-day focus streak',
    icon: '⚡',
    category: 'streaks',
    targetValue: 7,
  },
  {
    id: 'streak_14',
    title: 'Focus Legend',
    description: 'Maintain a 14-day focus streak',
    icon: '👑',
    category: 'streaks',
    targetValue: 14,
  },
  {
    id: 'deep_diver',
    title: 'Deep Diver',
    description: 'Complete a single session of 45+ minutes',
    icon: '🌊',
    category: 'sessions',
    targetValue: 45,
  },
  {
    id: 'marathoner',
    title: 'Focus Marathoner',
    description: 'Complete a single session of 60+ minutes',
    icon: '🏃',
    category: 'sessions',
    targetValue: 60,
  },
  {
    id: 'hours_10',
    title: 'Time Investor',
    description: 'Accumulate 10 total hours (600 mins) of focus',
    icon: '⏳',
    category: 'time',
    targetValue: 600,
  },
  {
    id: 'hours_50',
    title: 'Focus Centurion',
    description: 'Accumulate 50 total hours (3,000 mins) of focus',
    icon: '🏆',
    category: 'time',
    targetValue: 3000,
  },
  {
    id: 'early_bird',
    title: 'Early Bird',
    description: 'Complete a focus session before 9:00 AM',
    icon: '🌅',
    category: 'special',
    targetValue: 1,
  },
  {
    id: 'night_owl',
    title: 'Night Owl',
    description: 'Complete a focus session after 8:00 PM',
    icon: '🦉',
    category: 'special',
    targetValue: 1,
  },
  {
    id: 'sessions_25',
    title: 'Flow Master',
    description: 'Complete 25 total focus sessions',
    icon: '💎',
    category: 'sessions',
    targetValue: 25,
  },
  {
    id: 'task_crusher',
    title: 'Task Crusher',
    description: 'Complete 5 different tasks',
    icon: '✅',
    category: 'tasks',
    targetValue: 5,
  },
];

/**
 * Calculates the unlock and progress status of all achievements.
 */
export function calculateAchievements({
  sessions = [],
  stats = {},
  tasks = [],
  streaks = null,
  dailyGoal = null,
  dailyTargetMinutes = 120,
} = {}) {
  const safeSessions = Array.isArray(sessions) ? sessions : [];
  const safeTasks = Array.isArray(tasks) ? tasks : [];
  const calculatedStreaks = streaks || calculateStreaks(safeSessions, stats);
  const targetMinutes = Math.max(1, Number(dailyTargetMinutes) || 120);

  // Metrics extraction
  let completedSessionsCount = 0;
  let totalFocusMinutes = 0;
  let maxSingleSessionMinutes = 0;
  let hasEarlyBird = false;
  let hasNightOwl = false;

  for (const session of safeSessions) {
    if (!session || typeof session !== 'object') continue;
    const status = session.status || 'manual';
    const isCompleted = status === 'completed' || status === 'manual';
    const focusedSecs = Number(session.focusedSeconds) || 0;
    const durMins = Number(session.durationMinutes) || (focusedSecs / 60);

    if (isCompleted || focusedSecs > 0) {
      totalFocusMinutes += durMins;
      if (durMins > maxSingleSessionMinutes) {
        maxSingleSessionMinutes = durMins;
      }
    }

    if (isCompleted) {
      completedSessionsCount += 1;

      const dateVal = session.startedAt ? new Date(session.startedAt) : null;
      if (dateVal && !Number.isNaN(dateVal.getTime())) {
        const hour = dateVal.getHours();
        if (hour < 9) hasEarlyBird = true;
        if (hour >= 20) hasNightOwl = true;
      }
    }
  }

  // Also accumulate totalFocusMinutes from stats if higher
  let statsTotalMinutes = 0;
  let statsGoalMetCount = 0;
  if (stats && typeof stats === 'object') {
    for (const k in stats) {
      const dayData = stats[k];
      const mins = typeof dayData === 'object' && dayData !== null
        ? Number(dayData.minutes) || 0
        : (typeof dayData === 'number' ? dayData : 0);
      statsTotalMinutes += mins;
      if (mins >= targetMinutes) {
        statsGoalMetCount += 1;
      }
    }
  }
  totalFocusMinutes = Math.max(totalFocusMinutes, statsTotalMinutes);

  const completedTasksCount = safeTasks.filter((t) => t && t.completed).length;

  const currentLongestStreak = calculatedStreaks.longestStreak || 0;
  const isGoalMetAnytime = statsGoalMetCount > 0 || Boolean(dailyGoal && dailyGoal.isCompleted);

  return ACHIEVEMENT_DEFINITIONS.map((def) => {
    let currentValue = 0;
    let unlocked = false;

    switch (def.id) {
      case 'first_session':
        currentValue = completedSessionsCount;
        unlocked = completedSessionsCount >= 1;
        break;

      case 'first_goal':
        currentValue = isGoalMetAnytime ? 1 : 0;
        unlocked = isGoalMetAnytime;
        break;

      case 'streak_3':
        currentValue = currentLongestStreak;
        unlocked = currentLongestStreak >= 3;
        break;

      case 'streak_7':
        currentValue = currentLongestStreak;
        unlocked = currentLongestStreak >= 7;
        break;

      case 'streak_14':
        currentValue = currentLongestStreak;
        unlocked = currentLongestStreak >= 14;
        break;

      case 'deep_diver':
        currentValue = Math.round(maxSingleSessionMinutes);
        unlocked = maxSingleSessionMinutes >= 45;
        break;

      case 'marathoner':
        currentValue = Math.round(maxSingleSessionMinutes);
        unlocked = maxSingleSessionMinutes >= 60;
        break;

      case 'hours_10':
        currentValue = Math.round(totalFocusMinutes);
        unlocked = totalFocusMinutes >= 600;
        break;

      case 'hours_50':
        currentValue = Math.round(totalFocusMinutes);
        unlocked = totalFocusMinutes >= 3000;
        break;

      case 'early_bird':
        currentValue = hasEarlyBird ? 1 : 0;
        unlocked = hasEarlyBird;
        break;

      case 'night_owl':
        currentValue = hasNightOwl ? 1 : 0;
        unlocked = hasNightOwl;
        break;

      case 'sessions_25':
        currentValue = completedSessionsCount;
        unlocked = completedSessionsCount >= 25;
        break;

      case 'task_crusher':
        currentValue = completedTasksCount;
        unlocked = completedTasksCount >= 5;
        break;

      default:
        unlocked = false;
        currentValue = 0;
    }

    const progress = def.targetValue > 0
      ? Math.min(100, Math.round((currentValue / def.targetValue) * 100))
      : (unlocked ? 100 : 0);

    return {
      ...def,
      unlocked,
      progress,
      currentValue,
    };
  });
}
