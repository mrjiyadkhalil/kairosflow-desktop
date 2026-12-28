/**
 * Dependency-free analytics helpers for session history and legacy daily
 * statistics. All dates are interpreted in the user's local timezone so the
 * results line up with the rest of the application.
 */

export const ANALYTICS_RANGES = Object.freeze({
  '7d': Object.freeze({ key: '7d', label: 'Last 7 days', days: 7 }),
  '30d': Object.freeze({ key: '30d', label: 'Last 30 days', days: 30 }),
  '90d': Object.freeze({ key: '90d', label: 'Last 90 days', days: 90 }),
  all: Object.freeze({ key: 'all', label: 'All time', days: null }),
});

const QUALIFYING_STATUSES = new Set(['completed', 'manual', 'running', 'paused']);
const FINISHED_STATUSES = new Set(['completed', 'manual', 'skipped', 'abandoned']);
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_HEATMAP_WEEKS = 12;
const MONTH_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function toFiniteNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function toNonNegativeNumber(value) {
  const number = toFiniteNumber(value);
  return number !== null && number >= 0 ? number : null;
}

function toDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (typeof value !== 'string' || !value.trim()) return null;

  const trimmed = value.trim();
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const localDate = new Date(year, month - 1, day);

    if (
      localDate.getFullYear() !== year
      || localDate.getMonth() !== month - 1
      || localDate.getDate() !== day
    ) {
      return null;
    }

    return localDate;
  }

  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getSafeReferenceDate(referenceDate) {
  return toDate(referenceDate) || new Date();
}

function startOfDay(date) {
  const result = new Date(date.getTime());
  result.setHours(0, 0, 0, 0);
  return result;
}

function getDateKey(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';

  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function getDateFromKey(dateKey) {
  if (typeof dateKey !== 'string' || !DATE_KEY_PATTERN.test(dateKey)) return null;

  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year
    || date.getMonth() !== month - 1
    || date.getDate() !== day
  ) {
    return null;
  }

  return date;
}

function isValidDateKey(dateKey) {
  return Boolean(getDateFromKey(dateKey));
}

function normalizeRange(range, fallback = '7d') {
  const value = typeof range === 'string' ? range.trim().toLowerCase() : '';
  return Object.prototype.hasOwnProperty.call(ANALYTICS_RANGES, value)
    ? value
    : fallback;
}

function roundMetric(value) {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function normalizeStatus(value) {
  if (typeof value !== 'string' || !value.trim()) return 'manual';
  return value.trim().toLowerCase();
}

function getSessionDateKey(session) {
  if (!isRecord(session)) return '';

  const startedDate = toDate(session.startedAt);
  if (startedDate) return getDateKey(startedDate);

  const endedDate = toDate(session.endedAt);
  return endedDate ? getDateKey(endedDate) : '';
}

function getSessionFocusMinutes(session) {
  if (!isRecord(session)) return 0;

  const focusedSeconds = toNonNegativeNumber(session.focusedSeconds);
  if (focusedSeconds !== null && focusedSeconds > 0) {
    return focusedSeconds / 60;
  }

  const durationMinutes = toNonNegativeNumber(session.durationMinutes);
  return durationMinutes !== null && durationMinutes > 0 ? durationMinutes : 0;
}

function getLegacyMinutesForDate(dateKey, stats) {
  if (!isRecord(stats) || !isValidDateKey(dateKey)) return 0;

  const dayData = stats[dateKey];
  let minutes = 0;

  if (typeof dayData === 'number' || typeof dayData === 'string') {
    minutes = toNonNegativeNumber(dayData) || 0;
  } else if (isRecord(dayData)) {
    minutes = toNonNegativeNumber(dayData.minutes) || 0;
  }

  return minutes;
}

function getSessionMetrics(sessions) {
  if (!Array.isArray(sessions)) return [];

  const metrics = [];
  for (const session of sessions) {
    if (!isRecord(session)) continue;

    const dateKey = getSessionDateKey(session);
    const status = normalizeStatus(session.status);
    const minutes = getSessionFocusMinutes(session);
    if (!dateKey || !QUALIFYING_STATUSES.has(status) || minutes <= 0) continue;

    const date = toDate(session.startedAt) || toDate(session.endedAt);
    if (!date) continue;

    metrics.push({
      session,
      dateKey,
      date,
      status,
      minutes,
      hour: date.getHours(),
    });
  }

  return metrics;
}

function getRangeFilter(range, referenceDate, fallback = '7d') {
  const normalizedRange = normalizeRange(range, fallback);
  const reference = startOfDay(getSafeReferenceDate(referenceDate));
  const endDateKey = getDateKey(reference);

  if (normalizedRange === 'all') {
    return {
      range: normalizedRange,
      reference,
      startDateKey: null,
      endDateKey: null,
    };
  }

  const startDate = getRangeStartDate(normalizedRange, reference);
  return {
    range: normalizedRange,
    reference,
    startDateKey: getDateKey(startDate),
    endDateKey,
  };
}

function isDateInRange(dateKey, rangeFilter) {
  if (!isValidDateKey(dateKey)) return false;
  if (rangeFilter.range === 'all') return true;
  return dateKey >= rangeFilter.startDateKey && dateKey <= rangeFilter.endDateKey;
}

function getKeysFromStats(stats, rangeFilter) {
  if (!isRecord(stats)) return [];

  return Object.keys(stats)
    .filter((dateKey) => isValidDateKey(dateKey) && isDateInRange(dateKey, rangeFilter))
    .sort();
}

function getKeysFromMetrics(metrics, rangeFilter) {
  return Array.from(new Set(
    metrics
      .map((metric) => metric.dateKey)
      .filter((dateKey) => isDateInRange(dateKey, rangeFilter)),
  )).sort();
}

function getDateKeysBetween(startKey, endKey) {
  const startDate = getDateFromKey(startKey);
  const endDate = getDateFromKey(endKey);
  if (!startDate || !endDate || startDate > endDate) return [];

  const keys = [];
  const cursor = new Date(startDate.getTime());
  while (cursor <= endDate) {
    keys.push(getDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return keys;
}

function getAllTimeDateKeys(metrics, stats, rangeFilter) {
  const keys = Array.from(new Set([
    ...getKeysFromStats(stats, rangeFilter),
    ...getKeysFromMetrics(metrics, rangeFilter),
  ])).sort();

  if (keys.length < 2) return keys;
  return getDateKeysBetween(keys[0], keys[keys.length - 1]);
}

function formatDateLabel(dateKey) {
  const date = getDateFromKey(dateKey);
  if (!date) return dateKey;
  return `${MONTH_LABELS[date.getMonth()]} ${date.getDate()}`;
}

function formatHourLabel(hour) {
  const normalizedHour = ((hour % 24) + 24) % 24;
  const suffix = normalizedHour >= 12 ? 'PM' : 'AM';
  const displayHour = normalizedHour % 12 || 12;
  return `${displayHour} ${suffix}`;
}

function getBreakdownPercentage(minutes, totalMinutes) {
  return totalMinutes > 0 ? Math.round((minutes / totalMinutes) * 100) : 0;
}

function sortBreakdown(left, right, nameKey) {
  if (right.minutes !== left.minutes) return right.minutes - left.minutes;
  return String(left[nameKey]).localeCompare(String(right[nameKey]));
}

/**
 * Saturday–Friday week containing the reference date. `elapsedDays` counts
 * the days already reached in that week (Saturday = 1 ... Friday = 7), so a
 * weekly daily average never divides by days that have not happened yet.
 */
export function getSaturdayFridayWeek(referenceDate = new Date()) {
  const reference = startOfDay(getSafeReferenceDate(referenceDate));
  const day = reference.getDay(); // 0 Sun ... 6 Sat
  const elapsedDays = ((day + 1) % 7) + 1;
  const startDate = new Date(reference);
  startDate.setDate(reference.getDate() - (elapsedDays - 1));

  const dateKeys = [];
  const elapsedDateKeys = [];
  for (let index = 0; index < 7; index += 1) {
    const cursor = new Date(startDate);
    cursor.setDate(startDate.getDate() + index);
    const key = getDateKey(cursor);
    dateKeys.push(key);
    if (index < elapsedDays) elapsedDateKeys.push(key);
  }

  return {
    startDateKey: dateKeys[0],
    endDateKey: dateKeys[dateKeys.length - 1],
    elapsedDays,
    dateKeys,
    elapsedDateKeys,
  };
}

export function getElapsedDaysInSaturdayFridayWeek(referenceDate = new Date()) {
  return getSaturdayFridayWeek(referenceDate).elapsedDays;
}

/**
 * Return the first local calendar day in a supported range. `all` has no
 * bounded start and therefore returns null.
 */
export function getRangeStartDate(range, referenceDate = new Date()) {
  const normalizedRange = normalizeRange(range, '7d');
  const rangeConfig = ANALYTICS_RANGES[normalizedRange];
  if (!rangeConfig.days) return null;

  const startDate = startOfDay(getSafeReferenceDate(referenceDate));
  startDate.setDate(startDate.getDate() - rangeConfig.days + 1);
  return startDate;
}

/**
 * Return inclusive, ascending YYYY-MM-DD keys for a bounded range. All-time
 * ranges are data-dependent and return an empty list from this helper.
 */
export function getAnalyticsDateKeys(range = '7d', referenceDate = new Date()) {
  const normalizedRange = normalizeRange(range, '7d');
  const rangeConfig = ANALYTICS_RANGES[normalizedRange];
  if (!rangeConfig.days) return [];

  const startDate = getRangeStartDate(normalizedRange, referenceDate);
  const endDate = startOfDay(getSafeReferenceDate(referenceDate));
  const keys = [];
  const cursor = new Date(startDate.getTime());

  for (let index = 0; index < rangeConfig.days; index += 1) {
    keys.push(getDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  // Keep this guard in case a future range definition and an invalid date
  // ever disagree about the number of generated days.
  return keys.filter((key) => key <= getDateKey(endDate));
}

/**
 * Reconcile a date's legacy aggregate and session history without double
 * counting. Skipped sessions are ignored; the larger source wins.
 */
export function getFocusMinutesForDate(dateKey, sessions = [], stats = {}) {
  if (!isValidDateKey(dateKey)) return 0;

  let sessionMinutes = 0;
  if (Array.isArray(sessions)) {
    for (const session of sessions) {
      if (!isRecord(session) || getSessionDateKey(session) !== dateKey) continue;

      const status = normalizeStatus(session.status);
      if (!QUALIFYING_STATUSES.has(status)) continue;
      sessionMinutes += getSessionFocusMinutes(session);
    }
  }

  return Math.max(getLegacyMinutesForDate(dateKey, stats), Math.round(sessionMinutes));
}

/**
 * Build hourly focus buckets for a bounded range or all available sessions.
 */
export function calculateHourlyDistribution(sessions, range = 'all', referenceDate = new Date()) {
  const rangeFilter = getRangeFilter(range, referenceDate, 'all');
  const buckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: formatHourLabel(hour),
    minutes: 0,
    sessionCount: 0,
  }));

  for (const metric of getSessionMetrics(sessions)) {
    if (!isDateInRange(metric.dateKey, rangeFilter)) continue;
    const bucket = buckets[metric.hour];
    bucket.minutes += metric.minutes;
    bucket.sessionCount += 1;
  }

  return buckets.map((bucket) => ({
    ...bucket,
    minutes: roundMetric(bucket.minutes),
  }));
}

/**
 * Aggregate qualifying focus by category. If legacy stats exceed the session
 * total for a day, the unreconciled remainder is represented as General so
 * category totals do not silently lose historical minutes.
 */
export function calculateCategoryBreakdown(
  sessions,
  stats = {},
  range = '30d',
  referenceDate = new Date(),
) {
  const rangeFilter = getRangeFilter(range, referenceDate, '30d');
  const metrics = getSessionMetrics(sessions);
  const totals = new Map();
  const dateSessionMinutes = new Map();

  for (const metric of metrics) {
    if (!isDateInRange(metric.dateKey, rangeFilter)) continue;

    const categoryValue = metric.session.category;
    const category = typeof categoryValue === 'string' && categoryValue.trim()
      ? categoryValue.trim()
      : 'General';
    const current = totals.get(category) || { minutes: 0, sessionCount: 0 };
    current.minutes += metric.minutes;
    current.sessionCount += 1;
    totals.set(category, current);
    dateSessionMinutes.set(
      metric.dateKey,
      (dateSessionMinutes.get(metric.dateKey) || 0) + metric.minutes,
    );
  }

  for (const dateKey of getKeysFromStats(stats, rangeFilter)) {
    const reconciledMinutes = getFocusMinutesForDate(dateKey, sessions, stats);
    const sessionMinutes = dateSessionMinutes.get(dateKey) || 0;
    const remainder = Math.max(0, reconciledMinutes - sessionMinutes);
    if (remainder <= 0) continue;

    const general = totals.get('General') || { minutes: 0, sessionCount: 0 };
    general.minutes += remainder;
    totals.set('General', general);
  }

  const totalMinutes = Array.from(totals.values())
    .reduce((sum, item) => sum + item.minutes, 0);

  return Array.from(totals.entries())
    .map(([category, item]) => ({
      category,
      minutes: roundMetric(item.minutes),
      percentage: getBreakdownPercentage(item.minutes, totalMinutes),
      sessionCount: item.sessionCount,
    }))
    .sort((left, right) => sortBreakdown(left, right, 'category'));
}

/**
 * Aggregate qualifying focus by task title for the requested date range.
 */
export function calculateTaskBreakdown(
  sessions,
  range = '30d',
  referenceDate = new Date(),
) {
  const rangeFilter = getRangeFilter(range, referenceDate, '30d');
  const totals = new Map();

  for (const metric of getSessionMetrics(sessions)) {
    if (!isDateInRange(metric.dateKey, rangeFilter)) continue;

    const titleValue = metric.session.taskTitle;
    const taskTitle = typeof titleValue === 'string' && titleValue.trim()
      ? titleValue.trim()
      : 'No task';
    const current = totals.get(taskTitle) || { minutes: 0, sessionCount: 0 };
    current.minutes += metric.minutes;
    current.sessionCount += 1;
    totals.set(taskTitle, current);
  }

  const totalMinutes = Array.from(totals.values())
    .reduce((sum, item) => sum + item.minutes, 0);

  return Array.from(totals.entries())
    .map(([taskTitle, item]) => ({
      taskTitle,
      task: taskTitle,
      minutes: roundMetric(item.minutes),
      percentage: getBreakdownPercentage(item.minutes, totalMinutes),
      sessionCount: item.sessionCount,
    }))
    .sort((left, right) => sortBreakdown(left, right, 'taskTitle'));
}

/**
 * Build a contiguous heatmap window ending on the reference date. The output
 * always contains seven cells per requested week and is directly serializable.
 */
export function calculateHeatmap(
  sessions,
  stats = {},
  referenceDate = new Date(),
  weeks = DEFAULT_HEATMAP_WEEKS,
) {
  const parsedWeeks = toFiniteNumber(weeks);
  const flooredWeeks = parsedWeeks === null ? 0 : Math.floor(parsedWeeks);
  const safeWeeks = flooredWeeks > 0 ? flooredWeeks : DEFAULT_HEATMAP_WEEKS;
  const dayCount = safeWeeks * 7;
  const endDate = startOfDay(getSafeReferenceDate(referenceDate));
  const startDate = new Date(endDate.getTime());
  startDate.setDate(startDate.getDate() - dayCount + 1);

  const cells = [];
  const cursor = new Date(startDate.getTime());
  for (let index = 0; index < dayCount; index += 1) {
    const date = new Date(cursor.getTime());
    const dateKey = getDateKey(date);
    const minutes = getFocusMinutesForDate(dateKey, sessions, stats);
    cells.push({
      date: dateKey,
      label: formatDateLabel(dateKey),
      minutes,
      dayOfWeek: date.getDay(),
      week: Math.floor(index / 7),
      level: minutes > 0 ? 1 : 0,
    });
    cursor.setDate(cursor.getDate() + 1);
  }

  const maxMinutes = cells.reduce((max, cell) => Math.max(max, cell.minutes), 0);
  return cells.map((cell) => ({
    ...cell,
    level: maxMinutes > 0 && cell.minutes > 0
      ? Math.min(4, Math.max(1, Math.ceil((cell.minutes / maxMinutes) * 4)))
      : 0,
  }));
}

/**
 * Calculate the render-ready analytics model for a range of session history.
 */
export function calculateAnalytics(options = {}) {
  const source = isRecord(options) ? options : {};
  const normalizedRange = normalizeRange(source.range, '7d');
  const sessions = Array.isArray(source.sessions) ? source.sessions : [];
  const stats = isRecord(source.stats) ? source.stats : {};
  const referenceDate = getSafeReferenceDate(source.referenceDate);
  const metrics = getSessionMetrics(sessions);
  const rangeFilter = getRangeFilter(normalizedRange, referenceDate, '7d');

  let dateKeys;
  if (normalizedRange === 'all') {
    dateKeys = getAllTimeDateKeys(metrics, stats, rangeFilter);
  } else {
    dateKeys = getAnalyticsDateKeys(normalizedRange, referenceDate);
  }

  const daily = dateKeys.map((dateKey) => {
    const minutes = getFocusMinutesForDate(dateKey, sessions, stats);
    return {
      date: dateKey,
      label: formatDateLabel(dateKey),
      minutes,
    };
  });

  const totalFocusMinutes = roundMetric(
    daily.reduce((sum, day) => sum + day.minutes, 0),
  );
  const activeDays = daily.filter((day) => day.minutes > 0).length;
  const averageDailyMinutes = daily.length > 0
    ? Math.round(totalFocusMinutes / daily.length)
    : 0;

  let finishedSessions = 0;
  let completedSessions = 0;
  let sessionMinutes = 0;
  let qualifyingSessionCount = 0;
  for (const session of sessions) {
    if (!isRecord(session)) continue;
    const dateKey = getSessionDateKey(session);
    if (!dateKey || !isDateInRange(dateKey, rangeFilter)) continue;

    const status = normalizeStatus(session.status);
    if (FINISHED_STATUSES.has(status)) {
      finishedSessions += 1;
      if (status === 'completed' || status === 'manual') completedSessions += 1;
    }

    const minutes = getSessionFocusMinutes(session);
    if (QUALIFYING_STATUSES.has(status) && minutes > 0) {
      sessionMinutes += minutes;
      qualifyingSessionCount += 1;
    }
  }

  const hourlyDistribution = calculateHourlyDistribution(sessions, normalizedRange, referenceDate);
  const peakBucket = hourlyDistribution.reduce((peak, bucket) => {
    if (!peak || bucket.minutes > peak.minutes) return bucket;
    return peak;
  }, null);
  const peakHour = peakBucket && peakBucket.minutes > 0 ? peakBucket.hour : null;
  const categoryBreakdown = calculateCategoryBreakdown(
    sessions,
    stats,
    normalizedRange,
    referenceDate,
  );
  const taskBreakdown = calculateTaskBreakdown(sessions, normalizedRange, referenceDate);
  const heatmap = calculateHeatmap(sessions, stats, referenceDate, DEFAULT_HEATMAP_WEEKS);
  const startDate = dateKeys[0] || null;
  const endDate = dateKeys[dateKeys.length - 1] || null;
  const rangeMetadata = {
    key: normalizedRange,
    label: ANALYTICS_RANGES[normalizedRange].label,
    startDate,
    endDate,
    days: dateKeys.length,
  };

  return {
    range: normalizedRange,
    rangeLabel: rangeMetadata.label,
    startDate,
    endDate,
    days: dateKeys.length,
    rangeMetadata,
    totalFocusMinutes,
    averageDailyMinutes,
    activeDays,
    completionRate: finishedSessions > 0
      ? Math.round((completedSessions / finishedSessions) * 100)
      : 0,
    averageSessionMinutes: qualifyingSessionCount > 0
      ? roundMetric(sessionMinutes / qualifyingSessionCount)
      : 0,
    peakHour,
    peakHourLabel: peakHour === null ? null : formatHourLabel(peakHour),
    hourlyDistribution,
    daily,
    dailySeries: daily,
    categories: categoryBreakdown,
    categoryBreakdown,
    tasks: taskBreakdown,
    taskBreakdown,
    heatmap,
  };
}
