import { describe, expect, it } from "vitest";
import { elevenLabsTts } from "./tts";

describe("character TTS integration", () => {
  it.each([
    ["santa", "test-voice"],
    ["mrs-claus", "test-voice"],
    ["comet", "test-voice"],
  ] as const)("serializes the approved %s voice for Agora", (character, voiceId) => {
    const config = elevenLabsTts("test-server-key", character, { SANTA_VOICE_ID: voiceId, MRS_VOICE_ID: voiceId, COMET_VOICE_ID: voiceId }).toConfig();
    expect(config).toEqual({ vendor: "elevenlabs", params: {
      key: "test-server-key", model_id: "eleven_flash_v2_5", voice_id: voiceId,
      base_url: "wss://api.elevenlabs.io/v1", sample_rate: 24000,
    } });
  });
});
