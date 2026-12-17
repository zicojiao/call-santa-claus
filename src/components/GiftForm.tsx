import { GiftReviewOffer } from "./GiftReviewOffer";
import { useTranslation } from "react-i18next";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Cake, Gift as GiftIcon, Hand, Heart, Settings2, ShieldCheck,
  Sparkles, Star, TreePine,
} from "lucide-react";
import { request, RequestError } from "../lib/api-client";
import { trackEvent } from "../lib/product-tracking";
import { knownQa } from "../lib/browser-qa";
import { isUiLocale, uiLocales, type UiLocale } from "../i18n";
import {
  GIFT_LIMITS, GIFT_OCCASIONS, GIFT_TOPICS, giftProblems, giftScript, normalizeGift, shortGiftUrl,
  type Gift, type GiftOccasion, type GiftProblem, type GiftTextField, type GiftTopic, type Translate,
} from "../lib/gift";
import { GIFT_HISTORY_DRAFT, hasDraft, peekDraft, saveDraft, takeDraft } from "../lib/gift-share";
import { returnPath, senderOptions, senderSignedOut, type SenderOptions } from "../lib/auth-client";
import { useGiftTranslator } from "../lib/gift-i18n";
import { GIFT_RELATIONS, relationWord, restoreRelation, type RelationChoice } from "../lib/gift-form";
import { MyGifts, GiftListLoading } from "./MyGifts";
import { Select } from "./ui/select";
import { ChoiceGroup } from "./ui/radio-group";
import { Field, describedBy } from "./ui/field";
import { Collapsible } from "./ui/collapsible";
import { GiftSignIn, type SignInMethod } from "./GiftSignIn";
import { SharePanel, type ShareReady } from "./SharePanel";

type Draft = Omit<Gift, "lang">;
type Created = { token: string; id: string; shortId: string; expires: number; voice: boolean; live: boolean; via?: "direct" | "recipient" };
type Ready = ShareReady & { shareT: Translate };
/** What survives the sign-in round trip. `relationChoice` is absent in drafts saved before chips existed. */
type SavedDraft = { draft: Draft; lang: UiLocale; relationChoice?: RelationChoice; signIn?: SignInMethod };
const emptyDraft: Draft = { name: "", from: "", relation: "", topic: "wish", detail: "", occasion: "christmas" };
const TOPIC_ICONS: Record<GiftTopic, ReactNode> = { wish: <Star size={18} />, proud: <Heart size={18} />, cheer: <Sparkles size={18} /> };
const OCCASION_ICONS: Record<GiftOccasion, ReactNode> = { christmas: <TreePine size={15} />, birthday: <Cake size={15} />, hello: <Hand size={15} /> };

/** Sender form. It can be filled in anonymously; creating the link needs a sign-in. */
export function GiftForm() {
  const { t, i18n } = useTranslation();
  const formId = useId();
  const requestId = useRef("");
  const listingSignIn = useRef(false);
  const submitRef = useRef<HTMLButtonElement>(null);
  const listSignInRef = useRef<HTMLButtonElement>(null);
  const current: UiLocale = isUiLocale(i18n.resolvedLanguage) ? i18n.resolvedLanguage : "en";
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [relationChoice, setRelationChoice] = useState<RelationChoice>("");
  const [lang, setLang] = useState<UiLocale>(current);
  const [problems, setProblems] = useState<GiftProblem[]>([]);
  const [errorKey, setErrorKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<Ready | null>(null);
  const [options, setOptions] = useState<SenderOptions | null>(null);
  const [sessionFailed, setSessionFailed] = useState(false);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [askSignIn, setAskSignIn] = useState(false);
  const [mineSignIn, setMineSignIn] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [refreshMine, setRefreshMine] = useState(0);
  useEffect(() => {
    if (remaining !== 0) return;
    const refresh = () => setRefreshMine(value => value + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [remaining]);
  const [signInNotice, setSignInNotice] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const giftT = useGiftTranslator(lang);
  const sectionRef = useRef<HTMLElement>(null);
  const started = useRef(false);
  /** First edit of the form (any field or choice), once per page. */
  const markStarted = () => { if (!started.current) { started.current = true; trackEvent("gift_form_start", { placement: "gift_form" }); } };
  const problemFor = (field: GiftTextField) => problems.find(p => p.field === field);
  const changed = () => { requestId.current = ""; setProblems([]); setErrorKey(""); };
  const update = (patch: Partial<Draft>) => { changed(); markStarted(); setDraft(d => ({ ...d, ...patch })); };
  // The chip is shown in the page language; Santa says it in the gift's language.
  const relationIn = (translate: Translate | null) => relationWord(relationChoice, draft.relation ?? "", translate ?? (t as unknown as Translate));
  const gift = normalizeGift({ ...draft, relation: relationIn(giftT.t), lang });
  const buildGift = async () => normalizeGift({ ...draft, relation: relationIn(await giftT.ready(lang)), lang });

  // The form was seen: half of it on screen, once per page.
  useEffect(() => {
    const clearSender = () => {
      setRemaining(null);
      setOptions(previous => previous && { ...previous, user: null });
      setReady(null);
    };
    window.addEventListener(senderSignedOut, clearSender);
    return () => window.removeEventListener(senderSignedOut, clearSender);
  }, []);
  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { observer.disconnect(); trackEvent("gift_form_view", { placement: "gift_form" }); }
    }, { threshold: 0.25 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    const restore = (saved: SavedDraft) => {
      const relation = restoreRelation(saved);
      setDraft({ ...emptyDraft, ...saved.draft, relation: relation.custom });
      setRelationChoice(relation.choice);
      setLang(saved.lang);
      setMoreOpen(saved.draft.occasion !== "christmas" || saved.lang !== current);
    };
    // The saved gift as Santa will say it, relation word in the gift's language.
    const savedGift = async (saved: SavedDraft) => {
      const relation = restoreRelation(saved);
      const translate = await giftT.ready(saved.lang);
      return normalizeGift({ ...saved.draft, relation: relationWord(relation.choice, relation.custom, translate), lang: saved.lang });
    };
    const url = new URL(location.href);
    const resume = url.searchParams.get("resume");
    const resuming = resume === "gift";
    const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
    const historyDraft = (resume === "history" || (nav?.type === "back_forward" && !resuming))
      ? takeDraft<SavedDraft>(undefined, GIFT_HISTORY_DRAFT)
      : null;
    if (historyDraft) restore(historyDraft);
    listingSignIn.current = !resuming && (resume === "history" || !!historyDraft || url.hash === "#my-gifts");
    if (resume === "history") {
      for (const param of ["resume", "error", "error_description"]) url.searchParams.delete(param);
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    }

    void senderOptions().then(async next => {
      if (!active) return;
      setOptions(next);
      if (!resuming) {
        // Back from Google without the back/forward cache: the page reloads, so restore the
        // form from the sign-in draft and offer sign-in again.
        const back = nav?.type === "back_forward" && (next.google || next.email) && !next.user && !listingSignIn.current ? peekDraft<SavedDraft>() : null;
        if (back) {
          restore(back);
          trackEvent("signin_return_without_login", { method: back.signIn ?? "google", placement: "gift_form" });
          setAskSignIn(true);
        }
        return;
      }
      // Better Auth sends a cancelled or failed Google sign-in back with ?error=…
      const failed = url.searchParams.has("error");
      for (const param of ["resume", "error", "error_description"]) url.searchParams.delete(param);
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
      const saved = takeDraft<SavedDraft>();
      if (!saved) return;
      restore(saved);
      if (next.user) {
        if (saved.signIn) trackEvent("signin_success", { method: saved.signIn, placement: "gift_form" });
        void create(await savedGift(saved), next);
      } else if (next.google || next.email) {
        // Back without an account: keep the form and offer sign-in again.
        trackEvent("signin_return_without_login", { method: saved.signIn ?? "google", placement: "gift_form" });
        if (failed) setSignInNotice(t("gift.form.googleCancelled"));
        setAskSignIn(true);
      }
    }).catch(() => { if (active) setSessionFailed(true); });
    // An emailed link may sign in from another tab: on return, finish the saved gift here.
    const returned = () => {
      if (listingSignIn.current || !hasDraft()) return;
      void senderOptions().then(async next => {
        if (!active || !next.user || listingSignIn.current) return;
        setOptions(next);
        const pending = takeDraft<SavedDraft>();
        if (!pending) return;
        if (pending.signIn) trackEvent("signin_success", { method: pending.signIn, placement: "gift_form" });
        restore(pending); void create(await savedGift(pending), next);
      }).catch(() => {});
    };
    window.addEventListener("focus", returned);
    return () => { active = false; window.removeEventListener("focus", returned); };
  }, [sessionAttempt]);

  // Magic links can complete in another tab. Listing gifts never consumes a creation draft.
  useEffect(() => {
    if (!mineSignIn) return;
    let active = true;
    const refreshSession = () => {
      void senderOptions().then(next => {
        if (!active || !next.user) return;
        setOptions(next);
        setMineSignIn(false);
      }).catch(() => {});
    };
    window.addEventListener("focus", refreshSession);
    return () => {
      active = false;
      window.removeEventListener("focus", refreshSession);
    };
  }, [mineSignIn]);

  async function create(next: Gift, sender = options) {
    const found = giftProblems(next);
    setProblems(found);
    if (found.length) { document.getElementById(`${formId}-${found[0].field}`)?.focus(); return; }
    if (!sender) return;
    const requiresSignIn = sender.google || sender.email;
    if (requiresSignIn && !sender.user) { setSignInNotice(""); setAskSignIn(true); trackEvent("gift_signin_prompt", { placement: "gift_form" }); return; }
    setBusy(true); setErrorKey("");
    try {
      requestId.current ||= crypto.randomUUID();
      // A gift made from a received gift's "send one too" link; the server checks and keeps the link.
      const created = await request<Created>("/gift/create", { ...next, requestId: requestId.current, ...(knownQa() ? { qa: true } : {}) }, t);
      const url = shortGiftUrl(location.origin, next.lang, created.shortId);
      const shareT = await giftT.ready(next.lang);
      setReady({ ...created, gift: next, url, shareT });
      setAskSignIn(false); setRefreshMine(n => n + 1);
      trackEvent("gift_created", { gift: created.id, placement: "gift_form", lang: next.lang, occasion: next.occasion, topic: next.topic, via: created.via ?? "direct" });
      requestAnimationFrame(() => document.getElementById(`${formId}-ready`)?.focus());
    } catch (e) {
      if (e instanceof RequestError && e.status === 401 && requiresSignIn) { setOptions(o => o && { ...o, user: null }); setAskSignIn(true); }
      else if (e instanceof RequestError && e.status === 429) {
        if (e.errorKey === "gift.errors.accountLimit") setRemaining(0);
        trackEvent("gift_quota_blocked", { placement: "gift_form", scope: e.errorKey === "gift.errors.accountLimit" ? "account" : "network" });
        setErrorKey(e.errorKey);
      }
      else setErrorKey(e instanceof RequestError ? e.errorKey : "common.somethingWentWrongPleaseTryAgain");
    } finally { setBusy(false); }
  }

  const saved = (signIn?: SignInMethod): SavedDraft => ({ draft, lang, relationChoice, signIn });
  /** Keep the form for the sign-in round trip; null when the browser refuses storage. */
  const prepareSignIn = (method: SignInMethod) => {
    listingSignIn.current = false;
    return saveDraft(saved(method)) ? returnPath(location.pathname, location.search, "#send-a-call") : null;
  };


  const fieldId = (name: GiftTextField) => `${formId}-${name}`;
  const errorText = (name: GiftTextField) => {
    const problem = problemFor(name);
    return problem ? t(`gift.errors.${problem.reason}`, { max: GIFT_LIMITS[name] }) : undefined;
  };
  const textInput = (name: GiftTextField, placeholder: string, hint?: string, extra?: { enterKeyHint?: "next" | "done"; autoFocus?: boolean }) => {
    const id = fieldId(name), problem = errorText(name);
    return <input id={id} className="ui-input" value={draft[name] ?? ""} maxLength={GIFT_LIMITS[name]} autoComplete="off" spellCheck={name === "detail"}
      placeholder={placeholder} aria-invalid={!!problem} aria-describedby={describedBy(id, problem, hint)} enterKeyHint={extra?.enterKeyHint}
      autoFocus={extra?.autoFocus} onChange={e => update({ [name]: e.target.value })} />;
  };
  const languageLabel = uiLocales.find(l => l.code === lang)?.label ?? lang;
  // A live preview with sample names until the sender types their own.
  const sample = normalizeGift({ ...gift, name: gift.name || t("gift.form.namePlaceholder"), from: gift.from || t("gift.form.fromPlaceholder") });
  const previewText = giftT.t ? giftScript(giftT.t, sample) : "";
  const usesSample = !gift.name || !gift.from;
  const preview = <div className="gift-bubble-wrap">
    <div className="gift-bubble-head">
      <img src="/images/santa-192-v2.avif?v=spatius-smile" width={40} height={40} alt="" />
      <span>{t("gift.form.previewTitle")}</span>
    </div>
    <blockquote className="gift-bubble" lang={lang} aria-live="off">{previewText || "…"}</blockquote>
    <p className="gift-bubble-note">{t(usesSample ? "gift.form.previewSample" : "gift.form.previewNote")}</p>
  </div>;

  const draftChanged = busy || lang !== current || !!relationChoice ||
    Object.keys(emptyDraft).some(key => draft[key as keyof Draft] !== emptyDraft[key as keyof Draft]);

  const guestMode = !!options && !options.google && !options.email;
  const canManageGifts = guestMode || !!options?.user;
  const exhausted = canManageGifts && remaining === 0;
  const needsReview = exhausted && !guestMode;

  return <section ref={sectionRef} className="gift-section" data-pwa-hold={!!ready || undefined} id="send-a-call" aria-labelledby={`${formId}-title`}>
    <header className="gift-section-head">
      <p className="eyebrow"><GiftIcon size={14} aria-hidden="true" /> {t("gift.form.eyebrow")}</p>
      <h2 id={`${formId}-title`}>{t("gift.form.title")}</h2>
      <p>{t("gift.form.intro")}</p>
      {!ready && remaining !== 0 && <p>{t("gift.form.freeAllowance")}</p>}
    </header>
    {!ready && !exhausted && <div className="gift-compose">
      <form className="gift-form panel" data-pwa-draft={draftChanged || undefined} onSubmit={(e: FormEvent) => { e.preventDefault(); if (!busy) void buildGift().then(next => create(next)); }} noValidate>
        <fieldset className="gift-step">
          <legend><span className="gift-step-num" aria-hidden="true">1</span>{t("gift.form.stepFor")}</legend>
          <Field id={fieldId("name")} label={t("gift.form.name")} error={errorText("name")}>
            {textInput("name", t("gift.form.namePlaceholder"), undefined, { enterKeyHint: "next" })}
          </Field>
        </fieldset>

        <fieldset className="gift-step">
          <legend><span className="gift-step-num" aria-hidden="true">2</span>{t("gift.form.stepFrom")}</legend>
          <Field id={fieldId("from")} label={t("gift.form.from")} error={errorText("from")}>
            {textInput("from", t("gift.form.fromPlaceholder"), undefined, { enterKeyHint: "next" })}
          </Field>
          <div className="ui-field" data-invalid={errorText("relation") ? true : undefined}>
            <div className="ui-field-label-row">
              <span className="ui-label" id={`${formId}-relation-label`}>{t("gift.form.relation")}</span>
              <span className="ui-optional">{t("parents.optional")}</span>
            </div>
            <ChoiceGroup variant="chips" allowEmpty labelledBy={`${formId}-relation-label`} value={relationChoice}
              onValueChange={next => {
                changed(); markStarted(); setRelationChoice(next);
                trackEvent("gift_relation_select", { placement: "gift_form", relation: next || "none" });
                if (next === "other") requestAnimationFrame(() => document.getElementById(fieldId("relation"))?.focus());
              }}
              choices={[...GIFT_RELATIONS.map(r => ({ value: r, label: t(`gift.form.relations.${r}`) })), { value: "other" as const, label: t("gift.form.relations.other") }]} />
            {relationChoice === "other" && <div className="gift-relation-custom">
              <label className="sr-only" htmlFor={fieldId("relation")}>{t("gift.form.relationCustom")}</label>
              {textInput("relation", t("gift.form.relationPlaceholder"))}
            </div>}
            {errorText("relation") && <p className="ui-error" id={`${fieldId("relation")}-error`} role="alert">{errorText("relation")}</p>}
          </div>
        </fieldset>

        <fieldset className="gift-step">
          <legend id={`${formId}-topic-label`}><span className="gift-step-num" aria-hidden="true">3</span>{t("gift.form.stepMessage")}</legend>
          <ChoiceGroup variant="cards" labelledBy={`${formId}-topic-label`} value={draft.topic}
            onValueChange={next => { if (next && next !== draft.topic) { update({ topic: next }); trackEvent("gift_topic_select", { placement: "gift_form", topic: next }); } }}
            choices={GIFT_TOPICS.map(topic => ({ value: topic, label: t(`gift.form.topics.${topic}`), icon: TOPIC_ICONS[topic] }))} />
          <Field id={fieldId("detail")} label={t(`gift.form.detail.${draft.topic}`)} optional optionalLabel={t("parents.optional")}
            error={errorText("detail")} hint={t("gift.form.rules")} hintIcon={<ShieldCheck size={14} aria-hidden="true" />}
            counter={{ value: [...(draft.detail ?? "")].length, max: GIFT_LIMITS.detail }}>
            {textInput("detail", t(`gift.form.detailPlaceholder.${draft.topic}`), t("gift.form.rules"), { enterKeyHint: "done" })}
          </Field>
        </fieldset>

        <Collapsible className="gift-more" triggerClassName="gift-more-toggle" contentClassName="gift-more-body" open={moreOpen} onOpenChange={setMoreOpen}
          title={<><Settings2 size={16} aria-hidden="true" /><span className="gift-more-title">{t("gift.form.more")}</span>
            <span className="gift-more-summary">{t(`gift.form.occasions.${draft.occasion}`)} · <span lang={lang}>{languageLabel}</span></span></>}>
            <Field id={`${formId}-occasion`} label={t("gift.form.occasion")}>
              <ChoiceGroup variant="chips" label={t("gift.form.occasion")} value={draft.occasion} onValueChange={next => { if (next) update({ occasion: next }); }}
                choices={GIFT_OCCASIONS.map(o => ({ value: o, label: t(`gift.form.occasions.${o}`), icon: OCCASION_ICONS[o] }))} />
            </Field>
            <Field id={`${formId}-lang`} label={t("gift.form.language")} hint={t(lang === "bn" ? "gift.form.bengaliHint" : "gift.form.languageHint")}>
              <Select id={`${formId}-lang`} value={lang} describedBy={`${formId}-lang-hint`}
                onValueChange={next => { if (isUiLocale(next)) { requestId.current = ""; setLang(next); } }}
                options={uiLocales.map(l => ({ value: l.code, label: l.label, lang: l.code }))} />
            </Field>
          </Collapsible>

        <aside className="gift-preview-card gift-preview-inline" aria-label={t("gift.form.previewTitle")}>{preview}</aside>

        {errorKey && <p className="ui-notice" role="alert">
          {t(errorKey)}
        </p>}
        {options && !canManageGifts && <p className="gift-submit-note">{t("gift.form.submitNote")}</p>}
        <div className="gift-submit-bar">
          <button ref={submitRef} className="button primary gift-submit" type="submit" disabled={busy || !options} aria-busy={busy}>
            <Sparkles size={17} aria-hidden="true" /> {t(busy ? "gift.form.creating" : "gift.form.create")}
          </button>
        </div>
      </form>
      <GiftSignIn open={askSignIn && !canManageGifts && !!options} onOpenChange={open => {
        // Closed without signing in (Not now, ×, Esc or the backdrop).
        if (!open && askSignIn && !options?.user) trackEvent("signin_return_without_login", { placement: "gift_form" });
        setAskSignIn(open);
      }} google={!!options?.google} email={!!options?.email}
        notice={signInNotice} prepare={prepareSignIn} returnFocusRef={submitRef} />
      <aside className="gift-preview-card gift-preview-aside" aria-label={t("gift.form.previewTitle")}>{preview}</aside>
    </div>}
    {ready && <SharePanel exhausted={exhausted} ready={ready} giftT={ready.shareT} panelId={`${formId}-ready`}
      onAnother={() => {
        setReady(null);
        requestId.current = "";
        setDraft(d => ({ ...d, name: "", detail: "" }));
        if (needsReview) requestAnimationFrame(() => document.getElementById(`${formId}-review`)?.focus());
      }} />}
    {!ready && needsReview && <GiftReviewOffer triggerId={`${formId}-review`} />}
    <section id="my-gifts" className="my-gifts panel" aria-labelledby={`${formId}-mine`} tabIndex={-1}>
      <h3 id={`${formId}-mine`}>{t("gift.mine.title")}</h3>
      {!options && !sessionFailed && <GiftListLoading />}
      {!options && sessionFailed && <div role="alert">
        <p>{t("common.somethingWentWrongPleaseTryAgain")}</p>
        <button type="button" className="button secondary small" onClick={() => {
          setSessionFailed(false);
          setSessionAttempt(attempt => attempt + 1);
        }}>{t("offline.retry")}</button>
      </div>}
      {options && (canManageGifts
        ? <MyGifts refresh={refreshMine} onRemaining={setRemaining} />
        : <button ref={listSignInRef} type="button" className="button secondary small" onClick={() => { listingSignIn.current = true; setMineSignIn(true); }}>{t("gift.email.button")}</button>)}
    </section>
    {mineSignIn && !canManageGifts && <GiftSignIn open onOpenChange={setMineSignIn} google={!!options?.google} email={!!options?.email}
      forGiftList returnFocusRef={listSignInRef} prepare={() => saveDraft(saved(), undefined, GIFT_HISTORY_DRAFT)
        ? returnPath(location.pathname, location.search, "#my-gifts", "history") : null} />}
  </section>;
}

export type { Translate };
