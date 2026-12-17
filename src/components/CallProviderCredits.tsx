import "./CallProviderCredits.css";
import { useTranslation } from "react-i18next";

const referral = "utm_source=callsantaclaus&utm_medium=referral";

export function CallProviderCredits() {
  const { t } = useTranslation();
  return (
    <div className="call-provider-credits">
      <a href={`https://www.agora.io/en/?${referral}&utm_campaign=voice_agent&utm_content=home_hero`} target="_blank" rel="noopener noreferrer">
        <span>{t("callCredits.voice")}</span>
        <img src="/brand/agora-logo-rgb-blue.svg" width="58" height="20" alt="Agora" />
      </a>
      <a href={`https://www.spatius.ai/?${referral}&utm_campaign=video_avatar&utm_content=home_hero`} target="_blank" rel="noopener noreferrer">
        <span>{t("callCredits.avatar")}</span>
        <img src="/brand/spatius-combination.svg" width="78" height="20" alt="Spatius AI" />
      </a>
    </div>
  );
}
