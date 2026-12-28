function escapeCsvValue(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvRow(values) {
  return values.map(escapeCsvValue).join(",");
}

export function buildAnalyticsCsv(model = {}) {
  const daily = Array.isArray(model.daily) ? model.daily : [];
  const lines = [
    csvRow(["KairosFlow Advanced Analytics"]),
    csvRow(["Range", model.rangeLabel || model.range || ""]),
    csvRow(["Total focus minutes", model.totalFocusMinutes || 0]),
    csvRow(["Average daily minutes", model.averageDailyMinutes || 0]),
    csvRow(["Active days", model.activeDays || 0]),
    csvRow(["Completion rate", `${model.completionRate || 0}%`]),
    csvRow(["Average session minutes", model.averageSessionMinutes || 0]),
    csvRow(["Peak focus hour", model.peakHourLabel || ""]),
    "",
    csvRow(["Date", "Focus minutes"]),
    ...daily.map((day) => csvRow([day.date, day.minutes || 0])),
  ];

  return `${lines.join("\r\n")}\r\n`;
}

export function downloadAnalyticsCsv(model = {}, filename = "kairosflow-analytics.csv") {
  if (typeof window === "undefined" || typeof document === "undefined") return false;

  const blob = new Blob([buildAnalyticsCsv(model)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  return true;
}
