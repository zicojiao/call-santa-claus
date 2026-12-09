import { CallConnection, HEARTBEAT_INTERVAL_MS } from '../lib/call-connection';
import { LocalCameraPreview } from "./LocalCameraPreview";
import { CallFarewell, FAREWELL_INSTRUCTION } from "../lib/call-farewell";
import "../call.css";
import { CallWatchdog } from "../lib/call-watchdog";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { resetTime } from "./CallLimitNotice";
import { callCanRetry } from "../lib/call-recovery";
import type { Account, Child } from "../lib/model";
import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, Volume2, VolumeX } from 'lucide-react';
import { useRequest, useFamily } from './App';
import { loadVoiceSDK } from '../lib/browser-sdk';
import { getCharacters, timeLabel, type CharacterId, type CallSession, type Receipt } from '../lib/model';
import { MIN_CALL_SECONDS, microphoneErrorKey, remainingCallSeconds } from '../lib/call-runtime';
import { CallCaptionTracker, type CallCaptions } from '../lib/call-captions';
import { SpeechActivity, type CallRingback } from '../lib/call-audio';
import { RequestError } from '../lib/api-client';
import type { IAgoraRTCClient, IMicrophoneAudioTrack } from 'agora-rtc-sdk-ng';
export type CallOutcome = { seconds: number; confirmed: boolean; connected: boolean; reason: 'ended' | 'limit' | 'failed' };
export function VoiceCall({ character, mode = 'voice', onEnd, onRetry, ringback, participants }: {
  mode?: 'voice' | 'video';
  participants: Child[]; ringback: CallRingback | null; character: CharacterId; onEnd: (result: CallOutcome) => void; onRetry: () => void;
}) {
  const { t, i18n } = useTranslation();
  const request = useRequest();
  const { prefs, refresh } = useFamily();
  const c = getCharacters(t).find(c => c.id === character)!;
  const [reconnecting, setReconnecting] = useState(false);
  const [replyDelayed, setReplyDelayed] = useState(false);
  const [failureOutcome, setFailureOutcome] = useState<CallOutcome | null>(null);
  const [status, setStatus] = useState(t('feedback.checkingAvailability'));
  const [error, setError] = useState('');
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
  const [videoMissing, setVideoMissing] = useState(false);
  const [muted, setMuted] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [connected, setConnected] = useState(false);
  const [ending, setEnding] = useState(false);
  const [phase, setPhase] = useState('silent');
  const [micBusy, setMicBusy] = useState(false);
  const controls = useRef<{ mic?: IMicrophoneAudioTrack; playAudio?: () => void; stop?: () => Promise<CallOutcome>; fail?: (message: string) => void }>({});
  useEffect(() => {
    toast.dismiss('call-error');
    let failed = false, heardAudio = false;
    let latestCaptions: CallCaptions = { agent: null, user: null };
    let disposed = false, finished = false, live = false;
    let session: CallSession | undefined, client: IAgoraRTCClient | undefined;
    let mic: IMicrophoneAudioTrack | undefined;
    let ai: { unsubscribe: () => void; destroy: () => void } | undefined;
    let rtm: { logout: () => Promise<unknown> } | undefined;
    let pulse: ReturnType<typeof setInterval> | undefined, timer: ReturnType<typeof setInterval> | undefined;
    let audioMeter: ReturnType<typeof setInterval> | undefined;
    let videoWait: ReturnType<typeof setTimeout> | undefined;
    let closeAvatar: (() => Promise<void>) | undefined;
    let renderedAvatar = false;
    let removeAutoplayListener: (() => void) | undefined;
    let connectedAt = 0, deadline = 0;
    let connection: CallConnection | undefined;
    let heartbeatPending = false;
    let heartbeat: (() => Promise<void>) | undefined;
    let removeRtmListener: (() => void) | undefined;
    let wasRecovering = false;
    const problem = (source: string) => {
      if (disposed || finished) return;
      connection?.problem(source, Date.now());
    };
    let stopPromise: Promise<CallOutcome> | undefined;
    const watchdog = new CallWatchdog();
    const farewell = new CallFarewell();
    let currentPhase = "silent";
    let requestFarewell: (() => Promise<void>) | undefined;
    const tracker = new CallCaptionTracker('123456');
    let agentTurn = 0;
    const startup = setTimeout(() => fail(t('voice.connectionTimeout')), 45000);
    const healthCheck = setInterval(() => {
      if (disposed || finished) return;
      if (connection?.expired(Date.now())) { fail(t('voice.theConnectionWasLostPleaseTryAgain')); return; }
      const recovering = connection?.recovering ?? false;
      if (recovering) {
        watchdog.pause(Date.now()); farewell.cancel();
      } else if (wasRecovering) {
        watchdog.resume(Date.now());
      }
      wasRecovering = recovering;
      setReconnecting(connection?.visible(Date.now()) ?? false);
      const problem = watchdog.check(Date.now());
      setReplyDelayed(problem === 'slow_reply');
      if (problem && problem !== 'slow_reply') {
        const key = problem === 'first_audio' ? 'voice.noFirstAudio' : problem === 'playback' ? 'voice.playbackTimedOut' : 'voice.noReply';
        fail(t(key));
      }
    }, 500);
    async function stop(): Promise<CallOutcome> {
      if (stopPromise) return stopPromise;
      finished = true;
      clearTimeout(startup); clearInterval(healthCheck); clearInterval(pulse); clearInterval(timer); clearInterval(audioMeter);
      clearTimeout(videoWait);
      ringback?.stop(); removeAutoplayListener?.(); removeRtmListener?.();
      try { mic?.stop(); mic?.close(); } catch {}
      try { ai?.unsubscribe(); ai?.destroy(); } catch {}
      client?.removeAllListeners();
      if (!disposed) { setConnected(false); setVideoReady(false); setPhase('silent'); setAudible(false); setReconnecting(false); setReplyDelayed(false); }
      // Stop billing independently of RTC/RTM logout, which can stall offline.
      const leaving = closeAvatar ? closeAvatar().finally(() => client?.leave()) : client?.leave();
      void Promise.allSettled([leaving, rtm?.logout()]);
      const estimated = live ? Math.min(session?.maxSeconds ?? 0, Math.ceil((Date.now() - connectedAt) / 1000)) : 0;
      stopPromise = (async () => {
        let result: CallOutcome = { seconds: estimated, confirmed: !session, connected: live, reason: failed ? 'failed' : 'ended' };
        if (session) {
          try {
            const receipt = await request<{ history: Receipt[] }>('/call/stop', { id: session.id });
            result = { ...result, seconds: receipt.history.find(h => h.id === session!.id)?.seconds ?? 0, confirmed: true };
          } catch { /* The server alarm remains responsible for eventual cleanup. */ }
        }
        void refresh();
        return result;
      })();
      return stopPromise;
    }
    controls.current.stop = stop;
    function fail(message: string, cause?: unknown) {
      if (disposed || finished) return;
      failed = true;
      setError(message); setCanRetry(callCanRetry(cause));
      setRetryAt(cause instanceof RequestError ? cause.retryAt : undefined);
      setEnding(true);
      void stop().then(result => { if (!disposed) setFailureOutcome(result); }).finally(() => { if (!disposed) setEnding(false); });
    }
    controls.current.fail = fail;
    async function finishLimit() {
      if (finished) return;
      setEnding(true);
      const result = await stop();
      if (!disposed) onEnd({ ...result, reason: 'limit' });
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
        if (availability.seconds < MIN_CALL_SECONDS) throw new RequestError('errors.youNeedMoreCallMinutes', t('errors.youNeedMoreCallMinutes'), 402);
        if (availability.active) throw new RequestError('errors.aCallIsAlreadyOpenEndIt', t('errors.aCallIsAlreadyOpenEndIt'), 409);
        const avatar = mode === 'video' ? availability.santaVideo?.spatius : undefined;
        if (mode === 'video' && !avatar) throw new RequestError('errors.videoUnavailable', t('errors.videoUnavailable'), 503);
        setStatus(t('voice.preparingMicrophone'));
        const [{ default: AgoraRTC }, { default: AgoraRTM }, kit] = await loadVoiceSDK();
        if (disposed || finished) return;
        AgoraRTC.setLogLevel(4);
        const blocked = () => {
          if (!disposed && !finished) {
            if (!audioBlockedRef.current) toast.warning(t('feedback.audioNeedsTap'), { id: 'call-audio', description: t('feedback.audioNeedsTapBody'), duration: 6000 });
            ringback?.stop(); setRinging(false);
            watchdog.playbackBlocked(Date.now());
            audioBlockedRef.current = true; setAudioBlocked(true); setAudible(false);
          }
        };
        AgoraRTC.on('autoplay-failed', blocked);
        removeAutoplayListener = () => AgoraRTC.off('autoplay-failed', blocked);
        // RTC 4.24.3 uses ENABLE_AUDIO_PTS (the older guide names PTS_METADATA).
        // Enable before client creation so WORD captions follow actual playback.
        (AgoraRTC as typeof AgoraRTC & { setParameter: (name: string, value: boolean) => void }).setParameter('ENABLE_AUDIO_PTS', true);
        mic = await AgoraRTC.createMicrophoneAudioTrack({ AEC: true, ANS: true, AGC: true });
        controls.current.mic = mic;
        mic.on('track-ended', () => fail(t('voice.microphoneDisconnected')));
        if (disposed || finished) { mic.close(); return; }
        setStatus(t('voice.openingALineToTheNorthPole'));
        const prepareAvatar = async (config: NonNullable<CallSession['spatius']>) => {
          try {
            const { prepareSpatius } = await import('../lib/spatius-video');
            return await prepareSpatius(config);
          } catch {
            throw new RequestError('errors.videoUnavailable', t('errors.videoUnavailable'), 503);
          }
        };
        const prepared = avatar ? await prepareAvatar(avatar) : undefined;
        if (disposed || finished) return;
        session = await request<CallSession>('/call/start', { character, mode, children: participants, language: prefs.language });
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
            const result = await request<{ remaining: number; ended: boolean }>('/call/heartbeat', { id: s.id, connected: sentConnected });
            if (disposed || finished) return;
            if (result.ended) {
              if (live && remainingCallSeconds(deadline, Date.now()) <= 0) void finishLimit();
              else fail(t('voice.theConnectionWasLostPleaseTryAgain'));
              return;
            }
            connection!.heartbeat(sentAt);
            if (sentConnected) syncRemaining(result.remaining, sentAt);
          } catch (e) {
            if (disposed || finished) return;
            if (e instanceof RequestError && e.status >= 400 && e.status < 500 && ![408, 429].includes(e.status)) {
              fail(e.message, e);
            } else problem('heartbeat');
          } finally { heartbeatPending = false; }
        };
        pulse = setInterval(() => void heartbeat?.(), HEARTBEAT_INTERVAL_MS);
        const mediaUid = s.mediaUid ?? '123456';
        const missingVideo = () => {
          if (disposed || finished) return;
          setVideoReady(false); setVideoMissing(true);
        };
        setRemaining(s.maxSeconds);
        client = AgoraRTC.createClient({ mode: 'rtc', codec: s.spatius ? 'h264' : 'vp8' });
        const rtc = client;
        if (s.mode === 'video') {
          if (!s.spatius || !videoSurface.current) throw new RequestError('errors.videoUnavailable', t('errors.videoUnavailable'), 503);
          const attach = prepared && avatar?.appId === s.spatius.appId && avatar.avatarId === s.spatius.avatarId
            ? prepared : await prepareAvatar(s.spatius);
          if (disposed || finished) return;
          const close = await attach(rtc, videoSurface.current, () => {
            if (disposed || finished) return;
            renderedAvatar = true;
            clearTimeout(videoWait);
            setVideoReady(true); setVideoMissing(false);
          }).catch(() => { throw new RequestError('errors.videoUnavailable', t('errors.videoUnavailable'), 503); });
          if (disposed || finished) { await close(); return; }
          closeAvatar = close;
        }
        controls.current.playAudio = () => {
          watchdog.playbackResumed(Date.now());
          audioBlockedRef.current = false; setAudioBlocked(false); toast.dismiss('call-audio');
          try {
            AgoraRTC.resumeAudioContext();
            rtc.remoteUsers.filter(user => String(user.uid) === mediaUid).forEach(user => user.audioTrack?.play());
          } catch { blocked(); }
        };
        rtc.on('user-published', async (user, type) => {
          if (String(user.uid) !== mediaUid || disposed || finished || type !== 'audio') return;
          try {
            await rtc.subscribe(user, 'audio');
            if (disposed || finished) return;
            connection?.restored('audio'); connection?.restored('peer');
            // A published track can still be silent while the greeting is generated.
            try { user.audioTrack?.play(); } catch { blocked(); }
            clearInterval(audioMeter);
            const activity = new SpeechActivity();
            let wasAudible = false;
            audioMeter = setInterval(() => {
              if (disposed || finished) return;
              const level = user.audioTrack?.getVolumeLevel() ?? 0;
              const speaking = !audioBlockedRef.current && activity.update(level, performance.now());
              farewell.sample(Date.now(), speaking, (mic?.getVolumeLevel?.() ?? 0) > 0.04, latestCaptions.agent?.turn_id ?? 0);
              if (speaking) watchdog.audio(latestCaptions.agent?.status !== 2 ? latestCaptions.agent?.turn_id : undefined);
              if (speaking && !heardAudio) {
                ringback?.stop(); setRinging(false);
                heardAudio = true;
              }
              portrait.current?.style.setProperty('--voice-level', String(Math.min(1, level * 3)));
              if (speaking !== wasAudible) { wasAudible = speaking; setAudible(speaking); }
            }, 80);
            if (!live) {
              live = true; connectedAt = Date.now(); syncRemaining(s.maxSeconds);
              if (s.mode === 'video' && !renderedAvatar) videoWait = setTimeout(missingVideo, 15000);
              watchdog.connected(Date.now());
              clearTimeout(startup); setConnected(true); setStatus(t('voice.connectedToTheNorthPole'));
              void heartbeat?.();
            }
          } catch { fail(t('voice.audioCouldNotStartPleaseEndThe')); }
        });
        rtc.on('user-unpublished', (user, type) => {
          if (disposed || finished || String(user.uid) !== mediaUid) return;
          if (type === 'audio') { clearInterval(audioMeter); setAudible(false); problem('audio'); }
        });
        rtc.on('connection-state-change', current => {
          if (disposed || finished) return;
          if (current === 'DISCONNECTED') fail(t('voice.theConnectionWasLostPleaseTryAgain'));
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
            fail(t('voice.theConnectionWasLostPleaseTryAgain'));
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
          latestCaptions = tracker.update(items.filter(item => item.text !== FAREWELL_INSTRUCTION));
          const user = latestCaptions.user;
          if (user) {
            watchdog.userTurn(user.turn_id, user.stream_id, user.status === 1, Date.now(), user.text);
            farewell.userTurn([user.turn_id, user.stream_id, user.text].join(":"));
          }
        });
        toolkit.on(kit.AgoraVoiceAIEvents.AGENT_STATE_CHANGED, (_uid, event) => {
          if (disposed || finished || event.turnID < agentTurn) return;
          agentTurn = event.turnID;
          if (event.state === 'speaking' && tracker.isInterrupted(event.turnID)) return;
          currentPhase = String(event.state).toLowerCase();
          setPhase(currentPhase);
        });
        toolkit.on(kit.AgoraVoiceAIEvents.AGENT_INTERRUPTED, (_uid, event) => {
          if (disposed || finished) return;
          farewell.cancel();
          watchdog.interrupted(event.turnID);
          latestCaptions = tracker.interrupt(event.turnID);
          if (event.turnID >= agentTurn) { currentPhase = 'listening'; setPhase(currentPhase); }
        });
        requestFarewell = () => toolkit.think("123456", {
          text: FAREWELL_INSTRUCTION,
          onListeningAction: kit.ThinkListeningAction.APPEND,
          onThinkingAction: kit.ThinkThinkingAction.APPEND,
          onSpeakingAction: kit.ThinkSpeakingAction.APPEND, interruptable: true,
        });
        toolkit.on(kit.AgoraVoiceAIEvents.AGENT_ERROR, () => fail(t('voice.theNorthPoleConnectionHadAProblem')));
        toolkit.subscribeMessage(s.channel);
        await rtc.publish(mic);
        if (disposed || finished) { await rtc.leave(); return; }
        if (!live) setStatus(t('voice.waitingForAMerryHello'));
        timer = setInterval(() => {
          if (!live || finished) return;
          const left = remainingCallSeconds(deadline, Date.now()); setRemaining(left);
          if (left <= 0) { void finishLimit(); return; }
          if (connection?.recovering) return;
          const action = farewell.tick({ now: Date.now(), remaining: left, duration: s.maxSeconds, phase: currentPhase, turn: latestCaptions.agent?.turn_id ?? 0, final: latestCaptions.agent?.status === 1, heardGreeting: heardAudio, blocked: audioBlockedRef.current, awaitingReply: !!latestCaptions.user && (latestCaptions.user.status === 0 || latestCaptions.user.turn_id > (latestCaptions.agent?.turn_id ?? 0)) });
          if (action === "say-goodbye") { void requestFarewell?.().catch(() => farewell.cancel()); }
          if (action === "finish") { void finishLimit(); }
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
    return () => { disposed = true; toast.dismiss('call-error'); toast.dismiss('call-audio'); window.removeEventListener('pagehide', leave); window.removeEventListener('offline', offline); window.removeEventListener('online', online); document.removeEventListener('visibilitychange', visible); void stop(); };
  }, []);
  async function end(retry = false) {
    setEnding(true);
    const result = await controls.current.stop?.();
    if (retry) onRetry();
    else if (result) onEnd(result);
  }
  async function toggle() {
    setMicBusy(true);
    try { await controls.current.mic?.setMuted(!muted); setMuted(!muted); }
    catch { controls.current.fail?.(t('voice.microphoneControlFailedPleaseEndTheCall')); }
    finally { setMicBusy(false); }
  }
  const liveStatus = audioBlocked ? t('voice.audioBlocked') : audible ? t('voice.speaking', { name: c.short }) : phase === 'thinking' ? t('voice.thinking', { name: c.short }) : muted ? t('voice.yourMicrophoneIsMuted') : t('voice.listening', { name: c.short });
  return <div className="voice-call phone-call" data-video={mode === 'video'} data-framing={mode === 'video' ? 'scene' : 'portrait'} data-live={videoReady} data-problem={!!error}>
    <header className="phone-identity">
      <h3>{c.short}</h3>
    </header>
    <div ref={portrait} className={`call-portrait ${connected && audible ? 'speaking' : ''}`} data-speaking={connected && audible} data-video-ready={videoReady}>
      <span className="voice-ripple" aria-hidden="true" /><span className="voice-ripple voice-ripple-delay" aria-hidden="true" />
      <img src={c.image} alt={c.name} />
      {mode === 'video' && <div ref={videoSurface} className="santa-video" aria-label={t('video.disclosure')} aria-hidden={!videoReady} />}
    </div>
    {mode === 'video' && connected && !error && !ending && <LocalCameraPreview />}
    {reconnecting && !error && <p className="reply-delay" role="status">{t('voice.reconnecting')}</p>}
    {videoMissing && !reconnecting && !error && <p className="video-fallback" role="status">{t('video.pictureUnavailable')}</p>}
    {error ? <section className="call-problem" role="alert" tabIndex={0}>
      <strong>{t(retryAt ? 'feedback.dailyLimitTitle' : 'feedback.callFailed')}</strong>
      <p>{error}</p>
      {retryAt && <p>{t('feedback.resetsAt', { time: resetTime(retryAt, i18n.language) })}</p>}
      {!canRetry && <p>{t('feedback.noRetryHint')}</p>}
      {failureOutcome && (!failureOutcome.confirmed || failureOutcome.seconds > 0) && <p>{t(failureOutcome.confirmed ? 'voice.failureUsage' : 'voice.failurePending', { time: timeLabel(failureOutcome.seconds) })}</p>}
    </section> : <div className={`call-status ${connected && !ending ? 'call-sr-only' : ''}`} role="status">{ending ? t('voice.ending') : connected ? liveStatus : status}</div>}
    {connected && replyDelayed && !reconnecting && !error && <p className="reply-delay" role="status">{t("voice.replyDelayed")}</p>}
    {connected && <div className={`call-clock ${remaining <= 30 ? 'call-clock-low' : ''}`}><strong className="call-timer">{timeLabel(remaining)}</strong><span className="call-sr-only">{t('voice.timeLeft')}</span></div>}
    {connected && remaining <= 30 && <p className="call-sr-only" role="status">{t('voice.lastThirtySeconds')}</p>}
    <div className="call-actions">
      {error ? <div className="call-recovery">{canRetry ? <button className="button primary" disabled={ending} onClick={() => void end(true)}>{ending ? t('voice.ending') : t(mode === 'video' ? 'calls.tryVoiceCall' : 'voice.callAgain')}</button> : <Link className="button primary" to="/minutes">{t('calls.viewYourMinutes')}</Link>}<button className="button secondary" disabled={ending} onClick={() => void end()}>{t('voice.backToFriends')}</button></div> : <div className={`call-controls ${connected && !ringing ? '' : 'call-controls-connecting'}`}>
        {connected && !ringing ? <>
          <button className={`call-action ${muted ? 'muted' : ''}`} disabled={ending || micBusy} aria-pressed={muted} aria-label={muted ? t('voice.unmuteMicrophone') : t('voice.muteMicrophone')} onClick={() => void toggle()}><span className="control-disc">{muted ? <MicOff /> : <Mic />}</span></button>
        </> : <button className="call-action" disabled={ending} aria-pressed={ringMuted} aria-label={t(ringMuted ? 'voice.unmuteRinging' : 'voice.muteRinging')} onClick={() => { ringback?.setMuted(!ringMuted); setRingMuted(!ringMuted); }}><span className="control-disc">{ringMuted ? <VolumeX /> : <Volume2 />}</span></button>}
        <button className="call-action hangup" disabled={ending} aria-label={connected ? t('voice.endCall') : t('voice.cancelCall')} onClick={() => void end()}><span className="control-disc"><Phone /></span></button>
      </div>}
      {connected && !error && audioBlocked && <button className="audio-replay audio-blocked" disabled={ending} onClick={() => controls.current.playAudio?.()}><Volume2 size={16} />{t('voice.audioBlocked')}</button>}

    </div>
  </div>;
}
