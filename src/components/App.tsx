import { PwaInstallButton } from "./PwaSupport";
import { SeasonalAtmosphere, PineGarland } from "./SeasonalAtmosphere";
import { AgoraRecipesCard } from "./AgoraRecipesCard";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { GiftHeaderContext, SiteHeader } from "./SiteHeader";
import { site } from "../lib/site";
import { useTranslation } from "react-i18next";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useLocation } from "@tanstack/react-router";
import {
  Sparkles,
  X,
} from "lucide-react";
import { request } from "../lib/api-client";
export { request } from "../lib/api-client";
export function useRequest() {
  const { t } = useTranslation();
  return useCallback(
    <T,>(path: string, body?: unknown) => request<T>(path, body, t),
    [t],
  );
}
export function Shell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const path = useLocation({ select: location => location.pathname });
  const receivingGift = path === "/gift" || path.startsWith("/gift/");
  const [showGiftHeader, setShowGiftHeader] = useState(false);
  return (
    <div className="app">
      <a className="skip-link" href="#main-content">{t("common.skipToContent")}</a>
      <div className="main-wrap">
        {(!receivingGift || showGiftHeader) && <SiteHeader />}
        <main id="main-content" tabIndex={-1}>
          <SeasonalAtmosphere />
          <GiftHeaderContext.Provider value={setShowGiftHeader}>{children}</GiftHeaderContext.Provider>
        </main>
        <footer className="site-footer">
          {!receivingGift && <AgoraRecipesCard />}
          <div className="footer-legal">
            <p lang="en">Call Santa Claus</p>
            <nav aria-label={t("footer.navigation")}>
              <Link to="/how-it-works">{t("footer.how")}</Link>
              <Link to="/privacy">{t("footer.privacy")}</Link>
              <Link to="/terms">{t("footer.terms")}</Link>
              <a href={`mailto:${site.contactEmail}`}>{t("footer.contact")}</a>
              <PwaInstallButton />
            </nav>
            <LanguageSwitcher />
          </div>
        </footer>
      </div>
    </div>
  );
}
export function Heading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="page-heading">
      <PineGarland />
      <p className="eyebrow">
        <Sparkles size={14} /> {eyebrow}
      </p>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  );
}
export function Modal({
  title,
  onClose,
  children,
  dismissOnBackdrop = true,
  variant,
}: {
  title: string;
  dismissOnBackdrop?: boolean;
  variant?: "call" | "preflight";
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (variant !== 'call') return;
    const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const previous = theme?.content;
    if (theme) theme.content = '#0d2925';
    return () => { if (theme && previous !== undefined) theme.content = previous; };
  }, [variant]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement;
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      before?.focus();
    };
  }, []);
  return (
    <dialog
      className={variant === "call" ? "call-dialog phone-dialog" : variant ? `${variant}-dialog` : undefined}
      ref={dialogRef}
      data-pwa-call={variant === "call" || undefined}
      aria-labelledby={titleId}
      onCancel={onClose}
      onClick={(e) => {
        if (dismissOnBackdrop && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-inner">
        <button
          className="icon-button modal-close"
          aria-label={t("common.closeDialog")}
          onClick={onClose}
        >
          <X />
        </button>
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
