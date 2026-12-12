import { useState, type FormEvent } from 'react';
import { Search, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { EventSearchParams } from '../types';

interface SearchFiltersProps {
  onSearch: (params: EventSearchParams) => void;
  onReset: () => void;
}

const INITIAL_FILTERS: EventSearchParams = {
  name: '',
  venue: '',
  category: '',
  startDate: '',
  endDate: '',
  minPrice: '',
  maxPrice: '',
};

export function SearchFilters({ onSearch, onReset }: SearchFiltersProps) {
  const [filters, setFilters] = useState<EventSearchParams>(INITIAL_FILTERS);
  const [showAdvanced, setShowAdvanced] = useState(false);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSearch(filters);
  }

  function handleClear() {
    setFilters(INITIAL_FILTERS);
    onReset();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            aria-label="Event name"
            placeholder="Search by event name..."
            value={filters.name ?? ''}
            onChange={(e) => setFilters((f) => ({ ...f, name: e.target.value }))}
            className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <input
          type="text"
          aria-label="Venue"
          placeholder="Filter by venue..."
          value={filters.venue ?? ''}
          onChange={(e) => setFilters((f) => ({ ...f, venue: e.target.value }))}
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        />

        <select
          aria-label="Category"
          value={filters.category ?? ''}
          onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        >
          <option value="">All Categories</option>
          <option value="concert">Concert</option>
          <option value="conference">Conference</option>
          <option value="sports">Sports</option>
          <option value="theatre">Theatre</option>
        </select>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            className="flex-1 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            Apply Filters
          </button>
          <button
            type="button"
            onClick={() => setShowAdvanced((s) => !s)}
            aria-label="Toggle advanced filters"
            className="inline-flex items-center justify-center rounded-xl border border-slate-300 p-2.5 text-slate-600 hover:bg-slate-50"
            title="Date & Price Filters"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleClear}
            aria-label="Reset filters"
            className="inline-flex items-center justify-center rounded-xl border border-slate-300 p-2.5 text-slate-600 hover:bg-slate-50"
            title="Reset Filters"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {showAdvanced && (
        <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">From Date</label>
            <input
              type="date"
              aria-label="Start date"
              value={filters.startDate ?? ''}
              onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">To Date</label>
            <input
              type="date"
              aria-label="End date"
              value={filters.endDate ?? ''}
              onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Min Price ($)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              aria-label="Min price"
              placeholder="0"
              value={filters.minPrice ?? ''}
              onChange={(e) => setFilters((f) => ({ ...f, minPrice: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Max Price ($)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              aria-label="Max price"
              placeholder="500"
              value={filters.maxPrice ?? ''}
              onChange={(e) => setFilters((f) => ({ ...f, maxPrice: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      )}
    </form>
  );
}

