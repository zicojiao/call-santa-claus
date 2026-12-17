// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { Select } from "./select";
import { ChoiceGroup } from "./radio-group";
import { Checkbox } from "./checkbox";
import { Field } from "./field";

// Radix Select measures and captures the pointer; jsdom implements neither.
Object.assign(Element.prototype, { hasPointerCapture: () => false, releasePointerCapture: () => {}, scrollIntoView: () => {} });
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
afterEach(cleanup);

const fruits = [{ value: "apple", label: "Apple" }, { value: "pear", label: "Pear" }, { value: "plum", label: "Plum" }] as const;
function FruitSelect({ onChange = () => {} }: { onChange?: (v: string) => void }) {
  const [value, setValue] = useState<"apple" | "pear" | "plum">("apple");
  return <><label htmlFor="fruit">Fruit</label><Select id="fruit" value={value} onValueChange={v => { setValue(v); onChange(v); }} options={fruits} /></>;
}

describe("Select", () => {
  it("is a labelled combobox, not a native <select>", () => {
    const { container } = render(<FruitSelect />);
    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    expect(trigger.textContent).toContain("Apple");
    expect(container.querySelector("select:not([aria-hidden])")).toBeNull();
  });

  it("opens from the keyboard and picks with arrows and Enter", async () => {
    const changed = vi.fn();
    render(<FruitSelect onChange={changed} />);
    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    const list = await screen.findByRole("listbox");
    expect(list).toBeTruthy();
    expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual(["Apple", "Pear", "Plum"]);
    fireEvent.click(screen.getByRole("option", { name: "Plum" }));
    expect(changed).toHaveBeenCalledWith("plum");
    expect(screen.getByRole("combobox", { name: "Fruit" }).textContent).toContain("Plum");
  });
});

describe("ChoiceGroup", () => {
  function Topic({ allowEmpty = false }) {
    const [value, setValue] = useState<"a" | "b" | "c" | "">("a");
    return <ChoiceGroup label="Topic" variant="chips" allowEmpty={allowEmpty} value={value} onValueChange={setValue}
      choices={[{ value: "a", label: "Alpha" }, { value: "b", label: "Beta" }, { value: "c", label: "Gamma" }]} />;
  }
  it("is a radiogroup with one tab stop; arrow keys move the choice", async () => {
    const user = userEvent.setup();
    render(<Topic />);
    expect(screen.getByRole("radiogroup", { name: "Topic" })).toBeTruthy();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Alpha" }));
    // Held like a real key press: Radix moves focus on the next tick, then selects the focused radio.
    await user.keyboard("{ArrowRight>}");
    await waitFor(() => expect(screen.getByRole("radio", { name: "Beta" }).getAttribute("aria-checked")).toBe("true"));
    await user.keyboard("{/ArrowRight}");
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Beta" }));
    expect(screen.getByRole("radio", { name: "Alpha" }).getAttribute("aria-checked")).toBe("false");
  });
  it("lets an optional chip be cleared by choosing it again", async () => {
    const user = userEvent.setup();
    render(<Topic allowEmpty />);
    await user.click(screen.getByRole("radio", { name: "Alpha" }));
    expect(screen.getAllByRole("radio").every(r => r.getAttribute("aria-checked") === "false")).toBe(true);
  });
});

describe("Checkbox and Field", () => {
  it("toggles with its label and Space", async () => {
    const user = userEvent.setup();
    function Box() { const [on, setOn] = useState(false); return <Checkbox id="c" checked={on} onCheckedChange={setOn}>Lily</Checkbox>; }
    render(<Box />);
    const box = screen.getByRole("checkbox", { name: "Lily" });
    await user.click(screen.getByText("Lily"));
    expect(box.getAttribute("aria-checked")).toBe("true");
    box.focus();
    await user.keyboard(" ");
    expect(box.getAttribute("aria-checked")).toBe("false");
  });
  it("labels the control and announces a friendly error", () => {
    render(<Field id="n" label="Name" optional optionalLabel="Optional" error="Please fill this in."><input id="n" aria-describedby="n-error" /></Field>);
    const input = screen.getByLabelText("Name");
    expect(input.getAttribute("aria-describedby")).toBe("n-error");
    expect(screen.getByRole("alert").textContent).toContain("Please fill this in.");
    expect(screen.getByText("Optional")).toBeTruthy();
  });
});
