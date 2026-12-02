import { fireEvent, render, screen } from '@testing-library/react';
import { useAuth } from '../contexts/AuthContext.js';
import MemberPortal from './MemberPortal.js';

jest.mock('../contexts/AuthContext.js', () => ({ useAuth: jest.fn() }));
jest.mock('../lib/supabaseClient.js', () => ({ supabase: {} }));

test.each([['student', 'I’m a student'], ['alumni', 'I’m an alum']])(
  'signed-out %s choice starts Google sign-in',
  (portal, label) => {
    const signInWithGoogle = jest.fn().mockResolvedValue();
    useAuth.mockReturnValue({ signInWithGoogle });
    render(<MemberPortal />);
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(signInWithGoogle).toHaveBeenCalledWith(portal);
  },
);

test('signed-in choices open their profile routes', () => {
  useAuth.mockReturnValue({ user: { id: 'signed-in-user' } });
  render(<MemberPortal />);
  expect(screen.getByRole('link', { name: 'I’m a student' }).getAttribute('href')).toBe('/profile');
  expect(screen.getByRole('link', { name: 'I’m an alum' }).getAttribute('href')).toBe('/alumni/profile');
});
