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
import { modelChoice, agentSettings, type AgentSettings } from "./agent-settings";
import type { ConversationSettings } from "./character-conversation";
import { characterConversation } from "./character-conversation";
import { characterTts, elevenLabsTts, type TtsSecrets } from "./tts";
import { AGENT_UID, AVATAR_UID, callerUid, santaAvatar, spatiusSanta, type AvatarSecrets } from "./avatar";
export interface Secrets extends TtsSecrets, ConversationSettings, AgentSettings, Omit<AvatarSecrets, "TTS_PROVIDER"> {
  AGORA_APP_ID: string;
  AGORA_APP_CERTIFICATE: string;
  SESSION_SECRET: string;
  FAMILIES: DurableObjectNamespace;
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
): Promise<CallSession> {
  const id = crypto.randomUUID(),
    channel = `santa-${id}`,
    uid = callerUid(crypto.getRandomValues(new Uint32Array(1))[0]);
  const { greeting, instructions } = characterConversation(input, env);
  const settings = agentSettings(env);
  const agent = new Agent({
    client: agora(env),
    instructions,
    greeting,
    failureMessage: "One little moment, please.",
    ...settings.history,
    ...settings.turns,
    advancedFeatures: { enable_rtm: true },
    parameters: {
      audio_scenario: "chorus",
      data_channel: "rtm",
      enable_error_message: true,
    },
  })
    .withStt(
      new DeepgramSTT({
        model: modelChoice(env.STT_MODEL, ["nova-2", "nova-3"] as const, "nova-3"),
        language: input.language === "zh" ? "zh-CN" : input.language,
      }),
    )
    .withLlm(
      new OpenAI({
        model: modelChoice(env.LLM_MODEL, ["gpt-4o-mini", "gpt-4.1-mini", "gpt-5-nano", "gpt-5-mini"] as const, "gpt-4o-mini"),
        greetingMessage: greeting,
        failureMessage: "One little moment, please.",
        ...settings.history,
        params: settings.llmParams,
      }),
    );
  const spatius = input.mode === "video" ? spatiusSanta(env) : undefined;
  const configured = input.mode === "video"
    ? agent.withTts(elevenLabsTts(env, input.character)).withAvatar(santaAvatar(env))
    : agent.withTts(characterTts(env, input.character));
  const session = configured.createSession({
    channel,
    agentUid: AGENT_UID,
    remoteUids: [uid],
    idleTimeout: 25,
    expiresIn: ExpiresIn.hours(1),
    debug: false,
  });
  const agentId = await session.start();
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
