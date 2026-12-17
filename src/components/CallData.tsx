import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { GiftAccount } from "./GiftAccount";
import { useRequest } from "./App";

export function CallData() {
  const { t } = useTranslation();
  const request = useRequest();
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [message, setMessage] = useState("");

  async function clear() {
    setClearing(true);
    setMessage("");
    try {
      await request("/account/delete", {});
      try {
        localStorage.removeItem("santa-preferences");
        toast.success(t("feedback.dataCleared"));
      } catch {
        setMessage(t("common.settingsNotStored"));
      }
      setConfirming(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("feedback.actionFailed"));
    } finally {
      setClearing(false);
    }
  }

  return <section className="panel call-data" id="manage-data" aria-labelledby="manage-data-title" data-pwa-draft={clearing || undefined}>
    <h2 id="manage-data-title">{t("parents.privacyAndData")}</h2>
    <GiftAccount />
    <button type="button" className="text-button danger" disabled={clearing} onClick={() => setConfirming(true)}>
      {t("parents.clearFamilyData")}
    </button>
    {confirming && <div className="notice" role="group" aria-label={t("parents.clearFamilyData")}>
      <p>{t("parents.thisRemovesFamilyProfilesCallHistoryAnd")}</p>
      <div className="call-recovery">
        <button type="button" className="button secondary" disabled={clearing} onClick={() => setConfirming(false)}>{t("parents.keepMyData")}</button>
        <button type="button" className="text-button danger" disabled={clearing} onClick={() => void clear()}>{t("parents.yesClearIt")}</button>
      </div>
    </div>}
    {message && <p role="alert">{message}</p>}
  </section>;
}
