import React, { useEffect, useState } from 'react';
import { X, Sun, Moon, Shield, Bell, Laptop, Keyboard } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { COLOR_PALETTES } from '../constants';
import { TabLeaveBehavior } from '../types';

export const SettingsModal: React.FC = () => {
  const { settingsOpen, setSettingsOpen, settings, updateSettings } = useApp();
  const [autoLaunch, setAutoLaunch] = useState(false);

  useEffect(() => {
    if (settingsOpen && window.kairosDesktop?.getAutoLaunch) {
      window.kairosDesktop
        .getAutoLaunch()
        .then(setAutoLaunch)
        .catch(() => {});
    }
  }, [settingsOpen]);

  if (!settingsOpen) return null;

  const handleToggleAutoLaunch = async (checked: boolean) => {
    setAutoLaunch(checked);
    if (window.kairosDesktop?.setAutoLaunch) {
      const actual = await window.kairosDesktop.setAutoLaunch(checked);
      setAutoLaunch(actual);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}>
      <div
        className="modal-card settings-modal glass-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3>Settings</h3>
          <button className="btn-icon-sm" onClick={() => setSettingsOpen(false)}>
            <X size={16} />
          </button>
        </div>

        <div className="settings-scroll">
          {/* Appearance & Themes */}
          <div className="settings-section">
            <h4 className="settings-section-title">Appearance & Palette</h4>
            <div className="theme-toggle-row">
              <button
                className={`theme-choice-btn ${settings.theme === 'dark' ? 'active' : ''}`}
                onClick={() => updateSettings({ theme: 'dark' })}
              >
                <Moon size={15} /> Dark Studio
              </button>
              <button
                className={`theme-choice-btn ${settings.theme === 'light' ? 'active' : ''}`}
                onClick={() => updateSettings({ theme: 'light' })}
              >
                <Sun size={15} /> Light Studio
              </button>
            </div>

            <div className="palette-grid">
              {COLOR_PALETTES.map((pal) => (
                <button
                  key={pal.id}
                  className={`palette-chip ${settings.colorPalette === pal.id ? 'active' : ''}`}
                  onClick={() => updateSettings({ colorPalette: pal.id })}
                >
                  <span className="palette-swatch" style={{ background: pal.swatch }} />
                  <span>{pal.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Timer Preferences */}
          <div className="settings-section">
            <h4 className="settings-section-title">Timer & Focus Flow</h4>
            <div className="settings-toggles">
              <label className="setting-toggle-row">
                <span>Auto-start breaks</span>
                <input
                  type="checkbox"
                  checked={settings.autoStartBreaks}
                  onChange={(e) => updateSettings({ autoStartBreaks: e.target.checked })}
                />
              </label>
              <label className="setting-toggle-row">
                <span>Auto-start focus after break</span>
                <input
                  type="checkbox"
                  checked={settings.autoStartWork}
                  onChange={(e) => updateSettings({ autoStartWork: e.target.checked })}
                />
              </label>
              <label className="setting-toggle-row">
                <span>Hide seconds on clock</span>
                <input
                  type="checkbox"
                  checked={settings.hideSeconds}
                  onChange={(e) => updateSettings({ hideSeconds: e.target.checked })}
                />
              </label>
              <label className="setting-toggle-row">
                <span>Auto Zen Mode while focusing</span>
                <input
                  type="checkbox"
                  checked={settings.autoZenMode}
                  onChange={(e) => updateSettings({ autoZenMode: e.target.checked })}
                />
              </label>
              <label className="setting-toggle-row">
                <span>Auto Fullscreen while focusing</span>
                <input
                  type="checkbox"
                  checked={settings.autoFullscreen}
                  onChange={(e) => updateSettings({ autoFullscreen: e.target.checked })}
                />
              </label>
              <div className="setting-inline-field">
                <span>Sessions before Long Break</span>
                <input
                  type="number"
                  min={2}
                  max={10}
                  value={settings.longBreakInterval}
                  onChange={(e) =>
                    updateSettings({
                      longBreakInterval: Math.max(2, Math.min(10, Number(e.target.value) || 4)),
                    })
                  }
                />
              </div>
            </div>
          </div>

          {/* Strict Mode & Honest Focus */}
          <div className="settings-section">
            <h4 className="settings-section-title">
              <Shield size={14} className="accent-icon" /> Strict Mode & Honest Focus
            </h4>
            <div className="settings-toggles">
              <label className="setting-toggle-row">
                <span>Enable Strict Mode (locks settings & requires &ldquo;END&rdquo;)</span>
                <input
                  type="checkbox"
                  checked={settings.strictMode}
                  onChange={(e) => updateSettings({ strictMode: e.target.checked })}
                />
              </label>
              <div className="setting-inline-field">
                <span>Emergency pauses allowed per session</span>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={settings.strictMaxEmergencyPauses}
                  onChange={(e) =>
                    updateSettings({
                      strictMaxEmergencyPauses: Math.max(
                        0,
                        Math.min(5, Number(e.target.value) || 0)
                      ),
                    })
                  }
                />
              </div>
              <div className="setting-inline-field">
                <span>When leaving app window</span>
                <select
                  className="styled-select compact"
                  value={settings.tabLeaveBehavior}
                  onChange={(e) =>
                    updateSettings({ tabLeaveBehavior: e.target.value as TabLeaveBehavior })
                  }
                >
                  <option value="keep-running">Keep running &amp; log away time</option>
                  <option value="auto-pause">Auto-pause until I return</option>
                </select>
              </div>
            </div>
          </div>

          {/* Notifications */}
          <div className="settings-section">
            <h4 className="settings-section-title">
              <Bell size={14} className="accent-icon" /> Windows Notifications
            </h4>
            <div className="settings-toggles">
              <label className="setting-toggle-row">
                <span>Enable native OS notifications</span>
                <input
                  type="checkbox"
                  checked={settings.notificationsEnabled}
                  onChange={(e) => updateSettings({ notificationsEnabled: e.target.checked })}
                />
              </label>
              <label className="setting-toggle-row">
                <span>Focus session complete</span>
                <input
                  type="checkbox"
                  checked={settings.notifyOnFocusComplete}
                  disabled={!settings.notificationsEnabled}
                  onChange={(e) => updateSettings({ notifyOnFocusComplete: e.target.checked })}
                />
              </label>
              <label className="setting-toggle-row">
                <span>Break complete</span>
                <input
                  type="checkbox"
                  checked={settings.notifyOnBreakComplete}
                  disabled={!settings.notificationsEnabled}
                  onChange={(e) => updateSettings({ notifyOnBreakComplete: e.target.checked })}
                />
              </label>
              <label className="setting-toggle-row">
                <span>Daily goal &amp; streak milestones</span>
                <input
                  type="checkbox"
                  checked={settings.notifyOnDailyGoal && settings.notifyOnStreak}
                  disabled={!settings.notificationsEnabled}
                  onChange={(e) =>
                    updateSettings({
                      notifyOnDailyGoal: e.target.checked,
                      notifyOnStreak: e.target.checked,
                    })
                  }
                />
              </label>
            </div>
          </div>

          {/* Desktop System & Global Shortcuts */}
          <div className="settings-section">
            <h4 className="settings-section-title">
              <Laptop size={14} className="accent-icon" /> Windows Desktop Integration
            </h4>
            <label className="setting-toggle-row">
              <span>Launch KairosFlow on Windows startup</span>
              <input
                type="checkbox"
                checked={autoLaunch}
                onChange={(e) => handleToggleAutoLaunch(e.target.checked)}
              />
            </label>

            <div className="shortcuts-box">
              <div className="shortcuts-title">
                <Keyboard size={13} /> Global Windows Shortcuts
              </div>
              <div className="shortcut-row">
                <span>Play / Pause Timer</span>
                <kbd>Ctrl + Shift + P</kbd>
              </div>
              <div className="shortcut-row">
                <span>Toggle Mini Floating Timer</span>
                <kbd>Ctrl + Shift + M</kbd>
              </div>
              <div className="shortcut-row">
                <span>Show / Hide KairosFlow</span>
                <kbd>Ctrl + Shift + K</kbd>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
