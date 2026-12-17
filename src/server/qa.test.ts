import { describe, expect, it, vi } from 'vitest';
const { env, internal } = vi.hoisted(() => {
  const internal = vi.fn(async (_request: Request) => Response.json({}));
  const families = { idFromName: (name: string) => name, get: () => ({ fetch: internal }) };
  return { env: { SANTA_VOICE_ID: 'test-voice', SPATIUS_AVATAR_ID: 'test-avatar', SPATIUS_APP_ID: 'test', SPATIUS_API_KEY: 'test', QA_EGRESS_IPS: '192.0.2.5, 192.0.2.10', FAMILIES: families, SESSION_SECRET: 'test-only', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' }, internal };
});
vi.mock('cloudflare:workers', () => ({ env, DurableObject: class {} }));
vi.mock('./auth', async importOriginal => ({
  ...await importOriginal<typeof import('./auth')>(),
  sessionUser: vi.fn(async () => ({ id: "signed-in-caller" })),
}));
import { api } from './api';
import { edgeQa } from './qa';
import { recipesHref } from '../lib/referrals';

import { site } from '../lib/site';

const host = site.origin;
const matched = { 'CF-Connecting-IP': '192.0.2.5' };
const headers = (extra = {}) => ({ ...matched, ...extra });

describe('production QA context and pre-hydration referral', () => {
  it('exact matches public ingress only and ignores alternate client IP headers', () => {
    expect(edgeQa(new Request(host, { headers: headers({ 'X-Forwarded-For': '192.0.2.6' }) }), env.QA_EGRESS_IPS)).toBe(true);
    for (const head of [{}, { 'X-Forwarded-For': '192.0.2.5', 'X-Real-IP': '192.0.2.5' }, { 'CF-Connecting-IP': '192.0.2.50' }, { 'CF-Connecting-IP': '192.0.2.5, 192.0.2.10' }]) {
      expect(edgeQa(new Request(host, { headers: head as Record<string, string> }), env.QA_EGRESS_IPS)).toBe(false);
    }
    expect(edgeQa(new Request('https://alternate.example', { headers: matched }), env.QA_EGRESS_IPS)).toBe(false);
    expect(edgeQa(new Request(host, { headers: matched }))).toBe(false);
  });

  it('returns only the current request boolean and tells caches never to store it', async () => {
    for (const expectQa of [true, false, true]) {
      const response = await api(new Request(host + '/api/qa-context', { headers: expectQa ? matched : {} }));
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.json()).toEqual({ qa: expectQa });
    }
  });

  it('uses the Worker classification at call start even with stale or overriding request fields', async () => {
    const metrics = { visitId: '00000000-0000-4000-8000-000000000001', attemptId: '00000000-0000-4000-8000-000000000002', qa: false };
    const response = await api(new Request(host + '/api/call/start', {
      method: 'POST',
      headers: headers({ Origin: host }),
      body: JSON.stringify({ character: "santa", mode: "video", metrics, metricsQa: false, metricsOptOut: true }),
    }));
    const start = internal.mock.calls.map(([r]) => r).find(r => new URL(r.url).pathname === '/start');
    expect(response.status).toBe(200);
    expect(await start?.json()).toMatchObject({ metrics, metricsQa: true, metricsOptOut: false });
  });

  it('rejects voice-only and unsupported character calls before reserving quota', async () => {
    for (const body of [{ character: "santa", mode: "voice" }, { character: "santa" }, { character: "comet", mode: "video" }]) {
      const response = await api(new Request(host + '/api/call/start', {
        method: 'POST', headers: headers({ Origin: host }), body: JSON.stringify(body),
      }));
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ errorKey: "errors.videoUnavailable" });
    }
  });

  it('routes rapid clicks on the real anchor to the correct existing placement and destination', async () => {
    for (const [requestHeaders, qa] of [
      [matched, true],
      [{ Referer: host + '/fr/how-it-works?utm_source=launch_qa' }, true],
      [{ Referer: 'https://alternate.example/fr?utm_source=launch_qa' }, false],
      [{}, false],
    ] as const) {
      const response = await api(new Request(host + '/api/recipes?page=/how-it-works&placement=header', { headers: requestHeaders }));
      expect(response.status).toBe(302);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
      expect(response.headers.get('Location')).toBe(recipesHref('/how-it-works', 'header', qa));
      expect(new URL(response.headers.get('Location')!).searchParams.get('utm_content')).toBe('how_header');
    }
  });
});
