import { createFileRoute } from "@tanstack/react-router";
import { Trans, useTranslation } from "react-i18next";
import { useEffect, useRef } from "react";
import { ArrowRight, Gift } from "lucide-react";
import { PineGarland } from "../components/SeasonalAtmosphere";
import { CallProviderCredits } from "../components/CallProviderCredits";
import { ProductGuide } from "../components/ProductGuide";
import { GiftForm } from "../components/GiftForm";
import { pageHead } from "../lib/seo";
import { useAvatarPreload } from "../lib/use-avatar-preload";
import { trackEvent } from "../lib/product-tracking";
import heroMobile from "../assets/hero-mobile.avif";
import heroDesktop from "../assets/hero-desktop.avif";
import heroSantaPhoneSmall from "../assets/hero-santa-phone-360.avif";
import heroSantaPhoneLarge from "../assets/hero-santa-phone-640.avif";
import "../hero.css";
import "../gift.css";

export const Route = createFileRoute("/")({
  head: ctx => {
    const head = pageHead("home", ctx);
    return { ...head, links: [...head.links,
      { rel: "preload", as: "image", type: "image/avif", href: heroMobile, media: "(max-width: 767px)", fetchPriority: "high" },
      { rel: "preload", as: "image", type: "image/avif", href: heroDesktop, media: "(min-width: 768px)", fetchPriority: "high" },
    ] };
  },
  component: Home,
});

function HeroPhone() {
  const phone = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const hitArea = phone.current;
    if (!hitArea) return;

    const canTilt = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    let frame = 0;
    let pointerX = 0;
    let pointerY = 0;
    const angle = (fraction: number) => Math.max(-3, Math.min(3, (fraction * 2 - 1) * 3));

    const reset = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      delete hitArea.dataset.tilting;
      hitArea.style.removeProperty("--phone-tilt-x");
      hitArea.style.removeProperty("--phone-tilt-y");
    };

    const update = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || !canTilt.matches) return;
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (frame) return;

      frame = requestAnimationFrame(() => {
        frame = 0;
        const bounds = hitArea.getBoundingClientRect();
        const x = -angle((pointerY - bounds.top) / bounds.height);
        const y = angle((pointerX - bounds.left) / bounds.width);
        hitArea.style.setProperty("--phone-tilt-x", `${x.toFixed(1)}deg`);
        hitArea.style.setProperty("--phone-tilt-y", `${y.toFixed(1)}deg`);
        hitArea.dataset.tilting = "";
      });
    };

    hitArea.addEventListener("pointermove", update);
    hitArea.addEventListener("pointerleave", reset);
    hitArea.addEventListener("pointercancel", reset);
    canTilt.addEventListener("change", reset);
    return () => {
      reset();
      hitArea.removeEventListener("pointermove", update);
      hitArea.removeEventListener("pointerleave", reset);
      hitArea.removeEventListener("pointercancel", reset);
      canTilt.removeEventListener("change", reset);
    };
  }, []);

  return (
    <div ref={phone} className="gift-hero-phone">
      <img
        src={heroSantaPhoneSmall}
        srcSet={`${heroSantaPhoneSmall} 360w, ${heroSantaPhoneLarge} 640w`}
        sizes="(max-width: 767px) clamp(84px, 14svh, 120px), (max-width: 1000px) 150px, min(16.25vw, 208px)"
        width="360"
        height="793"
        alt=""
      />
    </div>
  );
}

function Home() {
  useAvatarPreload();
  const { t } = useTranslation();
  useEffect(() => {
    trackEvent("experience_view", { page: "home" });
  }, []);
  return <>
    <section className="christmas-hero santa-hero gift-hero" aria-labelledby="welcome-title">
      <picture className="hero-picture" aria-hidden="true">
        <source media="(max-width: 767px)" type="image/avif" srcSet={heroMobile} />
        <source media="(min-width: 768px)" type="image/avif" srcSet={heroDesktop} />
        <source media="(max-width: 767px)" srcSet="/images/north-pole-mobile-768.webp" />
        <img src="/images/north-pole-1200.webp" width="1200" height="800" alt="" fetchPriority="high" />
      </picture>
      <PineGarland />
      <div className="hero-copy">
        <h1 id="welcome-title">
          <Trans i18nKey="gift.home.title" components={{ lineBreak: <br />, emphasis: <em /> }} />
        </h1>
        <p>
          <span className="gift-hero-mobile-intro">{t("gift.home.mobileIntro")}</span>
          <span className="gift-hero-full-intro">{t("gift.home.body")}</span>
        </p>
        <div className="gift-hero-actions">
          <a href="#send-a-call" className="button hero-button gift-hero-send" onClick={() => trackEvent("home_cta_click", { cta: "send_gift", placement: "hero" })}>
            <Gift size={19} aria-hidden="true" /> {t("gift.home.sendCta")} <ArrowRight size={18} aria-hidden="true" />
          </a>
          <CallProviderCredits />
        </div>
        <HeroPhone />
      </div>
    </section>
    <section className="family-steps" aria-label={t("gift.home.stepsLabel")}>
      {(t("gift.home.steps", { returnObjects: true }) as { title: string; body: string }[]).map((step, index) => <div key={step.title}><span aria-hidden="true">{index + 1}</span><p><strong>{step.title}</strong><small>{step.body}</small></p></div>)}
    </section>
    <GiftForm />
    <ProductGuide compact />
  </>;
}
