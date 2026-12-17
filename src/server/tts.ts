import { ElevenLabsTTS } from "agora-agents";
import type { CharacterId } from "../lib/model";

export const ELEVENLABS_MODEL = "eleven_flash_v2_5";

/** Santa's avatar consumes 24 kHz audio. Use the same sample rate for voice sessions. */
export const AVATAR_SAMPLE_RATE = 24000;

export type VoiceSettings = { SANTA_VOICE_ID?: string; MRS_VOICE_ID?: string; COMET_VOICE_ID?: string };

export function voiceId(env: VoiceSettings, character: CharacterId) {
  const configured = character === "santa" ? env.SANTA_VOICE_ID : character === "mrs-claus" ? env.MRS_VOICE_ID : env.COMET_VOICE_ID;
  if (!configured?.trim()) throw new Error("ElevenLabs voice is not configured");
  return configured.trim();
}

export function elevenLabsTts(key: string, character: CharacterId, env: VoiceSettings) {
  return new ElevenLabsTTS({
    key,
    modelId: ELEVENLABS_MODEL,
    voiceId: voiceId(env, character),
    baseUrl: "wss://api.elevenlabs.io/v1",
    sampleRate: AVATAR_SAMPLE_RATE,
  });
}
