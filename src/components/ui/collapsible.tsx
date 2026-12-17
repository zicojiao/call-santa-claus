import { ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

/**
 * shadcn-style Collapsible. The trigger is a real button with aria-expanded and aria-controls
 * (Enter/Space toggle) and a ChevronDown that turns when open. Unlike Radix Collapsible, the
 * content stays mounted while closed (just `hidden`), as <details> did, so prerendered FAQ
 * answers remain in the HTML for crawlers and form fields keep their DOM state.
 */
export function Collapsible({ title, children, className, triggerClassName, contentClassName, defaultOpen = false, open: controlled, onOpenChange }: {
  title: ReactNode; children: ReactNode; className?: string; triggerClassName?: string; contentClassName?: string;
  defaultOpen?: boolean; open?: boolean; onOpenChange?: (open: boolean) => void;
}) {
  const id = useId();
  const [uncontrolled, setUncontrolled] = useState(defaultOpen);
  const open = controlled ?? uncontrolled;
  const state = open ? "open" : "closed";
  const toggle = () => { if (controlled === undefined) setUncontrolled(!open); onOpenChange?.(!open); };
  return <div className={["ui-collapsible", className].filter(Boolean).join(" ")} data-state={state}>
    <button type="button" className={["ui-collapsible-trigger", triggerClassName].filter(Boolean).join(" ")} aria-expanded={open} aria-controls={`${id}-content`} data-state={state} onClick={toggle}>
      <span className="ui-collapsible-title">{title}</span>
      <ChevronDown size={18} aria-hidden="true" className="ui-collapsible-chevron" />
    </button>
    <div id={`${id}-content`} className={["ui-collapsible-content", contentClassName].filter(Boolean).join(" ")} data-state={state} hidden={!open}>{children}</div>
  </div>;
}
