import { describe, expect, it } from 'vitest';
import { CallConnection, VideoFrameHealth } from './call-connection';
describe('bounded same-session recovery', () => {
  it('allows a short outage but never hides a second failed transport', () => {
    const c = new CallConnection(0); c.problem('rtc', 1000); c.problem('rtm', 1500);
    expect(c.visible(2000)).toBe(false); expect(c.visible(2500)).toBe(true);
    c.restored('rtc'); expect(c.recovering).toBe(true);
    c.restored('rtm'); expect(c.recovering).toBe(false); expect(c.expired(4000)).toBe(false);
  });
  it('repeated SDK events cannot extend recovery indefinitely, even with healthy HTTP', () => {
    const c = new CallConnection(0); c.problem('audio', 1000);
    c.heartbeat(15000); c.problem('audio', 16000);
    expect(c.expired(18999)).toBe(false); expect(c.expired(19000)).toBe(true);
  });
  it('ends before the server lease when HTTP fails but RTC still works', () => {
    const c = new CallConnection(0); c.problem('heartbeat', 8000);
    expect(c.expired(19999)).toBe(false); expect(c.expired(20000)).toBe(true);
  });
  it('successful HTTP clears only its own fault; old replies cannot extend the lease', () => {
    const c = new CallConnection(0); c.problem('heartbeat', 5000); c.problem('audio', 7000);
    c.heartbeat(6000); expect(c.recovering).toBe(true);
    c.restored('audio'); expect(c.recovering).toBe(false); expect(c.expired(26000)).toBe(true);
  });
});
describe('video degradation without ending audio', () => {
  it('requires sustained missing frames and restores on positive frame rate', () => {
    const v = new VideoFrameHealth(); expect(v.sample(0, 0, false)).toBeNull();
    expect(v.sample(0, 7999, false)).toBeNull(); expect(v.sample(0, 8000, false)).toBe('missing');
    expect(v.sample(24, 9000, false)).toBe('live'); expect(v.sample(0, 10000, false)).toBeNull();
  });
  it('does not mistake background throttling or unsupported stats for a frozen video', () => {
    const v = new VideoFrameHealth(); v.sample(0, 0, false);
    expect(v.sample(0, 20000, true)).toBeNull(); expect(v.sample(0, 21000, false)).toBeNull();
    expect(v.sample(undefined, 40000, false)).toBeNull(); expect(v.sample(0, 50000, false)).toBeNull();
  });
});
