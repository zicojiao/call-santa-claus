// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { createLocale } from "../i18n";
import { CallData } from "./CallData";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("./App", () => ({ useRequest: () => request }));
vi.mock("./GiftAccount", () => ({ GiftAccount: () => null }));

beforeEach(() => localStorage.setItem("santa-preferences", JSON.stringify({ children: [{ name: "Sam" }] })));
afterEach(() => { cleanup(); localStorage.clear(); vi.resetAllMocks(); });

it("clears old profiles only after a confirmed browser data deletion", async () => {
  request.mockResolvedValue({ ok: true });
  const user = userEvent.setup();
  render(<I18nextProvider i18n={createLocale("en")}><CallData /></I18nextProvider>);
  await user.click(screen.getByRole("button", { name: "Clear family data" }));
  await user.click(screen.getByRole("button", { name: "Keep my data" }));
  expect(request).not.toHaveBeenCalled();

  await user.click(screen.getByRole("button", { name: "Clear family data" }));
  await user.click(screen.getByRole("button", { name: "Yes, clear it" }));
  await waitFor(() => expect(localStorage.getItem("santa-preferences")).toBeNull());
  expect(request).toHaveBeenCalledExactlyOnceWith("/account/delete", {});
});

it("preserves profiles and shows the error when the request fails", async () => {
  request.mockRejectedValue(new Error("Try again later"));
  const user = userEvent.setup();
  render(<I18nextProvider i18n={createLocale("en")}><CallData /></I18nextProvider>);
  await user.click(screen.getByRole("button", { name: "Clear family data" }));
  await user.click(screen.getByRole("button", { name: "Yes, clear it" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Try again later");
  expect(localStorage.getItem("santa-preferences")).not.toBeNull();
});
