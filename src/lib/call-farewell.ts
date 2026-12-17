const SILENCE_PROMPTS = [
  "Take your time. What's something you're excited about this Christmas?",
  "Santa would love to hear from you. What's one thing that made you smile today?",
] as const;

export const SANTA_FAREWELL = "I have more gifts to deliver. Merry Christmas, and have a wonderful holiday. Bye-bye!";

const normalizedSpeech = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

export function isPresetSantaSpeech(text: string) {
  const spoken = normalizedSpeech(text);
  return spoken.length > 0 && [SANTA_FAREWELL, ...SILENCE_PROMPTS].some(line => normalizedSpeech(line).startsWith(spoken));
}

type PacingState = {
  now: number;
  remaining: number;
  duration: number;
  phase: string;
  turn: number;
  final: boolean;
  agentText: string;
  heardGreeting: boolean;
  blocked: boolean;
  awaitingReply: boolean;
  micMuted: boolean;
};
type PacingAction =
  | { kind: 'prompt'; text: string }
  | { kind: 'say-goodbye'; urgent: boolean }
  | { kind: 'finish' };

export class CallFarewell {
  private goodbye: { baseline: number; heardTurn: number } | undefined;
  private deliveryFailures = 0;
  private lastBusy = 0;
  private quietSince: number | undefined;
  private prompts = 0;
  private input = '';

  userTurn(key: string, now: number) {
    if (key === this.input) return;
    this.input = key;
    this.sample(now, false, true, 0);
  }

  sample(now: number, agentAudible: boolean, childAudible: boolean, turn: number) {
    if (agentAudible || childAudible) {
      this.lastBusy = now;
      this.quietSince = undefined;
    }
    if (agentAudible && this.goodbye && turn > this.goodbye.baseline) {
      this.goodbye.heardTurn = Math.max(this.goodbye.heardTurn, turn);
    }
  }

  tick(s: PacingState): PacingAction | undefined {
    if (s.blocked || !s.heardGreeting) {
      this.quietSince = undefined;
      return;
    }

    const idle = ['idle', 'listening', 'silent'].includes(s.phase);
    const quiet = idle && !s.awaitingReply && s.now - this.lastBusy >= 1500;
    if (this.goodbye) {
      if (idle && s.now - this.lastBusy >= 1000 && s.final &&
          s.turn === this.goodbye.heardTurn && normalizedSpeech(s.agentText) === normalizedSpeech(SANTA_FAREWELL)) {
        return { kind: 'finish' };
      }
      return;
    }

    // Use part of the remaining balance for short calls as well.
    const goodbyeWindow = Math.min(20, Math.ceil(s.duration / 2));
    const urgent = s.remaining <= 10;
    if (this.deliveryFailures < 2 && s.remaining >= 6 && s.remaining <= goodbyeWindow && (quiet || urgent)) {
      this.goodbye = { baseline: s.turn, heardTurn: -1 };
      return { kind: 'say-goodbye', urgent: !quiet };
    }

    if (!idle || s.awaitingReply || s.micMuted || s.remaining <= goodbyeWindow + 5) {
      this.quietSince = undefined;
      return;
    }
    this.quietSince ??= s.now;
    const prompt = SILENCE_PROMPTS[this.prompts];
    if (prompt && quiet && s.now - this.quietSince >= (this.prompts === 0 ? 7000 : 11000)) {
      this.prompts++;
      this.quietSince = s.now;
      return { kind: 'prompt', text: prompt };
    }
  }

  resetSilence() {
    this.quietSince = undefined;
  }

  goodbyeFailed() {
    if (!this.goodbye) return;
    this.goodbye = undefined;
    this.deliveryFailures++;
  }
}
