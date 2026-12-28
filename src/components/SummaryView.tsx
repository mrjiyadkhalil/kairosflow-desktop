import React, { useMemo } from 'react';
import {
  Flame,
  Clock,
  Calendar,
  Eye,
  Trophy,
  Target,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ACHIEVEMENTS } from '../constants';
import {
  formatDurationHuman,
  getLocalDateKey,
  getPastDateKeys,
  getShortDayLabel,
} from '../utils/dateUtils';

export const SummaryView: React.FC = () => {
  const { stats, sessions, settings, updateSettings, achievements } = useApp();

  const todayKey = getLocalDateKey();
  const last7Keys = useMemo(() => getPastDateKeys(7), []);

  const todayStat = stats.dailyHistory[todayKey] || {
    date: todayKey,
    focusMinutes: 0,
    sessions: 0,
    necessaryAwaySeconds: 0,
    unnecessaryAwaySeconds: 0,
  };

  const weeklyData = useMemo(() => {
    return last7Keys.map((key) => {
      const day = stats.dailyHistory[key];
      return {
        date: key,
        label: getShortDayLabel(key),
        minutes: day?.focusMinutes || 0,
        sessions: day?.sessions || 0,
      };
    });
  }, [last7Keys, stats.dailyHistory]);

  const weeklyFocusMinutes = weeklyData.reduce((acc, d) => acc + d.minutes, 0);
  const weeklySessions = weeklyData.reduce((acc, d) => acc + d.sessions, 0);
  const activeDays = weeklyData.filter((d) => d.minutes > 0).length;
  const maxDayMinutes = Math.max(30, ...weeklyData.map((d) => d.minutes));

  const todayPurity = useMemo(() => {
    const todaySessions = sessions.filter((s) => s.mode === 'work' && s.date === todayKey);
    if (todaySessions.length === 0) return 100;
    const avg =
      todaySessions.reduce((acc, s) => acc + (s.focusPurity ?? 100), 0) /
      todaySessions.length;
    return Math.round(avg);
  }, [sessions, todayKey]);

  const dailyGoalPct = Math.min(
    100,
    Math.round((todayStat.focusMinutes / Math.max(1, settings.dailyGoalMinutes)) * 100)
  );
  const weeklyGoalPct = Math.min(
    100,
    Math.round((weeklyFocusMinutes / Math.max(1, settings.weeklyGoalMinutes)) * 100)
  );

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Focus Summary</h1>
          <p className="page-subtitle">
            Your daily rhythm, weekly momentum, focus purity, and unlocked achievements.
          </p>
        </div>
        <div className="streak-pill glass-card">
          <Flame size={18} className="accent-icon" />
          <span>
            <strong>{stats.currentStreak}</strong> day streak (Best: {stats.longestStreak})
          </span>
        </div>
      </div>

      {/* KPI Metric Cards */}
      <div className="kpi-grid">
        <div className="glass-card kpi-card">
          <div className="kpi-label">
            <Clock size={15} className="accent-icon" /> Today&apos;s Focus
          </div>
          <div className="kpi-value">{formatDurationHuman(todayStat.focusMinutes)}</div>
          <div className="kpi-sub">{todayStat.sessions} sessions completed</div>
        </div>

        <div className="glass-card kpi-card">
          <div className="kpi-label">
            <Calendar size={15} className="accent-icon" /> Weekly Focus
          </div>
          <div className="kpi-value">{formatDurationHuman(weeklyFocusMinutes)}</div>
          <div className="kpi-sub">
            {weeklySessions} sessions · {activeDays}/7 active days
          </div>
        </div>

        <div className="glass-card kpi-card">
          <div className="kpi-label">
            <Eye size={15} className="accent-icon" /> Today&apos;s Focus Purity
          </div>
          <div className="kpi-value">{todayPurity}%</div>
          <div className="kpi-sub">Honest focus ratio</div>
        </div>

        <div className="glass-card kpi-card">
          <div className="kpi-label">
            <Trophy size={15} className="accent-icon" /> Achievements
          </div>
          <div className="kpi-value">
            {achievements.length} / {ACHIEVEMENTS.length}
          </div>
          <div className="kpi-sub">Milestones unlocked</div>
        </div>
      </div>

      {/* Daily & Weekly Goals */}
      <div className="goals-grid">
        <div className="glass-card goal-card">
          <div className="goal-top">
            <span className="goal-title">
              <Target size={15} className="accent-icon" /> Daily Goal
            </span>
            <div className="goal-input-group">
              <input
                type="number"
                min={15}
                max={600}
                step={15}
                value={settings.dailyGoalMinutes}
                onChange={(e) =>
                  updateSettings({ dailyGoalMinutes: Math.max(15, Number(e.target.value) || 15) })
                }
              />
              <span className="muted-xs">min</span>
            </div>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${dailyGoalPct}%` }} />
          </div>
          <div className="goal-sub">
            {todayStat.focusMinutes} / {settings.dailyGoalMinutes} min ({dailyGoalPct}%)
          </div>
        </div>

        <div className="glass-card goal-card">
          <div className="goal-top">
            <span className="goal-title">
              <Target size={15} className="accent-icon" /> Weekly Goal
            </span>
            <div className="goal-input-group">
              <input
                type="number"
                min={60}
                max={3000}
                step={30}
                value={settings.weeklyGoalMinutes}
                onChange={(e) =>
                  updateSettings({
                    weeklyGoalMinutes: Math.max(60, Number(e.target.value) || 60),
                  })
                }
              />
              <span className="muted-xs">min</span>
            </div>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${weeklyGoalPct}%` }} />
          </div>
          <div className="goal-sub">
            {weeklyFocusMinutes} / {settings.weeklyGoalMinutes} min ({weeklyGoalPct}%)
          </div>
        </div>
      </div>

      {/* 7-Day Bar Chart */}
      <section className="section-block">
        <h2 className="section-title">Last 7 Days Focus</h2>
        <div className="glass-card chart-card">
          <div className="bar-chart">
            {weeklyData.map((d) => {
              const heightPct = Math.max(4, Math.round((d.minutes / maxDayMinutes) * 100));
              const isToday = d.date === todayKey;
              return (
                <div key={d.date} className="bar-col">
                  <div className="bar-value">{d.minutes > 0 ? `${d.minutes}m` : ''}</div>
                  <div className="bar-track">
                    <div
                      className={`bar-fill ${isToday ? 'today' : ''}`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <div className={`bar-label ${isToday ? 'today' : ''}`}>{d.label}</div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Unlockable Achievements */}
      <section className="section-block">
        <h2 className="section-title">Achievements</h2>
        <div className="achievements-grid">
          {ACHIEVEMENTS.map((ach) => {
            const unlocked = achievements.includes(ach.id);
            return (
              <div
                key={ach.id}
                className={`glass-card achievement-card ${unlocked ? 'unlocked' : 'locked'}`}
              >
                <div className="ach-icon">
                  {unlocked ? <CheckCircle2 size={18} /> : <Lock size={16} />}
                </div>
                <div>
                  <div className="ach-title">{ach.title}</div>
                  <div className="ach-desc">{ach.description}</div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
