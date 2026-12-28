const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const PRESET_APPS = [
  { id: 'discord', label: 'Discord', processName: 'Discord.exe' },
  { id: 'telegram', label: 'Telegram', processName: 'Telegram.exe' },
  { id: 'whatsapp', label: 'WhatsApp', processName: 'WhatsApp.exe' },
  { id: 'steam', label: 'Steam', processName: 'steam.exe' },
  { id: 'epic', label: 'Epic Games', processName: 'EpicGamesLauncher.exe' },
  { id: 'spotify', label: 'Spotify', processName: 'Spotify.exe' },
  { id: 'roblox', label: 'Roblox', processName: 'RobloxPlayerBeta.exe' },
  { id: 'valorant', label: 'Valorant', processName: 'VALORANT-Win64-Shipping.exe' },
];

const PROTECTED_SYSTEM_EXES = new Set([
  'explorer.exe',
  'svchost.exe',
  'csrss.exe',
  'wininit.exe',
  'winlogon.exe',
  'services.exe',
  'lsass.exe',
  'system',
  'smss.exe',
  'dwm.exe',
  'taskmgr.exe',
  'cmd.exe',
  'powershell.exe',
  'kairosflow desktop.exe',
  'electron.exe',
]);

function normalizeProcessName(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let name = raw.trim().replace(/^["']|["']$/g, '');
  name = path.basename(name);
  if (!name) return '';
  if (!name.toLowerCase().endsWith('.exe')) {
    name = `${name}.exe`;
  }
  if (!/^[a-zA-Z0-9._ -]+\.exe$/i.test(name)) return '';
  if (PROTECTED_SYSTEM_EXES.has(name.toLowerCase())) return '';
  return name;
}

class DesktopAppBlocker {
  constructor(userDataPath, onStatusChange, onBlockedEvent) {
    this.configPath = path.join(userDataPath, 'app-blocker-config.json');
    this.onStatusChange = onStatusChange || (() => {});
    this.onBlockedEvent = onBlockedEvent || (() => {});
    this.isActive = false;
    this.pollTimer = null;
    this.isPolling = false;
    this.blockedCount = 0;
    this.recentBlocked = [];
    this.lastNotifyByApp = new Map();
    this.config = this.loadConfig();
  }

  static getPresets() {
    return PRESET_APPS;
  }

  loadConfig() {
    const defaults = {
      enabledWithFocus: false,
      blockedApps: ['Discord.exe', 'Telegram.exe', 'steam.exe'],
    };
    try {
      if (fs.existsSync(this.configPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
        const list = Array.isArray(parsed.blockedApps)
          ? parsed.blockedApps.map(normalizeProcessName).filter(Boolean)
          : defaults.blockedApps;
        return {
          enabledWithFocus: Boolean(parsed.enabledWithFocus),
          blockedApps: Array.from(new Set(list)),
        };
      }
    } catch {}
    return defaults;
  }

  saveConfig() {
    try {
      fs.writeFileSync(this.configPath, JSON.stringify(this.config, null, 2), 'utf8');
    } catch (err) {
      console.error('Failed to save app blocker config:', err);
    }
  }

  getStatus() {
    return {
      isActive: this.isActive,
      enabledWithFocus: this.config.enabledWithFocus,
      blockedApps: [...this.config.blockedApps],
      blockedCount: this.blockedCount,
      recentBlocked: [...this.recentBlocked],
    };
  }

  emitStatus() {
    this.onStatusChange(this.getStatus());
  }

  updateConfig(patch = {}) {
    if (typeof patch.enabledWithFocus === 'boolean') {
      this.config.enabledWithFocus = patch.enabledWithFocus;
    }
    if (Array.isArray(patch.blockedApps)) {
      const cleaned = patch.blockedApps.map(normalizeProcessName).filter(Boolean);
      this.config.blockedApps = Array.from(new Set(cleaned));
    }
    this.saveConfig();
    this.emitStatus();
    return this.getStatus();
  }

  start() {
    if (process.platform !== 'win32') return this.getStatus();
    if (this.isActive) return this.getStatus();
    if (this.config.blockedApps.length === 0) return this.getStatus();

    this.isActive = true;
    this.blockedCount = 0;
    this.recentBlocked = [];
    this.emitStatus();

    this.checkOnce();
    this.pollTimer = setInterval(() => this.checkOnce(), 2000);
    return this.getStatus();
  }

  stop() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.isActive) {
      this.isActive = false;
      this.emitStatus();
    }
    return this.getStatus();
  }

  checkOnce() {
    if (!this.isActive || this.isPolling || this.config.blockedApps.length === 0) return;
    this.isPolling = true;

    execFile(
      'tasklist',
      ['/FO', 'CSV', '/NH'],
      { windowsHide: true, timeout: 4000, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        this.isPolling = false;
        if (err || !stdout || !this.isActive) return;

        const runningLower = new Set();
        const lines = stdout.split(/\r?\n/);
        for (const line of lines) {
          const match = line.match(/^"([^"]+)"/);
          if (match && match[1]) {
            runningLower.add(match[1].toLowerCase());
          }
        }

        const targets = this.config.blockedApps.filter((exe) =>
          runningLower.has(exe.toLowerCase())
        );

        for (const exe of targets) {
          execFile(
            'taskkill',
            ['/IM', exe, '/F'],
            { windowsHide: true, timeout: 4000 },
            (killErr) => {
              if (killErr) return;
              this.blockedCount += 1;
              this.recentBlocked = [
                { app: exe, timestamp: Date.now() },
                ...this.recentBlocked.slice(0, 14),
              ];
              this.emitStatus();

              const last = this.lastNotifyByApp.get(exe.toLowerCase()) || 0;
              if (Date.now() - last > 8000) {
                this.lastNotifyByApp.set(exe.toLowerCase(), Date.now());
                this.onBlockedEvent(exe);
              }
            }
          );
        }
      }
    );
  }
}

module.exports = { DesktopAppBlocker };
