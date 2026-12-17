// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import type { ReactNode } from "react";
import { encodeGift } from "../lib/gift";
import { trackEvent } from "../lib/product-tracking";
import { createLocale } from "../i18n";
import { GiftCall } from "./GiftCall";
import { request } from "../lib/api-client";
import type { SharedGiftData } from "../lib/shared-gift";
import type { CallOutcome } from "./VoiceCall";

vi.mock("../lib/api-client", () => ({ request: vi.fn() }));
vi.mock("../lib/product-tracking", () => ({ trackEvent: vi.fn() }));
vi.mock("../lib/gift-video-export", () => ({
  exportGiftPortrait: async () => new File(["portrait video"], "santa-blessing.mp4", { type: "video/mp4" }),
}));
vi.mock("../lib/blessing-image", () => ({
  blessingArtwork: "/images/santa-blessing-scene.webp",
  makeBlessingImage: async () => new File(["blessing"], "santas-blessing.png", { type: "image/png" }),
}));
vi.mock("./App", () => ({
  useFamily: () => ({}),
  Modal: ({ children, variant }: { children: ReactNode; variant: string }) => <div role="dialog" data-variant={variant}>{children}</div>,
}));
vi.mock("./VoiceCall", () => ({
  VoiceCall: ({ spokenGreeting, giftFunded, onEnd }: { spokenGreeting: boolean; giftFunded: boolean; onEnd: (outcome: CallOutcome) => void }) =>
    <div>
      <p>Connecting with {spokenGreeting ? "personal greeting" : "no greeting"} and {giftFunded ? "gift minutes" : "browser minutes"}</p>
      <button onClick={() => onEnd({ seconds: 24, confirmed: true, connected: true, reason: "ended", recipientSummary: "exchange" })}>Hang up</button>
    </div>,
}));

const token = `${"a".repeat(22)}.99999.${"b".repeat(22)}`;
const shared: SharedGiftData = {
  ok: true, id: "a".repeat(22), token, shortId: "ABCDE", expires: 99999,
  gift: { name: "Sam", lang: "en", from: "Pat", occasion: "christmas", topic: "wish", detail: "a kite", relation: "" },
  preview: { title: "", description: "", imageAlt: "", image: "", lang: "en", url: "" },
};
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function visit(status: Record<string, unknown>, path = "/", legacy = false) {
  history.replaceState(null, "", path);
  vi.mocked(request).mockImplementation(url => Promise.resolve(url.startsWith("/gift/status") ? status : {}) as never);
  return render(<I18nextProvider i18n={createLocale("en")}><GiftCall shared={legacy ? undefined : shared} /></I18nextProvider>);
}

const mp4 = () => new Response("original video", { headers: { "Content-Type": "video/mp4" } });
beforeEach(() => {
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = () => "blob:original";
    static revokeObjectURL = vi.fn();
  });
});

it("answers with the live gift greeting and only fetches the original MP4 after the call", async () => {
  const fetchVideo = vi.fn().mockImplementation(mp4);
  vi.stubGlobal("fetch", fetchVideo);
  const share = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { language: "ja-JP", share, canShare: () => true });
  visit({ greeting: "recorded", live: true, liveSecondsLeft: 180 }, "/?s=wa");
  fireEvent.click(await screen.findByRole("button", { name: "Answer" }));
  expect(await screen.findByText("Connecting with personal greeting and gift minutes")).toBeTruthy();
  expect(fetchVideo).not.toHaveBeenCalled();
  expect(trackEvent).toHaveBeenCalledWith("gift_opened", expect.objectContaining({ sourcePlatform: "whatsapp" }));
  fireEvent.click(screen.getByRole("button", { name: "Hang up" }));
  const download = await screen.findByRole("button", { name: "Download video" });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  fireEvent.click(download);
  await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  const [link] = click.mock.contexts;
  if (!(link instanceof HTMLAnchorElement)) throw new Error("Video download did not use a link");
  expect(link.download).toBe("santa-blessing.mp4");
  expect(trackEvent).toHaveBeenCalledWith("blessing_download_requested", { lang: "en" });
  expect(fetchVideo).toHaveBeenCalledWith("/api/gift/video?existing=1", expect.objectContaining({ headers: { "X-Gift-Token": token } }));
  expect(screen.getByText("You’ve already chatted with Santa!")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Talk to Santa again" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Share this link" })).toBeNull();
  expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
  const shareBlessing = screen.getByRole("button", { name: "Share blessing" });
  fireEvent.click(shareBlessing);
  expect(shareBlessing.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("button", { name: "Share this link" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /line/i }));
  await waitFor(() => expect(share).toHaveBeenCalled());
  const payload = share.mock.calls[0][0];
  expect(payload.files[0]).toMatchObject({ name: "santa-blessing.mp4", type: "video/mp4", size: 14 });
  expect(payload.text).toContain("/blessing");
  expect(payload.text).not.toContain(token);
  expect(trackEvent).toHaveBeenCalledWith("blessing_video_handoff", { channel: "line", lang: "en" });
});

it("shows a video-only creator preview even when the recipient can still answer", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(mp4));
  visit({ live: true, liveSecondsLeft: 180 }, "/?preview=1");
  expect(await screen.findByRole("button", { name: "Download video" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Answer" })).toBeNull();
  expect(vi.mocked(request).mock.calls.some(([url]) => url === "/gift/event")).toBe(false);
  expect(trackEvent).not.toHaveBeenCalled();
});

it("keeps a new unavailable gift out of the replay flow", async () => {
  const fetchVideo = vi.fn();
  vi.stubGlobal("fetch", fetchVideo);
  visit({ live: false, liveSecondsLeft: 180 });
  expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  expect(fetchVideo).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Answer" })).toBeNull();
});

it("displays Direct Mode for a completed gift without preparing a new MP4", async () => {
  const fetchVideo = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
  vi.stubGlobal("fetch", fetchVideo);
  visit({ previous: "exchange", live: true, liveSecondsLeft: 40 });
  const player = await screen.findByTitle("Preview Santa’s video") as HTMLIFrameElement;
  const card = screen.getByRole("heading", { name: "Merry Christmas, Sam!" }).closest(".gift-blessing");
  expect(card?.querySelector("img")).toBeNull();
  expect(card?.nextElementSibling).toBe(player);
  expect(player.getAttribute("src")).toBe("/gift-replay");
  await waitFor(() => expect(fetchVideo).toHaveBeenCalledTimes(1));
  fireEvent(window, new MessageEvent("message", {
    source: player.contentWindow, origin: location.origin, data: { type: "gift-replay:playing" },
  }));
  expect(trackEvent).toHaveBeenCalledWith("blessing_replayed", { lang: "en" });
  expect(screen.queryByRole("button", { name: "Answer" })).toBeNull();
});

it("offers the personalized recording when the live avatar is unavailable", async () => {
  const media = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response("recording", { headers: { "Content-Type": "audio/mpeg" } }));
  vi.stubGlobal("fetch", media);
  visit({ previous: "greeting", live: false, liveSecondsLeft: 0 }, "/gift/ABCDE?s=cp");
  fireEvent.click(await screen.findByRole("button", { name: "Listen to the recording" }));
  const player = await screen.findByRole("group", { name: "Listen to the recording" });
  const audio = player.querySelector("audio")!;
  expect(audio.controls).toBe(false);
  expect(audio.autoplay).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Play recording" }));
  expect(audio.play).toHaveBeenCalledTimes(1);
  fireEvent.play(audio);
  fireEvent.playing(audio);
  fireEvent.playing(audio);
  expect(vi.mocked(trackEvent).mock.calls.filter(([event]) => event === "blessing_replayed"))
    .toEqual([["blessing_replayed", { lang: "en" }]]);
  Object.defineProperty(audio, "paused", { configurable: true, value: false });
  fireEvent.click(screen.getByRole("button", { name: "Pause recording" }));
  expect(audio.pause).toHaveBeenCalledTimes(1);
  fireEvent.pause(audio);
  expect(screen.getByRole("button", { name: "Play recording" })).toBeTruthy();
  Object.defineProperty(audio, "duration", { configurable: true, value: 29 });
  fireEvent.durationChange(audio);
  const timeline = screen.getByRole("slider", { name: "Playback position" }) as HTMLInputElement;
  expect(timeline.max).toBe("29");
  fireEvent.change(timeline, { target: { value: "10" } });
  expect(audio.currentTime).toBe(10);
  expect(timeline.getAttribute("aria-valuetext")).toBe("0:10");
  fireEvent.click(screen.getByRole("button", { name: "Mute" }));
  expect(audio.muted).toBe(true);
  fireEvent.volumeChange(audio);
  fireEvent.click(screen.getByRole("button", { name: "Unmute" }));
  expect(audio.muted).toBe(false);
  expect(media.mock.calls.map(([url]) => url)).toEqual(["/api/gift/video?existing=1", "/api/gift/greeting"]);
  expect(JSON.parse(media.mock.calls[1][1].body)).toMatchObject({ token, name: "Sam", preview: false });
  expect(screen.queryByRole("button", { name: "Answer" })).toBeNull();
});

it("recognizes expiration without starting replay", async () => {
  const fetchVideo = vi.fn().mockResolvedValue(new Response(null, { status: 410 }));
  vi.stubGlobal("fetch", fetchVideo);
  visit({ previous: "gift", live: false, liveSecondsLeft: 0 });
  expect(await screen.findByText("This Santa call link has expired.")).toBeTruthy();
  expect(screen.queryByTitle("Preview Santa’s video")).toBeNull();
  expect(screen.queryByRole("button", { name: "Listen to the recording" })).toBeNull();
  expect(fetchVideo).toHaveBeenCalledTimes(1);
});

it("keeps the fragment on a legacy gift link when sharing", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
  const share = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { language: "en", share });
  if (!shared.ok) throw new Error();
  const fragment = "#" + encodeGift(shared.gift);
  visit({ previous: "greeting", live: false }, "/gift?g=" + token + "&preview=1" + fragment, true);
  fireEvent.click(await screen.findByRole("button", { name: "Share blessing" }));
  await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({
    url: location.origin + "/gift?g=" + token + fragment,
  })));
});
