import { render, screen } from '@testing-library/react';
import Navbar from './Navbar.js';
import { useAuth } from '../contexts/AuthContext.js';
jest.mock('../contexts/AuthContext.js', () => ({ useAuth: jest.fn() }));

function renderAt(path, auth) {
  window.history.replaceState(null, '', path);
  useAuth.mockReturnValue({ user: null, loading: false, signInWithGoogle: jest.fn(), signOut: jest.fn(), ...auth });
  render(<Navbar />);
}

const portalLink = () => screen.getAllByRole('link', { name: /member portal/i })[0];

test('Member Portal is gold on the home page', () => {
  renderAt('/');
  expect(portalLink().getAttribute('href')).toBe('/portal');
  expect(portalLink().className).toContain('nav-auth-btn--gold');
});

test('Member Portal is outlined on other pages, signed in or out', () => {
  renderAt('/events', { user: { id: 'u1' } });
  expect(portalLink().className).toContain('nav-auth-btn--outline');
  expect(screen.queryByRole('button', { name: /sign out/i })).toBeNull();
});

test('the portal never offers Sign In or Member Portal', () => {
  renderAt('/profile');
  expect(screen.queryByRole('button', { name: /sign in/i })).toBeNull();
  expect(screen.queryByRole('link', { name: /member portal/i })).toBeNull();
  expect(screen.getAllByRole('button', { name: /sign out/i })[0].className).toContain('nav-auth-btn--pending');
});

test.each(['/profile', '/alumni/profile'])('%s signs out on click', path => {
  const signOut = jest.fn().mockResolvedValue();
  renderAt(path, { user: { id: 'u1' }, signOut });
  screen.getAllByRole('button', { name: /sign out/i })[0].click();
  expect(signOut).toHaveBeenCalledTimes(1);
});
