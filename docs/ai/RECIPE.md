# Build a Santa gift call with Agora Conversational AI and Spatius

**English** · [简体中文](RECIPE.zh-CN.md)

Follow the [account setup and local run guide](../../README.md) to start the app. A sender submits the gift form, then opens the returned link in a separate browser context to test the recipient flow.

## Gift creation and answering

[GiftForm](../../src/components/GiftForm.tsx) sends the gift to [the Worker](../../src/server/api.ts). A signed browser cookie identifies senders in the default setup. [Better Auth](../../src/server/auth.ts) handles accounts when a sign-in provider is configured. D1 stores gift data, expiry, quota and call status. [Gift links](../../src/server/gift-links.ts) resolve the short code without requiring the recipient to sign in.

The recipient presses Answer to start microphone capture and request a call. The server verifies the gift, reserves its available time, and asks [Family](../../src/server/family.ts) to start the session. [Agora integration](../../src/server/agora.ts) creates the Conversational AI agent and issues a scoped RTC/RTM token. Spatius publishes motion data and synthesized speech. [AvatarKit](../../src/lib/spatius-video.ts) renders the avatar in the browser.

[VoiceCall](../../src/components/VoiceCall.tsx) handles media and heartbeats. A hangup or Durable Object timeout stops the agent and settles the gift's used time. The recipient can revisit the blessing page and replay an available greeting or share the public blessing.

## Verify your instance

Check that the gift opens in a signed-out browser, that Answer shows a moving avatar and audible speech, and that hangup returns to the blessing. Reopen the same link to check the recorded call state. Test microphone rejection and a blocked or unavailable provider before deploying to your own domain.

[Agora managed mode](https://docs.agora.io/en/ai/build/managed-mode) · [Spatius integration](https://docs.spatius.ai/agora-convoai/client)
