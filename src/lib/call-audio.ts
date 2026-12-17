/** Local ringback only: prepare inside the Start button's user gesture. */
export interface CallRingback {
  start(): void;
  setMuted(muted: boolean): void;
  stop(): void;
}
export function prepareCallRingback(createContext: () => AudioContext = () => new AudioContext()): CallRingback {
  let context: AudioContext | undefined;
  let gain: GainNode | undefined;
  const oscillators: OscillatorNode[] = [];
  let interval: ReturnType<typeof setInterval> | undefined;
  let stopped = false, started = false, muted = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(interval);
    oscillators.forEach(oscillator => { try { oscillator.stop(); oscillator.disconnect(); } catch {} });
    gain?.disconnect();
    if (context && context.state !== 'closed') void context.close().catch(() => {});
  };
  try {
    context = createContext();
    // Resume before any awaited permission/SDK requests so mobile browsers accept it.
    void context.resume().catch(() => {});
    gain = context.createGain();
    gain.gain.value = 0;
    gain.connect(context.destination);
  } catch { stop(); }
  const ring = () => {
    if (stopped || muted || !context || !gain) return;
    const now = context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(0, now);
    // A soft, familiar telephone ringback: two seconds on, four seconds off.
    gain.gain.linearRampToValueAtTime(0.025, now + 0.035);
    gain.gain.setValueAtTime(0.025, now + 1.96);
    gain.gain.linearRampToValueAtTime(0, now + 2);
  };
  return {
    start() {
      if (stopped || started || !context || !gain) return;
      started = true;
      try {
        for (const frequency of [440, 480]) {
          const oscillator = context.createOscillator();
          oscillators.push(oscillator);
          oscillator.frequency.value = frequency;
          oscillator.connect(gain);
          oscillator.start();
        }
        ring();
        interval = setInterval(ring, 6000);
      } catch { stop(); }
    },
    setMuted(value) {
      muted = value;
      if (stopped || !context || !gain) return;
      const now = context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.015);
      if (!muted && started) ring();
    },
    stop,
  };
}

/** Bridge short gaps between syllables, without treating server state as audible speech. */
export class SpeechActivity {
  private lastVoice = -Infinity;
  update(level: number, now: number): boolean {
    if (Number.isFinite(level) && level > 0.025) this.lastVoice = now;
    return now - this.lastVoice < 240;
  }
}

/** WebRTC energy is cumulative. Use only newly received samples for the current RMS. */
export class ReceiverAudioLevel {
  private previous?: { energy: number; duration: number };
  update(energy: number, duration: number): number {
    if (!Number.isFinite(energy) || !Number.isFinite(duration)) return 0;
    const previous = this.previous;
    this.previous = { energy, duration };
    if (!previous || duration <= previous.duration || energy <= previous.energy) return 0;
    return Math.sqrt((energy - previous.energy) / (duration - previous.duration));
  }
}
