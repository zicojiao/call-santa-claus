import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePwaUpdate } from "./usePwaUpdate";
import { useLocation } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Download, X } from "lucide-react";
import { installHelpPlatform, isKeyboardOpen, type InstallPrompt } from "../lib/pwa";
import { trackEvent } from "../lib/product-tracking";

const PwaContext = createContext({ installed: false, openInstall: () => {} });
const editable = () => Boolean(document.activeElement?.matches("input, textarea, select, [contenteditable='true']"));

export function PwaProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const route = useLocation({ select: location => location.pathname + location.searchStr });
  const { notice, dismissNotice } = usePwaUpdate(route);
  const [installed, setInstalled] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [platform, setPlatform] = useState<"ios" | "android" | "desktop">("desktop");
  const [offline, setOffline] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installFailed, setInstallFailed] = useState(false);
  const prompt = useRef<InstallPrompt | null>(null);
  const [hasPrompt, setHasPrompt] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)");
    const syncInstalled = () => {
      const value = standalone.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
      setInstalled(value);
      document.documentElement.dataset.appMode = value ? "standalone" : "browser";
    };
    const captureInstall = (event: Event) => { event.preventDefault(); prompt.current = event as InstallPrompt; setHasPrompt(true); };
    const didInstall = () => { prompt.current = null; setHasPrompt(false); setInstalled(true); setHelpOpen(false); trackEvent("pwa_installed"); };
    const network = () => setOffline(!navigator.onLine);
    setPlatform(installHelpPlatform(navigator.userAgent, navigator.maxTouchPoints));
    syncInstalled(); network();
    standalone.addEventListener("change", syncInstalled);
    window.addEventListener("beforeinstallprompt", captureInstall);
    window.addEventListener("appinstalled", didInstall);
    window.addEventListener("online", network);
    window.addEventListener("offline", network);
    return () => {
      standalone.removeEventListener("change", syncInstalled);
      window.removeEventListener("beforeinstallprompt", captureInstall);
      window.removeEventListener("appinstalled", didInstall);
      window.removeEventListener("online", network);
      window.removeEventListener("offline", network);
      delete document.documentElement.dataset.appMode;
    };
  }, []);

  useEffect(() => {
    let baseline = window.innerHeight;
    const sync = () => {
      if (!editable()) baseline = window.innerHeight;
      const viewport = window.visualViewport;
      const keyboard = viewport && isKeyboardOpen(editable(), Math.max(baseline, window.innerHeight), viewport.height, viewport.scale);
      document.documentElement.dataset.keyboardOpen = keyboard ? "true" : "false";
    };
    const rotate = () => { baseline = window.innerHeight; sync(); };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
    document.addEventListener("focusin", sync);
    document.addEventListener("focusout", sync);
    window.visualViewport?.addEventListener("resize", sync);
    window.addEventListener("orientationchange", rotate);
    sync();
    return () => {
      observer.disconnect();
      document.removeEventListener("focusin", sync);
      document.removeEventListener("focusout", sync);
      window.visualViewport?.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", rotate);
      delete document.documentElement.dataset.keyboardOpen;
    };
  }, []);

  useEffect(() => {
    if (!helpOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => { dialog.current?.close(); previous?.focus(); };
  }, [helpOpen]);

  async function install() {
    const event = prompt.current;
    if (!event) return;
    prompt.current = null; setHasPrompt(false); setInstalling(true); setInstallFailed(false);
    trackEvent("pwa_install_requested");
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === "dismissed") trackEvent("pwa_install_dismissed");
      // The browser's appinstalled event, not a dismissed/accepted prompt, confirms installation.
    } catch { setInstallFailed(true); }
    finally { setInstalling(false); }
  }

  const updateNotice = notice && <aside className="pwa-update" aria-label={t("pwa.updateTitle")}>
    <p role="status">{t(`pwa.${notice.reason}`)}</p>
    <button type="button" onClick={dismissNotice}>{t("pwa.later")}</button>
  </aside>;

  return <PwaContext.Provider value={{ installed, openInstall: () => { setHelpOpen(true); trackEvent("pwa_install_help_opened"); } }}>
    {children}
    {offline && <div className="pwa-network" role="status">{t("pwa.offline")}</div>}
    {notice?.dialog ? createPortal(updateNotice, notice.dialog) : updateNotice}
    {helpOpen && <dialog ref={dialog} className="pwa-install-dialog" aria-labelledby="pwa-install-title" aria-describedby="pwa-install-description" onCancel={() => setHelpOpen(false)}>
      <button className="pwa-close" type="button" onClick={() => setHelpOpen(false)} aria-label={t("pwa.close")}><X size={22} /></button>
      <img src="/brand/icon-128.png" width="64" height="64" alt="" />
      <h2 id="pwa-install-title">{t("pwa.title")}</h2>
      <p id="pwa-install-description">{t("pwa.description")}</p>
      {installFailed && <p role="alert">{t("pwa.installUnavailable")}</p>}
      {hasPrompt && <button className="button primary" type="button" disabled={installing} onClick={() => void install()}><Download size={18} />{t("pwa.install")}</button>}
      {!hasPrompt && <ol>{(t(`pwa.steps.${platform}`, { returnObjects: true }) as string[]).map(step => <li key={step}>{step}</li>)}</ol>}
      <p className="pwa-note">{t("pwa.browserNote")}</p>
      <p className="pwa-note">{t("pwa.balanceNote")}</p>
      <button className="button secondary" type="button" onClick={() => setHelpOpen(false)}>{t("pwa.done")}</button>
    </dialog>}
  </PwaContext.Provider>;
}

export function PwaInstallButton() {
  const { installed, openInstall } = useContext(PwaContext);
  const { t } = useTranslation();
  if (installed) return null;
  return <button type="button" className="pwa-footer-install" onClick={openInstall}>{t("pwa.install")}</button>;
}
