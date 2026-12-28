import React, { useMemo, useState } from 'react';
import { Download, TrendingUp, CheckCircle2, Clock, Sun, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  formatDurationHuman,
  getPastDateKeys,
  getShortDateLabel,
} from '../utils/dateUtils';

type DateRangeOption = '7d' | '30d' | '90d' | 'all';

export const AnalyticsView: React.FC = () => {
  const { sessions, showToast } = useApp();
  const [range, setRange] = useState<DateRangeOption>('30d');

  const workSessions = useMemo(
    () => sessions.filter((s) => s.mode === 'work'),
    [sessions]
  );

  const filteredSessions = useMemo(() => {
    if (range === 'all') return workSessions;
    const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    return workSessions.filter((s) => new Date(s.endedAt).getTime() >= cutoff);
  }, [workSessions, range]);

  const metrics = useMemo(() => {
    const total = filteredSessions.length;
    const completed = filteredSessions.filter((s) => s.completed).length;
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;
    const totalMinutes = filteredSessions.reduce((acc, s) => acc + (s.actualMinutes || 0), 0);
    const avgDuration = total > 0 ? Math.round(totalMinutes / total) : 0;

    // Peak hour
    const hourBuckets = new Array<number>(24).fill(0);
    for (const s of filteredSessions) {
      if (typeof s.hour === 'number' && s.hour >= 0 && s.hour < 24) {
        hourBuckets[s.hour] += s.actualMinutes || 0;
      }
    }
    let peakHour = -1;
    let peakVal = 0;
    hourBuckets.forEach((val, hr) => {
      if (val > peakVal) {
        peakVal = val;
        peakHour = hr;
      }
    });

    const formatHour = (hr: number) => {
      if (hr < 0) return '—';
      const suffix = hr >= 12 ? 'PM' : 'AM';
      const h12 = hr % 12 === 0 ? 12 : hr % 12;
      return `${h12} ${suffix}`;
    };

    const totalNecessarySec = filteredSessions.reduce(
      (acc, s) => acc + (s.necessaryAwaySeconds || 0),
      0
    );
    const totalUnnecessarySec = filteredSessions.reduce(
      (acc, s) => acc + (s.unnecessaryAwaySeconds || 0),
      0
    );
    const totalFocusedSec = totalMinutes * 60;
    const totalAwaySec = totalNecessarySec + totalUnnecessarySec;
    const avgPurity =
      totalFocusedSec + totalAwaySec > 0
        ? Math.round((totalFocusedSec / (totalFocusedSec + totalAwaySec)) * 100)
        : 100;

    return {
      total,
      completed,
      completionRate,
      totalMinutes,
      avgDuration,
      peakHourLabel: formatHour(peakHour),
      totalNecessarySec,
      totalUnnecessarySec,
      avgPurity,
    };
  }, [filteredSessions]);

  // Daily focus trend points
  const trendData = useMemo(() => {
    const daysCount = range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 30 : 30;
    const keys = getPastDateKeys(daysCount);
    const map = new Map<string, number>();
    for (const s of filteredSessions) {
      map.set(s.date, (map.get(s.date) || 0) + (s.actualMinutes || 0));
    }
    return keys.map((k) => ({
      date: k,
      label: getShortDateLabel(k),
      minutes: map.get(k) || 0,
    }));
  }, [filteredSessions, range]);

  const maxTrend = Math.max(30, ...trendData.map((d) => d.minutes));

  const handleExportCsv = () => {
    const headers = [
      'Date',
      'StartedAt',
      'EndedAt',
      'Mode',
      'PlannedMinutes',
      'ActualMinutes',
      'Completed',
      'Task',
      'Intention',
      'TreeType',
      'AwayCount',
      'NecessaryAwaySec',
      'UnnecessaryAwaySec',
      'FocusPurity',
      'StrictMode',
    ];
    const escapeCsv = (val: unknown) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const rows = filteredSessions.map((s) =>
      [
        s.date,
        s.startedAt,
        s.endedAt,
        s.mode,
        s.durationMinutes,
        s.actualMinutes,
        s.completed,
        s.taskTitle || '',
        s.intention || '',
        s.treeType || '',
        s.awayCount,
        s.necessaryAwaySeconds,
        s.unnecessaryAwaySeconds,
        `${s.focusPurity}%`,
        s.strictModeUsed ? 'Yes' : 'No',
      ]
        .map(escapeCsv)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kairosflow-analytics-${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported CSV analytics report');
  };

  // Build SVG polyline points for daily trend chart
  const svgW = 680;
  const svgH = 170;
  const padX = 16;
  const padY = 18;
  const polylinePoints = trendData
    .map((pt, idx) => {
      const x =
        padX +
        (idx / Math.max(1, trendData.length - 1)) * (svgW - padX * 2);
      const y =
        svgH - padY - (pt.minutes / maxTrend) * (svgH - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const areaPoints = `${padX},${svgH - padY} ${polylinePoints} ${svgW - padX},${svgH - padY}`;

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Advanced Analytics</h1>
          <p className="page-subtitle">
            Deep focus trends, completion discipline, peak productivity hours, and Honest Focus
            breakdown.
          </p>
        </div>

        <div className="analytics-header-actions">
          <div className="segmented-control">
            {(['7d', '30d', '90d', 'all'] as DateRangeOption[]).map((opt) => (
              <button
                key={opt}
                className={range === opt ? 'active' : ''}
                onClick={() => setRange(opt)}
              >
                {opt === 'all' ? 'All Time' : opt.toUpperCase()}
              </button>
            ))}
          </div>
          <button className="btn-ghost" onClick={handleExportCsv}>
            <Download size={15} /> Export CSV
          </button>
        </div>
      </div>

      {/* Analytics KPIs */}
      <div className="kpi-grid">
        <div className="glass-card kpi-card">
          <div className="kpi-label">
            <TrendingUp size={15} className="accent-icon" /> Total Focus
          </div>
          <div className="kpi-value">{formatDurationHuman(metrics.totalMinutes)}</div>
          <div className="kpi-sub">{metrics.total} recorded sessions</div>
        </div>

        <div className="glass-card kpi-card">
          <div className="kpi-label">
            <CheckCircle2 size={15} className="accent-icon" /> Completion Rate
          </div>
          <div className="kpi-value">{metrics.completionRate}%</div>
          <div className="kpi-sub">
            {metrics.completed} / {metrics.total} finished cleanly
          </div>
        </div>

        <div className="glass-card kpi-card">
          <div className="kpi-label">
            <Clock size={15} className="accent-icon" /> Avg Session
          </div>
          <div className="kpi-value">{metrics.avgDuration}m</div>
          <div className="kpi-sub">Average focus block</div>
        </div>

        <div className="glass-card kpi-card">
          <div className="kpi-label">
            <Sun size={15} className="accent-icon" /> Peak Hour
          </div>
          <div className="kpi-value">{metrics.peakHourLabel}</div>
          <div className="kpi-sub">Highest focus output</div>
        </div>
      </div>

      {/* Daily Focus Trend SVG Chart */}
      <section className="section-block">
        <h2 className="section-title">Daily Focus Trend</h2>
        <div className="glass-card chart-card">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="trend-svg"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <polygon points={areaPoints} fill="url(#trendGrad)" />
            <polyline
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={polylinePoints}
            />
          </svg>
          <div className="trend-axis-labels">
            <span>{trendData[0]?.label}</span>
            <span>{trendData[Math.floor(trendData.length / 2)]?.label}</span>
            <span>{trendData[trendData.length - 1]?.label}</span>
          </div>
        </div>
      </section>

      {/* Honest Focus Purity Breakdown */}
      <section className="section-block">
        <h2 className="section-title">
          <ShieldCheck size={16} className="accent-icon" /> Honest Focus Purity Breakdown
        </h2>
        <div className="glass-card purity-breakdown-card">
          <div className="purity-stat-col">
            <span className="muted-xs">Overall Purity</span>
            <strong className="purity-big">{metrics.avgPurity}%</strong>
          </div>
          <div className="purity-stat-col">
            <span className="muted-xs">Necessary Away Time</span>
            <strong>{Math.round(metrics.totalNecessarySec / 60)}m ({metrics.totalNecessarySec}s)</strong>
          </div>
          <div className="purity-stat-col">
            <span className="muted-xs">Unnecessary Distractions</span>
            <strong className="danger-text">
              {Math.round(metrics.totalUnnecessarySec / 60)}m ({metrics.totalUnnecessarySec}s)
            </strong>
          </div>
        </div>
      </section>
    </div>
  );
};
