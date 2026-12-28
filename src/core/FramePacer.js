/**
 * Deterministic render deadlines, independent of fixed physics steps.
 * Preserve the fractional deadline instead of measuring afresh from each
 * rendered frame, otherwise 60 FPS on 144 Hz drops to 48 FPS.
 */
export class FramePacer {
  constructor() { this.limit = 0; this.next = null; }
  shouldRender(timestamp, limit, lastRenderedTimestamp = timestamp) {
    if (!Number.isFinite(timestamp)) return false;
    const fps = Number(limit);
    if (!Number.isFinite(fps) || fps <= 0) {
      this.limit = 0;
      this.next = null;
      return true;
    }
    const interval = 1000 / fps;
    if (fps !== this.limit || this.next == null || timestamp < lastRenderedTimestamp) {
      this.limit = fps;
      this.next = (Number.isFinite(lastRenderedTimestamp) ? lastRenderedTimestamp : timestamp) + interval;
    }
    // A sub-millisecond tolerance accounts for timestamp rounding; no extra
    // renders are queued between refreshes or after a long inactive gap.
    const tolerance = 0.35;
    if (timestamp + tolerance < this.next) return false;
    const intervals = Math.max(1, Math.floor((timestamp + tolerance - this.next) / interval) + 1);
    this.next += interval * intervals;
    return true;
  }
}
export const adaptiveFpsThreshold = limit => Number(limit) > 0 ? Math.min(42, Number(limit) * 0.8) : 42;
