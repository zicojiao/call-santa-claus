import { captureCallSource } from '../lib/call-source';
import { isCallMilestone, type CallMilestone } from '../lib/call-milestones';
import { classifyTtsError, type TtsIncident } from "../lib/tts-incident";
import { CallConnection, VideoFrameHealth, HEARTBEAT_INTERVAL_MS } from '../lib/call-connection';
import { LocalCameraPreview } from "./LocalCameraPreview";
import { CallFarewell, isPresetSantaSpeech, SANTA_FAREWELL } from "../lib/call-farewell";
import "../call.css";
import { CallWatchdog } from "../lib/call-watchdog";
import { metricContext, trackEvent } from "../lib/product-tracking";
import { durationBucket } from "../lib/product-events";
import { resetTime } from "./CallLimitNotice";
import { callCanRetry, isVideoCapacityError } from "../lib/call-recovery";
import type { Account, CallInput, Child } from "../lib/model";
import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, Volume2, VolumeX } from 'lucide-react';
import { useRequest } from './App';
import { loadVoiceSDK } from '../lib/browser-sdk';
import { prepareSpatius } from '../lib/spatius-video';
import { getCharacters, timeLabel, type CharacterId, type CallSession, type Receipt } from '../lib/model';
import { MIN_CALL_SECONDS, microphoneErrorReason, microphoneErrorKey, remainingCallSeconds } from '../lib/call-runtime';
import { CallCaptionTracker, type CallCaptions } from '../lib/call-captions';
import { SpeechActivity, ReceiverAudioLevel, type CallRingback } from '../lib/call-audio';
import { RequestError } from '../lib/api-client';
import type { IAgoraRTCClient, IMicrophoneAudioTrack, IRemoteVideoTrack } from 'agora-rtc-sdk-ng';
export type CallOutcome = {
  seconds: number;
  confirmed: boolean;
  connected: boolean;
  reason: 'ended' | 'limit' | 'failed';
  recipientSummary: 'exchange' | 'greeting' | 'gift';
};
export function VoiceCall({ character, mode = 'video', onEnd, onRetry, ringback, participants, gift, giftId, giftToken, giftFunded, spokenGreeting }: {
  mode?: 'voice' | 'video';
  participants: Child[]; gift?: CallInput['gift']; giftId?: string; giftToken?: string; giftFunded?: boolean; spokenGreeting?: boolean; ringback: CallRingback | null; character: CharacterId; onEnd: (result: CallOutcome) => void; onRetry: () => void;
}) {
  const { t, i18n } = useTranslation();
  const request = useRequest();
  const c = getCharacters(t).find(c => c.id === character)!;
  const [reconnecting, setReconnecting] = useState(false);
  const [replyDelayed, setReplyDelayed] = useState(false);
  const [failureOutcome, setFailureOutcome] = useState<CallOutcome | null>(null);
  const [status, setStatus] = useState(t('feedback.checkingAvailability'));
  const [error, setError] = useState('');
  const [capacityUnavailable, setCapacityUnavailable] = useState(false);
  const measurementRef = useRef<ReturnType<typeof metricContext>>(undefined);
  const recoveryActionSent = useRef(false);
  const [canRetry, setCanRetry] = useState(true);
  const [retryAt, setRetryAt] = useState<string>();
  const [audible, setAudible] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const audioBlockedRef = useRef(false);
  const [ringMuted, setRingMuted] = useState(false);
  const [ringing, setRinging] = useState(true);
  const portrait = useRef<HTMLDivElement>(null);
  const videoSurface = useRef<HTMLDivElement>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [spatiusVideo, setSpatiusVideo] = useState(false);
  const [listeningReady, setListeningReady] = useState(false);
  const [videoMissing, setVideoMissing] = useState(false);
  const [muted, setMuted] = useState(false);
  const [sayingGoodbye, setSayingGoodbye] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [connected, setConnected] = useState(false);
  const [ending, setEnding] = useState(false);
  const [phase, setPhase] = useState('silent');
  const [micBusy, setMicBusy] = useState(false);
  const [cameraControls, setCameraControls] = useState<HTMLSpanElement | null>(null);
  const controls = useRef<{ mic?: IMicrophoneAudioTrack; playAudio?: () => void; stop?: (manual?: boolean) => Promise<CallOutcome>; fail?: (message: string) => void }>({});
  useEffect(() => {
    const measurement = metricContext();
    measurementRef.current = measurement;
    const milestones = new Map<CallMilestone, number>();
    const mark = (stage: CallMilestone) => {
      if (!milestones.has(stage)) milestones.set(stage, performance.now());
    };
    const milestoneAges = () => {
      const now = performance.now();
      return Object.fromEntries(Array.from(milestones, ([stage, at]) => [stage, Math.round(now - at)]));
    };
    const measure = (name: Parameters<typeof trackEvent>[0], reason?: NonNullable<Parameters<typeof trackEvent>[1]>['reason']) => {
      if (isCallMilestone(name)) mark(name);
      if (measurement) trackEvent(name, { attemptId: measurement.attemptId, character, mode, placement: 'call', reason }, measurement);
    };
    measure('call_start_requested');
    // Gift calls (not the sender's preview): attempt, connected, the spoken greeting heard and the end.
    const giftMeasure = (name: 'gift_call_started' | 'gift_live_started' | 'gift_greeting_played' | 'gift_call_end', duration?: ReturnType<typeof durationBucket>) => {
      if (measurement && giftId) trackEvent(name, { attemptId: measurement.attemptId, character, mode, placement: 'call', gift: giftId, duration }, measurement);
    };
    giftMeasure('gift_call_started');
    let ttsIncident: TtsIncident | undefined;
    let failed = false, measuredAudio = false, measuredExchange = false;
    let latestCaptions: CallCaptions = { agent: null, user: null };
    let disposed = false, finished = false, live = false;
    let session: CallSession | undefined, client: IAgoraRTCClient | undefined;
    let mic: IMicrophoneAudioTrack | undefined;
    let ai: { unsubscribe: () => void; destroy: () => void } | undefined;
    let rtm: { logout: () => Promise<unknown> } | undefined;
    let pulse: ReturnType<typeof setInterval> | undefined, timer: ReturnType<typeof setInterval> | undefined;
    let audioMeter: ReturnType<typeof setInterval> | undefined;
    let videoWait: ReturnType<typeof setTimeout> | undefined;
    let videoTrack: IRemoteVideoTrack | undefined;
    let closeAvatar: (() => Promise<void>) | undefined;
    let measuredVideo = false, measuredVideoLoss = false;
    let removeAutoplayListener: (() => void) | undefined;
    let connectedAt = 0, deadline = 0;
    let connection: CallConnection | undefined;
    let heartbeatPending = false;
    let heartbeat: (() => Promise<void>) | undefined;
    let removeRtmListener: (() => void) | undefined;
    let wasRecovering = false, measuredRecovery = false, measuredRecovered = false;
    const frames = new VideoFrameHealth();
    const problem = (source: string) => {
      if (disposed || finished) return;
      connection?.problem(source, Date.now());
    };
    let stopPromise: Promise<CallOutcome> | undefined;
    const watchdog = new CallWatchdog();
    const farewell = new CallFarewell();
    let currentPhase = "silent";
    let greetingLocked = !!spokenGreeting;
    let greetingFinished = false;
    let delayMeasured = false, blockedMeasured = false;
    const tracker = new CallCaptionTracker('123456');
    let agentTurn = 0;
    const startup = setTimeout(() => fail(t('voice.connectionTimeout'), undefined, 'timeout'), 45000);
    let receivedAudio: (() => void) | undefined;
    function noteRemoteSpeech() {
      watchdog.audio(latestCaptions.agent?.status !== 2 ? latestCaptions.agent?.turn_id : undefined);
      if (!measuredAudio) {
        measuredAudio = true; measure('call_first_audio');
        if (spokenGreeting && giftId && giftToken) {
          giftMeasure('gift_greeting_played');
          void request('/gift/event', { token: giftToken, event: 'played' }).catch(() => {});
        }
      }
      if (!measuredExchange && latestCaptions.user?.status === 1 && latestCaptions.agent?.status !== 2 &&
          latestCaptions.agent && latestCaptions.agent.turn_id >= latestCaptions.user.turn_id &&
          !isPresetSantaSpeech(latestCaptions.agent.text)) {
        measuredExchange = true;
        measure('call_first_exchange');
      }
    }
    const healthCheck = setInterval(() => {
      if (disposed || finished) return;
      if (connection?.expired(Date.now())) { fail(t('voice.theConnectionWasLostPleaseTryAgain'), undefined, 'network'); return; }
      const recovering = connection?.recovering ?? false;
      if (recovering) {
        watchdog.pause(Date.now()); farewell.resetSilence();
        if (!measuredRecovery) { measuredRecovery = true; measure('call_reconnecting', 'network'); }
      } else if (wasRecovering) {
        watchdog.resume(Date.now());
        if (!measuredRecovered) { measuredRecovered = true; measure('call_recovered', 'network'); }
      }
      wasRecovering = recovering;
      setReconnecting(connection?.visible(Date.now()) ?? false);
      if (videoTrack && measuredVideo) {
        const stats = videoTrack.getStats();
        const state = frames.sample(stats.renderFrameRate ?? stats.decodeFrameRate, Date.now(), document.hidden);
        if (state === 'missing') {
          setVideoReady(false); setVideoMissing(true);
          if (!measuredVideoLoss) { measuredVideoLoss = true; measure('call_video_unavailable'); }
        } else if (state === 'live') { setVideoReady(true); setVideoMissing(false); }
      }
      receivedAudio?.();
      const problem = watchdog.check(Date.now());
      setReplyDelayed(problem === 'slow_reply');
      if (problem === 'slow_reply' && !delayMeasured) { delayMeasured = true; measure('call_reply_delayed'); }
      if (problem && problem !== 'slow_reply') {
        const key = problem === 'first_audio' ? 'voice.noFirstAudio' : problem === 'playback' ? 'voice.playbackTimedOut' : 'voice.noReply';
        fail(t(key), undefined, problem);
      }
    }, 500);
    async function stop(manual = false): Promise<CallOutcome> {
      if (stopPromise) return stopPromise;
      if (manual) mark('call_manual_end');
      finished = true;
      clearTimeout(startup); clearInterval(healthCheck); clearInterval(pulse); clearInterval(timer); clearInterval(audioMeter);
      clearTimeout(videoWait); videoTrack?.stop();
      ringback?.stop(); removeAutoplayListener?.(); removeRtmListener?.();
      try { mic?.stop(); mic?.close(); } catch {}
      try { ai?.unsubscribe(); ai?.destroy(); } catch {}
      client?.removeAllListeners();
      if (!disposed) { setConnected(false); setVideoReady(false); setPhase('silent'); setAudible(false); setReconnecting(false); setReplyDelayed(false); }
      // Stop billing independently of RTC/RTM logout, which can stall offline.
      void Promise.allSettled([
        closeAvatar ? closeAvatar().finally(() => client?.leave()) : client?.leave(),
        rtm?.logout(),
      ]);
      const estimated = live ? Math.min(session?.maxSeconds ?? 0, Math.ceil((Date.now() - connectedAt) / 1000)) : 0;
      stopPromise = (async () => {
        let result: CallOutcome = {
          seconds: estimated, confirmed: !session, connected: live, reason: failed ? 'failed' : 'ended',
          recipientSummary: measuredExchange ? 'exchange' : measuredAudio ? 'greeting' : 'gift',
        };
        if (session) {
          try {
            const receipt = await request<{ history: Receipt[]; call?: { id: string; seconds: number } }>('/call/stop', { id: session.id, ttsIncident, milestones: milestoneAges() });
            const settled = receipt.call?.id === session.id ? receipt.call.seconds : undefined;
            result = { ...result, seconds: settled ?? receipt.history.find(h => h.id === session!.id)?.seconds ?? 0, confirmed: true };
          } catch { /* The server alarm remains responsible for eventual cleanup. */ }
        }
        if (!live && !failed && result.confirmed) measure("call_cancelled");
        if (live) giftMeasure('gift_call_end', durationBucket(result.seconds));
        return result;
      })();
      return stopPromise;
    }
    controls.current.stop = stop;
    function fail(message: string, cause?: unknown, failureReason?: NonNullable<Parameters<typeof trackEvent>[1]>['reason']) {
      if (disposed || finished) return;
      failed = true;
      const status = cause instanceof RequestError ? cause.status : 0;
      const capacity = isVideoCapacityError(cause, mode);
      setCapacityUnavailable(capacity);
      const reason = failureReason ?? (capacity ? 'capacity' : status === 429 ? 'quota' : status === 402 ? 'balance' : status === 409 ? 'busy' : status >= 500 ? 'service' : microphoneErrorReason(cause) ?? 'other');
      if (reason === 'first_audio') mark('call_first_audio_timeout');
      measure(live ? 'call_runtime_failed' : 'call_setup_failed', reason);
      setError(message); setCanRetry(callCanRetry(cause));
      setRetryAt(cause instanceof RequestError ? cause.retryAt : undefined);
      setEnding(true);
      void stop().then(result => { if (!disposed) setFailureOutcome(result); }).finally(() => { if (!disposed) setEnding(false); });
    }
    controls.current.fail = fail;
    async function finishTimedCall(reason: 'ended' | 'limit' = 'limit') {
      if (finished) return;
      if (reason === 'limit') mark('call_limit_reached');
      setEnding(true);
      const result = await stop();
      if (!disposed) onEnd({ ...result, reason });
    }
    function syncRemaining(seconds: number, sentAt = Date.now()) {
      if (!Number.isFinite(seconds)) return;
      deadline = Math.min(deadline || Infinity, sentAt + Math.max(0, seconds) * 1000);
      setRemaining(remainingCallSeconds(deadline, Date.now()));
    }
    async function boot() {
      try {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
          fail(t('voice.browserUnsupported')); return;
        }
        const availability = await request<Account>('/account');
        if (disposed || finished) return;
        if (availability.callLimit?.remaining === 0) {
          const limit = availability.callLimit;
          const key = limit.kind === 'network' ? 'errors.networkCallLimit' : 'errors.todaysCallLimitHasBeenReachedPlease';
          throw new RequestError(key, t(key), 429, limit.resetsAt, limit.kind);
        }
        if (!giftFunded && availability.seconds < MIN_CALL_SECONDS) throw new RequestError('errors.youNeedMoreCallMinutes', t('errors.youNeedMoreCallMinutes'), 402);
        if (availability.active) throw new RequestError('errors.aCallIsAlreadyOpenEndIt', t('errors.aCallIsAlreadyOpenEndIt'), 409);
        const expectedAvatar = availability.santaVideo?.spatius;
        if (!expectedAvatar) throw new RequestError('errors.videoUnavailable', t('errors.videoUnavailable'), 503);
        const preparingAvatar = prepareSpatius(expectedAvatar);
        // The microphone setup can finish or be cancelled before the avatar download settles.
        void preparingAvatar.catch(() => {});
        setStatus(t('voice.preparingMicrophone'));
        const [{ default: AgoraRTC }, { default: AgoraRTM }, kit] = await loadVoiceSDK();
        if (disposed || finished) return;
        AgoraRTC.setLogLevel(4);
        const blocked = () => {
          if (!disposed && !finished) {
            ringback?.stop(); setRinging(false);
            watchdog.playbackBlocked(Date.now());
            if (!blockedMeasured) { blockedMeasured = true; measure('call_audio_blocked'); }
            audioBlockedRef.current = true; setAudioBlocked(true); setAudible(false);
          }
        };
        AgoraRTC.on('autoplay-failed', blocked);
        removeAutoplayListener = () => AgoraRTC.off('autoplay-failed', blocked);
        // RTC 4.24.3 uses ENABLE_AUDIO_PTS (the older guide names PTS_METADATA).
        // Enable before client creation so WORD captions follow actual playback.
        (AgoraRTC as typeof AgoraRTC & { setParameter: (name: string, value: boolean) => void }).setParameter('ENABLE_AUDIO_PTS', true);
        mic = await AgoraRTC.createMicrophoneAudioTrack({ AEC: true, ANS: true, AGC: true });
        // 保留 RTC 音轨，但在开场期间只发送静音，语音识别不会缓存用户插话。
        if (greetingLocked) mic.setVolume(0);
        controls.current.mic = mic;
        mic.on('track-ended', () => fail(t('voice.microphoneDisconnected'), undefined, 'device'));
        if (disposed || finished) { mic.close(); return; }
        setStatus(t('voice.openingALineToTheNorthPole'));
        const prepared = await preparingAvatar.catch(() => {
          throw new RequestError('errors.videoUnavailable', t('errors.videoUnavailable'), 503);
        });
        if (disposed || finished) return;
        session = await request<CallSession>('/call/start', { character, mode, children: participants, ...(gift ? { gift } : {}), ...(giftToken ? { giftToken } : {}), ...(spokenGreeting ? { spokenGreeting: true } : {}), metrics: measurement, callSource: captureCallSource() });
        if (disposed || finished) { await request('/call/stop', { id: session.id }); mic.close(); return; }
        const s = session;
        connection = new CallConnection(Date.now());
        if (!navigator.onLine) problem('offline');
        heartbeat = async () => {
          if (disposed || finished || heartbeatPending) return;
          heartbeatPending = true;
          const sentAt = Date.now();
          const sentConnected = live;
          try {
            const result = await request<{ remaining: number; ended: boolean }>('/call/heartbeat', { id: s.id, connected: sentConnected, milestones: milestoneAges() });
            if (disposed || finished) return;
            if (result.ended) {
              if (live && remainingCallSeconds(deadline, Date.now()) <= 0) void finishTimedCall();
              else fail(t('voice.theConnectionWasLostPleaseTryAgain'), undefined, 'network');
              return;
            }
            connection!.heartbeat(sentAt);
            if (sentConnected) syncRemaining(result.remaining, sentAt);
          } catch (e) {
            if (disposed || finished) return;
            if (e instanceof RequestError && e.status >= 400 && e.status < 500 && ![408, 429].includes(e.status)) {
              fail(e.message, e, 'service');
            } else problem('heartbeat');
          } finally { heartbeatPending = false; }
        };
        pulse = setInterval(() => void heartbeat?.(), HEARTBEAT_INTERVAL_MS);
        const mediaUid = s.mediaUid ?? '123456';
        const missingVideo = () => {
          if (disposed || finished) return;
          setVideoReady(false); setVideoMissing(true);
          if (!measuredVideoLoss) { measuredVideoLoss = true; measure('call_video_unavailable'); }
        };
        setRemaining(s.maxSeconds);
        client = AgoraRTC.createClient({ mode: 'rtc', codec: s.spatius ? 'h264' : 'vp8' });
        const rtc = client;
        if (s.spatius && videoSurface.current) {
          setSpatiusVideo(true);
          try {
            const attach = expectedAvatar.avatarId === s.spatius.avatarId && expectedAvatar.appId === s.spatius.appId
              ? prepared : await prepareSpatius(s.spatius);
            if (disposed || finished) return;
            const close = await attach(rtc, videoSurface.current, () => {
              if (disposed || finished) return;
              clearTimeout(videoWait);
              setVideoReady(true); setVideoMissing(false);
              if (!measuredVideo) { measuredVideo = true; measure('call_first_video'); }
            });
            if (disposed || finished) { await close(); return; }
            closeAvatar = close;
          } catch {
            fail(t("errors.videoUnavailable"));
            return;
          }
          if (disposed || finished) return;
        }
        controls.current.playAudio = () => {
          watchdog.playbackResumed(Date.now());
          audioBlockedRef.current = false; setAudioBlocked(false);
          try {
            AgoraRTC.resumeAudioContext();
            rtc.remoteUsers.filter(user => String(user.uid) === mediaUid).forEach(user => user.audioTrack?.play());
            if (videoTrack && videoSurface.current) videoTrack.play(videoSurface.current, { fit: 'cover' });
          } catch { blocked(); }
        };
        rtc.on('user-published', async (user, type) => {
          if (String(user.uid) !== mediaUid || disposed || finished || (type !== 'audio' && type !== 'video')) return;
          if (s.spatius && type === 'video') return;
          try {
            await rtc.subscribe(user, type);
            if (disposed || finished) return;
            if (type === 'video') {
              if (s.mode !== 'video' || !user.videoTrack || !videoSurface.current) return;
              videoTrack?.stop(); videoTrack = user.videoTrack;
              const playingTrack = videoTrack;
              videoTrack.on('first-frame-decoded', () => {
                if (disposed || finished || videoTrack !== playingTrack) return;
                clearTimeout(videoWait); setVideoReady(true); setVideoMissing(false);
                if (!measuredVideo) { measuredVideo = true; measure('call_first_video'); }
              });
              videoTrack.play(videoSurface.current, { fit: 'cover' });
              return;
            }
            connection?.restored('audio'); connection?.restored('peer');
            // Stop the local dial tone before playing remote audio, even for quiet greetings.
            ringback?.stop(); setRinging(false);
            try { user.audioTrack?.play(); } catch { blocked(); }
            clearInterval(audioMeter);
            // Some browsers play the track while the SDK level meter stays silent.
            const receiverLevel = new ReceiverAudioLevel();
            const lipActivity = new SpeechActivity();
            let energy = 0, checking = false;
            const pollEnergy = async () => {
              if (checking || audioBlockedRef.current) return;
              checking = true;
              try {
                const receiver = user.audioTrack?.getRTCRtpTransceiver()?.receiver;
                const stats = await receiver?.getStats();
                if (disposed || finished || audioBlockedRef.current || receivedAudio !== pollEnergy) return;
                stats?.forEach(row => {
                  if (row.type !== 'inbound-rtp' || !Number.isFinite(row.totalAudioEnergy)) return;
                  if (s.spatius && user.audioTrack?.isPlaying) {
                    lipActivity.update(receiverLevel.update(row.totalAudioEnergy, row.totalSamplesDuration), performance.now());
                  }
                  if (row.totalAudioEnergy - energy > 0.0001) {
                    noteRemoteSpeech();
                    farewell.sample(Date.now(), true, false, Math.max(agentTurn, latestCaptions.agent?.turn_id ?? 0));
                  }
                  energy = row.totalAudioEnergy;
                });
              } catch { /* The SDK meter still runs when receiver stats are unavailable. */ }
              finally { checking = false; }
            };
            receivedAudio = pollEnergy;
            const activity = new SpeechActivity();
            setAudible(false);
            let wasAudible = false;
            audioMeter = setInterval(() => {
              if (disposed || finished) return;
              const level = user.audioTrack?.getVolumeLevel() ?? 0;
              const now = performance.now();
              if (s.spatius) void pollEnergy();
              const speaking = s.spatius
                ? !audioBlockedRef.current && !!user.audioTrack?.isPlaying && lipActivity.update(level, now)
                : !audioBlockedRef.current && activity.update(level, now);
              if (greetingLocked && greetingFinished && measuredAudio && !speaking && !audioBlockedRef.current) {
                mic?.setVolume(100);
                greetingLocked = false;
              }
              farewell.sample(Date.now(), speaking, !mic?.muted && (mic?.getVolumeLevel?.() ?? 0) > 0.04, Math.max(agentTurn, latestCaptions.agent?.turn_id ?? 0));
              if (speaking) noteRemoteSpeech();
              portrait.current?.style.setProperty('--voice-level', String(Math.min(1, level * 3)));
              if (speaking !== wasAudible) { wasAudible = speaking; setAudible(speaking); }
            }, 80);
            if (!live) {
              live = true; connectedAt = Date.now(); syncRemaining(s.maxSeconds);
              giftMeasure('gift_live_started');
              if (s.mode === 'video' && !measuredVideo) videoWait = setTimeout(() => fail(t("errors.videoUnavailable")), 15000);
              watchdog.connected(Date.now());
              clearTimeout(startup); setConnected(true); setStatus(t('voice.connectedToTheNorthPole'));
              void heartbeat?.();
            }
          } catch { if (type === 'video') missingVideo(); else fail(t('voice.audioCouldNotStartPleaseEndThe')); }
        });
        rtc.on('user-unpublished', (user, type) => {
          if (disposed || finished || String(user.uid) !== mediaUid) return;
          if (type === 'video') { videoTrack?.stop(); videoTrack = undefined; missingVideo(); }
          if (type === 'audio') { receivedAudio = undefined; clearInterval(audioMeter); setAudible(false); problem('audio'); }
        });
        rtc.on('connection-state-change', current => {
          if (disposed || finished) return;
          if (current === 'DISCONNECTED') fail(t('voice.theConnectionWasLostPleaseTryAgain'), undefined, 'network');
          else if (current === 'RECONNECTING') problem('rtc');
          else if (current === 'CONNECTED') connection?.restored('rtc');
        });
        rtc.on('media-reconnect-start', uid => {
          if (String(uid) === mediaUid || String(uid) === s.uid) problem(`media:${uid}`);
        });
        rtc.on('media-reconnect-end', uid => { if (!disposed && !finished) connection?.restored(`media:${uid}`); });
        rtc.on('user-left', (user) => {
          if (String(user.uid) === mediaUid) problem('audio');
          else if (String(user.uid) === '123456') problem('peer');
        });
        rtc.on('user-joined', user => { if (String(user.uid) === '123456' && String(user.uid) !== mediaUid) connection?.restored('peer'); });
        await rtc.join(s.appId, s.channel, s.token, Number(s.uid));
        if (disposed || finished) { await rtc.leave(); return; }
        const rtmClient = new AgoraRTM.RTM(s.appId, s.uid, { logLevel: 'error' }); rtm = rtmClient;
        const linkState = (event: { serviceType: string; currentState: string; unrestoredChannels: string[] }) => {
          if (disposed || finished || event.serviceType !== 'MESSAGE') return;
          if (event.currentState === 'FAILED' || event.currentState === 'SUSPENDED') {
            fail(t('voice.theConnectionWasLostPleaseTryAgain'), undefined, 'network');
          } else if (event.currentState === 'DISCONNECTED' || (live && event.currentState === 'CONNECTING')) problem('rtm');
          else if (event.currentState === 'CONNECTED') {
            if (event.unrestoredChannels.includes(s.channel)) problem('rtm');
            else connection?.restored('rtm');
          }
        };
        rtmClient.addEventListener('linkState', linkState);
        removeRtmListener = () => rtmClient.removeEventListener('linkState', linkState);
        await rtmClient.login({ token: s.token });
        if (disposed || finished) { await rtmClient.logout(); return; }
        await rtmClient.subscribe(s.channel);
        if (disposed || finished) { await rtmClient.logout(); return; }
        // Avatar media has a different UID from agent transcripts. TEXT mode avoids
        // waiting for word-timing PTS on a non-publishing agent audio track.
        const supportsWordTiming = s.mode !== 'video' && typeof RTCRtpReceiver !== 'undefined' &&
          ('createEncodedStreams' in RTCRtpReceiver.prototype || 'RTCRtpScriptTransform' in window);
        const toolkit = await kit.AgoraVoiceAI.init({ rtcEngine: rtc, rtmEngine: rtmClient, renderMode: supportsWordTiming ? kit.TranscriptHelperMode.WORD : kit.TranscriptHelperMode.TEXT, enableLog: false });
        ai = toolkit;
        if (disposed || finished) { toolkit.destroy(); return; }
        toolkit.on(kit.AgoraVoiceAIEvents.TRANSCRIPT_UPDATED, items => {
          if (disposed || finished) return;
          // Internal transcript tracking drives reply recovery and farewell; never render it.
          latestCaptions = tracker.update(items);
          const user = latestCaptions.user;
          if (user) {
            if (user.status === 1) mark('call_first_input');
            watchdog.userTurn(user.turn_id, user.stream_id, user.status === 1, Date.now(), user.text);
            farewell.userTurn([user.turn_id, user.stream_id, user.text].join(":"), Date.now());
          }
        });
        toolkit.on(kit.AgoraVoiceAIEvents.AGENT_STATE_CHANGED, (_uid, event) => {
          if (disposed || finished || event.turnID < agentTurn) return;
          agentTurn = event.turnID;
          if (event.state === 'speaking' && tracker.isInterrupted(event.turnID)) return;
          // Agora 在祝福回合结束时上报 silent；起始 silent 不能提前打开麦克风。
          if (greetingLocked && currentPhase === 'speaking' && (event.state === 'silent' || event.state === 'listening')) greetingFinished = true;
          currentPhase = String(event.state).toLowerCase();
          setPhase(currentPhase);
          if (currentPhase === 'thinking' || currentPhase === 'speaking') farewell.resetSilence();
        });
        toolkit.on(kit.AgoraVoiceAIEvents.AGENT_INTERRUPTED, (_uid, event) => {
          if (disposed || finished) return;
          farewell.resetSilence();
          watchdog.interrupted(event.turnID);
          latestCaptions = tracker.interrupt(event.turnID);
          if (event.turnID >= agentTurn) { currentPhase = 'listening'; setPhase(currentPhase); }
        });
        toolkit.on(kit.AgoraVoiceAIEvents.AGENT_ERROR, (uid, event) => {
          if (disposed || finished) return;
          if (String(uid) === "123456" && event.type === "tts") ttsIncident = classifyTtsError(event.message, event.code);
          fail(t('voice.theNorthPoleConnectionHadAProblem'));
        });
        toolkit.subscribeMessage(s.channel);
        await rtc.publish(mic);
        if (disposed || finished) { await rtc.leave(); return; }
        if (!live) setStatus(t('voice.waitingForAMerryHello'));
        timer = setInterval(() => {
          if (!live || finished) return;
          const now = Date.now();
          const left = remainingCallSeconds(deadline, now); setRemaining(left);
          if (left <= 0) { void finishTimedCall(); return; }
          if (connection?.recovering || greetingLocked) return;
          const { agent, user } = latestCaptions;
          const action = farewell.tick({
            now, remaining: left, duration: s.maxSeconds, phase: currentPhase,
            turn: Math.max(agentTurn, agent?.turn_id ?? 0), agentText: agent?.text ?? '',
            final: agent?.status === 1 && agent.turn_id >= agentTurn,
            heardGreeting: measuredAudio, blocked: audioBlockedRef.current,
            awaitingReply: !!user && (user.status === 0 || user.turn_id > (agent?.turn_id ?? 0)),
            micMuted: !!mic?.muted,
          });
          if (action?.kind === 'prompt') {
            void toolkit.speak('123456', { text: action.text, priority: kit.ChatMessagePriority.IGNORE, interruptable: true }).catch(() => {});
          }
          if (action?.kind === 'say-goodbye') {
            setSayingGoodbye(true);
            measure('call_farewell_requested');
            void toolkit.speak('123456', {
              text: SANTA_FAREWELL,
              priority: action.urgent ? kit.ChatMessagePriority.INTERRUPTED : kit.ChatMessagePriority.APPEND,
              interruptable: false,
            }).catch(() => {
              if (disposed || finished) return;
              mark('call_farewell_failed');
              farewell.goodbyeFailed();
              setSayingGoodbye(false);
            });
          }
          if (action?.kind === 'finish') {
            measure('call_farewell_completed');
            void finishTimedCall('ended');
          }
        }, 500);
      } catch (e) {
        if (!disposed && !finished) fail(e instanceof RequestError ? e.message : t(microphoneErrorKey(e)), e);
      }
    }
    void boot();
    const leave = () => {
      void stop().then(result => { if (!disposed) onEnd(result); });
    };
    const offline = () => problem('offline');
    const online = () => { if (disposed || finished) return; connection?.restored('offline'); void heartbeat?.(); };
    const visible = () => { if (!document.hidden) { if (navigator.onLine) online(); else offline(); } };
    window.addEventListener('pagehide', leave); window.addEventListener('offline', offline); window.addEventListener('online', online); document.addEventListener('visibilitychange', visible);
    return () => { disposed = true; window.removeEventListener('pagehide', leave); window.removeEventListener('offline', offline); window.removeEventListener('online', online); document.removeEventListener('visibilitychange', visible); void stop(); };
  }, []);
  async function end(retry = false) {
    if (retry) {
      // The retry button is enabled after failure cleanup has completed.
      onRetry();
      return;
    }
    if (capacityUnavailable && !recoveryActionSent.current && measurementRef.current) {
      recoveryActionSent.current = true;
      trackEvent('call_capacity_dismissed', {
        attemptId: measurementRef.current.attemptId, character, mode,
        placement: 'call_capacity', reason: 'capacity',
      }, measurementRef.current);
    }
    setEnding(true);
    const result = await controls.current.stop?.(true);
    if (result) onEnd(result);
  }
  async function toggle() {
    setMicBusy(true);
    try { await controls.current.mic?.setMuted(!muted); setMuted(!muted); }
    catch { controls.current.fail?.(t('voice.microphoneControlFailedPleaseEndTheCall')); }
    finally { setMicBusy(false); }
  }
  const liveStatus = audioBlocked ? t('voice.audioBlocked') : audible ? t('voice.speaking', { name: c.short, context: c.id }) : phase === 'thinking' ? t('voice.thinking', { name: c.short, context: c.id }) : muted ? t('voice.yourMicrophoneIsMuted') : t('voice.listening', { name: c.short, context: c.id });
  const videoAvailable = connected && videoReady && !error && (!spatiusVideo || !reconnecting);
  const listening = videoAvailable && spatiusVideo && (!audible || audioBlocked);
  const showLiveVideo = videoAvailable && !listening;
  const callNotice = reconnecting ? t('voice.reconnecting') : videoMissing ? t('video.pictureUnavailable') : replyDelayed && connected && !audioBlocked ? t('voice.replyDelayed') : undefined;
  return <div className="voice-call phone-call" data-video={mode === 'video'} data-framing={spatiusVideo ? 'scene' : 'portrait'} data-live={showLiveVideo} data-problem={!!error}>
    <header className="phone-identity">
      <h3>{c.short}</h3>
      {connected && !error && <div className={`call-clock ${remaining <= 30 ? 'call-clock-low' : ''}`}><strong className="call-timer">{timeLabel(remaining)}</strong><span className="call-sr-only">{t('voice.timeLeft')}</span></div>}
    </header>
    <div ref={portrait} className={`call-portrait ${connected && audible ? 'speaking' : ''}`} data-speaking={connected && audible} data-video-ready={showLiveVideo}>
      <span className="voice-ripple" aria-hidden="true" /><span className="voice-ripple voice-ripple-delay" aria-hidden="true" />
      {mode === 'video' && character === 'santa'
        ? <div className="spatius-still" data-listening={listening && listeningReady} aria-hidden="true">
          <picture>
            <source media="(prefers-reduced-motion: no-preference)" srcSet="/images/santa-call-listening.webp" />
            <img src="/images/santa-call-smile.webp" alt="" onLoad={() => setListeningReady(true)} onError={() => setListeningReady(false)} />
          </picture>
        </div>
        : <img src={c.image} alt={c.name} />}
      {mode === 'video' && <div ref={videoSurface} className="santa-video" aria-label={t('video.disclosure')} aria-hidden={!showLiveVideo} />}
    </div>
    {cameraControls && <LocalCameraPreview controls={cameraControls} />}
    {callNotice && !error && <p className="reply-delay" role="status">{callNotice}</p>}
    {error ? <section className="call-problem" role="alert" tabIndex={0}>
      <strong>{t(capacityUnavailable ? 'feedback.videoCapacityTitle' : retryAt ? 'feedback.dailyLimitTitle' : 'feedback.callFailed')}</strong>
      <p>{error}</p>
      {retryAt && <p>{t('feedback.resetsAt', { time: resetTime(retryAt, i18n.language) })}</p>}
      {failureOutcome && (!failureOutcome.confirmed || failureOutcome.seconds > 0) && <p>{t(failureOutcome.confirmed ? 'voice.failureUsage' : 'voice.failurePending', { time: timeLabel(failureOutcome.seconds) })}</p>}
    </section> : <div className={`call-status ${connected && !ending ? 'call-sr-only' : ''}`} role="status">{ending ? t('voice.ending') : connected ? liveStatus : status}</div>}
    {connected && !sayingGoodbye && remaining <= 30 && <p className="call-sr-only" role="status">{t('voice.lastThirtySeconds')}</p>}
    <div className="call-actions">
      {error ? <div className="call-recovery">{canRetry && <button className="button primary" disabled={ending} onClick={() => void end(true)}>{ending ? t('voice.ending') : t('common.tryAgain')}</button>}<button className="button secondary" disabled={ending} onClick={() => void end()}>{t('voice.backToFriends')}</button></div> : <div className={`call-controls ${connected && !ringing ? '' : 'call-controls-connecting'}`}>
        {connected && !ringing ? <>
          <button className={`call-action ${muted ? 'muted' : ''}`} disabled={ending || micBusy} aria-pressed={muted} aria-label={muted ? t('voice.unmuteMicrophone') : t('voice.muteMicrophone')} onClick={() => void toggle()}><span className="control-disc">{muted ? <MicOff /> : <Mic />}</span></button>
          {mode === 'video' && !ending && <span ref={setCameraControls} className="call-camera-control" />}
        </> : <button className="call-action" disabled={ending} aria-pressed={ringMuted} aria-label={t(ringMuted ? 'voice.unmuteRinging' : 'voice.muteRinging')} onClick={() => { ringback?.setMuted(!ringMuted); setRingMuted(!ringMuted); }}><span className="control-disc">{ringMuted ? <VolumeX /> : <Volume2 />}</span></button>}
        <button className="call-action hangup" disabled={ending} aria-label={connected ? t('voice.endCall') : t('voice.cancelCall')} onClick={() => void end()}><span className="control-disc"><Phone /></span></button>
      </div>}
      {connected && !error && audioBlocked && <button className="audio-replay audio-blocked" disabled={ending} onClick={() => controls.current.playAudio?.()}><Volume2 size={16} />{t('voice.audioBlocked')}</button>}

    </div>
  </div>;
}
