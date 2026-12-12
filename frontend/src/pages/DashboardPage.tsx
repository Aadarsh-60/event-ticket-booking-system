import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarSearch, CheckCircle2, Sparkles } from 'lucide-react';
import { bookTickets, fetchEvents, searchEvents } from '../api/client';
import { BookingModal } from '../components/BookingModal';
import { EventCard } from '../components/EventCard';
import { SearchFilters } from '../components/SearchFilters';
import type { EventItem, EventSearchParams } from '../types';

export function DashboardPage() {
  const { search } = useLocation();
  const navigate = useNavigate();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadAllEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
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
    const event = events.find(e => e.id === eventId && e.seatsAvailable > 0 && new Date(e.dateTime) > new Date());
    if (event) setSelectedEvent(event);
    else setToast('This event is no longer available for booking.');
    navigate('/', { replace: true });
  }, [search, loading, error, events, navigate]);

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

  async function handleConfirmBooking(eventId: string, tickets: number) {
    const result = await bookTickets(eventId, tickets);
    setEvents((prev) =>
      prev.map((ev) =>
        ev.id === eventId ? { ...ev, seatsAvailable: result.seatsAvailable } : ev
      )
    );
    setToast(`Confirmed ${tickets} ticket${tickets > 1 ? 's' : ''}! View in My Bookings.`);
    setTimeout(() => setToast(null), 5000);
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <section className="mb-8 rounded-3xl bg-gradient-to-r from-indigo-700 via-indigo-600 to-violet-600 p-6 text-white shadow-lg sm:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide uppercase">
              <Sparkles className="h-3.5 w-3.5" />
              Live Upcoming Events
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              Discover &amp; Book Unforgettable Experiences
            </h1>
            <p className="mt-1 text-sm text-indigo-100">
              Browse concerts, conferences, sports finals, and live theatre with instant seat reservation.
            </p>
          </div>
          <div className="rounded-2xl bg-white/10 px-5 py-3 text-center backdrop-blur-xs">
            <p className="text-2xl font-extrabold">{events.length}</p>
            <p className="text-xs font-medium text-indigo-100">Events Shown</p>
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

      <section className="mb-6">
        <SearchFilters onSearch={handleSearch} onReset={loadAllEvents} />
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
              className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
            />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <CalendarSearch className="mb-3 h-12 w-12 text-slate-400" />
          <h2 className="text-lg font-bold text-slate-800">No upcoming events match your search</h2>
          <p className="mt-1 text-sm text-slate-500">
            Try clearing your filters or adjusting the price and date range.
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => (
            <EventCard key={event.id} event={event} onBook={setSelectedEvent} />
          ))}
        </section>
      )}

      {selectedEvent && (
        <BookingModal
          event={selectedEvent}
          onClose={() => setSelectedEvent(null)}
          onConfirm={handleConfirmBooking}
        />
      )}
    </main>
  );
}

