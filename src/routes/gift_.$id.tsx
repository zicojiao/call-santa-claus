import { createFileRoute } from "@tanstack/react-router";
import { GiftCall } from "../components/GiftCall";
import { GiftPhoneLoading } from "../components/GiftPhoneLoading";
import { loadSharedGift } from "../lib/shared-gift";
import { giftLinkHead } from "../lib/seo";
import "../gift.css";

/**
 * Short gift links: /gift/<id> (and /<lang>/gift/<id>). The server looks the id up (rate limited)
 * and the head carries a personal link preview: the child's first name and the sender only.
 */
export const Route = createFileRoute("/gift_/$id")({
  loader: ({ params }) => loadSharedGift({ data: params.id }),
  pendingComponent: GiftPhoneLoading,
  pendingMs: 0,
  pendingMinMs: 0,
  staleTime: Infinity,
  shouldReload: false,
  head: ({ loaderData }) => giftLinkHead(loaderData),
  component: SharedGiftPage,
});

function SharedGiftPage() {
  const shared = Route.useLoaderData();
  return <GiftCall shared={shared} />;
}
