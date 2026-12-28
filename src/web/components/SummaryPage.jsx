"use client";

import Link from "next/link";
import { useMemo } from "react";
import ProductivityPageShell from "./ProductivityPageShell";
import { useProductivityData } from "../lib/useProductivityData";
import { calculateSummary } from "../lib/summary";
import { formatMinutesLong, formatMinutesShort } from "../lib/focusFormatting";
import { calculateHonestStats } from "../lib/distraction";
import { formatDurationSeconds } from "../lib/durationFormat";

function formatDayLabel(dateKey) {
  const date = new Date(`${dateKey}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? dateKey
    : date.toLocaleDateString(undefined, { weekday: "short" });
}

export default function SummaryPage() {
  const { sessions, stats, loaded } = useProductivityData();
  const summary = useMemo(() => calculateSummary({ sessions, stats }), [sessions, stats]);
  const honest = useMemo(() => calculateHonestStats({ sessions, stats }), [sessions, stats]);
  const maxMinutes = Math.max(1, ...summary.daily.map((day) => day.minutes));

  return (
    <ProductivityPageShell
      eyebrow="Simple overview"
      title="Focus Summary"
      description="A clear view of your recent focus without goals, rankings, or extra dashboards."
      actions={(
        <Link href="/analytics" className="standalone-nav-link standalone-nav-link-muted">
          Advanced Analytics
        </Link>
      )}
    >
      {!loaded ? (
        <div className="standalone-empty-state">Loading your focus summary…</div>
      ) : (
        <>
          <section className="summary-metrics-grid" aria-label="Focus summary metrics">
            <div className="summary-metric-card">
              <span className="summary-metric-value">{formatMinutesLong(summary.todayMinutes)}</span>
              <span className="summary-metric-label">Focus today</span>
            </div>
            <div className="summary-metric-card">
              <span className="summary-metric-value">{formatMinutesLong(summary.totalWeekMinutes)}</span>
              <span className="summary-metric-label">Focus this week</span>
            </div>
            <div className="summary-metric-card">
              <span className="summary-metric-value">{summary.sessionsThisWeek}</span>
              <span className="summary-metric-label">Sessions this week</span>
            </div>
            <div className="summary-metric-card">
              <span className="summary-metric-value">{summary.activeDays}</span>
              <span className="summary-metric-label">Active days</span>
            </div>
          </section>

          <section className="summary-panel" aria-labelledby="summary-week-title">
            <div className="summary-panel-header">
              <div>
                <h2 id="summary-week-title">This week</h2>
                <p>{formatMinutesShort(summary.averageDailyMinutes)} average per day</p>
              </div>
              {summary.bestDay && (
                <span className="summary-panel-note">
                  Best day: {formatMinutesShort(summary.bestDay.minutes)}
                </span>
              )}
            </div>

            <div className="summary-week-chart" role="img" aria-label="Focus time for the last seven days">
              {summary.daily.map((day) => (
                <div key={day.date} className="summary-day-column" title={`${day.date}: ${day.minutes} minutes`}>
                  <span className="summary-day-value">{day.minutes > 0 ? formatMinutesShort(day.minutes) : ""}</span>
                  <div className="summary-day-track">
                    <span
                      className="summary-day-fill"
                      style={{ height: `${Math.max(4, Math.round((day.minutes / maxMinutes) * 132))}px` }}
                    />
                  </div>
                  <span className="summary-day-label">{formatDayLabel(day.date)}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="summary-panel" aria-labelledby="summary-honest-title" style={{ marginTop: "18px" }}>
            <div className="summary-panel-header">
              <div>
                <h2 id="summary-honest-title">Tab leaves &amp; focus purity</h2>
                <p>Today: {honest.today.leaveCount} leave{honest.today.leaveCount === 1 ? "" : "s"} · Away {formatDurationSeconds(honest.today.awaySeconds)} (Necessary {formatDurationSeconds(honest.today.necessarySeconds)} · Unnecessary {formatDurationSeconds(honest.today.unnecessarySeconds)})</p>
              </div>
              <span className="summary-panel-note">Purity today {honest.today.purityPercent === null ? "—" : `${honest.today.purityPercent}%`}</span>
            </div>
          </section>

          <section className="summary-next-step" aria-labelledby="summary-next-step-title">
            <div>
              <h2 id="summary-next-step-title">Want more detail?</h2>
              <p>Open Advanced Analytics when you need trends, breakdowns, heatmaps, or an export.</p>
            </div>
            <Link href="/analytics" className="btn btn-primary summary-action-link">Open Analytics</Link>
          </section>
        </>
      )}
    </ProductivityPageShell>
  );
}
