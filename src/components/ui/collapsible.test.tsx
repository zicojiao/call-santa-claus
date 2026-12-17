// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { Collapsible } from "./collapsible";
import { ProductGuide } from "../ProductGuide";
import { createLocale } from "../../i18n";
import en from "../../locales/en.json";

vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to, ...rest }: { children: unknown; to: string }) => <a href={to} {...rest}>{children as never}</a> }));

afterEach(cleanup);

describe("Collapsible", () => {
  it("is a button with aria-expanded and aria-controls, toggled by click, Enter and Space", async () => {
    const user = userEvent.setup();
    render(<Collapsible title="Call tips"><p>Let your child answer.</p></Collapsible>);
    const trigger = screen.getByRole("button", { name: "Call tips" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    const panel = document.getElementById(trigger.getAttribute("aria-controls")!)!;
    expect(panel.hidden).toBe(true);
    expect(screen.queryByText("Let your child answer.")).not.toBeNull(); // kept in the DOM while closed
    await user.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(panel.hidden).toBe(false);
    expect(trigger.closest(".ui-collapsible")!.getAttribute("data-state")).toBe("open");
    trigger.focus();
    await user.keyboard("{Enter}");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await user.keyboard(" ");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });

  it("draws a chevron instead of the browser's disclosure triangle", () => {
    const { container } = render(<Collapsible title="More" defaultOpen><p>x</p></Collapsible>);
    expect(container.querySelector("details, summary")).toBeNull();
    expect(container.querySelector("svg.ui-collapsible-chevron.lucide-chevron-down")).not.toBeNull();
    expect(screen.getByRole("button", { name: "More" }).getAttribute("aria-expanded")).toBe("true");
  });

  it.each([true, false])("opens only one FAQ answer at a time (compact=%s)", async compact => {
    const user = userEvent.setup();
    render(<I18nextProvider i18n={createLocale("en")}><ProductGuide compact={compact} /></I18nextProvider>);
    const questions = screen.getAllByRole("button");
    const last = questions[questions.length - 1];
    await user.click(questions[0]);
    expect(screen.getAllByRole("button", { expanded: true })).toEqual([questions[0]]);
    last.focus();
    await user.keyboard("{Enter}");
    expect(screen.getAllByRole("button", { expanded: true })).toEqual([last]);
    await user.keyboard(" ");
    expect(screen.queryByRole("button", { expanded: true })).toBeNull();
  });

  it("keeps FAQ answers in prerendered HTML for crawlers", () => {
    const html = renderToString(<I18nextProvider i18n={createLocale("en")}><ProductGuide compact /></I18nextProvider>);
    expect(html).toContain("Can I call Santa for free?");
    expect(html).not.toMatch(/<details|<summary/);
    expect(html).toContain("aria-expanded=\"false\"");
    const answer = en.publicContent.faq[1].answer.replace(/&/g, "&amp;").replace(/'/g, "&#x27;").replace(/"/g, "&quot;");
    expect(html).toContain(answer.slice(0, 40));
    expect(html).toMatch(/hidden=""[^>]*><p>/);
  });
});
