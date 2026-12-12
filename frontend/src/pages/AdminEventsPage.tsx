import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, PlusCircle, Trash2 } from 'lucide-react';
import {
  addEventSeats,
  createEvent,
  deleteEvent,
  fetchEvents,
  updateEvent,
} from '../api/client';
import { AddSeatsModal } from '../components/AddSeatsModal';
import { EventFormModal } from '../components/EventFormModal';
import type { CreateEventPayload, EventItem } from '../types';

export function AdminEventsPage() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formModalEvent, setFormModalEvent] = useState<EventItem | null | undefined>(undefined);
  const [addSeatsTarget, setAddSeatsTarget] = useState<EventItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EventItem | null>(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchEvents(true);
      setEvents(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load events');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  async function handleSaveEvent(payload: CreateEventPayload, eventId?: string) {
    if (eventId) {
      const updated = await updateEvent(eventId, payload);
      setEvents((prev) => prev.map((ev) => (ev.id === eventId ? updated : ev)));
    } else {
      const created = await createEvent(payload);
      setEvents((prev) => [...prev, created].sort((a, b) => a.dateTime.localeCompare(b.dateTime)));
    }
  }

  async function handleAddSeats(eventId: string, seats: number) {
    const updated = await addEventSeats(eventId, seats);
    setEvents((prev) => prev.map((ev) => (ev.id === eventId ? updated : ev)));
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    await deleteEvent(deleteTarget.id);
    setEvents((prev) => prev.filter((ev) => ev.id !== deleteTarget.id));
    setDeleteTarget(null);
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Admin Event Management
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Create new events, edit details, replenish seat capacity, or remove events.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFormModalEvent(null)}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Add Event
        </button>
      </div>

      {error && (
        <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3.5">Code</th>
                <th className="px-4 py-3.5">Event</th>
                <th className="px-4 py-3.5">Category</th>
                <th className="px-4 py-3.5">Date &amp; Time</th>
                <th className="px-4 py-3.5">Price</th>
                <th className="px-4 py-3.5">Seats</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {events.map((event) => (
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
                  <td className="px-4 py-3.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAddSeatsTarget(event)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        Add Seats
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormModalEvent(event)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(event)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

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
    </main>
  );
}

