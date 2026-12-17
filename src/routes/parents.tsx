import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/parents")({
  beforeLoad: ({ location }) => {
    throw redirect({ to: "/privacy", hash: "manage-data", search: location.search as never, statusCode: 308, replace: true });
  },
});
