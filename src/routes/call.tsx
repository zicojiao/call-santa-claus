import { createFileRoute, redirect } from '@tanstack/react-router';

// Retire the direct call page while honoring older bookmarks and installed apps.
export const Route = createFileRoute('/call')({
  beforeLoad: ({ location }) => {
    throw redirect({ to: '/', search: location.search as never, statusCode: 308, replace: true });
  },
});
