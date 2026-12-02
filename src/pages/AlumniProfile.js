import { useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext.js';
import '../styles/profile.css';

export default function AlumniProfile() {
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && !user) window.location.replace('/portal');
  }, [loading, user]);

  return (
    <section className="profile-page redesign-page">
      <div className="profile-page-header profile-page-status" aria-live="polite">
        <h1 className="profile-page-name">Alumni Portal</h1>
        <p className="profile-page-hello">
          {loading || !user ? 'Checking sign-in…' : 'You’re signed in. Alumni profiles are coming soon.'}
        </p>
      </div>
    </section>
  );
}
