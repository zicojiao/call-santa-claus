export const ttsReasons = {
  quota: "余额或额度不足",
  plan: "套餐不支持该音色",
  rate: "调用频率或并发受限",
  auth: "密钥或权限异常",
  configuration: "账号配置或分配失败",
  synthesis: "语音合成失败",
} as const;
export type TtsIncident = { reason: keyof typeof ttsReasons; code?: number };

export function classifyTtsError(message: string, code?: number): TtsIncident {
  const reason = /paid_plan_required|payment_required|subscription.*required|free users/i.test(message) ? "plan"
    : /quota|insufficient.*credit|balance/i.test(message) ? "quota"
    : /rate.limit|too_many|concurrenc/i.test(message) || code === 429 ? "rate"
    : /unauthori|forbidden|invalid.api.key|missing.permissions/i.test(message) || code === 401 || code === 403 ? "auth"
    : "synthesis";
  return { reason, code: Number.isSafeInteger(code) ? code : undefined };
}

export function readTtsIncident(value: unknown): TtsIncident | undefined {
  if (!value || typeof value !== "object" || !("reason" in value) || typeof value.reason !== "string" || !Object.hasOwn(ttsReasons, value.reason)) return;
  const code = "code" in value && typeof value.code === "number" && Number.isSafeInteger(value.code) ? value.code : undefined;
  return { reason: value.reason as TtsIncident["reason"], code };
}
