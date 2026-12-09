import policy from "../lib/demo-policy.json";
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
import { spatiusSanta, VIDEO_MAX_SECONDS } from "./avatar";
import { SerialQueue } from "./serial-queue";
type Active = {
  session: CallSession;
  created: number;
  connected?: number;
  lastSeen: number;
  ended?: number;
  quota?: { browserAttempt: string; networkAttempt: string; networkName: string; settled?: boolean };
};
type State = {
  seconds: number;
  history: Receipt[];
  active?: Active;
};
export class Family extends DurableObject<Secrets> {
  private operations = new SerialQueue();
  async read(): Promise<State> {
    return (
      (await this.ctx.storage.get<State>("state")) ?? {
        seconds: policy.welcomeSeconds,
        history: [],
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
  async settle(s: State) {
    if (!s.active) return;
    const a = s.active;
    a.ended ??= Date.now();
    await this.write(s);
    await stopAgent(this.env, a.session.agentId);
    await this.finishCallQuota(a, !!a.connected);
    const seconds = billedSeconds(
      a.connected,
      a.lastSeen,
      a.ended,
      a.session.maxSeconds,
    );
    s.seconds = Math.max(0, s.seconds - seconds);
    if (seconds)
      s.history.unshift({
        id: a.session.id,
        character: a.session.character,
        started: a.connected!,
        seconds,
      });
    s.history = s.history.slice(0, 50);
    delete s.active;
    await this.write(s);
    await this.ctx.storage.deleteAlarm();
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
          await this.settle(s);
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
          const spatius = spatiusSanta(this.env);
          return Response.json({
            seconds: s.seconds,
            history: s.history,
            active: !!s.active,
            paymentAvailable: false,
            santaVideo: spatius ? { maxSeconds: VIDEO_MAX_SECONDS, spatius } : undefined,
            callLimit: callLimit(quota, BROWSER_DAILY_CALLS, "browser"),
          });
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
          if (s.seconds < MIN_CALL_SECONDS)
            return Response.json(
              {
                error: defaultT("errors.youNeedMoreCallMinutes"),
                errorKey: "errors.youNeedMoreCallMinutes",
              },
              { status: 402 },
            );
          const body = await request.json() as { quotaReservation: { networkName: string; networkAttempt: string } };
          const input = callSchema.parse(body),
            max = Math.min(
              s.seconds,
              characters.find((c) => c.id === input.character)!.limit,
              input.mode === "video" ? VIDEO_MAX_SECONDS : Infinity,
            );
          if (input.mode === "video" && (input.character !== "santa" || !spatiusSanta(this.env))) {
            return Response.json({ errorKey: "errors.videoUnavailable" }, { status: 503 });
          }
          const quota = dailyQuota(await this.ctx.storage.get<DailyQuota>("callQuota"));
          const attemptId = crypto.randomUUID();
          const reserved = reserveCall(quota, BROWSER_DAILY_CALLS, attemptId);
          if (!reserved) {
            const limit = callLimit(quota, BROWSER_DAILY_CALLS, "browser");
            return Response.json({ errorKey: "errors.todaysCallLimitHasBeenReachedPlease", retryAt: limit.resetsAt, limitKind: limit.kind }, { status: 429, headers: { "Retry-After": new Date(limit.resetsAt).toUTCString() } });
          }
          await this.ctx.storage.put("callQuota", reserved);
          let session: CallSession;
          try { session = await startAgent(this.env, input, max); }
          catch (error) {
            await this.ctx.storage.put("callQuota", finishReservation(reserved, attemptId, false));
            throw error;
          }
          s.active = { session, created: Date.now(), lastSeen: Date.now(), quota: { browserAttempt: attemptId, ...body.quotaReservation } };
          await this.write(s);
          await this.ctx.storage.setAlarm(Date.now() + 25000);
          return Response.json(session);
        }
        if (path === "/heartbeat") {
          const body = (await request.json()) as {
            id: string;
            connected?: boolean;
          };
          if (!s.active || s.active.ended || body.id !== s.active.session.id)
            return Response.json({ ended: true, seconds: s.seconds });
          const firstConnection = !!body.connected && !s.active.connected;
          if (firstConnection) {
            s.active.connected = Date.now();
          }
          if (s.active.connected) await this.finishCallQuota(s.active, true);
          s.active.lastSeen = Date.now();
          await this.write(s);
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
          const body = (await request.json()) as { id?: string };
          if (s.active && body.id && body.id !== s.active.session.id)
            return Response.json(
              {
                error: defaultT("errors.callDoesNotMatchThisBrowser"),
                errorKey: "errors.callDoesNotMatchThisBrowser",
              },
              { status: 403 },
            );
          await this.settle(s);
          return Response.json({
            ok: true,
            seconds: s.seconds,
            history: s.history,
          });
        }
        if (path === "/delete") {
          await this.settle(s);
          await this.ctx.storage.deleteAll();
          await this.write({
            seconds: 0,
            history: [],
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
          categories: ["timeout", "timed out", "dns", "fetch", "network", "token", "certificate", "auth", "avatar", "spatius", "credit", "concurr", "rate", "quota", "tts", "websocket", "invalid", "not supported", "expired", "abort"].filter(word => description.includes(word)),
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
