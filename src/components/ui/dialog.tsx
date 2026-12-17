import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * shadcn-style Dialog on Radix: a centred card on wider screens, a bottom sheet on phones.
 * Radix supplies the focus trap, Esc/outside-click dismissal, scroll lock and focus return.
 */
export function Dialog({ open, onOpenChange, onCloseAutoFocus, title, description, icon, decor, closeLabel, className, children }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: ReactNode; description?: ReactNode; icon?: ReactNode;
  /** Decorative layer drawn behind the header (hidden from assistive technology). */
  decor?: ReactNode;
  closeLabel: string; className?: string; children: ReactNode; onCloseAutoFocus?: (event: Event) => void;
}) {
  const [viewportBox, setViewportBox] = useState<HTMLDivElement | null>(null);
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!viewportBox || !viewport) return;
    let frame = 0;
    const sync = () => {
      viewportBox.style.top = viewport.offsetTop + "px";
      viewportBox.style.height = viewport.height + "px";
      const dialog = content.current;
      const field = document.activeElement;
      if (!dialog || !(field instanceof HTMLElement) || !field.matches("input, textarea, select") || !dialog.contains(field)) return;
      // 只滚动弹窗自身，避免 Safari 再次平移背景页面。
      const bounds = dialog.getBoundingClientRect();
      const rect = field.getBoundingClientRect();
      if (rect.bottom > bounds.bottom - 12) dialog.scrollTop += rect.bottom - bounds.bottom + 12;
      else if (rect.top < bounds.top + 12) dialog.scrollTop += rect.top - bounds.top - 12;
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sync);
    };
    sync();
    viewport.addEventListener("resize", schedule);
    viewport.addEventListener("scroll", schedule);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", schedule);
      viewport.removeEventListener("scroll", schedule);
    };
  }, [viewportBox]);
  return <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="ui-dialog-overlay" />
      <div className="ui-dialog-viewport" ref={setViewportBox}>
        <DialogPrimitive.Content ref={content} onOpenAutoFocus={event => {
          if (window.matchMedia?.("(pointer: coarse)").matches) {
            event.preventDefault();
            content.current?.focus({ preventScroll: true });
          }
        }} className={["ui-dialog", className].filter(Boolean).join(" ")} onCloseAutoFocus={onCloseAutoFocus}
          {...(description ? {} : { "aria-describedby": undefined })}>
          <div className="ui-dialog-header">
            {decor && <div className="ui-dialog-decor" aria-hidden="true">{decor}</div>}
            {icon && <span className="ui-dialog-icon" aria-hidden="true">{icon}</span>}
            <DialogPrimitive.Title className="ui-dialog-title">{title}</DialogPrimitive.Title>
            {description && <DialogPrimitive.Description className="ui-dialog-description">{description}</DialogPrimitive.Description>}
          </div>
          {children}
          <DialogPrimitive.Close className="ui-dialog-close" aria-label={closeLabel}><X size={18} aria-hidden="true" /></DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </div>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>;
}

export const DialogClose = DialogPrimitive.Close;
