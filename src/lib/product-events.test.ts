import { describe, it, expect } from 'vitest';
import { clientEventSchema, eventReport, durationBucket, type ProductEvent } from './product-events';
const id = '00000000-0000-4000-8000-000000000001', other = '00000000-0000-4000-8000-000000000002';
const row = (name: ProductEvent['name'], rest: Partial<ProductEvent> = {}): ProductEvent => ({ id, visitId: id, page: 'home', qa: false, receivedAt: 1, name, source: 'client', ...rest });
describe('product event data contract', () => {
  it('rejects arbitrary personal fields and client-forged server success', () => {
    const base = { id, visitId: id, page: 'home', qa: false, name: 'character_selected' };
    expect(clientEventSchema.safeParse(base).success).toBe(true);
    for (const field of ['nameOfChild', 'transcript', 'token', 'source', 'receivedAt']) expect(clientEventSchema.safeParse({ ...base, [field]: 'private' }).success).toBe(false);
    expect(clientEventSchema.safeParse({ ...base, name: 'call_connected' }).success).toBe(false);
    expect(clientEventSchema.safeParse({ ...base, page: '/?email=private' }).success).toBe(false);
  });
  it('does not invent an exposure when a click arrives first, and deduplicates visits', () => {
    const report = eventReport([
      row('recipe_cta_click', { placement: 'header' }),
      row('recipe_cta_view', { placement: 'header', receivedAt: 2 }),
      row('recipe_cta_view', { placement: 'header', receivedAt: 3 }),
      row('recipe_cta_click', { placement: 'header', receivedAt: 4 }),
      row('recipe_cta_click', { placement: 'header', receivedAt: 5 }),
    ], false);
    expect(report.recipes.home_header).toEqual({ viewedVisits: 1, clickedAfterViewVisits: 1, clicksWithoutView: 1, ctr: 1 });
  });
  it('keeps QA traffic and different attempts out of the conversion denominator', () => {
    const report = eventReport([
      row('call_start_requested', { attemptId: id }), row('call_connected', { attemptId: id, source: 'server' }),
      row('call_first_audio', { attemptId: id }), row('call_first_exchange', { attemptId: other }),
      row('call_start_requested', { attemptId: other, qa: true }), row('call_ended', { attemptId: id, source: 'server' }),
    ], false);
    expect(report.calls).toEqual({ started: 1, connected: 1, firstAudio: 1, firstExchange: 0, pendingOrUnknown: 0 });
    expect(eventReport([], false).recipes).toEqual({});
  });
  it('accepts capacity recovery events and reports their CTA separately', () => {
    expect(clientEventSchema.safeParse({ id, visitId: id, qa: false, page: 'home', name: 'call_setup_failed', placement: 'call', reason: 'capacity' }).success).toBe(true);
    expect(clientEventSchema.safeParse({ id, visitId: id, qa: false, page: 'home', name: 'recipe_cta_click', placement: 'call_capacity' }).success).toBe(true);
    const report = eventReport([
      row('call_setup_failed', { mode: 'video', reason: 'capacity', attemptId: id }),
      row('call_setup_failed', { mode: 'video', reason: 'capacity', attemptId: id }),
      row('call_setup_failed', { mode: 'video', reason: 'capacity', attemptId: other, qa: true }),
      row('recipe_cta_view', { placement: 'call_capacity' }),
      row('recipe_cta_click', { placement: 'call_capacity', receivedAt: 2 }),
    ], false);
    expect(report.video.capacityBlocked).toBe(1);
    expect(report.recipes.home_call_capacity).toMatchObject({ viewedVisits: 1, clickedAfterViewVisits: 1, ctr: 1 });
  });
  it('counts capacity recovery choices by attempt and keeps QA separate', () => {
    for (const name of ['call_capacity_voice_selected', 'call_capacity_dismissed'] as const) {
      expect(clientEventSchema.safeParse({ id, visitId: id, attemptId: id, qa: false, page: 'home', name, mode: 'video', reason: 'capacity', placement: 'call_capacity' }).success).toBe(true);
    }
    const report = eventReport([
      row('call_capacity_voice_selected', { attemptId: id, mode: 'video' }),
      row('call_capacity_voice_selected', { attemptId: id, mode: 'video' }),
      row('call_capacity_dismissed', { attemptId: other, mode: 'video' }),
      row('call_capacity_dismissed', { attemptId: id, mode: 'video', qa: true }),
    ], false);
    expect(report.video.capacityVoiceSelected).toBe(1);
    expect(report.video.capacityDismissed).toBe(1);
  });
  it('reports explicit mode changes separately from starts and excludes QA', () => {
    expect(clientEventSchema.safeParse({ id, visitId: id, qa: false, page: 'home', name: 'call_mode_selected', mode: 'voice', placement: 'preflight', character: 'santa' }).success).toBe(true);
    const report = eventReport([
      row('call_mode_selected', { mode: 'voice' }),
      row('call_mode_selected', { mode: 'video' }),
      row('call_mode_selected', { mode: 'video', qa: true }),
    ], false);
    expect(report.modeSelections).toEqual({ video: 1, voice: 1 });
    expect(report.video.started).toBe(0);
  });
  it('retains broad duration categories rather than exact conversation duration', () => {
    expect([0, 15, 60, 180, 181].map(durationBucket)).toEqual(['under_15s', '15_59s', '1_3m', '1_3m', 'over_3m']);
  });
});

it("按访问去重重听与下载，分别报告渠道选择和系统交接", () => {
  const base = { visitId: crypto.randomUUID(), id: crypto.randomUUID(), qa: false, page: "gift", source: "client", receivedAt: 1 } as const;
  const report = eventReport([
    { ...base, name: "blessing_replayed" }, { ...base, name: "blessing_replayed" },
    { ...base, name: "blessing_download_requested" },
    { ...base, name: "blessing_share_channel", channel: "line" },
    { ...base, name: "blessing_video_handoff", channel: "line" },
    { ...base, name: "blessing_share_channel", channel: "instagram" },
  ], false);
  expect(report.keepsakes.replayVisits).toBe(1);
  expect(report.keepsakes.downloadVisits).toBe(1);
  expect(report.keepsakes.platforms.line).toEqual({ selections: 1, selectedVisits: 1, handoffs: 1 });
  expect(report.keepsakes.platforms.instagram.handoffs).toBe(0);
});
