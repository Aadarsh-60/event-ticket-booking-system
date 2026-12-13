import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { LoginPage } from '../src/pages/LoginPage';
import { RegisterPage } from '../src/pages/RegisterPage';
import { AuthContext, type AuthContextValue } from '../src/context/AuthContext';

function renderWithAuth(
  ui: React.ReactElement,
  overrides: Partial<AuthContextValue> = {},
  initialEntry = '/'
) {
  const value: AuthContextValue = {
    user: null,
    token: null,
    isLoading: false,
    login: vi.fn().mockResolvedValue(undefined),
    register: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn(),
    ...overrides,
  };
  return {
    ...render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <AuthContext.Provider value={value}>{ui}</AuthContext.Provider>
      </MemoryRouter>
    ),
    value,
  };
}

describe('Auth Pages', () => {
  it('renders LoginPage with local WebP photography, hero highlights, demo buttons, and submits credentials', async () => {
    const user = userEvent.setup();
    const loginMock = vi.fn().mockRejectedValueOnce(new Error('Invalid email or password'));
    renderWithAuth(<LoginPage />, { login: loginMock }, '/login?event=evt-99');

    // Photography background & editorial framing
    const bgImg = screen.getByTestId('auth-bg-image');
    expect(bgImg).toHaveAttribute('src', '/images/auth-login-bg.webp');
    expect(screen.getByRole('heading', { name: /your next unforgettable experience awaits/i })).toBeInTheDocument();
    expect(screen.getByText(/live events/i)).toBeInTheDocument();
    expect(screen.getByText(/instant booking/i)).toBeInTheDocument();
    expect(screen.getByText(/secure & trusted/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/');
    expect(screen.getByText(/sign in to complete your ticket reservation/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /create account/i })).toHaveAttribute('href', '/register?event=evt-99');

    // Password visibility toggle & login error handling
    const passwordInput = screen.getByLabelText(/password/i);
    expect(passwordInput).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: /show secret characters/i }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(passwordInput, 'wrongpass');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(loginMock).toHaveBeenCalledWith('alice@example.com', 'wrongpass');
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password');
    });

    // Demo autofill buttons still populate credentials
    await user.click(screen.getByRole('button', { name: /^attendee$/i }));
    expect(screen.getByLabelText(/email/i)).toHaveValue('demo@eventbooking.local');
    await user.click(screen.getByRole('button', { name: /^admin$/i }));
    expect(screen.getByLabelText(/email/i)).toHaveValue('admin@eventbooking.local');
  });

  it('keeps embedded LoginPage compact without standalone photography backdrop', () => {
    renderWithAuth(<LoginPage embedded />);
    expect(screen.queryByTestId('auth-bg-image')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
  });

  it('renders RegisterPage with local WebP photography, validates password confirmation, and submits valid registrations', async () => {
    const user = userEvent.setup();
    const registerMock = vi.fn().mockResolvedValue(undefined);
    renderWithAuth(<RegisterPage />, { register: registerMock }, '/register');

    const bgImg = screen.getByTestId('auth-bg-image');
    expect(bgImg).toHaveAttribute('src', '/images/auth-register-bg.webp');
    expect(screen.getByRole('heading', { name: /great experiences start here/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/');

    await user.type(screen.getByLabelText(/full name/i), 'Alice Johnson');
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/^password/i), 'Password123!');
    await user.type(screen.getByLabelText(/confirm password/i), 'Mismatch123!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(registerMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/passwords do not match/i);

    const confirmInput = screen.getByLabelText(/confirm password/i);
    await user.clear(confirmInput);
    await user.type(confirmInput, 'Password123!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(registerMock).toHaveBeenCalledWith('Alice Johnson', 'alice@example.com', 'Password123!');
  });
});
