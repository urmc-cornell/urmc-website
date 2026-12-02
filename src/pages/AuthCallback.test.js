import { StrictMode } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AuthCallback from './AuthCallback.js';
import { supabase } from '../lib/supabaseClient.js';
jest.mock('../lib/supabaseClient.js', () => ({ supabase: {
  auth: { exchangeCodeForSession: jest.fn(), getUser: jest.fn(), signInWithOAuth: jest.fn(), signOut: jest.fn() }, rpc: jest.fn(),
} }));
beforeEach(() => {
  sessionStorage.clear();
  jest.clearAllMocks();
});

test('Strict Mode exchanges once and renders the unmatched-account state', async () => {
  window.history.replaceState(null, '', '/auth/callback?code=strict-test');
  supabase.auth.exchangeCodeForSession.mockResolvedValue({ data: { session: {} }, error: null });
  supabase.rpc.mockResolvedValue({ data: null, error: null });
  supabase.auth.getUser.mockResolvedValue({ data: { user: {
    email: 'ar123@cornell.edu', email_confirmed_at: '2026-12-01',
    identities: [{ provider: 'google', identity_data: { email: 'ar123@cornell.edu', email_verified: true } }],
  } }, error: null });
  render(<StrictMode><AuthCallback /></StrictMode>);
  expect(screen.getByRole('status').textContent).toMatch(/finish signing you in/);
  await screen.findByRole('heading', { name: 'No student record found' });
  expect(screen.getByRole('link', { name: 'See upcoming events' }).getAttribute('href')).toBe('/events');
  expect(supabase.auth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  expect(supabase.rpc).toHaveBeenCalledTimes(1);
  expect(window.location.search).toBe('');
});

test('alumni callbacks go to the alumni profile without student matching', async () => {
  window.history.replaceState(null, '', '/auth/callback?code=alumni-test');
  const location = window.location;
  const replace = jest.fn();
  const descriptor = Object.getOwnPropertyDescriptor(window, 'location');
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { search: location.search, pathname: location.pathname, replace },
  });
  try {
    sessionStorage.setItem('urmc-sign-in-portal', 'alumni');
    supabase.auth.exchangeCodeForSession.mockResolvedValue({ data: { session: {} }, error: null });
    render(<AuthCallback />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/alumni/profile'));
    expect(supabase.rpc).not.toHaveBeenCalled();
  } finally {
    Object.defineProperty(window, 'location', descriptor);
  }
});

test('retry uses the same portal after Google cancels sign-in', async () => {
  sessionStorage.setItem('urmc-sign-in-portal', 'alumni');
  window.history.replaceState(null, '', '/auth/callback?error=access_denied');
  supabase.auth.signOut.mockResolvedValue({ error: null });
  supabase.auth.signInWithOAuth.mockResolvedValue({ error: null });
  render(<AuthCallback />);
  expect((await screen.findByRole('alert')).textContent).toMatch(/could not be completed/);
  fireEvent.click(screen.getByRole('button', { name: 'Try Google sign-in again' }));
  await waitFor(() => expect(supabase.auth.signInWithOAuth).toHaveBeenCalledTimes(1));
  expect(sessionStorage.getItem('urmc-sign-in-portal')).toBe('alumni');
});

test('personal accounts get an account chooser instead of event guidance', async () => {
  window.history.replaceState(null, '', '/auth/callback?code=personal-test');
  supabase.auth.exchangeCodeForSession.mockResolvedValue({ data: { session: {} }, error: null });
  supabase.rpc.mockResolvedValue({ data: null, error: null });
  supabase.auth.getUser.mockResolvedValue({ data: { user: { email: 'example@gmail.com' } }, error: null });
  supabase.auth.signOut.mockResolvedValue({ error: null });
  supabase.auth.signInWithOAuth.mockResolvedValue({ error: null });
  render(<AuthCallback />);
  await screen.findByRole('heading', { name: 'Cornell account required' });
  expect(screen.queryByRole('link', { name: 'See upcoming events' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Choose a Cornell account' }));
  await waitFor(() => expect(supabase.auth.signInWithOAuth).toHaveBeenCalledWith({
    provider: 'google',
    options: { redirectTo: `${window.location.origin}/auth/callback`, queryParams: { prompt: 'select_account' } },
  }));
});
