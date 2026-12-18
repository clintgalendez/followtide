import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';

/** Sets the document title for the current page. */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Followtide`;
  }, [title]);
}

/** Moves focus to an element; used instead of `#id` links so they also work under hash routing. */
export function focusById(id: string) {
  document.getElementById(id)?.focus();
}

export function Layout() {
  const main = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const firstRender = useRef(true);

  // After client-side navigation, move focus to the new page so screen readers announce it.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    main.current?.focus();
  }, [pathname]);

  return (
    <>
      <a
        className="skip-link"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          focusById('main');
        }}
      >
        Skip to main content
      </a>
      <header className="site-header">
        {import.meta.env.MODE === 'demo' && (
          <p className="demo-banner">
            <strong>Demo:</strong> this runs entirely in your browser with made-up data. Nothing is
            really sent, and reloading the page starts over.
          </p>
        )}
        <div className="container header-inner">
          <Link to="/" className="brand">
            <svg aria-hidden="true" viewBox="0 0 32 32" width="28" height="28">
              <rect width="32" height="32" rx="7" fill="currentColor" />
              <path
                d="M5 19c3.5-4 7-4 10.5 0s7 4 11.5 0M5 12c3.5-4 7-4 10.5 0s7 4 11.5 0"
                fill="none"
                stroke="#fff"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
            Followtide
          </Link>
          <nav aria-label="Main">
            <ul className="nav-list">
              <li>
                <NavLink to="/" end>
                  Overview
                </NavLink>
              </li>
              <li>
                <NavLink to="/leads">Leads</NavLink>
              </li>
              <li>
                <NavLink to="/sequences">Sequences</NavLink>
              </li>
              <li>
                <NavLink to="/messages">Messages</NavLink>
              </li>
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" ref={main} tabIndex={-1} className="container">
        <Outlet />
      </main>
    </>
  );
}
