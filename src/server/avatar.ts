import { activeElevenLabsKeys, type ElevenLabsAccounts } from "./elevenlabs-keys";
import { SpatiusAvatar } from "agora-agents";
import { AVATAR_SAMPLE_RATE } from "./tts";

export const AGENT_UID = "123456";
export const AVATAR_UID = "123457";
export interface AvatarSecrets extends ElevenLabsAccounts {
  SPATIUS_APP_ID?: string;
  SPATIUS_AVATAR_ID?: string;
  SPATIUS_API_KEY?: string;
  SANTA_VIDEO_ENABLED?: string;
}
// A short trial is deliberately bounded independently of the six-minute voice call.
export const VIDEO_MAX_SECONDS = 120;

export function spatiusSanta(env: AvatarSecrets) {
  const appId = env.SPATIUS_APP_ID?.trim();
  const avatarId = env.SPATIUS_AVATAR_ID?.trim();
  return appId && avatarId && env.SPATIUS_API_KEY?.trim() ? { appId, avatarId } : undefined;
}

export function santaVideoAvailable(env: AvatarSecrets) {
  return env.SANTA_VIDEO_ENABLED === "true" && !!env.SANTA_VOICE_ID?.trim() && activeElevenLabsKeys(env).length > 0 && !!spatiusSanta(env);
}
export function santaAvatar(env: AvatarSecrets) {
  if (!santaVideoAvailable(env)) throw new Error("Santa video is unavailable");
  const spatius = spatiusSanta(env);
  if (!spatius) throw new Error("Spatius is not configured");
  return new SpatiusAvatar({
    spatiusApiKey: env.SPATIUS_API_KEY!.trim(),
    spatiusAppId: spatius.appId,
    spatiusAvatarId: spatius.avatarId,
    agoraUid: AVATAR_UID,
    region: "us-west",
    sampleRate: AVATAR_SAMPLE_RATE,
  });
}
export function callerUid(random: number) {
  // Reserve low UIDs for the agent and avatar, avoiding rare identity collisions.
  return String(1_000_000 + ((random >>> 0) % 8_000_000));
}
