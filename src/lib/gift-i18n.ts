import { useEffect, useState } from "react";
import { createLocale, loadLocaleResources, type UiLocale } from "../i18n";
import type { Translate } from "./gift";

/** A translator for the gift's language, which may differ from the page language. */
export async function giftTranslator(locale: UiLocale): Promise<Translate> {
  const instance = createLocale(locale, await loadLocaleResources(locale));
  return instance.getFixedT(instance.resolvedLanguage ?? locale) as unknown as Translate;
}

export function useGiftTranslator(locale: UiLocale) {
  const [t, setT] = useState<Translate | null>(null);
  useEffect(() => {
    let active = true;
    void giftTranslator(locale).then(next => { if (active) setT(() => next); });
    return () => { active = false; };
  }, [locale]);
  return { t, ready: giftTranslator };
}
