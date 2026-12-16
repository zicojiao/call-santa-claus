# Render a Spatius avatar in an Agora call

**English** · [简体中文](SPATIUS-AVATAR.zh-CN.md)

In Call Santa Claus, Agora Conversational AI generates Santa’s reply and Spatius supplies the avatar motion. AvatarKit renders that motion on the device. This guide follows the browser from loading the avatar to showing the first frame, including what to check when a call has audio but the picture is still missing. Start with a working call and a Spatius avatar configured for Agora Conversational AI. [Project setup](../../README.md#1-set-up-your-accounts) · [Call lifecycle guide](https://recipes.agora.io/recipes/call-santa-claus)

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

## Diagnose picture and audio independently

For each test call, measure elapsed time from the call action to model loaded, RTC joined, first rendered frame and first audible reply. The UI can receive picture and sound in either order. [Startup, playback and video timeout](../../src/components/VoiceCall.tsx)

| What you see | What to inspect |
| --- | --- |
| The model fails to load before a session starts | Verify the Spatius project and avatar IDs from the account response and inspect the SDK initialization and model request. |
| You hear Santa while the waiting portrait stays in place | Confirm the player attached to the joined client and check whether the render callback fired. This example shows a picture-unavailable message if 15 seconds elapse after audio subscription without a frame. |
| The avatar has rendered and the call is silent | Check the remote audio subscription for the returned media UID, browser playback permission and whether the track has nonzero volume. |
| The callback fires but you see an empty surface | Inspect the AvatarKit host dimensions, the ready state and the layer opacity at the current viewport size. |
| The caller hangs up while the player is attaching | Close the player as soon as attachment resolves. The component checks cancellation after the await, and the helper detaches the player, disposes the view and removes the host. |

Test a cold load and a repeat call, throttle the network, and close a call during attachment. Check that a delayed frame still reveals the avatar while the call is active and that a closed call clears the host and its render callback. See the [call implementation](../../src/components/VoiceCall.tsx) and the [AvatarKit integration](../../src/lib/spatius-video.ts).
