import { knownQa } from "../lib/browser-qa";
import { useTranslation } from "react-i18next";
import { useEffect, useId, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import {
  SiBluesky, SiFacebook, SiImessage, SiInstagram, SiKakaotalk, SiLine, SiMessenger, SiPinterest, SiReddit, SiSinaweibo, SiSnapchat,
  SiTelegram, SiThreads, SiTiktok, SiViber, SiWechat, SiWhatsapp, SiX,
} from "@icons-pack/react-simple-icons";
import { encode } from "uqr";
import {
  CalendarClock, Check, ChevronDown, Copy, ExternalLink, Gift as GiftIcon, Link2, Linkedin, Mail, MessageSquareText, Pencil, Phone,
  RotateCcw, Share2, ShieldCheck, Timer, X as Close,
} from "lucide-react";
import type { Gift, Translate } from "../lib/gift";
import { GIFT_CONFIG } from "../lib/gift-config";
import { SHARE_MESSAGE_MAX, giftImagePath, giftImageTitle, ogDescription, ogTitle, shareEmail, shareMessage } from "../lib/gift-share-text";
import { orderedPlatforms, shareAction, withSource, type Device, type ShareChannel, type SharePlatform } from "../lib/share-targets";
import { trackEvent } from "../lib/product-tracking";

export type ShareReady = { token: string; id: string; shortId: string; expires: number; voice: boolean; live: boolean; gift: Gift; url: string };
type IconProps = { size?: number; color?: string; "aria-hidden"?: boolean };

/** Brand icons (simple-icons; LinkedIn is not in simple-icons, so lucide's) on each brand's colour. */
export const PLATFORM_STYLE: Record<SharePlatform, { icon: ComponentType<IconProps>; bg: string; fg?: string }> = {
  sms: { icon: MessageSquareText, bg: "#34c759" }, whatsapp: { icon: SiWhatsapp, bg: "#25d366" }, messenger: { icon: SiMessenger, bg: "#0866ff" },
  telegram: { icon: SiTelegram, bg: "#26a5e4" }, email: { icon: Mail, bg: "#5f6b66" }, line: { icon: SiLine, bg: "#06c755" },
  kakaotalk: { icon: SiKakaotalk, bg: "#fee500", fg: "#191919" }, wechat: { icon: SiWechat, bg: "#07c160" }, facebook: { icon: SiFacebook, bg: "#0866ff" },
  x: { icon: SiX, bg: "#000000" }, threads: { icon: SiThreads, bg: "#000000" }, bluesky: { icon: SiBluesky, bg: "#0285ff" },
  reddit: { icon: SiReddit, bg: "#ff4500" }, pinterest: { icon: SiPinterest, bg: "#e60023" }, linkedin: { icon: Linkedin, bg: "#0a66c2" },
  viber: { icon: SiViber, bg: "#7360f2" }, snapchat: { icon: SiSnapchat, bg: "#fffc00", fg: "#111111" }, instagram: { icon: SiInstagram, bg: "#e1306c" },
  tiktok: { icon: SiTiktok, bg: "#000000" }, weibo: { icon: SiSinaweibo, bg: "#e6162d" },
};

function detectDevice(): Device {
  if (typeof navigator === "undefined") return { mobile: false, apple: false };
  const ua = navigator.userAgent;
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  return { mobile: coarse && /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || /iPad/.test(ua) && coarse, apple: /iPhone|iPad|iPod|Macintosh/.test(ua) };
}

async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    // Older browsers and some in-app browsers: a hidden textarea and the legacy command.
    const area = document.createElement("textarea");
    area.value = text; area.setAttribute("readonly", ""); area.style.position = "fixed"; area.style.opacity = "0";
    document.body.appendChild(area); area.select();
    const done = document.execCommand?.("copy") ?? false;
    area.remove();
    return done;
  }
}

/** A QR code drawn from the encoded matrix, so no markup from a library is injected. */
function QrCode({ value, label }: { value: string; label: string }) {
  const { size, data } = useMemo(() => encode(value, { border: 2, ecc: "M" }), [value]);
  const path = data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return <svg className="share-qr-code" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
    <rect width={size} height={size} fill="#fff" /><path d={path} fill="#123d2f" />
  </svg>;
}

type Notice = { kind: "copied-for"; platform: SharePlatform; open?: string } | { kind: "qr"; platform: SharePlatform } | null;

export function GiftShareActions({ ready, giftT, text, placement }: {
  ready: Pick<ShareReady, "id" | "shortId" | "gift" | "url">;
  giftT: Translate;
  text: string;
  placement: "gift_form" | "gift_history";
}) {
  const { t } = useTranslation();
  const uid = useId();
  const { gift } = ready;
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [device, setDevice] = useState<Device>({ mobile: false, apple: false });
  const [canShare, setCanShare] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => { setDevice(detectDevice()); setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function"); }, []);
  useEffect(() => () => clearTimeout(copiedTimer.current), []);
  useEffect(() => { trackEvent("share_panel_view", { gift: ready.id, placement }); }, [ready.id, placement]);

  const linkFor = (channel: ShareChannel) => {
    const url = new URL(withSource(ready.url, channel));
    if (knownQa()) url.searchParams.set("utm_source", "launch_qa");
    return url.href;
  };
  const contentFor = (channel: ShareChannel) => {
    const url = linkFor(channel);
    const email = shareEmail(giftT, gift, text, url);
    return { url, message: text, title: ogTitle(giftT, gift), image: new URL(giftImagePath(ready.shortId), url).href, emailSubject: email.subject, emailBody: email.body };
  };
  const track = (channel: ShareChannel) => trackEvent("gift_shared", { gift: ready.id, channel, placement });
  const { primary, more } = orderedPlatforms(gift.lang, device);
  const label = (p: SharePlatform) => t(`gift.share.platforms.${p}`);
  const displayUrl = ready.url.replace(/^https?:\/\//, "");

  async function copyShareText(text: string, channel: ShareChannel) {
    const copied = await copyText(text);
    if (copied) trackEvent("share_copy", { gift: ready.id, placement, channel });
    return copied;
  }
  async function copyLink() {
    // The copied link carries the copy code (?s=cp) like every other shared link; the field shows it without.
    if (await copyShareText(linkFor("copy"), "copy")) {
      setCopied(true); track("copy");
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 2500);
    }
  }
  async function nativeShare() {
    const url = linkFor("native");
    try {
      await navigator.share({ title: ogTitle(giftT, gift), text, url });
      trackEvent("share_native", { gift: ready.id, placement, result: "shared" });
      track("native");
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") trackEvent("share_native", { gift: ready.id, placement, result: "cancelled" });
      else await copyLink();
    }
  }
  async function choose(platform: SharePlatform) {
    const action = shareAction(platform, contentFor(platform), device);
    track(platform);
    if (action.kind === "link") {
      setNotice(null);
      if (action.newTab) window.open(action.href, "_blank", "noopener,noreferrer");
      else location.href = action.href;
      return;
    }
    if (action.kind === "qr") { setNotice({ kind: "qr", platform }); trackEvent("share_qr_shown", { gift: ready.id, placement, channel: platform }); return; }
    const content = contentFor(platform);
    await copyShareText(`${content.message} ${content.url}`, platform);
    setNotice({ kind: "copied-for", platform, open: action.open });
  }

  const tile = (platform: SharePlatform) => {
    const { icon: Icon, bg, fg } = PLATFORM_STYLE[platform];
    const Glyph = platform === "sms" && device.apple ? SiImessage : Icon;
    return <li key={platform}>
      <button type="button" className="share-tile" onClick={() => void choose(platform)} aria-describedby={notice?.platform === platform ? `${uid}-notice` : undefined}>
        <span className="share-tile-icon" style={{ background: bg, color: fg ?? "#fff" }}><Glyph size={22} aria-hidden /></span>
        <span className="share-tile-label">{label(platform)}</span>
      </button>
    </li>;
  };

  return <div className="share-actions">
        <div className="share-link-row">
          <label className="sr-only" htmlFor={`${uid}-link`}>{t("gift.ready.linkLabel")}</label>
          <div className="share-link-field">
            <Link2 size={16} aria-hidden="true" />
            <input id={`${uid}-link`} className="share-link-input" readOnly value={displayUrl} onFocus={e => e.currentTarget.select()} />
          </div>
          <button type="button" className="share-copy" data-copied={copied || undefined} aria-label={t(copied ? "gift.ready.copied" : "gift.ready.copy")} onClick={() => void copyLink()}>
            {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
            <span aria-hidden="true">{t(copied ? "gift.ready.copied" : "gift.ready.copy")}</span>
          </button>
        </div>
        <p className="sr-only" role="status" aria-live="polite">{copied ? t("gift.ready.copied") : ""}</p>

        {device.mobile && canShare && <button type="button" className="button primary share-native" onClick={() => void nativeShare()}>
          <Share2 size={18} aria-hidden="true" /> {t("gift.ready.shareNative")}
        </button>}

        <div className="share-apps">
          <p className="share-apps-title" id={`${uid}-apps`}>{t(device.mobile && canShare ? "gift.ready.orChooseApp" : "gift.ready.sendWith")}</p>
          <ul className="share-grid" aria-labelledby={`${uid}-apps`}>{primary.map(tile)}</ul>
          {moreOpen && <ul className="share-grid share-grid-more" id={`${uid}-more`} aria-label={t("gift.ready.moreApps")}>{more.map(tile)}</ul>}
          <button type="button" className="share-more-toggle" aria-expanded={moreOpen} aria-controls={`${uid}-more`} onClick={() => setMoreOpen(o => !o)}>
            {t(moreOpen ? "gift.ready.fewerApps" : "gift.ready.moreApps")} <ChevronDown size={16} aria-hidden="true" data-open={moreOpen || undefined} />
          </button>
        </div>

        {notice && <div className="share-notice" id={`${uid}-notice`} role="status">
          {notice.kind === "qr" ? <div className="share-qr">
            <QrCode value={linkFor(notice.platform)} label={t("gift.ready.qrLabel", { app: label(notice.platform) })} />
            <div>
              <strong>{t("gift.ready.qrTitle", { app: label(notice.platform) })}</strong>
              <p>{t("gift.ready.qrBody", { app: label(notice.platform) })}</p>
              <button type="button" className="share-inline-button" onClick={() => void copyShareText(`${text} ${linkFor(notice.platform)}`, notice.platform).then(ok => ok && setNotice({ kind: "copied-for", platform: notice.platform }))}>
                <Copy size={15} aria-hidden="true" /> {t("gift.ready.copyMessage")}
              </button>
            </div>
          </div> : <div className="share-copied-for">
            <Check size={18} aria-hidden="true" />
            <div>
              <strong>{t("gift.ready.copiedFor", { app: label(notice.platform) })}</strong>
              {notice.open && <a className="share-inline-button" href={notice.open} target="_blank" rel="noopener noreferrer">
                {t("gift.ready.openApp", { app: label(notice.platform) })} <ExternalLink size={14} aria-hidden="true" />
              </a>}
            </div>
          </div>}
          <button type="button" className="share-notice-close" onClick={() => setNotice(null)} aria-label={t("common.close")}><Close size={16} aria-hidden="true" /></button>
        </div>}

      </div>;
}

/**
 * After a gift is made: the link to copy, the system share sheet on phones, every messaging and
 * social app (ordered by the gift's language), an editable message and a preview of the link as
 * the recipient will see it.
 */
export function SharePanel({ exhausted, ready, giftT, onAnother, panelId }: { exhausted?: boolean; ready: ShareReady; giftT: Translate; onAnother: () => void; panelId: string }) {
  const { t, i18n } = useTranslation();
  const uid = useId();
  const { gift } = ready;
  const defaultMessage = useMemo(() => shareMessage(giftT, gift), [giftT, gift]);
  const [message, setMessage] = useState(defaultMessage);
  const [editing, setEditing] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const edited = useRef(false);
  const text = (message.trim() || defaultMessage) + " · powered by agora";
  const dateLabel = new Date(ready.expires * 86400000).toLocaleDateString(i18n.resolvedLanguage, { month: "long", day: "numeric", timeZone: "UTC" });
  const meta: [ReactNode, string][] = [
    [<CalendarClock key="d" size={15} aria-hidden="true" />, t("gift.ready.worksUntil", { date: dateLabel })],
    [<Timer key="t" size={15} aria-hidden="true" />, t("gift.ready.liveIncluded", { minutes: Math.round(GIFT_CONFIG.linkLiveSeconds / 60) })],
    [<ShieldCheck key="s" size={15} aria-hidden="true" />, t("gift.ready.stored")],
  ];

  return <div className="share-panel panel" id={panelId} tabIndex={-1} aria-labelledby={`${uid}-title`}>
    <header className="share-head">
      <span className="share-badge" aria-hidden="true"><Check size={20} strokeWidth={3} /></span>
      <div>
        <p className="share-eyebrow">{t("gift.ready.title")}</p>
        <h3 id={`${uid}-title`}>{t("gift.ready.sendTo", { name: gift.name })}</h3>
      </div>
    </header>
    {!ready.live && <p className="ui-notice" role="status">{t("gift.errors.liveCapacity")}</p>}

    <div className="share-layout">
      <GiftShareActions ready={ready} giftT={giftT} text={text} placement="gift_form" />

      <figure className="share-preview" lang={gift.lang}>
        <figcaption className="share-preview-caption">{t("gift.ready.previewCaption")}</figcaption>
        <div className="share-preview-bubble">
          <p className="share-preview-message">{text}</p>
          <div className="share-preview-card">
            {previewFailed
              ? <div className="share-preview-fallback" aria-hidden="true">
                <img src="/images/santa-192-v2.avif?v=spatius-smile" width={56} height={56} alt="" />
                <span><strong>{giftImageTitle(giftT, gift.name)}</strong></span>
                <span className="share-preview-answer"><Phone size={16} /></span>
              </div>
              : <img className="share-preview-image" src={giftImagePath(ready.shortId)} width={1200} height={630} alt={giftImageTitle(giftT, gift.name)} onError={() => setPreviewFailed(true)} />}
            <div className="share-preview-text">
              <span className="share-preview-domain">{new URL(ready.url).hostname}</span>
              <strong>{ogTitle(giftT, gift)}</strong>
              <span>{ogDescription(giftT)}</span>
            </div>
          </div>
        </div>
      </figure>

      <div className="share-details">
        <div className="share-message">
          <div className="share-message-head">
            <label htmlFor={`${uid}-message`} className="ui-label">{t("gift.ready.message")}</label>
            {!editing
              ? <button type="button" className="share-inline-button" onClick={() => { setEditing(true); requestAnimationFrame(() => document.getElementById(`${uid}-message`)?.focus()); }}>
                <Pencil size={14} aria-hidden="true" /> {t("gift.ready.editMessage")}
              </button>
              : message !== defaultMessage && <button type="button" className="share-inline-button" onClick={() => setMessage(defaultMessage)}>
                <RotateCcw size={14} aria-hidden="true" /> {t("gift.ready.resetMessage")}
              </button>}
          </div>
          {editing
            ? <textarea id={`${uid}-message`} className="ui-input share-message-input" lang={gift.lang} rows={3} maxLength={SHARE_MESSAGE_MAX} value={message}
              aria-describedby={`${uid}-message-hint`} onChange={e => {
                if (!edited.current) { edited.current = true; trackEvent("share_text_edited", { gift: ready.id, placement: "gift_form" }); }
                setMessage(e.target.value);
              }} />
            : <p id={`${uid}-message`} className="share-message-text" lang={gift.lang}>{text}</p>}
          <p className="ui-hint" id={`${uid}-message-hint`}>{t("gift.ready.messageHint")}{editing && <span className="ui-counter">{[...message].length}/{SHARE_MESSAGE_MAX}</span>}</p>
        </div>

        <ul className="share-meta">{meta.map(([icon, value]) => <li key={value}>{icon}<span>{value}</span></li>)}</ul>

        <div className="share-secondary">
          <a className="button secondary small" href={`${ready.url}?preview=1`} target="_blank" rel="noopener"><Phone size={16} aria-hidden="true" /> {t("gift.ready.open")}</a>
          <button type="button" className="button secondary small" onClick={onAnother}><GiftIcon size={16} aria-hidden="true" /> {t(exhausted ? "gift.errors.accountLimit" : "gift.ready.another")}</button>
        </div>
      </div>
    </div>
  </div>;
}
