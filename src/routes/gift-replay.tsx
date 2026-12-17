import { createFileRoute } from "@tanstack/react-router";
import { Play, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AvatarView } from "@spatius/avatarkit";
import { loadGiftRecording, type GiftReplayInput } from "../lib/gift-replay";
import { GIFT_VIDEO_WATERMARK } from "../lib/gift-config";
import "../gift.css";

export const Route = createFileRoute("/gift-replay")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }] }),
  component: GiftReplay,
});

const sampleRate = 24_000;
const modelLoadTimeout = 75_000;

async function decodeRecording(recording: Blob) {
  const context = new OfflineAudioContext(1, 1, sampleRate);
  const decoded = await context.decodeAudioData(await recording.arrayBuffer());
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i));
  const pcm = new ArrayBuffer(decoded.length * 2);
  const data = new DataView(pcm);
  for (let frame = 0; frame < decoded.length; frame++) {
    let sample = 0;
    for (const channel of channels) sample += channel[frame];
    sample = Math.max(-1, Math.min(1, sample / channels.length));
    data.setInt16(frame * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
  }
  return pcm;
}

function notify(type: "ready" | "playing" | "failed" | "ended") {
  window.parent.postMessage({ type: `gift-replay:${type}` }, location.origin);
}

function GiftReplay() {
  const { t } = useTranslation();
  const stage = useRef<HTMLDivElement>(null);
  const view = useRef<AvatarView>(null);
  const input = useRef<GiftReplayInput>(null);
  const playback = useRef<AbortController>(null);
  const recording = useRef<Blob>(null);
  const [state, setState] = useState<"preparing" | "ready" | "connecting" | "playing" | "failed">("preparing");

  useEffect(() => {
    if (window.parent === window) return;
    const loading = new AbortController();
    let deadline: ReturnType<typeof setTimeout>;
    function preparationFailed() {
      if (loading.signal.aborted) return;
      clearTimeout(deadline);
      loading.abort();
      view.current?.dispose();
      view.current = null;
      setState("failed");
      notify("failed");
    }
    async function prepare(event: MessageEvent) {
      if (event.origin !== location.origin || event.source !== window.parent || event.data?.type !== "gift-replay:load" || input.current) return;
      input.current = event.data.input as GiftReplayInput;
      deadline = setTimeout(preparationFailed, modelLoadTimeout);
      try {
        const [sdk, response] = await Promise.all([
          import("@spatius/avatarkit"), fetch("/api/avatar/config", { signal: AbortSignal.any([loading.signal, AbortSignal.timeout(10_000)]) }),
        ]);
        if (!response.ok || response.status === 204) throw new Error("Avatar unavailable");
        const { appId, avatarId } = await response.json() as { appId: string; avatarId: string };
        await sdk.AvatarSDK.initialize(appId, { drivingServiceMode: sdk.DrivingServiceMode.direct, region: "us-west" });
        const avatar = await sdk.AvatarManager.shared.load(avatarId);
        if (loading.signal.aborted || !stage.current) return;
        const avatarView = new sdk.AvatarView(avatar, stage.current, { audioFormat: { channelCount: 1, sampleRate, inputAudioFormat: "pcm" } });
        view.current = avatarView;
        avatarView.onFirstRendering = () => {
          clearTimeout(deadline);
          setState("ready");
        };
        avatarView.controller.onError = () => {
          if (!playback.current) preparationFailed();
        };
      } catch {
        preparationFailed();
      }
    }
    window.addEventListener("message", prepare);
    notify("ready"); // The frame can accept the parent page's gift.
    return () => {
      clearTimeout(deadline);
      loading.abort();
      window.removeEventListener("message", prepare);
      playback.current?.abort();
      view.current?.dispose();
    };
  }, []);

  async function play() {
    const avatarView = view.current, gift = input.current;
    if (!avatarView || !gift || playback.current) return;
    const controller = avatarView.controller;
    const attempt = new AbortController();
    playback.current = attempt;
    const { signal } = attempt;
    setState("connecting");
    let durationMs = 0;
    let sawPlayback = false;
    let audioSent = false;
    let timer: ReturnType<typeof setTimeout>;
    function finish(failed: boolean) {
      if (signal.aborted) return;
      attempt.abort();
      clearTimeout(timer);
      playback.current = null;
      controller.onConversationState = null;
      controller.onConnectionState = null;
      controller.onError = null;
      controller.close();
      setState(failed ? "failed" : "ready");
      notify(failed ? "failed" : "ended");
    }
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    timer = setTimeout(() => finish(true), 28_000);
    controller.onError = () => finish(true);
    controller.onConnectionState = next => {
      if (next === "failed" || (next === "disconnected" && !(audioSent && sawPlayback))) finish(true);
    };
    controller.onConversationState = next => {
      if (next === "playing" && !sawPlayback) {
        sawPlayback = true;
        clearTimeout(timer);
        timer = setTimeout(() => finish(true), durationMs + 8_000);
        setState("playing");
        notify("playing");
      } else if (next === "idle" && sawPlayback) finish(false);
    };
    try {
      const initialized = controller.initializeAudioContext();
      const [audio, tokenResponse] = await Promise.all([
        recording.current ?? loadGiftRecording(gift, signal),
        fetch("/api/gift/replay-token", { method: "POST", headers: { "X-Gift-Token": gift.token }, signal }),
        initialized,
      ]);
      if (!tokenResponse.ok) throw new Error("Replay session unavailable");
      recording.current = audio;
      const { sessionToken } = await tokenResponse.json() as { sessionToken: string };
      if (!sessionToken) throw new Error("Missing replay token");
      const pcm = await decodeRecording(audio);
      if (signal.aborted) return;
      const { AvatarSDK } = await import("@spatius/avatarkit");
      if (signal.aborted) return;
      AvatarSDK.setSessionToken(sessionToken);
      await controller.start();
      if (signal.aborted) return;
      const chunkSize = sampleRate * 2;
      durationMs = pcm.byteLength / chunkSize * 1000;
      for (let start = 0; start < pcm.byteLength; start += chunkSize) {
        // Buffer the first few seconds, then keep feeding the motion session as the recording plays.
        if (start >= chunkSize * 3) await new Promise<void>(resolve => setTimeout(resolve, 800));
        if (signal.aborted) return;
        const end = Math.min(start + chunkSize, pcm.byteLength);
        audioSent = end === pcm.byteLength;
        if (!controller.send(pcm.slice(start, end), audioSent)) throw new Error("Replay audio not accepted");
      }
    } catch { finish(true); }
  }

  return <div className="gift-replay-player" data-state={state}>
    <div className="gift-replay-shot">
      <img className="gift-replay-poster" src="/images/santa-call-smile.webp" alt="" />
      <div className="gift-replay-avatar" ref={stage} aria-hidden="true" />
    </div>
    <img className="gift-replay-watermark" src={GIFT_VIDEO_WATERMARK.url}
      width={GIFT_VIDEO_WATERMARK.width} height={GIFT_VIDEO_WATERMARK.height} alt="Agora · Spatius" />
    {state === "playing" ? <button className="gift-replay-control gift-replay-stop" type="button"
      aria-label={t("common.close")} onClick={() => view.current?.controller.interrupt()}>
      <Square size={15} fill="currentColor" aria-hidden="true" />
    </button> : state === "ready" ? <button className="gift-replay-control gift-replay-play" type="button"
      aria-label={t("gift.receive.replay")} onClick={() => void play()}>
      <Play size={24} fill="currentColor" aria-hidden="true" />
    </button> : state !== "failed" && <p className="gift-replay-status" role="status">{t("gift.blessing.videoPending")}</p>}
  </div>;
}
