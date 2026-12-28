"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import ProductivityPageShell from "./ProductivityPageShell";
import { useProductivityData } from "../lib/useProductivityData";
import { ANALYTICS_RANGES, calculateAnalytics } from "../lib/analytics";
import { downloadAnalyticsCsv } from "../lib/analyticsExport";
import { formatMinutesLong, formatMinutesShort } from "../lib/focusFormatting";
import { calculateHonestStats } from "../lib/distraction";
import { formatDurationSeconds } from "../lib/durationFormat";

export default function AdvancedAnalyticsPage() {
  const { sessions, stats, loaded } = useProductivityData();
  const [range, setRange] = useState("30d");
  const model = useMemo(() => calculateAnalytics({ range, sessions, stats }), [range, sessions, stats]);
  const honest = useMemo(() => calculateHonestStats({ sessions, stats }), [sessions, stats]);

  const maxDailyMinutes = Math.max(1, ...model.daily.map((day) => day.minutes));

  return (
    <ProductivityPageShell
      eyebrow="Optional detail"
      title="Advanced Analytics"
      description="Detailed focus reports are kept here so your main dashboard stays calm and easy to use."
      actions={(
        <button
          type="button"
          className="btn btn-secondary standalone-export-btn"
          onClick={() => downloadAnalyticsCsv(model)}
          disabled={!loaded}
        >
          Export CSV
        </button>
      )}
    >
      {!loaded ? (
        <div className="standalone-empty-state">Loading your analytics…</div>
      ) : (
        <>
          <div className="analytics-page-toolbar">
            <div>
              <span className="analytics-page-label">Date range</span>
              <span className="analytics-page-help">Choose how much history to include.</span>
            </div>
            <div className="analytics-page-range-tabs" role="tablist" aria-label="Analytics date range">
              {Object.values(ANALYTICS_RANGES).map((option) => (
                <button
                  key={option.key}
                  type="button"
                  role="tab"
                  aria-selected={range === option.key}
                  className={range === option.key ? "active" : ""}
                  onClick={() => setRange(option.key)}
                >
                  {option.key === "7d" ? "7 days" : option.key === "30d" ? "30 days" : option.key === "90d" ? "90 days" : "All time"}
                </button>
              ))}
            </div>
          </div>

          <section className="analytics-page-metrics" aria-label="Advanced analytics metrics">
            <div><strong>{formatMinutesLong(model.totalFocusMinutes)}</strong><span>Focus time</span></div>
            <div><strong>{formatMinutesShort(model.averageDailyMinutes)}</strong><span>Daily average</span></div>
            <div><strong>{model.activeDays}</strong><span>Active days</span></div>
            <div><strong>{model.completionRate}%</strong><span>Completion rate</span></div>
            <div><strong>{formatMinutesShort(model.averageSessionMinutes)}</strong><span>Average session</span></div>
            <div><strong>{model.peakHourLabel || "—"}</strong><span>Peak hour</span></div>
          </section>

          <section className="analytics-page-card" aria-labelledby="analytics-honest-title">
            <div className="analytics-page-card-header">
              <div>
                <h2 id="analytics-honest-title">Tab leaves &amp; focus purity</h2>
                <p>Focus purity = focused time ÷ (focused + away time). Away time never counts as focus.</p>
              </div>
            </div>
            <div className="honest-stats-grid">
              <div>
                <span className="honest-stats-value">{honest.today.leaveCount}</span>
                <span className="honest-stats-label">Tab leaves today</span>
                <span className="honest-stats-sub">Away {formatDurationSeconds(honest.today.awaySeconds)} · Necessary {formatDurationSeconds(honest.today.necessarySeconds)} · Unnecessary {formatDurationSeconds(honest.today.unnecessarySeconds)}</span>
              </div>
              <div>
                <span className="honest-stats-value">{honest.week.leaveCount}</span>
                <span className="honest-stats-label">Tab leaves this week (Sat–Fri)</span>
                <span className="honest-stats-sub">Away {formatDurationSeconds(honest.week.awaySeconds)} · Necessary {formatDurationSeconds(honest.week.necessarySeconds)} · Unnecessary {formatDurationSeconds(honest.week.unnecessarySeconds)}</span>
              </div>
              <div>
                <span className="honest-stats-value">{honest.today.purityPercent === null ? "—" : `${honest.today.purityPercent}%`}</span>
                <span className="honest-stats-label">Focus purity today</span>
                <span className="honest-stats-sub">This week {honest.week.purityPercent === null ? "—" : `${honest.week.purityPercent}%`}</span>
              </div>
            </div>
          </section>

          <section className="analytics-page-card" aria-labelledby="analytics-trend-title">
            <div className="analytics-page-card-header">
              <div>
                <h2 id="analytics-trend-title">Daily focus trend</h2>
                <p>{model.rangeLabel} · {model.startDate || "No history"} to {model.endDate || "today"}</p>
              </div>
              <span>{model.daily.length} days</span>
            </div>
            {model.daily.length === 0 ? (
              <div className="standalone-empty-state compact">Complete a focus session to build this report.</div>
            ) : (
              <div className="analytics-page-bars" role="img" aria-label={`${model.rangeLabel} daily focus trend`}>
                {model.daily.map((day) => (
                  <div key={day.date} className="analytics-page-bar-column" title={`${day.label}: ${day.minutes} minutes`}>
                    <span>{day.minutes > 0 ? formatMinutesShort(day.minutes) : ""}</span>
                    <div><i style={{ height: `${Math.max(4, Math.round((day.minutes / maxDailyMinutes) * 132))}px` }} /></div>
                    <small>{day.label}</small>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="analytics-page-two-column">
            <section className="analytics-page-card" aria-labelledby="analytics-category-title">
              <div className="analytics-page-card-header">
                <div>
                  <h2 id="analytics-category-title">Focus by category</h2>
                  <p>Qualifying focus minutes</p>
                </div>
              </div>
              {model.categories.length === 0 ? (
                <div className="standalone-empty-state compact">No category data yet.</div>
              ) : (
                <div className="analytics-breakdown-list">
                  {model.categories.slice(0, 8).map((item) => (
                    <div key={item.category} className="analytics-breakdown-row">
                      <div><span>{item.category}</span><strong>{formatMinutesShort(item.minutes)}</strong></div>
                      <i><span style={{ width: `${item.percentage}%` }} /></i>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="analytics-page-card" aria-labelledby="analytics-task-title">
              <div className="analytics-page-card-header">
                <div>
                  <h2 id="analytics-task-title">Focus by task</h2>
                  <p>Most focused work items</p>
                </div>
              </div>
              {model.tasks.length === 0 ? (
                <div className="standalone-empty-state compact">No task-linked sessions yet.</div>
              ) : (
                <div className="analytics-breakdown-list">
                  {model.tasks.slice(0, 8).map((item) => (
                    <div key={item.taskTitle} className="analytics-breakdown-row">
                      <div><span title={item.taskTitle}>{item.taskTitle}</span><strong>{formatMinutesShort(item.minutes)}</strong></div>
                      <i><span style={{ width: `${item.percentage}%` }} /></i>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="analytics-page-card" aria-labelledby="analytics-heatmap-title">
            <div className="analytics-page-card-header">
              <div>
                <h2 id="analytics-heatmap-title">Focus heatmap</h2>
                <p>Last 12 weeks · darker cells mean more focus time</p>
              </div>
              <Link href="/summary" className="analytics-back-link">Back to Summary</Link>
            </div>
            <div className="analytics-page-heatmap" aria-label="Focus activity heatmap">
              {model.heatmap.map((cell) => (
                <span
                  key={cell.date}
                  className={`analytics-heatmap-cell level-${cell.level}`}
                  title={`${cell.label}: ${cell.minutes} minutes`}
                  aria-label={`${cell.label}: ${cell.minutes} minutes`}
                />
              ))}
            </div>
            <div className="analytics-page-legend"><span>Less</span><i className="level-0" /><i className="level-1" /><i className="level-2" /><i className="level-3" /><i className="level-4" /><span>More</span></div>
          </section>
        </>
      )}
    </ProductivityPageShell>
  );
}
