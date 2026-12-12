import { Calendar, MapPin, Ticket, Users } from 'lucide-react';
import type { EventItem } from '../types';

interface EventCardProps {
  event: EventItem;
  onBook: (event: EventItem) => void;
  imageSrc?: string;
  layout?: 'grid' | 'list';
}

const CATEGORY_STYLES: Record<string, string> = {
  concert: 'bg-purple-100 text-purple-800 border-purple-200',
  conference: 'bg-sky-100 text-sky-800 border-sky-200',
  sports: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  theatre: 'bg-amber-100 text-amber-800 border-amber-200',
  workshop: 'bg-indigo-100 text-indigo-800 border-indigo-200',
};

export function EventCard({
  event,
  onBook,
  imageSrc,
  layout = 'grid',
}: EventCardProps) {
  const now = new Date();
  const eventDate = new Date(event.dateTime);
  const hasStarted = eventDate <= now;
  const isSoldOut = event.seatsAvailable <= 0;
  const isDisabled = hasStarted || isSoldOut;

  const categoryStyle =
    CATEGORY_STYLES[event.category.toLowerCase()] ??
    'bg-slate-100 text-slate-700 border-slate-200';

  const formattedDate = eventDate.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const formattedTime = eventDate.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const isList = layout === 'list';

  return (
    <article
      className={`group flex overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md ${
        isList ? 'flex-col sm:flex-row' : 'flex-col justify-between'
      }`}
    >
      {imageSrc && (
        <div
          className={`relative overflow-hidden bg-slate-900 ${
            isList ? 'h-48 sm:h-auto sm:w-64 sm:shrink-0' : 'h-44 w-full'
          }`}
        >
          <img
            src={imageSrc}
            alt={event.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
          <span
            className={`absolute top-3 left-3 inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize shadow-xs ${categoryStyle}`}
          >
            {event.category}
          </span>
        </div>
      )}

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <div className="mb-3 flex items-center justify-between gap-2">
            {!imageSrc ? (
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${categoryStyle}`}
              >
                {event.category}
              </span>
            ) : (
              <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                {event.category}
              </span>
            )}
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-600">
              {event.eventCode}
            </span>
          </div>

          <h3 className="mb-3 line-clamp-2 text-lg font-bold text-slate-900 group-hover:text-indigo-700">
            {event.name}
          </h3>

          <div className="space-y-2 text-sm text-slate-600">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 shrink-0 text-indigo-500" />
              <span>
                {formattedDate} at {formattedTime}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 shrink-0 text-indigo-500" />
              <span className="truncate">{event.venue}</span>
            </div>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 shrink-0 text-indigo-500" />
              <span
                className={`font-medium ${
                  isSoldOut
                    ? 'text-rose-600'
                    : event.seatsAvailable <= 15
                      ? 'text-amber-600'
                      : 'text-emerald-700'
                }`}
              >
                {isSoldOut ? 'Sold out' : `${event.seatsAvailable} seats left`}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Ticket Price
            </p>
            <p className="text-xl font-extrabold text-slate-900">
              ${event.ticketPrice.toFixed(2)}
            </p>
          </div>

          <button
            type="button"
            disabled={isDisabled}
            onClick={() => onBook(event)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
              isDisabled
                ? 'cursor-not-allowed bg-slate-100 text-slate-400'
                : 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2'
            }`}
          >
            <Ticket className="h-4 w-4" />
            {hasStarted ? 'Already Started' : isSoldOut ? 'Sold Out' : 'Book Tickets'}
          </button>
        </div>
      </div>
    </article>
  );
}
