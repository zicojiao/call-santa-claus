// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { createLocale } from "../i18n";
import { senderOptions, type SenderOptions } from "../lib/auth-client";

const auth = vi.hoisted(() => ({ options: { google: true, email: true, user: null } as SenderOptions, google: vi.fn(), email: vi.fn() }));
const api = vi.hoisted(() => ({ created: [] as unknown[], remaining: 1, review: vi.fn(async () => ({ ok: true })) }));
vi.mock("../lib/auth-client", async original => ({
  ...(await original<typeof import("../lib/auth-client")>()),
  senderOptions: vi.fn(() => Promise.resolve(auth.options)),
  signInWithGoogle: auth.google,
  signInWithEmail: auth.email,
  signOut: () => Promise.resolve({}),
}));
vi.mock("../lib/api-client", async original => ({
  ...(await original<typeof import("../lib/api-client")>()),
  request: (path: string, body?: unknown) => {
    if (path === "/gift/review") return api.review();
    if (path === "/gift/create") { api.created.push(body); return Promise.resolve({ token: "t.1", id: "g_1234567890abcdef", shortId: "aB3xK9pQ", expires: 20500, voice: true, live: true }); }
    if (path === "/gift/mine") return Promise.resolve({ gifts: [], limits: { remaining: api.remaining } });
    return Promise.reject(new Error(path));
  },
}));
const tracked = vi.hoisted(() => [] as { name: string; method?: string }[]);
const trackedFields = vi.hoisted(() => [] as [string, Record<string, unknown>][]);
vi.mock("../lib/product-tracking", () => ({ trackEvent: (name: string, fields: { method?: string } = {}) => { tracked.push({ name, method: fields.method }); trackedFields.push([name, fields]); } }));
const signinEvents = () => tracked.filter(e => e.name.startsWith("signin_"));
const { GiftForm } = await import("./GiftForm");

Object.assign(Element.prototype, { hasPointerCapture: () => false, releasePointerCapture: () => {}, scrollIntoView: () => {} });
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;

const renderForm = () => render(<I18nextProvider i18n={createLocale("en")}><GiftForm /></I18nextProvider>);
const bubble = () => document.querySelector(".gift-preview-aside .gift-bubble")!;

beforeEach(() => { localStorage.clear(); history.replaceState(null, "", "/"); auth.options = { google: true, email: true, user: null }; api.created = []; api.remaining = 1; tracked.length = 0; trackedFields.length = 0; auth.google.mockReset(); auth.email.mockReset(); });
afterEach(cleanup);

describe("gift form", () => {
  it("creates a gift and shows gift history when sign-in providers are unavailable", async () => {
    auth.options = { google: false, email: false, user: null };
    renderForm();
    const user = userEvent.setup();
    expect(await screen.findByText("Gifts you send will appear here.")).toBeTruthy();
    await user.type(screen.getByLabelText("Child’s first name"), "Ava");
    await user.type(screen.getByLabelText("Sender’s name or nickname"), "May");
    await user.click(screen.getByRole("button", { name: /Create/ }));
    expect(await screen.findByText("Your gift link is ready")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.created).toHaveLength(1);
  });

  it("用完额度后显示审核入口，提额后返回页面即可创建", async () => {
    api.remaining = 0;
    auth.options.user = { name: "QA", email: "qa@example.test" };
    renderForm();
    const user = userEvent.setup();
    const submitPost = await screen.findByRole("button", { name: "Submit my post" });
    expect(submitPost.compareDocumentPosition(screen.getByRole("region", { name: "Your Santa calls" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(submitPost);
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector('input[type="file"]')).toBeNull();
    expect(within(dialog).getByText(/public post on Facebook, Instagram, YouTube, TikTok/)).toBeTruthy();
    await user.click(within(dialog).getByText("More platform examples"));
    expect(within(dialog).getByText(/ · Snapchat$/)).toBeTruthy();
    expect((within(dialog).getByRole("button", { name: "Submit for review" }) as HTMLButtonElement).disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("Post link"), "https://example.test/post");
    let accept!: (result: { ok: boolean }) => void;
    api.review.mockImplementationOnce(() => new Promise(resolve => { accept = resolve; }));
    await user.click(within(dialog).getByRole("button", { name: "Submit for review" }));
    const submitting = within(dialog).getByRole("button", { name: "Submitting…" }) as HTMLButtonElement;
    expect(submitting.disabled).toBe(true);
    expect(dialog.querySelector(".gift-review-confetti")).toBeNull();
    await act(async () => accept({ ok: true }));
    expect(dialog.querySelector(".gift-review-confetti")).toBeTruthy();
    expect(await within(dialog).findByText("We’ll email you at your registered address once we’ve reviewed your post.")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByLabelText("Child’s first name")).toBeNull();
    api.remaining = 1;
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(await screen.findByLabelText("Child’s first name")).toBeTruthy();
  });

  it.each([false, true])("waits for the session before showing gift history (signed in: %s)", async signedIn => {
    let resolve!: (value: SenderOptions) => void;
    vi.mocked(senderOptions).mockReturnValueOnce(new Promise(done => { resolve = done; }));
    renderForm();
    const history = within(screen.getByRole("region", { name: "Your Santa calls" }));
    expect(history.getByRole("status").getAttribute("aria-busy")).toBe("true");
    expect(history.queryByRole("button", { name: "Sign in" })).toBeNull();
    await act(async () => resolve({ ...auth.options, user: signedIn ? { name: "QA", email: "qa@example.test" } : null }));
    if (signedIn) expect(history.getByText("Gifts you send will appear here.")).toBeTruthy();
    else expect(history.getByRole("button", { name: "Sign in" })).toBeTruthy();
  });

  it("uses no native selects and groups the form into three steps", async () => {
    const { container } = renderForm();
    await waitFor(() => expect(bubble().textContent).toContain("Ho ho ho"));
    expect(container.querySelectorAll("select:not([aria-hidden])").length).toBe(0);
    expect(container.querySelector("[data-pwa-draft]")).toBeNull();
    expect(screen.getAllByRole("group").map(g => g.querySelector("legend")?.textContent).filter(Boolean)).toEqual(["1Who is it for?", "2Who is it from?", "3What should Santa say?"]);
    expect(screen.getByRole("radiogroup", { name: "Relationship to the child" })).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: /What should Santa say/ })).toBeTruthy();
  });

  it("updates Santa's words as the sender types and picks chips", async () => {
    const user = userEvent.setup();
    renderForm();
    await waitFor(() => expect(bubble().textContent).toContain("Hello, Lily!"));
    expect(within(document.querySelector<HTMLElement>(".gift-preview-aside")!).getByText("Sample names until you add yours.")).toBeTruthy();
    await user.type(screen.getByLabelText("Child’s first name"), "Ava");
    expect(document.querySelector("form[data-pwa-draft]")).toBeTruthy();
    await user.type(screen.getByLabelText("Sender’s name or nickname"), "May");
    await user.click(screen.getByRole("radio", { name: "Grandma" }));
    await user.type(screen.getByLabelText("What they wish for"), "a kite");
    expect(bubble().textContent).toContain("Hello, Ava!");
    expect(bubble().textContent).toContain("Your Grandma May asked me");
    expect(bubble().textContent).toContain("wishing for a kite");
    // Choosing the chip again removes the relationship.
    await user.click(screen.getByRole("radio", { name: "Grandma" }));
    expect(bubble().textContent).toContain("May asked me");
    expect(bubble().textContent).not.toContain("Grandma");
    // "Other" opens a text box for the sender's own words.
    await user.click(screen.getByRole("radio", { name: "Other" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Relationship, in your words")));
    await user.keyboard("Godmother");
    expect(bubble().textContent).toContain("Your Godmother May");
  });

  it("switches topic with the keyboard and relabels the detail", async () => {
    const user = userEvent.setup();
    renderForm();
    const wish = screen.getByRole("radio", { name: "Their Christmas wish" });
    wish.focus();
    await user.keyboard("{ArrowRight>}");
    await waitFor(() => expect(screen.getByRole("radio", { name: "Something they did well" }).getAttribute("aria-checked")).toBe("true"));
    await user.keyboard("{/ArrowRight}");
    expect(screen.getByLabelText("What they did")).toBeTruthy();
    expect(document.querySelector("form[data-pwa-draft]")).toBeTruthy();
  });

  it("keeps occasion and language tucked away, summarised on the toggle", async () => {
    const user = userEvent.setup();
    renderForm();
    const toggle = screen.getByRole("button", { name: /More options/ });
    expect(toggle.textContent).toContain("Christmas · English");
    expect(screen.queryByRole("combobox")).toBeNull();
    await user.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("combobox", { name: "Language" })).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: "Birthday" }));
    expect(toggle.textContent).toContain("Birthday · English");
    expect(bubble().textContent).toContain("your birthday");
  });

  it("shows friendly errors on the field and focuses the first one", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole("button", { name: "Create the link" }));
    const name = screen.getByLabelText("Child’s first name");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(name);
    expect(screen.getAllByRole("alert").map(a => a.textContent)).toContain("Please fill this in.");
    await user.type(name, "Ava1");
    await user.type(screen.getByLabelText("Sender’s name or nickname"), "May");
    await user.click(screen.getByRole("button", { name: "Create the link" }));
    expect(screen.getByRole("alert").textContent).toContain("letters only");
  });

  async function openSignIn(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText("Child’s first name"), "Ava");
    await user.type(screen.getByLabelText("Sender’s name or nickname"), "May");
    await user.click(screen.getByRole("radio", { name: "Dad" }));
    await user.click(screen.getByRole("button", { name: "Create the link" }));
    return screen.findByRole("dialog", { name: "Sign in to send your gift" });
  }

  it("asks a signed-out sender to sign in with Google or email in a compact dialog, keeping the draft", async () => {
    const user = userEvent.setup();
    auth.email.mockResolvedValue({});
    renderForm();
    const card = await openSignIn(user);
    expect(within(card).getByText("Santa just needs to know who’s sending this gift. It’s free, and your form stays filled in.")).toBeTruthy();
    // The festive header is decoration only: Santa's portrait, garland and snow stay out of the accessible tree.
    const decor = card.querySelector(".ui-dialog-decor")!;
    expect(decor.getAttribute("aria-hidden")).toBe("true");
    expect(decor.querySelectorAll(".signin-snow > i").length).toBeGreaterThan(0);
    const santa = card.querySelector(".signin-santa img") as HTMLImageElement;
    expect(santa.getAttribute("alt")).toBe("");
    expect(santa.closest("[aria-hidden=true]")).toBeTruthy();
    expect(card.querySelector(".signin-santa source")?.getAttribute("srcset")).toBe("/images/santa-192-v2.avif?v=spatius-smile");
    expect(card.querySelector(".signin-fineprint > svg")?.getAttribute("aria-hidden")).toBe("true");
    const google = within(card).getByRole("button", { name: "Continue with Google" });
    expect(google.querySelector("svg path[fill='#4285F4']")).toBeTruthy();
    expect(within(card).getByText("Or continue with email").parentElement?.className).toBe("ui-divider");
    expect(within(card).getByRole("link", { name: "Privacy" }).getAttribute("href")).toBe("/privacy");
    // The send button looks and works like a normal button before an email is typed.
    const send = within(card).getByRole("button", { name: "Send link" }) as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    await user.click(send);
    expect(within(card).getByRole("alert").textContent).toBe("Enter your email first.");
    const email = within(card).getByLabelText("Your email");
    expect(document.activeElement).toBe(email);
    expect(email.getAttribute("placeholder")).toBe("you@example.com");
    await user.type(email, "grown-up@example");
    expect(within(card).getByRole("alert").textContent).toBe("Please enter a valid email address.");
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(auth.email).not.toHaveBeenCalled();
    await user.type(email, ".com");
    expect(within(card).queryByRole("alert")).toBeNull();
    await user.click(send);
    expect(auth.email).toHaveBeenCalledOnce();
    expect(auth.email.mock.calls[0][0]).toBe("grown-up@example.com");
    const sent = await within(card).findByRole("status");
    expect(sent.textContent).toContain("Check your inbox");
    expect(sent.textContent).toContain("grown-up@example.com");
    expect(within(card).getByRole("button", { name: /Resend in \d+s/ })).toHaveProperty("disabled", true);
    const saved = JSON.parse(localStorage.getItem("santa-gift-draft")!).draft;
    expect(saved).toMatchObject({ draft: { name: "Ava", from: "May" }, lang: "en", relationChoice: "dad", signIn: "email" });
    // Invalid attempts are not counted as sign-in clicks; no address is sent with events.
    expect(signinEvents()).toEqual([{ name: "signin_click", method: "email" }, { name: "signin_email_sent", method: "email" }]);
    // "Use another email" goes back to the input with the address kept.
    await user.click(within(card).getByRole("button", { name: "Use another email" }));
    expect((within(card).getByLabelText("Your email") as HTMLInputElement).value).toBe("grown-up@example.com");
    // "Not now" closes the dialog and keeps the form.
    await user.click(within(card).getByRole("button", { name: "Not now" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Create the link" })));
    expect(trackedFields.filter(([name]) => name === "signin_return_without_login")).toEqual([
      ["signin_return_without_login", { placement: "gift_form" }],
    ]);
    expect((screen.getByLabelText("Child’s first name") as HTMLInputElement).value).toBe("Ava");
  });

  it("keeps the email send button usable after a failed send", async () => {
    const user = userEvent.setup();
    auth.email.mockRejectedValueOnce(Object.assign(new Error("x"), { status: 500 }));
    renderForm();
    const card = await openSignIn(user);
    await user.type(within(card).getByLabelText("Your email"), "may@example.com");
    await user.click(within(card).getByRole("button", { name: "Send link" }));
    expect(await within(card).findByText("Sign-in isn’t available right now. Please try again later.")).toBeTruthy();
    expect(within(card).getByRole("button", { name: "Send link" }).getAttribute("aria-busy")).toBe("false");
  });

  describe("Google button never stays on “Opening Google…”", () => {
    const opening = async (fakeTimers = false) => {
      if (fakeTimers) vi.useFakeTimers({ shouldAdvanceTime: true });
      const user = userEvent.setup(fakeTimers ? { advanceTimers: vi.advanceTimersByTime } : {});
      auth.google.mockReturnValue(new Promise(() => {})); // navigating away: never settles
      renderForm();
      const card = await openSignIn(user);
      await user.click(within(card).getByRole("button", { name: "Continue with Google" }));
      const button = within(card).getByRole("button", { name: /Opening Google/ });
      expect(button.getAttribute("aria-busy")).toBe("true");
      expect(button.querySelector("svg path[fill='#EA4335']")).toBeTruthy();
      expect(button.querySelector(".ui-spin")).toBeTruthy();
      // A second click while leaving does not start a second redirect.
      await user.click(button);
      expect(auth.google).toHaveBeenCalledOnce();
      return { card, user };
    };
    const ready = (card: HTMLElement) => waitFor(() => expect(within(card).getByRole("button", { name: "Continue with Google" }).getAttribute("aria-busy")).toBe("false"));

    it("resets when the page is restored from the back/forward cache", async () => {
      const { card } = await opening();
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
      await ready(card);
      expect(signinEvents()).toEqual([{ name: "signin_click", method: "google" }, { name: "signin_return_without_login", method: "google" }]);
    });

    it("resets when the tab becomes visible again", async () => {
      const { card } = await opening();
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
      document.dispatchEvent(new Event("visibilitychange"));
      await ready(card);
    });

    it("resets after a fallback timeout", async () => {
      try {
        const { card } = await opening(true);
        await act(() => vi.advanceTimersByTimeAsync(7000));
        expect(within(card).getByRole("button", { name: /Opening Google/ })).toBeTruthy();
        await act(() => vi.advanceTimersByTimeAsync(1000));
        expect(within(card).getByRole("button", { name: "Continue with Google" }).getAttribute("aria-busy")).toBe("false");
        expect(signinEvents().map(e => e.name)).toEqual(["signin_click"]);
      } finally { vi.useRealTimers(); }
    });

    it("resets with a message when the sign-in request fails", async () => {
      const user = userEvent.setup();
      auth.google.mockRejectedValueOnce(new Error("offline"));
      renderForm();
      const card = await openSignIn(user);
      await user.click(within(card).getByRole("button", { name: "Continue with Google" }));
      await ready(card);
      expect(within(card).getByRole("alert").textContent).toContain("Sign-in isn’t available right now");
    });
  });

  it("returns list sign-in to My Gifts without creating a pending gift", async () => {
    const user = userEvent.setup();
    history.replaceState(null, "", "/fr");
    const draft = JSON.stringify({ saved: Date.now(), draft: {
      draft: { name: "Ava", from: "May", relation: "", topic: "wish", detail: "", occasion: "christmas" }, lang: "en",
    } });
    localStorage.setItem("santa-gift-draft", draft);
    auth.google.mockResolvedValue({});
    const form = renderForm();
    await user.type(screen.getByLabelText("Child’s first name"), "Noel");
    const list = screen.getByRole("region", { name: "Your Santa calls" });
    await user.click(within(list).getByRole("button", { name: "Sign in" }));
    const dialog = await screen.findByRole("dialog", { name: "Your Santa calls" });
    await user.click(within(dialog).getByRole("button", { name: "Continue with Google" }));
    expect(auth.google).toHaveBeenCalledWith(location.origin + "/fr?resume=history#my-gifts");
    auth.options = { google: true, email: true, user: { name: "May", email: "may@example.com" } };
    await act(() => { window.dispatchEvent(new Event("focus")); });
    expect(within(list).queryByRole("button", { name: "Sign in" })).toBeNull();
    expect(api.created).toHaveLength(0);
    expect(localStorage.getItem("santa-gift-draft")).toBe(draft);
    form.unmount();

    history.replaceState(null, "", "/fr?resume=history#my-gifts");
    renderForm();
    await waitFor(() => expect((screen.getByLabelText("Child’s first name") as HTMLInputElement).value).toBe("Noel"));
    expect(location.hash).toBe("#my-gifts");
    expect(location.search).toBe("");
    expect(localStorage.getItem("santa-gift-history-draft")).toBeNull();
    expect(localStorage.getItem("santa-gift-draft")).toBe(draft);
    expect(api.created).toHaveLength(0);
  });

  it("reopens sign-in with the form kept after Google sends the sender back with an error", async () => {
    localStorage.setItem("santa-gift-draft", JSON.stringify({ saved: Date.now(), draft: {
      draft: { name: "Ava", from: "May", relation: "", topic: "wish", detail: "a kite", occasion: "christmas" }, lang: "en", relationChoice: "grandma" } }));
    history.replaceState(null, "", "/?resume=gift&error=access_denied#send-a-call");
    renderForm();
    const card = await screen.findByRole("dialog", { name: "Sign in to send your gift" });
    expect(within(card).getByRole("alert").textContent).toBe("Google sign-in didn’t finish. Try again, or use your email.");
    expect(within(card).getByRole("button", { name: "Continue with Google" }).getAttribute("aria-busy")).toBe("false");
    expect(location.search).toBe("");
    expect((screen.getByLabelText("Child’s first name") as HTMLInputElement).value).toBe("Ava");
    expect(api.created).toHaveLength(0);
    expect(signinEvents()).toEqual([{ name: "signin_return_without_login", method: "google" }]);
  });

  it("finishes the gift after the sign-in round trip with the same content", async () => {
    localStorage.setItem("santa-gift-draft", JSON.stringify({ saved: Date.now(), draft: {
      draft: { name: "Ava", from: "May", relation: "", topic: "proud", detail: "helping at home", occasion: "birthday" }, lang: "es", relationChoice: "grandma", signIn: "google" } }));
    history.replaceState(null, "", "/?resume=gift#send-a-call");
    auth.options = { google: true, email: true, user: { name: "May", email: "may@example.com" } };
    renderForm();
    await screen.findByText("Your gift link is ready");
    expect(api.created[0]).toMatchObject({ name: "Ava", from: "May", relation: "Abuela", topic: "proud", detail: "helping at home", occasion: "birthday", lang: "es" });
    expect(location.search).toBe("");
    expect(screen.getByRole("textbox", { name: "Gift link" })).toBeTruthy();
    expect(signinEvents()).toEqual([{ name: "signin_success", method: "google" }]);
    expect(trackedFields.find(([name]) => name === "gift_created")?.[1]).toMatchObject({ lang: "es", occasion: "birthday", topic: "proud", via: "direct" });
  });

  it("reports form progress with fixed choices only", async () => {
    auth.options = { google: true, email: true, user: { name: "May", email: "may@example.com" } };
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByLabelText("Child’s first name"), "Ava");
    await user.type(screen.getByLabelText("Sender’s name or nickname"), "May");
    await user.click(screen.getByRole("radio", { name: "Grandma" }));
    await user.click(screen.getByRole("radio", { name: /Something they did well/ }));
    await user.click(screen.getByRole("button", { name: /Create/ }));
    await screen.findByText("Your gift link is ready");
    const names = trackedFields.map(([name]) => name);
    expect(names.filter(n => n === "gift_form_start")).toHaveLength(1);
    expect(trackedFields).toContainEqual(["gift_relation_select", { placement: "gift_form", relation: "grandma" }]);
    expect(trackedFields).toContainEqual(["gift_topic_select", { placement: "gift_form", topic: "proud" }]);
    expect(JSON.stringify(trackedFields)).not.toMatch(/Ava|May|AbCdEfGhIjKlMnOpQrStUv/);
  });

  it("restores the form and reopens sign-in after Back reloads the page", async () => {
    localStorage.setItem("santa-gift-draft", JSON.stringify({ saved: Date.now(), draft: {
      draft: { name: "Ava", from: "May", relation: "", topic: "wish", detail: "", occasion: "christmas" }, lang: "en", relationChoice: "", signIn: "google" } }));
    const entries = vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "back_forward" } as unknown as PerformanceEntry]);
    try {
      renderForm();
      const card = await screen.findByRole("dialog", { name: "Sign in to send your gift" });
      expect(within(card).getByRole("button", { name: "Continue with Google" }).getAttribute("aria-busy")).toBe("false");
      expect((screen.getByLabelText("Child’s first name") as HTMLInputElement).value).toBe("Ava");
      expect(localStorage.getItem("santa-gift-draft")).not.toBeNull();
      expect(signinEvents()).toEqual([{ name: "signin_return_without_login", method: "google" }]);
    } finally { entries.mockRestore(); }
  });

  it("leaves a fresh visit alone even when an old draft is stored", async () => {
    localStorage.setItem("santa-gift-draft", JSON.stringify({ saved: Date.now(), draft: {
      draft: { name: "Ava", from: "May", relation: "", topic: "wish", detail: "", occasion: "christmas" }, lang: "en" } }));
    renderForm();
    await waitFor(() => expect(bubble().textContent).toContain("Ho ho ho"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((screen.getByLabelText("Child’s first name") as HTMLInputElement).value).toBe("");
  });

  it("restores an older free-text draft as the sender's own words", async () => {
    const user = userEvent.setup();
    localStorage.setItem("santa-gift-draft", JSON.stringify({ saved: Date.now(), draft: {
      draft: { name: "Ava", from: "May", relation: "Grandmother", topic: "wish", detail: "", occasion: "christmas" }, lang: "en" } }));
    history.replaceState(null, "", "/?resume=gift");
    renderForm();
    // Back without an account, the sign-in dialog reopens over the restored form.
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Not now" }));
    await waitFor(() => expect(screen.getByRole("radio", { name: "Other" }).getAttribute("aria-checked")).toBe("true"));
    expect((screen.getByLabelText("Relationship, in your words") as HTMLInputElement).value).toBe("Grandmother");
    expect((screen.getByLabelText("Child’s first name") as HTMLInputElement).value).toBe("Ava");
  });
});
