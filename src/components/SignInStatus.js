import { useState } from 'react';
import { signInWithGoogle } from '../lib/auth.js';
import '../styles/redesign-hero.css';
import '../styles/profile.css';

const primaryButton = 'redesign-button redesign-button--gold';

export function SignInStatus({ title, children }) {
  return (
    <section className="profile-page redesign-page portal-page">
      <div className="profile-page-header profile-page-status portal-panel">
        <div className="portal-status">
          <h1 className="portal-status-title">{title}</h1>
          {children}
        </div>
      </div>
    </section>
  );
}

export function StudentAccessStatus({ requiresCornell }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  async function chooseAccount() {
    setPending(true);
    setError(null);
    try {
      // The OAuth callback replaces the session. Signing out here would
      // redirect someone already viewing the student profile away mid-flow.
      await signInWithGoogle('student', { chooseAccount: true });
    } catch (err) {
      setError(err.message);
      setPending(false);
    }
  }

  return (
    <SignInStatus title={requiresCornell ? 'Cornell account required' : 'No student record found'}>
      {requiresCornell ? (
        <p role="status">Use your Cornell NetID Google account to access the student portal.</p>
      ) : (
        <p role="status">You’re signed in. Attend a URMC event to get access to the student portal.</p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="portal-status-actions">
        {!requiresCornell && <a className={primaryButton} href="/events">See upcoming events</a>}
        <button type="button" className={requiresCornell ? primaryButton : 'portal-text-button'}
          disabled={pending} onClick={chooseAccount}>
          {requiresCornell ? 'Choose a Cornell account' : 'Try another Google account'}
        </button>
      </div>
      {!requiresCornell && <p>Already attended an event? <a href="mailto:urmc@cornell.edu">Contact URMC</a></p>}
      <a href="/portal">Back to Member Portal</a>
    </SignInStatus>
  );
}
