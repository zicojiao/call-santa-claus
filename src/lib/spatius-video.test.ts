import { beforeEach, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
  initialize: vi.fn(),
  retrieve: vi.fn(),
  load: vi.fn(),
  AvatarView: vi.fn(),
  AvatarPlayer: vi.fn(),
}));

vi.mock("@spatius/avatarkit", () => ({
  AvatarSDK: { appId: "app", initialize: sdk.initialize },
  AvatarManager: { shared: { retrieve: sdk.retrieve, load: sdk.load } },
  AvatarView: sdk.AvatarView,
  DrivingServiceMode: { rtc: "rtc" },
}));
vi.mock("@spatius/avatarkit-rtc", () => ({ AgoraProvider: vi.fn(), AvatarPlayer: sdk.AvatarPlayer }));

const config = { appId: "app", avatarId: "santa" };
const avatar = { id: "santa" };

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  sdk.initialize.mockResolvedValue(undefined);
  sdk.load.mockResolvedValue(avatar);
});

it("loads the Santa model early and reuses it when preparing to attach a call", async () => {
  const { loadSpatiusAvatar, prepareSpatius } = await import("./spatius-video");

  expect((await loadSpatiusAvatar(config)).avatar).toBe(avatar);
  expect(sdk.load).toHaveBeenCalledWith("santa");
  sdk.retrieve.mockReturnValue(avatar);

  expect(await prepareSpatius(config)).toBeTypeOf("function");
  expect(sdk.initialize).toHaveBeenCalledExactlyOnceWith("app", { drivingServiceMode: "rtc" });
  expect(sdk.load).toHaveBeenCalledTimes(1);
  expect(sdk.AvatarView).not.toHaveBeenCalled();
  expect(sdk.AvatarPlayer).not.toHaveBeenCalled();
});

it("retries initialization and model downloads after preloading fails", async () => {
  const { loadSpatiusAvatar, prepareSpatius } = await import("./spatius-video");
  sdk.initialize.mockRejectedValueOnce(new Error("SDK request failed"));
  sdk.load.mockRejectedValueOnce(new Error("Model download failed"));

  await expect(loadSpatiusAvatar(config)).rejects.toThrow("SDK request failed");
  await expect(loadSpatiusAvatar(config)).rejects.toThrow("Model download failed");
  await expect(prepareSpatius(config)).resolves.toBeTypeOf("function");
  expect(sdk.initialize).toHaveBeenCalledTimes(2);
  expect(sdk.load).toHaveBeenCalledTimes(2);
});
