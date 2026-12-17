import { CircleAlert, Info } from "lucide-react";
import type { ReactNode } from "react";

/** Label, optional marker, control, hint and a friendly error, laid out the same everywhere. */
export function Field({ id, label, optional, optionalLabel, hint, hintIcon, error, counter, children, className }: {
  id: string; label: ReactNode; optional?: boolean; optionalLabel?: string; hint?: ReactNode; hintIcon?: ReactNode;
  error?: ReactNode; counter?: { value: number; max: number }; children: ReactNode; className?: string;
}) {
  return <div className={["ui-field", className].filter(Boolean).join(" ")} data-invalid={error ? true : undefined}>
    <div className="ui-field-label-row">
      <label className="ui-label" htmlFor={id}>{label}</label>
      {optional && <span className="ui-optional">{optionalLabel}</span>}
      {counter && <span className="ui-counter" aria-hidden="true" data-near={counter.value > counter.max * .85 || undefined}>{counter.value}/{counter.max}</span>}
    </div>
    {children}
    {error ? <p className="ui-error" id={`${id}-error`} role="alert"><CircleAlert size={14} aria-hidden="true" />{error}</p>
      : hint ? <p className="ui-hint" id={`${id}-hint`}>{hintIcon ?? <Info size={14} aria-hidden="true" />}<span>{hint}</span></p> : null}
  </div>;
}

/** `aria-describedby` for a control inside <Field>. */
export const describedBy = (id: string, error?: unknown, hint?: unknown) => error ? `${id}-error` : hint ? `${id}-hint` : undefined;
