// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadSpatiusAvatar } from "./spatius-video";
import { useAvatarPreload } from "./use-avatar-preload";

vi.mock("./spatius-video", () => ({ loadSpatiusAvatar: vi.fn().mockResolvedValue(undefined) }));

const config = { appId: "app", avatarId: "santa" };
const fetchConfig = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("fetch", fetchConfig);
  fetchConfig.mockImplementation(() => Promise.resolve(Response.json(config)));
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("starts a guest download without waiting for the load event or a session cookie", async () => {
  vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
  renderHook(() => useAvatarPreload());
  expect(fetchConfig).toHaveBeenCalledExactlyOnceWith("/api/avatar/config", { credentials: "omit" });
  await waitFor(() => expect(loadSpatiusAvatar).toHaveBeenCalledExactlyOnceWith(config));
});

it("starts when a background page first becomes visible", async () => {
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  renderHook(() => useAvatarPreload());
  expect(fetchConfig).not.toHaveBeenCalled();
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event("visibilitychange"));
  document.dispatchEvent(new Event("visibilitychange"));
  await waitFor(() => expect(loadSpatiusAvatar).toHaveBeenCalledExactlyOnceWith(config));
  expect(fetchConfig).toHaveBeenCalledTimes(1);
});

it("downloads after an offline recipient reconnects, including on a slow connection", async () => {
  const network = { onLine: false, connection: { saveData: true, effectiveType: "2g" } };
  vi.stubGlobal("navigator", network);
  renderHook(() => useAvatarPreload());
  expect(fetchConfig).not.toHaveBeenCalled();
  network.onLine = true;
  window.dispatchEvent(new Event("online"));
  await waitFor(() => expect(loadSpatiusAvatar).toHaveBeenCalledExactlyOnceWith(config));
});

it("skips preloading when the shared link is invalid", () => {
  renderHook(() => useAvatarPreload(false));
  expect(fetchConfig).not.toHaveBeenCalled();
});

it("avoids starting the model after leaving the page while config is pending", async () => {
  let finish!: (response: Response) => void;
  fetchConfig.mockReturnValue(new Promise<Response>(resolve => { finish = resolve; }));
  const { unmount } = renderHook(() => useAvatarPreload());
  unmount();
  finish(Response.json(config));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(loadSpatiusAvatar).not.toHaveBeenCalled();
});
