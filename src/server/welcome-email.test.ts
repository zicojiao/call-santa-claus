import { expect, it, vi } from "vitest";
import { addUser, memoryD1 } from "../test/memory-d1";
import { supportedLocales } from "../i18n";
import { site } from "../lib/site";
import { welcomeMessage } from "./welcome-template";
import { deliverWelcomeEmails, queueWelcomeEmail } from "./welcome-email";

it("renders localized HTML and plain text, with a readable default and a dark palette", async () => {
  for (const locale of supportedLocales) {
    const { subject, text, html } = await welcomeMessage(locale);
    expect(subject).not.toContain("gift.");
    expect(html).toContain(`lang="${locale}"`);
    expect(html).toContain("prefers-color-scheme: dark");
    expect(html).toContain("background-color:#fffdf7");
    expect(html).toContain("background-color:#21372d");
    expect(html.length).toBeLessThan(100_000);
    expect(text).toContain(site.origin);
    expect(text).toContain("#send-a-call");
  }
});

it("waits for verification, retries with the same key, and sends once across logins and overlapping jobs", async () => {
  const env = { DB: memoryD1(), EMAIL_FROM: "Example <mail@example.com>", RESEND_API_KEY: "test" };
  const id = await addUser(env.DB);
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValue(Response.json({ id: "welcome" }));
  await queueWelcomeEmail(env.DB, id, new Headers({ cookie: "ui_lang=fr" }));
  await deliverWelcomeEmails(env, send);
  expect(send).not.toHaveBeenCalled();
  await env.DB.prepare("UPDATE user SET email_verified=1 WHERE id=?").bind(id).run();
  await deliverWelcomeEmails(env, send);
  await queueWelcomeEmail(env.DB, id);
  await env.DB.prepare("UPDATE welcome_email SET next_attempt=0 WHERE user_id=?").bind(id).run();
  await Promise.all([deliverWelcomeEmails(env, send), deliverWelcomeEmails(env, send)]);
  await queueWelcomeEmail(env.DB, id);
  await deliverWelcomeEmails(env, send);
  expect(send).toHaveBeenCalledTimes(2);
  for (const [, init] of send.mock.calls) {
    expect(new Headers(init!.headers).get("Idempotency-Key")).toBe("welcome-v1/" + id);
    expect(JSON.parse(String(init!.body))).toMatchObject({ subject: "Bienvenue sur Call Santa Claus", to: ["user-1@example.com"] });
  }
  expect(await env.DB.prepare("SELECT attempts, sent_at FROM welcome_email").first()).toEqual({ attempts: 2, sent_at: expect.any(Number) });
});
