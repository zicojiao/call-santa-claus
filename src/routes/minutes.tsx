import { createFileRoute, redirect } from "@tanstack/react-router";
import { localizedPath } from "../lib/locale-path";

export const Route = createFileRoute("/minutes")({
  beforeLoad: ({ context }) => {
    throw redirect({ href: localizedPath(context.locale(), "/"), statusCode: 308, replace: true });
  },
});
