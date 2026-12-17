export const BROWSER_DAILY_CALLS = 12;
export const NETWORK_DAILY_CALLS = 60;
export type DailyQuota = { day: string; count: number; pending?: Record<string, true> };
export type CallLimit = { remaining: number; resetsAt: string; kind: 'browser' | 'network' };
export function dailyQuota(stored: DailyQuota | undefined, now = Date.now()): DailyQuota {
  const day = new Date(now).toISOString().slice(0, 10);
  return stored?.day === day ? { ...stored, pending: { ...stored.pending } } : { day, count: 0, pending: {} };
}
export function callLimit(quota: DailyQuota, maximum: number, kind: CallLimit['kind']): CallLimit {
  return { remaining: Math.max(0, maximum - quota.count), resetsAt: new Date(Date.parse(`${quota.day}T00:00:00Z`) + 86400000).toISOString(), kind };
}
export function reserveCall(quota: DailyQuota, maximum: number, id: string): DailyQuota | null {
  if (quota.pending?.[id]) return quota;
  if (quota.count >= maximum) return null;
  return { ...quota, count: quota.count + 1, pending: { ...quota.pending, [id]: true } };
}
export function finishReservation(quota: DailyQuota, id: string, succeeded: boolean): DailyQuota {
  if (!quota.pending?.[id]) return quota;
  const pending = { ...quota.pending }; delete pending[id];
  return { ...quota, count: Math.max(0, quota.count - (succeeded ? 0 : 1)), pending };
}
