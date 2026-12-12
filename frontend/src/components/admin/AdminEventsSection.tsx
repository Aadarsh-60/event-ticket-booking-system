import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus, PlusCircle, Search, Trash2 } from 'lucide-react';
import type { EventBookingStatItem, EventItem } from '../../types';

interface AdminEventsSectionProps {
  events: EventItem[];
  loading: boolean;
  bookingStats?: EventBookingStatItem[];
  pageSize?: number;
  onAddEvent: () => void;
  onEditEvent: (event: EventItem) => void;
  onAddSeats: (event: EventItem) => void;
  onDeleteEvent: (event: EventItem) => void;
}

type StatusFilter = 'all' | 'upcoming' | 'sold-out' | 'past';

export function AdminEventsSection({
  events,
  loading,
  bookingStats = [],
  pageSize = 5,
  onAddEvent,
  onEditEvent,
  onAddSeats,
  onDeleteEvent,
}: AdminEventsSectionProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [page, setPage] = useState(1);

  const statsMap = useMemo(() => {
    const map = new Map<string, EventBookingStatItem>();
    for (const stat of bookingStats) {
      map.set(stat.eventId, stat);
    }
    return map;
  }, [bookingStats]);

  const categories = useMemo(
    () => Array.from(new Set(events.map((e) => e.category.toLowerCase()))).sort(),
    [events]
  );

  const filteredEvents = useMemo(() => {
    const now = new Date();
    const term = searchTerm.trim().toLowerCase();

    return events.filter((ev) => {
      if (categoryFilter !== 'all' && ev.category.toLowerCase() !== categoryFilter) {
        return false;
      }

      const isPast = new Date(ev.dateTime) <= now;
      const isSoldOut = ev.seatsAvailable <= 0;

      if (statusFilter === 'upcoming' && (isPast || isSoldOut)) return false;
      if (statusFilter === 'sold-out' && !isSoldOut) return false;
      if (statusFilter === 'past' && !isPast) return false;

      if (!term) return true;
      return `${ev.name} ${ev.venue} ${ev.eventCode} ${ev.category}`.toLowerCase().includes(term);
    });
  }, [events, searchTerm, categoryFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredEvents.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedEvents = filteredEvents.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 p-5 lg:flex-row lg:items-center">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Events Overview</h2>
          <p className="text-xs text-slate-500">
            Manage event details, pricing, and real-time seat inventory
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              aria-label="Search admin events"
              placeholder="Search events or venues..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              className="w-52 rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter event category"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat.charAt(0).toUpperCase() + cat.slice(1)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter event status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as StatusFilter);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Status</option>
            <option value="upcoming">Upcoming</option>
            <option value="sold-out">Sold Out</option>
            <option value="past">Past</option>
          </select>

          <button
            type="button"
            onClick={onAddEvent}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Add Event
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-6">
          <div className="h-44 animate-pulse rounded-xl bg-slate-100" />
        </div>
      ) : pagedEvents.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-500">
          No events match your current filters.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Date &amp; Time</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Seats Left</th>
                <th className="px-4 py-3">Booked</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedEvents.map((event) => {
                const now = new Date();
                const isPast = new Date(event.dateTime) <= now;
                const isSoldOut = event.seatsAvailable <= 0;
                const stat = statsMap.get(event.id);

                return (
                  <tr key={event.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5 font-mono text-xs font-semibold text-slate-700">
                      {event.eventCode}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-slate-900">{event.name}</p>
                      <p className="text-xs text-slate-500">{event.venue}</p>
                    </td>
                    <td className="px-4 py-3.5 capitalize text-slate-600">{event.category}</td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {new Date(event.dateTime).toLocaleString()}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-slate-900">
                      ${event.ticketPrice.toFixed(2)}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-slate-900">
                      {event.seatsAvailable}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">{stat?.bookedSeats ?? 0}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          isPast
                            ? 'bg-slate-100 text-slate-600'
                            : isSoldOut
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {isPast ? 'Past' : isSoldOut ? 'Sold Out' : 'Upcoming'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onAddSeats(event)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          <PlusCircle className="h-3.5 w-3.5" />
                          Add Seats
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditEvent(event)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteEvent(event)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination Bar */}
      <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
        <span>
          Showing {pagedEvents.length} of {filteredEvents.length} events (Page {safePage} of{' '}
          {totalPages})
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Previous
          </button>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold hover:bg-slate-50 disabled:opacity-40"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
}

