import React, { useEffect, useState } from 'react';
import {
  Minus,
  Square,
  Copy,
  X,
  Shield,
  ShieldCheck,
  Lock,
  PictureInPicture2,
  Pin,
  Sliders,
  RefreshCw,
  Download,
  RotateCw,
  Check,
} from 'lucide-react';
import type { DnsStatus, UpdaterStatus } from '../types';

interface DesktopTitleBarProps {
  isStrictLocked: boolean;
  isFocusSessionActive?: boolean;
  isOverlayOpen?: boolean;
  dnsStatus: DnsStatus;
  hasActiveTools?: boolean;
  onOpenDnsModal: () => void;
  onOpenToolsModal: () => void;
}

const INITIAL_UPDATER_STATUS: UpdaterStatus = {
  state: 'idle',
  currentVersion: '',
};

export const DesktopTitleBar: React.FC<DesktopTitleBarProps> = ({
  isStrictLocked,
  isFocusSessionActive = false,
  isOverlayOpen = false,
  dnsStatus,
  hasActiveTools = false,
  onOpenDnsModal,
  onOpenToolsModal,
}) => {
  const [isMaximized, setIsMaximized] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [updaterStatus, setUpdaterStatus] = useState<UpdaterStatus>(INITIAL_UPDATER_STATUS);
  const [showUpToDateBadge, setShowUpToDateBadge] = useState(false);

  useEffect(() => {
    const api = window.kairosDesktop;
    if (!api) return;
    api
      .getWindowState()
      .then((s) => {
        setIsMaximized(Boolean(s.isMaximized));
        setIsPinned(Boolean(s.isAlwaysOnTop));
      })
      .catch(() => {});
    if (typeof api.dnsCheckAdmin === 'function') {
      api.dnsCheckAdmin().then((ok) => setIsAdmin(Boolean(ok))).catch(() => {});
    }
    const unsubWin = api.onWindowStateChange((s) => {
      setIsMaximized(Boolean(s.isMaximized));
    });

    if (typeof api.updaterGetStatus === 'function') {
      api.updaterGetStatus().then(setUpdaterStatus).catch(() => {});
    }
    const unsubUpdater =
      typeof api.onUpdaterStatus === 'function'
        ? api.onUpdaterStatus((status) => {
            setUpdaterStatus(status);
            if (status.state === 'not-available') {
              setShowUpToDateBadge(true);
            } else {
              setShowUpToDateBadge(false);
            }
          })
        : () => {};

    return () => {
      unsubWin();
      unsubUpdater();
    };
  }, []);

  useEffect(() => {
    if (!showUpToDateBadge) return;
    const t = setTimeout(() => setShowUpToDateBadge(false), 4500);
    return () => clearTimeout(t);
  }, [showUpToDateBadge]);

  if (!window.kairosDesktop) return null;
  if (isFocusSessionActive || isStrictLocked) return null;

  const handleUpdateClick = () => {
    const api = window.kairosDesktop;
    if (!api || isStrictLocked) return;
    if (updaterStatus.state === 'available') {
      api.updaterDownload().catch(() => {});
    } else if (updaterStatus.state === 'downloaded') {
      api.updaterInstall().catch(() => {});
    } else if (updaterStatus.state !== 'checking' && updaterStatus.state !== 'downloading') {
      api.updaterCheck().catch(() => {});
    }
  };

  const renderUpdateButton = () => {
    if (isStrictLocked) return null;

    if (updaterStatus.state === 'checking') {
      return (
        <button
          type="button"
          className="kf-desktop-tool-btn"
          disabled
          title="Checking GitHub Releases for updates..."
        >
          <RefreshCw size={12} className="kf-spin" />
          <span>Checking...</span>
        </button>
      );
    }

    if (updaterStatus.state === 'available') {
      const ver = updaterStatus.availableVersion ? `v${updaterStatus.availableVersion}` : 'New';
      return (
        <button
          type="button"
          className="kf-desktop-tool-btn kf-desktop-update-available"
          onClick={handleUpdateClick}
          title={`New version ${ver} is available — click to download`}
        >
          <Download size={12} />
          <span>Update {ver}</span>
        </button>
      );
    }

    if (updaterStatus.state === 'downloading') {
      const pct = Math.max(0, Math.min(100, Math.round(updaterStatus.progress || 0)));
      return (
        <button
          type="button"
          className="kf-desktop-tool-btn kf-desktop-update-downloading"
          disabled
          title={`Downloading update (${pct}%)...`}
        >
          <Download size={12} />
          <span>Downloading {pct}%</span>
        </button>
      );
    }

    if (updaterStatus.state === 'downloaded') {
      const ver = updaterStatus.availableVersion ? `v${updaterStatus.availableVersion}` : '';
      return (
        <button
          type="button"
          className="kf-desktop-tool-btn kf-desktop-update-ready"
          onClick={handleUpdateClick}
          title={`Update ${ver} downloaded — click to restart & install`}
        >
          <RotateCw size={12} />
          <span>Restart &amp; Update</span>
        </button>
      );
    }

    if (showUpToDateBadge) {
      return (
        <button
          type="button"
          className="kf-desktop-tool-btn kf-desktop-update-current"
          onClick={handleUpdateClick}
          title={`You are on the latest version (v${updaterStatus.currentVersion || '1.0.2'})`}
        >
          <Check size={12} />
          <span>Up to date</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        className={`kf-desktop-tool-btn ${updaterStatus.state === 'error' ? 'kf-desktop-update-error' : ''}`}
        onClick={handleUpdateClick}
        title={
          updaterStatus.state === 'error'
            ? `Update check failed: ${updaterStatus.error || 'Try again'}`
            : `Check for updates${updaterStatus.currentVersion ? ` (v${updaterStatus.currentVersion})` : ''}`
        }
      >
        <RefreshCw size={12} />
        <span>{updaterStatus.state === 'error' ? 'Retry Update' : 'Check Updates'}</span>
      </button>
    );
  };

  return (
    <div
      className={`kf-desktop-bar ${isStrictLocked ? 'strict-locked' : ''} ${isOverlayOpen ? 'overlay-open' : ''}`}
      data-tauri-drag-region={!isStrictLocked ? '' : undefined}
      onDoubleClick={(e) => {
        if (isStrictLocked) return;
        const target = e.target as HTMLElement;
        if (target.closest('button')) return;
        window.kairosDesktop?.maximizeToggle().catch(() => {});
      }}
    >
      <div className="kf-desktop-bar-left" data-tauri-drag-region={!isStrictLocked ? '' : undefined}>
        <img src="/icon.png" alt="KairosFlow" className="kf-desktop-brand-icon" data-tauri-drag-region={!isStrictLocked ? '' : undefined} />
        <span className="kf-desktop-brand-text" data-tauri-drag-region={!isStrictLocked ? '' : undefined}>KairosFlow Desktop</span>
        {updaterStatus.currentVersion && (
          <span
            className="kf-desktop-version-badge"
            title={`Installed version v${updaterStatus.currentVersion}`}
          >
            v{updaterStatus.currentVersion}
          </span>
        )}

        {isAdmin && (
          <span
            className="kf-desktop-admin-badge"
            title="Running with Administrator privileges — Class DNS Blocker ready"
          >
            <ShieldCheck size={10} />
            Admin
          </span>
        )}

        {isStrictLocked && (
          <span className="kf-desktop-pill kf-desktop-pill-strict" title="Window switching & closing locked until Strict session ends">
            <Lock size={11} />
            Strict Window Lock Active
          </span>
        )}

        {dnsStatus.isActive && (
          <button
            type="button"
            className="kf-desktop-pill kf-desktop-pill-dns"
            onClick={onOpenDnsModal}
            title="Class Mode DNS Whitelist is active — click to manage allowed websites"
          >
            <Shield size={11} />
            Class DNS Active · {dnsStatus.blockedCount} blocked
          </button>
        )}
      </div>

      <div className="kf-desktop-bar-actions">
        {renderUpdateButton()}

        {!isStrictLocked && (
          <button
            type="button"
            className={`kf-desktop-tool-btn ${hasActiveTools ? 'kf-desktop-pin-active' : ''}`}
            onClick={onOpenToolsModal}
            title="Desktop Focus Tools: App Blocker, Windows DND & Local Backup/Export"
          >
            <Sliders size={12} />
            <span>Tools</span>
          </button>
        )}

        {!isStrictLocked && (
          <button
            type="button"
            className="kf-desktop-tool-btn"
            onClick={onOpenDnsModal}
            title="Configure Class Mode Allowed Websites & Local DNS Blocker"
          >
            <Shield size={13} />
            <span>Class DNS</span>
          </button>
        )}

        {!isStrictLocked && (
          <button
            type="button"
            className={`kf-desktop-tool-btn ${isPinned ? 'kf-desktop-pin-active' : ''}`}
            onClick={() => {
              window.kairosDesktop
                ?.toggleAlwaysOnTop()
                .then((pinned) => setIsPinned(Boolean(pinned)))
                .catch(() => {});
            }}
            title={isPinned ? 'Unpin window from always-on-top' : 'Pin KairosFlow window above all other apps'}
          >
            <Pin size={12} />
            <span>{isPinned ? 'Pinned' : 'Pin'}</span>
          </button>
        )}

        {!isStrictLocked && (
          <button
            type="button"
            className="kf-desktop-tool-btn"
            onClick={() => window.kairosDesktop?.toggleMiniTimer()}
            title="Toggle Always-on-Top Mini Floating Timer (Ctrl+Shift+M)"
          >
            <PictureInPicture2 size={13} />
            <span>Mini</span>
          </button>
        )}

        <div className="kf-desktop-win-controls">
          <button
            type="button"
            className="kf-desktop-win-btn"
            disabled={isStrictLocked}
            onClick={() => window.kairosDesktop?.minimize()}
            title={isStrictLocked ? 'Disabled during Strict Mode Lock' : 'Minimize'}
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            className="kf-desktop-win-btn"
            disabled={isStrictLocked}
            onClick={() => window.kairosDesktop?.maximizeToggle()}
            title={isStrictLocked ? 'Disabled during Strict Mode Lock' : isMaximized ? 'Restore' : 'Maximize'}
          >
            {isMaximized ? <Copy size={12} /> : <Square size={12} />}
          </button>
          <button
            type="button"
            className="kf-desktop-win-btn kf-desktop-win-close"
            disabled={isStrictLocked}
            onClick={() => window.kairosDesktop?.closeToTray()}
            title={isStrictLocked ? 'Cannot close during Strict Mode Lock' : 'Minimize to System Tray'}
          >
            <X size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
