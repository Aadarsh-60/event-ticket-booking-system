import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  DollarSign,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import {
  addEventSeats,
  createEvent,
  deleteEvent,
  fetchAdminDashboard,
  fetchEvents,
  updateEvent,
} from '../api/client';
import { AddSeatsModal } from '../components/AddSeatsModal';
import { EventFormModal } from '../components/EventFormModal';
import {
  BookingTrendsChart,
  CategoryDistributionChart,
} from '../components/admin/AdminCharts';
import { AdminEventsSection } from '../components/admin/AdminEventsSection';
import { useAuth } from '../context/AuthContext';
import { useDismissible, useEscapeKey } from '../hooks/useDismissible';
import type { AdminDashboardData, CreateEventPayload, EventItem } from '../types';
import { ProfilePage } from './ProfilePage';

type AdminTab =
  | 'overview'
  | 'events'
  | 'bookings'
  | 'attendees'
  | 'analytics'
  | 'profile';

const PAGE_SIZE = 8;

export function AdminDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  async function handleSignOut() {
    setProfileOpen(false);
    setNotifOpen(false);
    setMobileOpen(false);
    const pending = logout();
    navigate('/', { replace: true });
    await pending;
  }

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const closeNotif = useCallback(() => setNotifOpen(false), []);
  const closeProfile = useCallback(() => setProfileOpen(false), []);
  const closeMobile = useCallback(() => setMobileOpen(false), []);
  const closeDeleteModal = useCallback(() => setDeleteTarget(null), []);

  useDismissible(notifRef, notifOpen, closeNotif);
  useDismissible(profileRef, profileOpen, closeProfile);
  useEscapeKey(mobileOpen, closeMobile);

  useEffect(() => {
    setNotifOpen(false);
    setProfileOpen(false);
    setMobileOpen(false);
  }, [activeTab, pathname]);

  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modals
  const [formModalEvent, setFormModalEvent] = useState<EventItem | null | undefined>(undefined);
  const [addSeatsTarget, setAddSeatsTarget] = useState<EventItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EventItem | null>(null);

  useEscapeKey(Boolean(deleteTarget), closeDeleteModal);

  // Bookings & Attendees filter/pagination
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState<'all' | 'confirmed' | 'cancelled'>('all');
  const [bookingPage, setBookingPage] = useState(1);

  const [attendeeSearch, setAttendeeSearch] = useState('');
  const [attendeePage, setAttendeePage] = useState(1);

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashData, eventsData] = await Promise.all([
        fetchAdminDashboard(),
        fetchEvents(true),
      ]);
      setDashboard(dashData);
      setEvents(eventsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin workspace');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  async function handleSaveEvent(payload: CreateEventPayload, eventId?: string) {
    if (eventId) {
      await updateEvent(eventId, payload);
    } else {
      await createEvent(payload);
    }
    await loadWorkspaceData();
  }

  async function handleAddSeats(eventId: string, seats: number) {
    await addEventSeats(eventId, seats);
    await loadWorkspaceData();
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    await deleteEvent(deleteTarget.id);
    setDeleteTarget(null);
    await loadWorkspaceData();
  }

  const lowStockAlerts = useMemo(() => {
    const now = new Date();
    return events.filter((ev) => new Date(ev.dateTime) > now && ev.seatsAvailable <= 15);
  }, [events]);

  const filteredBookings = useMemo(() => {
    const list = dashboard?.bookings ?? [];
    const term = bookingSearch.trim().toLowerCase();
    return list.filter((b) => {
      if (bookingStatusFilter !== 'all' && b.status !== bookingStatusFilter) return false;
      if (!term) return true;
      return `${b.userName} ${b.userEmail} ${b.eventName} ${b.eventCode}`
        .toLowerCase()
        .includes(term);
    });
  }, [dashboard?.bookings, bookingSearch, bookingStatusFilter]);

  const bookingTotalPages = Math.max(1, Math.ceil(filteredBookings.length / PAGE_SIZE));
  const safeBookingPage = Math.min(bookingPage, bookingTotalPages);
  const pagedBookings = filteredBookings.slice(
    (safeBookingPage - 1) * PAGE_SIZE,
    safeBookingPage * PAGE_SIZE
  );

  const filteredAttendees = useMemo(() => {
    const list = dashboard?.attendees ?? [];
    const term = attendeeSearch.trim().toLowerCase();
    if (!term) return list;
    return list.filter((a) => `${a.name} ${a.email}`.toLowerCase().includes(term));
  }, [dashboard?.attendees, attendeeSearch]);

  const attendeeTotalPages = Math.max(1, Math.ceil(filteredAttendees.length / PAGE_SIZE));
  const safeAttendeePage = Math.min(attendeePage, attendeeTotalPages);
  const pagedAttendees = filteredAttendees.slice(
    (safeAttendeePage - 1) * PAGE_SIZE,
    safeAttendeePage * PAGE_SIZE
  );

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'events', label: 'Event Management', icon: CalendarDays },
    { id: 'bookings', label: 'Booking Management', icon: Ticket },
    { id: 'attendees', label: 'Attendees', icon: Users },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'profile', label: 'Profile and Settings', icon: Settings },
  ];

  const sectionTitleMap: Record<AdminTab, string> = {
    overview: 'Overview',
    events: 'Event Management',
    bookings: 'Booking Management',
    attendees: 'Attendees',
    analytics: 'Analytics',
    profile: 'Profile & Settings',
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#0d0e24] text-slate-300">
      <div>
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
          <Link to="/admin" className="flex items-center gap-2.5 text-white">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md shadow-indigo-600/30">
              <Ticket className="h-5 w-5" />
            </span>
            {!collapsed && <span className="text-lg font-extrabold tracking-tight">EventPass</span>}
          </Link>

          <button
            type="button"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed((c) => !c)}
            className="hidden rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:inline-flex"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>

          <button
            type="button"
            aria-label="Close sidebar"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Admin sidebar" className="space-y-1 p-3">
          {navItems.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  setMobileOpen(false);
                }}
                title={collapsed ? label : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{label}</span>}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-white/10 p-3">
        <button
          type="button"
          onClick={() => void handleSignOut()}
          title={collapsed ? 'Sign Out' : undefined}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-rose-300 transition-colors hover:bg-rose-500/15 hover:text-rose-200"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden shrink-0 transition-all duration-200 lg:block ${
          collapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-64">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top SaaS Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open sidebar"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                Admin Workspace
              </p>
              <h1 className="text-lg font-extrabold text-slate-900 sm:text-xl">
                {sectionTitleMap[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setFormModalEvent(null)}
              className="hidden items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 sm:inline-flex"
            >
              <Plus className="h-4 w-4" />
              Create Event
            </button>

            {/* Notifications */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                aria-label="Admin notifications"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                className="relative rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
              >
                <Bell className="h-4 w-4" />
                {lowStockAlerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-white">
                    {lowStockAlerts.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
                  <p className="px-2 pb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Inventory Alerts
                  </p>
                  {lowStockAlerts.length === 0 ? (
                    <p className="px-2 py-2 text-xs text-slate-500">
                      All upcoming events have healthy seat capacity.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {lowStockAlerts.map((ev) => (
                        <li key={ev.id} className="px-2 py-2 text-xs">
                          <p className="font-semibold text-slate-900">{ev.name}</p>
                          <p className="text-amber-700">
                            {ev.seatsAvailable === 0
                              ? 'Sold out'
                              : `Only ${ev.seatsAvailable} seats remaining`}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Admin Profile Dropdown */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                aria-label="Admin profile menu"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1.5 pr-2.5 pl-1.5 hover:bg-slate-50"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white">
                  {(user?.name ?? 'AD').slice(0, 2).toUpperCase()}
                </span>
                <span className="hidden text-left sm:block">
                  <span className="block text-xs font-bold text-slate-900">
                    {user?.name ?? 'Admin'}
                  </span>
                  <span className="block text-[11px] text-slate-500">Administrator</span>
                </span>
                <ChevronDown className="h-4 w-4 text-slate-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('profile');
                      setProfileOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Settings className="h-4 w-4 text-slate-500" />
                    Profile &amp; Settings
                  </button>
                  <Link
                    to="/events"
                    onClick={() => setProfileOpen(false)}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <CalendarDays className="h-4 w-4 text-slate-500" />
                    Attendee Catalog
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-rose-600 hover:bg-rose-50"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          {error && (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadWorkspaceData()}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Retry
              </button>
            </div>
          )}

          {loading && !dashboard ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
                />
              ))}
            </div>
          ) : (
            <>
              {activeTab === 'overview' && dashboard && (
                <div className="space-y-6">
                  {/* Admin Hero Banner */}
                  <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0e102d] via-[#1c1a4e] to-[#2e1e6b] p-6 text-white shadow-lg sm:p-8">
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                      <div>
                        <span className="text-xs font-bold uppercase tracking-widest text-indigo-300">
                          Admin Dashboard
                        </span>
                        <h2 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
                          Manage every experience with confidence.
                        </h2>
                        <p className="mt-1.5 max-w-xl text-sm text-indigo-100/90">
                          Monitor real-time ticket reservations, replenish capacity, and manage
                          event inventory in one workspace.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormModalEvent(null)}
                        className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-indigo-500"
                      >
                        <Plus className="h-4 w-4" />
                        Create Event
                      </button>
                    </div>
                  </section>

                  {/* Real KPI Cards */}
                  <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Total Events
                        </span>
                        <span className="rounded-xl bg-indigo-50 p-2 text-indigo-600">
                          <CalendarDays className="h-4 w-4" />
                        </span>
                      </div>
                      <p className="mt-2 text-3xl font-extrabold text-slate-900">
                        {dashboard.summary.totalEvents}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {dashboard.summary.upcomingEvents} upcoming scheduled
                      </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Total Bookings
                        </span>
                        <span className="rounded-xl bg-indigo-50 p-2 text-indigo-600">
                          <Ticket className="h-4 w-4" />
                        </span>
                      </div>
                      <p className="mt-2 text-3xl font-extrabold text-slate-900">
                        {dashboard.summary.totalBookings}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {dashboard.summary.confirmedBookings} confirmed •{' '}
                        {dashboard.summary.cancelledBookings} cancelled
                      </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Booked Seats
                        </span>
                        <span className="rounded-xl bg-emerald-50 p-2 text-emerald-600">
                          <Users className="h-4 w-4" />
                        </span>
                      </div>
                      <p className="mt-2 text-3xl font-extrabold text-slate-900">
                        {dashboard.summary.bookedSeats}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Across {dashboard.summary.totalAttendees} registered attendees
                      </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Booking Value
                        </span>
                        <span className="rounded-xl bg-violet-50 p-2 text-violet-600">
                          <DollarSign className="h-4 w-4" />
                        </span>
                      </div>
                      <p className="mt-2 text-3xl font-extrabold text-slate-900">
                        ${dashboard.summary.bookingValue.toFixed(2)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Confirmed bookings value
                      </p>
                    </div>
                  </section>

                  {/* Charts */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <BookingTrendsChart trends={dashboard.bookingTrends} />
                    <CategoryDistributionChart categories={dashboard.categoryDistribution} />
                  </div>

                  {/* Upcoming Events Table */}
                  <AdminEventsSection
                    events={events}
                    loading={loading}
                    bookingStats={dashboard.eventBookingStats}
                    pageSize={5}
                    onAddEvent={() => setFormModalEvent(null)}
                    onEditEvent={(ev) => setFormModalEvent(ev)}
                    onAddSeats={(ev) => setAddSeatsTarget(ev)}
                    onDeleteEvent={(ev) => setDeleteTarget(ev)}
                  />

                  {/* Recent Bookings & Recent Attendees */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="text-base font-bold text-slate-900">Recent Bookings</h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('bookings')}
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                        >
                          View All →
                        </button>
                      </div>
                      {dashboard.bookings.length === 0 ? (
                        <p className="text-sm text-slate-500">No bookings placed yet.</p>
                      ) : (
                        <ul className="divide-y divide-slate-100">
                          {dashboard.bookings.slice(0, 5).map((b) => (
                            <li
                              key={b.id}
                              className="flex items-center justify-between gap-3 py-2.5 text-sm"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-slate-900">
                                  {b.userName}
                                </p>
                                <p className="truncate text-xs text-slate-500">
                                  {b.eventName} • {b.tickets}{' '}
                                  {b.tickets === 1 ? 'ticket' : 'tickets'}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                                  b.status === 'confirmed'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                {b.status}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>

                    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="text-base font-bold text-slate-900">Recent Attendees</h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('attendees')}
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                        >
                          View All →
                        </button>
                      </div>
                      {dashboard.attendees.length === 0 ? (
                        <p className="text-sm text-slate-500">No registered attendees yet.</p>
                      ) : (
                        <ul className="divide-y divide-slate-100">
                          {dashboard.attendees.slice(0, 5).map((a) => (
                            <li
                              key={a.id}
                              className="flex items-center justify-between gap-3 py-2.5 text-sm"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-slate-900">{a.name}</p>
                                <p className="truncate text-xs text-slate-500">{a.email}</p>
                              </div>
                              <span className="shrink-0 text-xs font-semibold text-slate-700">
                                {a.totalTickets} tickets • ${a.totalSpent.toFixed(2)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  </div>
                </div>
              )}

              {activeTab === 'events' && (
                <AdminEventsSection
                  events={events}
                  loading={loading}
                  bookingStats={dashboard?.eventBookingStats ?? []}
                  pageSize={5}
                  onAddEvent={() => setFormModalEvent(null)}
                  onEditEvent={(ev) => setFormModalEvent(ev)}
                  onAddSeats={(ev) => setAddSeatsTarget(ev)}
                  onDeleteEvent={(ev) => setDeleteTarget(ev)}
                />
              )}

              {activeTab === 'bookings' && dashboard && (
                <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
                  <div className="flex flex-col justify-between gap-4 border-b border-slate-200 p-5 sm:flex-row sm:items-center">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">All Ticket Bookings</h2>
                      <p className="text-xs text-slate-500">
                        Live reservations and cancellations across all events
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                      <div className="relative">
                        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          aria-label="Search bookings"
                          placeholder="Search attendee or event..."
                          value={bookingSearch}
                          onChange={(e) => {
                            setBookingSearch(e.target.value);
                            setBookingPage(1);
                          }}
                          className="rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                      <select
                        aria-label="Filter booking status"
                        value={bookingStatusFilter}
                        onChange={(e) => {
                          setBookingStatusFilter(
                            e.target.value as 'all' | 'confirmed' | 'cancelled'
                          );
                          setBookingPage(1);
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
                      >
                        <option value="all">All Statuses</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </div>
                  </div>

                  {pagedBookings.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                      No bookings match your search.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                        <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="px-4 py-3">Attendee</th>
                            <th className="px-4 py-3">Event</th>
                            <th className="px-4 py-3">Tickets</th>
                            <th className="px-4 py-3">Total Value</th>
                            <th className="px-4 py-3">Booked At</th>
                            <th className="px-4 py-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {pagedBookings.map((b) => (
                            <tr key={b.id} className="hover:bg-slate-50/70">
                              <td className="px-4 py-3.5">
                                <p className="font-semibold text-slate-900">{b.userName}</p>
                                <p className="text-xs text-slate-500">{b.userEmail}</p>
                              </td>
                              <td className="px-4 py-3.5">
                                <p className="font-semibold text-slate-900">{b.eventName}</p>
                                <p className="font-mono text-xs text-slate-500">{b.eventCode}</p>
                              </td>
                              <td className="px-4 py-3.5 font-semibold text-slate-800">
                                {b.tickets}
                              </td>
                              <td className="px-4 py-3.5 font-semibold text-slate-900">
                                ${b.totalPrice.toFixed(2)}
                              </td>
                              <td className="px-4 py-3.5 text-slate-600">
                                {new Date(b.bookedAt).toLocaleString()}
                              </td>
                              <td className="px-4 py-3.5">
                                <span
                                  className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                                    b.status === 'confirmed'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-rose-100 text-rose-700'
                                  }`}
                                >
                                  {b.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
                    <span>
                      Page {safeBookingPage} of {bookingTotalPages} ({filteredBookings.length}{' '}
                      bookings)
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={safeBookingPage <= 1}
                        onClick={() => setBookingPage((p) => Math.max(1, p - 1))}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={safeBookingPage >= bookingTotalPages}
                        onClick={() => setBookingPage((p) => Math.min(bookingTotalPages, p + 1))}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold hover:bg-slate-50 disabled:opacity-40"
                      >
                        Next
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {activeTab === 'attendees' && dashboard && (
                <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
                  <div className="flex flex-col justify-between gap-4 border-b border-slate-200 p-5 sm:flex-row sm:items-center">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">Registered Attendees</h2>
                      <p className="text-xs text-slate-500">
                        Verified attendee accounts and confirmed reservation totals
                      </p>
                    </div>
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        aria-label="Search attendees"
                        placeholder="Search name or email..."
                        value={attendeeSearch}
                        onChange={(e) => {
                          setAttendeeSearch(e.target.value);
                          setAttendeePage(1);
                        }}
                        className="rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {pagedAttendees.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                      No registered attendees match your search.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                        <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="px-4 py-3">Name</th>
                            <th className="px-4 py-3">Email</th>
                            <th className="px-4 py-3">Joined</th>
                            <th className="px-4 py-3">Confirmed</th>
                            <th className="px-4 py-3">Cancelled</th>
                            <th className="px-4 py-3">Tickets</th>
                            <th className="px-4 py-3">Total Spent</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {pagedAttendees.map((att) => (
                            <tr key={att.id} className="hover:bg-slate-50/70">
                              <td className="px-4 py-3.5 font-semibold text-slate-900">{att.name}</td>
                              <td className="px-4 py-3.5 text-slate-600">{att.email}</td>
                              <td className="px-4 py-3.5 text-slate-600">
                                {new Date(att.createdAt).toLocaleDateString()}
                              </td>
                              <td className="px-4 py-3.5 font-semibold text-emerald-700">
                                {att.confirmedBookings}
                              </td>
                              <td className="px-4 py-3.5 text-slate-600">
                                {att.cancelledBookings}
                              </td>
                              <td className="px-4 py-3.5 font-semibold text-slate-800">
                                {att.totalTickets}
                              </td>
                              <td className="px-4 py-3.5 font-bold text-slate-900">
                                ${att.totalSpent.toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
                    <span>
                      Page {safeAttendeePage} of {attendeeTotalPages} ({filteredAttendees.length}{' '}
                      attendees)
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={safeAttendeePage <= 1}
                        onClick={() => setAttendeePage((p) => Math.max(1, p - 1))}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={safeAttendeePage >= attendeeTotalPages}
                        onClick={() => setAttendeePage((p) => Math.min(attendeeTotalPages, p + 1))}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold hover:bg-slate-50 disabled:opacity-40"
                      >
                        Next
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {activeTab === 'analytics' && dashboard && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <BookingTrendsChart trends={dashboard.bookingTrends} />
                    <CategoryDistributionChart categories={dashboard.categoryDistribution} />
                  </div>

                  <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                    <h2 className="mb-4 text-lg font-bold text-slate-900">Category Performance</h2>
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                        <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="px-4 py-3">Category</th>
                            <th className="px-4 py-3">Events</th>
                            <th className="px-4 py-3">Available Seats</th>
                            <th className="px-4 py-3">Booked Seats</th>
                            <th className="px-4 py-3">Confirmed Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {dashboard.categoryDistribution.map((cat) => (
                            <tr key={cat.category}>
                              <td className="px-4 py-3 font-semibold capitalize text-slate-900">
                                {cat.category}
                              </td>
                              <td className="px-4 py-3 text-slate-700">{cat.eventCount}</td>
                              <td className="px-4 py-3 text-slate-700">{cat.availableSeats}</td>
                              <td className="px-4 py-3 font-semibold text-indigo-700">
                                {cat.bookedSeats}
                              </td>
                              <td className="px-4 py-3 font-bold text-slate-900">
                                ${cat.bookingValue.toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>
              )}

              {activeTab === 'profile' && <ProfilePage />}
            </>
          )}
        </main>
      </div>

      {/* Shared Event CRUD & Seat Modals */}
      {formModalEvent !== undefined && (
        <EventFormModal
          initialEvent={formModalEvent}
          onClose={() => setFormModalEvent(undefined)}
          onSave={handleSaveEvent}
        />
      )}

      {addSeatsTarget && (
        <AddSeatsModal
          event={addSeatsTarget}
          onClose={() => setAddSeatsTarget(null)}
          onConfirm={handleAddSeats}
        />
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setDeleteTarget(null);
            }
          }}
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900">Delete Event?</h2>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to delete <span className="font-semibold">{deleteTarget.name}</span>?
              This action cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

