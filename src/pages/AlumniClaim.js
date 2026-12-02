import { useEffect, useRef, useState } from 'react';
import { SignInStatus } from '../components/SignInStatus.js';
import { useAuth } from '../contexts/AuthContext.js';
import { confirmCornellClaim } from '../lib/alumniAccount.js';

export default function AlumniClaim() {
  const { user, loading } = useAuth();
  const userId = user?.id;
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token'));
  const [failure, setFailure] = useState(null);
  const attempts = useRef(new Map());

  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  useEffect(() => {
    if (!token || loading || !userId) return;

    // Share the request across Strict Mode effect replays. A claim can only be used once.
    if (!attempts.current.has(userId)) {
      attempts.current.set(userId, confirmCornellClaim(token));
    }

    let active = true;
    attempts.current.get(userId).then(() => {
      if (active) window.location.replace('/alumni/profile');
    }).catch(error => {
      if (active) setFailure({ userId, message: error.message });
    });
    return () => { active = false; };
  }, [token, loading, userId]);

  const error = failure?.userId === userId ? failure?.message : null;
  return (
    <SignInStatus title="Link your Cornell record">
      {!token ? (
        <p role="alert">This claim link is missing or invalid. Open the original link from your Cornell inbox.</p>
      ) : loading ? (
        <p role="status">Checking your sign-in…</p>
      ) : !userId ? (
        <p><a href="/portal" target="_blank" rel="noreferrer">Open the Member Portal in a new tab</a> and sign in with the Google account that requested the link. Then return to this tab.</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : (
        <p role="status">Linking your Cornell record…</p>
      )}
      <a href="/alumni/profile">Back to Alumni Portal</a>
    </SignInStatus>
  );
}
