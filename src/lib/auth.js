import { supabase } from './supabaseClient.js';

const PORTAL_KEY = 'urmc-sign-in-portal';
export const PORTAL_PATHS = { student: '/profile', alumni: '/alumni/profile' };

export function getSignInPortal() {
  return sessionStorage.getItem(PORTAL_KEY) === 'alumni' ? 'alumni' : 'student';
}

export async function signInWithGoogle(portal = 'student', { chooseAccount = false } = {}) {
  sessionStorage.setItem(PORTAL_KEY, portal);
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/auth/callback`,
      ...(chooseAccount ? { queryParams: { prompt: 'select_account' } } : {}),
    },
  });
  if (error) throw error;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

// React Strict Mode can mount the callback twice. Exchange each code only once
// per page load, including failures; restarting login supplies a new code.
const callbacks = new Map();
export function completeGoogleSignIn(search = window.location.search, portal = getSignInPortal()) {
  const params = new URLSearchParams(search);
  if (params.has('error')) {
    return Promise.reject(new Error('Google sign-in was cancelled or could not be completed. Please try again.'));
  }
  const code = params.get('code');
  if (!code) return Promise.reject(new Error('No sign-in code was received. Please start Google sign-in again.'));
  if (!callbacks.has(code)) {
    callbacks.set(code, (async () => {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) throw error;
      if (!data.session) throw new Error('No session was created. Please start Google sign-in again.');
      window.history.replaceState(null, '', window.location.pathname);
      sessionStorage.removeItem(PORTAL_KEY);
      return { portal };
    })());
  }
  return callbacks.get(code);
}

export async function linkStudentMember() {
  const { data: memberId, error } = await supabase.rpc('link_my_member');
  if (error) throw new Error('You are signed in, but your member account could not be linked. Please contact URMC.');
  if (memberId) return { memberId, requiresCornell: false };

  // The RPC is authoritative for access. An empty result alone does not tell
  // the UI whether the signed-in Google identity passed the Cornell check.
  const { data, error: authError } = await supabase.auth.getUser();
  if (authError || !data?.user) throw new Error('We couldn’t verify your Google account. Please try again.');
  const user = data.user;
  const email = user.email?.toLowerCase();
  const verifiedCornell = user.email_confirmed_at && !user.is_anonymous
    && /^[a-z]{2,3}[0-9]+@cornell[.]edu$/.test(email ?? '')
    && user.identities?.some(({ provider, identity_data: identity }) =>
      provider === 'google' && String(identity?.email_verified) === 'true'
      && identity?.email?.toLowerCase() === email);
  return { memberId: null, requiresCornell: !verifiedCornell };
}
