import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CalendarDays, LogOut, Menu, ShieldCheck, Ticket, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
    if (location.hash) {
      const targetId = location.hash.slice(1);
      requestAnimationFrame(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' });
      });
    } else {
      window.scrollTo(0, 0);
    }
  }, [location.pathname, location.hash]);

  if (!user) {
    return (
      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#0d0e24]/95 text-white backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-white">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md shadow-indigo-600/30">
              <Ticket className="h-5 w-5" />
            </span>
            <span>EventPass</span>
          </Link>

          <button
            type="button"
            className="inline-flex items-center justify-center rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white md:hidden"
            aria-label={mobileMenuOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>

          <nav
            aria-label="Main navigation"
            className={`${
              mobileMenuOpen
                ? 'absolute top-full right-0 left-0 flex flex-col gap-2 border-b border-white/10 bg-[#0d0e24] px-4 py-4 shadow-xl'
                : 'hidden'
            } md:static md:flex md:flex-row md:items-center md:gap-7 md:border-0 md:bg-transparent md:p-0 md:shadow-none`}
          >
            <Link
              to="/"
              className="rounded-lg px-2 py-1.5 text-sm font-medium text-slate-200 transition-colors hover:text-white"
            >
              Home
            </Link>
            <Link
              to="/#events"
              className="rounded-lg px-2 py-1.5 text-sm font-medium text-slate-200 transition-colors hover:text-white"
            >
              Events
            </Link>
            <Link
              to="/#about"
              className="rounded-lg px-2 py-1.5 text-sm font-medium text-slate-200 transition-colors hover:text-white"
            >
              About
            </Link>
            <Link
              to="/#contact"
              className="rounded-lg px-2 py-1.5 text-sm font-medium text-slate-200 transition-colors hover:text-white"
            >
              Contact
            </Link>

            <div className="mt-2 flex flex-col gap-2 border-t border-white/10 pt-3 md:mt-0 md:ml-2 md:flex-row md:items-center md:gap-3 md:border-t-0 md:pt-0">
              <Link
                to="/login"
                className="rounded-xl px-3.5 py-2 text-center text-sm font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="rounded-xl bg-indigo-600 px-4 py-2 text-center text-sm font-semibold text-white shadow-sm shadow-indigo-600/30 transition-colors hover:bg-indigo-500"
              >
                Register
              </Link>
            </div>
          </nav>
        </div>
      </header>
    );
  }

  const navLinkClass = (path: string) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      location.pathname === path
        ? 'bg-indigo-50 text-indigo-700'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Ticket className="h-5 w-5" />
            </span>
            <span>EventPass</span>
          </Link>

          <nav className="flex items-center gap-1" aria-label="Main navigation">
            <Link to="/" className={navLinkClass('/')}>
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4" />
                Events
              </span>
            </Link>
            <Link to="/bookings" className={navLinkClass('/bookings')}>
              My Bookings
            </Link>
            {user.role === 'admin' && (
              <Link to="/admin" className={navLinkClass('/admin')}>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4" />
                  Admin Panel
                </span>
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="text-sm font-semibold text-slate-800">{user.name}</p>
            <p className="text-xs text-slate-500">
              {user.role === 'admin' ? 'Administrator' : 'Attendee'}
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
