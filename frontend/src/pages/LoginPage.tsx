import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  Info,
  Mail,
  ShieldCheck,
  Ticket,
  User,
} from 'lucide-react';
import {
  AuthPasswordField,
  AuthSplitLayout,
  type AuthHighlight,
} from '../components/AuthSplitLayout';
import { useAuth } from '../context/AuthContext';
import { getSafeRedirectPath } from '../utils/navigation';

const LOGIN_HIGHLIGHTS: AuthHighlight[] = [
  { label: 'Live Events', icon: CalendarDays },
  { label: 'Instant Booking', icon: Ticket },
  { label: 'Secure & Trusted', icon: ShieldCheck },
];

export function LoginPage({ embedded = false }: { embedded?: boolean }) {
  const { login, isLoading } = useAuth();
  const navigate = useNavigate();
  const { search, state } = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showPasswordHelp, setShowPasswordHelp] = useState(false);

  const hasPendingEvent = new URLSearchParams(search).has('event');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const signedInUser = await login(email.trim(), password);
      const stateFrom = (state as { from?: { pathname?: string; search?: string } } | null)?.from;
      const destination = getSafeRedirectPath(
        search,
        signedInUser ? signedInUser.role : undefined,
        stateFrom
      );
      navigate(destination, { replace: true });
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
    <div className="w-full max-w-[440px] rounded-2xl border border-slate-200 bg-white p-7 text-slate-900 shadow-lg sm:p-8">
      <div className="mb-5 flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
          <Ticket className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="text-lg font-bold tracking-tight text-slate-900">EventPass</span>
      </div>

      <div className="mb-6">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Welcome back</h2>
        <p className="mt-1 text-sm text-slate-500">Sign in to your EventPass account</p>
      </div>

      {hasPendingEvent && !embedded && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-sm font-medium text-indigo-800">
          <Info className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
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
          <div className="relative">
            <Mail
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
            />
          </div>
        </div>

        <AuthPasswordField
          id="login-password"
          label="Password"
          value={password}
          onChange={setPassword}
          placeholder="••••••••"
          autoComplete="current-password"
          labelRightSlot={
            <button
              type="button"
              onClick={() => setShowPasswordHelp((prev) => !prev)}
              className="text-xs font-semibold text-indigo-600 transition-colors hover:text-indigo-700"
            >
              Forgot password?
            </button>
          }
        />

        {showPasswordHelp && (
          <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
            Use one of the demo accounts below for quick access, or update your password from Profile after signing in.
          </p>
        )}

        <button
          type="submit"
          disabled={isLoading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
        >
          <span>{isLoading ? 'Signing in...' : 'Sign In'}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>

      <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
        <p className="mb-2.5 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
          Explore Demo Accounts
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => fillDemoCredentials('demo@eventbooking.local', 'Demo@123456')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50"
          >
            <User className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
            <span>Attendee</span>
          </button>
          <button
            type="button"
            onClick={() => fillDemoCredentials('admin@eventbooking.local', 'Admin@123456')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
            <span>Admin</span>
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
    <AuthSplitLayout
      backgroundSrc="/images/auth-login-bg.webp"
      badgeText="EVENT TICKET BOOKING"
      headline="Your next unforgettable experience awaits."
      subtitle="Discover live concerts, conferences, sports and more. Book your tickets in seconds."
      highlights={LOGIN_HIGHLIGHTS}
      showTopBackLink
    >
      {card}
    </AuthSplitLayout>
  );
}
