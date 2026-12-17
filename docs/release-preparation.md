# Public example release checks

The public source is an independently reviewed example, not a mirror of the production deployment. Publish reusable integration, UI, resource management and minimal role examples. Keep production prompts, dialogue scripts, curated voice selections, internal policies and operating records outside this repository.

## Public boundaries

The application includes sender authentication, D1-backed gift links, recipient calls, blessings and optional video export. Configure a new deployment with your own domain, provider credentials, D1 and R2.

- Operator prompts and greetings are optional server-only configuration; voice IDs must be supplied by the operator.
- Model/VAD tuning is optional and validated. Empty values use SDK/provider defaults. Gift quotas live in `src/lib/gift-config.ts`.
- Payments are unsupported. Both purchase endpoints return unavailable; no preset sale prices or purchase UI are included.
- Production account bindings and analytics IDs are absent; origin defaults to `https://example.com`. Analytics scripts, event collection and reporting storage are not included.
- English/Chinese README and tutorial changes must stay synchronized. Public docs and generated artifacts must not repeat excluded content.
- Audit every commit reachable from the branch before publication, not only the current tree. Rewriting Git history does not recall prior downloads or guarantee removal of hosted cached objects.

## Validation

Run `npm test`, `npm run typecheck`, `npm run build`, and the public-content/history audit before publishing. Use the actual GitHub Actions result for the pushed revision. A successful build does not prove live provider access, voice quality, avatar playback, weak-network behavior or physical-device coverage.

The Recipes tutorial is prepared for review. A public repository does not mean a Recipes PR has been submitted or the catalog entry is published.
