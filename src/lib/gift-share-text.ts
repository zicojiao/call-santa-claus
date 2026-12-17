import type { Gift, Translate } from "./gift";
import type { OgText } from "../server/og-image";

/**
 * Words used when a gift is shared: the message, the email, the link preview and the share image.
 * All in the gift's language, because the recipient reads them. Only the child's first name and
 * the sender's name and relation appear; never the wish or message.
 */

/** How the recipient knows the sender: "Grandma May", "Mayおばあちゃん", or the name alone. */
export function senderLabel(t: Translate, gift: Pick<Gift, "from" | "relation">) {
  return gift.relation ? t("gift.share.sender", { relation: gift.relation, name: gift.from }) : t("gift.script.senderName", { name: gift.from });
}

/** The default message. The link is appended when it is sent. */
export const shareMessage = (t: Translate, gift: Gift) => t("gift.share.message", { name: gift.name, sender: senderLabel(t, gift) });

/** X counts every link as 23 characters; one more for the space before it. */
export const SHARE_MESSAGE_MAX = 200;

export function shareEmail(t: Translate, gift: Gift, message: string, url: string) {
  return {
    subject: t("gift.share.emailSubject", { name: gift.name }),
    body: [message, url, t("gift.share.emailTips", { name: gift.name }), t("gift.share.emailSignoff", { sender: senderLabel(t, gift) })].join("\n\n"),
  };
}

export const ogTitle = (t: Translate, gift: Gift) => t("gift.share.ogTitle", { name: gift.name });
export const ogDescription = (t: Translate) => t("gift.share.ogDescription") + " · powered by agora";
export const giftImageTitle = (t: Translate, recipient: string) => t("gift.share.imageTitle", { recipient });

// Bump when the gift image changes so previously shared links pick up the new art.
export const GIFT_IMAGE_VERSION = "8";
export const giftImagePath = (shortId: string) => `/og/gift/${shortId}.jpg?v=${GIFT_IMAGE_VERSION}`;

export function giftOgText(t: Translate, gift: Gift): OgText {
  return {
    eyebrow: t("gift.share.imageEyebrow") + " · powered by agora", title: giftImageTitle(t, gift.name),
    cta: t("gift.share.imageCta"), lang: gift.lang,
  };
}
