// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { createLocale } from "../i18n";
import { LocalCameraPreview } from "./LocalCameraPreview";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.querySelector(".call-controls")?.remove();
});

it("puts the camera control with the other call buttons and shows the local picture only when enabled", async () => {
  const controls = document.body.appendChild(document.createElement("div"));
  controls.className = "call-controls";
  const track = Object.assign(new EventTarget(), { stop: vi.fn() });
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { mediaDevices: { getUserMedia } }));
  const user = userEvent.setup();
  const view = render(<I18nextProvider i18n={createLocale("en")}><LocalCameraPreview controls={controls} /></I18nextProvider>);
  expect(view.container.querySelector("video")).toBeNull();
  expect(getUserMedia).not.toHaveBeenCalled();

  await user.click(within(controls).getByRole("button", { name: "Camera on" }));
  expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: false }));
  await waitFor(() => expect(view.container.querySelector("video")?.srcObject).toBe(stream));
  expect(within(controls).getByRole("button", { name: "Camera off" })).toBeTruthy();

  view.unmount();
  expect(track.stop).toHaveBeenCalledOnce();
  expect(screen.queryByRole("button", { name: "Camera off" })).toBeNull();
});
