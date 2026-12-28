import React, { useEffect, useState } from 'react';
import { Play, Pause, Maximize2, X } from 'lucide-react';
import { MiniTimerSyncPayload } from '../types';
import { COLOR_PALETTES } from '../constants';
import { formatTimer } from '../utils/dateUtils';

export const MiniTimerApp: React.FC = () => {
  const [state, setState] = useState<MiniTimerSyncPayload>({
    mode: 'work',
    timeLeft: 25 * 60,
    totalTime: 25 * 60,
    isRunning: false,
    progress: 0,
    theme: 'dark',
    colorPalette: 'warm-amber',
    activeTaskTitle: '',
    hideSeconds: false,
  });

  useEffect(() => {
    document.body.classList.add('mini-body');
    const unsub = window.kairosDesktop?.onTimerState((next) => {
      setState(next);
    });
    return () => {
      document.body.classList.remove('mini-body');
      if (unsub) unsub();
    };
  }, []);

  useEffect(() => {
    const palette =
      COLOR_PALETTES.find((p) => p.id === state.colorPalette) || COLOR_PALETTES[0];
    const tokens = state.theme === 'light' ? palette.light : palette.dark;
    const root = document.documentElement;
    root.style.setProperty('--bg', tokens.bg);
    root.style.setProperty('--bg-card', tokens.bgCard);
    root.style.setProperty('--text', tokens.text);
    root.style.setProperty('--text-muted', tokens.textMuted);
    root.style.setProperty('--border', tokens.border);
    root.style.setProperty('--accent', tokens.accent);
    root.style.setProperty('--accent-soft', tokens.accentSoft);
    root.style.setProperty('--accent-text', tokens.accentText);
  }, [state.theme, state.colorPalette]);

  const modeName =
    state.mode === 'shortBreak'
      ? 'Short Break'
      : state.mode === 'longBreak'
      ? 'Long Break'
      : 'Focus';

  return (
    <div className="mini-shell">
      <div className="mini-progress-bar">
        <div
          className="mini-progress-fill"
          style={{ width: `${Math.round(state.progress * 100)}%` }}
        />
      </div>

      <div className="mini-top">
        <div className="mini-mode-wrap">
          <span className={`mini-dot ${state.isRunning ? 'running' : ''}`} />
          <span className="mini-mode-label">{modeName}</span>
        </div>
        <div className="mini-top-actions">
          <button
            className="mini-icon-btn"
            onClick={() => window.kairosDesktop?.sendTimerAction('expand')}
            title="Expand KairosFlow"
          >
            <Maximize2 size={12} />
          </button>
          <button
            className="mini-icon-btn"
            onClick={() => window.kairosDesktop?.sendTimerAction('close-mini')}
            title="Close Mini Timer"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      <div className="mini-main">
        <div className="mini-clock-col">
          <div className="mini-clock">{formatTimer(state.timeLeft, state.hideSeconds)}</div>
          {state.activeTaskTitle && (
            <div className="mini-task" title={state.activeTaskTitle}>
              {state.activeTaskTitle}
            </div>
          )}
        </div>

        <button
          className="mini-play-btn"
          onClick={() => window.kairosDesktop?.sendTimerAction('toggle')}
          title={state.isRunning ? 'Pause' : 'Start / Resume'}
        >
          {state.isRunning ? <Pause size={16} /> : <Play size={16} />}
        </button>
      </div>
    </div>
  );
};
