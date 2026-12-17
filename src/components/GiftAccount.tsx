import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { deleteAccount, senderOptions, senderSignedOut, signOut, type SenderOptions } from "../lib/auth-client";
import { forgetSentGifts } from "../lib/gift-share";
import { Collapsible } from "./ui/collapsible";

/** The gift sender's account and deletion controls. */
export function GiftAccount() {
  const { t } = useTranslation();
  const [options, setOptions] = useState<SenderOptions | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    const clear = () => { active = false; setOptions(null); setConfirming(false); };
    void senderOptions().then(next => { if (active) setOptions(next); }).catch(() => {});
    window.addEventListener(senderSignedOut, clear);
    return () => { active = false; window.removeEventListener(senderSignedOut, clear); };
  }, []);
  async function remove() {
    setBusy(true); setMessage("");
    try { await deleteAccount(); forgetSentGifts(); setOptions(o => o && { ...o, user: null }); setConfirming(false); setMessage(t("gift.account.deleted")); }
    catch { setMessage(t("gift.account.deleteFailed")); }
    finally { setBusy(false); }
  }
  return <Collapsible className="call-data-account" title={t("gift.account.title")}>
    <p>{t("gift.account.body")}</p>
    {options?.user ? <>
      <p>{t("gift.account.signedInAs", { email: options.user.email })}</p>
      <div className="call-recovery">
        <button type="button" className="text-button" disabled={busy} onClick={() => void signOut().catch(() => setMessage(t("common.somethingWentWrongPleaseTryAgain")))}>{t("gift.account.signOut")}</button>
        <button type="button" className="text-button danger" disabled={busy} onClick={() => setConfirming(true)}>{t("gift.account.delete")}</button>
      </div>
      {confirming && <div className="notice" role="group" aria-label={t("gift.account.delete")}>
        <p>{t("gift.account.deleteConfirm")}</p>
        <button className="button secondary" disabled={busy} onClick={() => setConfirming(false)}>{t("parents.keepMyData")}</button>
        <button className="text-button danger" disabled={busy} onClick={() => void remove()}>{t("gift.account.delete")}</button>
      </div>}
    </> : <p>{t("gift.account.notSignedIn")}</p>}
    {message && <p role="status">{message}</p>}
  </Collapsible>;
}
