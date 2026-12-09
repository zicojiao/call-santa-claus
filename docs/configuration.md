# Example configuration and public scope

**English** · [简体中文](configuration.zh-CN.md)

This repository provides reusable Agora Conversational AI / Spatius integration, UI, session cleanup and basic safety boundaries. Default prompts are minimal teaching examples, without production-tuned dialogue scripts, voice selections or model parameters.

Read configuration from untracked `.dev.vars`, and use Cloudflare secrets when deploying. Keep your own prompts and credentials out of Git. Only set variables the code actually reads.

| Variable | Purpose |
|---|---|
| `SANTA_SYSTEM_PROMPT`, `MRS_SYSTEM_PROMPT`, `COMET_SYSTEM_PROMPT` | Optional server-only role instructions; blank uses the minimal example. |
| `SANTA_GREETING`, `MRS_GREETING`, `COMET_GREETING` | Optional opening line, configured separately from user context. |
| `SANTA_VOICE_ID`, `MRS_VOICE_ID`, `COMET_VOICE_ID` | Required for each character you call; use IDs accessible to your provider account. |
| `TTS_PROVIDER`, `TTS_MODEL` | ElevenLabs by default; managed MiniMax is an explicit alternative. An unset model uses the documented sample preset. |
| `STT_MODEL` | Managed `nova-2` or `nova-3`; sample default `nova-3`. |
| `LLM_MODEL` | Managed `gpt-4o-mini`, `gpt-4.1-mini`, `gpt-5-nano` or `gpt-5-mini`; sample default `gpt-4o-mini`. Availability depends on your project. |
| `LLM_MAX_TOKENS`, `LLM_TEMPERATURE`, `AGENT_MAX_HISTORY` | Optional generation/history overrides. Leave blank for SDK/provider defaults; support can vary by model. |
| `VAD_END_SILENCE_MS`, `VAD_INTERRUPT_MS` | Optional end-of-turn/interruption windows in milliseconds. No production values are bundled. |
| `SANTA_VIDEO_ENABLED`, `SPATIUS_APP_ID`, `SPATIUS_AVATAR_ID`, `SPATIUS_API_KEY` | Set the flag to `true` and supply your Spatius project and avatar. Keep the API key on the server. |

Example budgets are centralized in [demo-policy.json](../src/lib/demo-policy.json): initial balance, daily browser/network allowances and voice/video duration. These are editable example policies; quota enforcement, authentication, one active session and cleanup remain in place. If changing initial balance, review page and FAQ copy too. Purchases are unsupported and no sale prices are preset.

The example Agora region is set in `src/server/agora.ts`. Managed-model allowlists follow the locked SDK presets; they do not guarantee account access. The 24 kHz audio format, separate media UIDs, finite tokens and network timeouts implement interface/resource requirements and should be retained and tested as appropriate.

Automated tests verify configuration parsing, SDK serialization and state behavior. After customizing a character or parameters, separately test real speech, interruption, goodbye and resource cleanup. Do not claim the example reproduces the hosted product’s behavior.

## Privacy and public scope

No analytics scripts, page-view reporting, product-event collection or reporting database are included. Fixed Agora Recipes links keep their referral labels without a local click collector. Call connection detection, heartbeat, usage accounting and privacy-safe error categories remain because they are needed to operate and close sessions safely.

Review the short Privacy and Terms templates for your deployment. Provider credits, remaining app minutes and daily call allowances are separate limits. The preparation screen uses the actual server allowance; help text does not promise a fixed production call length.

## Deployment upgrades

The supplied Wrangler configuration is for a new deployment and creates only `Family`. Older versions also deployed `ProductMetrics`. If you deployed one, review your existing migration history and stored data before upgrading in place; do not overwrite its migration history with this fresh-install template. No database-deletion migration or automatic data purge is included. Decide explicitly whether to retain or retire that old namespace, or deploy this example under a new Worker name.
