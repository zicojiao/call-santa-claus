import { createFileRoute, Link } from "@tanstack/react-router";
import { Gift } from "lucide-react";
import { useTranslation } from "react-i18next";
import { blessingArtwork } from "../lib/blessing-image";
import { trackEvent } from "../lib/product-tracking";
import { blessingShareHead } from "../lib/seo";
import "../gift.css";

export const Route = createFileRoute("/blessing")({
  head: blessingShareHead,
  component: BlessingShare,
});

function BlessingShare() {
  const { t } = useTranslation();

  return <section className="gift-keepsake blessing-invitation" aria-labelledby="blessing-share-title">
    <div className="gift-blessing">
      <img src={blessingArtwork} width={900} height={460} alt="" />
      <div className="gift-blessing-letter">
        <h1 id="blessing-share-title">{t("gift.blessing.shareTitle")}</h1>
        <p className="gift-blessing-message">{t("gift.blessing.shareDescription")}</p>
        <Link className="button primary blessing-cta" to="/" hash="send-a-call" onClick={() => trackEvent("blessing_cta_click")}>
          <Gift size={20} aria-hidden="true" /> {t("gift.blessing.shareCta")}
        </Link>
        <small>powered by agora</small>
      </div>
    </div>
  </section>;
}
