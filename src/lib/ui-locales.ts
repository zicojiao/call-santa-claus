import labels from "./ui-locales.json" with { type: "json" };

export const defaultLocale = "en";
export type UiLocale = keyof typeof labels;
export const supportedLocales = Object.keys(labels) as UiLocale[];
export const uiLocales = supportedLocales.map(code => ({ code, label: labels[code] }));
