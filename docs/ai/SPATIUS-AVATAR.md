# Build a Talking Santa Avatar with Agora Conversational AI and Spatius

**English** · [简体中文](SPATIUS-AVATAR.zh-CN.md)

Call Santa and ask which reindeer is leading tonight. You’ll hear him answer and see his lips move as he talks. Agora Conversational AI handles the conversation, ElevenLabs gives Santa his voice, and Spatius renders him in the browser. In this guide, you’ll pick the face and voice and write Santa’s opening line. [Try the demo](https://callsanta.agora.io/) · [Get the source](https://github.com/zicojiao/call-santa-claus)

## 1. Choose the character, voice, and avatar

Use Node.js 22.12 or a later 22.x release. Clone the repo, run `npm ci`, and copy `.env.example` to `.dev.vars`.

1. Open a project with Conversational AI enabled in Agora Console. Add its App ID and App Certificate to `.dev.vars`. [Agora project setup](../../README.md#1-set-up-your-accounts)
2. Pick a voice for Santa in ElevenLabs. Put its Voice ID in `SANTA_VOICE_ID` and add your ElevenLabs API key. [ElevenLabs voice library](https://elevenlabs.io/app/voice-library)
3. Pick a face for Santa in the Spatius Studio **Avatar Library** and copy its Avatar ID. Go to **Apps → Developer → API Key** to get the App ID and API key. Fill in `SPATIUS_AVATAR_ID`, `SPATIUS_APP_ID`, and `SPATIUS_API_KEY`. [Avatar Library](https://app.spatius.ai/avatars/library) · [Spatius server setup](https://docs.spatius.ai/agora-convoai/convo-ai-agent)

Fill in `SESSION_SECRET` and set `SANTA_VIDEO_ENABLED` to `true`. If you set `TTS_PROVIDER`, use `elevenlabs`. Keep the API keys and Agora App Certificate in the server config. [All environment variables](../../README.md#2-run-a-video-call-locally)

Add these two lines to `.dev.vars` to change Santa’s greeting and how he talks.

```dotenv
SANTA_SYSTEM_PROMPT="Play Santa Claus in a friendly Christmas conversation. Give short replies and ask one question at a time."
SANTA_GREETING="Ho ho ho! It’s Santa. Want to ask me about the reindeer?"
```

`SANTA_GREETING` is what you hear when the call connects. `SANTA_SYSTEM_PROMPT` guides the conversation from there. The code also passes the selected language and the app’s rules for conversations with children. [Character instructions and greeting](../../src/server/character-conversation.ts)

## 2. Connect Santa’s voice to the avatar

The Worker configures an Agora agent to listen and reply. For Santa’s video call, these two lines give the agent a voice and an avatar.

```ts
const configured = agent
  .withTts(elevenLabsTts(env, "santa"))
  .withAvatar(santaAvatar(env));
```

ElevenLabs generates 24 kHz audio, and Spatius expects the same sample rate. The browser plays audio from the Spatius publisher identified by `mediaUid`. The agent uses a separate UID for conversation events. The example sets Agora to `Area.US` and Spatius to `us-west` in the server code. [Agent setup](../../src/server/agora.ts) · [Spatius adapter](../../src/server/avatar.ts) · [Voice configuration](../../src/server/tts.ts)

```mermaid
flowchart LR
  A[Caller microphone] -->|Agora RTC| B[Agora Conversational AI]
  B -->|Reply text| C[ElevenLabs voice]
  C -->|24 kHz speech| D[Spatius avatar publisher]
  D -->|RTC audio and motion data| E[Browser playback and AvatarKit]
```

## 3. Put Santa on the video call screen

Once you allow microphone access, the browser loads the avatar. It then asks the Worker to start the agent. If the session returns the same Spatius App ID and Avatar ID, the browser reuses the model it just loaded. [Avatar preparation](../../src/lib/spatius-video.ts) · [Call startup](../../src/components/VoiceCall.tsx)

The call creates one H.264 Agora RTC client. Attach the prepared avatar to that client before joining the channel, then play audio from the publisher the Worker selected. In this excerpt, `attach` is returned by the avatar loader, `surface` is the mounted element, and `session` is the Worker response. The linked component handles cancellation and playback errors. [Spatius client guide](https://docs.spatius.ai/agora-convoai/client) · [Call implementation](../../src/components/VoiceCall.tsx)

```ts
const rtc = AgoraRTC.createClient({ mode: "rtc", codec: "h264" });
const closeAvatar = await attach(rtc, surface, () => setVideoReady(true));

rtc.on("user-published", async (user, type) => {
  if (type !== "audio" || String(user.uid) !== String(session.mediaUid)) return;
  await rtc.subscribe(user, "audio");
  user.audioTrack?.play();
});

await rtc.join(session.appId, session.channel, session.token, Number(session.uid));
```

The app publishes the microphone track so Santa can hear you. While the call connects, show a still image of Santa. Switch to live video when `AvatarView.onFirstRendering` fires. Give AvatarKit its own element so it can position the avatar without moving the mute and hang-up buttons. If you change the avatar, compare the still image and the live view on your phone and line up the eyes. On hang-up, the app detaches the player, disposes the view, and leaves the RTC channel. [Call implementation](../../src/components/VoiceCall.tsx) · [Avatar host and cleanup](../../src/lib/spatius-video.ts) · [Call screen styles](../../src/call.css)

## 4. Call Santa and check the result

Run `npm run dev` and open `http://127.0.0.1:5178`. Choose **Santa → Video → Start video call** and allow microphone access. After Santa says hello, ask “Which reindeer is leading tonight?” Listen for a single voice and watch his lips as he answers. Hang up, then call again to check that the avatar reappears.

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

Change the greeting, voice, or avatar and call again to see the difference. For a closer look at how the app starts, manages, and ends a call, see the full guide. [Call lifecycle guide](https://recipes.agora.io/recipes/call-santa-claus)
