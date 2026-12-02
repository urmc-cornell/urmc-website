import { supabase } from './supabaseClient.js';
import { signInWithGoogle, signOut, completeGoogleSignIn, getSignInPortal, linkStudentMember } from './auth.js';

jest.mock('./supabaseClient.js', () => ({ supabase: {
  auth: { signInWithOAuth: jest.fn(), signOut: jest.fn(), exchangeCodeForSession: jest.fn(), getUser: jest.fn() },
  rpc: jest.fn(),
} }));
beforeEach(() => {
  jest.clearAllMocks();
  sessionStorage.clear();
});

test('starts Google login with the current origin callback', async () => {
  supabase.auth.signInWithOAuth.mockResolvedValue({ error: null });
  await signInWithGoogle();
  expect(supabase.auth.signInWithOAuth).toHaveBeenCalledWith({ provider: 'google', options: { redirectTo: `${window.location.origin}/auth/callback` } });
});
test('deduplicates the exchange and restores the selected portal', async () => {
  supabase.auth.signInWithOAuth.mockResolvedValue({ error: null });
  await signInWithGoogle('alumni');
  supabase.auth.exchangeCodeForSession.mockResolvedValue({ data: { session: { user: { id: 'user' } } }, error: null });
  const first = completeGoogleSignIn('?code=once');
  expect(completeGoogleSignIn('?code=once')).toBe(first);
  await expect(first).resolves.toEqual({ portal: 'alumni' });
  expect(supabase.auth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  expect(supabase.rpc).not.toHaveBeenCalled();
  expect(getSignInPortal()).toBe('student');
});

test('callbacks without a stored portal default to student', async () => {
  supabase.auth.exchangeCodeForSession.mockResolvedValue({ data: { session: {} }, error: null });
  await expect(completeGoogleSignIn('?code=legacy')).resolves.toEqual({ portal: 'student' });
});

test('unmatched students are distinct from linking errors', async () => {
  supabase.rpc.mockResolvedValue({ data: null, error: null });
  supabase.auth.getUser.mockResolvedValue({ data: { user: {
    email: 'ar123@cornell.edu', email_confirmed_at: '2026-12-01',
    identities: [{ provider: 'google', identity_data: { email: 'ar123@cornell.edu', email_verified: true } }],
  } }, error: null });
  await expect(linkStudentMember()).resolves.toEqual({ memberId: null, requiresCornell: false });
  expect(supabase.rpc).toHaveBeenCalledWith('link_my_member');
  supabase.rpc.mockResolvedValue({ data: null, error: new Error('permission denied') });
  await expect(linkStudentMember()).rejects.toThrow('could not be linked');
});

test('rejects invalid callbacks and never links after a failed exchange', async () => {
  await expect(completeGoogleSignIn('')).rejects.toThrow('No sign-in code');
  await expect(completeGoogleSignIn('?error=access_denied&code=ignored')).rejects.toThrow('cancelled');
  expect(supabase.auth.exchangeCodeForSession).not.toHaveBeenCalled();
  supabase.auth.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: new Error('Expired code') });
  await expect(completeGoogleSignIn('?code=expired')).rejects.toThrow('Expired code');
  expect(supabase.rpc).not.toHaveBeenCalled();
});
test('surfaces sign-in and sign-out failures', async () => {
  supabase.auth.signInWithOAuth.mockResolvedValue({ error: new Error('Provider unavailable') });
  await expect(signInWithGoogle()).rejects.toThrow('Provider unavailable');
  supabase.auth.signOut.mockResolvedValue({ error: new Error('Sign-out failed') });
  await expect(signOut()).rejects.toThrow('Sign-out failed');
});

test('an unverified Cornell identity does not get the event guidance', async () => {
  supabase.rpc.mockResolvedValue({ data: null, error: null });
  supabase.auth.getUser.mockResolvedValue({ data: { user: {
    email: 'ar123@cornell.edu', email_confirmed_at: '2026-12-01',
    identities: [{ provider: 'google', identity_data: { email: 'ar123@cornell.edu', email_verified: false } }],
  } }, error: null });
  await expect(linkStudentMember()).resolves.toEqual({ memberId: null, requiresCornell: true });
});
