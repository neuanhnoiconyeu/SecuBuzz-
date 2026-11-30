import { fireEvent, render, screen } from '@testing-library/react';
import ForgotPasswordPage from '../forgot-password/page';
import ResetPasswordPage from '../reset-password/page';

const request = jest.fn();
const reset = jest.fn();

jest.mock('@/auth/passwordResetApi', () => ({
  PasswordResetApi: class { request = request; reset = reset; },
  PasswordResetError: class PasswordResetError extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code; } },
}));

beforeEach(() => { request.mockReset(); reset.mockReset(); window.history.replaceState({}, '', '/'); });

test('forgot-password shows the generic confirmation and never an account status', async () => {
  request.mockResolvedValue(undefined);
  render(<ForgotPasswordPage />);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@example.test' } });
  fireEvent.click(screen.getByRole('button', { name: /send reset link/i }));
  expect(await screen.findByText(/If an account exists for this email address/i)).toBeTruthy();
  expect(request).toHaveBeenCalledWith('user@example.test');
  expect(screen.queryByText(/no account|not found|does not exist/i)).toBeNull();
});

test('reset-password validates the 8-character minimum and mismatch, then confirms success', async () => {
  window.history.replaceState({}, '', `/reset-password?token=${'B'.repeat(43)}`);
  reset.mockResolvedValue(undefined);
  render(<ResetPasswordPage />);
  const password = await screen.findByLabelText('New password');
  const confirm = screen.getByLabelText('Confirm new password');

  fireEvent.change(password, { target: { value: 'abcdefg' } });
  fireEvent.change(confirm, { target: { value: 'abcdefg' } });
  fireEvent.click(screen.getByRole('button', { name: /reset password/i }));
  expect(await screen.findByText(/at least 8 characters/i)).toBeTruthy();
  expect(reset).not.toHaveBeenCalled();

  fireEvent.change(password, { target: { value: 'abcdefgh' } });
  fireEvent.change(confirm, { target: { value: 'abcdefgi' } });
  fireEvent.click(screen.getByRole('button', { name: /reset password/i }));
  expect(await screen.findByText(/Passwords do not match/i)).toBeTruthy();

  fireEvent.change(confirm, { target: { value: 'abcdefgh' } });
  fireEvent.click(screen.getByRole('button', { name: /reset password/i }));
  expect(await screen.findByText(/Your password has been reset/i)).toBeTruthy();
  expect(reset).toHaveBeenCalledWith('B'.repeat(43), 'abcdefgh');
});

test('reset-password rejects a missing or malformed token', async () => {
  window.history.replaceState({}, '', '/reset-password');
  render(<ResetPasswordPage />);
  expect(await screen.findByText(/invalid or has expired/i)).toBeTruthy();
  expect(reset).not.toHaveBeenCalled();
});
