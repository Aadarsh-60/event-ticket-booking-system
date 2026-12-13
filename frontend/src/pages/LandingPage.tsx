import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Cpu,
  Headphones,
  LayoutDashboard,
  LogOut,
  Mail,
  Music2,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trophy,
  Wrench,
} from 'lucide-react';
import { fetchPublicEvents } from '../api/client';
import { EventCard } from '../components/EventCard';
import { useAuth } from '../context/AuthContext';
import type { EventItem } from '../types';
import {
  getCategoryDisplayLabel,
  getEventImage,
  matchesCategoryFilter,
} from '../utils/eventMedia';
import { LoginPage } from './LoginPage';

const CATEGORY_CARDS = [
  {
    name: 'Music',
    subtitle: 'Concerts & live festivals',
    icon: Music2,
    cardClass: 'bg-purple-50 text-purple-900 border-purple-200/80 hover:border-purple-300',
    iconClass: 'bg-purple-100 text-purple-700',
  },
  {
    name: 'Sports',
    subtitle: 'Matches & championships',
    icon: Trophy,
    cardClass: 'bg-emerald-50 text-emerald-900 border-emerald-200/80 hover:border-emerald-300',
    iconClass: 'bg-emerald-100 text-emerald-700',
  },
  {
    name: 'Technology',
    subtitle: 'Summits & tech conferences',
    icon: Cpu,
    cardClass: 'bg-sky-50 text-sky-900 border-sky-200/80 hover:border-sky-300',
    iconClass: 'bg-sky-100 text-sky-700',
  },
  {
    name: 'Workshops',
    subtitle: 'Hands-on learning sessions',
    icon: Wrench,
    cardClass: 'bg-amber-50 text-amber-900 border-amber-200/80 hover:border-amber-300',
    iconClass: 'bg-amber-100 text-amber-700',
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Discover',
    description:
      'Browse upcoming concerts, conferences, sports events, and workshops filtered by category or venue.',
    icon: Search,
  },
  {
    step: '02',
    title: 'Book',
    description:
      'Sign in, choose your ticket quantity, and lock in your seats with instant confirmation.',
    icon: Ticket,
  },
  {
    step: '03',
    title: 'Attend',
    description:
      'Access all confirmed tickets anytime in My Bookings and manage eligible cancellations effortlessly.',
    icon: Sparkles,
  },
];

const FAQS = [
  {
    question: 'Do I need an account to browse upcoming events?',
    answer:
      'No. Anyone can explore upcoming events, pricing, venues, and real-time seat availability freely. You only need to sign in or create an account when reserving tickets.',
  },
  {
    question: 'How does seat availability and booking confirmation work?',
    answer:
      'Ticket reservations are processed transactionally so available seats update immediately and overselling is prevented even during high demand. Your ticket price is locked at the time of booking.',
  },
  {
    question: 'Can I cancel a booking if my plans change?',
    answer:
      'Yes. Signed-in attendees can cancel any confirmed booking from My Bookings before the event starts. Cancelled seats are immediately returned to the event inventory.',
  },
  {
    question: 'How do organizers and administrators manage events?',
    answer:
      'Administrators have access to the Admin Panel to create new events, update event details, add additional seats to high-demand events, or remove events.',
  },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LandingPage({ eventsOnly = false }: { eventsOnly?: boolean }) {
  const navigate = useNavigate();
  const { user, token, logout } = useAuth();

  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSubmitted, setContactSubmitted] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    fetchPublicEvents()
      .then((data) => {
        if (active) setEvents(data);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [attempt]);

  const filterChips = useMemo(() => {
    const base = ['All', 'Music', 'Sports', 'Technology', 'Workshops'];
    const dynamic = events.map((ev) => getCategoryDisplayLabel(ev.category));
    return Array.from(new Set([...base, ...dynamic]));
  }, [events]);

  const filteredEvents = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      const catMatches = matchesCategoryFilter(ev.category, selectedCategory);
      if (!catMatches) return false;
      if (!term) return true;
      return `${ev.name} ${ev.venue} ${ev.category} ${ev.eventCode}`
        .toLowerCase()
        .includes(term);
    });
  }, [events, selectedCategory, searchQuery]);

  const visibleEvents = eventsOnly ? filteredEvents : filteredEvents.slice(0, 6);

  function handleSelectCategory(categoryName: string) {
    setSelectedCategory(categoryName);
    document.getElementById('events')?.scrollIntoView({ behavior: 'smooth' });
  }

  function handleBookRedirect(event: EventItem) {
    if (token && user) {
      navigate(`/dashboard?event=${encodeURIComponent(event.id)}`);
      return;
    }
    navigate(`/login?event=${encodeURIComponent(event.id)}`);
  }

  function handleContactSubmit(e: FormEvent) {
    e.preventDefault();
    setContactError(null);
    setContactSubmitted(false);

    if (contactName.trim().length < 2) {
      setContactError('Please enter your name (at least 2 characters).');
      return;
    }
    if (!EMAIL_PATTERN.test(contactEmail.trim())) {
      setContactError('Please enter a valid email address.');
      return;
    }
    if (contactMessage.trim().length < 10) {
      setContactError('Please enter a message of at least 10 characters.');
      return;
    }

    setContactSubmitted(true);
    setContactName('');
    setContactEmail('');
    setContactMessage('');
  }

  return (
    <div className="bg-white text-slate-900">
      {!eventsOnly && (
        <>
          {/* Split-Screen Hero + Functional Login */}
          <section
            id="home"
            className="relative overflow-hidden bg-gradient-to-br from-[#0c0d22] via-[#17163b] to-[#11132e] text-white"
          >
            <div
              className="pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full bg-indigo-600/20 blur-3xl"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute right-0 -bottom-24 h-96 w-96 rounded-full bg-violet-600/15 blur-3xl"
              aria-hidden="true"
            />

            <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-20">
              <div className="lg:col-span-7">
                <span className="inline-flex items-center gap-2 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-3.5 py-1.5 text-xs font-semibold tracking-widest text-indigo-200 uppercase">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-300" />
                  Your Next Experience Starts Here
                </span>

                <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl lg:leading-[1.08]">
                  Discover Events.{' '}
                  <span className="bg-gradient-to-r from-indigo-300 to-violet-300 bg-clip-text text-transparent">
                    Create Memories.
                  </span>
                </h1>

                <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
                  Explore concerts, conferences, sports, and live workshops with real-time seat
                  availability. Reserve your tickets in seconds and manage plans from one place.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3.5">
                  <a
                    href="#events"
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/30 transition-all hover:-translate-y-0.5 hover:bg-indigo-500"
                  >
                    Explore Events
                    <ArrowRight className="h-4 w-4" />
                  </a>
                  <a
                    href="#how-it-works"
                    className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/5 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                  >
                    Learn More
                  </a>
                </div>

                <div className="mt-8 flex flex-wrap items-center gap-6 text-xs font-medium text-slate-300">
                  <span className="inline-flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-indigo-300" />
                    Protected Reservations
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <Ticket className="h-4 w-4 text-indigo-300" />
                    Real-Time Seat Inventory
                  </span>
                </div>
              </div>

              <div className="flex justify-center lg:col-span-5 lg:justify-end" id="signin">
                {token && user ? (
                  <div className="w-full max-w-[440px] rounded-2xl border border-slate-200 bg-white p-7 text-slate-900 shadow-lg sm:p-8">
                    <div className="mb-4 flex items-center gap-2.5">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
                        <Ticket className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="text-lg font-bold tracking-tight text-slate-900">
                        EventPass
                      </span>
                    </div>
                    <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                      Welcome back, {user.name}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Signed in as {user.role === 'admin' ? 'Administrator' : 'Attendee'} ({user.email})
                    </p>
                    <div className="mt-6 space-y-3">
                      <Link
                        to={user.role === 'admin' ? '/admin' : '/dashboard'}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700"
                      >
                        <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                        {user.role === 'admin' ? 'Open Admin Dashboard' : 'Open Attendee Dashboard'}
                      </Link>
                      <Link
                        to="/bookings"
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
                      >
                        <Ticket className="h-4 w-4" aria-hidden="true" />
                        My Bookings
                      </Link>
                      <button
                        type="button"
                        onClick={() => void logout()}
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-100"
                      >
                        <LogOut className="h-4 w-4" aria-hidden="true" />
                        Sign Out
                      </button>
                    </div>
                  </div>
                ) : (
                  <LoginPage embedded />
                )}
              </div>
            </div>
          </section>

          {/* Platform Highlights Strip */}
          <section className="border-b border-slate-200 bg-white">
            <div className="mx-auto grid max-w-7xl grid-cols-1 divide-y divide-slate-100 px-4 sm:px-6 md:grid-cols-3 md:divide-x md:divide-y-0 lg:px-8">
              <div className="flex items-center gap-4 py-6 md:pr-6">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                  <ShieldCheck className="h-6 w-6" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Secure Booking</h2>
                  <p className="text-xs text-slate-500">
                    Transactional reservations protect against overselling
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4 py-6 md:px-6">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                  <Ticket className="h-6 w-6" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Instant Tickets</h2>
                  <p className="text-xs text-slate-500">
                    Immediate confirmation with locked-in booking prices
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4 py-6 md:pl-6">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                  <RotateCcw className="h-6 w-6" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Easy Cancellation</h2>
                  <p className="text-xs text-slate-500">
                    Cancel eligible upcoming bookings before the event starts
                  </p>
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      {/* Upcoming Public Events */}
      <section id="events" className="border-b border-slate-200 bg-slate-50 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <span className="text-xs font-bold tracking-widest text-indigo-600 uppercase">
                Live Schedule
              </span>
              <h2 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                {eventsOnly ? 'Explore All Upcoming Events' : 'Upcoming Events'}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Browse live availability across concerts, conferences, sports, and more.
              </p>
            </div>
            {!eventsOnly && (
              <Link
                to="/events"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
              >
                View all events
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>

          <div className="mb-7 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex flex-wrap gap-2">
              {filterChips.map((chip) => {
                const isActive = selectedCategory === chip;
                return (
                  <button
                    key={chip}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setSelectedCategory(chip)}
                    className={`rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
                      isActive
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                aria-label="Search public events"
                placeholder="Search events or venues..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          {loading ? (
            <div
              className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
              role="status"
              aria-label="Loading events"
            >
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white"
                />
              ))}
            </div>
          ) : error ? (
            <div
              role="alert"
              className="flex flex-col items-center justify-center rounded-3xl border border-rose-200 bg-white px-6 py-14 text-center"
            >
              <CircleHelp className="mb-3 h-10 w-10 text-rose-500" />
              <h3 className="text-lg font-bold text-slate-900">
                Events are temporarily unavailable
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Please check that the backend service is running and try again.
              </p>
              <button
                type="button"
                onClick={() => setAttempt((prev) => prev + 1)}
                className="mt-5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Try again
              </button>
            </div>
          ) : visibleEvents.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <CalendarDays className="mb-3 h-10 w-10 text-slate-400" />
              <h3 className="text-lg font-bold text-slate-900">No upcoming events found</h3>
              <p className="mt-1 text-sm text-slate-500">
                Try selecting a different category or clearing your search query.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setSearchQuery('');
                }}
                className="mt-4 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {visibleEvents.map((event) => (
                <div
                  key={event.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition-all duration-200 hover:-translate-y-1 hover:border-indigo-200 hover:shadow-lg"
                >
                  <div className="relative h-44 overflow-hidden bg-slate-900">
                    <img
                      src={getEventImage(event.category)}
                      alt={event.name}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="flex-1 [&>article]:h-full [&>article]:rounded-none [&>article]:border-0 [&>article]:shadow-none [&>article]:hover:translate-y-0">
                    <EventCard event={event} onBook={handleBookRedirect} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {!eventsOnly && (
        <>
          {/* Event Categories */}
          <section id="categories" className="bg-white py-16">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="mb-8">
                <span className="text-xs font-bold tracking-widest text-indigo-600 uppercase">
                  Curated Genres
                </span>
                <h2 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                  Explore by Category
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Jump directly to the experiences that match your interests.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {CATEGORY_CARDS.map(({ name, subtitle, icon: Icon, cardClass, iconClass }) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => handleSelectCategory(name)}
                    className={`group flex items-center gap-4 rounded-2xl border p-5 text-left transition-all hover:-translate-y-1 hover:shadow-md ${cardClass}`}
                  >
                    <span
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${iconClass}`}
                    >
                      <Icon className="h-6 w-6" />
                    </span>
                    <div className="flex-1">
                      <span className="block text-base font-bold">{name}</span>
                      <span className="block text-xs opacity-75">{subtitle}</span>
                    </div>
                    <ArrowRight className="h-4 w-4 opacity-60 transition-transform group-hover:translate-x-1" />
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* How It Works */}
          <section id="how-it-works" className="border-t border-slate-200 bg-slate-50 py-16">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="mx-auto mb-10 max-w-2xl text-center">
                <span className="text-xs font-bold tracking-widest text-indigo-600 uppercase">
                  How EventPass Works
                </span>
                <h2 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                  From browsing to being there
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  Reserve your seats in three straightforward steps.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                {HOW_IT_WORKS_STEPS.map(({ step, title, description, icon: Icon }) => (
                  <article
                    key={title}
                    className="relative rounded-2xl border border-slate-200 bg-white p-7 shadow-xs"
                  >
                    <span className="absolute top-5 right-6 text-3xl font-extrabold text-indigo-100">
                      {step}
                    </span>
                    <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                      <Icon className="h-6 w-6" />
                    </span>
                    <h3 className="mt-5 text-xl font-bold text-slate-900">{title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{description}</p>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* About Us */}
          <section id="about" className="bg-indigo-50/60 py-16">
            <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:gap-14 lg:px-8">
              <div className="overflow-hidden rounded-3xl border border-indigo-100 bg-white shadow-lg">
                <img
                  src="/images/about-crowd.jpg"
                  alt="Attendees enjoying a live outdoor event"
                  className="h-72 w-full object-cover sm:h-80"
                />
              </div>

              <div>
                <span className="text-xs font-bold tracking-widest text-indigo-600 uppercase">
                  About Us
                </span>
                <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                  Connecting people through live experiences.
                </h2>
                <p className="mt-4 text-base leading-relaxed text-slate-600">
                  EventPass is built to make discovering upcoming events, reserving seats, and
                  managing bookings clear and reliable. Attendees see real seat counts and
                  transparent pricing, while organizers maintain full control over event schedules
                  and capacity.
                </p>
                <a
                  href="#events"
                  className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Browse upcoming events
                  <ArrowRight className="h-4 w-4" />
                </a>
              </div>
            </div>
          </section>

          {/* FAQ Accordion */}
          <section id="faq" className="bg-white py-16">
            <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
              <div className="lg:col-span-4">
                <span className="text-xs font-bold tracking-widest text-indigo-600 uppercase">
                  FAQ
                </span>
                <h2 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">
                  Frequently asked questions
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  Everything you need to know about booking, availability, and cancellations.
                </p>
              </div>

              <div className="divide-y divide-slate-200 border-t border-b border-slate-200 lg:col-span-8">
                {FAQS.map((item, idx) => {
                  const isOpen = openFaqIndex === idx;
                  return (
                    <div key={item.question} className="py-4">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                        className="flex w-full items-center justify-between gap-4 text-left text-base font-semibold text-slate-900 hover:text-indigo-700"
                      >
                        <span>{item.question}</span>
                        <ChevronDown
                          className={`h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 ${
                            isOpen ? 'rotate-180 text-indigo-600' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <p className="mt-3 text-sm leading-relaxed text-slate-600">{item.answer}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Contact Us Section with Validation */}
          <section id="contact" className="border-t border-slate-200 bg-slate-50 py-16">
            <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
              <div className="lg:col-span-5">
                <span className="text-xs font-bold tracking-widest text-indigo-600 uppercase">
                  Contact Us
                </span>
                <h2 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">
                  Questions about a booking or event?
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  Reach out to our team for event inquiries, group bookings, or account assistance.
                </p>

                <div className="mt-6 space-y-3">
                  <a
                    href="#faq"
                    className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm transition-colors hover:border-indigo-200"
                  >
                    <Headphones className="h-5 w-5 text-indigo-600" />
                    <div>
                      <p className="font-semibold text-slate-900">Booking &amp; Cancellation Help</p>
                      <p className="text-xs text-slate-500">Review common answers in our FAQ</p>
                    </div>
                  </a>
                  <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
                    <Mail className="h-5 w-5 text-indigo-600" />
                    <div>
                      <p className="font-semibold text-slate-900">Direct Support</p>
                      <p className="text-xs text-slate-500">support@eventbooking.local</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 lg:col-span-7">
                {contactError && (
                  <div
                    role="alert"
                    className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
                  >
                    {contactError}
                  </div>
                )}

                {contactSubmitted && (
                  <div
                    role="status"
                    className="mb-4 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
                  >
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                    <span>
                      Thank you for reaching out! Our team has received your inquiry.
                    </span>
                  </div>
                )}

                <form onSubmit={handleContactSubmit} noValidate className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="contact-name"
                        className="mb-1.5 block text-sm font-medium text-slate-700"
                      >
                        Your Name
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        placeholder="Jane Doe"
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="contact-email"
                        className="mb-1.5 block text-sm font-medium text-slate-700"
                      >
                        Contact Email
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        placeholder="jane@example.com"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="contact-message"
                      className="mb-1.5 block text-sm font-medium text-slate-700"
                    >
                      Message
                    </label>
                    <textarea
                      id="contact-message"
                      rows={4}
                      placeholder="How can we help with your upcoming event or booking?"
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>

                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
                  >
                    <Send className="h-4 w-4" />
                    Send Message
                  </button>
                </form>
              </div>
            </div>
          </section>

          {/* CTA Banner */}
          <section className="bg-gradient-to-r from-indigo-600 to-violet-600 py-14 text-center text-white">
            <div className="mx-auto max-w-3xl px-4 sm:px-6">
              <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
                Ready for your next experience?
              </h2>
              <p className="mt-2 text-base text-indigo-100">
                Discover exciting upcoming events and reserve your seats in seconds.
              </p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <a
                  href="#events"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-indigo-700 shadow-md transition-transform hover:-translate-y-0.5"
                >
                  Browse Events
                  <ArrowRight className="h-4 w-4" />
                </a>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-semibold text-white hover:bg-white/20"
                >
                  Create Account
                </Link>
              </div>
            </div>
          </section>
        </>
      )}

      {/* Professional Footer */}
      <footer className="bg-[#0d0e24] py-12 text-slate-300">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="lg:col-span-2">
              <Link to="/" className="inline-flex items-center gap-2 text-lg font-extrabold text-white">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <Ticket className="h-4 w-4" />
                </span>
                EventPass
              </Link>
              <p className="mt-3 max-w-sm text-sm text-slate-400">
                Your gateway to unforgettable concerts, conferences, sports finals, and live
                experiences.
              </p>
            </div>

            <div>
              <h3 className="text-sm font-bold text-white">Quick Links</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-400">
                <li>
                  <Link to="/" className="hover:text-white">
                    Home
                  </Link>
                </li>
                <li>
                  <Link to="/events" className="hover:text-white">
                    Explore Events
                  </Link>
                </li>
                <li>
                  <Link to="/#about" className="hover:text-white">
                    About Us
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-bold text-white">Support</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-400">
                <li>
                  <Link to="/#contact" className="hover:text-white">
                    Contact Us
                  </Link>
                </li>
                <li>
                  <Link to="/#faq" className="hover:text-white">
                    FAQs
                  </Link>
                </li>
                <li>
                  <Link to="/login" className="hover:text-white">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="hover:text-white">
                    Register
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-slate-500 sm:flex-row">
            <p>&copy; {new Date().getFullYear()} EventPass. All rights reserved.</p>
            <p>Built for seamless event discovery and reliable booking.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
