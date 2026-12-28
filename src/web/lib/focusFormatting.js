export function formatMinutesShort(mins) {
  const value = Math.max(0, Math.round(Number(mins) || 0));
  if (value < 60) return `${value}m`;

  const hours = Math.floor(value / 60);
  const remainingMinutes = value % 60;
  return remainingMinutes === 0
    ? `${hours}h`
    : `${hours}h ${remainingMinutes}m`;
}

export function formatMinutesLong(mins) {
  const value = Math.max(0, Math.round(Number(mins) || 0));
  if (value < 60) return `${value} mins`;

  const hours = Math.floor(value / 60);
  const remainingMinutes = value % 60;
  const hourLabel = hours === 1 ? "hr" : "hrs";
  return remainingMinutes === 0
    ? `${hours} ${hourLabel}`
    : `${hours} ${hourLabel} ${remainingMinutes} mins`;
}

export function formatMinutesAxis(mins) {
  const value = Math.max(0, Number(mins) || 0);
  if (value < 60) return `${Math.round(value)}m`;

  const hours = value / 60;
  return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
}
