# Render a Spatius avatar in an Agora call

**English** · [简体中文](SPATIUS-AVATAR.zh-CN.md)

In Call Santa Claus, Agora Conversational AI generates Santa’s reply and Spatius supplies the avatar motion. AvatarKit renders that motion on the device. This guide follows the browser from loading the avatar to showing the first frame, including what to check when a call has audio but the picture is still missing. Start with a working call and a Spatius avatar configured for Agora Conversational AI. [Project setup](../../README.md#1-set-up-your-accounts) · [Call lifecycle guide](https://recipes.agora.io/recipes/call-santa-claus)

## Run the sample and find the WASM assets

Use Node.js 22, an Agora Conversational AI project, an Agora-compatible Spatius avatar, and an ElevenLabs voice. Configure the provider values with the project README, then run `npm ci` and `npm run dev`. Open `http://127.0.0.1:5178`, choose Santa’s **Video** mode, allow the microphone, and say a short sentence after the greeting. Watch for the portrait to give way to a moving avatar, then listen for one reply. The sample pins AvatarKit 1.3.14, the RTC adapter 1.1.7, and Agora Web SDK 4.24.3. [Setup commands and environment variables](../../README.md) · [Dependency versions](../../package.json)

AvatarKit resolves its scalar and SIMD WebAssembly binaries relative to its JavaScript. The Vite config excludes AvatarKit from dependency prebundling and emits the SDK binaries into the client `assets/` directory. Run `npm run build` and look for both `avatar_core_wasm*.wasm` variants in `dist/client/assets/`. If the deployed page can load JavaScript but model initialization still fails, check the WASM requests in the browser Network panel. A response containing an HTML fallback will fail even if its HTTP status is 200. [Vite configuration](../../vite.config.ts)

The Worker uses the same `spatiusSanta()` check when it advertises video in the account response and when it accepts a video start. Enable `SANTA_VIDEO_ENABLED`, configure the Spatius credentials and the ElevenLabs key and Santa voice, and leave `TTS_PROVIDER` unset or set it to `elevenlabs`. A missing value removes the video configuration from the account response. An attempted video start still has to pass the server check. [Video configuration](../../src/server/avatar.ts) · [Account and call start](../../src/server/family.ts)

## Prepare and reuse the model

The browser reads the Spatius App ID and Avatar ID from the account response, initializes AvatarKit in RTC mode, and loads the model via `AvatarManager.shared.load`. In this app, preparation runs after microphone access and before `/call/start`. If model loading fails, the browser can report the error before starting an agent session. The Spatius API key stays on the server. [Avatar loader](../../src/lib/spatius-video.ts) · [Server configuration](../../src/server/avatar.ts)

Preparation returns an attach function. Reuse it when the session response has the same App ID and Avatar ID as the prepared model. If either value changed, load the model identified by the session response. Attach `AvatarPlayer` to the same H.264 Agora RTC client the browser will join with. Mark the picture ready from `AvatarView.onFirstRendering`. [Call startup and render callback](../../src/components/VoiceCall.tsx) · [Spatius client setup](https://docs.spatius.ai/agora-convoai/client)

```mermaid
flowchart LR
  A[Load AvatarKit and avatar model] --> B[Start the call]
  B --> C{Prepared model matches session}
  C -->|Yes| D[Attach player]
  C -->|No| E[Load session model]
  E --> D
  D --> F[Join Agora RTC]
  F --> G[First rendered frame]
```

## Keep the waiting portrait in place

Mount AvatarKit into a child host inside the call surface. AvatarKit can set that host to `position: relative` while the application positions the video surface and controls. Give the host the full width and height of the surface. Keep the video layer transparent until the first-render callback sets the ready state. [Avatar host](../../src/lib/spatius-video.ts) · [Layering and framing styles](../../src/call.css)

The example adjusts composition locally. Its scene framing anchors the avatar scale at the top center and uses a smaller scale on short viewports. When adapting it, put a capture of the waiting portrait beside a capture of the first live frame at the same viewport size. Align the face size and eye line, and keep the mute and hang-up controls clear at both sizes.

## Use the app-owned RTC client

The browser creates one H.264 client for the call. The Spatius client docs also show an SDK-owned connection path. When adding an avatar to an existing call, keep the application’s client and use `attach` before joining. In this sample, `prepareSpatius` returns an attach function that creates the host, sets the first-frame callback and returns a cleanup function. [Spatius client setup](https://docs.spatius.ai/agora-convoai/client) · [Browser adapter](../../src/lib/spatius-video.ts)

The following excerpt shows the order inside the call startup. `session` is the server response, `attach` is the function for the selected avatar, and `surface` is the mounted element. The full component also checks for cancellation after awaited operations and handles playback errors.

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

The Spatius publisher carries the audio the browser plays during a video call. The agent UID identifies conversation events. The browser uses the returned `mediaUid` for playback and the configured agent UID for agent messages. The server configures ElevenLabs and Spatius at 24 kHz for this path. [Call startup and teardown](../../src/components/VoiceCall.tsx) · [Session response](../../src/server/agora.ts) · [Avatar adapter](../../src/server/avatar.ts) · [TTS setup](../../src/server/tts.ts)

## Diagnose picture and audio independently

For each test call, measure elapsed time from the call action to model loaded, RTC joined, first rendered frame and first audible reply. The UI can receive picture and sound in either order. [Startup, playback and video timeout](../../src/components/VoiceCall.tsx)

The sample allows 45 seconds from call startup for the connection to become ready. Subscribing to the expected audio clears that startup deadline. If the first frame is still pending, the picture gets a separate 15-second window. A later first frame can still clear the picture warning. The app uses remote volume to detect audible speech separately.

The first-render callback measures startup readiness. To evaluate motion after startup, speak a test sentence and watch the next reply. The example has no ongoing avatar frame-health check.

| What you see | What to inspect |
| --- | --- |
| The model fails to load before a session starts | Verify the Spatius project and avatar IDs from the account response and inspect the SDK initialization and model request. |
| You hear Santa while the waiting portrait stays in place | Confirm the player attached to the joined client and check whether the render callback fired. This example shows a picture-unavailable message if 15 seconds elapse after audio subscription without a frame. |
| The avatar has rendered and the call is silent | Check the remote audio subscription for the returned media UID, browser playback permission and whether the track has nonzero volume. |
| The callback fires but you see an empty surface | Inspect the AvatarKit host dimensions, the ready state and the layer opacity at the current viewport size. |
| The caller hangs up while the player is attaching | Close the player as soon as attachment resolves. The component checks cancellation after the await, and the helper detaches the player, disposes the view and removes the host. |

## Reproduce three failures locally

Use your own test credentials and restore the temporary change after each scenario. Record network status and event timing in DevTools. Keep session token values out of captures.

| Local test | Expected result |
| --- | --- |
| Disable the browser cache, block `*avatar_core_wasm*.wasm` in DevTools, and start a fresh video call. | Avatar preparation fails before `POST /api/call/start`. Inspect the failing asset request and its response content type. |
| Temporarily replace the first-render callback with a no-op in `spatius-video.ts`. | Once remote audio subscribes, the portrait stays visible. The picture warning appears after the video wait window, and the audio can continue in the same call. |
| Add a short delay immediately after `await player.attach(client)` and hang up while that promise is pending. | The app requests `POST /api/call/stop` for the started session. When attachment resolves, the component invokes the returned cleanup and removes the avatar host. A breakpoint on `host.remove()` catches this after the call UI closes. |

## Verify the integration

1. Run `npm test -- src/server/avatar.test.ts` to check video enablement, publisher IDs, SDK serialization and the browser response fields. The provider response in the test is mocked.
2. Run `npm run build` and inspect both WebAssembly files in `dist/client/assets/`.
3. In a credentialed browser, test one cold call, a repeat call, a slow network, microphone denial, and hang-up while attachment is pending. For the slow case, record whether the portrait stays visible, whether the picture warning appears, and whether a late frame clears the warning.
4. Repeat the picture check in portrait and landscape. After hang-up, confirm the avatar host disappears, the microphone indicator clears, and reopening a call creates a fresh player. [Test source](../../src/server/avatar.test.ts)
