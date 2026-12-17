import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ArrowUpRight } from "lucide-react";
import { Collapsible } from "./ui/collapsible";
import { site } from "../lib/site";
export function ProductGuide({ compact = false }: { compact?: boolean }) {
  const [openQuestion, setOpenQuestion] = useState<number | null>(null);
  const { t } = useTranslation();
  const steps = t("publicContent.steps", {returnObjects:true}) as {title:string;body:string}[];
  const faq = t("publicContent.faq", {returnObjects:true}) as {question:string;answer:string}[];
  return <section className={`product-guide ${compact ? "compact-guide" : ""}`}>
    {!compact && <><p className="eyebrow">{t("publicContent.eyebrow")}</p><h1>{t("publicContent.title")}</h1><p className="guide-intro">{t("publicContent.intro")}</p>
      <h2>{t("publicContent.howTitle")}</h2><ol className="guide-steps">{steps.map((step,i)=><li key={i}><h3>{step.title}</h3><p>{step.body}</p></li>)}</ol></>}
    <h2>{t(compact ? "publicContent.shortFaq" : "publicContent.faqTitle")}</h2>
    <div className="faq-list">
      {(compact ? faq.slice(0, 5) : faq).map((item, index) => (
        <Collapsible key={index} className="faq-item" title={item.question}
          open={openQuestion === index} onOpenChange={open => setOpenQuestion(open ? index : null)}>
          <p>{item.answer}</p>
        </Collapsible>
      ))}
    </div>
    {compact ? <Link to="/how-it-works" className="text-button">{t("publicContent.allQuestions")} <ArrowUpRight size={16}/></Link> : <><h2>{t("publicContent.helpTitle")}</h2><p>{t("publicContent.helpBody")}</p><p><a href={`mailto:${site.contactEmail}`}>{t("publicContent.contact")}: {site.contactEmail}</a></p><Link to="/" hash="send-a-call" className="button primary">{t("gift.home.sendCta")}</Link></>}
  </section>;
}
