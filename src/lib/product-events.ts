import { z } from 'zod';
import { SHARE_PLATFORMS } from './share-targets';
import { GIFT_OCCASIONS, GIFT_TOPICS } from './gift';
import { GIFT_RELATIONS } from './gift-form';
import { supportedLocales } from './ui-locales';
export const clientEvents = ['settings_saved', 'settings_save_failed', 'call_mode_selected', 'call_capacity_voice_selected', 'call_capacity_dismissed', 'call_reconnecting', 'call_recovered', 'pwa_install_help_opened', 'pwa_install_requested', 'pwa_install_dismissed', 'pwa_installed', 'call_first_video', 'call_video_unavailable', 'call_farewell_requested', 'call_farewell_completed', 'call_preparation_opened', 'call_audio_blocked', 'call_reply_delayed', 'experience_view', 'character_selected', 'call_start_requested', 'call_setup_failed', 'call_runtime_failed', 'call_cancelled', 'call_first_audio', 'call_first_exchange', 'recipe_cta_view', 'recipe_cta_click', 'sound_check_started', 'gift_created', 'gift_shared', 'gift_opened', 'gift_greeting_played', 'gift_greeting_failed', 'gift_call_started', 'signin_click', 'signin_return_without_login', 'signin_email_sent', 'signin_success', 'home_cta_click',
  // Gift funnel (2026-12-05), dictionary in 送礼来电实现与验收.md. `gift_resent` was replaced by gift_created{via}.
  'gift_form_nav_click', 'gift_form_view', 'gift_form_start', 'gift_topic_select', 'gift_relation_select', 'gift_signin_prompt', 'gift_quota_blocked', 'gift_review_email_click', 'gift_review_opened', 'gift_review_submitted',
  'share_panel_view', 'share_copy', 'share_native', 'share_text_edited', 'share_qr_shown',
  'gift_answer', 'gift_decline', 'gift_live_started', 'gift_call_end', 'gift_thank_sender_click', 'gift_send_another_click', 'blessing_replayed', 'blessing_download_requested', 'blessing_share_channel', 'blessing_video_handoff', 'blessing_shared', 'blessing_cta_click'] as const;
export const serverEvents = ['call_connected', 'call_ended'] as const;
export const metricContextSchema = z.object({ visitId: z.uuid(), attemptId: z.uuid(), qa: z.boolean() }).strict();
export type MetricContext = z.infer<typeof metricContextSchema>;
const props = {
  mode: z.enum(['voice', 'video']).optional(),
  id: z.uuid(), visitId: z.uuid(), attemptId: z.uuid().optional(), qa: z.boolean(),
  page: z.enum(['home', 'call', 'gift', 'minutes', 'settings', 'activities', 'how', 'privacy', 'terms', 'other']),
  placement: z.enum(['header', 'footer', 'hero', 'character', 'preflight', 'call', 'call_capacity', 'gift_form', 'gift_history', 'gift_end']).optional(),
  // Random link id only (never gift content). The gift a new sender came from is linked on the server, not here.
  gift: z.string().regex(/^[A-Za-z0-9_-]{22}$/).optional(),
  // How a gift link was shared: 'share' (legacy system share), 'copy', 'native' or an app (lib/share-targets.ts).
  channel: z.enum(['share', 'copy', 'native', ...SHARE_PLATFORMS]).optional(),
  character: z.enum(['santa', 'mrs-claus', 'comet']).optional(),
  reason: z.enum(['permission', 'device', 'quota', 'balance', 'busy', 'network', 'timeout', 'first_audio', 'reply', 'playback', 'service', 'capacity', 'expired', 'language', 'other']).optional(),
  duration: z.enum(['under_15s', '15_59s', '1_3m', 'over_3m']).optional(),
  // Gift sender sign-in method; never the address itself.
  method: z.enum(['google', 'email']).optional(),
  cta: z.enum(['send_gift', 'call_now']).optional(),
  // Gift form choices: fixed enums only. A custom relation is reported as `other`, never its text.
  topic: z.enum(GIFT_TOPICS).optional(),
  relation: z.enum([...GIFT_RELATIONS, 'other', 'none']).optional(),
  occasion: z.enum(GIFT_OCCASIONS).optional(),
  lang: z.enum(supportedLocales as [string, ...string[]]).optional(),
  // A gift made from a received gift's "send one too" link (server-validated) or directly.
  via: z.enum(['direct', 'recipient']).optional(),
  // Which limit stopped a sender.
  scope: z.enum(['day', 'season', 'network', 'account']).optional(),
  // The system share sheet's outcome.
  result: z.enum(['shared', 'cancelled']).optional(),
  // Where an opened gift link came from (its `s` code) and which link format it used.
  sourcePlatform: z.enum(['share', 'copy', 'native', ...SHARE_PLATFORMS, 'none']).optional(),
  linkFormat: z.enum(['short', 'legacy']).optional(),
};
export const clientEventSchema = z.object({ ...props, name: z.enum(clientEvents) }).strict();
export const productEventSchema = z.object({ ...props, name: z.enum([...clientEvents, ...serverEvents]), source: z.enum(['client', 'server']), receivedAt: z.number() }).strict();
export type ClientEvent = z.infer<typeof clientEventSchema>;
export type ProductEvent = z.infer<typeof productEventSchema>;
export function durationBucket(seconds: number): ProductEvent['duration'] { return seconds < 15 ? 'under_15s' : seconds < 60 ? '15_59s' : seconds <= 180 ? '1_3m' : 'over_3m'; }
export function eventReport(events: ProductEvent[], qa: boolean) {
  const rows = events.filter(e => e.qa === qa).sort((a, b) => a.receivedAt - b.receivedAt);
  const counts: Record<string, number> = {}, visits = new Set<string>(), attempts = new Map<string, Set<string>>();
  const placements = new Map<string, { viewed: Set<string>; clicked: Set<string>; clicksWithoutView: number }>();
  for (const e of rows) {
    counts[e.name] = (counts[e.name] ?? 0) + 1; visits.add(e.visitId);
    if (e.attemptId) { const set = attempts.get(e.attemptId) ?? new Set<string>(); set.add(e.name); attempts.set(e.attemptId, set); }
    if (e.name.startsWith('recipe_cta_')) {
      const key = `${e.page}_${e.placement}`;
      const p = placements.get(key) ?? { viewed: new Set<string>(), clicked: new Set<string>(), clicksWithoutView: 0 };
      if (e.name === 'recipe_cta_view') p.viewed.add(e.visitId);
      else if (p.viewed.has(e.visitId)) p.clicked.add(e.visitId); else p.clicksWithoutView++;
      placements.set(key, p);
    }
  }
  const started = [...attempts.values()].filter(s => s.has('call_start_requested'));
  const connected = started.filter(s => s.has('call_connected'));
  const audible = connected.filter(s => s.has('call_first_audio'));
  return { qa, events: rows.length, observedVisits: visits.size, counts,
    modeSelections: {
      video: rows.filter(e => e.name === 'call_mode_selected' && e.mode === 'video').length,
      voice: rows.filter(e => e.name === 'call_mode_selected' && e.mode === 'voice').length,
    },
    video: {
      capacityVoiceSelected: new Set(rows.filter(e => e.name === 'call_capacity_voice_selected' && e.mode === 'video').map(e => e.attemptId).filter(Boolean)).size,
      capacityDismissed: new Set(rows.filter(e => e.name === 'call_capacity_dismissed' && e.mode === 'video').map(e => e.attemptId).filter(Boolean)).size,
      capacityBlocked: new Set(rows.filter(e => e.name === 'call_setup_failed' && e.mode === 'video' && e.reason === 'capacity').map(e => e.attemptId).filter(Boolean)).size,
      started: new Set(rows.filter(e => e.name === 'call_start_requested' && e.mode === 'video').map(e => e.attemptId).filter(Boolean)).size,
      firstFrame: new Set(rows.filter(e => e.name === 'call_first_video').map(e => e.attemptId).filter(Boolean)).size,
      pictureUnavailable: new Set(rows.filter(e => e.name === 'call_video_unavailable').map(e => e.attemptId).filter(Boolean)).size,
    },
    calls: { started: started.length, connected: connected.length, firstAudio: audible.length, firstExchange: audible.filter(s => s.has('call_first_exchange')).length, pendingOrUnknown: started.filter(s => !s.has('call_ended') && !s.has('call_cancelled') && !s.has('call_setup_failed')).length },
    keepsakes: {
      replayVisits: new Set(rows.filter(e => e.name === "blessing_replayed").map(e => e.visitId)).size,
      downloadVisits: new Set(rows.filter(e => e.name === "blessing_download_requested").map(e => e.visitId)).size,
      platforms: Object.fromEntries(SHARE_PLATFORMS.map(channel => {
        const selected = rows.filter(e => e.name === "blessing_share_channel" && e.channel === channel);
        const handedOff = rows.filter(e => e.name === "blessing_video_handoff" && e.channel === channel);
        return [channel, { selections: selected.length, selectedVisits: new Set(selected.map(e => e.visitId)).size, handoffs: handedOff.length }];
      })),
    },
    gifts: giftReport(rows),
    recipes: Object.fromEntries([...placements].map(([k, p]) => [k, { viewedVisits: p.viewed.size, clickedAfterViewVisits: p.clicked.size, clicksWithoutView: p.clicksWithoutView, ctr: p.viewed.size ? p.clicked.size / p.viewed.size : null }])) };
}

/** Unique link ids per gift step. Opening a link is not success; greeting playback and a connected call are. */
export function giftReport(rows: ProductEvent[]) {
  const ids = (name: ProductEvent['name']) => new Set(rows.filter(e => e.name === name && e.gift).map(e => e.gift!));
  const calls = new Map<string, string>();
  for (const e of rows) if (e.name === 'gift_call_started' && e.gift && e.attemptId) calls.set(e.attemptId, e.gift);
  const connected = new Set(rows.filter(e => e.name === 'call_connected' && e.attemptId && calls.has(e.attemptId)).map(e => calls.get(e.attemptId!)!));
  return {
    created: ids('gift_created').size, shared: ids('gift_shared').size, opened: ids('gift_opened').size,
    greetingPlayed: ids('gift_greeting_played').size, greetingFailed: ids('gift_greeting_failed').size,
    callStarted: ids('gift_call_started').size, callConnected: connected.size, fromRecipient: new Set(rows.filter(e => e.name === 'gift_created' && e.via === 'recipient' && e.gift).map(e => e.gift!)).size,
    // Sender sign-in steps by method (event counts; a sender may click more than once).
    signin: Object.fromEntries((['google', 'email'] as const).map(m => [m, {
      clicks: rows.filter(e => e.name === 'signin_click' && e.method === m).length,
      returnedWithoutLogin: rows.filter(e => e.name === 'signin_return_without_login' && e.method === m).length,
      emailSent: m === 'email' ? rows.filter(e => e.name === 'signin_email_sent').length : null,
      success: rows.filter(e => e.name === 'signin_success' && e.method === m).length,
    }])),
    shareChannels: Object.fromEntries(['share', 'copy', 'native', ...SHARE_PLATFORMS].map(c => [c, rows.filter(e => e.name === 'gift_shared' && e.channel === c).length]).filter(([, n]) => n)),
  };
}
