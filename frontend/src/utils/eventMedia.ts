export interface CategoryMeta {
  label: string;
  image: string;
  badgeClass: string;
  aliases: string[];
}

const CATEGORY_CATALOG: CategoryMeta[] = [
  {
    label: 'Music',
    image: '/images/event-music.jpg',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
    aliases: ['concert', 'music', 'festival'],
  },
  {
    label: 'Sports',
    image: '/images/event-sports.jpg',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    aliases: ['sports', 'sport'],
  },
  {
    label: 'Technology',
    image: '/images/event-tech.jpg',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
    aliases: ['conference', 'technology', 'tech'],
  },
  {
    label: 'Workshops',
    image: '/images/event-workshop.jpg',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    aliases: ['workshop', 'workshops'],
  },
  {
    label: 'Theatre',
    image: '/images/event-theatre.jpg',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    aliases: ['theatre', 'theater'],
  },
];

export function getEventImage(category: string): string {
  const normalized = category.trim().toLowerCase();
  const match = CATEGORY_CATALOG.find((item) => item.aliases.includes(normalized));
  return match?.image ?? '/images/event-music.jpg';
}

export function getCategoryDisplayLabel(category: string): string {
  const normalized = category.trim().toLowerCase();
  const match = CATEGORY_CATALOG.find((item) => item.aliases.includes(normalized));
  if (match) return match.label;
  return normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : 'Event';
}

export function matchesCategoryFilter(eventCategory: string, selectedFilter: string): boolean {
  if (!selectedFilter || selectedFilter === 'All') {
    return true;
  }
  const normalizedEvent = eventCategory.trim().toLowerCase();
  const normalizedFilter = selectedFilter.trim().toLowerCase();
  if (normalizedEvent === normalizedFilter) {
    return true;
  }
  const catalogEntry = CATEGORY_CATALOG.find(
    (item) =>
      item.label.toLowerCase() === normalizedFilter || item.aliases.includes(normalizedFilter)
  );
  return catalogEntry ? catalogEntry.aliases.includes(normalizedEvent) : false;
}

