import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";
import type { ReactNode } from "react";

export type Choice<T extends string> = { value: T; label: ReactNode; icon?: ReactNode; description?: ReactNode; lang?: string };

/**
 * Single choice shown as cards, a segmented control or chips. Radix RadioGroup supplies
 * radiogroup/radio semantics and roving focus: Tab enters the group, arrow keys move and select.
 * `allowEmpty` lets the chosen chip be cleared by choosing it again (click, Space).
 */
export function ChoiceGroup<T extends string>({ value, onValueChange, choices, variant = "cards", label, labelledBy, describedBy, allowEmpty, className, orientation }: {
  value: T | ""; onValueChange: (value: T | "") => void; choices: readonly Choice<T>[];
  variant?: "cards" | "segmented" | "chips"; label?: string; labelledBy?: string; describedBy?: string;
  allowEmpty?: boolean; className?: string; orientation?: "horizontal" | "vertical";
}) {
  return <RadioGroupPrimitive.Root value={value} onValueChange={next => onValueChange(next as T)} aria-label={label} aria-labelledby={labelledBy}
    aria-describedby={describedBy} orientation={orientation} loop className={["ui-choice-group", `ui-choice-${variant}`, className].filter(Boolean).join(" ")}>
    {choices.map(choice => <RadioGroupPrimitive.Item key={choice.value} value={choice.value} className="ui-choice" lang={choice.lang}
      onClick={allowEmpty && choice.value === value ? event => { event.preventDefault(); onValueChange(""); } : undefined}>
      {choice.icon && <span className="ui-choice-icon" aria-hidden="true">{choice.icon}</span>}
      <span className="ui-choice-text">
        <span className="ui-choice-label">{choice.label}</span>
        {choice.description && <span className="ui-choice-description">{choice.description}</span>}
      </span>
    </RadioGroupPrimitive.Item>)}
  </RadioGroupPrimitive.Root>;
}
