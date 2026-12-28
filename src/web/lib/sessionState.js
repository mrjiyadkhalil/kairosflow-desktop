/**
 * Extension-ready record of the current timer session (Phase 2E).
 *
 * Contract for a future browser extension
 * ---------------------------------------
 * Storage key (localStorage, same origin as the site):
 *   "KairosFlow_currentSessionState"
 *
 * Window event (dispatched in the page on every published change):
 *   "kairosflow:session-state-changed"
 *   new CustomEvent("kairosflow:session-state-changed", { detail: payload })
 *
 * Payload shape (serializable, versioned):
 * {
 *   version: 1,
 *   sessionId: string | null,        // focus session id, null for breaks/idle
 *   mode: "work" | "short" | "long",
 *   status: "idle" | "running" | "paused",
 *   isFocus: boolean,                // mode === "work"
 *   endTime: number | null,          // epoch ms when the running timer ends;
 *                                    // null when paused or idle
 *   timeLeftSeconds: number,
 *   totalSeconds: number,
 *   startedAt: string | null,        // ISO timestamp, focus sessions only
 *   subject: string,                 // session intention ("" when unset)
 *   chapter: string,                 // session intention ("" when unset)
 *   taskId: string | null,
 *   taskTitle: string | null,
 *   strictMode: boolean,
 *   allowTabLeave: boolean,          // true = Class / Background Mode
 *   emergencyPausesRemaining: number | null, // null = strict mode off
 *   updatedAt: string,               // ISO timestamp of this publication
 * }
 *
 * A content script can simply read the localStorage key on the KairosFlow
 * origin (storage is shared with the page), or listen for the event from an
 * injected page script. The pre-existing postMessage bridge in
 * kairosflow-extension-bridge.js is unchanged and still used for the
 * Focus Lock extension's FOCUS_START/PAUSE/RESUME/END actions.
 */

export const SESSION_STATE_STORAGE_KEY = "KairosFlow_currentSessionState";
export const SESSION_STATE_EVENT = "kairosflow:session-state-changed";
export const SESSION_STATE_VERSION = 1;

const TIMER_MODES = ["work", "short", "long"];
const TIMER_STATUSES = ["idle", "running", "paused"];

function getDefaultStorage() {
  try {
    return globalThis.localStorage || null;
  } catch (error) {
    return null;
  }
}

function getDefaultTarget() {
  try {
    return globalThis.window || globalThis || null;
  } catch (error) {
    return null;
  }
}

function toNonNegativeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function normalizeText(value) {
  return typeof value === "string" ? value : "";
}

export function normalizeSessionState(input = {}) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const mode = TIMER_MODES.includes(source.mode) ? source.mode : "work";
  const status = TIMER_STATUSES.includes(source.status) ? source.status : "idle";
  const endTime = Number(source.endTime);
  return {
    version: SESSION_STATE_VERSION,
    sessionId: typeof source.sessionId === "string" && source.sessionId.trim() ? source.sessionId : null,
    mode,
    status,
    isFocus: mode === "work",
    endTime: status === "running" && Number.isFinite(endTime) && endTime > 0 ? endTime : null,
    timeLeftSeconds: Math.round(toNonNegativeNumber(source.timeLeftSeconds)),
    totalSeconds: Math.round(toNonNegativeNumber(source.totalSeconds)),
    startedAt: typeof source.startedAt === "string" ? source.startedAt : null,
    subject: normalizeText(source.subject),
    chapter: normalizeText(source.chapter),
    taskId: typeof source.taskId === "string" && source.taskId.trim() ? source.taskId : null,
    taskTitle: typeof source.taskTitle === "string" ? source.taskTitle : null,
    strictMode: source.strictMode === true,
    allowTabLeave: source.allowTabLeave === true,
    emergencyPausesRemaining:
      source.strictMode === true && Number.isFinite(Number(source.emergencyPausesRemaining))
        ? Math.max(0, Math.round(Number(source.emergencyPausesRemaining)))
        : null,
    updatedAt: typeof source.updatedAt === "string" ? source.updatedAt : new Date().toISOString(),
  };
}

/**
 * Persist the state to localStorage and dispatch the change event.
 * Returns the normalized payload that was published.
 */
export function publishSessionState(state, { storage = getDefaultStorage(), target = getDefaultTarget() } = {}) {
  const payload = normalizeSessionState({ ...state, updatedAt: new Date().toISOString() });

  try {
    if (storage && typeof storage.setItem === "function") {
      storage.setItem(SESSION_STATE_STORAGE_KEY, JSON.stringify(payload));
    }
  } catch (error) {
    // Storage can be unavailable (private mode/quota); the event still fires.
  }

  try {
    const EventCtor = target && (target.CustomEvent || globalThis.CustomEvent);
    if (target && typeof target.dispatchEvent === "function" && typeof EventCtor === "function") {
      target.dispatchEvent(new EventCtor(SESSION_STATE_EVENT, { detail: payload }));
    }
  } catch (error) {}

  return payload;
}

export function readSessionState({ storage = getDefaultStorage() } = {}) {
  try {
    if (!storage || typeof storage.getItem !== "function") return null;
    const raw = storage.getItem(SESSION_STATE_STORAGE_KEY);
    if (!raw) return null;
    return normalizeSessionState(JSON.parse(raw));
  } catch (error) {
    return null;
  }
}
