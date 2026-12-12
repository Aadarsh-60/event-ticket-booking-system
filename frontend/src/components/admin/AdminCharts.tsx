import { BarChart3, PieChart } from 'lucide-react';
import type { BookingTrendItem, CategoryDistributionItem } from '../../types';

const CATEGORY_COLORS: Record<string, string> = {
  concert: 'bg-indigo-600',
  conference: 'bg-sky-500',
  sports: 'bg-emerald-500',
  theatre: 'bg-amber-500',
  workshop: 'bg-violet-500',
};

export function BookingTrendsChart({ trends }: { trends: BookingTrendItem[] }) {
  const maxTickets = Math.max(1, ...trends.map((t) => Math.max(t.ticketsBooked, 1)));

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <BarChart3 className="h-4 w-4 text-indigo-600" />
            Booking Trends
          </h3>
          <p className="text-xs text-slate-500">Confirmed tickets booked by date (UTC)</p>
        </div>
        <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
          {trends.length} {trends.length === 1 ? 'day' : 'days'}
        </span>
      </div>

      {trends.length === 0 ? (
        <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-500">
          No booking activity recorded yet.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex h-44 items-end gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-4 pt-6 pb-3">
            {trends.slice(-10).map((item) => {
              const heightPct = Math.max(12, Math.round((item.ticketsBooked / maxTickets) * 100));
              return (
                <div
                  key={item.date}
                  className="group flex flex-1 flex-col items-center justify-end gap-1.5"
                >
                  <span className="text-[11px] font-bold text-slate-700">
                    {item.ticketsBooked}
                  </span>
                  <div className="flex h-28 w-full max-w-12 items-end justify-center">
                    <div
                      title={`${item.date}: ${item.ticketsBooked} tickets ($${item.bookingValue.toFixed(2)})`}
                      style={{ height: `${heightPct}%` }}
                      className="w-full rounded-t-lg bg-gradient-to-t from-indigo-600 to-violet-500 transition-all duration-300 group-hover:from-indigo-500 group-hover:to-violet-400"
                    />
                  </div>
                  <span className="truncate text-[10px] font-medium text-slate-500">
                    {item.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>Bars represent confirmed tickets booked per day</span>
            <span className="font-semibold text-slate-700">
              Total Confirmed Value: $
              {trends.reduce((sum, t) => sum + t.bookingValue, 0).toFixed(2)}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

export function CategoryDistributionChart({
  categories,
}: {
  categories: CategoryDistributionItem[];
}) {
  const totalEvents = Math.max(
    1,
    categories.reduce((sum, c) => sum + c.eventCount, 0)
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <PieChart className="h-4 w-4 text-indigo-600" />
            Category Distribution
          </h3>
          <p className="text-xs text-slate-500">Events &amp; booked seats across categories</p>
        </div>
      </div>

      {categories.length === 0 ? (
        <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-500">
          No event categories available yet.
        </div>
      ) : (
        <div className="space-y-4">
          {categories.map((cat) => {
            const pct = Math.round((cat.eventCount / totalEvents) * 100);
            const barColor =
              CATEGORY_COLORS[cat.category.toLowerCase()] ?? 'bg-slate-600';
            return (
              <div key={cat.category} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold capitalize text-slate-800">{cat.category}</span>
                  <span className="text-xs font-medium text-slate-500">
                    {cat.eventCount} {cat.eventCount === 1 ? 'event' : 'events'} •{' '}
                    {cat.bookedSeats} booked • ${cat.bookingValue.toFixed(2)}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    style={{ width: `${pct}%` }}
                    className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

