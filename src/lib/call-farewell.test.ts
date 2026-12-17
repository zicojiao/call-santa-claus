import { describe, expect, it } from 'vitest';
import { CallFarewell, isPresetSantaSpeech, SANTA_FAREWELL } from './call-farewell';

const state = {
  now: 10000, remaining: 20, duration: 120, phase: 'listening', turn: 3,
  final: true, agentText: 'Hello!', heardGreeting: true, blocked: false,
  awaitingReply: false, micMuted: false,
};
const listening = { ...state, remaining: 70 };

describe('silence prompts', () => {
  it('waits seven seconds and uses a different second prompt after eleven more quiet seconds', () => {
    const call = new CallFarewell();
    expect(call.tick(listening)).toBeUndefined();
    expect(call.tick({ ...listening, now: 16999 })).toBeUndefined();
    const first = call.tick({ ...listening, now: 17000 });
    expect(first).toMatchObject({ kind: 'prompt', text: expect.stringContaining('Christmas') });
    call.sample(22000, true, false, 4);
    call.tick({ ...listening, now: 22500 });
    expect(call.tick({ ...listening, now: 33499 })).toBeUndefined();
    const second = call.tick({ ...listening, now: 33500 });
    expect(second).toMatchObject({ kind: 'prompt', text: expect.stringContaining('smile') });
    expect(call.tick({ ...listening, now: 50000 })).toBeUndefined();
  });

  it.each([
    { phase: 'speaking' }, { phase: 'thinking' }, { awaitingReply: true }, { micMuted: true },
    { blocked: true }, { heardGreeting: false }, { remaining: 25 },
  ])('resets the quiet timer when conversation is unavailable or busy (%j)', unavailable => {
    const call = new CallFarewell();
    call.tick(listening);
    expect(call.tick({ ...listening, ...unavailable, now: 17000 })).toBeUndefined();
    expect(call.tick({ ...listening, now: 18000 })).toBeUndefined();
    expect(call.tick({ ...listening, now: 25000 })?.kind).toBe('prompt');
  });

  it('waits again after microphone activity or a new transcript', () => {
    const call = new CallFarewell();
    call.tick(listening);
    call.sample(16800, false, true, 3);
    expect(call.tick({ ...listening, now: 17000 })).toBeUndefined();
    call.userTurn('4:1:hello', 23900);
    expect(call.tick({ ...listening, now: 24000 })).toBeUndefined();
    call.userTurn('4:1:hello', 27000);
    expect(call.tick({ ...listening, now: 31000 })?.kind).toBe('prompt');
  });
});

describe('time-limit farewell', () => {
  it('takes the first quiet moment within the last twenty seconds', () => {
    const call = new CallFarewell();
    expect(call.tick({ ...state, remaining: 21 })).toBeUndefined();
    call.sample(9500, false, true, 3);
    expect(call.tick(state)).toBeUndefined();
    expect(call.tick({ ...state, now: 12000, phase: 'thinking' })).toBeUndefined();
    expect(call.tick({ ...state, now: 12000 })).toEqual({ kind: 'say-goodbye', urgent: false });
    expect(call.tick({ ...state, now: 12500 })).toBeUndefined();
  });

  it('starts the goodbye at ten seconds even while a reply is pending', () => {
    const call = new CallFarewell();
    const busy = { ...state, phase: 'speaking', awaitingReply: true };
    expect(call.tick({ ...busy, remaining: 11 })).toBeUndefined();
    expect(call.tick({ ...busy, remaining: 10 })).toEqual({ kind: 'say-goodbye', urgent: true });
    expect(call.tick({ ...busy, remaining: 9 })).toBeUndefined();
  });

  it('closes after the fixed closing is audible, final, and finished playing', () => {
    const call = new CallFarewell();
    call.tick(state);
    const closing = { ...state, turn: 4, agentText: SANTA_FAREWELL };
    expect(call.tick(closing)).toBeUndefined();
    call.sample(11000, true, false, 4);
    expect(call.tick({ ...closing, now: 11500 })).toBeUndefined();
    expect(call.tick({ ...closing, now: 13000, final: false })).toBeUndefined();
    expect(call.tick({ ...closing, now: 13000, agentText: 'A different reply' })).toBeUndefined();
    expect(call.tick({ ...closing, now: 13000 })).toEqual({ kind: 'finish' });
  });

  it('retries a failed delivery once while there is time', () => {
    const call = new CallFarewell();
    call.tick(state);
    call.goodbyeFailed();
    expect(call.tick({ ...state, remaining: 10 })?.kind).toBe('say-goodbye');
    call.goodbyeFailed();
    expect(call.tick({ ...state, remaining: 8 })).toBeUndefined();
  });

  it('saves part of a short call for conversation and respects the remaining time', () => {
    const call = new CallFarewell();
    expect(call.tick({ ...state, duration: 15, remaining: 9 })).toBeUndefined();
    expect(call.tick({ ...state, duration: 15, remaining: 8 })?.kind).toBe('say-goodbye');
    expect(new CallFarewell().tick({ ...state, remaining: 5 })).toBeUndefined();
    expect(new CallFarewell().tick({ ...state, remaining: 10, blocked: true })).toBeUndefined();
    expect(new CallFarewell().tick({ ...state, remaining: 10, heardGreeting: false })).toBeUndefined();
  });

  it('identifies preset lines in partial and punctuated transcripts', () => {
    expect(isPresetSantaSpeech('I have more gifts to deliver')).toBe(true);
    expect(isPresetSantaSpeech(SANTA_FAREWELL.replace('Bye-bye!', 'Bye bye.'))).toBe(true);
    expect(isPresetSantaSpeech('A different reply')).toBe(false);
    expect(isPresetSantaSpeech('')).toBe(false);
  });
});
