import { useState, type FormEvent } from 'react';
import { Calendar, MapPin, ShieldCheck, Ticket, Users, X } from 'lucide-react';
import { useEscapeKey } from '../hooks/useDismissible';
import type { EventItem } from '../types';
import { getEventImage } from '../utils/eventMedia';

interface BookingModalProps {
  event: EventItem;
  onClose: () => void;
  onConfirm: (eventId: string, tickets: number) => Promise<void>;
}

export function BookingModal({ event, onClose, onConfirm }: BookingModalProps) {
  const [tickets, setTickets] = useState<string>('1');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEscapeKey(true, () => {
    if (!submitting) onClose();
  });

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white shadow-2xl">
        <div className="relative h-40 overflow-hidden bg-slate-900">
          <img
            src={getEventImage(event.category)}
            alt={event.name}
            className="h-full w-full object-cover opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="absolute top-3 right-3 rounded-xl bg-slate-950/60 p-2 text-white hover:bg-slate-950"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="absolute bottom-3 left-5 right-5 text-white">
            <span className="inline-block rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-semibold capitalize">
              {event.category} • {event.eventCode}
            </span>
            <h2 id="booking-modal-title" className="mt-1 text-xl font-extrabold">
              {event.name}
            </h2>
          </div>
        </div>

        <div className="p-6">
          <div className="mb-5 grid grid-cols-1 gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 sm:grid-cols-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-indigo-600" />
              <span>{new Date(event.dateTime).toLocaleString()}</span>
            </div>
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-indigo-600" />
              <span>{event.venue}</span>
            </div>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-indigo-600" />
              <span>{event.seatsAvailable} seats available</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-indigo-600" />
              <span>${event.ticketPrice.toFixed(2)} per ticket</span>
            </div>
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

            <div className="flex items-center justify-between rounded-2xl bg-indigo-50 px-4 py-3.5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">
                  Total Amount
                </p>
                <p className="text-xs text-indigo-600">Price locked upon confirmation</p>
              </div>
              <span className="text-2xl font-extrabold text-indigo-700">${totalPrice}</span>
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
    </div>
  );
}
