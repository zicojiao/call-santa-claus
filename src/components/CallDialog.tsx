import type { CallInput, Child } from "../lib/model";
import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState } from "react";
import { Phone } from "lucide-react";
import { getCharacters } from "../lib/model";
import { Modal } from "./App";
import { MIN_CALL_SECONDS } from "../lib/call-runtime";
import { prepareCallRingback, type CallRingback } from "../lib/call-audio";
import type { CallOutcome } from "./VoiceCall";
import "../call.css";

const loadCallView = () => import("./VoiceCall").then(module => module.VoiceCall);
type CallView = Awaited<ReturnType<typeof loadCallView>>;

export function CallDialog({ character, onClose, initialParticipants, gift, giftId, giftToken, fundedSeconds, spokenGreeting, initialRingback }: {
  character: "santa";
  onClose: (result?: CallOutcome) => void;
  initialParticipants: Child[];
  gift: NonNullable<CallInput["gift"]>;
  giftId?: string;
  giftToken: string;
  fundedSeconds?: number;
  spokenGreeting: boolean;
  initialRingback: CallRingback | null;
}) {
  const { t } = useTranslation();
  const santa = getCharacters(t).find(c => c.id === character)!;
  const ringback = useRef(initialRingback);
  const [attempt, setAttempt] = useState(0);
  const [View, setView] = useState<CallView>();
  const [viewError, setViewError] = useState(false);

  useEffect(() => {
    let active = true;
    void loadCallView().then(view => {
      if (active) setView(() => view);
    }, () => {
      if (!active) return;
      ringback.current?.stop();
      setViewError(true);
    });
    return () => {
      active = false;
      ringback.current?.stop();
    };
  }, []);

  function retry() {
    ringback.current?.stop();
    ringback.current = prepareCallRingback();
    ringback.current.start();
    setAttempt(value => value + 1);
  }

  return (
    <Modal
      variant="call"
      dismissOnBackdrop={false}
      title={t("calls.callingCharacter", { name: santa.short, context: santa.id })}
      onClose={() => onClose()}
    >
      {View ? (
        <View
          key={attempt}
          mode="video"
          ringback={ringback.current}
          character={character}
          participants={initialParticipants}
          gift={gift}
          giftId={giftId}
          giftToken={giftToken}
          giftFunded={(fundedSeconds ?? 0) >= MIN_CALL_SECONDS}
          spokenGreeting={spokenGreeting}
          onRetry={retry}
          onEnd={onClose}
        />
      ) : (
        <div className="voice-call phone-call" data-video="true" data-problem={viewError}>
          <header className="phone-identity"><h3>{santa.short}</h3></header>
          <div className="call-portrait"><div className="spatius-still" aria-hidden="true" /></div>
          {viewError
            ? <p className="call-problem" role="alert">{t("feedback.callDownloadFailed")}</p>
            : <p className="call-status" role="status">{t("feedback.preparingCall")}</p>}
          <div className="call-actions">
            {viewError ? <div className="call-recovery">
              <button className="button primary" onClick={() => window.location.reload()}>{t("feedback.reloadPage")}</button>
              <button className="button secondary" onClick={() => onClose()}>{t("common.close")}</button>
            </div> : <button className="call-action hangup" aria-label={t("voice.cancelCall")} onClick={() => onClose()}>
              <span className="control-disc"><Phone /></span>
            </button>}
          </div>
        </div>
      )}
    </Modal>
  );
}
