import { useTranslation } from "react-i18next";
import "../gift.css";

export function GiftPhoneLoading() {
  const { t } = useTranslation();

  return <section className="gift-phone gift-phone-loading" aria-label={t("gift.receive.incoming")}>
    <div className="gift-phone-caller">
      <img src="/images/santa-384.webp?v=spatius-smile" width={160} height={160} alt="" />
      <h1>{t("gift.receive.incoming")}</h1>
      <p role="status">{t("gift.receive.loading")}</p>
      <div className="gift-phone-loading-line" aria-hidden="true" />
    </div>
    <div className="gift-phone-actions" aria-hidden="true">
      <div className="gift-phone-loading-control" />
      <div className="gift-phone-loading-control" />
    </div>
  </section>;
}
