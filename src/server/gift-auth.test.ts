import { afterEach, expect, it, vi } from "vitest";
import { addUser, memoryD1 } from "../test/memory-d1";
import { getAuth } from "./auth";
import { MAGIC_LINK_SECONDS } from "./login-email";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
it("signs a sender in via a single-use 15-minute email link, preserving the form callback", async () => {
  const origin = "http://127.0.0.1:5178";
  const db = memoryD1();
  await addUser(db);
  const auth = getAuth({ DB: db, SESSION_SECRET: "a-test-only-secret-of-at-least-32-characters", EMAIL_FROM: "Example <mail@example.com>", RESEND_API_KEY: "test-only" }, origin);
  const messages: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url !== "https://api.resend.com/emails") throw Error("Unexpected external request");
    const body = JSON.parse(init.body as string);
    messages.push(body.text);
    return Response.json({ id: "test-only" });
  });
  const callbackURL = origin + "/fr?resume=gift#send-a-call";
  const requestLink = () => auth.handler(new Request(origin + "/api/auth/sign-in/magic-link", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ email: "user-1@example.com", callbackURL }),
  }));
  expect((await requestLink()).ok).toBe(true);
  const link = messages[0].split("\n").find(line => line.startsWith(origin))!;
  const response = await auth.handler(new Request(link, { headers: { "Accept-Language": "fr" } }));
  expect(await db.prepare("SELECT user_id, locale FROM welcome_email").first()).toEqual({ user_id: "user-1", locale: "fr" });
  expect(response.headers.get("location")).toBe(callbackURL);
  expect(response.headers.get("set-cookie")).toMatch(/session_token=/);
  const cookie = response.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  const session = await auth.api.getSession({ headers: new Headers({ Cookie: cookie }) });
  expect(session?.user.email).toBe("user-1@example.com");
  const replay = await auth.handler(new Request(link));
  expect(replay.headers.get("set-cookie")).toBeNull();
  expect(replay.headers.get("location")).toContain("INVALID_TOKEN");
  expect((await requestLink()).ok).toBe(true);
  const stale = messages[1].split("\n").find(line => line.startsWith(origin))!;
  vi.useFakeTimers();
  vi.setSystemTime(Date.now() + 1000 * (MAGIC_LINK_SECONDS + 2));
  const expired = await auth.handler(new Request(stale));
  expect(expired.headers.get("set-cookie")).toBeNull();
  expect(new URL(expired.headers.get("location")!).searchParams.get("error")).toBe("INVALID_TOKEN");
});

it("requests Google's profile and refreshes the sender's picture on returning sign-ins", async () => {
  const origin = "http://127.0.0.1:5178";
  const auth = getAuth({
    DB: memoryD1(), SESSION_SECRET: "a-test-only-secret-of-at-least-32-characters",
    GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret",
  }, origin);
  const result = await auth.api.signInSocial({ body: { provider: "google", callbackURL: origin } });
  const scopes = new URL(result.url!).searchParams.get("scope")?.split(" ");
  expect(scopes).toContain("profile");
  expect(auth.options.socialProviders.google?.overrideUserInfoOnSignIn).toBe(true);
});
