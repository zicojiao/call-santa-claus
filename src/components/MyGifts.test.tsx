// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vitest";
import { createLocale } from "../i18n";
import { MyGifts } from "./MyGifts";

const request = vi.hoisted(() => vi.fn());
vi.mock("../lib/api-client", () => ({ request }));
afterEach(cleanup);

it("asks in a dialog, cancels safely and retries deletion of the selected gift", async () => {
  const gifts = ["Ava", "Sam"].map(name => ({ id: name, name, created: 0, expiresDay: 0 }));
  const initial = { gifts, limits: { season: 5, today: 3 } };
  request.mockResolvedValueOnce(initial).mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({}).mockResolvedValueOnce({ ...initial, gifts: gifts.slice(0, 1) });
  const user = userEvent.setup();
  render(<I18nextProvider i18n={createLocale("en")}><MyGifts refresh={0} /></I18nextProvider>);
  const trigger = await screen.findByRole("button", { name: "Delete the gift for Sam" });
  await user.click(trigger);
  let dialog = screen.getByRole("dialog", { name: "Delete the gift for Sam" });
  expect(dialog.closest("li")).toBeNull();
  await user.click(within(dialog).getByRole("button", { name: "Not now" }));
  expect(request).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("dialog")).toBeNull();
  await user.click(trigger);
  dialog = screen.getByRole("dialog");
  const confirm = within(dialog).getByRole("button", { name: "Delete" });
  await user.click(confirm);
  expect(await within(dialog).findByRole("alert")).toBeTruthy();
  await user.click(confirm);
  expect(request.mock.calls.filter(([path]) => path === "/gift/delete").map(([, body]) => body))
    .toEqual([{ id: "Sam" }, { id: "Sam" }]);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("button", { name: "Delete the gift for Sam" })).toBeNull();
  expect(screen.getByRole("button", { name: "Delete the gift for Ava" })).toBeTruthy();
});

it("opens the sender's gift details and returns to the list without calling the gift", async () => {
  request.mockClear().mockResolvedValueOnce({ gifts: [{ id: "1", name: "Lily", from: "May", shortId: "K7M4R", lang: "en", occasion: "christmas", topic: "wish", detail: "A red bicycle", created: 0, expiresDay: 99999, liveSecondsLeft: 180 }], limits: null });
  const user = userEvent.setup();
  render(<I18nextProvider i18n={createLocale("en")}><MyGifts refresh={0} /></I18nextProvider>);
  const trigger = await screen.findByRole("button", { name: "View details" });
  await user.click(trigger);
  const dialog = screen.getByRole("dialog", { name: "For Lily" });
  expect(within(dialog).getByText("A red bicycle")).toBeTruthy();
  expect(within(dialog).getByText("May")).toBeTruthy();
  const letter = await within(dialog).findByRole("blockquote");
  expect(letter.textContent).toContain("Lily");
  expect(letter.textContent).toContain("A red bicycle");
  await user.click(within(dialog).getByRole("button", { name: "Share blessing" }));
  expect(await within(dialog).findByRole("button", { name: "WhatsApp" })).toBeTruthy();
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: "Share blessing" }));
  expect(await within(screen.getByRole("dialog")).findByRole("button", { name: "Copy link" })).toBeTruthy();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});
