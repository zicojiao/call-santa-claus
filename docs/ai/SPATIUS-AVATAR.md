# Build a Talking Santa Avatar with Agora Conversational AI and Spatius

**English** · [简体中文](SPATIUS-AVATAR.zh-CN.md)

Open a video call and ask Santa about his reindeer. He listens through the microphone and answers in character while his face moves with the reply. This recipe uses Agora Conversational AI for the conversation, ElevenLabs for Santa’s voice, and Spatius AvatarKit to render the character in the browser. You can give Santa a new greeting, choose your own voice and avatar, and test the result in the open-source Web app. [Try the hosted demo](https://callsanta.agora.io/) · [Get the source](https://github.com/zicojiao/call-santa-claus)

## 1. Choose the character, voice, and avatar

| What you’re building | Where to configure it |
| --- | --- |
| **What Santa says** | Enable Conversational AI on an Agora project. The Worker sends the character instructions and greeting to the agent, using Agora-managed speech recognition and a language model. |
| **How Santa sounds** | Choose an ElevenLabs voice you can use and put its ID in `SANTA_VOICE_ID`. |
| **What Santa looks like** | Select an avatar in Spatius Studio that is available for Agora Conversational AI in the US region. Use its project App ID, Avatar ID and API key. The hosted demo shows the project’s Santa. Your instance renders the avatar selected by your ID. |

Use Node.js 22.12 or later in the Node.js 22 series. Clone the repo, install the dependencies, and copy `.env.example` to `.dev.vars`. Fill in the Agora credentials and `SESSION_SECRET` along with your ElevenLabs and Spatius settings. Set `SANTA_VIDEO_ENABLED="true"` and leave `TTS_PROVIDER` unset or set it to `elevenlabs`. Keep API keys and the Agora App Certificate on the Worker. [Full setup and environment variables](../../README.md#1-set-up-your-accounts) · [Spatius Studio](https://app.spatius.ai/)

For a first call, try these server-side overrides in `.dev.vars`:

```dotenv
SANTA_SYSTEM_PROMPT="Play Santa Claus in a friendly Christmas conversation. Give short replies and ask one question at a time."
SANTA_GREETING="Ho ho ho! It’s Santa. Want to ask me about the reindeer?"
```

The character helper combines your prompt with the selected language and the app’s child-appropriate conversation rules. The greeting starts the call. The prompt guides the replies that follow. [Character instructions and greeting](../../src/server/character-conversation.ts)

## 2. Connect Santa’s voice to the avatar

The Worker creates the Agora agent with the greeting, instructions, speech recognition, and language model. For a Santa video call, it adds the ElevenLabs voice and a `SpatiusAvatar` adapter:

```ts
const configured = agent
  .withTts(elevenLabsTts(env, "santa"))
  .withAvatar(santaAvatar(env));
```

The example configures both sides for 24 kHz. The agent has a UID for conversation events. The Spatius publisher has a separate UID for the audio the caller hears. The Worker returns that publisher as `mediaUid` and includes the Spatius App ID and Avatar ID for the browser to load. [Agent setup](../../src/server/agora.ts) · [Spatius adapter](../../src/server/avatar.ts) · [Voice configuration](../../src/server/tts.ts)

```mermaid
flowchart LR
  A[Caller microphone] -->|Agora RTC| B[Agora Conversational AI]
  B -->|Reply text| C[ElevenLabs voice]
  C -->|24 kHz speech| D[Spatius avatar publisher]
  D -->|Agora RTC| E[Browser audio and AvatarKit render]
```

## 3. Put Santa on the video call screen

After the user grants microphone access, the browser initializes AvatarKit in RTC mode and loads the selected avatar model. It does this before starting the agent, so a failed model load can stop setup early. The browser reuses the prepared model when both avatar IDs match the session response. [Avatar preparation](../../src/lib/spatius-video.ts) · [Call startup](../../src/components/VoiceCall.tsx)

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

Keep Santa’s waiting portrait visible until `AvatarView.onFirstRendering` fires. AvatarKit uses a child element so the app can place mute and hang-up controls above the picture. When you swap avatars, compare the portrait and live view at the same mobile viewport size and align the face and eye line. On hang-up, the app detaches the avatar player, disposes the view and leaves the RTC channel. [Avatar host and cleanup](../../src/lib/spatius-video.ts) · [Call screen styles](../../src/call.css)

## 4. Call Santa and check the result

Run `npm run dev`, open `http://127.0.0.1:5178`, choose **Santa → Video**, and grant microphone access. Listen for the greeting, then ask “Which reindeer is leading tonight?” Check that you hear one reply and see Santa move while speaking. Hang up and call again to check that the new call starts with a fresh player.

For a production build, run `npm run build` and check that `dist/client/assets/` contains the scalar and SIMD `avatar_core_wasm*.wasm` files. The app’s Vite plugin emits them next to the browser assets. [Vite configuration](../../vite.config.ts)

| What you observe | What to check |
| --- | --- |
| Video is unavailable before the call starts | Check `SANTA_VIDEO_ENABLED`, the Spatius and ElevenLabs configuration, and that the avatar is available for your Agora setup. |
| Model initialization fails on the deployed app | Check that the requested WASM file loads with `application/wasm` in DevTools. An HTML fallback with status 200 still fails initialization. |
| You hear Santa, but the waiting portrait remains | Check whether the player attached to the same RTC client before join and whether `onFirstRendering` fired. The sample shows a picture warning after 15 seconds from audio subscription and can still reveal a late frame. |
| Santa appears, but the call is silent | Check the remote audio publisher against `mediaUid`, then check browser playback permission and remote track volume. |
| The user hangs up while the avatar is attaching | The component checks for cancellation when attachment resolves and closes the late player. Check that the avatar container is removed and the next call starts normally. |

Use your own test credentials to reproduce two cases. Disable cache in DevTools and block `*avatar_core_wasm*.wasm` to check whether model loading fails before the call start request. Restore the asset request, then temporarily make the first-render callback skip the UI update. The same call can still play a reply while the waiting portrait stays visible. Restore the test change after each run.

Run `npm test -- src/server/avatar.test.ts` to verify video enablement, publisher IDs, and the browser response with mocked provider data. Use a real call to check the rendered reply and lip movement. [Avatar tests](../../src/server/avatar.test.ts)

To make a different version of Santa, change the greeting and role first, then choose a voice and avatar that suit that character. Run the same one-question call after each change so you can tell which setting affected the result. [Full call lifecycle guide](https://recipes.agora.io/recipes/call-santa-claus)
