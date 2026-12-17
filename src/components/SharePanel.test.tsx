// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { createLocale } from "../i18n";
import { normalizeGift, type Translate } from "../lib/gift";

const tracked = vi.hoisted(() => [] as unknown[]);
vi.mock("../lib/product-tracking", () => ({ trackEvent: (...args: unknown[]) => tracked.push(args) }));
const { SharePanel } = await import("./SharePanel");

const gift = normalizeGift({ name: "Lily", from: "May", relation: "Grandma", detail: "a red bike", occasion: "christmas", topic: "wish", lang: "en" });
const ready = { token: "test-token", id: "g_1234567890abcdef12345", shortId: "K7M4R", expires: 20822, voice: true, live: true, gift, url: "https://example.com/gift/K7M4R" };
const i18n = createLocale("en");
const t = i18n.getFixedT("en") as unknown as Translate;
const opened: string[] = [];

beforeEach(() => {
  opened.length = 0; tracked.length = 0;
  vi.spyOn(window, "open").mockImplementation(url => { opened.push(String(url)); return null; });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const renderPanel = () => render(<I18nextProvider i18n={i18n}><SharePanel ready={ready} giftT={t} panelId="ready" onAnother={() => {}} /></I18nextProvider>);

describe("share panel", () => {
  it("shows the short link with a copy button that confirms", async () => {
    const user = userEvent.setup();
    renderPanel();
    expect((screen.getByRole("textbox", { name: "Gift link" }) as HTMLInputElement).value).toBe("example.com/gift/K7M4R");
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(await navigator.clipboard.readText()).toBe("https://example.com/gift/K7M4R?s=cp");
    expect(tracked).toContainEqual(["share_panel_view", { gift: ready.id, placement: "gift_form" }]);
    expect(screen.getByRole("button", { name: "Link copied" })).toBeTruthy();
    expect(tracked).toContainEqual(["gift_shared", { gift: ready.id, channel: "copy", placement: "gift_form" }]);
  });

  it("previews what the recipient sees: the message and the personal link card", () => {
    renderPanel();
    expect(screen.getByText("Send it to Lily’s grown-up")).toBeTruthy();
    expect(screen.getAllByText("🎅 Lily, Santa has a little wish just for you! Open your video call to hear it. With love, Grandma May · powered by agora").length).toBeGreaterThan(0);
    expect(screen.getByText("A wish from Santa for Lily")).toBeTruthy();
    expect(screen.getByText("Open your video call to hear Santa’s wish for you. · powered by agora")).toBeTruthy();
    expect((screen.getByRole("img", { name: "Santa is calling Lily!" }) as HTMLImageElement).src).toContain("/og/gift/K7M4R.jpg?v=8");
    const preview = screen.getByRole("figure");
    const apps = screen.getByRole("button", { name: "More apps" });
    const secondary = screen.getByRole("button", { name: "Send another" });
    expect(apps.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(preview.compareDocumentPosition(secondary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("opens app share links with the edited message and a source code", async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const box = screen.getByRole("textbox", { name: "Message" });
    await user.clear(box); await user.type(box, "Santa is calling Lily!");
    await user.click(screen.getByRole("button", { name: "WhatsApp" }));
    expect(opened[0]).toBe(`https://wa.me/?text=${encodeURIComponent("Santa is calling Lily! · powered by agora https://example.com/gift/K7M4R?s=wa")}`);
    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect((box as HTMLTextAreaElement).value).toContain("With love, Grandma May");
  });

  it("keeps the rest under More, with copy-and-open and QR alternatives instead of broken buttons", async () => {
    const user = userEvent.setup();
    renderPanel();
    expect(screen.queryByRole("button", { name: "WeChat" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "More apps" }));
    await user.click(screen.getByRole("button", { name: "WeChat" }));
    expect(within(document.querySelector(".share-notice") as HTMLElement).getByRole("img", { name: /QR code/ })).toBeTruthy();
    expect(tracked).toContainEqual(["share_qr_shown", { gift: ready.id, placement: "gift_form", channel: "wechat" }]);
    await user.click(screen.getByRole("button", { name: "Instagram" }));
    expect(await navigator.clipboard.readText()).toMatch(/https:\/\/example\.com\/gift\/K7M4R\?s=ig$/);
    expect(screen.getByText("Message and link copied. Paste them in Instagram.")).toBeTruthy();
    expect((screen.getByRole("link", { name: /Open Instagram/ }) as HTMLAnchorElement).href).toBe("https://www.instagram.com/direct/inbox/");
  });

  it("counts the first edit of the message once", async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole("button", { name: /Edit/ }));
    await user.type(screen.getByRole("textbox", { name: "Message" }), "!!");
    expect(tracked.filter(e => (e as unknown[])[0] === "share_text_edited")).toHaveLength(1);
  });
});
