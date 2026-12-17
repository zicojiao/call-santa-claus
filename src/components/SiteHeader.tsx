import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Link, useLocation } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Gift, Globe, LogOut, Menu } from "lucide-react";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { senderOptions, senderSignedOut, signOut, type SenderOptions } from "../lib/auth-client";
import { trackEvent } from "../lib/product-tracking";
import { toast } from "sonner";
import { LanguageMenuItems, useWebsiteLanguageLabel } from "./LanguageSwitcher";
import { AgoraRecipesHeaderLink } from "./AgoraRecipesCard";
import "../site-header.css";

const exactPage = { exact: true, includeSearch: false };
const exactSection = { ...exactPage, includeHash: true };
const trackSend = () => trackEvent("gift_form_nav_click", { placement: "header" });

export const GiftHeaderContext = createContext<((visible: boolean) => void) | null>(null);

export function useGiftSiteHeader() {
  const setVisible = useContext(GiftHeaderContext);
  useLayoutEffect(() => {
    setVisible?.(true);
    return () => setVisible?.(false);
  }, [setVisible]);
}

export function SiteHeader() {
  const { t } = useTranslation();
  const locationKey = useLocation({ select: location => location.href });
  const onHome = useLocation({ select: location => location.pathname === "/" });
  const headerRef = useRef<HTMLElement>(null);

  const [user, setUser] = useState<SenderOptions["user"]>();

  useEffect(() => {
    let version = 0;
    function refresh() {
      const current = ++version;
      void senderOptions().then(options => {
        if (version === current) setUser(options.user);
      }).catch(() => {
        if (version === current) setUser(null);
      });
    }
    function clear() {
      ++version;
      setUser(null);
    }
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener(senderSignedOut, clear);
    return () => {
      ++version;
      window.removeEventListener("focus", refresh);
      window.removeEventListener(senderSignedOut, clear);
    };
  }, []);

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--site-header-height", `${header.getBoundingClientRect().height}px`);
    let focusFrame = 0;
    const revealFocus = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !target.closest("#main-content, .site-footer")) return;
      cancelAnimationFrame(focusFrame);
      // Browsers may leave a focused control under the header if it was already in the viewport.
      focusFrame = requestAnimationFrame(() => {
        if (document.activeElement !== target || !target.matches(":focus-visible") || target.tabIndex < 0) return;
        const bounds = target.getBoundingClientRect();
        if (bounds.bottom > 0 && bounds.top < header.getBoundingClientRect().bottom) {
          target.scrollIntoView({ block: "start", behavior: "instant" });
        }
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header, { box: "border-box" });
    document.addEventListener("focusin", revealFocus);
    return () => {
      document.removeEventListener("focusin", revealFocus);
      cancelAnimationFrame(focusFrame);
      observer.disconnect();
      root.style.removeProperty("--site-header-height");
    };
  }, []);

  return <header className="site-header" ref={headerRef}>
    <div className="site-header-inner">
      <Link to="/" className="site-brand" activeOptions={exactSection}>
        <img src="/brand/logo-128-v2.webp" fetchPriority="low" width={36} height={36} alt="" />
        <span>{t("common.callSantaClaus")}</span>
      </Link>
      <AgoraRecipesHeaderLink />
      <div className="site-header-actions">
        <nav className="site-gift-links" aria-label={t("common.mainNavigation")}>
          <Link to="/" hash="send-a-call" reloadDocument={onHome} search={onHome ? true : undefined} activeOptions={exactSection} className="site-nav-link" onClick={trackSend}>
            <Gift size={17} aria-hidden="true" /> {t("gift.home.sendCta")}
          </Link>
        </nav>
        {user === undefined
          ? <span className="site-menu-skeleton" aria-hidden="true" />
          : <SiteMenu key={locationKey} user={user} onHome={onHome} />}
      </div>
    </div>
  </header>;
}

function SiteMenu({ user, onHome }: { user: SenderOptions["user"]; onHome: boolean }) {
  const { t } = useTranslation();
  const language = useWebsiteLanguageLabel();
  const [failedImage, setFailedImage] = useState<string>();
  const name = user?.name.trim() || user?.email || "";
  const scrollToGiftOnClose = useRef(false);
  const languageTrigger = useRef<HTMLDivElement>(null);
  const [languagesOpen, setLanguagesOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  async function logout() {
    setSigningOut(true);
    try { await signOut(); }
    catch { toast.error(t("common.somethingWentWrongPleaseTryAgain")); }
    finally { setSigningOut(false); }
  }
  function returnToMenu() {
    languageTrigger.current?.focus();
    setLanguagesOpen(false);
  }
  return <DropdownMenu.Root modal={false}>
    <DropdownMenu.Trigger className="site-menu-trigger" aria-label={[t("common.mainNavigation"), name].filter(Boolean).join(", ")}>
      {user ? <span className="site-user-avatar" aria-hidden="true">
        {user.image && user.image !== failedImage
          ? <img src={user.image} alt="" referrerPolicy="no-referrer" onError={() => setFailedImage(user.image ?? undefined)} />
          : Array.from(name)[0]?.toLocaleUpperCase()}
      </span> : <Menu size={22} aria-hidden="true" />}
    </DropdownMenu.Trigger>
    <DropdownMenu.Portal>
      <DropdownMenu.Content className="language-menu site-menu" align="end" sideOffset={8} collisionPadding={12}
        onCloseAutoFocus={event => {
          if (!scrollToGiftOnClose.current) return;
          scrollToGiftOnClose.current = false;
          const form = document.getElementById("send-a-call");
          if (form) {
            event.preventDefault();
            form.scrollIntoView({ block: "start" });
          }
        }}>
        {user && <DropdownMenu.Label className="language-menu-label site-user-name">{name}</DropdownMenu.Label>}
        <DropdownMenu.Item asChild>
          <Link to="/" hash="send-a-call" reloadDocument={onHome} search={onHome ? true : undefined} activeOptions={exactSection} className="site-menu-link site-menu-gift" onClick={event => {
            scrollToGiftOnClose.current = onHome && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
            trackSend();
          }}>
            <Gift size={18} aria-hidden="true" /> {t("gift.home.sendCta")}
          </Link>
        </DropdownMenu.Item>
        <DropdownMenu.Sub open={languagesOpen} onOpenChange={setLanguagesOpen}>
          <DropdownMenu.SubTrigger ref={languageTrigger} className="site-menu-link site-menu-language">
            <Globe size={18} aria-hidden="true" /> <span>{t("common.websiteLanguage")}</span>{" "}
            <span className="site-menu-meta">{language}</span> <ChevronRight size={16} aria-hidden="true" />
          </DropdownMenu.SubTrigger>
          <DropdownMenu.Portal>
            <DropdownMenu.SubContent className="language-menu site-language-submenu" collisionPadding={12}
              sideOffset={languageTrigger.current && window.innerWidth < 600 ? -languageTrigger.current.offsetWidth : 4}
              onKeyDown={event => {
                if (event.key !== "Escape" || event.defaultPrevented) return;
                event.preventDefault();
                returnToMenu();
              }}
              onEscapeKeyDown={event => { event.preventDefault(); returnToMenu(); }}>
              <DropdownMenu.Item className="site-menu-link site-menu-back" onSelect={event => { event.preventDefault(); returnToMenu(); }}>
                <ChevronLeft size={16} aria-hidden="true" /> {t("common.mainNavigation")}
              </DropdownMenu.Item>
              <LanguageMenuItems />
            </DropdownMenu.SubContent>
          </DropdownMenu.Portal>
        </DropdownMenu.Sub>
        {user && <DropdownMenu.Item className="site-menu-link site-menu-logout" disabled={signingOut} onSelect={() => void logout()}>
          <LogOut size={18} aria-hidden="true" /> {t("gift.account.signOut")}
        </DropdownMenu.Item>}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>;
}
