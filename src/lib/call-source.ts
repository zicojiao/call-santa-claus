import { splitLocalePath } from './locale-path';
import { channelForSource, SHARE_PLATFORMS } from './share-targets';
import { isShortGiftPath } from './short-id';

const channels = new Set<string>([
  ...SHARE_PLATFORMS, 'copy', 'native', 'qr', 'google', 'bing', 'duckduckgo',
  'yahoo', 'baidu', 'youtube', 'github', 'linuxdo', 'agora', 'producthunt', 'launch_qa',
  'direct', 'internal', 'referral', 'blessing_share',
]);

const referrers = {
  'bing.com': 'bing', 'duckduckgo.com': 'duckduckgo', 'search.yahoo.com': 'yahoo',
  'baidu.com': 'baidu', 'github.com': 'github', 'linux.do': 'linuxdo', 'agora.io': 'agora',
  'reddit.com': 'reddit', 'redd.it': 'reddit', 'producthunt.com': 'producthunt',
  'facebook.com': 'facebook', 'instagram.com': 'instagram', 't.co': 'x', 'x.com': 'x',
  'twitter.com': 'x', 'tiktok.com': 'tiktok', 'youtube.com': 'youtube', 'linkedin.com': 'linkedin',
  't.me': 'telegram', 'whatsapp.com': 'whatsapp', 'weibo.com': 'weibo',
};

export function readCallSource(value: unknown) {
  return typeof value === 'string' && channels.has(value) ? value : undefined;
}

export function classifyCallSource(href: string, referrer: string) {
  try {
    const arrival = new URL(href);
    const path = splitLocalePath(arrival.pathname).path;
    const campaign = arrival.searchParams.get('utm_source')?.toLowerCase();
    if (campaign === 'launch_qa') return campaign;
    if (path === '/blessing') return 'blessing_share';
    if (isShortGiftPath(path) || path === '/gift') {
      const code = arrival.searchParams.get('s');
      const channel = readCallSource(channelForSource(code));
      if (channel || code === 'qr') return channel ?? 'qr';
    }
    const source = readCallSource(campaign);
    if (source) return source;
    if (!referrer) return 'direct';
    const previous = new URL(referrer);
    if (previous.origin === arrival.origin) return 'internal';
    if (/^(?:www\.)?google\.(?:com|[a-z]{2}|(?:com|co)\.[a-z]{2})$/.test(previous.hostname)) return 'google';
    return Object.entries(referrers).find(([domain]) => previous.hostname === domain ||
      previous.hostname.endsWith('.' + domain))?.[1] ?? 'referral';
  } catch {
    return undefined;
  }
}

let entrySource: string | undefined;

export function captureCallSource() {
  if (typeof window === 'undefined' || navigator.doNotTrack === '1' ||
      (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return;
  // Save only a fixed category for this document. Client navigation may remove UTM and gift codes.
  return entrySource ??= classifyCallSource(location.href, document.referrer);
}
