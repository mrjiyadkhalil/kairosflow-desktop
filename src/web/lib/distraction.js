/**
 * Tab-leave ("away") events and honest focus statistics.
 *
 * An away event is recorded on a focus session whenever the user leaves the
 * tab/window during Focus. Away seconds never count as focused seconds; they
 * are kept on the session record (which already syncs to Firestore for
 * signed-in users and stays in localStorage for guests), so no new storage
 * or sync path is needed.
 */
import { getFocusMinutesForDate, getSaturdayFridayWeek } from "./analytics.js";

export const AWAY_REASONS = ["necessary", "unnecessary", "unclassified"];

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeText(value, maxLength = 500) {
  if (typeof value !== "string") return null;
  const text = value.trim().slice(0, maxLength);
  return text || null;
}

function toDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toNonNegativeNumber(value) {
  if (typeof value === "string" && value.trim()) value = Number(value);
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function normalizeReason(value) {
  const reason = normalizeText(value, 32)?.toLowerCase();
  return AWAY_REASONS.includes(reason) ? reason : "unclassified";
}

export function createAwayEventId() {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
  } catch (error) {}
  return `away-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Normalize one away event. Old records without an event list simply have
 * none; a missing duration is derived from the timestamps when possible.
 */
export function normalizeAwayEvent(input = {}) {
  const source = isRecord(input) ? input : {};
  const startedAtDate = toDate(source.startedAt);
  const endedAtDate = toDate(source.endedAt);
  let durationSeconds = toNonNegativeNumber(source.durationSeconds);
  if (durationSeconds === null && startedAtDate && endedAtDate) {
    const derived = Math.round((endedAtDate.getTime() - startedAtDate.getTime()) / 1000);
    durationSeconds = derived >= 0 ? derived : 0;
  }
  return {
    id: (typeof source.id === "string" && source.id.trim()) || createAwayEventId(),
    startedAt: startedAtDate ? startedAtDate.toISOString() : null,
    endedAt: endedAtDate ? endedAtDate.toISOString() : null,
    durationSeconds: durationSeconds === null ? 0 : Math.round(durationSeconds),
    reason: normalizeReason(source.reason),
    note: normalizeText(source.note),
  };
}

export function normalizeAwayEvents(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const events = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const event = normalizeAwayEvent(item);
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    events.push(event);
  }
  return events;
}

export function normalizeEmergencyPause(input = {}) {
  const source = isRecord(input) ? input : {};
  const atDate = toDate(source.at) || toDate(source.occurredAt);
  return {
    id: (typeof source.id === "string" && source.id.trim()) || createAwayEventId(),
    at: atDate ? atDate.toISOString() : new Date().toISOString(),
    reason: normalizeText(source.reason),
  };
}

export function normalizeEmergencyPauses(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const pauses = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const pause = normalizeEmergencyPause(item);
    if (seen.has(pause.id)) continue;
    seen.add(pause.id);
    pauses.push(pause);
  }
  return pauses;
}

export function summarizeAwayEvents(events) {
  const normalized = normalizeAwayEvents(events);
  const summary = {
    count: normalized.length,
    totalSeconds: 0,
    necessarySeconds: 0,
    unnecessarySeconds: 0,
    unclassifiedSeconds: 0,
  };
  for (const event of normalized) {
    summary.totalSeconds += event.durationSeconds;
    if (event.reason === "necessary") summary.necessarySeconds += event.durationSeconds;
    else if (event.reason === "unnecessary") summary.unnecessarySeconds += event.durationSeconds;
    else summary.unclassifiedSeconds += event.durationSeconds;
  }
  return summary;
}

function purityPercent(focusedSeconds, awaySeconds) {
  const total = focusedSeconds + awaySeconds;
  if (total <= 0) return null;
  return Math.round((focusedSeconds / total) * 1000) / 10;
}

/** Planned / focused / away summary for one completed session record. */
export function summarizeSessionDistractions(session) {
  const source = isRecord(session) ? session : {};
  const away = summarizeAwayEvents(source.awayEvents);
  const focusedSeconds = Math.round(toNonNegativeNumber(source.focusedSeconds) || 0);
  const plannedMinutes =
    toNonNegativeNumber(source.plannedDurationMinutes) ??
    toNonNegativeNumber(source.durationMinutes) ??
    Math.round(focusedSeconds / 60);
  return {
    plannedMinutes,
    focusedSeconds,
    focusedMinutes: Math.round(focusedSeconds / 60),
    awaySeconds: away.totalSeconds,
    necessarySeconds: away.necessarySeconds,
    unnecessarySeconds: away.unnecessarySeconds,
    unclassifiedSeconds: away.unclassifiedSeconds,
    distractions: away.count,
    purityPercent: purityPercent(focusedSeconds, away.totalSeconds),
    subject: normalizeText(source.subject, 200),
    chapter: normalizeText(source.chapter, 200),
    taskTitle: normalizeText(source.taskTitle, 200),
    allowTabLeave: source.allowTabLeave === true,
  };
}

function getLocalDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/**
 * Honest statistics for today and for the current Saturday-Friday week
 * (elapsed days only). Away events are read from the sessions themselves,
 * classified by the local date they started on.
 */
export function calculateHonestStats({ sessions = [], stats = {}, referenceDate = new Date() } = {}) {
  const reference = toDate(referenceDate) || new Date();
  const todayKey = getLocalDateKey(reference);
  const week = getSaturdayFridayWeek(reference);
  const weekKeySet = new Set(week.elapsedDateKeys);

  const emptyBucket = () => ({
    leaveCount: 0,
    awaySeconds: 0,
    necessarySeconds: 0,
    unnecessarySeconds: 0,
    unclassifiedSeconds: 0,
    classSeconds: 0,
  });
  const today = emptyBucket();
  const weekBucket = emptyBucket();
  const all = emptyBucket();

  const addTo = (bucket, event) => {
    bucket.leaveCount += 1;
    bucket.awaySeconds += event.durationSeconds;
    if (event.reason === "necessary") bucket.necessarySeconds += event.durationSeconds;
    else if (event.reason === "unnecessary") bucket.unnecessarySeconds += event.durationSeconds;
    else bucket.unclassifiedSeconds += event.durationSeconds;
  };

  if (Array.isArray(sessions)) {
    for (const session of sessions) {
      if (!isRecord(session)) continue;
      if (session.allowTabLeave === true) {
        const secs = Math.round(toNonNegativeNumber(session.focusedSeconds) || 0);
        if (secs > 0) {
          all.classSeconds += secs;
          const sessionDate = toDate(session.startedAt) || toDate(session.endedAt);
          if (sessionDate) {
            const key = getLocalDateKey(sessionDate);
            if (key === todayKey) today.classSeconds += secs;
            if (weekKeySet.has(key)) weekBucket.classSeconds += secs;
          }
        }
      }
      for (const event of normalizeAwayEvents(session.awayEvents)) {
        addTo(all, event);
        const started = toDate(event.startedAt);
        if (!started) continue;
        const key = getLocalDateKey(started);
        if (key === todayKey) addTo(today, event);
        if (weekKeySet.has(key)) addTo(weekBucket, event);
      }
    }
  }

  const focusedMinutesFor = (keys) =>
    keys.reduce((sum, key) => sum + getFocusMinutesForDate(key, sessions, stats), 0);

  const decorate = (bucket, focusedMinutes) => ({
    ...bucket,
    classMinutes: Math.round(bucket.classSeconds / 60),
    focusedMinutes,
    purityPercent: purityPercent(focusedMinutes * 60, bucket.awaySeconds),
  });

  return {
    today: { dateKey: todayKey, ...decorate(today, focusedMinutesFor([todayKey])) },
    week: {
      startDateKey: week.startDateKey,
      endDateKey: week.endDateKey,
      elapsedDays: week.elapsedDays,
      ...decorate(weekBucket, focusedMinutesFor(week.elapsedDateKeys)),
    },
    all: decorate(all, collectAllFocusedMinutes(sessions, stats)),
  };
}

function collectAllFocusedMinutes(sessions, stats) {
  const keys = new Set();
  if (isRecord(stats)) Object.keys(stats).forEach((key) => keys.add(key));
  if (Array.isArray(sessions)) {
    for (const session of sessions) {
      if (!isRecord(session)) continue;
      const started = toDate(session.startedAt) || toDate(session.endedAt);
      if (started) keys.add(getLocalDateKey(started));
    }
  }
  let total = 0;
  for (const key of keys) total += getFocusMinutesForDate(key, sessions, stats);
  return total;
}
