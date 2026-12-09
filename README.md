# Call Santa Claus

**English** · [简体中文](README.zh-CN.md)

[![Agora Conversational AI](https://img.shields.io/badge/Agora-Conversational%20AI-00B4E5)](https://docs.agora.io/en/ai/build/managed-mode?utm_source=santa-readme)

I made a website where you can call Santa. It uses Agora Conversational AI for real-time calls and Spatius for the video avatar.

[Try the app](https://callsantaclaus.app) · [Explore Agora Recipes](https://recipes.agora.io/recipes/call-santa-claus?utm_source=santa-readme) · [Call lifecycle guide](docs/ai/RECIPE.md)

<table>
  <thead>
    <tr>
      <th width="50%">Hosted site · Video call</th>
      <th width="50%">Open-source example · Voice call</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center"><img src="docs/images/call-santa-claus.png" alt="Live Santa video call on a phone with a timer, mute and hang-up controls" width="300" /></td>
      <td align="center"><img src="docs/images/santa-voice-call.webp" alt="Live Santa voice call with a static portrait, a timer, mute and hang-up controls" width="300" /></td>
    </tr>
  </tbody>
</table>

## 1. Set up your accounts

1. Start at the [Agora website](https://www.agora.io/en/?utm_source=santa-readme), then open [Agora Console](https://console.agora.io/?utm_source=santa-readme). Create or select a project with Conversational AI enabled and go to **Home → Manage credentials**. Copy the **App ID** and **Primary certificate**. The example uses Agora-managed Deepgram and OpenAI, so you can use those models without separate Deepgram or OpenAI API keys. Model availability depends on your Agora project. [Project credentials](https://docs.agora.io/en/introduction/console-setup?utm_source=santa-readme) · [Managed mode](https://docs.agora.io/en/ai/build/managed-mode?utm_source=santa-readme)
2. Create an [ElevenLabs API key](https://elevenlabs.io/app/developers/api-keys) with text-to-speech access and copy the ID of a voice your account can use from the [voice library](https://elevenlabs.io/app/voice-library). Start with Santa's voice. Each additional character needs its own voice setting.

## 2. Run a voice call locally

Use Node.js 22.12 or later in the Node.js 22 series and npm.

```sh
git clone https://github.com/zicojiao/call-santa-claus.git
cd call-santa-claus
npm ci
cp .env.example .dev.vars
openssl rand -hex 32
```

Fill in `.dev.vars` with your provider values. Use the generated random value for `SESSION_SECRET` and keep this file out of Git.

```dotenv
AGORA_APP_ID="your-agora-app-id"
AGORA_APP_CERTIFICATE="your-agora-app-certificate"
SESSION_SECRET="your-generated-random-value"
ELEVENLABS_API_KEY="your-elevenlabs-api-key"
SANTA_VOICE_ID="your-santa-voice-id"
```

```sh
npm run dev
```

Open [http://127.0.0.1:5178](http://127.0.0.1:5178), open **Santa** and click **Start the call**. If video is already enabled, select **Voice** first. Allow microphone access when prompted. Say “I'd like a train for Christmas” and listen for Santa's answer. Speak while Santa is talking to try interruption, then hang up.

To try Mrs. Claus and Comet, set `MRS_VOICE_ID` and `COMET_VOICE_ID` respectively, then restart the dev server.

If you hear silence after connecting, check the Agora project's managed model access, ElevenLabs voice access and credits, and browser playback permissions.

## 3. Add Santa video

After voice works, open [Spatius Studio](https://app.spatius.ai/). Use a project and avatar that you can run with Agora Conversational AI in the US region. Copy the project App ID, Avatar ID and API Key into `.dev.vars`, keep your ElevenLabs settings, then restart the dev server.

```dotenv
SPATIUS_APP_ID="your-spatius-app-id"
SPATIUS_AVATAR_ID="your-spatius-avatar-id"
SPATIUS_API_KEY="your-spatius-api-key"
SANTA_VIDEO_ENABLED="true"
```

Choose **Video** in Santa's call setup and click **Start video call**. Check that the avatar moves and you hear Santa. Agora sends 24 kHz ElevenLabs speech and Spatius avatar data into the RTC channel, and AvatarKit renders the character in the browser. The screenshot shows the hosted site. Your instance renders the avatar configured in `SPATIUS_AVATAR_ID`. [Spatius integration guide](https://docs.spatius.ai/agora-convoai/client)

## Where to change things

- [Agent setup](src/server/agora.ts) wires speech recognition, the language model and voice synthesis together. Change Santa's role in [character-conversation.ts](src/server/character-conversation.ts) or set `SANTA_SYSTEM_PROMPT` and `SANTA_GREETING` on the server.
- [VoiceCall.tsx](src/components/VoiceCall.tsx) handles microphone capture, Agora media playback and transcripts. Transcripts help track conversation turns. The call screen has no subtitles. The optional camera preview in video calls stays on the device.
- [family.ts](src/server/family.ts) uses a Cloudflare Durable Object to track time and end sessions on hang-up or heartbeat expiry. [avatar.ts](src/server/avatar.ts) configures the separate Spatius publisher. [spatius-video.ts](src/lib/spatius-video.ts) attaches AvatarKit to the browser’s Agora client.

For your own deployment, set your origin in [site.json](src/lib/site.json), configure your Cloudflare account and Worker in [wrangler.jsonc](wrangler.jsonc), and use Wrangler secrets for server credentials. See the [configuration guide](docs/configuration.md) for environment variables and migration details.

## Related links

[Agora Website](https://www.agora.io/) · [Spatius Website](https://www.spatius.ai/) · [LINUX DO Community](https://linux.do/)

## License

The code is available under the [MIT License](LICENSE).
