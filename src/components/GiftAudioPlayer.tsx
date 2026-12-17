import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";

function formatTime(seconds: number) {
  const elapsed = Math.floor(seconds);
  return `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
}

export function GiftAudioPlayer({ src, onPlaying, onError }: {
  src: string;
  onPlaying: () => void;
  onError: () => void;
}) {
  const { t } = useTranslation();
  const audio = useRef<HTMLAudioElement>(null);
  const started = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const position = Math.min(time, duration);

  function togglePlayback() {
    const media = audio.current;
    if (!media) return;
    if (!media.paused) {
      media.pause();
    } else {
      // Autoplay can be blocked until the listener presses Play.
      void media.play().catch(() => setPlaying(!media.paused));
    }
  }

  return <div className="gift-audio-player" role="group" aria-label={t("gift.blessing.listenRecording")}>
    <audio ref={audio} src={src} hidden autoPlay preload="metadata"
      onDurationChange={event => {
        const value = event.currentTarget.duration;
        setDuration(Number.isFinite(value) && value > 0 ? value : 0);
      }}
      onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
      onVolumeChange={event => setMuted(event.currentTarget.muted)}
      onPlay={() => setPlaying(true)}
      onPause={() => setPlaying(false)}
      onPlaying={() => {
        if (started.current) return;
        started.current = true;
        onPlaying();
      }}
      onEnded={() => {
        started.current = false;
        setPlaying(false);
      }}
      onError={onError} />
    <button className="gift-audio-control gift-audio-play" type="button" onClick={togglePlayback}
      aria-label={t(playing ? "gift.blessing.audioPause" : "gift.blessing.audioPlay")}>
      {playing ? <Pause size={19} aria-hidden="true" /> : <Play size={19} aria-hidden="true" />}
    </button>
    <div className="gift-audio-timeline">
      <input type="range" min={0} max={duration || 1} step={0.1} value={position} disabled={!duration}
        aria-label={t("gift.blessing.audioProgress")} aria-valuetext={formatTime(position)} dir="ltr"
        style={{ "--gift-audio-progress": `${duration ? position / duration * 100 : 0}%` } as CSSProperties}
        onChange={event => {
          if (!audio.current) return;
          const value = event.currentTarget.valueAsNumber;
          audio.current.currentTime = value;
          setTime(value);
        }} />
      <div className="gift-audio-times" dir="ltr" aria-hidden="true">
        <span>{formatTime(position)}</span>
        <span>{duration ? formatTime(duration) : "–:––"}</span>
      </div>
    </div>
    <button className="gift-audio-control gift-audio-mute" type="button" aria-label={t(muted ? "voice.unmute" : "voice.mute")}
      onClick={() => { if (audio.current) audio.current.muted = !audio.current.muted; }}>
      {muted ? <VolumeX size={19} aria-hidden="true" /> : <Volume2 size={19} aria-hidden="true" />}
    </button>
  </div>;
}
