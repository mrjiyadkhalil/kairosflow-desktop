import React from 'react';
import { Eye, CheckCircle, AlertTriangle } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const AwayReturnModal: React.FC = () => {
  const { pendingAwayPrompt, resolveAwayPrompt } = useApp();

  if (!pendingAwayPrompt) return null;

  const secs = pendingAwayPrompt.durationSeconds;
  const formatted =
    secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`;

  return (
    <div className="modal-backdrop">
      <div className="modal-card glass-card">
        <div className="modal-header">
          <div className="modal-title-row">
            <Eye size={20} className="accent-icon" />
            <h3>Honest Focus Check-In</h3>
          </div>
        </div>

        <p className="modal-desc">
          You were away from KairosFlow for <strong>{formatted}</strong>. How would you
          classify this interruption?
        </p>

        <div className="away-choice-grid">
          <button
            className="away-choice-btn necessary"
            onClick={() => resolveAwayPrompt('necessary')}
          >
            <CheckCircle size={20} />
            <div>
              <div className="choice-title">Necessary</div>
              <div className="choice-sub">Reference docs, work tool, or urgent task</div>
            </div>
          </button>

          <button
            className="away-choice-btn unnecessary"
            onClick={() => resolveAwayPrompt('unnecessary')}
          >
            <AlertTriangle size={20} />
            <div>
              <div className="choice-title">Unnecessary</div>
              <div className="choice-sub">Distraction, social feed, or context switch</div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
