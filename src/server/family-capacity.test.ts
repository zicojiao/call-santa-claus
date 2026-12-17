import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(protected ctx: unknown, protected env: unknown) {} } }));
vi.mock('./agora', () => ({ startAgent: vi.fn(), stopAgent: vi.fn() }));
vi.mock('./avatar-readiness', () => ({ santaVideoReadiness: vi.fn() }));
import { Family } from './family';
import { memoryD1 } from '../test/memory-d1';
import { startAgent, type Secrets } from './agora';
import { santaVideoReadiness } from './avatar-readiness';

function setup(webhook?: string, db?: D1Database) {
  const data = new Map<string, unknown>();
  const emitted: Promise<unknown>[] = [];
  const collect = vi.fn(async (_request: Request) => new Response(null, { status: 202 }));
  const namespace = { idFromName: (name: string) => name, get: () => ({ fetch: collect }) };
  const storage = { get: async (key: string) => data.get(key), put: async (key: string, value: unknown) => { data.set(key, value); }, setAlarm: vi.fn(), deleteAlarm: vi.fn() };
  const env = { DB: db ?? memoryD1(), FEISHU_ELEVENLABS_WEBHOOK: webhook, SANTA_VIDEO_ENABLED: 'true', SPATIUS_APP_ID: 'test-app', SPATIUS_AVATAR_ID: 'test-avatar', SPATIUS_API_KEY: 'test-only', SANTA_VOICE_ID: 'test-voice', ELEVENLABS_API_KEY: 'test-only', FAMILIES: namespace, METRICS: namespace } as unknown as Secrets;
  const family = new Family({ storage, waitUntil: (p: Promise<unknown>) => emitted.push(p) } as unknown as DurableObjectState, env);
  const send = (path: string, body: object) => family.fetch(new Request(`https://internal/${path}`, { method: 'POST', body: JSON.stringify(body) }));
  const start = (mode = 'video', fields: object = {}) => send('start', { character: 'santa', mode, children: [], language: 'en', metricsOptOut: true, quotaReservation: { networkName: 'test', networkAttempt: 'test' }, ...fields });
  return { family, data, start, send, emitted, collect };
}

beforeEach(() => { vi.resetAllMocks(); });

const cardsFrom = (fetcher: ReturnType<typeof vi.fn<typeof fetch>>) => fetcher.mock.calls.map(([, init]) => {
  const payload = JSON.parse(String(init?.body));
  expect(payload.msg_type).toBe('interactive');
  expect(payload.card.schema).toBe('2.0');
  return JSON.stringify(payload.card);
});

describe('avatar capacity recovery', () => {
  it('blocks exhausted credits before a paid session or quota reservation', async () => {
    vi.mocked(santaVideoReadiness).mockResolvedValue('credits');
    const s = setup(), response = await s.start();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ errorKey: 'errors.videoCapacityUnavailable' });
    expect(startAgent).not.toHaveBeenCalled();
    expect(s.data.has('callQuota')).toBe(false);
    expect((await s.family.read()).seconds).toBe(600);
  });
  it('keeps an unreadable credit balance separate from confirmed exhaustion', async () => {
    vi.mocked(santaVideoReadiness).mockResolvedValue('unavailable');
    const s = setup(), response = await s.start();
    expect(await response.json()).toEqual({ errorKey: 'errors.videoUnavailable' });
    expect(startAgent).not.toHaveBeenCalled();
  });
  it('detects credits consumed during setup and refunds the reserved attempt', async () => {
    vi.mocked(santaVideoReadiness).mockResolvedValueOnce('ready').mockResolvedValueOnce('credits');
    vi.mocked(startAgent).mockRejectedValue(new Error('Provider failed'));
    const s = setup(), response = await s.start();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ errorKey: 'errors.videoCapacityUnavailable' });
    expect(s.data.get('callQuota')).toMatchObject({ count: 0, pending: {} });
    expect(await s.family.read()).toMatchObject({ seconds: 600 });
    expect((await s.family.read()).active).toBeUndefined();
    expect(startAgent).toHaveBeenCalledTimes(1);
  });
  it.each(['ready', 'unavailable'] as const)('does not disguise a general setup failure when the recheck is %s', async readiness => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      vi.mocked(santaVideoReadiness).mockResolvedValueOnce('ready').mockResolvedValueOnce(readiness);
      vi.mocked(startAgent).mockRejectedValue(new Error('Provider failed'));
      const s = setup(), response = await s.start();
      expect(response.status).toBe(502);
      expect(await response.json()).toMatchObject({ errorKey: 'errors.theNorthPoleCouldNotConnectPlease' });
      expect(s.data.get('callQuota')).toMatchObject({ count: 0, pending: {} });
    } finally { log.mockRestore(); }
  });
  it('never checks video credits for a voice call', async () => {
    vi.mocked(startAgent).mockResolvedValue({ id: 'test', agentId: 'test', character: 'santa', mode: 'voice', maxSeconds: 120 } as Awaited<ReturnType<typeof startAgent>>);
    const s = setup();
    expect((await s.start('voice')).status).toBe(200);
    expect(santaVideoReadiness).not.toHaveBeenCalled();
  });
});



it('alerts once for an active ElevenLabs call and sends only the accepted error fields', async () => {
  vi.mocked(startAgent).mockImplementation(async (_env, _input, _max, selected) => {
    selected?.("agora");
    return { id: "test", character: "santa", mode: "voice", agentId: "agent" } as Awaited<ReturnType<typeof startAgent>>;
  });
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ code: 0 }));
  vi.stubGlobal("fetch", fetcher);
  try {
    const s = setup("https://example.invalid/feishu");
    expect((await s.start("voice", { metricsOptOut: false })).status).toBe(200);
    const ttsIncident = { reason: "quota", code: 401, message: "PRIVATE CONTENT" };
    expect((await s.send("stop", { id: "wrong", ttsIncident })).status).toBe(403);
    await s.send("stop", { id: "test", ttsIncident, milestones: { call_first_audio_timeout: 5, call_first_video: 7 } });
    await s.send("stop", { id: "test", ttsIncident, milestones: { call_first_audio_timeout: 5, call_first_video: 7 } });
    await Promise.all(s.emitted);
    expect(fetcher).toHaveBeenCalledTimes(4);
    const cards = cardsFrom(fetcher);
    expect(cards[0]).toContain("通话已启动");
    for (const card of cards) {
      expect(card).toContain("国家 / 地区");
      expect(card).toContain("来源  未知");
      expect(card).toContain("未知");
    }
    expect(String(fetcher.mock.calls[1][1]?.body)).toContain("等待首个语音超时");
    const body = String(fetcher.mock.calls[2][1]?.body);
    expect(body).toContain("agora");
    expect(body).toContain("额度不足");
    expect(body).not.toContain("PRIVATE CONTENT");
    const ended = cards[3];
    for (const field of ["通话已结束", "ElevenLabs · agora", "Santa Claus · 语音", "结算时长  0 秒", "通话编号  test"]) expect(ended).toContain(field);
  } finally { vi.unstubAllGlobals(); }
});

it('notifies once with the settled video duration after a lost heartbeat', async () => {
  vi.mocked(santaVideoReadiness).mockResolvedValue('ready');
  vi.mocked(startAgent).mockImplementation(async (_env, _input, _max, selected) => {
    selected?.('agora');
    return { id: 'video-id', character: 'santa', mode: 'video', agentId: 'agent', maxSeconds: 120 } as Awaited<ReturnType<typeof startAgent>>;
  });
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ code: 0 }));
  vi.stubGlobal('fetch', fetcher);
  const now = vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
  try {
    const s = setup('https://example.invalid/feishu');
    expect((await s.start()).status).toBe(200);
    now.mockReturnValue(1_800_000_002_000);
    const heartbeat = { id: 'video-id', connected: true, milestones: {
      call_first_video: 500, call_first_audio: 750, call_first_exchange: 100, private_text: 1,
    } };
    await s.send('heartbeat', heartbeat);
    await s.send('heartbeat', heartbeat);
    now.mockReturnValue(1_800_000_030_000);
    await s.family.alarm();
    await s.family.alarm();
    await s.send('stop', { id: 'video-id' });
    await Promise.all(s.emitted);
    const [started, progress, ended] = cardsFrom(fetcher);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(started).toContain('通话已启动');
    for (const card of [progress, ended]) {
      for (const field of ['已接通', '首个语音已收到', '数字人首帧已显示', '首次对话回复已收到', '＋1.3 秒']) expect(card).toContain(field);
      expect(card).not.toContain('private_text');
    }
    for (const field of ['通话已结束', 'Santa Claus · 视频', '结算时长  8 秒', '通话编号  video-id', '连接超时']) expect(ended).toContain(field);
  } finally {
    now.mockRestore();
    vi.unstubAllGlobals();
  }
});

it.each(['signed-in', 'unverified', 'guest', 'opted-out', 'opted-out-mid-call'] as const)('shows permitted user and acquisition details for %s', async status => {
  vi.mocked(startAgent).mockImplementation(async (_env, _input, _max, selected) => {
    selected?.('B05');
    return { id: 'test', character: 'mrs-claus', mode: 'voice', maxSeconds: 120, agentId: 'agent' } as Awaited<ReturnType<typeof startAgent>>;
  });
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ code: 0 }));
  const first = vi.fn().mockResolvedValue({ id: 'site-user', name: 'Parent\n Example <at id=all>', email: status === 'unverified' ? null : 'parent@example.invalid' });
  const bind = vi.fn().mockReturnValue({ first });
  const prepare = vi.fn().mockReturnValue({ bind });
  vi.stubGlobal('fetch', fetcher);
  try {
    const db = memoryD1();
    const s = setup('https://example.invalid/feishu', { ...db, prepare: (sql: string) => sql.includes('call_receipt') ? db.prepare(sql) : prepare(sql) } as D1Database);
    const audience = { callerId: status === 'guest' ? null : 'site-user', source: 'google', country: 'SG' };
    expect((await s.start('voice', { character: 'mrs-claus', metricsOptOut: status === 'opted-out', audience })).status).toBe(200);
    expect(JSON.stringify(await s.family.read())).not.toContain('parent@example.invalid');
    await s.send('heartbeat', { id: 'test', connected: true, milestones: { call_first_audio: 0 }, metricsOptOut: status === 'opted-out-mid-call' });
    await s.send('stop', { id: 'test', milestones: { call_manual_end: 0 }, ttsIncident: { reason: 'synthesis' } });
    await Promise.all(s.emitted);
    const cards = cardsFrom(fetcher);
    expect(cards).toHaveLength(4);
    const [started, progress, alert, ended] = cards;
    expect(progress).toContain('首个语音已收到');
    expect(alert).toContain('语音合成异常');
    expect(ended).toContain('用户挂断');
    expect((await s.family.read()).active).toBeUndefined();
    for (const [index, card] of cards.entries()) {
      const hidden = status === 'opted-out' || (status === 'opted-out-mid-call' && index > 0);
      expect(card).toContain('ElevenLabs · B05');
      expect(card).toContain('国家 / 地区');
      expect(card.includes('来源  隐私设置已隐藏')).toBe(hidden);
      expect(card.includes('Google')).toBe(!hidden);
      expect(card.includes('新加坡 (SG)')).toBe(!hidden);
      expect(card.includes('parent@example.invalid')).toBe(!hidden && status !== 'guest' && status !== 'unverified');
      expect(card.includes('站内账号 site-user')).toBe(!hidden && status !== 'guest');
      expect(card.includes('临时访客')).toBe(status === 'guest');
    }
    if (status === 'signed-in' || status === 'unverified' || status === 'opted-out-mid-call') {
      expect(prepare).toHaveBeenCalledWith(expect.stringContaining('CASE WHEN email_verified = 1'));
      expect(bind).toHaveBeenCalledWith('site-user');
      expect(prepare).toHaveBeenCalledTimes(status === 'opted-out-mid-call' ? 1 : 4);
      expect(started).toContain('Parent Example');
      expect(started).toContain('"tag":"plain_text","content":"已登录 · Parent Example <at id=all>"');
    } else {
      expect(prepare).not.toHaveBeenCalled();
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
