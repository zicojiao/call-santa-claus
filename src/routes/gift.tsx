import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "../lib/seo";
import { GiftCall } from "../components/GiftCall";
import "../gift.css";

/** Legacy long links: /gift?g=<token>#<gift>. Generic, name-free metadata; the page is not indexed. */
export const Route = createFileRoute("/gift")({
  head: ctx => pageHead("gift", ctx),
  component: GiftCall,
});
