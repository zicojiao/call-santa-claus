import { describe, expect, it } from 'vitest';
import { BROWSER_DAILY_CALLS, NETWORK_DAILY_CALLS, dailyQuota, callLimit, reserveCall, finishReservation } from './call-quota';
const now = Date.parse('2026-11-24T12:00:00Z');
describe('daily call reservations', () => {
  it('preserves existing shared-network use while applying the approved cap', () => {
    const q = dailyQuota({ day: '2026-11-24', count: 12 }, now);
    expect(callLimit(q, NETWORK_DAILY_CALLS, 'network').remaining).toBe(48);
  });
  it('does not block an unrelated browser when one browser has used twelve calls', () => {
    const exhausted = dailyQuota({ day: '2026-11-24', count: 12 }, now);
    expect(reserveCall(exhausted, BROWSER_DAILY_CALLS, 'a')).toBeNull();
    expect(reserveCall(dailyQuota(undefined, now), BROWSER_DAILY_CALLS, 'b')).not.toBeNull();
  });
  it('refunds a failed or cancelled connection once without undoing other calls', () => {
    const a = reserveCall(dailyQuota(undefined, now), 12, 'a')!;
    const b = reserveCall(a, 12, 'b')!;
    const failed = finishReservation(b, 'a', false);
    expect(failed.count).toBe(1);
    expect(finishReservation(failed, 'a', false).count).toBe(1);
    expect(finishReservation(failed, 'b', true).count).toBe(1);
  });
  it('does not refund a confirmed connection if its stop is repeated', () => {
    const q = finishReservation(reserveCall(dailyQuota(undefined, now), 12, 'a')!, 'a', true);
    expect(finishReservation(q, 'a', false).count).toBe(1);
  });
  it('resets at UTC midnight and ignores a late refund from yesterday', () => {
    const q = dailyQuota({day:'2026-11-23',count:60,pending:{old:true}},now);
    expect(callLimit(q,60,'network')).toEqual({remaining:60,kind:'network',resetsAt:'2026-11-25T00:00:00.000Z'});
    expect(finishReservation(q,'old',false).count).toBe(0);
  });
});
