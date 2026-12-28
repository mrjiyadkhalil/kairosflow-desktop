import React, { useEffect, useState } from 'react';
import {
  Timer,
  Trees,
  CheckSquare,
  Headphones,
  BarChart2,
  LineChart,
  Settings,
  PictureInPicture2,
  Minus,
  Square,
  X,
  Cloud,
  CloudOff,
  RefreshCw,
  LogIn,
} from 'lucide-react';
import { SignedIn, SignedOut, UserButton } from '@clerk/clerk-react';
import { useApp } from '../context/AppContext';
import { NavTab } from '../types';

interface TitleBarProps {
  clerkEnabled: boolean;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ReactNode }[] = [
  { id: 'timer', label: 'Focus', icon: <Timer size={15} /> },
  { id: 'forest', label: 'Forest', icon: <Trees size={15} /> },
  { id: 'tasks', label: 'Tasks', icon: <CheckSquare size={15} /> },
  { id: 'audio', label: 'Studio', icon: <Headphones size={15} /> },
  { id: 'summary', label: 'Summary', icon: <BarChart2 size={15} /> },
  { id: 'analytics', label: 'Analytics', icon: <LineChart size={15} /> },
];

export const TitleBar: React.FC<TitleBarProps> = ({ clerkEnabled }) => {
  const {
    activeTab,
    setActiveTab,
    setSettingsOpen,
    setAuthModalOpen,
    syncStatus,
    isStrictLocked,
    zenMode,
  } = useApp();

  const [miniOpen, setMiniOpen] = useState(false);

  useEffect(() => {
    window.kairosDesktop?.isMiniTimerOpen().then(setMiniOpen).catch(() => {});
  }, []);

  if (zenMode) return null;

  const handleToggleMini = async () => {
    if (!window.kairosDesktop) return;
    const next = await window.kairosDesktop.toggleMiniTimer();
    setMiniOpen(next);
  };

  const renderSyncBadge = () => {
    if (syncStatus === 'synced') {
      return (
        <span className="sync-badge synced" title="Synced with Firebase Firestore">
          <Cloud size={13} /> Synced
        </span>
      );
    }
    if (syncStatus === 'syncing') {
      return (
        <span className="sync-badge syncing" title="Syncing with Firestore...">
          <RefreshCw size={13} className="spin" /> Syncing
        </span>
      );
    }
    if (syncStatus === 'offline') {
      return (
        <span className="sync-badge offline" title="Offline-first cache active">
          <CloudOff size={13} /> Offline
        </span>
      );
    }
    return (
      <span className="sync-badge guest" title="Guest local storage mode">
        Local
      </span>
    );
  };

  return (
    <header className="titlebar">
      <div className="titlebar-brand">
        <span className="brand-dot" />
        <span className="brand-name">KairosFlow</span>
      </div>

      <nav className="titlebar-nav">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            className={`nav-tab ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => setActiveTab(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="titlebar-right">
        {renderSyncBadge()}

        {/* Clerk Auth Controls */}
        {clerkEnabled ? (
          <>
            <SignedIn>
              <div className="clerk-user-wrap">
                <UserButton afterSignOutUrl="/" />
              </div>
            </SignedIn>
            <SignedOut>
              <button
                className="btn-ghost btn-xs"
                onClick={() => setAuthModalOpen(true)}
                title="Sign in to sync with KairosFlow Cloud"
              >
                <LogIn size={13} /> Sign In
              </button>
            </SignedOut>
          </>
        ) : (
          <button
            className="btn-ghost btn-xs"
            onClick={() => setAuthModalOpen(true)}
            title="Configure Clerk & Firebase Sync"
          >
            <LogIn size={13} /> Cloud Sync
          </button>
        )}

        <button
          className={`btn-icon-sm ${miniOpen ? 'accent-btn' : ''}`}
          onClick={handleToggleMini}
          title="Toggle Mini Floating Timer (Ctrl+Shift+M)"
        >
          <PictureInPicture2 size={15} />
        </button>

        <button
          className="btn-icon-sm"
          onClick={() => setSettingsOpen(true)}
          disabled={isStrictLocked}
          title={isStrictLocked ? 'Settings locked in Strict Mode' : 'Settings'}
        >
          <Settings size={15} />
        </button>

        {/* Native Windows Controls */}
        {window.kairosDesktop?.isElectron && (
          <div className="window-controls">
            <button
              className="win-ctrl-btn"
              onClick={() => window.kairosDesktop?.minimize()}
              disabled={isStrictLocked}
              title="Minimize"
            >
              <Minus size={14} />
            </button>
            <button
              className="win-ctrl-btn"
              onClick={() => window.kairosDesktop?.maximizeToggle()}
              title="Maximize / Restore"
            >
              <Square size={12} />
            </button>
            <button
              className="win-ctrl-btn close"
              onClick={() => window.kairosDesktop?.closeToTray()}
              disabled={isStrictLocked}
              title="Minimize to System Tray"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
