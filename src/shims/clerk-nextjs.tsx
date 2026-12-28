import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import type { DesktopAuthUser } from '../types';

export const ClerkEnabledContext = createContext<boolean>(false);

interface ClerkCompatibleUser {
  id: string;
  fullName: string;
  firstName: string;
  username: string;
  imageUrl: string;
  primaryEmailAddress: { emailAddress: string } | null;
}

interface DesktopAuthContextValue {
  isLoaded: boolean;
  isSignedIn: boolean;
  user: ClerkCompatibleUser | null;
  signInViaWebsite: () => void;
  signOut: () => void;
}

const DesktopAuthContext = createContext<DesktopAuthContextValue>({
  isLoaded: true,
  isSignedIn: false,
  user: null,
  signInViaWebsite: () => {},
  signOut: () => {},
});

function toClerkUser(raw: DesktopAuthUser | null): ClerkCompatibleUser | null {
  if (!raw || !raw.id) return null;
  return {
    id: raw.id,
    fullName: raw.fullName || raw.firstName || 'KairosFlow User',
    firstName: raw.firstName || (raw.fullName ? raw.fullName.split(' ')[0] : 'User'),
    username: raw.firstName || 'user',
    imageUrl: raw.imageUrl || '',
    primaryEmailAddress: raw.email ? { emailAddress: raw.email } : null,
  };
}

export const DesktopAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const [rawUser, setRawUser] = useState<DesktopAuthUser | null>(null);

  useEffect(() => {
    const api = window.kairosDesktop;
    if (!api || typeof api.authGetUser !== 'function') {
      setIsLoaded(true);
      return;
    }
    api
      .authGetUser()
      .then((u) => {
        setRawUser(u || null);
        setIsLoaded(true);
      })
      .catch(() => setIsLoaded(true));

    const unsub = api.onAuthUserChanged((u) => {
      setRawUser(u || null);
      setIsLoaded(true);
    });
    return unsub;
  }, []);

  const user = useMemo(() => toClerkUser(rawUser), [rawUser]);

  const value = useMemo<DesktopAuthContextValue>(
    () => ({
      isLoaded,
      isSignedIn: Boolean(user),
      user,
      signInViaWebsite: () => {
        if (window.kairosDesktop?.authSignInViaWebsite) {
          window.kairosDesktop.authSignInViaWebsite();
        } else {
          window.open('https://mrjiyadkhalil.me', '_blank');
        }
      },
      signOut: () => {
        if (window.kairosDesktop?.authSignOut) {
          window.kairosDesktop.authSignOut();
        } else {
          setRawUser(null);
        }
      },
    }),
    [isLoaded, user]
  );

  return (
    <DesktopAuthContext.Provider value={value}>
      {children}
    </DesktopAuthContext.Provider>
  );
};

export function useUser() {
  const { isLoaded, isSignedIn, user } = useContext(DesktopAuthContext);
  return { isLoaded, isSignedIn, user };
}

export const SignedIn: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { isSignedIn } = useContext(DesktopAuthContext);
  return isSignedIn ? <>{children}</> : null;
};

export const SignedOut: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { isSignedIn } = useContext(DesktopAuthContext);
  return !isSignedIn ? <>{children}</> : null;
};

export const Show: React.FC<{
  when: 'signed-in' | 'signed-out';
  children?: React.ReactNode;
}> = ({ when, children }) => {
  if (when === 'signed-in') {
    return <SignedIn>{children}</SignedIn>;
  }
  return <SignedOut>{children}</SignedOut>;
};

export const SignInButton: React.FC<{ children?: React.ReactNode; mode?: string }> = ({ children }) => {
  const { signInViaWebsite } = useContext(DesktopAuthContext);
  return (
    <span onClick={signInViaWebsite} style={{ display: 'inline-flex', cursor: 'pointer' }}>
      {children}
    </span>
  );
};

export const SignUpButton: React.FC<{ children?: React.ReactNode; mode?: string }> = ({ children }) => {
  const { signInViaWebsite } = useContext(DesktopAuthContext);
  return (
    <span onClick={signInViaWebsite} style={{ display: 'inline-flex', cursor: 'pointer' }}>
      {children}
    </span>
  );
};

export const UserButton: React.FC<Record<string, unknown>> = () => {
  const { user, signOut } = useContext(DesktopAuthContext);
  const [menuOpen, setMenuOpen] = useState(false);

  if (!user) return null;

  const initials = (user.firstName || user.fullName || 'K').slice(0, 1).toUpperCase();

  return (
    <div style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        onClick={() => setMenuOpen((o) => !o)}
        title={`${user.fullName} (Synced with mrjiyadkhalil.me)`}
        style={{
          width: '32px',
          height: '32px',
          borderRadius: '50%',
          border: '1.5px solid rgba(201, 162, 107, 0.55)',
          background: 'rgba(201, 162, 107, 0.18)',
          color: '#eae6df',
          padding: 0,
          overflow: 'hidden',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 700,
          fontSize: '13px',
        }}
      >
        {user.imageUrl ? (
          <img
            src={user.imageUrl}
            alt={user.fullName}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          initials
        )}
      </button>

      {menuOpen && (
        <div
          style={{
            position: 'absolute',
            top: '38px',
            right: 0,
            minWidth: '210px',
            padding: '12px',
            borderRadius: '12px',
            background: 'var(--panel-bg, #1b1a17)',
            border: '1px solid var(--panel-border, rgba(234, 230, 223, 0.14))',
            boxShadow: '0 14px 36px rgba(0, 0, 0, 0.5)',
            zIndex: 10020,
            textAlign: 'left',
          }}
        >
          <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main, #eae6df)' }}>
            {user.fullName}
          </div>
          {user.primaryEmailAddress?.emailAddress && (
            <div
              style={{
                fontSize: '11.5px',
                color: 'var(--text-muted, #98938a)',
                marginTop: '2px',
                wordBreak: 'break-all',
              }}
            >
              {user.primaryEmailAddress.emailAddress}
            </div>
          )}
          <div
            style={{
              fontSize: '11px',
              color: '#86efac',
              marginTop: '6px',
              paddingBottom: '8px',
              borderBottom: '1px solid rgba(234, 230, 223, 0.08)',
            }}
          >
            ✓ Connected to mrjiyadkhalil.me
          </div>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              signOut();
            }}
            style={{
              marginTop: '8px',
              width: '100%',
              padding: '7px 10px',
              borderRadius: '8px',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              background: 'rgba(239, 68, 68, 0.12)',
              color: '#fca5a5',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
};
