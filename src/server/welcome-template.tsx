import { Body, Button, Container, Head, Heading, Html, Preview, Text } from "react-email";
import { renderToReadableStream } from "react-dom/server";
import { fixedT, loadLocaleResources, type UiLocale } from "../i18n";
import { localizedPath } from "../lib/locale-path";
import { site } from "../lib/site";

const darkRules = `
.welcome-body { background-color:#13241e !important; }
.welcome-card { background-color:#21372d !important; border-color:#648371 !important; }
.welcome-ink { color:#f7f1de !important; }
.welcome-label { color:#c1dbcb !important; }
.welcome-link { color:#ffced2 !important; }
.welcome-button { background-color:#92243a !important; color:#ffffff !important; }
`;

export async function welcomeMessage(locale: UiLocale) {
  const t = fixedT(locale, await loadLocaleResources(locale));
  const url = site.origin + localizedPath(locale, "/") + "#send-a-call";
  const privacy = site.origin + localizedPath(locale, "/privacy");
  const subject = t("gift.welcomeEmail.subject");
  const title = t("gift.welcomeEmail.title");
  const body = t("gift.welcomeEmail.body");
  const action = t("gift.home.sendCta");
  const text = [title, body, action, url, site.contactEmail, privacy].join("\n\n");
  const email = <Html lang={locale}><Head>
    <meta name="color-scheme" content="light dark" />
    <meta name="supported-color-schemes" content="light dark" />
    <style>{`@media (prefers-color-scheme: dark) { ${darkRules} } ${darkRules.replaceAll(".welcome-", "[data-ogsc] .welcome-")}`}</style>
  </Head><Body className="welcome-body" style={{ margin: 0, padding: "32px 12px", backgroundColor: "#f7f3e8", fontFamily: "Arial, sans-serif" }}>
    <Preview>{title}</Preview>
    <Container className="welcome-card" style={{ maxWidth: 500, padding: "28px 24px", backgroundColor: "#fffdf7", border: "1px solid #ded8c8", borderRadius: 12 }}>
      <Text className="welcome-label" style={{ margin: "0 0 20px", fontWeight: 700, color: "#305c47" }}>Call Santa Claus</Text>
      <Heading className="welcome-ink" style={{ margin: "0 0 16px", fontFamily: "Georgia, serif", fontSize: 28, lineHeight: "1.2", color: "#173e30" }}>{title}</Heading>
      <Text className="welcome-ink" style={{ fontSize: 16, lineHeight: "25px", color: "#273d32" }}>{body}</Text>
      <Button className="welcome-button" href={url} style={{ margin: "6px 0 20px", backgroundColor: "#92243a", color: "#ffffff", padding: "13px 20px", fontWeight: 700, borderRadius: 8 }}>{action}</Button>
      <Text style={{ margin: 0, fontSize: 13, lineHeight: "22px" }}>
        <a className="welcome-link" style={{ color: "#744052" }} href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
        <br /><a className="welcome-link" style={{ color: "#744052" }} href={privacy}>{t("footer.privacy")}</a>
      </Text>
    </Container>
  </Body></Html>;
  const html = await new Response(await renderToReadableStream(email)).text();
  return { subject, text, html };
}
