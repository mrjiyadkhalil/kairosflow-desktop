const dgram = require('dgram');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const UPSTREAM_PRIMARY = '1.1.1.1';
const UPSTREAM_SECONDARY = '8.8.8.8';
const DNS_PORT = 53;

// Essential domains so KairosFlow itself (Clerk auth, Firebase sync, Google Fonts) keeps working
const ESSENTIAL_DOMAINS = [
  'localhost',
  'mrjiyadkhalil.me',
  'clerk.accounts.dev',
  'clerk.com',
  'clerk.dev',
  'firebaseio.com',
  'firebaseapp.com',
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
];

// Smart CDN / dependency bundles for common study & online class platforms
const SITE_DEPENDENCY_BUNDLES = {
  'youtube.com': [
    'youtube.com',
    'youtu.be',
    'googlevideo.com',
    'ytimg.com',
    'ggpht.com',
    'youtube-nocookie.com',
    'gstatic.com',
    'googleapis.com',
    'googleusercontent.com',
  ],
  'meet.google.com': [
    'meet.google.com',
    'google.com',
    'gstatic.com',
    'googleapis.com',
    'googleusercontent.com',
    'gvt1.com',
  ],
  'classroom.google.com': [
    'classroom.google.com',
    'drive.google.com',
    'docs.google.com',
    'accounts.google.com',
    'gstatic.com',
    'googleapis.com',
    'googleusercontent.com',
  ],
  'zoom.us': ['zoom.us', 'zoomgov.com', 'zoomcdn.com', 'cloudfront.net'],
  'teams.microsoft.com': [
    'teams.microsoft.com',
    'microsoft.com',
    'office.com',
    'live.com',
    'msftauth.net',
    'msecnd.net',
    'skype.com',
    'teams.cdn.office.net',
  ],
  'chatgpt.com': [
    'chatgpt.com',
    'openai.com',
    'oaistatic.com',
    'oaiusercontent.com',
    'auth0.com',
    'cloudflare.com',
  ],
  'notion.so': ['notion.so', 'notion.site', 'notion-static.com', 'amazonaws.com'],
  'coursera.org': ['coursera.org', 'cloudfront.net'],
  'udemy.com': ['udemy.com', 'udemycdn.com', 'cloudfront.net'],
  'khanacademy.org': [
    'khanacademy.org',
    'kastatic.org',
    'youtube.com',
    'googlevideo.com',
    'ytimg.com',
  ],
  'github.com': ['github.com', 'githubusercontent.com', 'githubassets.com'],
  'wikipedia.org': ['wikipedia.org', 'wikimedia.org'],
  'docs.google.com': [
    'docs.google.com',
    'drive.google.com',
    'accounts.google.com',
    'gstatic.com',
    'googleapis.com',
    'googleusercontent.com',
  ],
  '10minuteschool.com': ['10minuteschool.com', 'cloudfront.net', 'googleapis.com', 'gstatic.com', 'vimeo.com', 'vimeocdn.com'],
  'udvash.com': ['udvash.com', 'udvash-unmesh.com', 'cloudfront.net', 'vimeo.com', 'vimeocdn.com', 'youtube.com', 'googlevideo.com', 'ytimg.com'],
};

const PRESET_SITES = [
  { id: 'youtube', label: 'YouTube', domain: 'youtube.com' },
  { id: 'google-meet', label: 'Google Meet', domain: 'meet.google.com' },
  { id: 'google-classroom', label: 'Google Classroom', domain: 'classroom.google.com' },
  { id: 'zoom', label: 'Zoom', domain: 'zoom.us' },
  { id: 'ms-teams', label: 'MS Teams', domain: 'teams.microsoft.com' },
  { id: 'chatgpt', label: 'ChatGPT', domain: 'chatgpt.com' },
  { id: 'notion', label: 'Notion', domain: 'notion.so' },
  { id: 'google-docs', label: 'Google Docs', domain: 'docs.google.com' },
  { id: 'github', label: 'GitHub', domain: 'github.com' },
  { id: 'wikipedia', label: 'Wikipedia', domain: 'wikipedia.org' },
  { id: 'khan-academy', label: 'Khan Academy', domain: 'khanacademy.org' },
  { id: 'coursera', label: 'Coursera', domain: 'coursera.org' },
  { id: 'udemy', label: 'Udemy', domain: 'udemy.com' },
  { id: '10ms', label: '10 Minute School', domain: '10minuteschool.com' },
  { id: 'udvash', label: 'Udvash', domain: 'udvash.com' },
];

function runPowerShell(script) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: 15000 },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error((stderr || err.message || 'PowerShell error').trim()));
          return;
        }
        resolve((stdout || '').trim());
      }
    );
  });
}

function normalizeDomain(input) {
  if (!input || typeof input !== 'string') return '';
  let d = input.trim().toLowerCase();
  d = d.replace(/^https?:\/\//, '');
  d = d.split('/')[0].split('?')[0].split('#')[0].split(':')[0];
  d = d.replace(/^\.+|\.+$/g, '');
  if (d.startsWith('www.')) {
    d = d.slice(4);
  }
  return d;
}

/**
 * Parse QNAME from a DNS query buffer (RFC 1035).
 */
function parseDnsQueryDomain(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 13) return null;
  let offset = 12;
  const labels = [];
  let safety = 0;

  while (offset < buf.length && safety < 64) {
    safety++;
    const len = buf[offset];
    if (len === 0) {
      offset += 1;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      // Compression pointer (rare in query section)
      break;
    }
    offset += 1;
    if (offset + len > buf.length) return null;
    labels.push(buf.toString('ascii', offset, offset + len));
    offset += len;
  }

  if (labels.length === 0) return null;
  return {
    domain: labels.join('.').toLowerCase(),
    questionEndOffset: Math.min(offset + 4, buf.length),
  };
}

/**
 * Build an NXDOMAIN DNS response packet for a blocked query.
 */
function buildNxDomainResponse(queryBuf) {
  const resp = Buffer.from(queryBuf);
  if (resp.length < 12) return resp;
  // Set QR=1 (response), preserve RD, set RA=1, RCODE=3 (NXDOMAIN)
  const reqFlags = resp.readUInt16BE(2);
  const rd = reqFlags & 0x0100;
  const respFlags = 0x8000 | rd | 0x0080 | 0x0003;
  resp.writeUInt16BE(respFlags, 2);
  // ANCOUNT = 0, NSCOUNT = 0, ARCOUNT = 0
  resp.writeUInt16BE(0, 6);
  resp.writeUInt16BE(0, 8);
  resp.writeUInt16BE(0, 10);
  // Strip any EDNS0 additional records if present, keep header + question only
  const parsed = parseDnsQueryDomain(queryBuf);
  if (parsed && parsed.questionEndOffset >= 12 && parsed.questionEndOffset <= resp.length) {
    return resp.subarray(0, parsed.questionEndOffset);
  }
  return resp;
}

class LocalDnsBlocker {
  constructor(userDataDir, onStatusChange) {
    this.backupFilePath = path.join(userDataDir, 'dns-backup.json');
    this.onStatusChange = typeof onStatusChange === 'function' ? onStatusChange : () => {};
    this.serverV4 = null;
    this.serverV6 = null;
    this.isActive = false;
    this.allowedInputDomains = [];
    this.expandedAllowedSet = new Set();
    this.blockedCount = 0;
    this.allowedCount = 0;
    this.recentBlocked = [];
    this.lastError = null;
  }

  static getPresets() {
    return PRESET_SITES;
  }

  async checkIsAdmin() {
    if (process.platform !== 'win32') return false;
    try {
      const out = await runPowerShell(
        '([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)'
      );
      return out.toLowerCase() === 'true';
    } catch {
      return false;
    }
  }

  rebuildAllowedSet(domains) {
    const cleaned = Array.isArray(domains)
      ? domains.map(normalizeDomain).filter(Boolean)
      : [];
    this.allowedInputDomains = Array.from(new Set(cleaned));

    const expanded = new Set(ESSENTIAL_DOMAINS);
    for (const d of this.allowedInputDomains) {
      expanded.add(d);
      if (SITE_DEPENDENCY_BUNDLES[d]) {
        for (const dep of SITE_DEPENDENCY_BUNDLES[d]) {
          expanded.add(dep);
        }
      }
    }
    this.expandedAllowedSet = expanded;
  }

  isDomainAllowed(queryDomain) {
    const domain = (queryDomain || '').toLowerCase().replace(/\.+$/, '');
    if (!domain) return false;
    if (this.expandedAllowedSet.has(domain)) return true;

    // Check parent domains (e.g. a.b.youtube.com -> b.youtube.com -> youtube.com)
    const parts = domain.split('.');
    for (let i = 1; i < parts.length - 1; i++) {
      const candidate = parts.slice(i).join('.');
      if (this.expandedAllowedSet.has(candidate)) {
        return true;
      }
    }
    return false;
  }

  recordBlocked(domain) {
    this.blockedCount += 1;
    const now = Date.now();
    // Keep last 40 unique-ish recent blocked entries
    this.recentBlocked = [
      { domain, timestamp: now },
      ...this.recentBlocked.filter((item) => item.domain !== domain),
    ].slice(0, 40);
  }

  forwardUpstream(msg, callback) {
    const upstream = dgram.createSocket('udp4');
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          upstream.close();
        } catch {}
        callback(new Error('Upstream DNS timeout'));
      }
    }, 2800);

    upstream.on('message', (reply) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        try {
          upstream.close();
        } catch {}
        callback(null, reply);
      }
    });

    upstream.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        try {
          upstream.close();
        } catch {}
        callback(err);
      }
    });

    upstream.send(msg, DNS_PORT, UPSTREAM_PRIMARY, (err) => {
      if (err && !settled) {
        // Fallback to secondary DNS
        upstream.send(msg, DNS_PORT, UPSTREAM_SECONDARY, (err2) => {
          if (err2 && !settled) {
            settled = true;
            clearTimeout(timer);
            try {
              upstream.close();
            } catch {}
            callback(err2);
          }
        });
      }
    });
  }

  handleDnsPacket(server, msg, rinfo) {
    const parsed = parseDnsQueryDomain(msg);
    if (!parsed) return;

    const { domain } = parsed;
    if (this.isDomainAllowed(domain)) {
      this.allowedCount += 1;
      this.forwardUpstream(msg, (err, reply) => {
        if (!err && reply) {
          server.send(reply, rinfo.port, rinfo.address);
        }
      });
    } else {
      this.recordBlocked(domain);
      const nx = buildNxDomainResponse(msg);
      server.send(nx, rinfo.port, rinfo.address);
      this.emitStatus();
    }
  }

  bindDnsSocket(type, host) {
    return new Promise((resolve, reject) => {
      const sock = dgram.createSocket(type);
      sock.once('error', (err) => {
        try {
          sock.close();
        } catch {}
        reject(err);
      });
      sock.on('message', (msg, rinfo) => {
        this.handleDnsPacket(sock, msg, rinfo);
      });
      sock.bind(DNS_PORT, host, () => {
        resolve(sock);
      });
    });
  }

  async backupAndApplyWindowsDns() {
    if (process.platform !== 'win32') return;

    // Only capture backup if we don't already have an unrestored backup
    if (!fs.existsSync(this.backupFilePath)) {
      const captureScript = `
        $adapters = Get-NetAdapter | Where-Object { $_.Status -eq 'Up' }
        $result = @()
        foreach ($a in $adapters) {
          $v4 = (Get-DnsClientServerAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue).ServerAddresses
          $v6 = (Get-DnsClientServerAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv6 -ErrorAction SilentlyContinue).ServerAddresses
          $result += [PSCustomObject]@{
            ifIndex = $a.ifIndex
            name = $a.Name
            v4 = @($v4)
            v6 = @($v6)
          }
        }
        $result | ConvertTo-Json -Depth 4 -Compress
      `;
      const raw = await runPowerShell(captureScript);
      let adapters = [];
      if (raw) {
        const parsed = JSON.parse(raw);
        adapters = Array.isArray(parsed) ? parsed : [parsed];
      }
      fs.writeFileSync(
        this.backupFilePath,
        JSON.stringify({ savedAt: new Date().toISOString(), adapters }, null, 2),
        'utf8'
      );
    }

    const applyScript = `
      $adapters = Get-NetAdapter | Where-Object { $_.Status -eq 'Up' }
      foreach ($a in $adapters) {
        Set-DnsClientServerAddress -InterfaceIndex $a.ifIndex -ServerAddresses @('127.0.0.1') -ErrorAction SilentlyContinue
      }
      ipconfig /flushdns | Out-Null
    `;
    await runPowerShell(applyScript);
  }

  async restoreWindowsDns() {
    if (process.platform !== 'win32') return;
    if (!fs.existsSync(this.backupFilePath)) return;

    try {
      const backup = JSON.parse(fs.readFileSync(this.backupFilePath, 'utf8'));
      const adapters = Array.isArray(backup.adapters) ? backup.adapters : [];
      const commands = [];

      for (const a of adapters) {
        const idx = Number(a.ifIndex);
        if (!Number.isFinite(idx)) continue;
        const v4 = Array.isArray(a.v4)
          ? a.v4.filter((ip) => ip && ip !== '127.0.0.1')
          : [];
        if (v4.length > 0) {
          const list = v4.map((ip) => `'${ip.replace(/'/g, '')}'`).join(',');
          commands.push(
            `Set-DnsClientServerAddress -InterfaceIndex ${idx} -ServerAddresses @(${list}) -ErrorAction SilentlyContinue`
          );
        } else {
          commands.push(
            `Set-DnsClientServerAddress -InterfaceIndex ${idx} -ResetServerAddresses -ErrorAction SilentlyContinue`
          );
        }
      }
      commands.push('ipconfig /flushdns | Out-Null');

      await runPowerShell(commands.join('; '));
      try {
        fs.unlinkSync(this.backupFilePath);
      } catch {}
    } catch (err) {
      // Fallback: reset all active adapters to automatic DHCP DNS so internet is never stuck
      try {
        await runPowerShell(
          "Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | ForEach-Object { Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ResetServerAddresses -ErrorAction SilentlyContinue }; ipconfig /flushdns | Out-Null"
        );
        try {
          fs.unlinkSync(this.backupFilePath);
        } catch {}
      } catch {}
      console.error('DNS restore warning:', err);
    }
  }

  async recoverFromCrashIfNeeded() {
    if (fs.existsSync(this.backupFilePath)) {
      console.log('[KairosFlow DNS] Restoring DNS from previous interrupted session...');
      await this.restoreWindowsDns();
    }
  }

  async start(allowedDomains = []) {
    this.lastError = null;
    this.rebuildAllowedSet(allowedDomains);

    if (this.isActive) {
      this.emitStatus();
      return { ok: true, status: this.getStatus() };
    }

    const isAdmin = await this.checkIsAdmin();
    if (!isAdmin) {
      this.lastError =
        'Administrator privileges are required to activate the Local DNS Whitelist Blocker.';
      this.emitStatus();
      return { ok: false, needsAdmin: true, error: this.lastError, status: this.getStatus() };
    }

    try {
      this.blockedCount = 0;
      this.allowedCount = 0;
      this.recentBlocked = [];

      this.serverV4 = await this.bindDnsSocket('udp4', '127.0.0.1');
      // Try binding IPv6 loopback too (non-fatal if IPv6 disabled)
      try {
        this.serverV6 = await this.bindDnsSocket('udp6', '::1');
      } catch {
        this.serverV6 = null;
      }

      await this.backupAndApplyWindowsDns();
      this.isActive = true;
      this.emitStatus();
      return { ok: true, status: this.getStatus() };
    } catch (err) {
      this.lastError = err.message || 'Failed to start Local DNS Blocker';
      await this.stop();
      return { ok: false, error: this.lastError, status: this.getStatus() };
    }
  }

  updateAllowedDomains(allowedDomains = []) {
    this.rebuildAllowedSet(allowedDomains);
    this.emitStatus();
    return this.getStatus();
  }

  async stop() {
    if (this.serverV4) {
      try {
        this.serverV4.close();
      } catch {}
      this.serverV4 = null;
    }
    if (this.serverV6) {
      try {
        this.serverV6.close();
      } catch {}
      this.serverV6 = null;
    }
    this.isActive = false;
    await this.restoreWindowsDns();
    this.emitStatus();
    return { ok: true, status: this.getStatus() };
  }

  getStatus() {
    return {
      isActive: this.isActive,
      allowedDomains: this.allowedInputDomains,
      blockedCount: this.blockedCount,
      allowedCount: this.allowedCount,
      recentBlocked: this.recentBlocked.slice(0, 15),
      lastError: this.lastError,
    };
  }

  emitStatus() {
    this.onStatusChange(this.getStatus());
  }
}

module.exports = {
  LocalDnsBlocker,
  PRESET_SITES,
  normalizeDomain,
};
