import { Link, useRouteError } from 'react-router';
import { usePageTitle } from '../components/layout.tsx';

export function NotFoundPage() {
  usePageTitle('Page not found');
  return (
    <>
      <h1>Page not found</h1>
      <p>
        Check the address, or go to the <Link to="/leads">leads list</Link>.
      </p>
    </>
  );
}

/** Shown when rendering a route throws; keeps the error out of the UI and offers a way back. */
export function RouteErrorPage() {
  const error = useRouteError();
  console.error(error);
  return (
    <main className="container">
      <h1>Something went wrong</h1>
      <p>
        The page could not be shown. <a href="/">Go to the start page</a>.
      </p>
    </main>
  );
}
