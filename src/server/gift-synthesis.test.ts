import { afterEach, expect, it, vi } from "vitest";
import { greetingSynthesizer } from "./gift";

const env = {
  SANTA_VOICE_ID: "test-voice",
  ELEVENLABS_ACTIVE_ACCOUNTS: "B05,agora",
  ELEVENLABS_API_KEY_B05: "primary",
  ELEVENLABS_API_KEY: "company",
};
const recording = () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/mpeg" } });

afterEach(() => vi.unstubAllGlobals());

it.each([["es", "eleven_flash_v2_5"], ["bn", "eleven_v3"]])("records a %s gift with the right model and B05 first", async (language, model) => {
  const request = vi.fn<typeof fetch>().mockImplementation(async () => recording());
  vi.stubGlobal("fetch", request);
  const audio = await greetingSynthesizer(env, language, "A gift");
  expect(audio).not.toBeNull();
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "https://api.elevenlabs.io/v1/text-to-speech/" + env.SANTA_VOICE_ID,
    expect.objectContaining({
      method: "POST", redirect: "manual",
      body: JSON.stringify({ model_id: model, text: "A gift", language_code: language }),
      headers: expect.objectContaining({ "xi-api-key": "primary" }),
    }),
  );
});

it("tries the company's ElevenLabs key after the primary cannot provide an audio file", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 402 }))
    .mockImplementationOnce(async () => recording());
  vi.stubGlobal("fetch", request);
  expect(await greetingSynthesizer(env, "en", "A gift")).not.toBeNull();
  expect(request.mock.calls.map(([, options]) => new Headers(options?.headers).get("xi-api-key"))).toEqual(["primary", "company"]);
});

it("returns no recording when the accounts fail or are missing", async () => {
  const request = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ detail: "unavailable" }, { status: 503 }));
  vi.stubGlobal("fetch", request);
  expect(await greetingSynthesizer({}, "en", "A gift")).toBeNull();
  expect(request).not.toHaveBeenCalled();
  expect(await greetingSynthesizer(env, "en", "A gift")).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});
