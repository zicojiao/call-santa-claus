import type { Gift } from "./gift";

export type GiftReplayInput = { gift: Gift; token: string; preview: boolean };

export async function loadGiftRecording(input: GiftReplayInput, signal: AbortSignal) {
  const { gift, token, preview } = input;
  const response = await fetch("/api/gift/greeting", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...gift, token, preview }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
  });
  if (!response.ok || !response.headers.get("Content-Type")?.startsWith("audio/")) throw new Error("Greeting unavailable");
  const audio = await response.blob();
  if (!audio.size) throw new Error("Empty greeting");
  return audio;
}
