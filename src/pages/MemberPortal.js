import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext.js';
import { PORTAL_PATHS } from '../lib/auth.js';
import '../styles/profile.css';

const choices = [
  {
    portal: 'student',
    label: 'I’m a student',
    iconPath: 'M3 5h5a4 4 0 0 1 4 4v11a4 4 0 0 0-4-4H3z M21 5h-5a4 4 0 0 0-4 4v11a4 4 0 0 1 4-4h5z',
  },
  {
    portal: 'alumni',
    label: 'I’m an alum',
    iconPath: 'm2 9 10-5 10 5-10 5z M6 11v5c3 3 9 3 12 0v-5 M22 9v6',
  },
];

export default function MemberPortal() {
  const { user, loading, signInWithGoogle } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  async function choosePortal(portal) {
    setPending(true);
    setError(null);
    try {
      await signInWithGoogle(portal);
    } catch (err) {
      setError(err.message);
      setPending(false);
    }
  }

  return (
    <section className="profile-page redesign-page portal-page">
      <div className="profile-page-header profile-page-status portal-panel">
        <h1 className="profile-page-name">Member Portal</h1>
        {error && <p role="alert">{error}</p>}
        <div className="portal-choices">
          {choices.map(({ portal, label, iconPath }) => {
            const content = (
              <>
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d={iconPath} />
                </svg>
                <span>{label}</span>
              </>
            );

            return user && !loading ? (
              <a key={portal} className="portal-choice" href={PORTAL_PATHS[portal]}>{content}</a>
            ) : (
              <button key={portal} className="portal-choice" type="button"
                disabled={loading || pending} onClick={() => choosePortal(portal)}>
                {content}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
