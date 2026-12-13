import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  CalendarDays,
  ChevronDown,
  LogOut,
  Menu,
  ShieldCheck,
  Ticket,
  User,
  X,
} from 'lucide-react';
import { fetchMyBookings } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useDismissible } from '../hooks/useDismissible';
import type { BookingItem } from '../types';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [upcomingAlerts, setUpcomingAlerts] = useState<BookingItem[]>([]);

  const profileRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const mobileHeaderRef = useRef<HTMLElement>(null);

  const closeProfileMenu = useCallback(() => setProfileMenuOpen(false), []);
  const closeNotifications = useCallback(() => setNotificationsOpen(false), []);
  const closeMobileMenu = useCallback(() => setMobileMenuOpen(false), []);

  useDismissible(profileRef, profileMenuOpen, closeProfileMenu);
  useDismissible(notifRef, notificationsOpen, closeNotifications);
  useDismissible(mobileHeaderRef, mobileMenuOpen, closeMobileMenu);

  useEffect(() => {
    setMobileMenuOpen(false);
    setProfileMenuOpen(false);
    setNotificationsOpen(false);
    if (location.hash) {
      const targetId = location.hash.slice(1);
      requestAnimationFrame(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' });
      });
    } else {
      window.scrollTo(0, 0);
    }
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (!user || user.role === 'admin') {
      setUpcomingAlerts([]);
      return;
    }
    let active = true;
    fetchMyBookings()
      .then((items) => {
        if (!active) return;
        const now = new Date();
        const upcoming = items.filter(
          (b) => b.status === 'confirmed' && new Date(b.event.dateTime) > now
        );
        setUpcomingAlerts(upcoming.slice(0, 4));
      })
      .catch(() => {
        if (active) setUpcomingAlerts([]);
      });
    return () => {
      active = false;
    };
  }, [user, location.pathname]);

  async function handleLogout() {
    setProfileMenuOpen(false);
    setNotificationsOpen(false);
    setMobileMenuOpen(false);
    const pending = logout();
    navigate('/', { replace: true });
    await pending;
  }

  // Admin SaaS Workspace renders its own collapsible sidebar and admin top bar
  if (user?.role === 'admin' && location.pathname.startsWith('/admin')) {
    return null;
  }

  if (!user) {
    return (
      <header
        ref={mobileHeaderRef}
        className="sticky top-0 z-50 border-b border-white/10 bg-[#0d0e24]/95 text-white backdrop-blur-md"
      >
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
    `inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
      location.pathname === path
        ? 'bg-indigo-50 text-indigo-700'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2.5 text-lg font-extrabold text-slate-900">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/20">
              <Ticket className="h-5 w-5" />
            </span>
            <span>EventPass</span>
          </Link>

          <nav className="hidden items-center gap-1.5 md:flex" aria-label="Main navigation">
            <Link
              to={user.role === 'admin' ? '/events' : '/dashboard'}
              className={navLinkClass(user.role === 'admin' ? '/events' : '/dashboard')}
            >
              <CalendarDays className="h-4 w-4" />
              Explore Events
            </Link>
            <Link to="/bookings" className={navLinkClass('/bookings')}>
              <Ticket className="h-4 w-4" />
              My Bookings
            </Link>
            {user.role === 'admin' && (
              <Link to="/admin" className={navLinkClass('/admin')}>
                <ShieldCheck className="h-4 w-4" />
                Admin Dashboard
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Upcoming Reservations Bell */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => {
                setNotificationsOpen((v) => !v);
                setProfileMenuOpen(false);
              }}
              className="relative rounded-xl border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <Bell className="h-4 w-4" />
              {upcomingAlerts.length > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
                  {upcomingAlerts.length}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
                <p className="px-2 pb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                  Upcoming Tickets
                </p>
                {upcomingAlerts.length === 0 ? (
                  <p className="px-2 py-3 text-xs text-slate-500">
                    No upcoming confirmed reservations yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {upcomingAlerts.map((b) => (
                      <li key={b.id} className="px-2 py-2">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {b.event.name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {b.tickets} {b.tickets === 1 ? 'ticket' : 'tickets'} •{' '}
                          {new Date(b.event.dateTime).toLocaleDateString()}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Profile Avatar Dropdown */}
          <div className="relative" ref={profileRef}>
            <button
              type="button"
              aria-label="Account menu"
              aria-expanded={profileMenuOpen}
              onClick={() => {
                setProfileMenuOpen((v) => !v);
                setNotificationsOpen(false);
              }}
              className="inline-flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white py-1.5 pr-2.5 pl-1.5 text-left transition-colors hover:bg-slate-50"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white">
                {getInitials(user.name)}
              </span>
              <span className="hidden text-sm font-semibold text-slate-800 sm:block">
                {user.name}
              </span>
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </button>

            {profileMenuOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                <div className="border-b border-slate-100 px-3 py-2.5">
                  <p className="truncate text-sm font-bold text-slate-900">{user.name}</p>
                  <p className="truncate text-xs text-slate-500">{user.email}</p>
                </div>

                <div className="py-1.5">
                  <Link
                    to="/profile"
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <User className="h-4 w-4 text-slate-500" />
                    My Profile
                  </Link>
                  <Link
                    to="/bookings"
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Ticket className="h-4 w-4 text-slate-500" />
                    My Bookings
                  </Link>
                  {user.role === 'admin' && (
                    <Link
                      to="/admin"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
                    >
                      <ShieldCheck className="h-4 w-4 text-indigo-600" />
                      Admin Dashboard
                    </Link>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-1.5">
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-semibold text-rose-600 hover:bg-rose-50"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Nav Strip */}
      <nav
        aria-label="Mobile navigation"
        className="flex items-center gap-2 overflow-x-auto border-t border-slate-100 px-4 py-2 md:hidden"
      >
        <Link
          to={user.role === 'admin' ? '/events' : '/dashboard'}
          className={navLinkClass(user.role === 'admin' ? '/events' : '/dashboard')}
        >
          Explore Events
        </Link>
        <Link to="/bookings" className={navLinkClass('/bookings')}>
          My Bookings
        </Link>
        <Link to="/profile" className={navLinkClass('/profile')}>
          Profile
        </Link>
        {user.role === 'admin' && (
          <Link to="/admin" className={navLinkClass('/admin')}>
            Admin
          </Link>
        )}
      </nav>
    </header>
  );
}
