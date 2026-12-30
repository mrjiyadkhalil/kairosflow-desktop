import React, { useEffect, useState } from 'react';
import { Shield, ShieldAlert, Plus, X, Lock, RefreshCw, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { DnsPresetSite, DnsStatus } from '../types';

export const DNS_ALLOWED_STORAGE_KEY = 'kairosflow_dns_allowed_sites';
export const DNS_AUTO_ENABLE_STORAGE_KEY = 'kairosflow_dns_auto_enable';

export const DEFAULT_ALLOWED_SITES = [
  'youtube.com',
  'meet.google.com',
  'classroom.google.com',
  'zoom.us',
  'docs.google.com',
  'wikipedia.org',
];

export function loadAllowedSites(): string[] {
  try {
    const raw = localStorage.getItem(DNS_ALLOWED_STORAGE_KEY);
    if (!raw) return DEFAULT_ALLOWED_SITES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.filter((s) => typeof s === 'string' && s.trim().length > 0);
    }
  } catch {}
  return DEFAULT_ALLOWED_SITES;
}

export function saveAllowedSites(sites: string[]) {
  try {
    localStorage.setItem(DNS_ALLOWED_STORAGE_KEY, JSON.stringify(sites));
  } catch {}
  window.dispatchEvent(new CustomEvent('kairosflow-dns-config-changed', { detail: { sites } }));
}

export function loadDnsAutoEnable(): boolean {
  try {
    const raw = localStorage.getItem(DNS_AUTO_ENABLE_STORAGE_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function saveDnsAutoEnable(enabled: boolean) {
  try {
    localStorage.setItem(DNS_AUTO_ENABLE_STORAGE_KEY, String(enabled));
  } catch {}
  window.dispatchEvent(new CustomEvent('kairosflow-dns-config-changed', { detail: { autoEnable: enabled } }));
}

function cleanDomainInput(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split('?')[0]
    .split('#')[0]
    .split(':')[0]
    .replace(/^www\./, '')
    .replace(/^\.+|\.+$/g, '');
}

interface ClassDnsModalProps {
  isOpen: boolean;
  onClose: () => void;
  dnsStatus: DnsStatus;
  isFocusSessionActive?: boolean;
}

export const ClassDnsModal: React.FC<ClassDnsModalProps> = ({
  isOpen,
  onClose,
  dnsStatus,
  isFocusSessionActive = false,
}) => {
  const [allowedSites, setAllowedSites] = useState<string[]>(() => loadAllowedSites());
  const [autoEnable, setAutoEnable] = useState<boolean>(() => loadDnsAutoEnable());
  const [presets, setPresets] = useState<DnsPresetSite[]>([]);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [newDomain, setNewDomain] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setAllowedSites(loadAllowedSites());
    setAutoEnable(loadDnsAutoEnable());
    setFeedback(null);

    const api = window.kairosDesktop;
    if (api) {
      api.dnsGetPresets().then(setPresets).catch(() => {});
      api.dnsCheckAdmin().then(setIsAdmin).catch(() => setIsAdmin(false));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const updateList = async (next: string[]) => {
    if (isFocusSessionActive) return;
    const unique = Array.from(new Set(next));
    setAllowedSites(unique);
    saveAllowedSites(unique);
    if (dnsStatus.isActive && window.kairosDesktop) {
      await window.kairosDesktop.dnsUpdateAllowed(unique);
    }
  };

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isFocusSessionActive) return;
    const cleaned = cleanDomainInput(newDomain);
    if (!cleaned || !cleaned.includes('.')) {
      setFeedback('Please enter a valid domain like udvash.com or coursera.org');
      return;
    }
    setFeedback(null);
    await updateList([...allowedSites, cleaned]);
    setNewDomain('');
  };

  const handleRemoveDomain = async (domain: string) => {
    if (isFocusSessionActive) return;
    await updateList(allowedSites.filter((d) => d !== domain));
  };

  const togglePreset = async (domain: string) => {
    if (isFocusSessionActive) return;
    if (allowedSites.includes(domain)) {
      await handleRemoveDomain(domain);
    } else {
      await updateList([...allowedSites, domain]);
    }
  };

  const handleManualToggleDns = async () => {
    if (isFocusSessionActive) return;
    const api = window.kairosDesktop;
    if (!api) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (dnsStatus.isActive) {
        await api.dnsStop();
        setFeedback('Local DNS Whitelist stopped. Normal Windows DNS restored.');
      } else {
        const res = await api.dnsStart(allowedSites);
        if (!res.ok) {
          if (res.needsAdmin) {
            setIsAdmin(false);
          }
          setFeedback(res.error || 'Could not start Local DNS Blocker.');
        } else {
          setIsAdmin(true);
          setFeedback('Local DNS Whitelist is now ACTIVE! Only allowed sites can load.');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRelaunchAdmin = async () => {
    if (window.kairosDesktop) {
      await window.kairosDesktop.dnsRelaunchAdmin();
    }
  };

  return (
    <div className="kf-desktop-modal-backdrop" onClick={onClose}>
      <div className="kf-desktop-modal" onClick={(e) => e.stopPropagation()}>
        <div className="kf-desktop-modal-header">
          <div className="kf-desktop-modal-title-row">
            <Shield size={18} />
            <div>
              <h3>Class Mode · Local DNS Whitelist</h3>
              <p>Allow ONLY your study websites — everything else is blocked at the Windows DNS level.</p>
            </div>
          </div>
          <button className="kf-desktop-icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="kf-desktop-modal-body">
          {isFocusSessionActive && (
            <div className="kf-dns-alert kf-dns-alert-warn">
              <Lock size={15} />
              <div className="kf-dns-alert-text">
                <strong>Focus Session Active — Settings Locked</strong>
                <span>Class DNS settings cannot be edited while a Focus session is running.</span>
              </div>
            </div>
          )}

          {/* Admin Warning Banner */}
          {isAdmin === false && !dnsStatus.isActive && (
            <div className="kf-dns-alert kf-dns-alert-warn">
              <AlertTriangle size={16} />
              <div className="kf-dns-alert-text">
                <strong>Administrator Permission Needed</strong>
                <span>To run the local DNS server on port 53 and switch Windows DNS, relaunch KairosFlow as Administrator.</span>
              </div>
              <button className="kf-dns-btn kf-dns-btn-accent" onClick={handleRelaunchAdmin}>
                <RefreshCw size={13} />
                Restart as Admin
              </button>
            </div>
          )}

          {/* Live Status Card */}
          <div className={`kf-dns-status-card ${dnsStatus.isActive ? 'active' : ''}`}>
            <div className="kf-dns-status-left">
              {dnsStatus.isActive ? <CheckCircle2 size={18} /> : <ShieldAlert size={18} />}
              <div>
                <div className="kf-dns-status-title">
                  {dnsStatus.isActive ? 'DNS Whitelist ACTIVE (127.0.0.1:53)' : 'DNS Whitelist Standby'}
                </div>
                <div className="kf-dns-status-sub">
                  {dnsStatus.isActive
                    ? `Blocked ${dnsStatus.blockedCount} distraction queries · Allowed ${dnsStatus.allowedCount} study queries`
                    : 'Automatically activates when you start a Class Mode focus session.'}
                </div>
              </div>
            </div>
            <button
              className={`kf-dns-btn ${dnsStatus.isActive ? 'kf-dns-btn-danger' : 'kf-dns-btn-accent'}`}
              onClick={handleManualToggleDns}
              disabled={busy || isFocusSessionActive}
            >
              {busy ? 'Working...' : dnsStatus.isActive ? 'Stop DNS Now' : 'Test DNS Now'}
            </button>
          </div>

          {/* Auto-enable toggle */}
          <label className={`kf-dns-toggle-row ${isFocusSessionActive ? 'kf-locked-control' : ''}`}>
            <div>
              <strong>Auto-activate DNS Blocker during Class Mode</strong>
              <span>Turns on DNS whitelist when a Class Mode session starts, and restores normal DNS when it ends.</span>
            </div>
            <input
              type="checkbox"
              checked={autoEnable}
              disabled={isFocusSessionActive}
              onChange={(e) => {
                if (isFocusSessionActive) return;
                setAutoEnable(e.target.checked);
                saveDnsAutoEnable(e.target.checked);
              }}
            />
          </label>

          {/* Add Custom Domain */}
          <form className="kf-dns-add-form" onSubmit={handleAddDomain}>
            <input
              type="text"
              value={newDomain}
              disabled={isFocusSessionActive}
              onChange={(e) => setNewDomain(e.target.value)}
              placeholder="Add allowed website (e.g. udvash.com, 10minuteschool.com, coursera.org)"
            />
            <button type="submit" className="kf-dns-btn kf-dns-btn-accent" disabled={isFocusSessionActive}>
              <Plus size={14} />
              Allow
            </button>
          </form>

          {feedback && <div className="kf-dns-feedback">{feedback}</div>}
          {dnsStatus.lastError && !feedback && (
            <div className="kf-dns-feedback error">{dnsStatus.lastError}</div>
          )}

          {/* Quick Study Presets */}
          {presets.length > 0 && (
            <div className="kf-dns-section">
              <div className="kf-dns-section-label">Quick Study Platforms (includes required video/CDN domains)</div>
              <div className="kf-dns-presets">
                {presets.map((p) => {
                  const selected = allowedSites.includes(p.domain);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`kf-dns-preset-chip ${selected ? 'selected' : ''}`}
                      disabled={isFocusSessionActive}
                      onClick={() => togglePreset(p.domain)}
                    >
                      {selected ? '✓ ' : '+ '}
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Allowed Websites List */}
          <div className="kf-dns-section">
            <div className="kf-dns-section-label">
              Allowed Websites ({allowedSites.length}) — Everything else is blocked
            </div>
            <div className="kf-dns-chip-list">
              {allowedSites.length === 0 ? (
                <span className="kf-dns-empty">No websites allowed yet. Add at least one study site above.</span>
              ) : (
                allowedSites.map((domain) => (
                  <span key={domain} className="kf-dns-domain-chip">
                    {domain}
                    <button
                      type="button"
                      disabled={isFocusSessionActive}
                      onClick={() => handleRemoveDomain(domain)}
                      aria-label={`Remove ${domain}`}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>

          {/* Recently Blocked Feed */}
          {dnsStatus.isActive && dnsStatus.recentBlocked.length > 0 && (
            <div className="kf-dns-section">
              <div className="kf-dns-section-label">Recently Blocked by Local DNS</div>
              <div className="kf-dns-blocked-list">
                {dnsStatus.recentBlocked.slice(0, 8).map((item) => (
                  <span key={item.domain} className="kf-dns-blocked-pill">
                    <Lock size={10} /> {item.domain}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="kf-dns-tip">
            <strong>Tip for Chrome / Edge / Brave:</strong> If a blocked site still opens, turn off{' '}
            <em>&ldquo;Use secure DNS (DNS-over-HTTPS)&rdquo;</em> in your browser&apos;s Privacy &amp; Security settings so the browser uses Windows&apos; local DNS.
          </div>
        </div>
      </div>
    </div>
  );
};
