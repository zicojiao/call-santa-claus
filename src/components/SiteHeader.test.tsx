// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import type { ReactNode } from "react";
import { createLocale } from "../i18n";
import { senderOptions } from "../lib/auth-client";
import { SiteHeader } from "./SiteHeader";

vi.mock("../lib/auth-client", async original => ({
  ...(await original<typeof import("../lib/auth-client")>()), senderOptions: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
  useLocation: () => "/",
}));
vi.mock("./AgoraRecipesCard", () => ({ AgoraRecipesHeaderLink: () => null }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("opens navigation from the sender's avatar and restores the guest trigger on sign-out", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
  vi.mocked(senderOptions).mockResolvedValue({ google: true, email: true, user: {
    name: "Alex", email: "alex@example.test", image: "https://example.test/portrait.jpg",
  } });
  render(<I18nextProvider i18n={createLocale("en")}><SiteHeader /></I18nextProvider>);
  expect(document.querySelector(".site-menu-skeleton")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Main navigation/i })).toBeNull();
  const trigger = await screen.findByRole("button", { name: /Alex/ });
  const image = trigger.querySelector("img")!;
  expect(image.src).toBe("https://example.test/portrait.jpg");
  fireEvent.error(image);
  expect(trigger.textContent).toBe("A");
  const visitor = userEvent.setup();
  await visitor.click(trigger);
  expect(await screen.findByRole("menu")).toBeTruthy();
  expect(screen.getAllByRole("menuitem").some(item => item.getAttribute("href") === "/call")).toBe(false);
  expect(screen.queryByRole("menuitem", { name: /minutes/i })).toBeNull();
  expect(screen.queryByRole("menuitemradio")).toBeNull();
  const languages = screen.getByRole("menuitem", { name: "Language English" });
  await visitor.click(languages);
  expect(await screen.findByRole("menu", { name: "Language English" })).toBeTruthy();
  const english = screen.getByRole("menuitemradio", { name: "English" });
  expect(english.getAttribute("aria-checked")).toBe("true");
  english.focus();
  await visitor.keyboard("{Escape}");
  await waitFor(() => expect(document.activeElement).toBe(languages));
  expect(screen.queryByRole("menuitemradio")).toBeNull();
  const post = vi.fn().mockResolvedValue(Response.json({ success: true }));
  vi.stubGlobal("fetch", post);
  await visitor.click(screen.getByRole("menuitem", { name: "Sign out" }));
  expect(post).toHaveBeenCalledWith("/api/auth/sign-out", expect.objectContaining({ method: "POST" }));
  await waitFor(() => expect(trigger.querySelector(".site-user-avatar")).toBeNull());
});

it("restores guest navigation when the initial session check fails", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.mocked(senderOptions).mockRejectedValueOnce(new Error("offline"));
  render(<I18nextProvider i18n={createLocale("en")}><SiteHeader /></I18nextProvider>);
  expect(await screen.findByRole("button", { name: "Main navigation" })).toBeTruthy();
  expect(document.querySelector(".site-menu-skeleton")).toBeNull();
});
