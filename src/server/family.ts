import { isCallMilestone, type CallMilestone } from '../lib/call-milestones';
import { readTtsIncident, type TtsIncident } from "../lib/tts-incident";
import { sendCallNotice, startupTtsIncident, type CallAudience, type CallEvent, type CallNotice } from "./call-notice";
import { santaVideoReadiness } from "./avatar-readiness";
import { metricContextSchema, durationBucket, type MetricContext } from "../lib/product-events";
import { BROWSER_DAILY_CALLS, NETWORK_DAILY_CALLS, dailyQuota, callLimit, reserveCall, finishReservation, type DailyQuota } from "../lib/call-quota";
import { MIN_CALL_SECONDS } from "../lib/call-runtime";
import { callSchema } from "../lib/schema";
import { defaultT } from "../i18n";
import { DurableObject } from "cloudflare:workers";
import { billedSeconds } from "../lib/billing";
import {
  characters,
  type Receipt,
  type CallSession,
} from "../lib/model";
import { startAgent, stopAgent, type Secrets } from "./agora";
import { spatiusSanta, santaVideoAvailable, VIDEO_MAX_SECONDS } from "./avatar";
import { SerialQueue } from "./serial-queue";
import { callReceiptStatement, markGift, settleGiftLive, type LiveReservation } from "./gift-ledger";
type Active = {
  session: CallSession;
  elevenLabsAccount?: string;
  callerId?: string | null; // previous Worker versions
  audience?: CallAudience | null;
  qa?: boolean;
  endReason?: string;
  ttsAlertQueued?: boolean;
  milestones?: Partial<Record<CallMilestone, number>>;
  created: number;
  setupStartedAt?: number;
  connected?: number;
  lastSeen: number;
  ended?: number;
  metrics?: MetricContext;
  quota?: { browserAttempt: string; networkAttempt: string; networkName: string; settled?: boolean };
  /** Seconds reserved from a gift link; such a call does not use this browser's balance. */
  gift?: LiveReservation;
  giftId?: string;
};
type State = {
  seconds: number;
  history: Receipt[];
  active?: Active;
  paymentIds: string[];
};
export class Family extends DurableObject<Secrets> {
  private operations = new SerialQueue();
  private notifications = new SerialQueue();
  private sendNotice(notice: CallNotice) {
    const url = this.env.FEISHU_ELEVENLABS_WEBHOOK;
    if (url) this.ctx.waitUntil(this.notifications.run(() => sendCallNotice(url, this.env.DB, notice)));
  }
  private notify(a: Active, update: Pick<CallNotice, "stage" | "at" | "events" | "seconds" | "outcome" | "incident">) {
    this.sendNotice({
      id: a.session.id,
      character: a.session.character,
      mode: a.session.mode ?? "voice",
      account: a.elevenLabsAccount,
      avatar: a.session.mode === "video" ? (a.session.spatius ? "Spatius" : "HeyGen LiveAvatar") : undefined,
      audience: a.audience === undefined && a.callerId !== undefined ? { callerId: a.callerId } : a.audience,
      gift: !!a.giftId,
      qa: a.qa ?? a.metrics?.qa,
      startedAt: a.setupStartedAt ?? a.created,
      ...update,
    });
  }
  private collectMilestones(a: Active, ages: unknown, now: number) {
    const fresh: CallEvent[] = [];
    if (!ages || typeof ages !== 'object' || Array.isArray(ages)) return fresh;
    const seen = a.milestones ??= {};
    for (const [stage, age] of Object.entries(ages)) {
      if (!isCallMilestone(stage) || seen[stage] !== undefined) continue;
      if (typeof age !== 'number' || !Number.isSafeInteger(age) || age < 0) continue;
      if (a.session.mode !== 'video' && (stage === 'call_first_video' || stage === 'call_video_unavailable')) continue;
      const at = Math.max(a.created, now - age);
      seen[stage] = at;
      fresh.push({ stage, at });
    }
    return fresh.sort((a, b) => a.at - b.at);
  }
  async read(): Promise<State> {
    return (
      (await this.ctx.storage.get<State>("state")) ?? {
        seconds: 600,
        history: [],
        paymentIds: [],
      }
    );
  }
  async write(s: State) {
    await this.ctx.storage.put("state", s);
  }
  async finishCallQuota(active: Active, succeeded: boolean) {
    if (!active.quota || active.quota.settled) return;
    const quota = dailyQuota(await this.ctx.storage.get<DailyQuota>("callQuota"));
    await this.ctx.storage.put("callQuota", finishReservation(quota, active.quota.browserAttempt, succeeded));
    const limiter = this.env.FAMILIES.get(this.env.FAMILIES.idFromName(active.quota.networkName));
    const response = await limiter.fetch(new Request("https://internal/limit/finish", { method: "POST", body: JSON.stringify({ attemptId: active.quota.networkAttempt, succeeded }) }));
    if (!response.ok) throw new Error("Quota settlement temporarily unavailable");
    active.quota.settled = true;
  }
  async settle(s: State, reason?: string): Promise<{ id: string; seconds: number; gift: boolean } | undefined> {
    if (!s.active) return;
    const a = s.active;
    a.ended ??= Date.now();
    const milestones = a.milestones ?? {};
    a.endReason ??= milestones.call_setup_failed !== undefined || milestones.call_runtime_failed !== undefined ||
      milestones.call_first_audio_timeout !== undefined ? "通话异常"
      : milestones.call_manual_end !== undefined ? "用户挂断"
      : milestones.call_farewell_completed !== undefined ? "告别完成"
      : milestones.call_limit_reached !== undefined ? "时间已到"
      : reason ?? (a.connected ? "已停止" : "接通前结束");
    await this.write(s);
    await stopAgent(this.env, a.session.agentId);
    await this.finishCallQuota(a, !!a.connected);
    const seconds = billedSeconds(
      a.connected,
      a.lastSeen,
      a.ended,
      a.session.maxSeconds,
    );
    const receipt = {
      id: a.session.id, giftId: a.gift?.giftId ?? a.giftId, started: a.setupStartedAt ?? a.created,
      connected: a.connected, ended: a.ended, seconds, endReason: a.endReason,
      firstAudio: !!a.connected && milestones.call_first_audio !== undefined,
      exchanged: !!a.connected && milestones.call_first_exchange !== undefined,
      qa: a.qa ?? a.metrics?.qa ?? false,
    };
    if (a.gift) await settleGiftLive(this.env.DB, a.gift, seconds, a.ended, receipt);
    else {
      await callReceiptStatement(this.env.DB, receipt).run();
      s.seconds = Math.max(0, s.seconds - seconds);
    }
    const settled = { id: a.session.id, seconds, gift: !!a.gift };
    if (seconds && !a.gift)
      s.history.unshift({
        id: a.session.id,
        character: a.session.character,
        started: a.connected!,
        seconds,
      });
    s.history = s.history.slice(0, 50);
    delete s.active;
    await this.write(s);
    const events: CallEvent[] = a.connected === undefined ? [] : [{ stage: "connected", at: a.connected }];
    for (const [key, at] of Object.entries(milestones)) {
      if (isCallMilestone(key)) events.push({ stage: key, at });
    }
    events.sort((left, right) => left.at - right.at);
    this.notify(a, { stage: "ended", at: a.ended, seconds, events, outcome: a.endReason });
    await this.ctx.storage.deleteAlarm();
    return settled;
  }
  async alarm() {
    return this.operations.run(async () => {
      const s = await this.read();
      if (!s.active) return;
      const a = s.active;
      if (
        a.ended ||
        !a.connected ||
        Date.now() - a.connected >= a.session.maxSeconds * 1000 ||
        Date.now() - a.lastSeen > 25000
      ) {
        try {
          const reason = !a.connected ? "接通超时"
            : Date.now() - a.connected >= a.session.maxSeconds * 1000 ? "时间已到" : "连接超时";
          await this.settle(s, reason);
        } catch {
          await this.ctx.storage.setAlarm(Date.now() + 10000);
        }
      } else
        await this.ctx.storage.setAlarm(
          Math.min(
            a.connected + a.session.maxSeconds * 1000,
            Date.now() + 15000,
          ),
        );
    });
  }
  async fetch(request: Request) {
    return this.operations.run(async () => {
      const path = new URL(request.url).pathname,
        s = await this.read();
      try {
        if (path === "/account") {
          const quota = dailyQuota(await this.ctx.storage.get<DailyQuota>("callQuota"));
          return Response.json({
            seconds: s.seconds,
            history: s.history,
            active: !!s.active,
            paymentAvailable: false,
            santaVideo: santaVideoAvailable(this.env) ? { maxSeconds: VIDEO_MAX_SECONDS, spatius: spatiusSanta(this.env) } : undefined,
            callLimit: callLimit(quota, BROWSER_DAILY_CALLS, "browser"),
          });
        }
        if (path === "/gift-limit") {
          // Personal greeting syntheses per browser or per network, separate from call quotas.
          const body = await request.json() as { attemptId: string; kind: "voice" | "magic" | "lookup"; maximum: number; release?: boolean; peek?: boolean };
          const key = body.kind === "magic" ? "magicLinkQuota" : body.kind === "lookup" ? "giftLookupMisses" : "giftVoiceQuota";
          const quota = dailyQuota(await this.ctx.storage.get<DailyQuota>(key));
          // Short-link lookups: check without counting; only unknown ids are counted.
          if (body.peek) return Response.json({ ok: quota.count < body.maximum }, { status: quota.count < body.maximum ? 200 : 429 });
          if (body.release) {
            await this.ctx.storage.put(key, finishReservation(quota, body.attemptId, false));
            return Response.json({ ok: true });
          }
          const reserved = reserveCall(quota, body.maximum, body.attemptId);
          if (!reserved) return Response.json({ ok: false }, { status: 429 });
          // Counted immediately; a release refunds only a failed synthesis.
          await this.ctx.storage.put(key, reserved);
          return Response.json({ ok: true });
        }
        if (path === "/limit" || path === "/limit/status" || path === "/limit/finish") {
          const quota = dailyQuota(await this.ctx.storage.get<DailyQuota>("quota"));
          if (path === "/limit/status") return Response.json(callLimit(quota, NETWORK_DAILY_CALLS, "network"));
          const body = await request.json() as { attemptId: string; succeeded?: boolean };
          if (path === "/limit/finish") {
            await this.ctx.storage.put("quota", finishReservation(quota, body.attemptId, body.succeeded === true));
            return Response.json({ ok: true });
          }
          const reserved = reserveCall(quota, NETWORK_DAILY_CALLS, body.attemptId);
          if (!reserved) {
            const limit = callLimit(quota, NETWORK_DAILY_CALLS, "network");
            return Response.json({ errorKey: "errors.networkCallLimit", retryAt: limit.resetsAt, limitKind: limit.kind }, { status: 429, headers: { "Retry-After": new Date(limit.resetsAt).toUTCString() } });
          }
          await this.ctx.storage.put("quota", reserved);
          return Response.json({ ok: true });
        }
        if (path === "/start") {
          if (s.active)
            return Response.json(
              {
                error: defaultT("errors.aCallIsAlreadyOpenEndIt"),
                errorKey: "errors.aCallIsAlreadyOpenEndIt",
              },
              { status: 409 },
            );
          const startBody = await request.clone().json() as { giftFunding?: LiveReservation; giftId?: string };
          const giftFunding = startBody.giftFunding;
          if (!giftFunding && s.seconds < MIN_CALL_SECONDS)
            return Response.json(
              {
                error: defaultT("errors.youNeedMoreCallMinutes"),
                errorKey: "errors.youNeedMoreCallMinutes",
              },
              { status: 402 },
            );
          const body = await request.json() as { metrics?: unknown; metricsQa?: boolean; metricsOptOut?: boolean; audience?: CallAudience; quotaReservation: { networkName: string; networkAttempt: string } };
          const input = callSchema.parse(body),
            max = Math.min(
              giftFunding ? giftFunding.seconds : s.seconds,
              characters.find((c) => c.id === input.character)!.limit,
              input.mode === "video" ? VIDEO_MAX_SECONDS : Infinity,
            );
          const setupStartedAt = Date.now();
          const attemptId = crypto.randomUUID();
          const tracking = body.metricsOptOut ? undefined : metricContextSchema.safeParse(body.metrics);
          const qa = body.metricsQa === true || (tracking?.success === true && tracking.data.qa);
          const audience = body.metricsOptOut ? null : body.audience;
          if (audience?.callerId === null) {
            audience.visitorId = (tracking?.success ? tracking.data.visitId : attemptId).slice(0, 8);
          }
          const failNotice = (at: number, outcome: string, account?: string, incident?: TtsIncident) => {
            this.sendNotice({
              id: attemptId, character: input.character, mode: input.mode ?? "voice",
              account, gift: !!startBody.giftId, qa, audience,
              avatar: input.mode === "video" ? (spatiusSanta(this.env) ? "Spatius" : "HeyGen LiveAvatar") : undefined,
              stage: "failed", startedAt: setupStartedAt, at, outcome, incident,
            });
          };
          if (input.mode === "video" && (input.character !== "santa" || !santaVideoAvailable(this.env))) {
            failNotice(Date.now(), "视频通话不可用");
            return Response.json({ errorKey: "errors.videoUnavailable" }, { status: 503 });
          }
          if (input.mode === "video") {
            const readiness = await santaVideoReadiness(this.env);
            if (readiness !== 'ready') {
              failNotice(Date.now(), readiness === 'credits' ? "数字人额度不足" : "数字人预检失败");
              return Response.json({ errorKey: readiness === 'credits' ? 'errors.videoCapacityUnavailable' : 'errors.videoUnavailable' }, { status: 503 });
            }
          }
          const quota = dailyQuota(await this.ctx.storage.get<DailyQuota>("callQuota"));
          const reserved = reserveCall(quota, BROWSER_DAILY_CALLS, attemptId);
          if (!reserved) {
            const limit = callLimit(quota, BROWSER_DAILY_CALLS, "browser");
            return Response.json({ errorKey: "errors.todaysCallLimitHasBeenReachedPlease", retryAt: limit.resetsAt, limitKind: limit.kind }, { status: 429, headers: { "Retry-After": new Date(limit.resetsAt).toUTCString() } });
          }
          await this.ctx.storage.put("callQuota", reserved);
          let session: CallSession;
          let elevenLabsAccount: string | undefined;
          try { session = await startAgent(this.env, input, max, account => { elevenLabsAccount = account; }); }
          catch (error) {
            const incident = elevenLabsAccount === "未分配" ? { reason: "configuration" as const } : startupTtsIncident(error);
            failNotice(Date.now(), incident ? "语音服务启动异常" : "通话服务启动异常", elevenLabsAccount, incident);
            await this.ctx.storage.put("callQuota", finishReservation(reserved, attemptId, false));
            // Another session may consume the last credit after our preflight check.
            // Confirm the balance; never classify auth/network errors by status alone.
            if (input.mode === "video" && await santaVideoReadiness(this.env) === "credits") {
              return Response.json({ errorKey: "errors.videoCapacityUnavailable" }, { status: 503 });
            }
            throw error;
          }
          s.active = { setupStartedAt, elevenLabsAccount, audience, qa, metrics: tracking?.success ? { ...tracking.data, qa } : undefined,
            session, created: Date.now(), lastSeen: Date.now(), quota: { browserAttempt: attemptId, ...body.quotaReservation }, gift: giftFunding, giftId: startBody.giftId };
          await this.write(s);
          await this.ctx.storage.setAlarm(Date.now() + 25000);
          this.notify(s.active, { stage: "started", at: s.active.created });
          return Response.json(session);
        }
        if (path === "/heartbeat") {
          const body = (await request.json()) as {
            id: string;
            connected?: boolean;
            milestones?: unknown;
            metricsOptOut?: boolean;
          };
          if (!s.active || s.active.ended || body.id !== s.active.session.id)
            return Response.json({ ended: true, seconds: s.seconds });
          if (body.metricsOptOut) {
            delete s.active.metrics;
            delete s.active.callerId;
            s.active.audience = null;
          }
          const firstConnection = !!body.connected && !s.active.connected;
          if (firstConnection) {
            if (s.active.giftId) await markGift(this.env.DB, s.active.giftId, "called_at");
            s.active.connected = Date.now();
          }
          if (s.active.connected) await this.finishCallQuota(s.active, true);
          s.active.lastSeen = Date.now();
          const fresh = this.collectMilestones(s.active, body.milestones, s.active.lastSeen);
          await this.write(s);
          if (firstConnection) fresh.unshift({ stage: "connected", at: s.active.connected! });
          if (fresh.length) this.notify(s.active, { stage: "progress", at: s.active.lastSeen, events: fresh });
          return Response.json({
            ended: false,
            remaining:
              s.active.session.maxSeconds -
              (s.active.connected
                ? Math.floor((Date.now() - s.active.connected) / 1000)
                : 0),
          });
        }
        if (path === "/stop") {
          const body = (await request.json()) as { id?: string; metricsOptOut?: boolean; ttsIncident?: unknown; milestones?: unknown };
          if (s.active && body.id && body.id !== s.active.session.id)
            return Response.json(
              {
                error: defaultT("errors.callDoesNotMatchThisBrowser"),
                errorKey: "errors.callDoesNotMatchThisBrowser",
              },
              { status: 403 },
            );
          if (body.metricsOptOut && s.active) {
            delete s.active.metrics;
            delete s.active.callerId;
            s.active.audience = null;
          }
          if (s.active && body.id === s.active.session.id) {
            const fresh = this.collectMilestones(s.active, body.milestones, Date.now());
            if (fresh.length) {
              await this.write(s);
              const events = fresh.filter(event => event.stage !== "call_manual_end" && event.stage !== "call_limit_reached");
              if (events.length) this.notify(s.active, { stage: "progress", at: events.at(-1)!.at, events });
            }
          }
          const incident = readTtsIncident(body.ttsIncident);
          if (incident && s.active?.elevenLabsAccount && body.id === s.active.session.id && !s.active.ttsAlertQueued) {
            s.active.ttsAlertQueued = true;
            await this.write(s);
            this.notify(s.active, { stage: "tts-error", at: Date.now(), incident });
          }
          // A gift-funded call is charged to the link, not to this browser's history.
          const call = await this.settle(s);
          return Response.json({
            ok: true,
            seconds: s.seconds,
            history: s.history,
            call,
          });
        }
        if (path === "/credit") {
          const { id, seconds } = (await request.json()) as {
            id: string;
            seconds: number;
          };
          if (!s.paymentIds.includes(id)) {
            s.seconds += seconds;
            s.paymentIds.push(id);
            await this.write(s);
          }
          return Response.json({ ok: true });
        }
        if (path === "/delete") {
          if (s.active) {
            delete s.active.audience;
            delete s.active.callerId;
          }
          await this.settle(s);
          await this.ctx.storage.deleteAll();
          await this.write({
            seconds: 0,
            history: [],
            paymentIds: s.paymentIds,
          });
          return Response.json({ ok: true });
        }
        return Response.json(
          { error: defaultT("errors.notFound"), errorKey: "errors.notFound" },
          { status: 404 },
        );
      } catch (e) {
        if (e instanceof Error && e.name === "ZodError")
          return Response.json(
            {
              error: defaultT("errors.pleaseCheckTheFamilyDetailsAndTry"),
              errorKey: "errors.pleaseCheckTheFamilyDetailsAndTry",
            },
            { status: 400 },
          );
        const upstream = e as { statusCode?: number; message?: string; body?: unknown };
        const description = `${upstream.message ?? ""} ${JSON.stringify(upstream.body ?? {})}`.toLowerCase();
        console.error("Call operation failed", {
          name: e instanceof Error ? e.name : "Unknown",
          status: typeof upstream.statusCode === "number" ? upstream.statusCode : undefined,
          // Fixed categories only; never log credentials, prompts, transcripts or raw errors.
          categories: ["timeout", "timed out", "dns", "fetch", "network", "token", "certificate", "auth", "avatar", "liveavatar", "credit", "concurr", "rate", "quota", "tts", "websocket", "invalid", "not supported", "expired", "abort"].filter(word => description.includes(word)),
        });
        return Response.json(
          {
            error: defaultT("errors.theNorthPoleCouldNotConnectPlease"),
            errorKey: "errors.theNorthPoleCouldNotConnectPlease",
          },
          { status: 502 },
        );
      }
    });
  }
}
