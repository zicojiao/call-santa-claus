import { santaVideoAvailable, type AvatarSecrets } from "./avatar";

export async function santaVideoReadiness(env: AvatarSecrets): Promise<"ready" | "credits" | "unavailable"> {
  return santaVideoAvailable(env) ? "ready" : "unavailable";
}
