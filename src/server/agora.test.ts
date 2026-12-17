import { afterEach, expect, it, vi } from "vitest";
import { startAgent, type Secrets } from "./agora";
import { voiceId } from "./tts";

const env = {
  AGORA_APP_ID: "0123456789abcdef0123456789abcdef",
  AGORA_APP_CERTIFICATE: "0123456789abcdef0123456789abcdef",
  ELEVENLABS_API_KEY: "server-key",
  SANTA_VIDEO_ENABLED: "true",
  SANTA_VOICE_ID: "test-santa", MRS_VOICE_ID: "test-mrs", COMET_VOICE_ID: "test-comet",
  SPATIUS_AVATAR_ID: "test-avatar-id",
  SPATIUS_APP_ID: "test-avatar",
  SPATIUS_API_KEY: "test-avatar-key",
} as Secrets;

afterEach(() => vi.unstubAllGlobals());

it.each([
  ["santa", "video"],
  ["mrs-claus", "voice"],
  ["comet", "voice"],
] as const)("sends the configured %s voice and %s avatar setting in the Agora start request", async (character, mode) => {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ agent_id: "test-agent" }));
  vi.stubGlobal("fetch", fetcher);
  const selected = vi.fn();
  await expect(startAgent(env, { character, mode, children: [], language: "en" }, 60, selected))
    .resolves.toMatchObject({ agentId: "test-agent", mode, character });
  expect(selected).toHaveBeenLastCalledWith("agora");
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [input, options] = fetcher.mock.calls[0];
  const request = new Request(input, options);
  expect(request.headers.get("Authorization")).toBeTruthy();
  const { properties } = await request.json() as { properties: Record<string, unknown> };
  expect(properties).toMatchObject({
    interruption: { enable: true, mode: "start_of_speech" },
    agent_rtc_uid: "123456",
    remote_rtc_uids: [expect.any(String)],
    tts: { vendor: "elevenlabs", params: { key: "server-key", voice_id: voiceId(env, character), sample_rate: 24000 } },
  });
  if (mode === "video") expect(properties.avatar).toMatchObject({ vendor: "spatius" });
  else expect(properties.avatar).toBeUndefined();
});

it("预设祝福完整播放且不补答插话，祝福后的对话仍可正常打断", async () => {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ agent_id: "test-agent" }));
  vi.stubGlobal("fetch", fetcher);
  const greeting = "Merry Christmas, Lily!";
  await startAgent(env, { character: "santa", mode: "video", children: [], language: "en", spokenGreeting: greeting }, 60);
  const [url, options] = fetcher.mock.calls[0];
  const { properties } = await new Request(url, options).json() as { properties: { llm: unknown; interruption: unknown } };
  expect(properties.llm).toMatchObject({
    greeting_message: greeting,
    greeting_configs: { interruptable: false, mode: "single_first" },
  });
  expect(properties.interruption).toEqual({ enable: true, mode: "start_of_speech" });
});
