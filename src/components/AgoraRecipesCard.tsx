import { useReferralTracking } from "./useReferralTracking";
import { ArrowUpRight } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";

export function AgoraRecipesCard() {
  const tracking = useReferralTracking("footer");
  const { t } = useTranslation();
  return (
    <a {...tracking} className="agora-recipes-card" target="_blank">
      <span className="agora-recipes-brand">
        <img src="/brand/agora-logo.png" fetchPriority="low" alt={t("agoraReferral.logoAlt")} width={480} height={166} loading="lazy" decoding="async" />
        <span className="agora-recipes-badge">{t("agoraReferral.badge")}</span>
      </span>
      <h2>{t("agoraReferral.title")}</h2>
      <p>{t("agoraReferral.body")}</p>
      <span className="agora-recipes-cta">
        {t("agoraReferral.cta")} <ArrowUpRight size={19} aria-hidden="true" />
      </span>
      <span className="sr-only">{t("agoraReferral.newTab")}</span>
    </a>
  );
}

export function AgoraRecipesHeaderLink() {
  const tracking = useReferralTracking("header");
  const { t } = useTranslation();
  return (
    <a {...tracking} className="agora-recipes-header" target="_blank">
      <span className="agora-recipes-header-label">
        <Trans i18nKey="agoraReferral.headerLabel" components={{
          brand: <img src="/brand/agora-logo-rgb-blue.svg" width="32" height="11" alt="Agora" />,
        }} />
      </span>
      <span className="sr-only">{t("agoraReferral.newTab")}</span>
      <ArrowUpRight size={18} aria-hidden="true" />
    </a>
  );
}
