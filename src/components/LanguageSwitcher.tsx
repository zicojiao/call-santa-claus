import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown, Globe } from "lucide-react";
import { useLocation } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { isUiLocale, uiLocales } from "../i18n";
import { localizedPath } from "../lib/locale-path";
import { rememberLocale } from "../lib/request-locale";

/**
 * Website language only; calls are English for now. Each language has its own URL.
 * A shadcn-style menu on Radix DropdownMenu (keyboard, typeahead and focus handling included).
 */
export function LanguageSwitcher() {
  const { t } = useTranslation();
  const label = useWebsiteLanguageLabel();
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger className="language-trigger" aria-label={`${t("common.websiteLanguage")}: ${label}`}>
        <Globe size={16} aria-hidden="true" />
        <span>{label}</span>
        <ChevronDown size={15} aria-hidden="true" className="language-chevron" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="language-menu" align="end" side="top" sideOffset={6} collisionPadding={12}>
          <LanguageMenuItems />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function useWebsiteLanguageLabel() {
  const { i18n } = useTranslation();
  return uiLocales.find(locale => locale.code === i18n.resolvedLanguage)?.label ?? "English";
}

function useWebsiteLanguage() {
  const { i18n } = useTranslation();
  const path = useLocation({ select: location => location.pathname });
  const current = isUiLocale(i18n.resolvedLanguage) ? i18n.resolvedLanguage : "en";
  function select(next: string) {
    if (!isUiLocale(next) || next === current) return;
    rememberLocale(next);
    window.location.assign(localizedPath(next, path) + window.location.search + window.location.hash);
  }
  return { current, select };
}

export function LanguageMenuItems() {
  const { t } = useTranslation();
  const { current, select } = useWebsiteLanguage();
  return <>
    <DropdownMenu.Label className="language-menu-label">{t("common.websiteLanguage")}</DropdownMenu.Label>
    <DropdownMenu.Separator className="language-menu-separator" />
    <DropdownMenu.RadioGroup
      value={current}
      onValueChange={select}
    >
      {uiLocales.map(({ code, label }) => (
        <DropdownMenu.RadioItem key={code} value={code} lang={code} className="language-menu-item">
          <DropdownMenu.ItemIndicator className="language-menu-check"><Check size={15} aria-hidden="true" /></DropdownMenu.ItemIndicator>
          {label}
        </DropdownMenu.RadioItem>
      ))}
    </DropdownMenu.RadioGroup>
  </>;
}
