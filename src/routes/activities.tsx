import { createFileRoute, redirect } from '@tanstack/react-router';

// Retired games page: old bookmarks return to the core calling experience.
export const Route = createFileRoute('/activities')({
  // Keep the query so old campaign and QA links retain attribution.
  beforeLoad: ({ location }) => { throw redirect({ to: '/', search: location.search as never, statusCode: 308, replace: true }); },
});
