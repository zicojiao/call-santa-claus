import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState } from "react";
import { Share2, Gift as GiftIcon, Trash2 } from "lucide-react";
import { request } from "../lib/api-client";
import { timeLabel } from "../lib/model";
import { dayNumber } from "../lib/gift-config";
import { giftScript, normalizeGift, shortGiftUrl } from "../lib/gift";
import type { GiftStatus as Status } from "../server/gift-ledger";
import { isUiLocale, uiLocales } from "../i18n";


import { useGiftTranslator } from "../lib/gift-i18n";
import { shareMessage } from "../lib/gift-share-text";
import { GiftShareActions } from "./SharePanel";
import { Dialog } from "./ui/dialog";

function stateOf(gift: Status, today: number) {
  return gift.expiresDay < today ? "expired" : gift.called ? "called" : gift.greetingPlayed ? "played" : gift.opened ? "opened" : "waiting";
}

function GiftCardContent({ item, sharing, url }: { item: Status; sharing: boolean; url: string }) {
  const gift = normalizeGift(item);
  const { t } = useTranslation();
  const { t: giftT } = useGiftTranslator(gift.lang);
  if (!giftT) return <GiftListLoading />;
  if (sharing && item.shortId) return <GiftShareActions ready={{ id: item.id, gift, shortId: item.shortId, url }}
    giftT={giftT} placement="gift_history" text={shareMessage(giftT, gift) + " · powered by agora"} />;
  return <section className="gift-letter">
    <img src="/images/santa-192-v2.avif?v=spatius-smile" alt="" width={52} height={52} />
    <h3>{t("gift.form.previewTitle")}</h3>
    <blockquote lang={gift.lang}>{giftScript(giftT, gift)}</blockquote>
  </section>;
}

export function GiftListLoading() {
  const { t } = useTranslation();
  return <div className="gift-list-loading" role="status" aria-busy="true" aria-label={t("gift.mine.title")}>
    <span aria-hidden="true" /><span aria-hidden="true" />
  </div>;
}

/** The sender's gifts: status, the short link again, and deletion (erases the names at once). */
export function MyGifts({ refresh, onRemaining }: { refresh: number; onRemaining?: (value: number) => void }) {
  const { t, i18n } = useTranslation();
  const [gifts, setGifts] = useState<Status[] | null>(null);
  const [limits, setLimits] = useState<{ remaining: number } | null>(null);
  const [confirming, setConfirming] = useState<Status | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const detailTrigger = useRef<HTMLButtonElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const [sharing, setSharing] = useState(false);
  const [message, setMessage] = useState("");
  const load = () => request<{ gifts: Status[]; limits: { remaining: number } }>("/gift/mine", undefined, t)
    .then(data => { setGifts(data.gifts); setLimits(data.limits); if (data.limits) onRemaining?.(data.limits.remaining); });
  useEffect(() => {
    let active = true;
    void request<{ gifts: Status[]; limits: { remaining: number } }>("/gift/mine", undefined, t)
      .then(data => { if (active) { setGifts(data.gifts); setLimits(data.limits); if (data.limits) onRemaining?.(data.limits.remaining); } })
      .catch(() => { if (active) setGifts([]); });
    return () => { active = false; };
  }, [refresh]);
  if (!gifts) return <GiftListLoading />;
  const selected = gifts.find(g => g.id === detailId);
  const today = dayNumber();
  const date = (ms: number) => new Date(ms).toLocaleDateString(i18n.resolvedLanguage, { month: "short", day: "numeric" });
  const link = (g: Status) => g.shortId && isUiLocale(g.lang) ? shortGiftUrl(location.origin, g.lang, g.shortId) : "";
  async function remove(id: string) {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(false);
    try {
      await request("/gift/delete", { id }, t);
      setGifts(current => current?.filter(gift => gift.id !== id) ?? null);
      setConfirming(null);
      setMessage(t("gift.mine.deleted"));
      await load().catch(() => {});
    } catch {
      setDeleteError(true);
    } finally {
      setDeleting(false);
    }
  }
  return <>
    {limits && <p className="fine-print">{t("gift.form.allowance", { remaining: limits.remaining })}</p>}
    {gifts.length === 0 ? <p>{t("gift.mine.empty")}</p> : <ul>
      {gifts.map(g => {
        const expired = g.expiresDay < today;
        const state = stateOf(g, today);
        return <li key={g.id}>
          <div className="my-gifts-details">
            <strong>{g.name ? t("gift.mine.forName", { name: g.name }) : t("gift.mine.unnamed")}</strong>
            {!expired && g.occasion && <span className="gift-list-theme">{t(`gift.form.occasions.${g.occasion}`)}{g.topic && ` · ${t(`gift.form.topics.${g.topic}`)}`}</span>}
            <small><span className="gift-status-badge" data-status={state}>{t(`gift.mine.${state}`)}</span>{t("gift.mine.sent", { date: date(g.created) })}{!expired && g.liveSecondsLeft > 0 ? ` · ${t("gift.mine.minutesLeft", { time: timeLabel(g.liveSecondsLeft) })}` : ""}</small>
          </div>
          <div className="my-gifts-actions">
            {link(g) && !expired && <button type="button" className="button primary small" aria-haspopup="dialog" onClick={event => {
              detailTrigger.current = event.currentTarget;
              setSharing(true);
              setDetailId(g.id);
            }}><Share2 size={16} aria-hidden="true" />{t("gift.blessing.share")}</button>}
            <button type="button" className="button secondary small" aria-haspopup="dialog" onClick={event => {
              detailTrigger.current = event.currentTarget;
              setSharing(false);
              setDetailId(g.id);
            }}>{t("gift.mine.details")}</button>
            <button type="button" className="button small gift-remove" title={t("gift.mine.deleteFor", { name: g.name ?? t("gift.mine.unnamed") })} aria-haspopup="dialog" onClick={event => {
              deleteTrigger.current = event.currentTarget;
              setDeleteError(false);
              setMessage("");
              setConfirming(g);
            }} aria-label={t("gift.mine.deleteFor", { name: g.name ?? t("gift.mine.unnamed") })}>
              <Trash2 size={17} aria-hidden="true" />
            </button>
          </div>
        </li>;
      })}
    </ul>}
    {selected && <Dialog open className="gift-history-dialog" title={selected.name ? t("gift.mine.forName", { name: selected.name }) : t("gift.mine.unnamed")}
      icon={<GiftIcon size={20} />} description={t(sharing ? "gift.blessing.share" : "gift.mine.details")} closeLabel={t("common.closeDialog")}
      onOpenChange={open => { if (!open) setDetailId(null); }}
      onCloseAutoFocus={event => { event.preventDefault(); detailTrigger.current?.focus(); }}>
      {selected.expiresDay >= today && link(selected) && <GiftCardContent key={selected.id} item={selected} sharing={sharing} url={link(selected)} />}
      {!sharing && <>
        <div className="gift-detail-summary">
          <span className="gift-status-badge" data-status={stateOf(selected, today)}>{t(`gift.mine.${stateOf(selected, today)}`)}</span>
          <span>{t("gift.mine.sent", { date: date(selected.created) })}</span>
          {selected.expiresDay >= today && <span>{t("gift.mine.minutesLeft", { time: timeLabel(selected.liveSecondsLeft) })}</span>}
        </div>
        {selected.from && selected.expiresDay >= today && <dl className="gift-detail-fields">
          <dt>{t("gift.form.from")}</dt><dd>{selected.from}</dd>
          {selected.relation && <><dt>{t("gift.form.relation")}</dt><dd>{selected.relation}</dd></>}
          {selected.occasion && <><dt>{t("gift.form.occasion")}</dt><dd>{t(`gift.form.occasions.${selected.occasion}`)}</dd></>}
          {selected.lang && <><dt>{t("gift.form.language")}</dt><dd>{uiLocales.find(l => l.code === selected.lang)?.label ?? selected.lang}</dd></>}
          {selected.topic && <><dt>{t("gift.form.topic")}</dt><dd>{t(`gift.form.topics.${selected.topic}`)}</dd></>}
          {selected.detail && <><dt>{t("gift.ready.message")}</dt><dd>{selected.detail}</dd></>}
        </dl>}
        {link(selected) && selected.expiresDay >= today && <button type="button" className="button primary" onClick={() => setSharing(true)}><Share2 size={16} />{t("gift.blessing.share")}</button>}
      </>}
    </Dialog>}
    {confirming && <Dialog open title={t("gift.mine.deleteFor", { name: confirming.name ?? t("gift.mine.unnamed") })}
      description={t("gift.mine.deleteConfirm", { name: confirming.name ?? "" })}
      closeLabel={t("common.closeDialog")} icon={<Trash2 size={20} />}
      onOpenChange={open => { if (!open && !deleting) setConfirming(null); }}
      onCloseAutoFocus={event => {
        event.preventDefault();
        const target = deleteTrigger.current;
        (target?.isConnected ? target : document.getElementById("my-gifts"))?.focus();
      }}>
      {deleteError && <p className="ui-notice" role="alert">{t("gift.mine.deleteFailed")}</p>}
      <div className="gift-delete-actions">
        <button type="button" className="button secondary" disabled={deleting} onClick={() => setConfirming(null)}>{t("gift.form.cancel")}</button>
        <button type="button" className="button danger" disabled={deleting} aria-busy={deleting} onClick={() => void remove(confirming.id)}>
          <Trash2 size={16} aria-hidden="true" /> {t("gift.mine.delete")}
        </button>
      </div>
    </Dialog>}
    {message && <p role="status" className="fine-print">{message}</p>}
    <p className="fine-print">{t("gift.mine.storedNames")}</p>
  </>;
}
