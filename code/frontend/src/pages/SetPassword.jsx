import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageContainer from '../components/common/PageContainer.jsx';
import { apiFetch } from '../api/client.js';
import { friendlyError } from '../utils/friendlyError.js';

export default function SetPassword() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const lengthValid = password.length >= 8 && password.length <= 128;
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!token) {
      setError('This invitation link is invalid or has expired');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password.length > 128) {
      setError('Password must be at most 128 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/auth/accept-invite', {
        method: 'POST',
        body: { token, password },
      });
      setSuccess(res?.message || 'Password set successfully. You can now sign in.');
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(friendlyError(err, 'Could not set your password. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <PageContainer>
        <div className="max-w-md mx-auto py-8 sm:py-12">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
              <span className="material-symbols-outlined text-2xl">flight_takeoff</span>
            </div>
            <div>
              <div className="font-bold text-lg tracking-tight text-slate-900">Meridian Ops</div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Staff Account Activation
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 mb-2">
              Set your password
            </h1>
            <p className="text-sm text-slate-600 mb-6">
              Create a password to activate your Meridian Ops staff account.
            </p>

            {!token && !success && (
              <div
                role="alert"
                className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
              >
                This invitation link is invalid or has expired
              </div>
            )}

            {success ? (
              <div className="space-y-5">
                <div
                  role="status"
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
                >
                  {success}
                </div>
                <Link
                  to="/login"
                  className="btn-primary-aero w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold"
                >
                  <span>Go to Sign In</span>
                  <span className="material-symbols-outlined text-lg">arrow_forward</span>
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="new-password" className="block text-sm font-semibold text-slate-700 mb-1.5">
                    New password
                  </label>
                  <div className="relative">
                    <input
                      id="new-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={128}
                      required
                      disabled={!token || submitting}
                      placeholder="Enter a new password"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-100 disabled:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-700"
                    >
                      <span className="material-symbols-outlined text-xl">
                        {showPassword ? 'visibility_off' : 'visibility'}
                      </span>
                    </button>
                  </div>
                  <p className={`mt-1.5 text-xs ${password.length > 0 ? (lengthValid ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium') : 'text-slate-500'}`}>
                    Must be between 8 and 128 characters.
                  </p>
                </div>

                <div>
                  <label htmlFor="confirm-password" className="block text-sm font-semibold text-slate-700 mb-1.5">
                    Confirm password
                  </label>
                  <input
                    id="confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    required
                    disabled={!token || submitting}
                    placeholder="Re-enter your new password"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-100 disabled:text-slate-500"
                  />
                  {confirmPassword.length > 0 && (
                    <p className={`mt-1.5 text-xs font-medium ${passwordsMatch ? 'text-emerald-700' : 'text-red-700'}`}>
                      {passwordsMatch ? 'Passwords match.' : 'Passwords do not match.'}
                    </p>
                  )}
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!token || submitting}
                  className="btn-primary-aero w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-lg">lock_reset</span>
                  <span>{submitting ? 'Activating account…' : 'Set password'}</span>
                </button>
              </form>
            )}

            <div className="mt-6 pt-5 border-t border-slate-100 text-center text-xs text-slate-500">
              Already activated your account?{' '}
              <Link to="/login" className="font-semibold text-blue-600 hover:underline">
                Sign in
              </Link>
            </div>
          </div>
        </div>
      </PageContainer>
    </div>
  );
}
