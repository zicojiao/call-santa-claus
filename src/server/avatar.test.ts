import { describe, expect, it, vi } from "vitest";
import { Agent, AgoraClient, Area, ElevenLabsTTS } from "agora-agents";
import { startAgent, type Secrets } from "./agora";
import { AGENT_UID, AVATAR_UID, callerUid, santaAvatar, spatiusSanta } from "./avatar";

const configured = { SANTA_VIDEO_ENABLED: "true", SPATIUS_API_KEY: "test-avatar-key", SPATIUS_APP_ID: "test-spatius-app", SPATIUS_AVATAR_ID: "test-santa-id", SANTA_VOICE_ID: "test-voice-id", ELEVENLABS_API_KEY: "test-voice-key" };
describe("Santa video configuration", () => {
  it("requires explicit enablement and both providers before advertising video", () => {
    expect(spatiusSanta(configured)).toEqual({ appId: "test-spatius-app", avatarId: "test-santa-id" });
    for (const key of Object.keys(configured)) expect(spatiusSanta({ ...configured, [key]: "" })).toBeUndefined();
    expect(spatiusSanta({ ...configured, TTS_PROVIDER: "minimax" })).toBeUndefined();
    expect(() => santaAvatar({})).toThrow();
  });
  it("never assigns the caller a reserved media or control identity", () => {
    for (const n of [0, 123456, 123457, 999999, 2 ** 32 - 1]) {
      expect([AGENT_UID, AVATAR_UID]).not.toContain(callerUid(n));
      expect(Number(callerUid(n))).toBeGreaterThanOrEqual(1_000_000);
    }
  });
  it("serializes the installed SDK avatar API with 24 kHz TTS and separate media UID", () => {
    const agent = new Agent({ client: new AgoraClient({ area: Area.US, appId: "test", appCertificate: "test" }) })
      .withTts(new ElevenLabsTTS({ key: "test", modelId: "eleven_flash_v2_5", voiceId: "test", baseUrl: "wss://api.elevenlabs.io/v1", sampleRate: 24000 }))
      .withAvatar(santaAvatar(configured));
    const properties = agent.toProperties({ channel: "test", agentUid: AGENT_UID, remoteUids: ["2000000"], token: "test", allowMissingVendorCategories: new Set(["asr", "llm"]) });
    expect(properties.avatar).toMatchObject({ vendor: "spatius", params: { spatius_app_id: "test-spatius-app", spatius_avatar_id: "test-santa-id", agora_uid: AVATAR_UID, region: "us-west" } });
    expect(JSON.stringify(properties)).toContain('24000');
  });
});


it("starts a Spatius call and returns browser-safe avatar configuration", async () => {
  const mockFetch = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ agent_id: "test-agent" }));
  vi.stubGlobal("fetch", mockFetch);
  try {
    const env = {
      ...configured,
      AGORA_APP_ID: "0123456789abcdef0123456789abcdef",
      AGORA_APP_CERTIFICATE: "0123456789abcdef0123456789abcdef",
      SESSION_SECRET: "test-session-secret",
    } as Secrets;
    const session = await startAgent(env, { character: "santa", mode: "video", children: [], language: "en" }, 60);
    expect(session).toMatchObject({ agentId: "test-agent", mediaUid: AVATAR_UID, spatius: { appId: "test-spatius-app", avatarId: "test-santa-id" } });
    expect(JSON.stringify(session)).not.toContain(configured.SPATIUS_API_KEY);
    expect(JSON.stringify(session)).not.toContain(configured.ELEVENLABS_API_KEY);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [input, init] = mockFetch.mock.calls[0];
    const request = new Request(input, init);
    const { properties } = await request.json() as { properties: unknown };
    expect(properties).toMatchObject({ avatar: { vendor: "spatius" }, tts: { vendor: "elevenlabs", params: { sample_rate: 24000 } } });
  } finally {
    vi.unstubAllGlobals();
  }
});
