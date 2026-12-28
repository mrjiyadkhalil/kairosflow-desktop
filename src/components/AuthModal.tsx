import React, { useState } from 'react';
import { X, Cloud } from 'lucide-react';
import { SignIn, SignUp } from '@clerk/clerk-react';
import { useApp } from '../context/AppContext';

interface AuthModalProps {
  clerkEnabled: boolean;
}

export const AuthModal: React.FC<AuthModalProps> = ({ clerkEnabled }) => {
  const { authModalOpen, setAuthModalOpen } = useApp();
  const [authTab, setAuthTab] = useState<'sign-in' | 'sign-up'>('sign-in');

  if (!authModalOpen) return null;

  return (
    <div className="modal-backdrop" onClick={() => setAuthModalOpen(false)}>
      <div
        className="modal-card auth-modal glass-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-title-row">
            <Cloud size={18} className="accent-icon" />
            <h3>KairosFlow Cloud Sync</h3>
          </div>
          <button className="btn-icon-sm" onClick={() => setAuthModalOpen(false)}>
            <X size={16} />
          </button>
        </div>

        {clerkEnabled ? (
          <div className="clerk-auth-container">
            <div className="segmented-control" style={{ marginBottom: 14 }}>
              <button
                className={authTab === 'sign-in' ? 'active' : ''}
                onClick={() => setAuthTab('sign-in')}
              >
                Sign In
              </button>
              <button
                className={authTab === 'sign-up' ? 'active' : ''}
                onClick={() => setAuthTab('sign-up')}
              >
                Create Account
              </button>
            </div>
            {authTab === 'sign-in' ? (
              <SignIn routing="virtual" />
            ) : (
              <SignUp routing="virtual" />
            )}
          </div>
        ) : (
          <div className="env-setup-notice">
            <p>
              KairosFlow Desktop works 100% offline in guest mode right now. To enable real-time
              Clerk + Firebase Firestore cloud sync with your KairosFlow web app:
            </p>
            <ol>
              <li>
                Copy <code>.env.example</code> to <code>.env</code> in the project root.
              </li>
              <li>
                Add your <code>VITE_CLERK_PUBLISHABLE_KEY</code> and Firebase{' '}
                <code>VITE_FIREBASE_*</code> keys.
              </li>
              <li>Restart KairosFlow Desktop and sign in to merge your local data seamlessly.</li>
            </ol>
          </div>
        )}
      </div>
    </div>
  );
};
