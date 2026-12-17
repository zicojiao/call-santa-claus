import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Check } from "lucide-react";
import type { ReactNode } from "react";

/** shadcn-style checkbox with its label; Space toggles, the whole row is the click target. */
export function Checkbox({ id, checked, onCheckedChange, disabled, children }: {
  id: string; checked: boolean; onCheckedChange: (checked: boolean) => void; disabled?: boolean; children: ReactNode;
}) {
  return <div className="ui-checkbox-row" data-disabled={disabled || undefined}>
    <CheckboxPrimitive.Root id={id} className="ui-checkbox" checked={checked} disabled={disabled} onCheckedChange={next => onCheckedChange(next === true)}>
      <CheckboxPrimitive.Indicator className="ui-checkbox-indicator"><Check size={14} strokeWidth={3} aria-hidden="true" /></CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
    <label htmlFor={id}>{children}</label>
  </div>;
}
