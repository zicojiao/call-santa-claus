import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState } from "react";
import { Gift as GiftIcon, Phone, PhoneOff, Sparkles } from "lucide-react";
import { decodeGift, giftExpired, parseGiftToken, type Gift, type GiftToken } from "../lib/gift";
import { prepareCallRingback, type CallRingback } from "../lib/call-audio";
import { trackEvent } from "../lib/product-tracking";
import { CallDialog } from "./CallDialog";
import { GiftBlessing } from "./GiftBlessing";
import type { CallOutcome } from "./VoiceCall";
import { GiftPhoneLoading } from "./GiftPhoneLoading";
import { RequestError, request } from "../lib/api-client";
import { takeDraft } from "../lib/gift-share";
import type { SharedGiftData } from "../lib/shared-gift";
import { channelForSource } from "../lib/share-targets";
import { useAvatarPreload } from "../lib/use-avatar-preload";

type Stage = "loading" | "invalid" | "expired" | "removed" | "limited" | "waiting" | "busy" | "status-error" | "ringing" | "unavailable" | "keepsake";
type Live = {
  liveSecondsLeft: number;
  live: boolean;
  busy?: boolean;
  previous?: CallOutcome["recipientSummary"] | "retry";
};
export function GiftCall({ shared }: { shared?: SharedGiftData }) {
  return <GiftCallSession key={shared?.ok ? shared.token : shared?.errorKey ?? "legacy"} shared={shared} />;
}

function GiftCallSession({ shared }: { shared?: SharedGiftData }) {
  const { t } = useTranslation();
  const [stage, setStage] = useState<Stage>("loading");
  const [gift, setGift] = useState<Gift | null>(null);
  const [token, setToken] = useState<GiftToken | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [statusAttempt, setStatusAttempt] = useState(0);
  const [calling, setCalling] = useState(false);
  const [callSummary, setCallSummary] = useState<CallOutcome["recipientSummary"]>("gift");
  const ringback = useRef<CallRingback | null>(null);
  const preview = useRef(false);
  const source = useRef<ReturnType<typeof channelForSource>>(undefined);
  const measured = useRef(new Set<string>());
  const opened = useRef(false);
  useAvatarPreload(stage === "ringing" || stage === "waiting");
  useEffect(() => {
    const url = new URL(location.href);
    const resume = url.searchParams.get("resumeGift");
    if (resume) {
      const draft = takeDraft<{ search: string; hash: string }>(Date.now(), "santa-legacy-call-return-" + resume);
      if (draft) {
        url.search = draft.search;
        url.hash = draft.hash;
        history.replaceState(history.state, "", url);
      }
    }
    const params = url.searchParams;
    preview.current = params.get("preview") === "1";
    // 读取分享渠道后清除地址栏参数。
    source.current = channelForSource(params.get("s"));
    if (params.has("s")) {
      params.delete("s");
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    }
    if (shared && !shared.ok) {
      setStage(shared.errorKey === "gift.errors.expired" ? "expired" : shared.errorKey === "gift.errors.removed" ? "removed" : shared.errorKey === "gift.errors.tooMany" ? "limited" : "invalid");
      return;
    }
    const parsed = parseGiftToken(shared ? shared.token : params.get("g"));
    const decoded = shared ? shared.gift : decodeGift(location.hash);
    setToken(parsed);
    if (!parsed || !decoded) { setStage("invalid"); return; }
    if (giftExpired(parsed)) { setStage("expired"); return; }
    setGift(decoded);
    return () => { ringback.current?.stop(); };
  }, []);

  const statusPath = token && `/gift/status?token=${encodeURIComponent(token.value)}`;
  useEffect(() => {
    if (!statusPath || !token || !gift) return;
    const url = statusPath;
    const { value: giftToken, id: giftId } = token;
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    function readStatus() {
      void request<Live>(url, undefined, t).then(next => {
        if (!active) return;
        setLive(next);
        if (!preview.current && !opened.current) {
          opened.current = true;
          trackEvent("gift_opened", {
            gift: giftId, placement: "call", sourcePlatform: source.current ?? "none",
            linkFormat: shared ? "short" : "legacy",
          });
          void request("/gift/event", { token: giftToken, event: "opened" }).catch(() => {});
        }
        if (preview.current) {
          setStage("keepsake");
        } else if (next.busy) {
          setStage("busy");
          retry = setTimeout(readStatus, 4000);
        } else if (next.previous && next.previous !== "retry") {
          setCallSummary(next.previous);
          setStage("keepsake");
        } else if (!next.live) {
          setStage("unavailable");
        } else if (next.previous === "retry") {
          setStage("waiting");
        } else {
          setStage("ringing");
          ringback.current = prepareCallRingback();
          ringback.current.start();
        }
      }).catch(error => {
        if (!active) return;
        if (error instanceof RequestError && [400, 403, 404, 410].includes(error.status)) {
          setStage(error.status === 410 ? "expired" : error.status === 404 ? "removed" : "invalid");
        } else {
          setStage("status-error");
        }
      });
    }
    readStatus();
    return () => { active = false; clearTimeout(retry); };
  }, [statusPath, token, gift, shared, statusAttempt]);

  function ring() {
    ringback.current?.stop();
    ringback.current = prepareCallRingback();
    ringback.current.start();
    navigator.vibrate?.([400, 200, 400]);
    setStage("ringing");
  }
  // 每个收礼动作在当前页面只计一次。
  const recipientEvent = (name: "gift_answer" | "gift_decline") => {
    if (!token || preview.current || measured.current.has(name)) return;
    measured.current.add(name);
    trackEvent(name, { gift: token.id, placement: "call" });
  };
  function answer() {
    if (preview.current || !live?.live) return;
    recipientEvent("gift_answer");
    ringback.current?.stop();
    ringback.current = prepareCallRingback();
    ringback.current.start();
    setCalling(true);
  }
  function decline() { recipientEvent("gift_decline"); ringback.current?.stop(); setStage("waiting"); }
  if (stage === "loading") return <GiftPhoneLoading />;
  if (stage === "invalid" || stage === "expired" || stage === "removed" || stage === "limited" || !gift || !token) return <div className="gift-receive">
    <section className="gift-card panel">
      <GiftIcon className="gift-card-icon" aria-hidden="true" />
      <h1>{t(stage === "expired" ? "gift.receive.expiredTitle" : stage === "removed" ? "gift.receive.removedTitle" : "gift.receive.invalidTitle")}</h1>
      <p>{t(stage === "expired" ? "gift.receive.expiredBody" : stage === "removed" ? "gift.receive.removedBody" : stage === "limited" ? "gift.receive.limitedBody" : "gift.receive.invalidBody")}</p>
      <Link to="/" className="button primary">{t("meta.backToTheNorthPole")}</Link>
    </section>
  </div>;

  if (stage === "keepsake") return <GiftBlessing gift={gift} key={token.value} token={token.value} preview={preview.current} summary={callSummary} />;
  if (stage === "busy" || stage === "status-error" || stage === "unavailable") return <div className="gift-receive">
    <section className="gift-card panel" aria-labelledby="gift-title">
      <img className="gift-santa" src="/images/santa-384.webp?v=spatius-smile" width={192} height={256} alt="" />
      <h1 id="gift-title" role="status">{t(stage === "busy" ? "gift.errors.liveBusy" : stage === "unavailable" ? "gift.errors.liveCapacity" : "errors.theNorthPoleCouldNotConnectPlease")}</h1>
      {stage !== "busy" && <button className="button primary" onClick={() => { setStage("loading"); setStatusAttempt(value => value + 1); }}>{t("common.tryAgain")}</button>}
    </section>
  </div>;

  const participant = { id: "gift", name: gift.name, wish: gift.topic === "wish" ? gift.detail : "", deed: gift.topic === "proud" ? gift.detail : "" };
  return <div className="gift-receive">
    {!calling && stage === "waiting" && <section className="gift-card panel" aria-labelledby="gift-title">
      <img className="gift-santa" src="/images/santa-384.webp?v=spatius-smile" width={192} height={256} alt="" />
      <p className="eyebrow"><Sparkles size={14} aria-hidden="true" /> {t("gift.form.eyebrow")}</p>
      <h1 id="gift-title">{t("gift.receive.waitingTitle", { from: gift.from, name: gift.name })}</h1>
      <p>{t("gift.receive.waitingBody", { name: gift.name })}</p>
      <button className="button primary gift-ring-button" onClick={ring}><Phone size={18} aria-hidden="true" /> {t("gift.receive.ring")}</button>
    </section>}
    {!calling && stage === "ringing" && <section className="gift-phone" data-pwa-call role="dialog" aria-modal="true" aria-labelledby="gift-caller">
      <div className="gift-phone-caller">
        <img src="/images/santa-384.webp?v=spatius-smile" width={160} height={213} alt="" className="ringing" />
        <h1 id="gift-caller">{t("gift.receive.incoming")}</h1>
        <p>{t("gift.receive.incomingStatus", { name: gift.name })}</p>
        <p className="gift-phone-from">{t("gift.receive.incomingFrom", { from: gift.from })}</p>
      </div>
      <div className="gift-phone-actions">
        <button className="gift-phone-decline" onClick={decline} aria-label={t("gift.receive.decline")}><PhoneOff aria-hidden="true" /><span>{t("gift.receive.decline")}</span></button>
        <button className="gift-phone-answer" onClick={answer} aria-label={t("gift.receive.answer")}><Phone aria-hidden="true" /><span>{t("gift.receive.answer")}</span></button>
      </div>
    </section>}
    {calling && <CallDialog character="santa" initialRingback={ringback.current} onClose={result => {
      ringback.current?.stop();
      setCalling(false);
      if (result?.connected && (result.reason !== "failed" || result.recipientSummary !== "gift")) {
        setCallSummary(result.recipientSummary);
        setStage("keepsake");
      } else {
        setStage("loading");
        setStatusAttempt(value => value + 1);
      }
    }}
      initialParticipants={[participant]}
      gift={{ lang: gift.lang, relation: gift.relation, from: gift.from, topic: gift.topic, occasion: gift.occasion, detail: gift.detail }} giftId={token.id}
      giftToken={token.value} spokenGreeting fundedSeconds={live?.live ? live.liveSecondsLeft : undefined} />}
  </div>;
}
