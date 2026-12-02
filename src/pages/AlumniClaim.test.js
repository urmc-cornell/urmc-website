import { StrictMode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import AlumniClaim from './AlumniClaim.js';
import { useAuth } from '../contexts/AuthContext.js';
import { confirmCornellClaim } from '../lib/alumniAccount.js';

jest.mock('../contexts/AuthContext.js', () => ({ useAuth: jest.fn() }));
jest.mock('../lib/alumniAccount.js', () => ({ confirmCornellClaim: jest.fn() }));

const token = 'a'.repeat(64);
let restoreLocation;

beforeEach(() => {
  jest.clearAllMocks();
  window.history.replaceState(null, '', `/alumni/claim#token=${token}`);
  const descriptor = Object.getOwnPropertyDescriptor(window, 'location');
  const { hash, pathname } = window.location;
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { hash, pathname, replace: jest.fn() },
  });
  restoreLocation = () => Object.defineProperty(window, 'location', descriptor);
});

afterEach(() => restoreLocation());

test('opening the email link claims once and redirects in Strict Mode', async () => {
  useAuth.mockReturnValue({ user: { id: 'requester' }, loading: false });
  confirmCornellClaim.mockResolvedValue({ profileId: 'profile' });
  render(<StrictMode><AlumniClaim /></StrictMode>);

  expect(screen.getByRole('status').textContent).toMatch(/Linking your Cornell record/);
  await waitFor(() => expect(window.location.replace).toHaveBeenCalledWith('/alumni/profile'));
  expect(confirmCornellClaim).toHaveBeenCalledWith(token);
  expect(confirmCornellClaim).toHaveBeenCalledTimes(1);
});

test('an open claim link waits for sign-in before claiming', async () => {
  useAuth.mockReturnValue({ user: null, loading: false });
  confirmCornellClaim.mockResolvedValue({ profileId: 'profile' });
  const { rerender } = render(<AlumniClaim />);
  expect(screen.getByRole('link', { name: /Open the Member Portal/ })).toBeTruthy();
  expect(confirmCornellClaim).not.toHaveBeenCalled();

  useAuth.mockReturnValue({ user: { id: 'requester' }, loading: false });
  rerender(<AlumniClaim />);
  await waitFor(() => expect(window.location.replace).toHaveBeenCalledWith('/alumni/profile'));
});

test('a failed automatic claim shows the explanation without redirecting', async () => {
  useAuth.mockReturnValue({ user: { id: 'wrong-account' }, loading: false });
  confirmCornellClaim.mockRejectedValue(new Error('Open this link with the account that requested it.'));
  render(<AlumniClaim />);

  expect((await screen.findByRole('alert')).textContent).toMatch(/account that requested it/);
  expect(window.location.replace).not.toHaveBeenCalled();
});
