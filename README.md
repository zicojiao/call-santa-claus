# Call Santa Claus

**English** · [简体中文](README.zh-CN.md)

[![Agora Conversational AI](https://img.shields.io/badge/Agora-Conversational%20AI-00B4E5)](https://docs.agora.io/en/ai/build/managed-mode?utm_source=santa-readme)

Send a personalized Santa video call. Create a gift link directly when sign-in providers are unset. The recipient can answer without an account and revisit the blessing afterward. Agora Conversational AI handles the conversation, ElevenLabs provides the voice, and Spatius renders Santa.

[Try the hosted app](https://callsanta.agora.io/) · [Explore Agora Recipes](https://recipes.agora.io/recipes/call-santa-claus?utm_source=santa-readme) · [Call lifecycle guide](docs/ai/RECIPE.md)

<p align="center"><img src="docs/images/call-santa-claus.png" alt="Spatius Santa in a live video call" width="300" /></p>

## 1. Set up your accounts

- In [Agora Console](https://console.agora.io/), create a Conversational AI project and copy its App ID and primary App Certificate. This sample uses Agora-managed speech recognition and language models.
- Get an [ElevenLabs text-to-speech key](https://elevenlabs.io/app/developers/api-keys) and the ID of a voice available to your account.
- In [Spatius Studio](https://docs.spatius.ai/agora-convoai/convo-ai-agent), copy the avatar ID from Avatar Library and the App ID and API key from your application.
- Google OAuth and Resend email links are optional. Configuring either enables sender sign-in. Add `http://127.0.0.1:5178/api/auth/callback/google` to the Google OAuth client's authorized redirect URIs. For Resend, set `EMAIL_FROM` to an address on a domain verified in your account.

## 2. Run a video call locally

Use Node.js 22.12 or later in the Node.js 22 series.

```sh
git clone https://github.com/zicojiao/call-santa-claus.git
cd call-santa-claus
npm ci
cp .env.example .dev.vars
openssl rand -hex 32
npm run db:local
npm run dev
```

Fill the values in `.dev.vars` before starting the server. Use the random value for `SESSION_SECRET`. If you enable sign-in, generate a separate `BETTER_AUTH_SECRET`. Local Wrangler creates the D1, R2 and Durable Object state.

Open [the local app](http://127.0.0.1:5178/), complete the gift form, create a gift, and open its link in a second browser context to try the recipient flow. Allow microphone access to answer. Hang up to see the blessing card. With providers unset, the sender's gift history and allowance belong to the original browser via a signed cookie.

## Deploy

Set your public origin and contact address in `src/lib/site.json`. In `wrangler.jsonc`, set your Worker name and replace the D1 placeholder with your database ID. Create the R2 bucket named in the configuration. Apply the database migrations, set the provider and auth credentials as Worker secrets, and run `npm run deploy`. Add the deployed callback URL to your OAuth client if you use Google sign-in. See the [deployment and upgrade guide](docs/configuration.md).

## Related links

[Agora Website](https://www.agora.io/) · [Spatius Website](https://www.spatius.ai/) · [LINUX DO Community](https://linux.do/)

## License

The code is available under the [MIT License](LICENSE). See [asset provenance](docs/assets.md) for artwork, fonts and trademarks.
