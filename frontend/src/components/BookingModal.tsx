import { useState, type FormEvent } from 'react';
import { X, Ticket } from 'lucide-react';
import type { EventItem } from '../types';

interface BookingModalProps {
  event: EventItem;
  onClose: () => void;
  onConfirm: (eventId: string, tickets: number) => Promise<void>;
}

export function BookingModal({ event, onClose, onConfirm }: BookingModalProps) {
  const [tickets, setTickets] = useState<string>('1');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const parsedTickets = Number(tickets);
  const isValidCount =
    Number.isInteger(parsedTickets) &&
    parsedTickets >= 1 &&
    parsedTickets <= event.seatsAvailable;
  const totalPrice = isValidCount ? (parsedTickets * event.ticketPrice).toFixed(2) : '0.00';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!Number.isInteger(parsedTickets) || parsedTickets < 1) {
      setError('Please enter a whole number of at least 1 ticket.');
      return;
    }
    if (parsedTickets > event.seatsAvailable) {
      setError(`Only ${event.seatsAvailable} seats are currently available.`);
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm(event.id, parsedTickets);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete booking');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              {event.eventCode}
            </span>
            <h2 id="booking-modal-title" className="text-xl font-bold text-slate-900">
              Book Tickets
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-5 rounded-xl bg-slate-50 p-3.5 text-sm">
          <p className="font-semibold text-slate-900">{event.name}</p>
          <p className="text-slate-600">{event.venue}</p>
          <p className="mt-1 text-xs text-slate-500">
            ${event.ticketPrice.toFixed(2)} per ticket • {event.seatsAvailable} seats available
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="ticket-quantity"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Number of Tickets
            </label>
            <input
              id="ticket-quantity"
              type="number"
              min={1}
              max={event.seatsAvailable}
              step={1}
              value={tickets}
              onChange={(e) => setTickets(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              required
            />
          </div>

          <div className="flex items-center justify-between rounded-xl bg-indigo-50 px-4 py-3">
            <span className="text-sm font-medium text-indigo-900">Total Amount</span>
            <span className="text-xl font-extrabold text-indigo-700">${totalPrice}</span>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
            >
              <Ticket className="h-4 w-4" />
              {submitting ? 'Booking...' : 'Confirm Booking'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

