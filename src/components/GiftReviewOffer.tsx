import { CircleCheck, Gift, Link2, LoaderCircle, Send } from "lucide-react";
import { useRef, useState, type CSSProperties, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { request, RequestError } from "../lib/api-client";
import { trackEvent } from "../lib/product-tracking";
import { Dialog } from "./ui/dialog";

const morePlatforms = [
  "X", "Threads", "Reddit", "Pinterest", "LinkedIn", "Bluesky", "Mastodon", "Tumblr", "Lemon8",
  "Twitch", "Vimeo", "Dailymotion", "Likee", "Kwai", "Kuaishou", "Douyin", "RedNote",
  "Bilibili", "Weibo", "WeChat Channels", "LINE VOOM", "Naver", "VK", "OK", "Telegram", "WhatsApp Channels", "Snapchat",
];

export function GiftReviewOffer({ triggerId }: { triggerId?: string }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef("");
  const trigger = useRef<HTMLButtonElement>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (!url.trim()) { setError("gift.review.invalid"); return; }
    setBusy(true);
    try {
      requestId.current ||= crypto.randomUUID();
      await request("/gift/review", { requestId: requestId.current, url: url.trim() }, t);
      trackEvent("gift_review_submitted");
      setSent(true);
      setUrl("");
    } catch (e) {
      setError(e instanceof RequestError ? e.errorKey : "gift.review.invalid");
    } finally { setBusy(false); }
  }
  return <section className="gift-review-offer panel" aria-label={t("gift.review.title")}>
    <h3>{t("gift.review.title")}</h3>
    <p>{t("gift.review.instructions")}</p>
    <p className="gift-review-reward"><Gift size={22} aria-hidden="true" /><strong>{t("gift.review.reward")}</strong></p>
    {sent ? <p role="status"><strong>{t("gift.review.pending")}</strong> {t("gift.review.sent")}</p> :
      <button id={triggerId} className="button primary" type="button" ref={trigger} onClick={() => { setOpen(true); trackEvent("gift_review_opened"); }}>{t("gift.errors.accountLimit")}</button>}
    <Dialog className="gift-review-dialog" description={!sent && t("gift.review.choice")} open={open} onOpenChange={value => { if (!busy) setOpen(value); }} title={t(sent ? "gift.review.pending" : "gift.errors.accountLimit")}
      closeLabel={t("common.close")} onCloseAutoFocus={e => { if (trigger.current) { e.preventDefault(); trigger.current.focus(); } }}>
      {sent ? <div className="gift-review-confirmation" role="status">
        <div className="gift-review-confetti" aria-hidden="true">{Array.from({ length: 30 }, (_, i) =>
          <i key={i} style={{
            left: ((i * 37) % 100) + "%", animationDelay: ((i * 53) % 300) + "ms",
            "--drift": ((i * 29) % 76 - 38) + "px", "--turn": (i % 2 ? 300 : -240) + "deg",
          } as CSSProperties} />)}</div>
        <CircleCheck aria-hidden="true" size={44} />
        <p>{t("gift.review.sent")}</p>
        <button type="button" className="button secondary" onClick={() => setOpen(false)}>{t("common.close")}</button>
      </div> : <form className="gift-review-form" onSubmit={submit}>
        <label className="gift-review-field">{t("gift.review.url")}
          <span className="gift-review-url"><Link2 size={19} aria-hidden="true" />
            <input type="url" enterKeyHint="go" autoCapitalize="none" spellCheck={false} required placeholder={i18n.resolvedLanguage === "zh-CN" ? "https://www.xiaohongshu.com/explore/…" : "https://www.facebook.com/reel/…"} value={url} maxLength={2048} disabled={busy}
              onChange={e => { setUrl(e.target.value); setError(""); requestId.current = ""; }} />
          </span>
        </label>
        <details className="gift-review-platforms">
          <summary>{t("gift.review.morePlatforms")}</summary>
          <p>{morePlatforms.join(" · ")}</p>
        </details>
        {error && <p role="alert">{t(error)}</p>}
        <button className="button primary" disabled={busy || !url.trim()} aria-busy={busy}>{busy ? <LoaderCircle className="ui-spin" size={18} aria-hidden="true" /> : <Send size={17} aria-hidden="true" />}
          {t(busy ? "gift.review.submitting" : "gift.review.submit")}</button>
      </form>}
    </Dialog>
  </section>;
}
