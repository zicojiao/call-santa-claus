import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareCallRingback, ReceiverAudioLevel, SpeechActivity } from './call-audio';
function audioFixture() {
  const gain = { gain: { value: 0, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() };
  const oscillators: { frequency: { value: number }; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[] = [];
  const context = { state: 'running', currentTime: 1, destination: {}, resume: vi.fn(async () => {}), close: vi.fn(async () => {}), createGain: () => gain, createOscillator: () => { const o = { frequency: { value: 0 }, start: vi.fn(), stop: vi.fn(), connect: vi.fn(), disconnect: vi.fn() }; oscillators.push(o); return o; } };
  return { context, gain, oscillators, create: () => context as unknown as AudioContext };
}
afterEach(() => vi.useRealTimers());
describe('local call ringback lifecycle', () => {
  it('unlocks and starts audio in the call gesture without waiting for setup', () => {
    vi.useFakeTimers(); const f = audioFixture(); const tone = prepareCallRingback(f.create);
    expect(f.context.resume).toHaveBeenCalledOnce(); expect(f.oscillators).toHaveLength(0);
    tone.start(); tone.start(); expect(f.oscillators.map(o => o.frequency.value)).toEqual([440, 480]);
    expect(vi.getTimerCount()).toBe(1);
    tone.stop(); tone.stop();
    expect(f.context.close).toHaveBeenCalledOnce(); expect(vi.getTimerCount()).toBe(0);
    f.oscillators.forEach(o => expect(o.stop).toHaveBeenCalledOnce());
    vi.advanceTimersByTime(12000); tone.start(); expect(f.oscillators).toHaveLength(2);
  });
  it('stops an active ring while permission or setup is pending', () => {
    vi.useFakeTimers(); const f = audioFixture(); const tone = prepareCallRingback(f.create);
    tone.start(); tone.stop(); vi.advanceTimersByTime(12000);
    expect(vi.getTimerCount()).toBe(0);
    expect(f.context.close).toHaveBeenCalledOnce();
    f.oscillators.forEach(o => expect(o.stop).toHaveBeenCalledOnce());
  });
  it('does not ring after cancellation while the microphone prompt is pending', () => {
    vi.useFakeTimers(); const f = audioFixture(); const tone = prepareCallRingback(f.create);
    tone.stop(); tone.start(); expect(f.oscillators).toHaveLength(0); expect(vi.getTimerCount()).toBe(0);
  });
  it('silences scheduled envelopes and respects mute across every ring', () => {
    vi.useFakeTimers(); const f = audioFixture(); const tone = prepareCallRingback(f.create);
    tone.setMuted(true); tone.start(); vi.advanceTimersByTime(12000);
    expect(f.gain.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
    tone.setMuted(false); expect(f.gain.gain.linearRampToValueAtTime).toHaveBeenCalledTimes(2);
    tone.setMuted(true); vi.advanceTimersByTime(12000);
    expect(f.gain.gain.linearRampToValueAtTime).toHaveBeenCalledTimes(2);
    expect(f.gain.gain.setTargetAtTime).toHaveBeenCalledWith(0, 1, 0.015); tone.stop();
  });
  it('leaves calls usable when local audio is unavailable', () => {
    const tone = prepareCallRingback(() => { throw Error('Audio unavailable'); });
    expect(() => { tone.start(); tone.setMuted(true); tone.stop(); }).not.toThrow();
  });
});
describe('received speech feedback', () => {
  it('ignores silence, bridges syllable gaps and stops after audio ends', () => {
    const meter = new SpeechActivity();
    expect(meter.update(0, 0)).toBe(false);
    expect(meter.update(0.2, 100)).toBe(true);
    expect(meter.update(0, 300)).toBe(true);
    expect(meter.update(0, 340)).toBe(false);
    expect(meter.update(NaN, 350)).toBe(false);
    expect(meter.update(0.01, 360)).toBe(false);
  });
});

it('ignores historical energy, quiet frames and reset counters between spoken phrases', () => {
  const level = new ReceiverAudioLevel();
  const speech = new SpeechActivity();
  expect(level.update(3, 10)).toBe(0);
  expect(speech.update(level.update(3.01, 10.1), 100)).toBe(true);
  expect(speech.update(level.update(3.01000001, 10.5), 500)).toBe(false);
  expect(level.update(3.01000001, 10.5)).toBe(0);
  expect(level.update(0, 0)).toBe(0);
  expect(speech.update(level.update(0.003, 0.1), 1000)).toBe(true);
});
