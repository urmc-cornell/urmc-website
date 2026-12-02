import { useEffect, useState } from 'react';
import { SignInStatus } from '../components/SignInStatus.js';
import { useAuth } from '../contexts/AuthContext.js';
import { loadMyAlumniProfile, requestCornellClaim, startMyAlumniProfile } from '../lib/alumniAccount.js';

const primary = 'redesign-button redesign-button--gold';

function AlumniAccount({ account }) {
  const [profileId, setProfileId] = useState(account?.profileId);
  const [showClaim, setShowClaim] = useState(false);
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  async function startFresh() {
    setPending(true);
    setError(null);
    try {
      const result = await startMyAlumniProfile();
      setProfileId(result.profileId);
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }

  async function sendClaim(event) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get('email');
    setPending(true);
    setError(null);
    try {
      await requestCornellClaim(email);
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }

  if (profileId) {
    return (
      <SignInStatus title="Alumni Portal">
        <p>Your alumni account is ready. Profile editing is coming soon.</p>
        <a href="/portal">Back to Member Portal</a>
      </SignInStatus>
    );
  }

  return (
    <SignInStatus title="Set up your alumni account">
      {error && <p role="alert">{error}</p>}
      {sent ? (
        <p role="status">If there’s a URMC record available to claim, we’ll send a link to your Cornell inbox. Open it while signed in with this Google account.</p>
      ) : showClaim ? (
        <form className="portal-status-actions" onSubmit={sendClaim}>
          <label htmlFor="cornell-email">Cornell NetID email</label>
          <input id="cornell-email" className="portal-email" name="email" type="email" autoComplete="email"
            placeholder="netid@cornell.edu" pattern="[a-zA-Z]{2,3}[0-9]+@[cC][oO][rR][nN][eE][lL][lL][.][eE][dD][uU]" required />
          <button className={primary} type="submit" disabled={pending}>Send claim link</button>
        </form>
      ) : (
        <p>Link your Cornell record if you can still access your Cornell inbox.</p>
      )}
      <div className="portal-status-actions">
        {!showClaim && <button className={primary} type="button" onClick={() => setShowClaim(true)} disabled={pending}>Find my URMC profile</button>}
        <button className="portal-text-button" type="button" onClick={startFresh} disabled={pending}>Start fresh</button>
      </div>
      <a href="/portal">Back to Member Portal</a>
    </SignInStatus>
  );
}

export default function AlumniProfile() {
  const { user, loading } = useAuth();
  const [result, setResult] = useState(null);
  const userId = user?.id;

  useEffect(() => {
    if (!loading && !userId) window.location.replace('/portal');
  }, [loading, userId]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    loadMyAlumniProfile()
      .then(account => { if (active) setResult({ userId, account }); })
      .catch(error => { if (active) setResult({ userId, error: error.message }); });
    return () => { active = false; };
  }, [userId]);

  if (loading || !userId || result?.userId !== userId) {
    return <SignInStatus title="Alumni Portal"><p role="status">Loading your alumni account…</p></SignInStatus>;
  }
  if (result.error) {
    return (
      <SignInStatus title="Couldn’t load your alumni account">
        <p role="alert">{result.error}</p>
        <a href="/portal">Back to Member Portal</a>
      </SignInStatus>
    );
  }
  return <AlumniAccount key={userId} account={result.account} />;
}
