import { useGiftVideo } from "./useGiftVideo";
import { useEffect, useRef, useState } from "react";
import { Download, Share2, Volume2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { PLATFORM_STYLE } from "./SharePanel";
import { orderedPlatforms, type SharePlatform } from "../lib/share-targets";
import { defaultLocale, isUiLocale } from "../i18n";
import { localizedPath } from "../lib/locale-path";
import { loadGiftRecording } from "../lib/gift-replay";
import { shareOrCopy } from "../lib/gift-share";
import { trackEvent } from "../lib/product-tracking";
import { giftScript, type Gift } from "../lib/gift";
import { useGiftTranslator } from "../lib/gift-i18n";
import type { CallOutcome } from "./VoiceCall";
import { GiftAudioPlayer } from "./GiftAudioPlayer";
import { useGiftSiteHeader } from "./SiteHeader";

export function GiftBlessing({ gift, summary, token, preview }: {
  gift: Gift; summary: CallOutcome["recipientSummary"]; token: string; preview: boolean;
}) {
  useGiftSiteHeader();
  const { t, i18n } = useTranslation();
  const title = t("gift.receive.endTitle", { name: gift.name });
  const blessing = t("gift.blessing.message");
  const signature = t("gift.blessing.signature");
  const language = isUiLocale(i18n.resolvedLanguage) ? i18n.resolvedLanguage : defaultLocale;
  const heading = useRef<HTMLHeadingElement>(null);
  const { video, expired } = useGiftVideo(token);
  const frame = useRef<HTMLIFrameElement>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [avatarPlaying, setAvatarPlaying] = useState(false);
  useEffect(() => {
    function handleReplay(event: MessageEvent) {
      const child = frame.current?.contentWindow;
      if (event.origin !== location.origin || !child || event.source !== child) return;
      if (event.data?.type === "gift-replay:ready") {
        child.postMessage({ type: "gift-replay:load", input: { gift, token, preview } }, location.origin);
      } else if (event.data?.type === "gift-replay:playing") {
        setAvatarPlaying(true);
        if (!preview) trackEvent("blessing_replayed", { lang: language });
      } else if (event.data?.type === "gift-replay:ended") {
        setAvatarPlaying(false);
      } else if (event.data?.type === "gift-replay:failed") {
        setAvatarFailed(true);
        setAvatarPlaying(false);
      }
    }
    window.addEventListener("message", handleReplay);
    return () => window.removeEventListener("message", handleReplay);
  }, [gift, token, preview, language]);
  const { t: translateGift } = useGiftTranslator(gift.lang);
  const [audioAttempt, setAudioAttempt] = useState(0);
  const [audioUrl, setAudioUrl] = useState("");
  const [audioFailed, setAudioFailed] = useState(false);
  useEffect(() => {
    if (!audioAttempt) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    void (async () => {
      try {
        const audio = await loadGiftRecording({ gift, token, preview }, controller.signal);
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(audio);
        setAudioUrl(objectUrl);
      } catch {
        if (!controller.signal.aborted) setAudioFailed(true);
      }
    })();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [audioAttempt, gift, preview, token]);
  const [status, setStatus] = useState("");
  const exportJob = useRef<{ promise: Promise<File>; controller: AbortController }>(null);
  const [portrait, setPortrait] = useState<File>();
  const [exporting, setExporting] = useState(false);
  const [caption, setCaption] = useState(() => t("gift.blessing.shareTitle"));
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    return () => exportJob.current?.controller.abort();
  }, []);

  function preparePortrait() {
    if (portrait) return Promise.resolve(portrait);
    if (exportJob.current) return exportJob.current.promise;
    if (!video) return Promise.reject(new Error("Missing gift video"));
    const controller = new AbortController();
    setStatus("");
    setExporting(true);
    const promise = import("../lib/gift-video-export")
      .then(({ exportGiftPortrait }) => exportGiftPortrait(video, controller.signal))
      .then(file => {
        controller.signal.throwIfAborted();
        setPortrait(file);
        return file;
      })
      .finally(() => {
        exportJob.current = null;
        if (!controller.signal.aborted) setExporting(false);
      });
    exportJob.current = { promise, controller };
    return promise;
  }

  function save(file: File) {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    if (!preview) trackEvent("blessing_download_requested", { lang: language });
  }

  function download() {
    if (portrait) save(portrait);
    else void preparePortrait().then(save).catch(error => {
      if (error.name !== "AbortError") setStatus(t("gift.blessing.videoUnavailable"));
    });
  }

  async function shareLink() {
    const url = new URL(location.href);
    url.searchParams.delete("preview");
    const text = t("gift.blessing.shareTitle");
    const result = await shareOrCopy({ title: text, text, url: url.href });
    if (result === "shared" || result === "copied") {
      if (!preview) trackEvent("blessing_shared", { lang: language, channel: result === "shared" ? "native" : "copy" });
      if (result === "copied") setStatus(t("gift.blessing.copied"));
    } else if (result === "failed") setStatus(t("gift.blessing.shareFailed"));
  }

  async function shareVideo(channel: SharePlatform) {
    if (!portrait) return;
    if (!preview) trackEvent("blessing_share_channel", { lang: language, channel });
    const invitation = new URL(localizedPath(language, "/blessing"), location.origin).href;
    const payload = { files: [portrait], text: [caption.trim(), invitation].filter(Boolean).join(" · ") };
    if (!navigator.canShare?.({ files: [portrait] })) {
      save(portrait);
      setStatus(t("gift.blessing.uploadVideo", { app: t(`gift.share.platforms.${channel}`) }));
      return;
    }
    try {
      await navigator.share(payload);
      if (!preview) trackEvent("blessing_video_handoff", { lang: language, channel });
      setStatus("");
    } catch (error) {
      if ((error as Error).name !== "AbortError") setStatus(t("gift.blessing.videoShareFailed"));
    }
  }
  const region = typeof navigator === "undefined" ? language : navigator.language || language;
  const locale = isUiLocale(region) ? region : region.startsWith("pt") ? "pt-BR" : isUiLocale(region.split("-")[0]) ? region.split("-")[0] : language;
  const platforms = orderedPlatforms(isUiLocale(locale) ? locale : language, { mobile: true, apple: false });
  const popular: SharePlatform[] = ["instagram", "tiktok", "facebook", "x", "snapchat", "threads", "reddit"];
  const channels = [...new Set([...platforms.primary, ...popular, ...platforms.more])].filter(p => p !== "sms" && p !== "email").slice(0, 10);

  return <section className="gift-keepsake" aria-labelledby="gift-blessing-title">
    <div className="gift-blessing gift-blessing--recipient">
      <div className="gift-blessing-letter">
        <h1 id="gift-blessing-title" ref={heading} tabIndex={-1}>{title}</h1>
        <p className="gift-blessing-message">{blessing}</p>
        <p className="gift-blessing-signature">{signature}</p>
        {summary === "exchange" && <p className="gift-blessing-recap">{t("gift.blessing.exchange")}</p>}
      </div>
    </div>
    {!expired && !avatarFailed && !audioAttempt &&
      <iframe className="gift-replay-frame" ref={frame} title={t("gift.ready.open")}
        src={localizedPath(language, "/gift-replay")} allow="autoplay" referrerPolicy="no-referrer"
        onLoad={() => frame.current?.contentWindow?.postMessage({ type: "gift-replay:load", input: { gift, token, preview } }, location.origin)} />}
    {expired ? <p role="status">{t("gift.errors.expired")}</p> : <>
      <div className="gift-blessing-actions">
        <button className="button gift-blessing-share-action" type="button"
          aria-expanded={video ? shareOpen : undefined} aria-controls={video ? "gift-blessing-share" : undefined}
          onClick={() => {
            if (!video) { void shareLink(); return; }
            setShareOpen(!shareOpen);
            if (!shareOpen) void preparePortrait().catch(error => {
              if (error.name !== "AbortError") setStatus(t("gift.blessing.videoUnavailable"));
            });
          }}>
          <Share2 aria-hidden="true" size={19} /> {t("gift.blessing.share")}
        </button>
        {video && <button className="button gift-blessing-download-action" type="button" disabled={exporting} onClick={download}>
          <Download aria-hidden="true" size={19} /> {t(exporting ? "gift.blessing.videoPending" : "gift.blessing.saveVideo")}
        </button>}
      </div>
      {video && <div id="gift-blessing-share" className="gift-blessing-share" hidden={!shareOpen}>
        <button className="button secondary" type="button" onClick={() => void shareLink()}>
          <Share2 aria-hidden="true" size={19} /> {t("gift.blessing.shareLink")}
        </button>
        <label className="gift-video-caption">{t("gift.ready.message")}
          <textarea className="share-message-input" rows={2} value={caption} maxLength={250} onChange={event => setCaption(event.target.value)} />
        </label>
        <ul className="share-grid">{channels.map(channel => {
          const { icon: Icon, bg, fg } = PLATFORM_STYLE[channel];
          return <li key={channel}><button type="button" className="share-tile" disabled={!portrait} onClick={() => void shareVideo(channel)}>
            <span className="share-tile-icon" style={{ background: bg, color: fg ?? "white" }}><Icon size={22} aria-hidden /></span>
            <span className="share-tile-label">{t(`gift.share.platforms.${channel}`)}</span>
          </button></li>;
        })}</ul>
      </div>}
      {avatarFailed && !audioAttempt && <p className="gift-blessing-status" role="status">{t("gift.blessing.videoUnavailable")}</p>}
      {!audioUrl && !avatarPlaying && <button className="button gift-blessing-audio" type="button" disabled={audioAttempt > 0 && !audioFailed} onClick={() => {
        setAudioFailed(false);
        setAudioAttempt(value => value + 1);
      }}>
        <Volume2 aria-hidden="true" size={17} />
        {t(audioAttempt > 0 && !audioFailed ? "gift.receive.preparing" : "gift.blessing.listenRecording")}
      </button>}
    </>}
    {audioUrl && <GiftAudioPlayer src={audioUrl} onPlaying={() => { if (!preview) trackEvent("blessing_replayed", { lang: language }); }} onError={() => {
      setAudioUrl("");
      setAudioFailed(true);
    }} />}
    {audioFailed && <div>
      <p role="status">{t("gift.receive.textOnly")}</p>
      {translateGift && <blockquote className="gift-script" lang={gift.lang}>{giftScript(translateGift, gift)}</blockquote>}
    </div>}
    {status && <p className="gift-blessing-status" role="status">{status}</p>}
  </section>;
}
