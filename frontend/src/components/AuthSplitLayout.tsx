import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, Ticket, type LucideIcon } from 'lucide-react';

export interface AuthHighlight {
  label: string;
  icon: LucideIcon;
}

interface AuthSplitLayoutProps {
  backgroundSrc: string;
  badgeText: string;
  headline: string;
  subtitle: string;
  highlights?: AuthHighlight[];
  showTopBackLink?: boolean;
  children: ReactNode;
}

export function AuthSplitLayout({
  backgroundSrc,
  badgeText,
  headline,
  subtitle,
  highlights,
  showTopBackLink = false,
  children,
}: AuthSplitLayoutProps) {
  return (
    <section className="relative min-h-[calc(100vh-65px)] overflow-hidden bg-neutral-950">
      <img
        data-testid="auth-bg-image"
        src={backgroundSrc}
        alt=""
        aria-hidden="true"
        loading="eager"
        decoding="async"
        className="absolute inset-0 h-full w-full object-cover object-center"
      />
      <div className="absolute inset-0 bg-neutral-950/55" aria-hidden="true" />
      <div
        className="absolute inset-0 bg-gradient-to-r from-neutral-950/80 via-neutral-950/45 to-neutral-950/30"
        aria-hidden="true"
      />

      <div className="relative z-10 mx-auto grid min-h-[calc(100vh-65px)] max-w-7xl grid-cols-1 items-center gap-10 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-14">
        <div className="text-white lg:col-span-6 xl:col-span-7">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-neutral-950/45 px-3.5 py-1.5 text-xs font-semibold tracking-wider text-white/95 uppercase backdrop-blur-xs">
            <Ticket className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
            <span>{badgeText}</span>
          </span>

          <h1 className="mt-5 max-w-xl text-3xl font-bold tracking-tight text-white sm:text-5xl lg:leading-[1.1]">
            {headline}
          </h1>

          <p className="mt-4 max-w-lg text-base leading-relaxed text-neutral-200 sm:text-lg">
            {subtitle}
          </p>

          {highlights && highlights.length > 0 && (
            <ul className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm font-medium text-neutral-100">
              {highlights.map(({ label, icon: Icon }) => (
                <li key={label} className="inline-flex items-center gap-2">
                  <Icon className="h-4 w-4 text-indigo-300" aria-hidden="true" />
                  <span>{label}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-col items-center lg:col-span-6 lg:items-end xl:col-span-5">
          <div className="w-full max-w-[440px]">
            {showTopBackLink && (
              <div className="mb-3">
                <Link
                  to="/"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-white/90 transition-colors hover:text-white"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back to Home</span>
                </Link>
              </div>
            )}
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}

interface AuthPasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete: string;
  minLength?: number;
  labelRightSlot?: ReactNode;
}

export function AuthPasswordField({
  id,
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  minLength,
  labelRightSlot,
}: AuthPasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label htmlFor={id} className="block text-sm font-medium text-slate-700">
          {label}
        </label>
        {labelRightSlot}
      </div>
      <div className="relative">
        <Lock
          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          required
          minLength={minLength}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-10 pl-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
        />
        <button
          type="button"
          aria-label={visible ? 'Hide secret characters' : 'Show secret characters'}
          aria-pressed={visible}
          aria-controls={id}
          onClick={() => setVisible((prev) => !prev)}
          className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition-colors hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}

