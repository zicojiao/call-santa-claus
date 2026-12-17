import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeGift } from "../lib/gift";
import { addUser, memoryD1 } from "../test/memory-d1";
import { createGift, deleteGift, downloadGiftVideo, prepareLegacyGiftVideo, recipientGiftVideo, type GiftEnv } from "./gift";
import { GiftVideo } from "./gift-video";
import { pcmWave } from "./gift-video-media";

vi.mock("cloudflare:workers", () => ({ DurableObject: class {
  constructor(protected ctx: unknown, protected env: unknown) {}
} }));

const gift = normalizeGift({ name: "Lily", from: "May", detail: "a red bike", occasion: "christmas", topic: "wish", lang: "en" });

async function setup() {
  const DB = memoryD1();
  const user = await addUser(DB);
  const files = new Map<string, ArrayBuffer>();
  const objects = new Map<string, GiftVideo>();
  const bucket = {
    head: async (key: string) => files.has(key) ? { size: files.get(key)!.byteLength } : null,
    get: async (key: string) => {
      const bytes = files.get(key);
      return bytes && { size: bytes.byteLength, body: new Response(bytes).body, arrayBuffer: () => Promise.resolve(bytes) };
    },
    put: async (key: string, body: BodyInit) => files.set(key, await new Response(body).arrayBuffer()),
    delete: async (keys: string[]) => { for (const key of keys) files.delete(key); },
  };
  const env = { DB, SESSION_SECRET: "test", GIFT_VIDEO_ORIGIN: "https://santa.example", ELEVENLABS_API_KEY: "voice",
    SANTA_VOICE_ID: "test-voice", SPATIUS_AVATAR_ID: "test-avatar", SPATIUS_APP_ID: "app", SPATIUS_API_KEY: "secret", GIFT_VIDEO_MEDIA: bucket, GIFT_VIDEO: {
      idFromName: (name: string) => name,
      get: (name: string) => {
        if (!objects.has(name)) {
          const values = new Map<string, unknown>();
          const storage = {
            get: async (key: string) => structuredClone(values.get(key)),
            put: async (key: string, value: unknown) => values.set(key, structuredClone(value)),
            transaction: async (op: (s: unknown) => Promise<void>) => op(storage),
            setAlarm: vi.fn(), deleteAlarm: vi.fn(), deleteAll: async () => values.clear(),
          };
          objects.set(name, new GiftVideo({ storage } as never, env as never));
        }
        return { fetch: (url: string, init?: RequestInit) => objects.get(name)!.fetch(new Request(url, init)) };
      },
    } };
  return { env: env as unknown as GiftEnv, files, objects, user };
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("礼物视频", () => {
  it("生成可解码的单声道 WAV 头，拒绝空数据或半个采样", () => {
    const wav = pcmWave(new Uint8Array([1, 2]).buffer);
    const view = new DataView(wav.buffer);
    expect(new TextDecoder().decode(wav.slice(0, 4))).toBe("RIFF");
    expect(view.getUint32(24, true)).toBe(24000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(2);
    expect([...wav.slice(44)]).toEqual([1, 2]);
    expect(() => pcmWave(new ArrayBuffer(1))).toThrow();
    expect(() => pcmWave(new ArrayBuffer(0))).toThrow();
  });

  it("重试使用原提交，视频可凭签名领取，删除后撤销凭证并清除文件", async () => {
    const { env, objects, files, user } = await setup();
    const submissions: string[] = [];
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("elevenlabs")) {
        expect(url).toContain("output_format=pcm_24000");
        return new Response(new Uint8Array([1, 2]), { headers: { "Content-Type": "application/octet-stream" } });
      }
      if (url.endsWith("/videos")) {
        expect(init?.redirect).toBe("manual");
        submissions.push(String(init?.body));
        if (submissions.length === 1) throw new Error("Lost response");
        return Response.json({ jobId: "saved" });
      }
      if (url.endsWith("/saved")) return Response.json({ job: { status: "succeeded" }, videoUrl: "https://media.example/output" });
      expect(init?.headers).toBeUndefined();
      return new Response(new TextEncoder().encode("0000ftypisom"));
    });
    vi.stubGlobal("fetch", mockFetch);
    const body = { ...gift, requestId: crypto.randomUUID() };
    const result = await createGift(env, user, body);
    if ("errorKey" in result) throw new Error(result.errorKey);
    await createGift(env, user, body);
    const job = objects.get(result.id)!;
    expect(objects.size).toBe(1);
    expect((await recipientGiftVideo(env, "invalid")).status).toBe(403);
    expect((await recipientGiftVideo(env, result.token)).status).toBe(202);
    await job.alarm();
    await job.alarm();
    const { audioUrl, backgroundUrl, video: renderFormat } = JSON.parse(submissions[0]);
    expect(backgroundUrl).toBe("https://santa.example/images/gift-video-portrait.webp?v=2");
    expect(renderFormat).toEqual({ width: 720, height: 1280, fit: "contain" });
    const source = new Request("https://video/source/" + audioUrl.split("/").pop());
    expect((await job.fetch(source)).headers.get("content-type")).toBe("audio/wav");
    expect((await job.fetch(new Request("https://video/source/wrong.wav"))).status).toBe(404);
    await job.alarm();
    expect(submissions).toEqual([submissions[0], submissions[0]]);
    await job.alarm();
    expect((await job.fetch(source)).status).toBe(404);
    const video = await recipientGiftVideo(env, result.token);
    expect(video.headers.get("content-type")).toBe("video/mp4");
    expect(await video.text()).toBe("0000ftypisom");
    const download = (token: string) => downloadGiftVideo(env, new Request("https://santa.example/api/gift/video/download", {
      method: "POST",
      body: new URLSearchParams({ token }),
    }));
    const attachment = await download(result.token);
    expect(attachment.headers.get("content-disposition")).toBe('attachment; filename="santa-blessing.mp4"');
    expect(attachment.headers.get("content-type")).toBe("video/mp4");
    expect(await attachment.text()).toBe("0000ftypisom");
    expect((await download("invalid")).status).toBe(403);
    expect(files.size).toBe(1);
    await deleteGift(env, user, result.id);
    expect(files.size).toBe(0);
    expect((await recipientGiftVideo(env, result.token)).status).toBe(404);
    expect((await download(result.token)).status).toBe(404);
  });

  it("供应商拒绝权限后保留声音，刷新不提交，闹钟可恢复原任务", async () => {
    const { env, user, objects, files } = await setup();
    let submissions = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("elevenlabs")) return new Response(new Uint8Array(2), { headers: { "Content-Type": "application/octet-stream" } });
      submissions++;
      return submissions === 1 ? new Response(null, { status: 403 }) : Response.json({ jobId: "saved" });
    }));
    const result = await createGift(env, user, gift);
    if ("errorKey" in result) throw new Error(result.errorKey);
    const job = objects.get(result.id)!;
    await job.alarm();
    await job.alarm();
    expect((await recipientGiftVideo(env, result.token)).status).toBe(503);
    expect((await recipientGiftVideo(env, result.token)).status).toBe(503);
    expect(files.size).toBe(1);
    expect(submissions).toBe(1);
    await job.alarm();
    expect(submissions).toBe(2);
    expect((await recipientGiftVideo(env, result.token)).status).toBe(202);
  });

  it("按需补齐旧短链接和经过正文校验的长链接，过期后清理", async () => {
    const { env, user, objects, files } = await setup();
    const result = await createGift({ ...env, GIFT_VIDEO: undefined }, user, gift);
    if ("errorKey" in result) throw new Error(result.errorKey);
    expect((await recipientGiftVideo(env, result.token)).status).toBe(202);
    await objects.get(result.id)!.fetch(new Request("https://video/job", { method: "DELETE" }));
    await env.DB.prepare("UPDATE gift SET content=NULL WHERE id=?").bind(result.id).run();
    expect((await recipientGiftVideo(env, result.token)).status).toBe(409);
    expect((await prepareLegacyGiftVideo(env, result.token, { ...gift, name: "Bob" })).status).toBe(403);
    expect((await prepareLegacyGiftVideo(env, result.token, gift)).status).toBe(204);
    vi.useFakeTimers();
    vi.setSystemTime((result.expires + 1) * 86400_000);
    files.set(`gifts/${result.id}/greeting.wav`, new ArrayBuffer(4));
    await objects.get(result.id)!.alarm();
    expect(files.size).toBe(0);
    expect((await recipientGiftVideo(env, result.token)).status).toBe(410);
  });
});
