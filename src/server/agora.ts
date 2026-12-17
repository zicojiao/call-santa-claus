import {
  AgoraClient,
  Agent,
  Area,
  DeepgramSTT,
  OpenAI,
  ExpiresIn,
} from "agora-agents";
import { RtcTokenBuilder, RtcRole } from "agora-token";
import type { CallInput, CallSession } from "../lib/model";
import { characterConversation } from "./character-conversation";
import { failureMessage } from "./greetings";
import { startWithElevenLabs } from "./elevenlabs-keys";
import { elevenLabsTts, voiceId } from "./tts";
import { AGENT_UID, AVATAR_UID, callerUid, santaAvatar, spatiusSanta, type AvatarSecrets } from "./avatar";
export interface Secrets extends AvatarSecrets {
  FEISHU_ELEVENLABS_WEBHOOK?: string;
  DB: D1Database;
  AGORA_APP_ID: string;
  AGORA_APP_CERTIFICATE: string;
  SESSION_SECRET: string;
  FAMILIES: DurableObjectNamespace;
  METRICS: DurableObjectNamespace;
}
export function agora(env: Secrets) {
  if (!env.AGORA_APP_ID || !env.AGORA_APP_CERTIFICATE)
    throw new Error("Calling is not configured yet.");
  return new AgoraClient({
    area: Area.US,
    appId: env.AGORA_APP_ID,
    appCertificate: env.AGORA_APP_CERTIFICATE,
  });
}
export async function startAgent(
  env: Secrets,
  input: CallInput,
  maxSeconds: number,
  onElevenLabsAccount: (account: string) => void = () => {},
): Promise<CallSession> {
  const id = crypto.randomUUID(),
    channel = `santa-${id}`,
    uid = callerUid(crypto.getRandomValues(new Uint32Array(1))[0]);
  const { greeting, instructions } = characterConversation(input);
  const agent = new Agent({
    client: agora(env),
    instructions,
    greeting,
    failureMessage: failureMessage(input.language),
    maxHistory: 20,
    interruption: { enable: true, mode: "start_of_speech" },
    turnDetection: {
      config: {
        speech_threshold: 0.5,
        start_of_speech: {
          mode: "vad",
          vad_config: { interrupt_duration_ms: 220, prefix_padding_ms: 300 },
        },
        end_of_speech: {
          mode: "vad",
          vad_config: { silence_duration_ms: 1100 },
        },
      },
    },
    advancedFeatures: { enable_rtm: true },
    parameters: {
      audio_scenario: "chorus",
      data_channel: "rtm",
      enable_error_message: true,
    },
  })
    .withStt(
      new DeepgramSTT({
        model: "nova-3",
        language: input.gift?.lang === "bn" ? "en" : input.gift?.lang ?? input.language,
      }),
    )
    .withLlm(
      new OpenAI({
        model: "gpt-4o-mini",
        greetingMessage: greeting,
        // 礼物祝福完整播完后才开始答话，期间的插话不会触发补答。
        greetingConfigs: input.spokenGreeting ? {
          interruptable: false,
          mode: "single_first",
        } : undefined,
        failureMessage: failureMessage(input.language),
        maxHistory: 20,
        params: { max_tokens: 200, temperature: 0.75 },
      }),
    );
  const spatius = input.mode === "video" ? spatiusSanta(env) : undefined;
  onElevenLabsAccount("未分配");
  const agentId = await startWithElevenLabs(env, voiceId(env, input.character), credential => {
    onElevenLabsAccount(credential.account);
    const voiced = agent.withTts(elevenLabsTts(credential.key, input.character, env));
    const configured = input.mode === "video" ? voiced.withAvatar(santaAvatar(env)) : voiced;
    return configured.createSession({
      channel,
      agentUid: AGENT_UID,
      remoteUids: [uid],
      idleTimeout: 25,
      expiresIn: ExpiresIn.hours(1),
      debug: false,
    }).start();
  });
  try {
    const token = RtcTokenBuilder.buildTokenWithRtm(
      env.AGORA_APP_ID,
      env.AGORA_APP_CERTIFICATE,
      channel,
      uid,
      RtcRole.PUBLISHER,
      900,
      900,
    );
    return {
      id,
      appId: env.AGORA_APP_ID,
      channel,
      uid,
      token,
      agentId,
      maxSeconds,
      character: input.character,
      mode: input.mode ?? "voice",
      mediaUid: input.mode === "video" ? AVATAR_UID : AGENT_UID,
      ...(spatius ? { spatius } : {}),
    };
  } catch (e) {
    await agora(env)
      .stopAgent(agentId)
      .catch(() => {});
    throw e;
  }
}
export async function stopAgent(env: Secrets, id: string) {
  try {
    await agora(env).stopAgent(id);
  } catch (e) {
    const x = e as { statusCode?: number; message?: string };
    if (
      x.statusCode !== 404 &&
      !x.message?.includes("already in the process of shutting down")
    )
      throw e;
  }
}
