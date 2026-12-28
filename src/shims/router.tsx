import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';

interface DesktopRouterContextValue {
  pathname: string;
  push: (path: string) => void;
  replace: (path: string) => void;
  back: () => void;
}

const DesktopRouterContext = createContext<DesktopRouterContextValue>({
  pathname: '/',
  push: () => {},
  replace: () => {},
  back: () => {},
});

export const DesktopRouterProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [history, setHistory] = useState<string[]>(['/']);
  const pathname = history[history.length - 1] || '/';

  const push = useCallback((path: string) => {
    const cleanPath = (path || '/').split('?')[0].split('#')[0] || '/';
    setHistory((prev) => (prev[prev.length - 1] === cleanPath ? prev : [...prev, cleanPath]));
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const replace = useCallback((path: string) => {
    const cleanPath = (path || '/').split('?')[0].split('#')[0] || '/';
    setHistory((prev) => [...prev.slice(0, -1), cleanPath]);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const back = useCallback(() => {
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : ['/']));
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const value = useMemo(
    () => ({ pathname, push, replace, back }),
    [pathname, push, replace, back]
  );

  return (
    <DesktopRouterContext.Provider value={value}>
      {children}
    </DesktopRouterContext.Provider>
  );
};

export function useDesktopRouter(): DesktopRouterContextValue {
  return useContext(DesktopRouterContext);
}
