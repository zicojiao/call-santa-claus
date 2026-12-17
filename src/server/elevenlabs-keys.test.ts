import { afterEach, expect, it, vi } from "vitest";
import { activeElevenLabsKeys, startWithElevenLabs } from "./elevenlabs-keys";

const env = { ELEVENLABS_API_KEY: "company", ELEVENLABS_API_KEY_B05: "personal" };
const pool = { ...env, ELEVENLABS_ACTIVE_ACCOUNTS: "B05,agora" };
const voiceId = "test-voice";
const audio = () => new Response("audio", { headers: { "Content-Type": "audio/mpeg" } });
const accountStarter = () => vi.fn(async ({ account }: { account: string }) => account);

afterEach(() => vi.unstubAllGlobals());

it("keeps inactive credentials out of calls and de-duplicates active keys", () => {
  expect(activeElevenLabsKeys(env).map(x => x.key)).toEqual(["company"]);
  expect(activeElevenLabsKeys({ ...env, ELEVENLABS_ACTIVE_ACCOUNTS: " B05,missing,b05,agora " }).map(x => x.key)).toEqual(["personal", "company"]);
});

it("uses B05 for successive calls while it can synthesize the configured voice", async () => {
  const probe = vi.fn(async () => audio());
  vi.stubGlobal("fetch", probe);
  const start = accountStarter();
  expect(await startWithElevenLabs(pool, voiceId, start)).toBe("B05");
  expect(await startWithElevenLabs(pool, voiceId, start)).toBe("B05");
  expect(probe).toHaveBeenCalledTimes(2);
  expect(probe).toHaveBeenCalledWith(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, expect.objectContaining({
    method: "POST",
    redirect: "manual",
    headers: expect.objectContaining({ "xi-api-key": "personal" }),
  }));
  expect(start.mock.calls.map(([credential]) => credential.account)).toEqual(["B05", "B05"]);
});

it.each([302, 401, 402, 429, 503])("uses Agora when B05 synthesis returns %s", async status => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status })));
  const start = accountStarter();
  expect(await startWithElevenLabs(pool, voiceId, start)).toBe("agora");
  expect(start).toHaveBeenCalledExactlyOnceWith({ account: "agora", key: "company" });
});

it("probes B05 on the next call after a timeout", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("timeout")).mockImplementation(async () => audio()));
  const start = accountStarter();
  expect(await startWithElevenLabs(pool, voiceId, start)).toBe("agora");
  expect(await startWithElevenLabs(pool, voiceId, start)).toBe("B05");
});

it("tries Agora if agent startup explicitly rejected B05, but does not repeat ambiguous starts", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => audio()));
  const rejected = Object.assign(new Error("join failed"), { statusCode: 400, body: { detail: "ElevenLabs quota_exceeded" } });
  const ambiguous = new Error("join timed out");
  const start = vi.fn().mockRejectedValueOnce(rejected).mockResolvedValueOnce("fallback-agent").mockRejectedValueOnce(ambiguous);
  expect(await startWithElevenLabs(pool, voiceId, start)).toBe("fallback-agent");
  await expect(startWithElevenLabs(pool, voiceId, start)).rejects.toBe(ambiguous);
  expect(start.mock.calls.map(([credential]) => credential.account)).toEqual(["B05", "agora", "B05"]);
});

it("uses the configured fallback directly when the primary key is missing", async () => {
  const probe = vi.fn();
  vi.stubGlobal("fetch", probe);
  const start = accountStarter();
  expect(await startWithElevenLabs({ ...pool, ELEVENLABS_API_KEY_B05: undefined }, voiceId, start)).toBe("agora");
  expect(probe).not.toHaveBeenCalled();
});
