const sourceLabels: Record<string, string> = {
  direct: '直接访问 / 无引荐信息', internal: '站内跳转 / 外部来源未知', referral: '其他外部网站',
  launch_qa: '测试流量', linuxdo: 'LINUX DO', google: 'Google', github: 'GitHub',
  bing: 'Bing', duckduckgo: 'DuckDuckGo', yahoo: 'Yahoo', baidu: 'Baidu', producthunt: 'Product Hunt',
  copy: '复制礼物链接', native: '系统分享', qr: '礼物二维码', agora: 'Agora',
  whatsapp: 'WhatsApp', linkedin: 'LinkedIn', tiktok: 'TikTok', wechat: 'WeChat',
  youtube: 'YouTube', sms: '短信', email: '邮件',
};
export function noticeSourceLabel(source: string | undefined) {
  return source ? (sourceLabels[source] ?? source) : '未知';
}

const regions = new Intl.DisplayNames(['zh-CN'], { type: 'region', fallback: 'none' });

export function noticeCountry(request: Request) {
  const value = request.cf?.country;
  return typeof value === 'string' && /^[A-Z]{2}$/.test(value) && value !== 'XX' && regions.of(value)
    ? value : undefined;
}

export const plain = (content: string) => ({ tag: 'plain_text', content });
export const markdown = (content: string) => ({ tag: 'markdown', content });
export const field = (label: string, value: string) => ({
  tag: 'column', width: 'weighted', weight: 1,
  elements: [markdown('**' + label + '**'), { tag: 'div', text: plain(value) }],
});
export const columns = (...fields: ReturnType<typeof field>[]) => ({
  tag: 'column_set', flex_mode: 'none', horizontal_spacing: 'medium', columns: fields,
});
export const row = (content: string) => ({ tag: 'div', text: plain(content) });
export const footer = (content: string) => ({
  tag: 'div', text: { ...plain(content), text_size: 'notation', text_color: 'grey' },
});

export function countryLabel(code: string | undefined) {
  if (!code) return '未知';
  const flag = Array.from(code, char => String.fromCodePoint(0x1f1e6 + char.charCodeAt(0) - 65)).join('');
  return flag + ' ' + regions.of(code) + ' (' + code + ')';
}

export async function sendFeishuCard(url: string, payload: object, context: Record<string, string>) {
  const body = JSON.stringify(payload);
  let failure: object = {};
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body,
        signal: AbortSignal.timeout(5000), redirect: 'manual',
      });
      const result = await response.json().catch(() => null) as { code?: number; StatusCode?: number } | null;
      const code = result?.code ?? result?.StatusCode;
      failure = { status: response.status, code };
      if (response.ok && code === 0) {
        console.info('Feishu notification acknowledged', context);
        return true;
      }
      if (response.status < 500 && response.status !== 429 && code !== 11232) break;
    } catch (error) {
      failure = { name: error instanceof Error ? error.name : 'unknown' };
    }
    if (!attempt) await new Promise(resolve => setTimeout(resolve, 1000));
  }
  console.error('Feishu notification failed', { ...context, ...failure });
  return false;
}

export type Caller = { name: string; email: string | null; id: string };
export async function lookupCaller(db: D1Database | undefined, id: string | undefined | null) {
  if (!db || !id) return;
  try {
    return await db.prepare('SELECT id, name, CASE WHEN email_verified = 1 THEN email END AS email FROM user WHERE id = ?')
      .bind(id).first<Caller>() ?? undefined;
  } catch {
    return undefined;
  }
}

export const clean = (value: string, max = 256) => value.replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').trim().slice(0, max);
