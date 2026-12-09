import policy from "../lib/demo-policy.json";
import { SpatiusAvatar } from "agora-agents";

export const AGENT_UID = "123456";
export const AVATAR_UID = "123457";
export interface AvatarSecrets {
  SPATIUS_API_KEY?: string;
  SPATIUS_APP_ID?: string;
  SPATIUS_AVATAR_ID?: string;
  SANTA_VIDEO_ENABLED?: string;
  TTS_PROVIDER?: string;
  ELEVENLABS_API_KEY?: string;
  SANTA_VOICE_ID?: string;
}
// Public example budget; adjust the shared policy for your own deployment.
export const VIDEO_MAX_SECONDS = policy.videoMaxSeconds;
export function spatiusSanta(env: AvatarSecrets) {
  const appId = env.SPATIUS_APP_ID?.trim();
  const avatarId = env.SPATIUS_AVATAR_ID?.trim();
  if (env.SANTA_VIDEO_ENABLED === "true" && appId && avatarId && env.SPATIUS_API_KEY?.trim()
    && env.ELEVENLABS_API_KEY?.trim() && env.SANTA_VOICE_ID?.trim()
    && (!env.TTS_PROVIDER || env.TTS_PROVIDER === "elevenlabs")) return { appId, avatarId };
}
export function santaAvatar(env: AvatarSecrets) {
  const spatius = spatiusSanta(env);
  if (!spatius) throw new Error("Santa video is unavailable");
  return new SpatiusAvatar({
    spatiusApiKey: env.SPATIUS_API_KEY!.trim(),
    spatiusAppId: spatius.appId,
    spatiusAvatarId: spatius.avatarId,
    agoraUid: AVATAR_UID,
    region: "us-west",
    sampleRate: 24000,
  });
}
export function callerUid(random: number) {
  // Reserve low UIDs for the agent and avatar, avoiding rare identity collisions.
  return String(1_000_000 + ((random >>> 0) % 8_000_000));
}
