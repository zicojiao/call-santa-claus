import { useTranslation } from "react-i18next";
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type RefObject } from "react";
import { CircleAlert, CircleCheck, Loader2, Mail, ShieldCheck } from "lucide-react";
import { signInWithEmail, signInWithGoogle } from "../lib/auth-client";
import { useLeavingFlag } from "../lib/use-leaving-flag";
import { trackEvent } from "../lib/product-tracking";
import { localizedPath } from "../lib/locale-path";
import { isUiLocale } from "../i18n";
import { Dialog, DialogClose } from "./ui/dialog";
import { GoogleIcon } from "./ui/google-icon";

const RESEND_SECONDS = 60;
export type SignInMethod = "google" | "email";
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
export const isEmail = (value: string) => EMAIL.test(value.trim());

/** Fixed flake positions so server and client render the same header. */
const FLAKES = [
  [6, 0, 9, 3], [15, -4, 11, 2], [24, -1.5, 8, 3], [33, -6, 12, 2], [44, -2.5, 10, 4], [53, -7.5, 9, 2],
  [62, -3.5, 11, 3], [71, -5, 8, 2], [80, -1, 10, 3], [89, -6.5, 12, 2], [96, -2, 9, 3], [39, -8.5, 11, 2],
] as const;

/** Garland, gentle snowfall and a warm glow; static under prefers-reduced-motion. */
function SignInSky() {
  return <>
    <span className="signin-garland" />
    <span className="signin-snow">
      {FLAKES.map(([x, delay, duration, size], i) =>
        <i key={i} style={{ "--x": `${x}%`, "--d": `${delay}s`, "--t": `${duration}s`, "--s": `${size}px` } as CSSProperties} />)}
    </span>
  </>;
}

/** Santa's portrait in a gold ring, reused from the homepage artwork (5 KB AVIF). */
function SantaBadge() {
  return <picture className="signin-santa">
    <source srcSet="/images/santa-192-v2.avif?v=spatius-smile" type="image/avif" />
    <img src="/images/santa-384.webp?v=spatius-smile" alt="" width={96} height={128} decoding="async" />
  </picture>;
}

/**
 * Sign-in dialog for gift senders, shown as a bottom sheet on phones.
 * `prepare` saves the form before leaving and returns the post-sign-in address, or null when
 * the draft cannot be kept.
 */
export function GiftSignIn({ open, onOpenChange, google, email: emailEnabled, notice, prepare, returnFocusRef, forGiftList = false }: {
  open: boolean; onOpenChange: (open: boolean) => void; google: boolean; email: boolean;
  notice?: string; forGiftList?: boolean; prepare: (method: SignInMethod) => string | null;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}) {
  const { t, i18n } = useTranslation();
  const placement = "gift_form";
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  // Back from Google without an account (Back, bfcache restore, tab switch back).
  const opening = useLeavingFlag(8000, () => trackEvent("signin_return_without_login", { method: "google", placement }));
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [checked, setChecked] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const locale = isUiLocale(i18n.resolvedLanguage) ? i18n.resolvedLanguage : "en";

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn(s => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const address = email.trim();
  const problem = !checked ? "" : !address ? t("gift.form.emailRequired") : !isEmail(address) ? t("gift.errors.email") : "";

  async function continueWithGoogle() {
    if (opening.leaving) return;
    setError("");
    trackEvent("signin_click", { method: "google", placement });
    const back = prepare("google");
    if (!back) { setError(t("gift.form.storageNeeded")); return; }
    opening.start();
    try { await signInWithGoogle(back); }
    catch { opening.stop(); setError(t("gift.form.signInUnavailable")); }
  }

  async function sendLink(event?: FormEvent) {
    event?.preventDefault();
    event?.stopPropagation();
    if (sending || resendIn > 0) return;
    const to = sentTo || address;
    if (!sentTo) {
      setChecked(true);
      if (!to || !isEmail(to)) { inputRef.current?.focus(); return; }
    }
    setError("");
    trackEvent("signin_click", { method: "email", placement });
    const back = prepare("email");
    if (!back) { setError(t("gift.form.storageNeeded")); return; }
    setSending(true);
    try {
      await signInWithEmail(to, back);
      setSentTo(to); setResendIn(RESEND_SECONDS);
      trackEvent("signin_email_sent", { method: "email", placement });
    } catch (e) {
      const status = (e as { status?: number }).status;
      setError(t(status === 429 ? "gift.errors.tooMany" : status === 400 ? "gift.errors.email" : "gift.form.signInUnavailable"));
    } finally { setSending(false); }
  }

  function changeEmail() {
    setSentTo(""); setResendIn(0); setChecked(false);
    requestAnimationFrame(() => { inputRef.current?.focus(); inputRef.current?.select(); });
  }

  const inputId = `${id}-email`;
  const describedBy = problem ? `${inputId}-error` : undefined;

  return <Dialog open={open} onOpenChange={onOpenChange} className="signin-dialog" closeLabel={t("common.close")}
    onCloseAutoFocus={event => {
      const button = returnFocusRef.current;
      if (!button || button.disabled) return;
      event.preventDefault();
      button.focus();
    }}
    decor={<SignInSky />} icon={<SantaBadge />} title={t(forGiftList ? "gift.mine.title" : "gift.form.signInTitle")}
    description={forGiftList ? undefined : t("gift.form.signInBody")}>
    <div className="signin-body">
      {(notice || error) && <p className="signin-alert" role="alert"><CircleAlert size={16} aria-hidden="true" /><span>{error || notice}</span></p>}

      {google && <button type="button" className="google-button" aria-disabled={opening.leaving || undefined} aria-busy={opening.leaving}
        data-loading={opening.leaving || undefined} onClick={() => void continueWithGoogle()}>
        <GoogleIcon size={18} />
        <span>{t(opening.leaving ? "gift.form.signingIn" : "gift.form.signInGoogle")}</span>
        {opening.leaving && <Loader2 className="ui-spin google-button-spinner" size={16} aria-hidden="true" />}
      </button>}

      {emailEnabled && <>
        {google && <div className="ui-divider"><span>{t("gift.form.orEmail")}</span></div>}
        {sentTo ? <div className="signin-sent" role="status">
          <CircleCheck size={20} aria-hidden="true" />
          <div className="signin-sent-text">
            <strong>{t("gift.form.emailSentTitle")}</strong>
            <p>{t("gift.form.emailSent", { email: sentTo })}</p>
            <div className="signin-sent-actions">
              <button type="button" className="text-button" onClick={changeEmail}>{t("gift.form.changeEmail")}</button>
              <button type="button" className="text-button signin-resend" disabled={sending || resendIn > 0} onClick={() => void sendLink()}>
                {sending ? t("gift.form.sending") : resendIn > 0 ? t("gift.form.resendIn", { seconds: resendIn }) : t("gift.form.resend")}
              </button>
            </div>
          </div>
        </div> : <form className="signin-email" data-pwa-draft={!!address || sending || undefined} noValidate onSubmit={e => void sendLink(e)}>
          <label className="ui-label" htmlFor={inputId}>{t("gift.form.email")}</label>
          <div className="signin-email-row">
            <div className="ui-input-icon">
              <Mail size={16} aria-hidden="true" />
              <input ref={inputRef} id={inputId} className="ui-input" type="email" autoComplete="email" inputMode="email" enterKeyHint="send"
                value={email} maxLength={254} placeholder={t("gift.form.emailPlaceholder")} aria-invalid={!!problem} aria-describedby={describedBy}
                onChange={e => setEmail(e.target.value)} onBlur={() => { if (address) setChecked(true); }} />
            </div>
            <button type="submit" className="button secondary signin-send" aria-busy={sending} data-empty={!address || undefined}>
              {sending && <Loader2 className="ui-spin" size={16} aria-hidden="true" />}
              <span>{t(sending ? "gift.form.sending" : "gift.form.emailSend")}</span>
            </button>
          </div>
          {problem && <p className="ui-error" id={`${inputId}-error`} role="alert"><CircleAlert size={14} aria-hidden="true" />{problem}</p>}
        </form>}
      </>}

      {!google && !emailEnabled && <p className="ui-notice" role="status">{t("gift.form.signInUnavailable")}</p>}
    </div>
    <div className="signin-footer">
      <DialogClose className="text-button signin-later">{t("gift.form.cancel")}</DialogClose>
      <p className="signin-fineprint">
        <ShieldCheck size={14} aria-hidden="true" />
        <span>{t("gift.form.signInFinePrint")} <a href={localizedPath(locale, "/privacy")} target="_blank" rel="noopener">{t("footer.privacy")}</a></span>
      </p>
    </div>
  </Dialog>;
}
