import { DurableObject } from "cloudflare:workers";
import { spatiusSanta, type AvatarSecrets } from "./avatar";
import { giftRow, releaseGlobalVoice, reserveGlobalVoice } from "./gift-ledger";
import { giftWave, videoError, type VideoBindings } from "./gift-video-media";
import { SerialQueue } from "./serial-queue";

type Env = AvatarSecrets & Required<VideoBindings> & { DB: D1Database };
type Input = { id: string; expiresAt: number; script: string; language: string };
type Job = {
  id: string; expiresAt: number; input?: Input; requestId: string; capability: string;
  revision?: 2; accessDenied?: boolean;
  sourceUntil: number; submission?: string; providerId?: string; failures: number;
  phase: "prepare" | "submit" | "poll" | "ready" | "failed" | "delete";
};
const pollMs = 15_000;
const base = "https://console.spatius.ai/v1/open";
const path = (job: Job, extension: string) => `gifts/${job.id}/greeting.${extension}`;
const pending = () => Response.json({ status: "pending" }, { status: 202, headers: { "Retry-After": "15", "Cache-Control": "private, no-store" } });

class ProviderFailure extends Error {
  constructor(readonly permanent: boolean, readonly status?: number, readonly reason?: string) { super("Video service unavailable"); }
}

/** 同一礼物的状态和闹钟原子更新，跨实例重启保留相同的提交正文。 */
export class GiftVideo extends DurableObject<Env> {
  private queue = new SerialQueue();

  private save(job: Job, wake: number) {
    return this.ctx.storage.transaction(async tx => {
      await tx.put("job", job);
      await tx.setAlarm(Math.min(job.expiresAt, wake));
    });
  }

  private async erase(job: Job) {
    job.phase = "delete";
    await this.ctx.storage.put("job", job);
    await this.ctx.storage.setAlarm(Date.now() + 60_000);
    await this.env.GIFT_VIDEO_MEDIA.delete([path(job, "wav"), path(job, "mp4")]);
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.deleteAlarm();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/source/")) {
      const job = await this.ctx.storage.get<Job>("job");
      if (!job || !["submit", "poll"].includes(job.phase) || job.sourceUntil <= Date.now() || job.expiresAt <= Date.now()
        || url.pathname !== `/source/${job.capability}.wav`) return videoError(404);
      const row = await giftRow(this.env.DB, job.id);
      if (!row || row.deleted_at) return videoError(404);
      const file = request.method === "HEAD" ? await this.env.GIFT_VIDEO_MEDIA.head(path(job, "wav")) : await this.env.GIFT_VIDEO_MEDIA.get(path(job, "wav"));
      if (!file) return videoError(404);
      return new Response("body" in file ? (file as R2ObjectBody).body : null, { headers: {
        "Content-Type": "audio/wav", "Content-Length": String(file.size), "Cache-Control": "private, no-store",
      } });
    }
    if (request.method === "GET") {
      const job = await this.ctx.storage.get<Job>("job");
      if (!job) return videoError(404);
      if (job.expiresAt <= Date.now() || job.phase === "delete") return videoError(410);
      if (job.phase === "failed" && !job.revision) return videoError(404);
      if (job.phase === "failed" || job.accessDenied) return videoError(503);
      if (job.phase !== "ready") return pending();
      const video = await this.env.GIFT_VIDEO_MEDIA.get(path(job, "mp4"));
      return video ? new Response(video.body, { headers: { "Content-Type": "video/mp4", "Content-Length": String(video.size),
        "Cache-Control": "private, no-store", "Content-Disposition": 'inline; filename="santa-greeting.mp4"' } }) : videoError(503);
    }
    return this.queue.run(async () => {
      const job = await this.ctx.storage.get<Job>("job");
      if (request.method === "DELETE") {
        if (job) await this.erase(job);
        return new Response(null, { status: 204 });
      }
      if ((!job || (job.phase === "failed" && !job.revision)) && request.method === "POST") {
        const input = await request.json() as Input;
        if (input.expiresAt <= Date.now()) return videoError(410);
        await this.save({ revision: 2, id: input.id, expiresAt: input.expiresAt, input, phase: "prepare",
          requestId: crypto.randomUUID(), capability: crypto.randomUUID(), sourceUntil: 0, failures: 0 }, Date.now());
        return pending();
      }
      if (job && request.method === "POST") return new Response(null, { status: 204 });
      return videoError(405);
    });
  }

  private async provider(endpoint: string, body?: string) {
    const response = await fetch(base + endpoint, {
      method: body ? "POST" : "GET", body, redirect: "manual", signal: AbortSignal.timeout(20_000),
      headers: { "X-App-ID": this.env.SPATIUS_APP_ID!, "X-API-Key": this.env.SPATIUS_API_KEY!, "Content-Type": "application/json" },
    });
    if (!response.ok) {
      const body = await response.json<{ error?: { code?: string; message?: string } }>().catch(() => null);
      const reason = body?.error?.message === "Video API access is not configured." ? "video_access_not_configured"
        : body?.error?.code === "forbidden" ? "forbidden" : undefined;
      throw new ProviderFailure(response.status < 500 && ![408, 429].includes(response.status), response.status, reason);
    }
    return response;
  }

  private async advance(job: Job) {
    const media = this.env.GIFT_VIDEO_MEDIA;
    if (job.phase === "prepare") {
      const avatar = spatiusSanta(this.env);
      if (!avatar || !job.input) throw new ProviderFailure(true);
      if (!await media.head(path(job, "wav"))) {
        const now = Date.now();
        if (!await reserveGlobalVoice(this.env.DB, now)) throw new Error("Daily gift speech limit reached");
        const wav = await giftWave(this.env, job.input.language, job.input.script).catch(async error => {
          await releaseGlobalVoice(this.env.DB, now);
          throw error;
        });
        await media.put(path(job, "wav"), wav, { httpMetadata: { contentType: "audio/wav" } });
      }
      delete job.input;
      job.sourceUntil = Date.now() + 60 * 60_000;
      const origin = new URL(this.env.GIFT_VIDEO_ORIGIN).origin;
      job.submission = JSON.stringify({ avatarId: avatar.avatarId, requestId: job.requestId,
        audioUrl: `${origin}/api/gift/video-source/${job.id}/${job.capability}.wav`,
        backgroundUrl: `${origin}/images/gift-video-portrait.webp?v=2`, video: { width: 720, height: 1280, fit: "contain" } });
      job.phase = "submit";
    } else if (job.phase === "submit") {
      if (!job.submission || Date.now() + 30 * 60_000 >= job.sourceUntil) throw new ProviderFailure(true);
      const result = await (await this.provider("/videos", job.submission)).json() as { jobId?: string };
      if (!result.jobId) throw new Error("Missing video job ID");
      job.providerId = result.jobId;
      job.phase = "poll";
    } else if (job.phase === "poll") {
      const detail = await (await this.provider("/video-jobs/" + encodeURIComponent(job.providerId!))).json() as { job?: { status: string }; videoUrl?: string };
      if (detail.job?.status === "failed" || detail.job?.status === "expired") throw new ProviderFailure(true);
      if (detail.job?.status === "succeeded") {
        if (!detail.videoUrl || new URL(detail.videoUrl).protocol !== "https:") throw new Error("Missing video URL");
        const result = await fetch(detail.videoUrl, { signal: AbortSignal.timeout(120_000) });
        if (!result.ok || !result.body) throw new Error("Missing video");
        await media.put(path(job, "mp4"), result.body, { httpMetadata: { contentType: "video/mp4" } });
        const header = await media.get(path(job, "mp4"), { range: { offset: 0, length: 12 } });
        if (!header || new TextDecoder().decode(await header.arrayBuffer()).slice(4, 8) !== "ftyp") throw new Error("Invalid MP4");
        job.phase = "ready";
      } else if (!["queued", "processing"].includes(detail.job?.status ?? "")) throw new Error("Unknown video status");
    }
  }

  async alarm() {
    return this.queue.run(async () => {
      const job = await this.ctx.storage.get<Job>("job");
      if (!job) return;
      // 先设置兜底闹钟，存储或数据库短时不可用时仍能恢复。
      await this.ctx.storage.setAlarm(Date.now() + 60_000);
      const row = await giftRow(this.env.DB, job.id);
      if (job.phase === "delete" || !row || row.deleted_at || job.expiresAt <= Date.now()) return this.erase(job);
      // 权限恢复后使用原 WAV 和同一请求继续，防止为每次刷新重复生成。
      if (job.accessDenied) {
        job.accessDenied = false;
        job.sourceUntil = Date.now() + 60 * 60_000;
        await this.save(job, Date.now() + 60_000);
      }
      let delay = pollMs;
      try {
        await this.advance(job);
        job.failures = 0;
      } catch (error) {
        job.failures++;
        console.warn("gift_video_failure", { phase: job.phase, attempt: job.failures, providerStatus: error instanceof ProviderFailure ? error.status : undefined, reason: error instanceof ProviderFailure ? error.reason : undefined });
        if (error instanceof ProviderFailure && error.status === 403) {
          job.accessDenied = true;
          delay = Math.min(6 * 3600_000, 15 * 60_000 * 2 ** Math.min(job.failures - 1, 5));
        } else if (job.failures >= 8 || (error instanceof ProviderFailure && error.permanent)) job.phase = "failed";
        else delay = Math.min(300_000, pollMs * 2 ** (job.failures - 1));
      }
      if (job.phase === "ready" || job.phase === "failed") {
        job.revision = 2;
        delete job.input;
        delete job.submission;
        const cleanup = job.phase === "failed" ? [path(job, "wav"), path(job, "mp4")] : [path(job, "wav")];
        await this.env.GIFT_VIDEO_MEDIA.delete(cleanup);
        await this.save(job, job.expiresAt);
      } else await this.save(job, Date.now() + (job.phase === "submit" && !job.failures ? 0 : delay));
    });
  }
}
