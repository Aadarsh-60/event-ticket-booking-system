import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Info, Ticket } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LoginPage({ embedded = false }: { embedded?: boolean }) {
  const { login, isLoading } = useAuth();
  const navigate = useNavigate();
  const { search } = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showPasswordHelp, setShowPasswordHelp] = useState(false);

  const hasPendingEvent = new URLSearchParams(search).has('event');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await login(email, password);
      navigate(`/${search}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    }
  }

  function fillDemoCredentials(demoEmail: string, demoPassword: string) {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
  }

  const card = (
    <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-7 text-slate-900 shadow-2xl sm:p-8">
      <div className="mb-6 flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-md shadow-indigo-600/25">
          <Ticket className="h-6 w-6" />
        </span>
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900">Welcome back</h2>
          <p className="text-sm text-slate-500">Sign in to your EventPass account</p>
        </div>
      </div>

      {hasPendingEvent && !embedded && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-sm font-medium text-indigo-800">
          <Info className="h-4 w-4 shrink-0 text-indigo-600" />
          <span>Sign in to complete your ticket reservation.</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="login-email" className="mb-1.5 block text-sm font-medium text-slate-700">
            Email Address
          </label>
          <input
            id="login-email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
              Password
            </label>
            <button
              type="button"
              onClick={() => setShowPasswordHelp((prev) => !prev)}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Forgot password?
            </button>
          </div>
          <input
            id="login-password"
            type="password"
            required
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        {showPasswordHelp && (
          <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
            Need quick access? Use one of the demo accounts below or reach out via the Contact Us section.
          </p>
        )}

        <button
          type="submit"
          disabled={isLoading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-600/25 transition-colors hover:bg-indigo-700 disabled:opacity-60"
        >
          {isLoading ? 'Signing in...' : 'Sign In'}
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>

      <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
          Explore Demo
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => fillDemoCredentials('demo@eventbooking.local', 'Demo@123456')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
          >
            Attendee
          </button>
          <button
            type="button"
            onClick={() => fillDemoCredentials('admin@eventbooking.local', 'Admin@123456')}
            className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100"
          >
            Admin
          </button>
        </div>
      </div>

      <p className="mt-5 text-center text-sm text-slate-600">
        New here?{' '}
        <Link to={`/register${search}`} className="font-semibold text-indigo-600 hover:text-indigo-700">
          Create account
        </Link>
      </p>
    </div>
  );

  if (embedded) {
    return card;
  }

  return (
    <div className="flex min-h-[calc(100vh-65px)] flex-col items-center justify-center bg-gradient-to-br from-[#0c0d22] via-[#17163b] to-[#11132e] px-4 py-12">
      <div className="mb-5 w-full max-w-md">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-200 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to EventPass
        </Link>
      </div>
      {card}
    </div>
  );
}
