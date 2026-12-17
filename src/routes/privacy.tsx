import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, legalHead } from "../components/LegalPage";
export const Route = createFileRoute("/privacy")({
  head: ctx => legalHead("privacy", ctx),
  component: () => <LegalPage kind="privacy" />,
});
