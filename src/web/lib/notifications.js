/**
 * Small, dependency-free helpers for browser notifications.
 *
 * Nothing in this module reads browser globals while it is being imported. That
 * keeps it safe to import from a server component or during a Node test run.
 */

const SUPPORTED_NOTIFICATION_KINDS = new Set([
  'focus-complete',
  'break-complete',
  'daily-goal',
  'streak-milestone',
]);

const VALID_PERMISSIONS = new Set(['default', 'granted', 'denied', 'unsupported']);
const DEFAULT_ICON = '/icon';
const DEFAULT_BADGE = '/icon';
const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000;

const PRESENTATION_DATA_KEYS = new Set([
  'title',
  'body',
  'message',
  'icon',
  'badge',
  'tag',
  'actions',
  'notificationActions',
]);

const NOTIFICATION_OPTION_KEYS = new Set([
  'body',
  'data',
  'dir',
  'icon',
  'image',
  'badge',
  'lang',
  'renotify',
  'requireInteraction',
  'silent',
  'tag',
  'timestamp',
  'vibrate',
  'actions',
]);

/**
 * Defaults used by getNotificationSettings. Event switches are intentionally
 * independent so callers can disable one notification kind without disabling
 * the rest. Permission is never requested as a side effect of these defaults.
 */
export const NOTIFICATION_SETTINGS_DEFAULTS = Object.freeze({
  enabled: true,
  focusComplete: true,
  breakComplete: true,
  dailyGoal: true,
  streakMilestone: true,
  cooldownMs: DEFAULT_COOLDOWN_MS,
});

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function getGlobalObject() {
  if (typeof globalThis === 'undefined') return null;
  return globalThis;
}

function getNotificationApi() {
  const globalObject = getGlobalObject();
  if (!globalObject) return null;

  try {
    if (globalObject.Notification) return globalObject.Notification;
    return globalObject.window && globalObject.window.Notification
      ? globalObject.window.Notification
      : null;
  } catch (error) {
    return null;
  }
}

function normalizeText(value, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const text = value.trim();
  return text || fallback;
}

function parseBoolean(value, fallback = null) {
  if (typeof value === 'boolean') return value;

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'on') {
      return true;
    }
    if (normalized === 'false' || normalized === '0' || normalized === 'no' || normalized === 'off') {
      return false;
    }
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value === 1) return true;
    if (value === 0) return false;
  }

  return fallback;
}

function getSettingValue(source, keys, fallback) {
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(source, key) || source[key] === undefined) continue;
    const parsed = parseBoolean(source[key], null);
    if (parsed !== null) return parsed;
  }

  return fallback;
}

function normalizeCooldown(value, fallback = DEFAULT_COOLDOWN_MS) {
  const number = getFiniteNumber(value);
  if (number === null || number < 0) return fallback;
  return Math.round(number);
}

function normalizeKind(kind) {
  const normalized = typeof kind === 'string' ? kind.trim().toLowerCase() : '';
  return SUPPORTED_NOTIFICATION_KINDS.has(normalized) ? normalized : 'generic';
}

function getFiniteNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && !value.trim()) return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function getFirstFiniteNumber(source, keys) {
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
    const number = getFiniteNumber(source[key]);
    if (number !== null) return number;
  }

  return null;
}

function formatMinutes(value) {
  const minutes = Math.max(0, Math.round(value));
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

/**
 * Make data safe to pass to the Notification API's structured-clone boundary.
 * Unsupported values and circular references are omitted instead of making a
 * notification throw while it is being displayed.
 */
function cloneNotificationData(value, seen = new WeakSet(), depth = 0) {
  if (depth > 6) return undefined;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;

  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  }

  if (typeof value !== 'object') return undefined;
  if (seen.has(value)) return undefined;
  seen.add(value);

  if (Array.isArray(value)) {
    const result = [];
    for (const item of value) {
      const cloned = cloneNotificationData(item, seen, depth + 1);
      if (cloned !== undefined) result.push(cloned);
    }
    seen.delete(value);
    return result;
  }

  const result = {};
  let keys = [];
  try {
    keys = Object.keys(value);
  } catch (error) {
    seen.delete(value);
    return result;
  }

  for (const key of keys) {
    try {
      const cloned = cloneNotificationData(value[key], seen, depth + 1);
      if (cloned !== undefined) result[key] = cloned;
    } catch (error) {
      // A throwing getter should not prevent a notification from being shown.
    }
  }

  seen.delete(value);
  return result;
}

function normalizeAction(action) {
  if (!isRecord(action)) return null;

  const actionName = normalizeText(action.action);
  if (!actionName) return null;

  const title = normalizeText(action.title, actionName);
  const normalized = { action: actionName, title };
  const icon = normalizeText(action.icon);
  if (icon) normalized.icon = icon;
  return normalized;
}

function normalizeActions(actions) {
  if (!Array.isArray(actions)) return [];

  return actions
    .slice(0, 3)
    .map(normalizeAction)
    .filter(Boolean);
}

function getPayloadDefaults(kind, source) {
  const duration = getFirstFiniteNumber(source, ['durationMinutes', 'minutes', 'duration']);
  const taskTitle = normalizeText(source.taskTitle || source.task || source.taskName);

  switch (kind) {
    case 'focus-complete': {
      const durationText = duration === null ? '' : ` ${formatMinutes(duration)} focus session`;
      const taskText = taskTitle ? ` for “${taskTitle}”` : '';
      return {
        title: 'Focus session complete',
        body: duration === null
          ? `Nice work! Your focus session is complete${taskText}.`
          : `Nice work! Your${durationText}${taskText} is complete.`,
      };
    }

    case 'break-complete':
      return {
        title: 'Break complete',
        body: duration === null
          ? 'Your break is over. Ready to focus?'
          : `Your ${formatMinutes(duration)} break is over. Ready to focus?`,
      };

    case 'daily-goal': {
      const goal = getFirstFiniteNumber(source, ['goalMinutes', 'targetMinutes', 'dailyTarget']);
      const completed = getFirstFiniteNumber(source, ['minutes', 'todayMinutes', 'completedMinutes']);
      let body = 'You reached your daily focus goal.';
      if (completed !== null && goal !== null) {
        body = `Daily goal reached: ${formatMinutes(completed)} of ${formatMinutes(goal)} focused.`;
      } else if (goal !== null) {
        body = `You reached your ${formatMinutes(goal)} daily focus goal.`;
      }

      return { title: 'Daily goal reached', body };
    }

    case 'streak-milestone': {
      const streak = getFirstFiniteNumber(source, ['streak', 'streakDays', 'days', 'milestone']);
      return {
        title: 'Streak milestone',
        body: streak === null
          ? 'You reached a new focus streak milestone.'
          : `You’re on a ${Math.max(0, Math.round(streak))}-day focus streak!`,
      };
    }

    default:
      return {
        title: 'KairosFlow notification',
        body: 'You have a new focus update.',
      };
  }
}

function getNotificationData(source, kind) {
  const data = {};

  for (const key of Object.keys(source)) {
    if (PRESENTATION_DATA_KEYS.has(key)) continue;

    try {
      const cloned = cloneNotificationData(source[key]);
      if (cloned !== undefined) data[key] = cloned;
    } catch (error) {
      // Ignore malformed values in optional notification metadata.
    }
  }

  // The kind is useful to a service-worker click handler and cannot be
  // overridden by caller data.
  data.kind = kind;
  return data;
}

/**
 * Return a normalized settings object. Unknown values are ignored and common
 * persisted-setting aliases are accepted for backwards-compatible callers.
 */
export function getNotificationSettings(rawSettings) {
  const source = isRecord(rawSettings) ? rawSettings : {};

  return {
    enabled: getSettingValue(
      source,
      ['enabled', 'notificationsEnabled', 'enableNotifications'],
      NOTIFICATION_SETTINGS_DEFAULTS.enabled,
    ),
    focusComplete: getSettingValue(
      source,
      ['focusComplete', 'notifyOnFocusComplete', 'focusCompleteNotifications'],
      NOTIFICATION_SETTINGS_DEFAULTS.focusComplete,
    ),
    breakComplete: getSettingValue(
      source,
      ['breakComplete', 'notifyOnBreakComplete', 'breakCompleteNotifications'],
      NOTIFICATION_SETTINGS_DEFAULTS.breakComplete,
    ),
    dailyGoal: getSettingValue(
      source,
      ['dailyGoal', 'notifyOnDailyGoal', 'dailyGoalNotifications'],
      NOTIFICATION_SETTINGS_DEFAULTS.dailyGoal,
    ),
    streakMilestone: getSettingValue(
      source,
      ['streakMilestone', 'notifyOnStreakMilestone', 'streakMilestoneNotifications'],
      NOTIFICATION_SETTINGS_DEFAULTS.streakMilestone,
    ),
    cooldownMs: normalizeCooldown(
      source.cooldownMs ?? source.notificationCooldownMs,
      NOTIFICATION_SETTINGS_DEFAULTS.cooldownMs,
    ),
  };
}

/**
 * Whether the current runtime exposes a usable Notification API. This checks
 * globalThis rather than window so importing and calling it during SSR is safe.
 */
export function isNotificationSupported() {
  const notificationApi = getNotificationApi();
  if (!notificationApi) return false;

  return typeof notificationApi === 'function'
    || (typeof notificationApi === 'object'
      && (typeof notificationApi.requestPermission === 'function'
        || typeof notificationApi.permission === 'string'));
}

/**
 * Read the current browser permission without throwing. "unsupported" is
 * explicit so callers can distinguish SSR/unsupported browsers from a user
 * who has not answered a permission prompt yet.
 */
export function getNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported';

  const notificationApi = getNotificationApi();
  try {
    const permission = notificationApi && notificationApi.permission;
    return VALID_PERMISSIONS.has(permission) && permission !== 'unsupported'
      ? permission
      : 'default';
  } catch (error) {
    return 'unsupported';
  }
}

/**
 * Ask for permission only when this function is explicitly called. Existing
 * granted/denied states are returned without invoking requestPermission.
 */
export async function requestNotificationPermission() {
  const currentPermission = getNotificationPermission();
  if (currentPermission === 'unsupported' || currentPermission !== 'default') {
    return currentPermission;
  }

  const notificationApi = getNotificationApi();
  if (!notificationApi || typeof notificationApi.requestPermission !== 'function') {
    return currentPermission;
  }

  try {
    const requestedPermission = await notificationApi.requestPermission.call(notificationApi);
    if (VALID_PERMISSIONS.has(requestedPermission) && requestedPermission !== 'unsupported') {
      return requestedPermission;
    }
  } catch (error) {
    // Some browsers reject the request when called outside a user gesture.
    // Reading the state again still captures a transition to "denied".
  }

  return getNotificationPermission();
}

/**
 * Create a safe, serializable payload for one of the app's notification kinds.
 * Caller-provided title/body/icon/badge/tag and action buttons are optional.
 */
export function createNotificationPayload(kind, data = {}) {
  const normalizedKind = normalizeKind(kind);
  const source = isRecord(data) ? data : {};
  const defaults = getPayloadDefaults(normalizedKind, source);
  const actions = normalizeActions(source.actions || source.notificationActions);

  const payload = {
    kind: normalizedKind,
    title: normalizeText(source.title, defaults.title),
    body: normalizeText(source.body || source.message, defaults.body),
    icon: normalizeText(source.icon, DEFAULT_ICON),
    badge: normalizeText(source.badge, DEFAULT_BADGE),
    tag: normalizeText(source.tag, `pomodoro-${normalizedKind === 'generic' ? 'notification' : normalizedKind}`),
    data: getNotificationData(source, normalizedKind),
  };

  if (actions.length > 0) payload.actions = actions;
  return payload;
}

function normalizePayload(payload) {
  if (!isRecord(payload)) return createNotificationPayload('generic');

  const payloadData = isRecord(payload.data) ? payload.data : {};
  const source = { ...payloadData, ...payload };
  delete source.data;
  return createNotificationPayload(payload.kind, source);
}

function getNotificationOptions(payload, options) {
  const source = isRecord(options) ? options : {};
  const notificationOptions = {
    body: payload.body,
    icon: payload.icon,
    badge: payload.badge,
    tag: payload.tag,
    data: cloneNotificationData(payload.data) || {},
  };

  if (Array.isArray(payload.actions) && payload.actions.length > 0) {
    notificationOptions.actions = payload.actions;
  }

  for (const key of NOTIFICATION_OPTION_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue;

    if (key === 'actions') {
      const actions = normalizeActions(source.actions);
      if (actions.length > 0) notificationOptions.actions = actions;
      else delete notificationOptions.actions;
      continue;
    }

    if (key === 'data') {
      const data = cloneNotificationData(source.data);
      if (data !== undefined) notificationOptions.data = data;
      continue;
    }

    if (['body', 'dir', 'icon', 'image', 'badge', 'lang', 'tag'].includes(key)) {
      const value = normalizeText(source[key]);
      if (value) notificationOptions[key] = value;
      continue;
    }

    if (key === 'timestamp') {
      const timestamp = getFiniteNumber(source.timestamp);
      if (timestamp !== null) notificationOptions.timestamp = timestamp;
      continue;
    }

    if (key === 'vibrate') {
      if (Array.isArray(source.vibrate)) {
        const vibrate = source.vibrate
          .map((value) => getFiniteNumber(value))
          .filter((value) => value !== null && value >= 0);
        if (vibrate.length > 0) notificationOptions.vibrate = vibrate;
      }
      continue;
    }

    const booleanValue = parseBoolean(source[key], null);
    if (booleanValue !== null) notificationOptions[key] = booleanValue;
  }

  return notificationOptions;
}

/**
 * Display a notification in the foreground. It returns the Notification
 * instance on success and null when the API is unavailable, permission is not
 * granted, or the browser rejects construction.
 */
export function showForegroundNotification(payload, options = {}) {
  const notificationApi = getNotificationApi();
  if (!notificationApi || typeof notificationApi !== 'function') return null;
  if (getNotificationPermission() !== 'granted') return null;

  const normalizedPayload = normalizePayload(payload);
  const notificationOptions = getNotificationOptions(normalizedPayload, options);

  try {
    return new notificationApi(normalizedPayload.title, notificationOptions);
  } catch (error) {
    return null;
  }
}

function hasServiceWorkerApi() {
  const globalObject = getGlobalObject();
  if (!globalObject) return false;

  try {
    const navigatorObject = globalObject.navigator || (globalObject.window && globalObject.window.navigator);
    const serviceWorker = navigatorObject && navigatorObject.serviceWorker;
    return Boolean(serviceWorker && (serviceWorker.ready || typeof serviceWorker.getRegistration === 'function'));
  } catch (error) {
    return false;
  }
}

async function resolveServiceWorkerRegistration(options) {
  const source = isRecord(options) ? options : {};
  let registration = source.registration ?? source.serviceWorkerRegistration;

  if (registration) {
    try {
      registration = await registration;
      if (registration && typeof registration.showNotification === 'function') return registration;
    } catch (error) {
      // Fall through and try the browser's active registration.
    }
  }

  const globalObject = getGlobalObject();
  if (!globalObject) return null;

  let serviceWorker;
  try {
    const navigatorObject = globalObject.navigator || (globalObject.window && globalObject.window.navigator);
    serviceWorker = navigatorObject && navigatorObject.serviceWorker;
  } catch (error) {
    return null;
  }
  if (!serviceWorker) return null;

  let readyPromise = null;
  try {
    readyPromise = serviceWorker.ready;
  } catch (error) {
    readyPromise = null;
  }

  if (readyPromise) {
    try {
      registration = await readyPromise;
      if (registration && typeof registration.showNotification === 'function') return registration;
    } catch (error) {
      // A rejected ready promise can still be followed by getRegistration.
    }
  }

  let getRegistration = null;
  try {
    getRegistration = serviceWorker.getRegistration;
  } catch (error) {
    getRegistration = null;
  }

  if (typeof getRegistration === 'function') {
    try {
      registration = await getRegistration.call(serviceWorker);
      if (registration && typeof registration.showNotification === 'function') return registration;
    } catch (error) {
      // No usable service-worker registration is available.
    }
  }

  return null;
}

/**
 * Display a notification through a ServiceWorkerRegistration. The return value
 * is a boolean because the native showNotification method resolves undefined.
 */
export async function showServiceWorkerNotification(payload, options = {}) {
  if (getNotificationPermission() !== 'granted') return false;

  let registration;
  try {
    registration = await resolveServiceWorkerRegistration(options);
  } catch (error) {
    return false;
  }
  if (!registration) return false;

  const normalizedPayload = normalizePayload(payload);
  const notificationOptions = getNotificationOptions(normalizedPayload, options);

  try {
    await registration.showNotification(normalizedPayload.title, notificationOptions);
    return true;
  } catch (error) {
    return false;
  }
}

/**
 * Use a service worker when one is explicitly requested or available, then
 * fall back to a foreground notification. A foreground result is returned
 * directly when no asynchronous service-worker lookup is needed; callers may
 * safely await either form.
 */
export function showAppNotification(payload, options = {}) {
  const source = isRecord(options) ? options : {};
  const hasExplicitRegistration = source.registration != null || source.serviceWorkerRegistration != null;
  const useServiceWorker = !source.forceForeground
    && source.useServiceWorker !== false
    && (source.useServiceWorker === true
      || source.preferServiceWorker === true
      || source.background === true
      || hasExplicitRegistration
      || hasServiceWorkerApi());

  if (!useServiceWorker) return showForegroundNotification(payload, options);

  return showServiceWorkerNotification(payload, options)
    .then((shown) => (shown ? shown : showForegroundNotification(payload, options)))
    .catch(() => showForegroundNotification(payload, options));
}

function getDefaultStorage() {
  const globalObject = getGlobalObject();
  if (!globalObject) return null;

  try {
    if (globalObject.localStorage) return globalObject.localStorage;
    return globalObject.window && globalObject.window.localStorage
      ? globalObject.window.localStorage
      : null;
  } catch (error) {
    return null;
  }
}

function normalizeStorageKey(key) {
  if (typeof key === 'string') {
    const normalized = key.trim();
    return normalized || null;
  }

  if (typeof key === 'number' && Number.isFinite(key)) return String(key);
  return null;
}

function getStorageValue(storage, key) {
  if (!storage) return { available: false, value: null };

  try {
    if (typeof storage.getItem === 'function') {
      return { available: true, value: storage.getItem(key) };
    }
    if (typeof storage.get === 'function') {
      return { available: true, value: storage.get(key) };
    }
  } catch (error) {
    return { available: true, value: null, failed: true };
  }

  return { available: false, value: null };
}

function setStorageValue(storage, key, value) {
  if (!storage) return false;

  try {
    if (typeof storage.setItem === 'function') {
      storage.setItem(key, String(value));
      return true;
    }
    if (typeof storage.set === 'function') {
      storage.set(key, String(value));
      return true;
    }
  } catch (error) {
    return false;
  }

  return false;
}

function removeStorageValue(storage, key) {
  if (!storage) return false;

  try {
    if (typeof storage.removeItem === 'function') {
      storage.removeItem(key);
      return true;
    }
    if (typeof storage.delete === 'function') {
      storage.delete(key);
      return true;
    }
  } catch (error) {
    return false;
  }

  return false;
}

function normalizeTimestamp(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.getTime();
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

/**
 * Return true when a notification key has not been shown during the supplied
 * cooldown. If storage cannot be read, fail open so a storage outage does not
 * silently disable all notifications.
 */
export function shouldNotifyForKey(
  key,
  storage = getDefaultStorage(),
  nowMs = Date.now(),
  cooldownMs = NOTIFICATION_SETTINGS_DEFAULTS.cooldownMs,
) {
  const normalizedKey = normalizeStorageKey(key);
  if (!normalizedKey) return false;

  const stored = getStorageValue(storage, normalizedKey);
  if (!stored.available || stored.failed) return true;

  const previousTimestamp = getFiniteNumber(stored.value);
  if (previousTimestamp === null) return true;

  const now = normalizeTimestamp(nowMs);
  const cooldown = normalizeCooldown(cooldownMs);
  return now - previousTimestamp >= cooldown;
}

/**
 * Record the time a notification key was shown. It returns false when the
 * supplied storage cannot be written, without throwing into the app flow.
 */
export function markNotificationShown(key, storage = getDefaultStorage(), nowMs = Date.now()) {
  const normalizedKey = normalizeStorageKey(key);
  if (!normalizedKey) return false;
  return setStorageValue(storage, normalizedKey, normalizeTimestamp(nowMs));
}

/**
 * Remove one notification key from deduplication storage.
 */
export function resetNotificationDeduplication(key, storage = getDefaultStorage()) {
  const normalizedKey = normalizeStorageKey(key);
  if (!normalizedKey) return false;
  return removeStorageValue(storage, normalizedKey);
}
