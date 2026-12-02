import { useEffect, useRef, useState } from 'react';
import {
  completeGoogleSignIn, getSignInPortal, linkStudentMember,
  PORTAL_PATHS, signInWithGoogle, signOut,
} from '../lib/auth.js';
import { SignInStatus, StudentAccessStatus } from '../components/SignInStatus.js';

async function resolveDestination(search, portal) {
  const result = await completeGoogleSignIn(search, portal);
  if (result.portal === 'alumni') return { path: PORTAL_PATHS.alumni };
  const { memberId, requiresCornell } = await linkStudentMember();
  return { path: memberId ? PORTAL_PATHS.student : null, requiresCornell };
}

export default function AuthCallback() {
  const [{ search, portal }] = useState(() => ({
    search: window.location.search,
    portal: getSignInPortal(),
  }));
  const destination = useRef(null);
  const [status, setStatus] = useState({ loading: true, error: null, unmatched: false });
  useEffect(() => {
    let active = true;
    // Strict Mode replays effects. Share the exchange and student claim.
    destination.current ??= resolveDestination(search, portal);
    destination.current.then(({ path, requiresCornell }) => {
      if (!active) return;
      if (path) window.location.replace(path);
      else setStatus({ loading: false, error: null, unmatched: !requiresCornell, requiresCornell });
    }).catch(error => {
      if (active) setStatus({ loading: false, error: error.message, unmatched: false });
    });
    return () => { active = false; };
  }, [search, portal]);

  async function restart() {
    try {
      setStatus({ loading: true, error: null, unmatched: false });
      await signOut();
      await signInWithGoogle(portal);
    } catch (error) {
      setStatus({ loading: false, error: error.message, unmatched: false });
    }
  }

  if (status.requiresCornell || status.unmatched) {
    return <StudentAccessStatus requiresCornell={status.requiresCornell} />;
  }

  if (status.loading) {
    return (
      <SignInStatus title="Signing you in…">
        <p role="status">One moment while we finish signing you in with Google.</p>
      </SignInStatus>
    );
  }

  return (
    <SignInStatus title="Sign-in didn’t finish">
      <p role="alert">{status.error}</p>
      <div className="portal-status-actions">
        <button type="button" className="redesign-button redesign-button--gold" onClick={restart}>
          Try Google sign-in again
        </button>
      </div>
      <p><a href="mailto:urmc@cornell.edu">Contact URMC</a></p>
      <a href="/portal">Back to Member Portal</a>
    </SignInStatus>
  );
}
