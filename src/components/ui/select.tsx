import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

export type SelectOption<T extends string> = { value: T; label: ReactNode; lang?: string; description?: ReactNode };

/**
 * shadcn-style Select on Radix: keyboard (arrows, typeahead, Home/End, Esc), focus return and
 * listbox semantics come from Radix. The popover is portalled and limited to the space the
 * viewport has, so it is never clipped on a phone; it scrolls instead.
 */
export function Select<T extends string>({ id, value, onValueChange, options, label, describedBy, invalid, className }: {
  id?: string; value: T; onValueChange: (value: T) => void; options: readonly SelectOption<T>[];
  /** Accessible name when no <label htmlFor> points at the trigger. */
  label?: string; describedBy?: string; invalid?: boolean; className?: string;
}) {
  const current = options.find(o => o.value === value);
  return <SelectPrimitive.Root value={value} onValueChange={next => onValueChange(next as T)}>
    <SelectPrimitive.Trigger id={id} className={["ui-select-trigger", className].filter(Boolean).join(" ")} aria-label={label}
      aria-describedby={describedBy} aria-invalid={invalid || undefined}>
      <span className="ui-select-value" lang={current?.lang}><SelectPrimitive.Value>{current?.label}</SelectPrimitive.Value></span>
      <SelectPrimitive.Icon className="ui-select-icon"><ChevronDown size={16} aria-hidden="true" /></SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content className="ui-select-content" position="popper" sideOffset={6} collisionPadding={12}>
        <SelectPrimitive.Viewport className="ui-select-viewport">
          {options.map(option => <SelectPrimitive.Item key={option.value} value={option.value} className="ui-select-item" lang={option.lang}>
            <SelectPrimitive.ItemIndicator className="ui-select-check"><Check size={15} aria-hidden="true" /></SelectPrimitive.ItemIndicator>
            <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
            {option.description && <span className="ui-select-description">{option.description}</span>}
          </SelectPrimitive.Item>)}
        </SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  </SelectPrimitive.Root>;
}
