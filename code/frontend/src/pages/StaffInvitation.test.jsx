// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { StaffManagement } from './Dashboard.jsx';
import SetPassword from './SetPassword.jsx';

vi.mock('../api/client.js', () => ({
  apiFetch: vi.fn(),
}));

import { apiFetch } from '../api/client.js';

afterEach(() => {
  cleanup();
});

describe('StaffManagement (Register Staff & Roster Invitation Flow)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('has no password input, shows "Invitation sent to <address>" when email_sent is true, and never shows a temp-password box', async () => {
    apiFetch.mockImplementation(async (path, opts) => {
      if (path === '/employees' && (!opts?.method || opts.method === 'GET')) {
        return {
          employees: [
            {
              id: 1,
              name: 'Active Admin',
              email: 'admin@meridian.com',
              role: 'admin',
              department: 'Administration',
              role_title: 'System Administrator',
              status: 'active',
              account_status: 'active',
            },
            {
              id: 2,
              name: 'Pending Crew',
              email: 'pending@meridian.com',
              role: 'ground_crew',
              department: 'Ground Operations',
              role_title: 'Apron Marshaller',
              status: 'active',
              account_status: 'invited',
            },
          ],
        };
      }
      if (path === '/employees' && opts?.method === 'POST') {
        return {
          employee: {
            id: 3,
            user_id: 30,
            user: { id: 30, name: 'Asha Rao', email: 'asha@meridian.com', role: 'ground_crew' },
            account_status: 'invited',
          },
          email_sent: true,
          emailSent: true,
          message: 'Invitation sent to asha@meridian.com',
        };
      }
      return {};
    });

    const { container } = render(
      <MemoryRouter>
        <StaffManagement token="admin-jwt" />
      </MemoryRouter>
    );

    // No password input on Register Staff form
    expect(container.querySelector('input[type="password"]')).toBeNull();

    // Wait for roster to load and verify Invited/Active states + Resend invitation only for invited
    await waitFor(() => {
      expect(screen.getByText('Pending Crew')).toBeTruthy();
    });
    expect(screen.getByText('Invited')).toBeTruthy();
    const resendButtons = screen.getAllByRole('button', { name: /resend invitation/i });
    expect(resendButtons.length).toBe(1);

    fireEvent.change(screen.getByPlaceholderText(/Robert Vance/i), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByPlaceholderText(/r\.vance@meridianops\.com/i), { target: { value: 'asha@meridian.com' } });
    fireEvent.click(screen.getByRole('button', { name: /register staff member/i }));

    await waitFor(() => {
      expect(screen.getByText('Invitation sent to asha@meridian.com')).toBeTruthy();
    });

    // Yellow temporary-password box must never exist
    expect(screen.queryByText(/temporary password/i)).toBeNull();
  });

  it('shows failure message with Resend invitation button when email_sent is false and calls resend-invite', async () => {
    apiFetch.mockImplementation(async (path, opts) => {
      if (path === '/employees' && (!opts?.method || opts.method === 'GET')) {
        return { employees: [] };
      }
      if (path === '/employees' && opts?.method === 'POST') {
        return {
          employee: {
            id: 42,
            user_id: 420,
            user: { id: 420, name: 'Ravi Verma', email: 'ravi@meridian.com', role: 'ground_crew' },
            account_status: 'invited',
          },
          email_sent: false,
          emailSent: false,
          message: 'Staff member created, but the invitation email could not be sent',
        };
      }
      if (path === '/employees/42/resend-invite' && opts?.method === 'POST') {
        return {
          ok: true,
          email_sent: true,
          emailSent: true,
          message: 'Invitation sent to ravi@meridian.com',
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <StaffManagement token="admin-jwt" />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText(/Robert Vance/i), { target: { value: 'Ravi Verma' } });
    fireEvent.change(screen.getByPlaceholderText(/r\.vance@meridianops\.com/i), { target: { value: 'ravi@meridian.com' } });
    fireEvent.click(screen.getByRole('button', { name: /register staff member/i }));

    await waitFor(() => {
      expect(screen.getByText('Staff member created, but the invitation email could not be sent')).toBeTruthy();
    });
    expect(screen.queryByText(/temporary password/i)).toBeNull();

    const resendBtn = screen.getByRole('button', { name: /resend invitation/i });
    fireEvent.click(resendBtn);

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/employees/42/resend-invite', {
        method: 'POST',
        token: 'admin-jwt',
      });
      expect(screen.getByText('Invitation sent to ravi@meridian.com')).toBeTruthy();
    });
  });
});

describe('SetPassword (/set-password page)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function renderSetPassword(initialEntry) {
    return render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/set-password" element={<SetPassword />} />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('shows invalid/expired error immediately when token is missing from URL', () => {
    renderSetPassword('/set-password');
    expect(screen.getByRole('alert').textContent).toContain('This invitation link is invalid or has expired');
    expect(screen.getByRole('button', { name: /set password/i }).disabled).toBe(true);
  });

  it('validates password length and confirmation mismatch inline', async () => {
    renderSetPassword('/set-password?token=abc123');

    expect(screen.getByText(/8 and 128 characters/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/^new password$/i), { target: { value: 'short' } });
    fireEvent.change(screen.getByLabelText(/^confirm password$/i), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: /set password/i }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/at least 8 characters/i);
    expect(apiFetch).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^new password$/i), { target: { value: 'ValidPass123!' } });
    fireEvent.change(screen.getByLabelText(/^confirm password$/i), { target: { value: 'Different123!' } });
    fireEvent.click(screen.getByRole('button', { name: /set password/i }));

    expect(screen.getByRole('alert').textContent).toMatch(/do not match/i);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('shows friendly server error when invitation link is invalid or expired', async () => {
    const err = new Error('This invitation link is invalid or has expired');
    err.status = 400;
    apiFetch.mockRejectedValueOnce(err);

    renderSetPassword('/set-password?token=expired_token');

    fireEvent.change(screen.getByLabelText(/^new password$/i), { target: { value: 'ValidPass123!' } });
    fireEvent.change(screen.getByLabelText(/^confirm password$/i), { target: { value: 'ValidPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: /set password/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('This invitation link is invalid or has expired');
    });
  });

  it('submits token and password and displays success message with link to login', async () => {
    apiFetch.mockResolvedValueOnce({
      ok: true,
      message: 'Password set successfully. You can now sign in.',
    });

    renderSetPassword('/set-password?token=valid_tok_123');

    fireEvent.change(screen.getByLabelText(/^new password$/i), { target: { value: 'ValidPass123!' } });
    fireEvent.change(screen.getByLabelText(/^confirm password$/i), { target: { value: 'ValidPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: /set password/i }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/auth/accept-invite', {
        method: 'POST',
        body: { token: 'valid_tok_123', password: 'ValidPass123!' },
      });
      expect(screen.getByRole('status').textContent).toContain('Password set successfully');
    });

    const loginLink = screen.getByRole('link', { name: /go to sign in/i });
    expect(loginLink.getAttribute('href')).toBe('/login');
  });
});
