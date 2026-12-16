# Build a Talking Santa Avatar with Agora Conversational AI and Spatius

**English** · [简体中文](SPATIUS-AVATAR.zh-CN.md)

Call Santa Claus is an open-source Santa video call app. Agora Conversational AI handles the conversation in real time, ElevenLabs generates Santa’s voice, and Spatius AvatarKit renders the character in the browser. [Try the demo](https://callsanta.agora.io/) · [Get the source](https://github.com/zicojiao/call-santa-claus)

## 1. Choose the character, voice, and avatar

Use Node.js 22.12 or a later 22.x release. Set up the local config first.

```sh
git clone https://github.com/zicojiao/call-santa-claus.git
cd call-santa-claus
npm ci
cp .env.example .dev.vars
openssl rand -hex 32
```

1. Open a project with Conversational AI enabled in Agora Console. Put its App ID and App Certificate in `AGORA_APP_ID` and `AGORA_APP_CERTIFICATE`. [Agora project setup](../../README.md#1-set-up-your-accounts)
2. Pick a voice for Santa in ElevenLabs. Put its Voice ID in `SANTA_VOICE_ID` and put your text-to-speech key in `ELEVENLABS_API_KEY`. [ElevenLabs voice library](https://elevenlabs.io/app/voice-library)
3. Pick a face for Santa in the Spatius Studio **Avatar Library** and copy its Avatar ID. Go to **Apps → Developer → API Key** to get the App ID and API key. Fill in `SPATIUS_AVATAR_ID`, `SPATIUS_APP_ID`, and `SPATIUS_API_KEY`. [Avatar Library](https://app.spatius.ai/avatars/library) · [Spatius server setup](https://docs.spatius.ai/agora-convoai/convo-ai-agent)

Put the generated random value in `SESSION_SECRET` and set `SANTA_VIDEO_ENABLED` to `true`. If you set `TTS_PROVIDER`, use `elevenlabs`. Keep the API keys and Agora App Certificate in the server config. [All environment variables](../../README.md#2-run-a-video-call-locally)

Add these two lines to `.dev.vars` to change Santa’s greeting and how he talks.

```dotenv
SANTA_SYSTEM_PROMPT="Play Santa Claus in a friendly Christmas conversation. Give short replies and ask one question at a time."
SANTA_GREETING="Hi! It's Santa. What would you like for Christmas?"
```

`SANTA_GREETING` is what you hear when the call connects. `SANTA_SYSTEM_PROMPT` guides the conversation from there. The code also passes the selected language and the app’s rules for conversations with children. [Character instructions and greeting](../../src/server/character-conversation.ts)

## 2. Connect Santa’s voice to the avatar

In `src/server/avatar.ts`, the adapter takes the Spatius credentials, a dedicated RTC publisher UID, and the rate of the audio it will receive. The App ID and Avatar ID come from `spatiusSanta()`, which also checks that video is enabled.

```ts
return new SpatiusAvatar({
  spatiusApiKey: env.SPATIUS_API_KEY!.trim(),
  spatiusAppId: spatius.appId,
  spatiusAvatarId: spatius.avatarId,
  agoraUid: AVATAR_UID,
  region: "us-west",
  sampleRate: 24000,
});
```

`startAgent()` configures the Agora agent with Santa’s instructions, Deepgram speech recognition, and an OpenAI model. The video path then adds ElevenLabs and Spatius. In this excerpt, `channel` is the call’s channel, `AGENT_UID` identifies the agent, and `uid` identifies the caller.

```ts
const configured = agent
  .withTts(elevenLabsTts(env, "santa"))
  .withAvatar(santaAvatar(env));
const session = configured.createSession({
  channel,
  agentUid: AGENT_UID,
  remoteUids: [uid],
  idleTimeout: 25,
  expiresIn: ExpiresIn.hours(1),
  debug: false,
});
const agentId = await session.start();
```

`elevenLabsTts()` and `santaAvatar()` both use 24 kHz. Once the agent starts, the Worker signs a channel token for the caller. The browser joins with the returned `appId`, `channel`, `uid`, and `token`. It uses `mediaUid` to find the Spatius audio track. The agent uses its own UID for conversation events. The example sets Agora to `Area.US` and Spatius to `us-west` in the server code. [Agent setup](../../src/server/agora.ts) · [Spatius adapter](../../src/server/avatar.ts) · [Voice configuration](../../src/server/tts.ts)

```mermaid
flowchart LR
  A[Caller microphone] -->|Agora RTC| B[Agora Conversational AI]
  B -->|Reply text| C[ElevenLabs voice]
  C -->|24 kHz speech| D[Spatius avatar publisher]
  D -->|RTC audio and motion data| E[Browser playback and AvatarKit]
```

## 3. Put Santa on the video call screen

The browser reads the App ID and Avatar ID from `santaVideo.spatius` in `GET /api/account`. After the caller grants microphone access, `prepareSpatius()` initializes AvatarKit with `DrivingServiceMode.rtc` and loads the model with `AvatarManager.shared.load(avatarId)`. Only then does the browser send `POST /api/call/start`. It reuses the model if both IDs match the session response. [Avatar preparation](../../src/lib/spatius-video.ts) · [Call startup](../../src/components/VoiceCall.tsx)

Use one H.264 Agora RTC client for playback and the microphone. Attach AvatarKit before joining the channel. `prepareSpatius()` returns `attach`, which creates the view inside `surface` and attaches the player. `mic` is the microphone track created earlier, and `session` is the Worker response. The full component also handles RTM messages, cancellation, and playback errors. [Spatius client guide](https://docs.spatius.ai/agora-convoai/client) · [Call implementation](../../src/components/VoiceCall.tsx)

```ts
const rtc = AgoraRTC.createClient({ mode: "rtc", codec: "h264" });
const closeAvatar = await attach(rtc, surface, () => setVideoReady(true));

rtc.on("user-published", async (user, type) => {
  if (type !== "audio" || String(user.uid) !== String(session.mediaUid)) return;
  await rtc.subscribe(user, "audio");
  user.audioTrack?.play();
});

await rtc.join(session.appId, session.channel, session.token, Number(session.uid));
await rtc.publish(mic);
```

Show a still image while the call connects. Switch to the live avatar when `AvatarView.onFirstRendering` fires. On hang-up, call `closeAvatar()` to detach the player and dispose of the view, then leave the RTC channel. [Call implementation](../../src/components/VoiceCall.tsx) · [Avatar host and cleanup](../../src/lib/spatius-video.ts) · [Call screen styles](../../src/call.css)

## 4. Call Santa and check the result

Run `npm run dev` and open `http://127.0.0.1:5178`. Choose **Santa → Video → Start video call** and allow microphone access. After the greeting, tell Santa what you’d like for Christmas. Check that he responds to what you said, his lips move in sync, and you hear a single voice. Hang up, then call again to check that the avatar reappears.

For a production build, run `npm run build` and check that `dist/client/assets/` contains the scalar and SIMD `avatar_core_wasm*.wasm` files. The app’s Vite plugin emits them next to the browser assets. [Vite configuration](../../vite.config.ts)

| What you observe | What to check |
| --- | --- |
| Santa’s video option is missing | Check `SANTA_VIDEO_ENABLED`, all three Spatius values, the ElevenLabs API key and `SANTA_VOICE_ID`. If you set `TTS_PROVIDER`, check that it is `elevenlabs`. |
| Model initialization fails on the deployed app | Check that the requested WASM file loads with `application/wasm` in DevTools. An HTML fallback with status 200 still fails initialization. |
| You hear Santa, but the waiting portrait remains | Check whether the player attached to the same RTC client before join and whether `onFirstRendering` fired. The sample shows a picture warning after 15 seconds from audio subscription and can still reveal a late frame. |
| Santa appears, but the call is silent | Check the remote audio publisher against `mediaUid`, then check browser playback permission and remote track volume. |
| The user hangs up while the avatar is attaching | The component checks for cancellation when attachment resolves and closes the late player. Check that the avatar container is removed and the next call starts normally. |

To test the missing-asset case, disable caching in DevTools and block `*avatar_core_wasm*.wasm`. Start a fresh video call. The avatar should fail to load before the app requests an agent. Remove the block after the test.

Run `npm test -- src/server/avatar.test.ts` to verify video enablement, publisher IDs, and the browser response with mocked provider data. Use a real call to check the rendered reply and lip movement. [Avatar tests](../../src/server/avatar.test.ts)

The full call lifecycle guide covers timers, heartbeats, and cleanup. [Call lifecycle guide](https://recipes.agora.io/recipes/call-santa-claus)
