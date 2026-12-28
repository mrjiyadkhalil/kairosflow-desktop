import React, { useEffect, useState } from 'react';
import { Minus, Square, Copy, X, Shield, Lock, PictureInPicture2 } from 'lucide-react';
import type { DnsStatus } from '../types';

interface DesktopTitleBarProps {
  isStrictLocked: boolean;
  dnsStatus: DnsStatus;
  onOpenDnsModal: () => void;
}

export const DesktopTitleBar: React.FC<DesktopTitleBarProps> = ({
  isStrictLocked,
  dnsStatus,
  onOpenDnsModal,
}) => {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    const api = window.kairosDesktop;
    if (!api) return;
    api.getWindowState().then((s) => setIsMaximized(Boolean(s.isMaximized))).catch(() => {});
    const unsub = api.onWindowStateChange((s) => {
      setIsMaximized(Boolean(s.isMaximized));
    });
    return unsub;
  }, []);

  if (!window.kairosDesktop) return null;

  return (
    <div className={`kf-desktop-bar ${isStrictLocked ? 'strict-locked' : ''}`}>
      <div className="kf-desktop-bar-left">
        <img src="/icon.png" alt="KairosFlow" className="kf-desktop-brand-icon" />
        <span className="kf-desktop-brand-text">KairosFlow Desktop</span>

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
