import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, legalHead } from "../components/LegalPage";
export const Route = createFileRoute("/terms")({
  head: ctx => legalHead("terms", ctx),
  component: () => <LegalPage kind="terms" />,
});
