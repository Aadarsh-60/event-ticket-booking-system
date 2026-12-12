import { Link } from 'react-router-dom';
import { Ticket } from 'lucide-react';

export function SiteFooter({ authenticated = false }: { authenticated?: boolean }) {
  return (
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
            <h3 className="text-sm font-bold text-white">Explore</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-400">
              <li>
                <Link to="/" className="hover:text-white">
                  {authenticated ? 'Explore Events' : 'Home'}
                </Link>
              </li>
              <li>
                <Link to={authenticated ? '/bookings' : '/events'} className="hover:text-white">
                  {authenticated ? 'My Bookings' : 'Browse Events'}
                </Link>
              </li>
              <li>
                <Link to={authenticated ? '/profile' : '/#about'} className="hover:text-white">
                  {authenticated ? 'My Profile' : 'About Us'}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-bold text-white">Support</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-400">
              <li>
                <a href="#faq" className="hover:text-white">
                  FAQs
                </a>
              </li>
              <li>
                <a href={authenticated ? '#support' : '#contact'} className="hover:text-white">
                  Contact Support
                </a>
              </li>
              {!authenticated && (
                <>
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
                </>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-slate-500 sm:flex-row">
          <p>&copy; {new Date().getFullYear()} EventPass. All rights reserved.</p>
          <p>Built for seamless event discovery and reliable booking.</p>
        </div>
      </div>
    </footer>
  );
}

