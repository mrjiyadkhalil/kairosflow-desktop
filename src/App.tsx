import React, { useEffect, useState } from 'react';
import { DesktopRouterProvider, useDesktopRouter } from './shims/router';
import { ClerkEnabledContext, DesktopAuthProvider } from './shims/clerk-nextjs';
import { DesktopTitleBar } from './components/DesktopTitleBar';
import { ClassDnsModal } from './components/ClassDnsModal';
import { MiniTimerApp } from './components/MiniTimerApp';
import Home from './web/app/page.jsx';
import SummaryPage from './web/components/SummaryPage.jsx';
import AdvancedAnalyticsPage from './web/components/AdvancedAnalyticsPage.jsx';
import AboutPage from './web/app/about/page.jsx';
import type { DnsStatus } from './types';

const INITIAL_DNS_STATUS: DnsStatus = {
  isActive: false,
  allowedDomains: [],
  blockedCount: 0,
  allowedCount: 0,
  recentBlocked: [],
  lastError: null,
};

const DesktopWebShell: React.FC = () => {
  const { pathname } = useDesktopRouter();
  const [isStrictLocked, setIsStrictLocked] = useState(false);
  const [dnsStatus, setDnsStatus] = useState<DnsStatus>(INITIAL_DNS_STATUS);
  const [dnsModalOpen, setDnsModalOpen] = useState(false);

  useEffect(() => {
    const api = window.kairosDesktop;
    if (!api) return;

    api.dnsGetStatus().then(setDnsStatus).catch(() => {});
    api.getWindowState().then((s) => setIsStrictLocked(Boolean(s.isStrictLocked))).catch(() => {});

    const unsubStrict = api.onStrictLockState((locked) => {
      setIsStrictLocked(Boolean(locked));
    });
    const unsubDns = api.onDnsStatusChange((status) => {
      setDnsStatus(status);
    });

    const handleOpenDnsModal = () => setDnsModalOpen(true);
    window.addEventListener('kairosflow-open-dns-modal', handleOpenDnsModal);

    return () => {
      unsubStrict();
      unsubDns();
      window.removeEventListener('kairosflow-open-dns-modal', handleOpenDnsModal);
    };
  }, []);

  return (
    <div className={`kf-desktop-wrapper ${window.kairosDesktop ? 'is-electron' : ''}`}>
      {/* Background Decorative Blurs — matching website layout.js 1:1 */}
      <div className="bg-glow bg-glow-1" />
      <div className="bg-glow bg-glow-2" />

      <DesktopTitleBar
        isStrictLocked={isStrictLocked}
        dnsStatus={dnsStatus}
        onOpenDnsModal={() => setDnsModalOpen(true)}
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
