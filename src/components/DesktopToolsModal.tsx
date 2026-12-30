import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldBan,
  BellOff,
  HardDriveDownload,
  Upload,
  Plus,
  Check,
  FileSpreadsheet,
  FileJson,
  Sliders,
  Lock,
} from 'lucide-react';
import type { AppBlockerPreset, AppBlockerStatus, FocusDndStatus } from '../types';

interface DesktopToolsModalProps {
  isOpen: boolean;
  onClose: () => void;
  appBlockerStatus: AppBlockerStatus;
  dndStatus: FocusDndStatus;
  isFocusSessionActive?: boolean;
}

type ToolTab = 'apps' | 'dnd' | 'backup';

const BACKUP_KEYS = [
  'Pomodoro_settings',
  'Pomodoro_stats',
  'Pomodoro_tasks',
  'Pomodoro_sessions',
  'Pomodoro_activeTaskId',
  'Pomodoro_sessionIntention',
];

function csvEscape(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const DesktopToolsModal: React.FC<DesktopToolsModalProps> = ({
  isOpen,
  onClose,
  appBlockerStatus,
  dndStatus,
  isFocusSessionActive = false,
}) => {
  const [tab, setTab] = useState<ToolTab>('apps');
  const [presets, setPresets] = useState<AppBlockerPreset[]>([]);
  const [customApp, setCustomApp] = useState('');
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    window.kairosDesktop
      ?.appBlockerGetPresets()
      .then((list) => setPresets(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, [isOpen]);

  if (!isOpen) return null;

  const showMsg = (text: string, isError = false) => {
    setFeedback({ text, isError });
  };

  const togglePresetApp = async (processName: string) => {
    if (isFocusSessionActive) return;
    const api = window.kairosDesktop;
    if (!api) return;
    const exists = appBlockerStatus.blockedApps.some(
      (a) => a.toLowerCase() === processName.toLowerCase()
    );
    const next = exists
      ? appBlockerStatus.blockedApps.filter((a) => a.toLowerCase() !== processName.toLowerCase())
      : [...appBlockerStatus.blockedApps, processName];
    await api.appBlockerUpdateConfig({ blockedApps: next });
  };

  const handleAddCustomApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isFocusSessionActive) return;
    const api = window.kairosDesktop;
    const trimmed = customApp.trim();
    if (!api || !trimmed) return;
    const normalized = trimmed.toLowerCase().endsWith('.exe') ? trimmed : `${trimmed}.exe`;
    const next = [...appBlockerStatus.blockedApps, normalized];
    await api.appBlockerUpdateConfig({ blockedApps: next });
    setCustomApp('');
    showMsg(`Added ${normalized} to blocklist.`);
  };

  const handleRemoveApp = async (exe: string) => {
    if (isFocusSessionActive) return;
    const api = window.kairosDesktop;
    if (!api) return;
    const next = appBlockerStatus.blockedApps.filter((a) => a !== exe);
    await api.appBlockerUpdateConfig({ blockedApps: next });
  };

  const handleExportJson = async () => {
    const api = window.kairosDesktop;
    if (!api) return;
    try {
      const data: Record<string, unknown> = {};
      for (const key of BACKUP_KEYS) {
        const raw = localStorage.getItem(key);
        if (raw !== null) {
          try {
            data[key] = JSON.parse(raw);
          } catch {
            data[key] = raw;
          }
        }
      }
      const payload = {
        app: 'KairosFlow Desktop',
        exportedAt: new Date().toISOString(),
        schemaVersion: 1,
        data,
      };
      const dateStr = new Date().toISOString().slice(0, 10);
      const res = await api.backupExportFile({
        defaultName: `kairosflow-backup-${dateStr}.json`,
        content: JSON.stringify(payload, null, 2),
        filters: [{ name: 'KairosFlow Backup (JSON)', extensions: ['json'] }],
      });
      if (res.ok) {
        showMsg(`Backup saved to ${res.filePath}`);
      } else if (!res.canceled) {
        showMsg(res.error || 'Failed to save backup.', true);
      }
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'Export failed.', true);
    }
  };

  const handleExportCsv = async () => {
    const api = window.kairosDesktop;
    if (!api) return;
    try {
      let sessions: Array<Record<string, unknown>> = [];
      try {
        const parsed = JSON.parse(localStorage.getItem('Pomodoro_sessions') || '[]');
        if (Array.isArray(parsed)) sessions = parsed;
      } catch {}

      const headers = [
        'Date',
        'Started At',
        'Mode',
        'Planned Minutes',
        'Actual Minutes',
        'Completed',
        'Subject',
        'Chapter',
        'Task',
        'Focus Purity %',
      ];
      const rows = [headers.join(',')];
      for (const s of sessions) {
        rows.push(
          [
            csvEscape(s.date || ''),
            csvEscape(s.startedAt || ''),
            csvEscape(s.mode || 'work'),
            csvEscape(s.durationMinutes ?? s.plannedMinutes ?? ''),
            csvEscape(s.actualMinutes ?? ''),
            csvEscape(s.completed ? 'Yes' : 'No'),
            csvEscape(s.subject || s.intention || ''),
            csvEscape(s.chapter || ''),
            csvEscape(s.taskTitle || ''),
            csvEscape(s.focusPurity ?? ''),
          ].join(',')
        );
      }

      const dateStr = new Date().toISOString().slice(0, 10);
      const res = await api.backupExportFile({
        defaultName: `kairosflow-sessions-${dateStr}.csv`,
        content: rows.join('\r\n'),
        filters: [{ name: 'CSV Spreadsheet', extensions: ['csv'] }],
      });
      if (res.ok) {
        showMsg(`Exported ${sessions.length} sessions to ${res.filePath}`);
      } else if (!res.canceled) {
        showMsg(res.error || 'Failed to export CSV.', true);
      }
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'CSV export failed.', true);
    }
  };

  const handleImportJson = async () => {
    const api = window.kairosDesktop;
    if (!api) return;
    try {
      const res = await api.backupImportJson();
      if (!res.ok) {
        if (!res.canceled) showMsg(res.error || 'Failed to open backup file.', true);
        return;
      }
      const parsed = JSON.parse(res.content || '{}');
      const data = parsed && typeof parsed.data === 'object' ? parsed.data : null;
      if (!data) {
        showMsg('Invalid KairosFlow backup file format.', true);
        return;
      }
      let restoredCount = 0;
      for (const key of BACKUP_KEYS) {
        if (key in data && data[key] !== undefined && data[key] !== null) {
          const val = typeof data[key] === 'string' ? data[key] : JSON.stringify(data[key]);
          localStorage.setItem(key, val);
          restoredCount += 1;
        }
      }
      if (restoredCount === 0) {
        showMsg('No recognizable KairosFlow data found in backup.', true);
        return;
      }
      showMsg(`Restored ${restoredCount} data groups! Reloading KairosFlow...`);
      setTimeout(() => window.location.reload(), 900);
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'Invalid JSON backup file.', true);
    }
  };

  return (
    <div className="kf-desktop-modal-backdrop" onClick={onClose}>
      <div className="kf-desktop-modal" onClick={(e) => e.stopPropagation()}>
        <div className="kf-desktop-modal-header">
          <div className="kf-desktop-modal-title-row">
            <Sliders size={18} />
            <div>
              <h3>Desktop Focus Tools</h3>
              <p>App Blocker, Windows Do Not Disturb, and Offline Local Backup</p>
            </div>
          </div>
          <button type="button" className="kf-desktop-icon-btn" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </div>

        <div className="kf-tools-tabs">
          <button
            type="button"
            className={`kf-tools-tab ${tab === 'apps' ? 'active' : ''}`}
            onClick={() => {
              setTab('apps');
              setFeedback(null);
            }}
          >
            <ShieldBan size={13} />
            <span>App Blocker</span>
            {appBlockerStatus.isActive && <span className="kf-tools-dot" />}
          </button>
          <button
            type="button"
            className={`kf-tools-tab ${tab === 'dnd' ? 'active' : ''}`}
            onClick={() => {
              setTab('dnd');
              setFeedback(null);
            }}
          >
            <BellOff size={13} />
            <span>Windows DND</span>
            {dndStatus.isActive && <span className="kf-tools-dot" />}
          </button>
          <button
            type="button"
            className={`kf-tools-tab ${tab === 'backup' ? 'active' : ''}`}
            onClick={() => {
              setTab('backup');
              setFeedback(null);
            }}
          >
            <HardDriveDownload size={13} />
            <span>Backup &amp; Export</span>
          </button>
        </div>

        <div className="kf-desktop-modal-body">
          {isFocusSessionActive && (tab === 'apps' || tab === 'dnd') && (
            <div className="kf-dns-alert kf-dns-alert-warn">
              <Lock size={15} />
              <div className="kf-dns-alert-text">
                <strong>Focus Session Active — Settings Locked</strong>
                <span>Focus tools cannot be edited while a Focus session is running.</span>
              </div>
            </div>
          )}

          {feedback && (
            <div className={`kf-dns-feedback ${feedback.isError ? 'error' : ''}`}>
              {feedback.text}
            </div>
          )}

          {tab === 'apps' && (
            <>
              <div className={`kf-dns-status-card ${appBlockerStatus.isActive ? 'active' : ''}`}>
                <div className="kf-dns-status-left">
                  <ShieldBan size={18} />
                  <div>
                    <div className="kf-dns-status-title">
                      {appBlockerStatus.isActive
                        ? `App Blocker Active · ${appBlockerStatus.blockedCount} blocked`
                        : 'App Blocker Standby'}
                    </div>
                    <div className="kf-dns-status-sub">
                      Automatically closes distracting desktop apps during Focus sessions.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className={`kf-dns-btn ${appBlockerStatus.isActive ? 'kf-dns-btn-danger' : 'kf-dns-btn-accent'}`}
                  disabled={isFocusSessionActive}
                  onClick={() => {
                    if (isFocusSessionActive) return;
                    if (appBlockerStatus.isActive) {
                      window.kairosDesktop?.appBlockerStop();
                    } else {
                      window.kairosDesktop?.appBlockerStart();
                    }
                  }}
                >
                  {appBlockerStatus.isActive ? 'Stop Now' : 'Test Now'}
                </button>
              </div>

              <label className={`kf-dns-toggle-row ${isFocusSessionActive ? 'kf-locked-control' : ''}`}>
                <div>
                  <strong>Auto-enable during Focus sessions</strong>
                  <span>Starts blocking automatically when Focus begins and stops on break/pause.</span>
                </div>
                <input
                  type="checkbox"
                  checked={appBlockerStatus.enabledWithFocus}
                  disabled={isFocusSessionActive}
                  onChange={(e) => {
                    if (isFocusSessionActive) return;
                    window.kairosDesktop?.appBlockerUpdateConfig({
                      enabledWithFocus: e.target.checked,
                    });
                  }}
                />
              </label>

              <div className="kf-dns-section">
                <span className="kf-dns-section-label">Quick App Presets</span>
                <div className="kf-dns-presets">
                  {presets.map((p) => {
                    const selected = appBlockerStatus.blockedApps.some(
                      (a) => a.toLowerCase() === p.processName.toLowerCase()
                    );
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={`kf-dns-preset-chip ${selected ? 'selected' : ''}`}
                        disabled={isFocusSessionActive}
                        onClick={() => togglePresetApp(p.processName)}
                      >
                        {selected ? '✓ ' : '+ '}
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <form className="kf-dns-add-form" onSubmit={handleAddCustomApp}>
                <input
                  type="text"
                  value={customApp}
                  disabled={isFocusSessionActive}
                  onChange={(e) => setCustomApp(e.target.value)}
                  placeholder="Add custom app process (e.g. chrome.exe, steam.exe)"
                />
                <button type="submit" className="kf-dns-btn kf-dns-btn-accent" disabled={isFocusSessionActive}>
                  <Plus size={14} />
                  Add
                </button>
              </form>

              <div className="kf-dns-section">
                <span className="kf-dns-section-label">
                  Blocked Apps ({appBlockerStatus.blockedApps.length})
                </span>
                <div className="kf-dns-chip-list">
                  {appBlockerStatus.blockedApps.length === 0 ? (
                    <span className="kf-dns-status-sub">No apps selected yet.</span>
                  ) : (
                    appBlockerStatus.blockedApps.map((exe) => (
                      <span key={exe} className="kf-dns-domain-chip">
                        {exe}
                        <button
                          type="button"
                          disabled={isFocusSessionActive}
                          onClick={() => handleRemoveApp(exe)}
                          title={`Remove ${exe}`}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))
                  )}
                </div>
              </div>
            </>
          )}

          {tab === 'dnd' && (
            <>
              <div className={`kf-dns-status-card ${dndStatus.isActive ? 'active' : ''}`}>
                <div className="kf-dns-status-left">
                  <BellOff size={18} />
                  <div>
                    <div className="kf-dns-status-title">
                      {dndStatus.isActive
                        ? 'Windows Notifications Muted (DND On)'
                        : 'Windows Notifications Normal'}
                    </div>
                    <div className="kf-dns-status-sub">
                      Silences Windows toast popups during Focus and restores them automatically afterward.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className={`kf-dns-btn ${dndStatus.isActive ? 'kf-dns-btn-danger' : 'kf-dns-btn-accent'}`}
                  disabled={isFocusSessionActive}
                  onClick={() => {
                    if (isFocusSessionActive) return;
                    if (dndStatus.isActive) {
                      window.kairosDesktop?.dndDisable();
                    } else {
                      window.kairosDesktop?.dndEnable();
                    }
                  }}
                >
                  {dndStatus.isActive ? 'Unmute Now' : 'Mute Now'}
                </button>
              </div>

              <label className={`kf-dns-toggle-row ${isFocusSessionActive ? 'kf-locked-control' : ''}`}>
                <div>
                  <strong>Auto-mute Windows notifications during Focus</strong>
                  <span>Automatically turns on Do Not Disturb when Focus starts and restores it on Break or app exit.</span>
                </div>
                <input
                  type="checkbox"
                  checked={dndStatus.enabledWithFocus}
                  disabled={isFocusSessionActive}
                  onChange={(e) => {
                    if (isFocusSessionActive) return;
                    window.kairosDesktop?.dndSetAuto(e.target.checked);
                  }}
                />
              </label>

              <div className="kf-dns-tip">
                <Check size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 5 }} />
                Safe &amp; crash-proof: KairosFlow backs up your original Windows notification setting and automatically restores it if the app ever closes unexpectedly.
              </div>
            </>
          )}

          {tab === 'backup' && (
            <>
              <div className="kf-backup-grid">
                <div className="kf-backup-card">
                  <div className="kf-backup-card-head">
                    <FileJson size={18} />
                    <div>
                      <strong>Full Local Backup (JSON)</strong>
                      <span>Saves all settings, tasks, stats, streaks, and focus sessions offline.</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="kf-dns-btn kf-dns-btn-accent"
                    onClick={handleExportJson}
                  >
                    <HardDriveDownload size={14} />
                    Export JSON
                  </button>
                </div>

                <div className="kf-backup-card">
                  <div className="kf-backup-card-head">
                    <FileSpreadsheet size={18} />
                    <div>
                      <strong>Focus Sessions Report (CSV)</strong>
                      <span>Spreadsheet-ready log of every focus session for Excel or Google Sheets.</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="kf-dns-btn kf-dns-btn-accent"
                    onClick={handleExportCsv}
                  >
                    <FileSpreadsheet size={14} />
                    Export CSV
                  </button>
                </div>

                <div className="kf-backup-card">
                  <div className="kf-backup-card-head">
                    <Upload size={18} />
                    <div>
                      <strong>Restore from JSON Backup</strong>
                      <span>Load a previously exported KairosFlow backup file on any PC.</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="kf-dns-btn kf-backup-btn-secondary"
                    onClick={handleImportJson}
                  >
                    <Upload size={14} />
                    Restore Backup
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
