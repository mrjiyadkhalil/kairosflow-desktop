import { mergeSessionHistories, readStoredSessions } from "./sessionData";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function getStorage(storage) {
  if (storage) return storage;

  if (typeof globalThis === "undefined") return null;

  try {
    return globalThis.localStorage || null;
  } catch (error) {
    return null;
  }
}

function parseObject(storage, key, fallback) {
  if (!storage || typeof storage.getItem !== "function") return fallback;

  try {
    const parsed = JSON.parse(storage.getItem(key) || "null");
    return isRecord(parsed) ? parsed : fallback;
  } catch (error) {
    return fallback;
  }
}

function getDayMinutes(day) {
  if (typeof day === "number" && Number.isFinite(day)) return Math.max(0, day);
  if (!isRecord(day)) return 0;
  return Math.max(0, Number(day.minutes) || 0);
}

function getDaySessions(day) {
  if (!isRecord(day)) return 0;
  return Math.max(0, Number(day.sessions) || 0);
}

export function mergeDailyStats(localStats = {}, cloudStats = {}) {
  const local = isRecord(localStats) ? localStats : {};
  const cloud = isRecord(cloudStats) ? cloudStats : {};
  const merged = { ...local };

  for (const [dateKey, cloudDay] of Object.entries(cloud)) {
    const localDay = merged[dateKey];
    if (localDay === undefined) {
      merged[dateKey] = cloudDay;
      continue;
    }

    const localTrees = isRecord(localDay) && Array.isArray(localDay.trees)
      ? localDay.trees
      : [];
    const cloudTrees = isRecord(cloudDay) && Array.isArray(cloudDay.trees)
      ? cloudDay.trees
      : [];
    const trees = [...localTrees];

    for (const cloudTree of cloudTrees) {
      const exists = trees.some((tree) => (
        tree?.id && cloudTree?.id && tree.id === cloudTree.id
      ) || (
        tree?.plantedAt && cloudTree?.plantedAt && tree.plantedAt === cloudTree.plantedAt
      ));
      if (!exists) trees.push(cloudTree);
    }

    merged[dateKey] = {
      minutes: Math.max(getDayMinutes(localDay), getDayMinutes(cloudDay)),
      sessions: Math.max(getDaySessions(localDay), getDaySessions(cloudDay)),
      ...(trees.length > 0 ? { trees } : {}),
    };
  }

  return merged;
}

export function readStoredProductivityData(storage) {
  const targetStorage = getStorage(storage);
  return {
    stats: parseObject(targetStorage, "Pomodoro_stats", {}),
    sessions: readStoredSessions(targetStorage),
  };
}

export function mergeProductivityData(localData, cloudData) {
  const local = isRecord(localData) ? localData : {};
  const cloud = isRecord(cloudData) ? cloudData : {};

  return {
    stats: mergeDailyStats(local.stats, cloud.stats),
    sessions: mergeSessionHistories(local.sessions, cloud.sessions),
  };
}
