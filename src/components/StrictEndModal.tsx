import React, { useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const StrictEndModal: React.FC = () => {
  const { strictEndModalOpen, setStrictEndModalOpen, resetTimer, showToast } = useApp();
  const [confirmText, setConfirmText] = useState('');

  if (!strictEndModalOpen) return null;

  const canConfirm = confirmText.trim().toUpperCase() === 'END';

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfirm) return;
    setConfirmText('');
    setStrictEndModalOpen(false);
    resetTimer(true);
    showToast('Strict Mode session ended early.');
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-card glass-card">
        <div className="modal-header">
          <div className="modal-title-row">
            <ShieldAlert size={20} className="danger-icon" />
            <h3>Strict Mode Active</h3>
          </div>
          <button
            className="btn-icon-sm"
            onClick={() => {
              setConfirmText('');
              setStrictEndModalOpen(false);
            }}
          >
            <X size={16} />
          </button>
        </div>

        <p className="modal-desc">
          You are in a locked Strict Mode session. To end or reset early, type{' '}
          <strong>END</strong> below to confirm.
        </p>

        <form onSubmit={handleConfirm} className="modal-form">
          <input
            type="text"
            className="styled-input"
            placeholder='Type "END" to confirm'
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            autoFocus
          />
          <div className="modal-actions">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setConfirmText('');
                setStrictEndModalOpen(false);
              }}
            >
              Stay Focused
            </button>
            <button type="submit" className="btn-danger" disabled={!canConfirm}>
              End Session
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
