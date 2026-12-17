import { useTranslation } from "react-i18next";
import { CallData } from "./CallData";
import { site, pageUpdated } from "../lib/site";
export type LegalKind = "privacy" | "terms";
export { pageHead as legalHead } from "../lib/seo";
export function LegalPage({ kind }: { kind: LegalKind }) {
  const { t, i18n } = useTranslation();
  const sections = t(`legal.${kind}.sections`, { returnObjects: true }) as {
    title: string;
    body: string;
  }[];
  return (
    <article className="legal-document">
      <h1>{t(`legal.${kind}.title`)}</h1>
      <p className="legal-updated">
        {t("legal.updated", {
          date: new Intl.DateTimeFormat(i18n.language, {
            dateStyle: "long",
            timeZone: "UTC",
          }).format(new Date(`${pageUpdated(`/${kind}`)}T00:00:00Z`)),
        })}
      </p>
      <p className="legal-intro">{t(`legal.${kind}.intro`)}</p>
      {kind === "privacy" && <a href="#manage-data">{t("parents.privacyAndData")}</a>}
      {sections.map((section, i) => (
        <section key={i}>
          <h2>{section.title}</h2>
          <p>{section.body}</p>
        </section>
      ))}
      <section>
        <h2>{t("legal.contactTitle")}</h2>
        <p>
          {t("legal.contactText")}{" "}
          <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
        </p>
      </section>
      {kind === "privacy" && <CallData />}
    </article>
  );
}
