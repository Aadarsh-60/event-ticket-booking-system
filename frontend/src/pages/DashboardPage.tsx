import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CalendarSearch,
  CheckCircle2,
  ChevronDown,
  LayoutGrid,
  List,
  Mail,
  Sparkles,
  Ticket,
} from 'lucide-react';
import { bookTickets, fetchEvents, searchEvents } from '../api/client';
import { BookingModal } from '../components/BookingModal';
import { EventCard } from '../components/EventCard';
import { SearchFilters } from '../components/SearchFilters';
import { SiteFooter } from '../components/SiteFooter';
import type { EventItem, EventSearchParams } from '../types';
import {
  getCategoryDisplayLabel,
  getEventImage,
  matchesCategoryFilter,
} from '../utils/eventMedia';

type SortOption = 'date-asc' | 'price-asc' | 'price-desc' | 'seats-desc';

const ATTENDEE_FAQS = [
  {
    q: 'How are ticket prices and seat availability guaranteed?',
    a: 'Seat deductions run inside atomic PostgreSQL row locks so simultaneous bookings cannot oversell an event, and your ticket price is locked on the booking record at confirmation.',
  },
  {
    q: 'When can I cancel a reservation?',
    a: 'You can cancel any confirmed booking from My Bookings at any time before the event date and time starts. Cancelled seats return immediately to event availability.',
  },
  {
    q: 'Can I reserve seats for past events?',
    a: 'No. Only upcoming events with available seats can be booked; started or sold-out events disable booking automatically.',
  },
];

export function DashboardPage() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();

  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState('All');
  const [sortBy, setSortBy] = useState<SortOption>('date-asc');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const loadAllEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    setActiveCategory('All');
    try {
      const data = await fetchEvents();
      setEvents(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load upcoming events');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllEvents();
  }, [loadAllEvents]);

  useEffect(() => {
    const eventId = new URLSearchParams(search).get('event');
    if (!eventId || loading || error) return;
    const event = events.find(
      (e) => e.id === eventId && e.seatsAvailable > 0 && new Date(e.dateTime) > new Date()
    );
    if (event) setSelectedEvent(event);
    else setToast('This event is no longer available for booking.');
    navigate(pathname, { replace: true });
  }, [search, pathname, loading, error, events, navigate]);

  async function handleSearch(params: EventSearchParams) {
    setLoading(true);
    setError(null);
    try {
      const data = await searchEvents(params);
      setEvents(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to search events');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!toast) return;
    const timerId = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timerId);
  }, [toast]);

  async function handleConfirmBooking(eventId: string, tickets: number) {
    const result = await bookTickets(eventId, tickets);
    setEvents((prev) =>
      prev.map((ev) =>
        ev.id === eventId ? { ...ev, seatsAvailable: result.seatsAvailable } : ev
      )
    );
    setToast(`Confirmed ${tickets} ticket${tickets > 1 ? 's' : ''}! View in My Bookings.`);
  }

  const categoryChips = useMemo(() => {
    const base = ['All', 'Concert', 'Conference', 'Sports', 'Theatre'];
    const dynamic = events.map((ev) => {
      const lower = ev.category.trim().toLowerCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    });
    return Array.from(new Set([...base, ...dynamic]));
  }, [events]);

  const displayedEvents = useMemo(() => {
    const filtered = events.filter((ev) => matchesCategoryFilter(ev.category, activeCategory));
    const sorted = [...filtered];
    switch (sortBy) {
      case 'price-asc':
        sorted.sort((a, b) => a.ticketPrice - b.ticketPrice);
        break;
      case 'price-desc':
        sorted.sort((a, b) => b.ticketPrice - a.ticketPrice);
        break;
      case 'seats-desc':
        sorted.sort((a, b) => b.seatsAvailable - a.seatsAvailable);
        break;
      case 'date-asc':
      default:
        sorted.sort((a, b) => a.dateTime.localeCompare(b.dateTime));
        break;
    }
    return sorted;
  }, [events, activeCategory, sortBy]);

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Premium Hero Banner */}
        <section className="relative mb-8 overflow-hidden rounded-3xl bg-gradient-to-br from-[#0e102d] via-[#1b1949] to-[#2d1e6b] p-7 text-white shadow-xl sm:p-10">
          <img
            src="/images/event-music.jpg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 mix-blend-luminosity"
          />
          <div className="relative grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/20 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-indigo-200">
                <Sparkles className="h-3.5 w-3.5" />
                Your Next Experience
              </span>
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
                Make time for something unforgettable.
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-indigo-100/90 sm:text-base">
                Discover live concerts, inspiring conferences, championship sports, and captivating
                theatre with real-time seat reservations.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href="#explore-events"
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/30 hover:bg-indigo-500"
                >
                  Explore Events
                  <ArrowRight className="h-4 w-4" />
                </a>
                <Link
                  to="/bookings"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/20"
                >
                  <Ticket className="h-4 w-4" />
                  My Bookings
                </Link>
              </div>
            </div>

            <div className="hidden justify-end lg:col-span-4 lg:flex" aria-hidden="true">
              <div className="w-64 rotate-3 rounded-2xl border border-white/20 bg-white/10 p-5 backdrop-blur-md shadow-2xl">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-widest text-indigo-200">
                  <span>EventPass</span>
                  <span>Live Ticket</span>
                </div>
                <p className="mt-4 text-2xl font-extrabold text-white">
                  {events.length} Upcoming
                </p>
                <p className="mt-1 text-xs text-indigo-200">Instant seat confirmation</p>
                <div className="mt-5 h-1.5 w-full rounded-full bg-white/20">
                  <div className="h-1.5 w-2/3 rounded-full bg-indigo-400" />
                </div>
              </div>
            </div>
          </div>
        </section>

        {toast && (
          <div
            role="status"
            className="mb-6 flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 shadow-xs"
          >
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            <span>{toast}</span>
          </div>
        )}

        {/* Category Pills + Results Count */}
        <section id="explore-events" className="mb-5">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-indigo-600">
                Find Your Next Experience
              </span>
              <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
                Explore upcoming events
              </h2>
            </div>
            <p className="text-sm font-medium text-slate-500">
              {displayedEvents.length} {displayedEvents.length === 1 ? 'event' : 'events'} found
            </p>
          </div>

          <div className="mb-5 flex flex-wrap gap-2">
            {categoryChips.map((chip) => {
              const isSelected = activeCategory === chip;
              const label = chip === 'All' ? 'All Events' : getCategoryDisplayLabel(chip) === chip ? chip : `${chip}s`;
              return (
                <button
                  key={chip}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setActiveCategory(chip)}
                  className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors ${
                    isSelected
                      ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {chip === 'All' ? 'All Events' : chip === 'Sports' ? 'Sports' : label}
                </button>
              );
            })}
          </div>

          <SearchFilters onSearch={handleSearch} onReset={loadAllEvents} />

          {/* Sort & View Controls */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <label htmlFor="sort-events" className="text-sm font-medium text-slate-600">
                Sort by:
              </label>
              <select
                id="sort-events"
                aria-label="Sort events"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                <option value="date-asc">Soonest first</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="seats-desc">Most Seats Available</option>
              </select>
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
              <button
                type="button"
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
                className={`rounded-lg p-1.5 ${
                  viewMode === 'grid'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
                className={`rounded-lg p-1.5 ${
                  viewMode === 'list'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>

        {error && (
          <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
              />
            ))}
          </div>
        ) : displayedEvents.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
            <CalendarSearch className="mb-3 h-12 w-12 text-slate-400" />
            <h2 className="text-lg font-bold text-slate-800">No upcoming events match your search</h2>
            <p className="mt-1 text-sm text-slate-500">
              Try clearing your filters or selecting another category.
            </p>
          </div>
        ) : (
          <section
            data-testid="events-container"
            data-view={viewMode}
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3'
                : 'flex flex-col gap-4'
            }
          >
            {displayedEvents.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                imageSrc={getEventImage(event.category)}
                layout={viewMode}
                onBook={setSelectedEvent}
              />
            ))}
          </section>
        )}

        {/* Attendee FAQ & Support */}
        <section id="faq" className="mt-16 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="lg:col-span-5" id="support">
              <span className="text-xs font-bold uppercase tracking-widest text-indigo-600">
                Help &amp; Support
              </span>
              <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
                Booking questions, answered
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Need assistance with an upcoming event or seat reservation? Review our policy notes
                or reach out directly.
              </p>
              <div className="mt-5 flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm">
                <Mail className="h-5 w-5 text-indigo-600" />
                <div>
                  <p className="font-semibold text-slate-900">Attendee Support</p>
                  <p className="text-xs text-slate-500">support@eventbooking.local</p>
                </div>
              </div>
            </div>

            <div className="divide-y divide-slate-200 lg:col-span-7">
              {ATTENDEE_FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="py-3.5 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 text-left text-sm font-bold text-slate-900"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                          isOpen ? 'rotate-180 text-indigo-600' : ''
                        }`}
                      />
                    </button>
                    {isOpen && <p className="mt-2 text-sm text-slate-600">{item.a}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {selectedEvent && (
          <BookingModal
            event={selectedEvent}
            onClose={() => setSelectedEvent(null)}
            onConfirm={handleConfirmBooking}
          />
        )}
      </main>

      <SiteFooter authenticated />
    </div>
  );
}
