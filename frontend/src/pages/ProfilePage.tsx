import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, KeyRound, LogOut, Mail, Shield, Ticket, User } from 'lucide-react';
import { fetchMyBookings, updateProfileApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { BookingItem } from '../types';

export function ProfilePage() {
  const { user, updateUser, logoutAll } = useAuth();
  const navigate = useNavigate();

  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [name, setName] = useState(user?.name ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [passwordErr, setPasswordErr] = useState<string | null>(null);

  useEffect(() => {
    setName(user?.name ?? '');
  }, [user?.name]);

  useEffect(() => {
    let active = true;
    fetchMyBookings()
      .then((data) => {
        if (active) setBookings(data);
      })
      .catch(() => {
        if (active) setBookings([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const stats = useMemo(() => {
    const confirmed = bookings.filter((b) => b.status === 'confirmed');
    const cancelled = bookings.filter((b) => b.status === 'cancelled');
    const totalTickets = confirmed.reduce((sum, b) => sum + b.tickets, 0);
    const totalSpend = confirmed.reduce((sum, b) => sum + b.totalPrice, 0);
    return {
      confirmedCount: confirmed.length,
      cancelledCount: cancelled.length,
      totalTickets,
      totalSpend,
    };
  }, [bookings]);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);
    setSavingProfile(true);
    try {
      const updated = await updateProfileApi({ name: name.trim() });
      updateUser?.(updated);
      setProfileMsg('Profile information updated successfully.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Unable to update profile');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPasswordMsg(null);
    setPasswordErr(null);
    if (newPassword.length < 8) {
      setPasswordErr('New password must be at least 8 characters.');
      return;
    }
    setSavingPassword(true);
    try {
      const updated = await updateProfileApi({ currentPassword, newPassword });
      updateUser?.(updated);
      setCurrentPassword('');
      setNewPassword('');
      setPasswordMsg('Password changed successfully.');
    } catch (err) {
      setPasswordErr(err instanceof Error ? err.message : 'Unable to change password');
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleLogoutAllDevices() {
    setRevokingSessions(true);
    const pending = logoutAll?.();
    navigate('/', { replace: true });
    await pending;
  }

  if (!user) return null;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-gradient-to-r from-[#0e102d] to-[#232058] p-6 text-white shadow-lg sm:p-8">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600 text-xl font-extrabold text-white shadow-md">
            {user.name.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold capitalize">
              <Shield className="h-3 w-3" />
              {user.role}
            </span>
            <h1 className="mt-1 text-2xl font-extrabold">{user.name}</h1>
            <p className="flex items-center gap-1.5 text-sm text-indigo-200">
              <Mail className="h-3.5 w-3.5" />
              {user.email}
            </p>
          </div>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs uppercase tracking-wider text-indigo-200">Member Since</p>
          <p className="text-sm font-semibold">
            {new Date(user.createdAt).toLocaleDateString()}
          </p>
        </div>
      </div>

      {/* Real Booking History Summary */}
      <section className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Confirmed Bookings
          </p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{stats.confirmedCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Tickets Reserved
          </p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{stats.totalTickets}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Confirmed Spend
          </p>
          <p className="mt-1 text-2xl font-extrabold text-indigo-700">
            ${stats.totalSpend.toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Cancelled
          </p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{stats.cancelledCount}</p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Personal Info Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
            <User className="h-5 w-5 text-indigo-600" />
            Personal Information
          </h2>

          {profileErr && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {profileErr}
            </div>
          )}
          {profileMsg && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              {profileMsg}
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label htmlFor="profile-name" className="mb-1.5 block text-sm font-medium text-slate-700">
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="profile-email" className="mb-1.5 block text-sm font-medium text-slate-700">
                Email Address (Read-only)
              </label>
              <input
                id="profile-email"
                type="email"
                disabled
                value={user.email}
                className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500"
              />
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
            >
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </section>

        {/* Password Settings */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
            <KeyRound className="h-5 w-5 text-indigo-600" />
            Account Security
          </h2>

          {passwordErr && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {passwordErr}
            </div>
          )}
          {passwordMsg && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              {passwordMsg}
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label
                htmlFor="current-password"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Current Password
              </label>
              <input
                id="current-password"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="new-password" className="mb-1.5 block text-sm font-medium text-slate-700">
                New Password (min. 8 characters)
              </label>
              <input
                id="new-password"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              {savingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-200 pt-5">
            <h3 className="text-sm font-semibold text-slate-900">Active Sessions</h3>
            <p className="mt-1 text-xs text-slate-500">
              Sign out from all browsers and devices connected to your account.
            </p>
            <button
              type="button"
              disabled={revokingSessions}
              onClick={() => void handleLogoutAllDevices()}
              className="mt-3 inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {revokingSessions ? 'Signing Out...' : 'Sign Out All Devices'}
            </button>
          </div>
        </section>
      </div>

      {/* Recent Booking History */}
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
          <Ticket className="h-5 w-5 text-indigo-600" />
          Recent Booking History
        </h2>
        {bookings.length === 0 ? (
          <p className="text-sm text-slate-500">No bookings recorded on your account yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {bookings.slice(0, 5).map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-semibold text-slate-900">{b.event.name}</p>
                  <p className="text-xs text-slate-500">
                    {b.tickets} {b.tickets === 1 ? 'ticket' : 'tickets'} •{' '}
                    {new Date(b.bookedAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                      b.status === 'confirmed'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {b.status}
                  </span>
                  <span className="font-bold text-slate-900">${b.totalPrice.toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

