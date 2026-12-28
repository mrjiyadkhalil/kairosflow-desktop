const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const REG_PATH = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings';
const REG_VALUE = 'NOC_GLOBAL_SETTING_TOASTS_ENABLED';

function runReg(args) {
  return new Promise((resolve) => {
    execFile('reg.exe', args, { windowsHide: true, timeout: 4000 }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

class WindowsFocusAssist {
  constructor(userDataPath, onStatusChange) {
    this.configPath = path.join(userDataPath, 'focus-dnd-config.json');
    this.backupPath = path.join(userDataPath, 'focus-dnd-backup.json');
    this.onStatusChange = onStatusChange || (() => {});
    this.isActive = false;
    this.config = this.loadConfig();
  }

  loadConfig() {
    try {
      if (fs.existsSync(this.configPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
        return { enabledWithFocus: Boolean(parsed.enabledWithFocus) };
      }
    } catch {}
    return { enabledWithFocus: false };
  }

  saveConfig() {
    try {
      fs.writeFileSync(this.configPath, JSON.stringify(this.config, null, 2), 'utf8');
    } catch (err) {
      console.error('Failed to save focus DND config:', err);
    }
  }

  getStatus() {
    return {
      isActive: this.isActive,
      enabledWithFocus: this.config.enabledWithFocus,
      supported: process.platform === 'win32',
    };
  }

  emitStatus() {
    this.onStatusChange(this.getStatus());
  }

  setEnabledWithFocus(enabled) {
    this.config.enabledWithFocus = Boolean(enabled);
    this.saveConfig();
    this.emitStatus();
    return this.getStatus();
  }

  async readCurrentToastValue() {
    const res = await runReg(['query', REG_PATH, '/v', REG_VALUE]);
    if (!res.ok) return null; // Value did not exist (default = enabled = 1)
    const match = res.stdout.match(/REG_DWORD\s+0x([0-9a-fA-F]+)/i);
    if (!match) return null;
    return parseInt(match[1], 16);
  }

  async enableDnd() {
    if (process.platform !== 'win32' || this.isActive) return this.getStatus();
    try {
      const prevValue = await this.readCurrentToastValue();
      fs.writeFileSync(
        this.backupPath,
        JSON.stringify({ hadValue: prevValue !== null, prevValue }, null, 2),
        'utf8'
      );

      const res = await runReg([
        'add',
        REG_PATH,
        '/v',
        REG_VALUE,
        '/t',
        'REG_DWORD',
        '/d',
        '0',
        '/f',
      ]);
      if (res.ok) {
        this.isActive = true;
        this.emitStatus();
      }
    } catch (err) {
      console.error('Failed to enable Windows DND:', err);
    }
    return this.getStatus();
  }

  async disableDnd() {
    if (process.platform !== 'win32') return this.getStatus();
    try {
      if (fs.existsSync(this.backupPath)) {
        const backup = JSON.parse(fs.readFileSync(this.backupPath, 'utf8'));
        if (backup.hadValue && typeof backup.prevValue === 'number') {
          await runReg([
            'add',
            REG_PATH,
            '/v',
            REG_VALUE,
            '/t',
            'REG_DWORD',
            '/d',
            String(backup.prevValue),
            '/f',
          ]);
        } else {
          await runReg([
            'add',
            REG_PATH,
            '/v',
            REG_VALUE,
            '/t',
            'REG_DWORD',
            '/d',
            '1',
            '/f',
          ]);
        }
        try {
          fs.unlinkSync(this.backupPath);
        } catch {}
      }
    } catch (err) {
      console.error('Failed to restore Windows DND:', err);
    }
    if (this.isActive) {
      this.isActive = false;
      this.emitStatus();
    }
    return this.getStatus();
  }

  async recoverFromCrashIfNeeded() {
    if (process.platform !== 'win32') return;
    if (fs.existsSync(this.backupPath)) {
      await this.disableDnd();
    }
  }
}

module.exports = { WindowsFocusAssist };
