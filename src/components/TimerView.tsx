import React, { useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  Shield,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  SlidersHorizontal,
  Maximize2,
  Minimize2,
  Eye,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FOCUS_TREES, TIMER_PRESETS } from '../constants';
import { formatTimer } from '../utils/dateUtils';
import { TreeSvg, getTreeStageLabel } from './TreeSvg';
import { TimerMode } from '../types';

export const TimerView: React.FC = () => {
  const {
    mode,
    setMode,
    timeLeft,
    totalTime,
    isRunning,
    progress,
    intention,
    setIntention,
    toggleTimer,
    resetTimer,
    skipSession,
    settings,
    updateSettings,
    applyPreset,
    tasks,
    activeTaskId,
    setActiveTaskId,
    isStrictLocked,
    emergencyPausesRemaining,
    sessionAwayCount,
    liveFocusPurity,
    zenMode,
    setZenMode,
    setActiveTab,
  } = useApp();

  const [showPresets, setShowPresets] = useState(false);

  const activeTask = tasks.find((t) => t.id === activeTaskId && !t.completed);
  const selectedTreeObj =
    FOCUS_TREES.find((t) => t.id === settings.selectedTree) || FOCUS_TREES[0];

  const radius = 136;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - progress);

  const modeTabs: { id: TimerMode; label: string }[] = [
    { id: 'work', label: 'Focus' },
    { id: 'shortBreak', label: 'Short Break' },
    { id: 'longBreak', label: 'Long Break' },
  ];

  // Ultra-minimal Zen Mode view
  if (zenMode) {
    return (
      <div className="zen-container">
        <div className="zen-top-bar">
          <span className="zen-mode-pill">
            {mode === 'work' ? 'Deep Focus' : mode === 'shortBreak' ? 'Short Break' : 'Long Break'}
          </span>
          {!isStrictLocked && (
            <button
              className="btn-ghost btn-sm"
              onClick={() => setZenMode(false)}
              title="Exit Zen Mode"
            >
              <Minimize2 size={14} /> Exit Zen
            </button>
          )}
        </div>

        <div className="zen-center">
          {intention && <p className="zen-intention">“{intention}”</p>}
          <div className="zen-clock">{formatTimer(timeLeft, settings.hideSeconds)}</div>
          {activeTask && <div className="zen-task-pill">{activeTask.title}</div>}

          <div className="zen-tree-wrap">
            <TreeSvg type={settings.selectedTree} progress={mode === 'work' ? progress : 1} size={96} />
          </div>

          <div className="timer-controls">
            <button
              className="btn-primary btn-lg"
              onClick={toggleTimer}
              disabled={isStrictLocked && emergencyPausesRemaining === 0 && isRunning}
            >
              {isRunning ? <Pause size={20} /> : <Play size={20} />}
              {isRunning ? 'Pause' : 'Resume'}
            </button>
            <button className="btn-icon-lg" onClick={() => resetTimer(false)} title="Reset / End">
              <RotateCcw size={18} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="timer-page">
      {/* Top Mode Switcher & Quick Controls */}
      <div className="timer-header-row">
        <div className="mode-switcher">
          {modeTabs.map((tab) => (
            <button
              key={tab.id}
              className={`mode-pill ${mode === tab.id ? 'active' : ''}`}
              onClick={() => setMode(tab.id)}
              disabled={isStrictLocked}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="timer-quick-actions">
          <button
            className={`chip-btn ${settings.strictMode ? 'active-danger' : ''}`}
            onClick={() => {
              if (!isStrictLocked) updateSettings({ strictMode: !settings.strictMode });
            }}
            disabled={isStrictLocked}
            title="Strict Mode locks settings & requires typing END to quit early"
          >
            {settings.strictMode ? <ShieldAlert size={14} /> : <Shield size={14} />}
            Strict {settings.strictMode ? 'ON' : 'OFF'}
          </button>

          <button
            className={`chip-btn ${showPresets ? 'active' : ''}`}
            onClick={() => setShowPresets((v) => !v)}
            disabled={isStrictLocked}
          >
            <SlidersHorizontal size={14} />
            Presets
          </button>

          <button
            className="chip-btn"
            onClick={() => setZenMode(true)}
            title="Enter Ultra-Minimal Zen Mode"
          >
            <Maximize2 size={14} />
            Zen
          </button>
        </div>
      </div>

      {/* Collapsible Presets Drawer */}
      {showPresets && !isStrictLocked && (
        <div className="presets-drawer glass-card">
          <div className="presets-grid">
            {TIMER_PRESETS.map((p) => {
              const isSelected =
                settings.workDuration === p.work &&
                settings.shortBreakDuration === p.shortBreak &&
                settings.longBreakDuration === p.longBreak;
              return (
                <button
                  key={p.id}
                  className={`preset-pill ${isSelected ? 'active' : ''}`}
                  onClick={() => {
                    applyPreset(p.id);
                    setShowPresets(false);
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <div className="custom-dur-row">
            <label>
              Focus (m)
              <input
                type="number"
                min={1}
                max={240}
                value={settings.workDuration}
                onChange={(e) =>
                  updateSettings({ workDuration: Math.max(1, Number(e.target.value) || 1) })
                }
              />
            </label>
            <label>
              Short (m)
              <input
                type="number"
                min={1}
                max={60}
                value={settings.shortBreakDuration}
                onChange={(e) =>
                  updateSettings({ shortBreakDuration: Math.max(1, Number(e.target.value) || 1) })
                }
              />
            </label>
            <label>
              Long (m)
              <input
                type="number"
                min={1}
                max={90}
                value={settings.longBreakDuration}
                onChange={(e) =>
                  updateSettings({ longBreakDuration: Math.max(1, Number(e.target.value) || 1) })
                }
              />
            </label>
          </div>
        </div>
      )}

      {/* Main Split Stage: Hero Timer Ring + Side Live Forest & Intention */}
      <div className="timer-stage">
        <div className="timer-ring-section">
          <div className="ring-wrapper">
            <svg className="progress-ring" width="316" height="316" viewBox="0 0 316 316">
              <circle
                className="ring-track"
                cx="158"
                cy="158"
                r={radius}
                strokeWidth="7"
                fill="none"
              />
              <circle
                className="ring-fill"
                cx="158"
                cy="158"
                r={radius}
                strokeWidth="7"
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={strokeOffset}
                strokeLinecap="round"
                transform="rotate(-90 158 158)"
              />
            </svg>

            <div className="ring-inner">
              <span className="ring-mode-caption">
                {mode === 'work'
                  ? isRunning
                    ? 'In Flow'
                    : 'Ready to Focus'
                  : mode === 'shortBreak'
                  ? 'Short Break'
                  : 'Long Break'}
              </span>
              <div className="timer-digits">
                {formatTimer(timeLeft, settings.hideSeconds)}
              </div>
              {settings.strictMode && mode === 'work' && (
                <span className="strict-pauses-badge">
                  <Shield size={12} /> {emergencyPausesRemaining} emergency pauses left
                </span>
              )}
              {mode === 'work' && (isRunning || timeLeft < totalTime) && (
                <span className="purity-badge" title="Focus Purity = focused / (focused + away)">
                  <Eye size={12} /> Purity {liveFocusPurity}%
                  {sessionAwayCount > 0 ? ` · ${sessionAwayCount} away` : ''}
                </span>
              )}
            </div>
          </div>

          {/* Primary Controls */}
          <div className="timer-controls">
            <button
              className="btn-icon-lg"
              onClick={() => resetTimer(false)}
              title={isStrictLocked ? 'End Strict Session (requires typing END)' : 'Reset Timer'}
            >
              <RotateCcw size={18} />
            </button>

            <button
              className="btn-primary btn-lg"
              onClick={toggleTimer}
              disabled={isStrictLocked && emergencyPausesRemaining === 0 && isRunning}
            >
              {isRunning ? <Pause size={20} /> : <Play size={20} />}
              <span>{isRunning ? 'Pause' : timeLeft < totalTime ? 'Resume' : 'Start Focus'}</span>
            </button>

            <button
              className="btn-icon-lg"
              onClick={skipSession}
              title="Skip to next phase"
            >
              <SkipForward size={18} />
            </button>
          </div>
        </div>

        {/* Right Side Panel: Session Intention, Active Task, Live Focus Tree */}
        <div className="timer-side-panel">
          {/* Session Intention */}
          <div className="glass-card side-card">
            <div className="side-card-header">
              <Sparkles size={15} className="accent-icon" />
              <span>Session Intention</span>
            </div>
            <input
              type="text"
              className="intention-input"
              placeholder="What is the one thing you'll accomplish?"
              value={intention}
              onChange={(e) => setIntention(e.target.value)}
              maxLength={120}
            />
          </div>

          {/* Active Task Selector */}
          <div className="glass-card side-card">
            <div className="side-card-header">
              <CheckCircle2 size={15} className="accent-icon" />
              <span>Active Task</span>
              <button
                className="link-btn"
                onClick={() => setActiveTab('tasks')}
              >
                Manage
              </button>
            </div>
            {tasks.filter((t) => !t.completed).length === 0 ? (
              <p className="muted-sm">
                No active tasks yet.{' '}
                <button className="link-inline" onClick={() => setActiveTab('tasks')}>
                  Add one
                </button>
              </p>
            ) : (
              <select
                className="styled-select"
                value={activeTaskId || ''}
                onChange={(e) => setActiveTaskId(e.target.value || null)}
              >
                <option value="">— No task selected —</option>
                {tasks
                  .filter((t) => !t.completed)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.completedPomodoros || 0}/{t.estimatedPomodoros || 1})
                    </option>
                  ))}
              </select>
            )}
          </div>

          {/* Live Focus Forest Tree Card */}
          <div className="glass-card side-card forest-preview-card">
            <div className="side-card-header">
              <span>Focus Forest · {selectedTreeObj.name}</span>
              <button className="link-btn" onClick={() => setActiveTab('forest')}>
                Garden
              </button>
            </div>
            <div className="forest-preview-body">
              <TreeSvg
                type={settings.selectedTree}
                progress={mode === 'work' ? progress : 1}
                size={104}
              />
              <div className="forest-preview-meta">
                <div className="stage-pill">
                  {mode === 'work' ? getTreeStageLabel(progress) : 'Resting'}
                </div>
                <p className="muted-sm">
                  {mode === 'work'
                    ? `${Math.round(progress * 100)}% grown · ${selectedTreeObj.recommendedMinutes}m ideal`
                    : 'Start a Focus session to grow your next tree'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
