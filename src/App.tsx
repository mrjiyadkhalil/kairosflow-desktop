import React, { useEffect, useState } from 'react';
import { DesktopRouterProvider, useDesktopRouter } from './shims/router';
import { ClerkEnabledContext, DesktopAuthProvider } from './shims/clerk-nextjs';
import { DesktopTitleBar } from './components/DesktopTitleBar';
import { ClassDnsModal } from './components/ClassDnsModal';
import { DesktopToolsModal } from './components/DesktopToolsModal';
import { MiniTimerApp } from './components/MiniTimerApp';
import Home from './web/app/page.jsx';
import SummaryPage from './web/components/SummaryPage.jsx';
import AdvancedAnalyticsPage from './web/components/AdvancedAnalyticsPage.jsx';
import AboutPage from './web/app/about/page.jsx';
import type { AppBlockerStatus, DnsStatus, FocusDndStatus } from './types';

const INITIAL_DNS_STATUS: DnsStatus = {
  isActive: false,
  allowedDomains: [],
  blockedCount: 0,
  allowedCount: 0,
  recentBlocked: [],
  lastError: null,
};

const INITIAL_APP_BLOCKER_STATUS: AppBlockerStatus = {
  isActive: false,
  enabledWithFocus: false,
  blockedApps: [],
  blockedCount: 0,
  recentBlocked: [],
};

const INITIAL_DND_STATUS: FocusDndStatus = {
  isActive: false,
  enabledWithFocus: false,
  supported: true,
};

const DesktopWebShell: React.FC = () => {
  const { pathname } = useDesktopRouter();
  const [isStrictLocked, setIsStrictLocked] = useState(false);
  const [dnsStatus, setDnsStatus] = useState<DnsStatus>(INITIAL_DNS_STATUS);
  const [appBlockerStatus, setAppBlockerStatus] = useState<AppBlockerStatus>(INITIAL_APP_BLOCKER_STATUS);
  const [dndStatus, setDndStatus] = useState<FocusDndStatus>(INITIAL_DND_STATUS);
  const [dnsModalOpen, setDnsModalOpen] = useState(false);
  const [toolsModalOpen, setToolsModalOpen] = useState(false);
  const [isFocusSessionActive, setIsFocusSessionActive] = useState(false);
  const [isOverlayOpen, setIsOverlayOpen] = useState(false);

  useEffect(() => {
    const handleFocusSessionChange = (e: Event) => {
      const detail = (e as CustomEvent<{ isFocusSessionActive?: boolean }>).detail;
      setIsFocusSessionActive(Boolean(detail?.isFocusSessionActive));
    };
    const handleOverlayChange = (e: Event) => {
      const detail = (e as CustomEvent<{ isOverlayOpen?: boolean }>).detail;
      setIsOverlayOpen(Boolean(detail?.isOverlayOpen));
    };
    window.addEventListener('kairosflow-focus-session-change', handleFocusSessionChange);
    window.addEventListener('kairosflow-overlay-change', handleOverlayChange);
    return () => {
      window.removeEventListener('kairosflow-focus-session-change', handleFocusSessionChange);
      window.removeEventListener('kairosflow-overlay-change', handleOverlayChange);
    };
  }, []);

  useEffect(() => {
    const api = window.kairosDesktop;
    if (!api) return;

    api.dnsGetStatus().then(setDnsStatus).catch(() => {});
    api.appBlockerGetStatus?.().then(setAppBlockerStatus).catch(() => {});
    api.dndGetStatus?.().then(setDndStatus).catch(() => {});
    api.getWindowState().then((s) => setIsStrictLocked(Boolean(s.isStrictLocked))).catch(() => {});

    const unsubStrict = api.onStrictLockState((locked) => {
      setIsStrictLocked(Boolean(locked));
    });
    const unsubDns = api.onDnsStatusChange((status) => {
      setDnsStatus(status);
    });
    const unsubAppBlocker = api.onAppBlockerStatusChange
      ? api.onAppBlockerStatusChange(setAppBlockerStatus)
      : () => {};
    const unsubDnd = api.onDndStatusChange ? api.onDndStatusChange(setDndStatus) : () => {};

    const handleOpenDnsModal = () => setDnsModalOpen(true);
    window.addEventListener('kairosflow-open-dns-modal', handleOpenDnsModal);

    return () => {
      unsubStrict();
      unsubDns();
      unsubAppBlocker();
      unsubDnd();
      window.removeEventListener('kairosflow-open-dns-modal', handleOpenDnsModal);
    };
  }, []);

  const hideDesktopBar = isFocusSessionActive || isStrictLocked;

  return (
    <div className={`kf-desktop-wrapper ${window.kairosDesktop ? 'is-desktop' : ''} ${hideDesktopBar ? 'focus-bar-hidden' : ''}`}>
      {/* Background Decorative Blurs — matching website layout.js 1:1 */}
      <div className="bg-glow bg-glow-1" />
      <div className="bg-glow bg-glow-2" />

      <DesktopTitleBar
        isStrictLocked={isStrictLocked}
        isFocusSessionActive={isFocusSessionActive}
        isOverlayOpen={isOverlayOpen}
        dnsStatus={dnsStatus}
        hasActiveTools={appBlockerStatus.isActive || dndStatus.isActive}
        onOpenDnsModal={() => setDnsModalOpen(true)}
        onOpenToolsModal={() => setToolsModalOpen(true)}
      />

      <div className="kf-desktop-content">
        {pathname === '/summary' ? (
          <SummaryPage />
        ) : pathname === '/analytics' ? (
          <AdvancedAnalyticsPage />
        ) : pathname === '/about' ? (
          <AboutPage />
        ) : (
          <Home />
        )}
      </div>

      <ClassDnsModal
        isOpen={dnsModalOpen}
        onClose={() => setDnsModalOpen(false)}
        dnsStatus={dnsStatus}
        isFocusSessionActive={isFocusSessionActive}
      />

      <DesktopToolsModal
        isOpen={toolsModalOpen}
        onClose={() => setToolsModalOpen(false)}
        appBlockerStatus={appBlockerStatus}
        dndStatus={dndStatus}
        isFocusSessionActive={isFocusSessionActive}
      />
    </div>
  );
};

export const App: React.FC<{ clerkEnabled: boolean }> = ({ clerkEnabled }) => {
  const isMini = window.location.hash === '#mini';
  if (isMini) {
    return <MiniTimerApp />;
  }

  return (
    <ClerkEnabledContext.Provider value={clerkEnabled}>
      <DesktopAuthProvider>
        <DesktopRouterProvider>
          <DesktopWebShell />
        </DesktopRouterProvider>
      </DesktopAuthProvider>
    </ClerkEnabledContext.Provider>
  );
};
