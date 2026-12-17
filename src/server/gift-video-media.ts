import { activeElevenLabsKeys, requestElevenLabsAudio, type ElevenLabsAccounts } from "./elevenlabs-keys";
import { AVATAR_SAMPLE_RATE, ELEVENLABS_MODEL, voiceId } from "./tts";

/** 为供应商要求的 WAV 封装单声道 16 位小端 PCM。 */
export function pcmWave(pcm: ArrayBuffer) {
  if (!pcm.byteLength || pcm.byteLength % 2 || pcm.byteLength > 20 * 60 * AVATAR_SAMPLE_RATE * 2) throw new Error("Invalid PCM length");
  const wave = new Uint8Array(44 + pcm.byteLength);
  const view = new DataView(wave.buffer);
  const label = (offset: number, value: string) => wave.set(new TextEncoder().encode(value), offset);
  label(0, "RIFF");
  view.setUint32(4, wave.length - 8, true);
  label(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, AVATAR_SAMPLE_RATE, true);
  view.setUint32(28, AVATAR_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  wave.set(new Uint8Array(pcm), 44);
  return wave;
}

export async function giftWave(env: ElevenLabsAccounts, language: string, text: string) {
  for (const { key } of activeElevenLabsKeys(env)) {
    try {
      const response = await requestElevenLabsAudio(key, voiceId(env, "santa"), text, {
        pcm: true, model: language === "bn" ? "eleven_v3" : ELEVENLABS_MODEL, language, timeout: 20000,
      });
      if (response.ok && /^(application\/octet-stream|audio\/(pcm|raw|x-pcm))(;|$)/i.test(response.headers.get("content-type") ?? "")) {
        return pcmWave(await response.arrayBuffer());
      }
      await response.body?.cancel();
    } catch {
      // 账号无法合成时按现有配置尝试下一账号。
    }
  }
  throw new Error("Gift speech unavailable");
}

export type VideoBindings = {
  GIFT_VIDEO?: DurableObjectNamespace;
  GIFT_VIDEO_MEDIA?: R2Bucket;
  GIFT_VIDEO_ORIGIN?: string;
};

export function videoStub(env: VideoBindings, id: string) {
  return env.GIFT_VIDEO?.get(env.GIFT_VIDEO.idFromName(id));
}

export const videoError = (status: number, errorKey = "errors.videoUnavailable") =>
  Response.json({ errorKey }, { status, headers: { "Cache-Control": "private, no-store" } });

export async function removeVideo(env: VideoBindings, id: string) {
  const result = await videoStub(env, id)?.fetch("https://video/job", { method: "DELETE" });
  if (result && !result.ok) throw new Error("Gift video deletion unavailable");
}
