# Self-hosting Call Santa Claus

**English** · [简体中文](configuration.zh-CN.md)

## Runtime configuration

Copy [the environment template](../.env.example) to .dev.vars for development. Use Cloudflare Worker secrets in production. Leave both sign-in providers unset to let senders create and manage gifts from their original browser. Configuring either provider requires sender sign-in.

| Configuration | Purpose |
| --- | --- |
| SESSION_SECRET | Random secret for signed gift links and browser identity. |
| BETTER_AUTH_SECRET | Separate random secret for account sessions when sign-in is enabled. |
| AGORA_APP_ID, AGORA_APP_CERTIFICATE | Agora Conversational AI project credentials. |
| ELEVENLABS_API_KEY, SANTA_VOICE_ID | Speech synthesis key and accessible voice. Additional keys can use ELEVENLABS_API_KEY_<LABEL> and ELEVENLABS_ACTIVE_ACCOUNTS. |
| SPATIUS_APP_ID, SPATIUS_AVATAR_ID, SPATIUS_API_KEY, SANTA_VIDEO_ENABLED | Select an avatar and enable video. |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | Optional Google sign-in for gift senders. |
| RESEND_API_KEY, EMAIL_FROM | Optional email sign-in and welcome emails. The sender address must be verified. |
| GIFT_GREETING_VOICE | Use recorded to synthesize the greeting when a gift is created. Otherwise the live call can deliver the greeting. |
| GIFT_VIDEO_ORIGIN | Public HTTPS origin for optional provider-side MP4 rendering. The provider needs access to a short-lived audio source on this origin. |
| GIFT_REVIEW_WEBHOOK, FEISHU_ELEVENLABS_WEBHOOK | Optional Feishu integration for gift review and call notifications. Set them only if you operate those workflows. |

## New deployment

1. Set the public origin and contact email in [site.json](../src/lib/site.json). HTTPS is required for remote browser microphone access. Loopback works for local development.
2. Create a D1 database and R2 bucket in your Cloudflare account. Insert the D1 ID and R2 name in [wrangler.jsonc](../wrangler.jsonc). Keep the binding names as supplied.
3. Run `npx wrangler d1 migrations apply DB --remote` and configure secrets with `npx wrangler secret put NAME`. For Google sign-in, authorize `https://your-domain/api/auth/callback/google`.
4. Run `npm run deploy`. The Worker uses Durable Objects for calls, recordings and optional video jobs. Its scheduled handlers clear expired content and deliver queued email.

When upgrading an older deployment, retain its existing Durable Object migration tags and add any new classes under a fresh tag. The supplied configuration's tags describe a fresh install. Application payments are disabled. Review the privacy and terms templates for your deployment before accepting real gifts.
