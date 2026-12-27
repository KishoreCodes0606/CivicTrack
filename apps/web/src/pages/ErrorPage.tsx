import { CircleAlert, SearchX } from 'lucide-react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { EmptyState } from '../components/ui/EmptyState';

export const NotFoundPage = () => (
  <main className="mx-auto max-w-lg p-4">
    <EmptyState icon={SearchX} title="Page not found" description="The address may be mistyped, or the page has moved."
      action={<Link to="/" className="font-medium text-civic-700 underline">Go to the start page</Link>} />
  </main>
);

export const ErrorPage = () => {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;
  return (
    <main role="alert" className="mx-auto max-w-lg p-4">
      <EmptyState icon={CircleAlert} title="This page failed to load" description="Reload the page. If it fails again, try later."
        action={<a href="/" className="font-medium text-civic-700 underline">Reload CivicTrack</a>} />
    </main>
  );
};
