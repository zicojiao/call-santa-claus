import { ELEVENLABS_MODEL } from "./tts";

import type { VoiceSettings } from "./tts";

export interface ElevenLabsAccounts extends VoiceSettings {
  ELEVENLABS_ACTIVE_ACCOUNTS?: string;
  ELEVENLABS_API_KEY?: string;
  [binding: `ELEVENLABS_API_KEY_${string}`]: string | undefined;
}

export function activeElevenLabsKeys(env: ElevenLabsAccounts) {
  const accounts = (env.ELEVENLABS_ACTIVE_ACCOUNTS ?? "agora").split(",");
  const keys = new Map<string, string>();
  for (const account of accounts) {
    const label = account.trim().toUpperCase();
    if (!/^[A-Z0-9_]+$/.test(label)) continue;
    const key = (label === "AGORA" ? env.ELEVENLABS_API_KEY : env[`ELEVENLABS_API_KEY_${label}`])?.trim();
    if (key && !keys.has(key)) keys.set(key, label === "AGORA" ? "agora" : label);
  }
  return Array.from(keys, ([key, account]) => ({ key, account }));
}

type Credential = ReturnType<typeof activeElevenLabsKeys>[number];

export function requestElevenLabsAudio(key: string, voiceId: string, text: string,
  { model = ELEVENLABS_MODEL, language, timeout, pcm }: { pcm?: boolean; model?: string; language?: string; timeout: number },
) {
  return fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}${pcm ? "?output_format=pcm_24000" : ""}`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: pcm ? "application/octet-stream" : "audio/mpeg" },
    body: JSON.stringify({ model_id: model, text, language_code: language }),
    // Reject redirects without forwarding the key to another server.
    redirect: "manual",
    signal: AbortSignal.timeout(timeout),
  });
}

export function isElevenLabsAudio(response: Response) {
  return response.ok && response.headers.get("Content-Type")?.startsWith("audio/") === true;
}

async function canSynthesize(credential: Credential, voiceId: string): Promise<boolean> {
  try {
    const response = await requestElevenLabsAudio(credential.key, voiceId, "Ho!", { timeout: 4000 });
    if (isElevenLabsAudio(response)) {
      await response.body?.cancel().catch(() => {});
      return true;
    }
    const payload: unknown = await response.json().catch(() => null);
    const detail = payload && typeof payload === "object" && "detail" in payload ? payload.detail : undefined;
    const code = detail && typeof detail === "object" && "status" in detail ? detail.status : undefined;
    console.info("ElevenLabs preflight rejected", {
      account: credential.account, status: response.status,
      code: typeof code === "string" && /^[a-z_]{1,64}$/.test(code) ? code : undefined,
    });
    return false;
  } catch (error) {
    console.info("ElevenLabs preflight unavailable", { account: credential.account, timeout: error instanceof Error && error.name === "TimeoutError" });
    return false;
  }
}

function rejectedElevenLabsKey(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const status = "statusCode" in error ? error.statusCode : undefined;
  if (typeof status !== "number" || ![400, 401, 402, 403, 422, 429].includes(status)) return false;
  const body = "body" in error ? JSON.stringify(error.body) ?? "" : "";
  const detail = error.message + " " + body;
  return /elevenlabs|\btts\b/i.test(detail)
    && /quota|paid_plan_required|payment_required|rate.limit|concurrenc|invalid.api.key|unauthori|forbidden|permission|voice.not.found/i.test(detail);
}

export async function startWithElevenLabs<T>(env: ElevenLabsAccounts, voiceId: string, start: (credential: Credential) => Promise<T>): Promise<T> {
  const keys = activeElevenLabsKeys(env);
  const last = keys.at(-1);
  if (!last) throw new Error("ElevenLabs calling is not configured");
  for (const credential of keys.slice(0, -1)) {
    if (!await canSynthesize(credential, voiceId)) continue;
    try {
      return await start(credential);
    } catch (error) {
      // An ambiguous Agora failure may already have created the agent.
      if (!rejectedElevenLabsKey(error)) throw error;
      console.info("Agora rejected ElevenLabs credential", { account: credential.account });
    }
  }
  return start(last);
}
