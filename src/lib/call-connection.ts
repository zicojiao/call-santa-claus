/** The server reclaims abandoned calls after 25s. Keep client recovery below that lease. */
export const HEARTBEAT_INTERVAL_MS = 4_000;
export const HEARTBEAT_TIMEOUT_MS = 4_000;
export const HEARTBEAT_DEADLINE_MS = 20_000;
export const RECOVERY_WINDOW_MS = 18_000;
export class CallConnection {
  private faults = new Map<string, number>();
  private lastHeartbeat: number;
  constructor(now: number) { this.lastHeartbeat = now; }
  problem(source: string, now: number) { if (!this.faults.has(source)) this.faults.set(source, now); }
  restored(source: string) { this.faults.delete(source); }
  heartbeat(sentAt: number) { this.lastHeartbeat = sentAt; this.restored('heartbeat'); }
  get recovering() { return this.faults.size > 0; }
  visible(now: number) { return [...this.faults.values()].some(since => now - since >= 1_500); }
  expired(now: number) {
    return now - this.lastHeartbeat >= HEARTBEAT_DEADLINE_MS ||
      [...this.faults.values()].some(since => now - since >= RECOVERY_WINDOW_MS);
  }
}
/** Ignore unavailable statistics; quiet audio is never evidence of a lost connection. */
export class VideoFrameHealth {
  private stalledAt: number | null = null;
  sample(rate: number | undefined, now: number, hidden: boolean): 'live' | 'missing' | null {
    if (hidden || rate === undefined || !Number.isFinite(rate)) { this.stalledAt = null; return null; }
    if (rate > 0) { this.stalledAt = null; return 'live'; }
    this.stalledAt ??= now;
    return now - this.stalledAt >= 8_000 ? 'missing' : null;
  }
}
