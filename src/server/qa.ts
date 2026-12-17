import { site } from '../lib/site';
import { recipesHref } from '../lib/referrals';
import { manualQa } from '../lib/manual-qa';

export function edgeQa(request: Request, allowlist?: string): boolean {
  if (!allowlist || new URL(request.url).origin !== site.origin) return false;
  // Production has a single public Cloudflare custom-domain ingress.
  const ip = request.headers.get('CF-Connecting-IP');
  return !!ip && allowlist.split(',').some(entry => entry.trim() === ip);
}

export function recipesRedirect(request: Request, qa: boolean): Response {
  const url = new URL(request.url);
  const placement = url.searchParams.get('placement');
  if (placement !== 'header' && placement !== 'footer' && placement !== 'call_capacity') {
    return new Response(null, { status: 400 });
  }
  let manual = manualQa(url);
  // A document can follow this anchor before hydration, including on a manual QA URL.
  const referrer = request.headers.get('Referer');
  if (referrer?.startsWith(url.origin + '/')) {
    const source = new URL(referrer, url);
    manual ||= source.origin === url.origin && manualQa(source);
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: recipesHref(url.searchParams.get('page') ?? '', placement, qa || manual),
      'Referrer-Policy': 'no-referrer',
    },
  });
}
