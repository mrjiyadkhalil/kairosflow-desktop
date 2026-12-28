import { normalizeAwayEvents, normalizeEmergencyPauses } from './distraction.js';

export const SESSION_STATUSES = [
  'completed',
  'skipped',
  'abandoned',
  'manual',
  'running',
  'paused',
];

export const SESSION_STORAGE_KEY = 'Pomodoro_sessions';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function getDefaultStorage() {
  if (typeof globalThis === 'undefined') return null;

  try {
    return globalThis.localStorage || null;
  } catch (error) {
    return null;
  }
}

export function createSessionId() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
  } catch (error) {
    // Fall through to fallback
  }

  return `session-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function createTimestamp() {
  return new Date().toISOString();
}

function normalizeId(value) {
  if (typeof value === 'string') {
    const id = value.trim();
    return id || null;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  return null;
}

function normalizeText(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text || null;
}

function normalizeStatus(value) {
  const status = normalizeText(value);
  if (!status) return 'manual';

  const normalizedStatus = status.toLowerCase();
  return SESSION_STATUSES.indexOf(normalizedStatus) >= 0 ? normalizedStatus : 'manual';
}

function toNonNegativeNumber(value) {
  if (value === null || value === undefined || value === '') return null;

  let number = value;
  if (typeof value === 'string') {
    if (!value.trim()) return null;
    number = Number(value);
  }

  if (typeof number !== 'number' || !Number.isFinite(number) || number < 0) {
    return null;
  }

  return number;
}

function toDate(value) {
  if (value === null || value === undefined || value === '') return null;

  let date;
  if (value instanceof Date) {
    date = new Date(value.getTime());
  } else if (typeof value === 'number' && Number.isFinite(value)) {
    date = new Date(value);
  } else if (typeof value === 'string' && value.trim()) {
    date = new Date(value);
  } else {
    return null;
  }

  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeTimestamp(value) {
  const date = toDate(value);
  return date ? date.toISOString() : null;
}

function getElapsedSeconds(startedAt, endedAt) {
  const start = toDate(startedAt);
  const end = toDate(endedAt);
  if (!start || !end) return null;

  const elapsedMilliseconds = end.getTime() - start.getTime();
  return elapsedMilliseconds >= 0 ? elapsedMilliseconds / 1000 : null;
}

/**
 * Create a complete session record. Missing identity and start-time values are
 * generated here; normalization itself only generates an identity when one is
 * not usable.
 */
export function createSessionRecord(input = {}) {
  const source = isRecord(input) ? input : {};
  const id = normalizeId(source.id) || createSessionId();
  const startedAt = normalizeTimestamp(source.startedAt) || createTimestamp();

  return normalizeSessionRecord({
    ...source,
    id,
    startedAt,
  });
}

/**
 * Return a stable, serializable shape for a stored session.
 */
export function normalizeSessionRecord(record) {
  const source = isRecord(record) ? record : {};
  const startedAt = normalizeTimestamp(source.startedAt);
  const endedAt = normalizeTimestamp(source.endedAt);
  const inputDurationMinutes = toNonNegativeNumber(source.durationMinutes);
  const inputFocusedSeconds = toNonNegativeNumber(source.focusedSeconds);
  const elapsedSeconds = getElapsedSeconds(startedAt, endedAt);

  let durationMinutes = inputDurationMinutes;
  let focusedSeconds = inputFocusedSeconds;

  if (durationMinutes === null && focusedSeconds === null) {
    focusedSeconds = elapsedSeconds === null ? 0 : elapsedSeconds;
    durationMinutes = Math.round(focusedSeconds / 60);
  } else if (durationMinutes === null) {
    durationMinutes = Math.round(focusedSeconds / 60);
  } else if (focusedSeconds === null) {
    focusedSeconds = Math.round(durationMinutes * 60);
  }

  // Phase 2 fields are additive: records saved before they existed load
  // with empty defaults and keep their original meaning.
  const emergencyPauses = normalizeEmergencyPauses(source.emergencyPauses);
  const providedEmergencyUsed = toNonNegativeNumber(source.emergencyPausesUsed);

  return {
    id: normalizeId(source.id) || createSessionId(),
    startedAt,
    endedAt,
    durationMinutes,
    focusedSeconds,
    status: normalizeStatus(source.status),
    taskId: normalizeId(source.taskId),
    taskTitle: normalizeText(source.taskTitle),
    category: normalizeText(source.category) || 'General',
    source: normalizeText(source.source) || 'manual',
    subject: normalizeText(source.subject),
    chapter: normalizeText(source.chapter || source.topic),
    plannedDurationMinutes: toNonNegativeNumber(source.plannedDurationMinutes),
    strictMode: source.strictMode === true,
    allowTabLeave: source.allowTabLeave === true,
    emergencyPausesUsed: providedEmergencyUsed !== null
      ? Math.floor(providedEmergencyUsed)
      : emergencyPauses.length,
    emergencyPauses,
    awayEvents: normalizeAwayEvents(source.awayEvents),
  };
}

/**
 * Sort a session array by its session date, newest first, without mutating it.
 * Sessions without a usable date remain at the end in their original order.
 */
export function sortSessionsDescending(sessions) {
  if (!Array.isArray(sessions)) return [];

  return sessions
    .map((session, index) => {
      const date = getSessionDate(session, null);
      return {
        session,
        index,
        timestamp: date ? date.getTime() : null,
      };
    })
    .sort((left, right) => {
      if (left.timestamp === right.timestamp) return left.index - right.index;
      if (left.timestamp === null) return 1;
      if (right.timestamp === null) return -1;
      return right.timestamp - left.timestamp;
    })
    .map((entry) => entry.session);
}

/**
 * Resolve the first usable session timestamp, falling back to the supplied
 * date. A new Date is returned so callers cannot mutate the source value.
 */
export function getSessionDate(session, fallbackDate = null) {
  const source = isRecord(session) ? session : {};
  const date = toDate(source.startedAt) || toDate(source.endedAt) || toDate(fallbackDate);
  return date ? new Date(date.getTime()) : null;
}

export function readStoredSessions(storage = getDefaultStorage()) {
  if (!storage || typeof storage.getItem !== 'function') return [];

  try {
    const storedValue = storage.getItem(SESSION_STORAGE_KEY);
    if (typeof storedValue !== 'string' || !storedValue.trim()) return [];

    const parsed = JSON.parse(storedValue);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter((record) => isRecord(record))
      .map((record) => normalizeSessionRecord(record));
  } catch (error) {
    return [];
  }
}

export function writeStoredSessions(sessions, storage = getDefaultStorage()) {
  if (!Array.isArray(sessions) || !storage || typeof storage.setItem !== 'function') {
    return false;
  }

  try {
    const normalizedSessions = sessions
      .filter((record) => isRecord(record))
      .map((record) => normalizeSessionRecord(record));
    storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(normalizedSessions));
    return true;
  } catch (error) {
    return false;
  }
}

export function upsertSession(sessions, session) {
  const currentSessions = Array.isArray(sessions) ? sessions.slice() : [];
  if (!isRecord(session)) return currentSessions;

  const normalizedSession = normalizeSessionRecord(session);
  const existingIndex = currentSessions.findIndex((existingSession) => (
    isRecord(existingSession)
      && normalizeId(existingSession.id) === normalizedSession.id
  ));

  if (existingIndex < 0) {
    return [...currentSessions, normalizedSession];
  }

  currentSessions[existingIndex] = normalizedSession;
  return currentSessions;
}

export function removeSession(sessions, sessionId) {
  if (!Array.isArray(sessions)) return [];

  const normalizedId = normalizeId(sessionId);
  if (!normalizedId) return sessions.slice();

  return sessions.filter((session) => (
    !isRecord(session) || normalizeId(session.id) !== normalizedId
  ));
}

export function getSessionDurationMinutes(session) {
  if (!isRecord(session)) return 0;

  const durationMinutes = toNonNegativeNumber(session.durationMinutes);
  if (durationMinutes !== null) return durationMinutes;

  const focusedSeconds = toNonNegativeNumber(session.focusedSeconds);
  if (focusedSeconds !== null) return focusedSeconds / 60;

  const elapsedSeconds = getElapsedSeconds(session.startedAt, session.endedAt);
  return elapsedSeconds === null ? 0 : elapsedSeconds / 60;
}

/**
 * Filter sessions by status, category, and/or search term.
 */
export function filterSessions(sessions, { status = 'all', category = 'all', search = '' } = {}) {
  if (!Array.isArray(sessions)) return [];

  const normalizedStatus = typeof status === 'string' ? status.trim().toLowerCase() : 'all';
  const normalizedCategory = typeof category === 'string' ? category.trim().toLowerCase() : 'all';
  const normalizedSearch = typeof search === 'string' ? search.trim().toLowerCase() : '';

  return sessions.filter((session) => {
    if (!isRecord(session)) return false;

    if (normalizedStatus !== 'all' && session.status !== normalizedStatus) {
      return false;
    }

    if (normalizedCategory !== 'all') {
      const sessCat = (session.category || 'General').toLowerCase();
      if (sessCat !== normalizedCategory) {
        return false;
      }
    }

    if (normalizedSearch) {
      const title = (session.taskTitle || '').toLowerCase();
      const cat = (session.category || '').toLowerCase();
      const statusText = (session.status || '').toLowerCase();
      if (!title.includes(normalizedSearch) && !cat.includes(normalizedSearch) && !statusText.includes(normalizedSearch)) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Calculate aggregate metrics from a list of sessions.
 */
export function calculateSessionStats(sessions) {
  if (!Array.isArray(sessions) || sessions.length === 0) {
    return {
      totalSessions: 0,
      completedSessions: 0,
      skippedSessions: 0,
      abandonedSessions: 0,
      totalFocusedSeconds: 0,
      totalFocusedMinutes: 0,
      completionRate: 0,
      totalAwaySeconds: 0,
      necessaryAwaySeconds: 0,
      unnecessaryAwaySeconds: 0,
      unclassifiedAwaySeconds: 0,
      distractionCount: 0,
    };
  }

  let totalSessions = 0;
  let completedSessions = 0;
  let skippedSessions = 0;
  let abandonedSessions = 0;
  let totalFocusedSeconds = 0;
  let totalAwaySeconds = 0;
  let necessaryAwaySeconds = 0;
  let unnecessaryAwaySeconds = 0;
  let unclassifiedAwaySeconds = 0;
  let distractionCount = 0;

  for (const session of sessions) {
    if (!isRecord(session)) continue;
    totalSessions += 1;
    const focusedSecs = toNonNegativeNumber(session.focusedSeconds) || 0;
    totalFocusedSeconds += focusedSecs;

    for (const event of normalizeAwayEvents(session.awayEvents)) {
      distractionCount += 1;
      totalAwaySeconds += event.durationSeconds;
      if (event.reason === 'necessary') necessaryAwaySeconds += event.durationSeconds;
      else if (event.reason === 'unnecessary') unnecessaryAwaySeconds += event.durationSeconds;
      else unclassifiedAwaySeconds += event.durationSeconds;
    }

    if (session.status === 'completed' || session.status === 'manual') {
      completedSessions += 1;
    } else if (session.status === 'skipped') {
      skippedSessions += 1;
    } else if (session.status === 'abandoned') {
      abandonedSessions += 1;
    }
  }

  const finishedCount = completedSessions + skippedSessions + abandonedSessions;
  const completionRate = finishedCount > 0 ? Math.round((completedSessions / finishedCount) * 100) : 0;

  return {
    totalSessions,
    completedSessions,
    skippedSessions,
    abandonedSessions,
    totalFocusedSeconds,
    totalFocusedMinutes: Math.round(totalFocusedSeconds / 60),
    completionRate,
    totalAwaySeconds,
    necessaryAwaySeconds,
    unnecessaryAwaySeconds,
    unclassifiedAwaySeconds,
    distractionCount,
  };
}

/**
 * Merges two session lists without duplicates.
 * Sessions with matching IDs are merged, favoring finalized status
 * (completed > abandoned / skipped > running / paused) and higher focusedSeconds.
 */
export function mergeSessionHistories(localSessions = [], cloudSessions = []) {
  const mergedMap = new Map();

  const processRecord = (record) => {
    if (!isRecord(record)) return;
    const normalized = normalizeSessionRecord(record);
    const existing = mergedMap.get(normalized.id);

    if (!existing) {
      mergedMap.set(normalized.id, normalized);
      return;
    }

    const finalStatuses = ['completed', 'abandoned', 'skipped', 'manual'];
    const isNewFinal = finalStatuses.includes(normalized.status);
    const isExistingFinal = finalStatuses.includes(existing.status);

    let winner = existing;
    if (isNewFinal && !isExistingFinal) {
      winner = normalized;
    } else if (!isNewFinal && isExistingFinal) {
      // keep existing final record
    } else if ((normalized.focusedSeconds || 0) >= (existing.focusedSeconds || 0)) {
      // Both final or both non-final: pick the one with greater focusedSeconds
      winner = normalized;
    }

    // Never lose tab-leave / emergency-pause history to the merge: union the
    // event lists by id on top of whichever record won.
    const loser = winner === normalized ? existing : normalized;
    const unionById = (winnerList, loserList) => {
      const byId = new Map();
      for (const item of [...(Array.isArray(loserList) ? loserList : []), ...(Array.isArray(winnerList) ? winnerList : [])]) {
        if (item && item.id) byId.set(item.id, item);
      }
      return Array.from(byId.values());
    };
    const awayEvents = unionById(winner.awayEvents, loser.awayEvents);
    const emergencyPauses = unionById(winner.emergencyPauses, loser.emergencyPauses);
    mergedMap.set(normalized.id, {
      ...winner,
      subject: winner.subject || loser.subject || null,
      chapter: winner.chapter || loser.chapter || null,
      plannedDurationMinutes: winner.plannedDurationMinutes ?? loser.plannedDurationMinutes ?? null,
      strictMode: winner.strictMode === true || loser.strictMode === true,
      allowTabLeave: winner.allowTabLeave === true || loser.allowTabLeave === true,
      emergencyPauses,
      emergencyPausesUsed: Math.max(winner.emergencyPausesUsed || 0, loser.emergencyPausesUsed || 0, emergencyPauses.length),
      awayEvents,
    });
  };

  (Array.isArray(localSessions) ? localSessions : []).forEach(processRecord);
  (Array.isArray(cloudSessions) ? cloudSessions : []).forEach(processRecord);

  return sortSessionsDescending(Array.from(mergedMap.values()));
}
