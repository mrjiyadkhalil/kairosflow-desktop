import {
  getAnalyticsDateKeys,
  getFocusMinutesForDate,
} from "./analytics.js";

const QUALIFYING_STATUSES = new Set(["completed", "manual"]);

function toDate(value) {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getLocalDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function getSessionDateKey(session) {
  if (!session || typeof session !== "object") return "";
  const date = toDate(session.startedAt) || toDate(session.endedAt);
  return date ? getLocalDateKey(date) : "";
}

export function calculateSummary({ sessions = [], stats = {}, referenceDate = new Date() } = {}) {
  const reference = toDate(referenceDate) || new Date();
  const dateKeys = getAnalyticsDateKeys("7d", reference);
  const todayKey = getLocalDateKey(reference);
  const daily = dateKeys.map((date) => ({
    date,
    minutes: getFocusMinutesForDate(date, sessions, stats),
  }));
  const totalWeekMinutes = daily.reduce((sum, day) => sum + day.minutes, 0);
  const todayMinutes = getFocusMinutesForDate(todayKey, sessions, stats);
  const activeDays = daily.filter((day) => day.minutes > 0).length;
  const bestDay = daily.reduce((best, day) => (
    !best || day.minutes > best.minutes ? day : best
  ), null);

  const sessionsThisWeek = Array.isArray(sessions)
    ? sessions.filter((session) => (
      QUALIFYING_STATUSES.has(session?.status || "manual")
      && dateKeys.includes(getSessionDateKey(session))
    )).length
    : 0;

  return {
    todayMinutes,
    totalWeekMinutes,
    averageDailyMinutes: Math.round(totalWeekMinutes / dateKeys.length),
    sessionsThisWeek,
    activeDays,
    bestDay: bestDay && bestDay.minutes > 0 ? bestDay : null,
    daily,
  };
}
