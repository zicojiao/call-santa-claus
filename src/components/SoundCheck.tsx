import { trackEvent } from "../lib/product-tracking";
import { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

/** Local speaker check. No microphone, network, or call minutes. */
export function SoundCheck() {
  const { t } = useTranslation();
  const [playing, setPlaying] = useState(false);
  const [played, setPlayed] = useState(false);
  const context = useRef<AudioContext | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { clearTimeout(timer.current); void context.current?.close().catch(() => {}); context.current = null; }, []);
  async function play() {
    if (context.current) return;
    try {
      const ctx = new AudioContext(); context.current = ctx;
      await ctx.resume();
      if (context.current !== ctx) return;
      for (const [offset, frequency] of [[0, 523.25], [.35, 659.25]]) {
        const tone = ctx.createOscillator(), gain = ctx.createGain();
        tone.type = 'sine'; tone.frequency.value = frequency;
        const now = ctx.currentTime + offset;
        gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(.08, now + .025); gain.gain.exponentialRampToValueAtTime(.001, now + .55);
        tone.connect(gain); gain.connect(ctx.destination); tone.start(now); tone.stop(now + .6);
      }
      setPlaying(true); setPlayed(true); trackEvent("sound_check_started", { placement: "preflight" });
      timer.current = setTimeout(() => { void ctx.close().catch(() => {}); context.current = null; setPlaying(false); }, 1100);
    } catch {
      void context.current?.close().catch(() => {}); context.current = null; setPlaying(false);
      toast.error(t('calls.soundCheckError'));
    }
  }
  return <div className="sound-check"><button type="button" className="button secondary" disabled={playing} onClick={() => void play()}><Volume2 size={18} aria-hidden="true" />{t(playing ? 'calls.soundPlaying' : 'calls.soundCheck')}</button><small role="status">{t(played ? 'calls.soundCheckAfter' : 'calls.soundCheckBefore')}</small></div>;
}
