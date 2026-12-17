import { clean, columns, countryLabel, field, footer, lookupCaller, markdown, noticeSourceLabel, plain, row, sendFeishuCard, type Caller } from './feishu';
import { callStages, type CallMilestone } from '../lib/call-milestones';
import type { CharacterId } from '../lib/model';
import { classifyTtsError, ttsReasons, type TtsIncident } from '../lib/tts-incident';

export function startupTtsIncident(error: unknown) {
  if (!(error instanceof Error)) return;
  const body = 'body' in error ? error.body : undefined;
  const detail = body && typeof body === 'object' && 'detail' in body ? body.detail : undefined;
  const message = typeof detail === 'string' ? detail : error.message;
  if (/\belevenlabs\b|\btts\b/i.test(message)) return classifyTtsError(message);
}

export type CallEvent = { stage: CallMilestone | 'connected'; at: number };
export type NoticeStage = 'started' | 'progress' | 'ended' | 'failed' | 'tts-error';
export type CallAudience = { callerId?: string | null; source?: string; country?: string; visitorId?: string };
export type CallNotice = {
  id: string;
  character: CharacterId;
  mode: 'voice' | 'video';
  account?: string;
  avatar?: string;
  gift?: boolean;
  qa?: boolean;
  audience?: CallAudience | null; // null means the caller opted out
  stage: NoticeStage;
  at: number;
  startedAt: number;
  events?: CallEvent[];
  seconds?: number;
  outcome?: string;
  incident?: TtsIncident;
};

const titleByStage = {
  started: '通话已启动',
  progress: '通话进展',
  ended: '通话已结束',
  failed: '通话启动失败',
  'tts-error': '语音合成异常',
};
const characters = { santa: 'Santa Claus', 'mrs-claus': 'Mrs. Claus', comet: 'Comet' };
const warningStages = new Set<CallEvent['stage']>([
  'call_reconnecting', 'call_audio_blocked', 'call_reply_delayed', 'call_video_unavailable', 'call_farewell_failed',
]);
const errorStages = new Set<CallEvent['stage']>([
  'call_setup_failed', 'call_runtime_failed', 'call_first_audio_timeout',
]);
const titleFor = (stage: CallEvent['stage']) => stage === 'connected' ? '通话已接通' : callStages[stage];
const elapsed = (at: number, start: number) => (Math.max(0, at - start) / 1000).toFixed(1);
export function callNoticePayload(notice: CallNotice, caller?: Caller) {
  const events = notice.events ?? [];
  const singleStage = notice.stage === 'progress' && events.length === 1 ? titleFor(events[0].stage) : undefined;
  const title = singleStage ?? titleByStage[notice.stage];
  const latest = notice.stage === 'progress' ? events : [];
  const template = notice.stage === 'failed' || notice.stage === 'tts-error' ||
    latest.some(event => errorStages.has(event.stage)) || notice.outcome === '通话异常'
    ? 'red'
    : latest.some(event => warningStages.has(event.stage)) ? 'orange'
    : notice.stage === 'started' ? 'blue' : 'green';
  const mode = notice.mode === 'video' ? '视频' : '语音';
  const voice = notice.account ? 'ElevenLabs · ' + clean(notice.account, 32)
    : notice.stage === 'failed' ? 'ElevenLabs · 未启动' : '未知';
  const audience = notice.audience;
  const callerId = audience?.callerId;
  const profileName = caller?.name ? clean(caller.name, 120) : '';
  const unavailable = audience === null ? '隐私设置已隐藏' : '未知';
  let identity = unavailable;
  if (callerId) identity = profileName ? '已登录 · ' + profileName : '已登录';
  if (callerId === null) identity = '访客';
  const source = audience?.source;
  const sourceLabel = source ? noticeSourceLabel(source) : unavailable;
  const identifier = callerId ? '站内账号 ' + clean(callerId, 80)
    : audience?.visitorId ? '临时访客 ' + clean(audience.visitorId, 12) : undefined;
  const times = events.map(event => '＋' + elapsed(event.at, notice.startedAt) + ' 秒　' + titleFor(event.stage));
  const summary = [
    notice.seconds === undefined ? '距启动  ' + elapsed(notice.at, notice.startedAt) + ' 秒' : '结算时长  ' + notice.seconds + ' 秒',
    notice.outcome,
  ].filter(Boolean).join('　·　');
  const explanation = notice.incident ? ttsReasons[notice.incident.reason] +
    (notice.incident.code === undefined ? '' : '（错误码 ' + notice.incident.code + '）') : undefined;
  return {
    msg_type: 'interactive',
    card: {
      schema: '2.0',
      header: {
        title: plain((notice.qa ? '【测试】' : '') + 'Call Santa Claus · ' + title),
        subtitle: plain(characters[notice.character] + ' · ' + mode + (notice.gift ? ' · 礼物通话' : '')),
        template,
        padding: '12px 12px 12px 12px',
      },
      body: {
        direction: 'vertical', padding: '12px 12px 12px 12px', vertical_spacing: 'medium',
        elements: [
          columns(field('语音合成', voice), field(notice.avatar ? '数字人' : '通话服务', notice.avatar ?? 'Agora')),
          columns(field('用户', identity), field('国家 / 地区', audience?.country ? countryLabel(audience.country) : unavailable)),
          row('来源  ' + sourceLabel + (identifier ? '　·　' + identifier : '')),
          ...(caller?.email ? [row('已验证邮箱  ' + clean(caller.email))] : []),
          { tag: 'hr' },
          markdown('**' + summary + '**'),
          ...(explanation ? [row(explanation)] : []),
          ...(times.length ? [row(times.join('\n'))] : []),
          footer(new Date(notice.at).toISOString() + '\n通话编号  ' + clean(notice.id, 80)),
        ],
      },
    },
  };
}

export async function sendCallNotice(url: string, db: D1Database, notice: CallNotice) {
  const caller = await lookupCaller(db, notice.audience?.callerId);
  await sendFeishuCard(url, callNoticePayload(notice, caller), { callId: notice.id, stage: notice.stage });
}
