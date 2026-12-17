import handler from "@tanstack/react-start/server-entry";
import { env as bindings } from "cloudflare:workers";
import { giftOgResponse } from "./server/gift-links";
import { deliverWelcomeEmails } from "./server/welcome-email";
import { purgeExpiredContent } from "./server/gift-ledger";
import { reviewLifetime } from "./server/gift-review";
import { isShortId } from "./lib/short-id";
import { videoStub, videoError, type VideoBindings } from "./server/gift-video-media";
export { GiftVideo } from "./server/gift-video";
export { GiftAudio } from "./server/gift-audio";
export { ElevenLabsRotation } from "./server/elevenlabs-rotation";
export { Family } from "./server/family";

// Personal share images of short gift links: /og/gift/<id>.jpg
const OG_IMAGE = /^\/og\/gift\/([^/]+)\.jpg$/;

export default {
  fetch(request: Request, env: unknown, ctx: ExecutionContext) {
    const url = new URL(request.url);
    const source = /^\/api\/gift\/video-source\/([a-zA-Z0-9_-]{22})\/([0-9a-f-]{36}\.wav)$/.exec(url.pathname);
    if (source && (request.method === "GET" || request.method === "HEAD")) {
      return videoStub(env as VideoBindings, source[1])?.fetch("https://video/source/" + source[2], { method: request.method }) ?? videoError(404);
    }
    const match = OG_IMAGE.exec(url.pathname);
    if (match && isShortId(match[1]) && (request.method === "GET" || request.method === "HEAD")) return giftOgResponse(request, match[1], ctx);
    return (handler.fetch as (request: Request, env: unknown, ctx: ExecutionContext) => Promise<Response>)(request, env, ctx);
  },
  /** Daily: erase the content of expired gift links (see wrangler `triggers`). */
  async scheduled(_controller: ScheduledController, _env: unknown, ctx: ExecutionContext) {
    const env = bindings as unknown as { DB: D1Database; RESEND_API_KEY?: string; EMAIL_FROM?: string };
    if (_controller.cron === "*/5 * * * *") {
      ctx.waitUntil(deliverWelcomeEmails(env));
      return;
    }
    const { DB } = env;
    ctx.waitUntil(purgeExpiredContent(DB).then(count => console.log("expired gift content erased", count)));
    ctx.waitUntil(DB.prepare("DELETE FROM gift_review_submission WHERE created_at < ?").bind(Date.now()-reviewLifetime).run());
  },
};
