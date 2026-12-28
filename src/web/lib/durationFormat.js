/**
 * Clock-style duration formatting.
 *
 * Under one hour the timer reads MM:SS (e.g. 25:00). At one hour or more it
 * reads H:MM:SS (e.g. 140 minutes -> 2:20:00) instead of running the minute
 * count past 59. Settings inputs stay in minutes; this is display only.
 */
export function formatDurationSeconds(totalSeconds) {
  const safeSeconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const seconds = safeSeconds % 60;
  const totalMinutes = Math.floor(safeSeconds / 60);

  if (safeSeconds < 3600) {
    return `${String(totalMinutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function formatDurationMinutes(minutes) {
  return formatDurationSeconds((Number(minutes) || 0) * 60);
}
