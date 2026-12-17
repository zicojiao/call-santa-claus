import { manualQa } from './manual-qa';
import { site } from './site';

let qa = false;
let lookup: Promise<boolean | undefined> | undefined;

export function knownQa(): boolean {
  qa ||= manualQa(new URL(location.href));
  return qa;
}

export function resolveQa(): Promise<boolean | undefined> {
  if (knownQa()) return Promise.resolve(true);
  if (location.origin !== site.origin) return Promise.resolve(undefined);
  return lookup ??= fetch('/api/qa-context', {
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.timeout(2000),
  }).then(async response => {
    if (!response.ok) return;
    const data = await response.json() as { qa?: unknown } | null;
    if (typeof data?.qa !== 'boolean') return;
    qa ||= data.qa;
    return knownQa();
  }).catch(() => undefined);
}
