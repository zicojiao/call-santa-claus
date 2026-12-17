import type { Translate } from "./gift";

/**
 * Common relationships offered as chips. The chip label uses the page language; the word Santa
 * says comes from the same key in the gift's language (`gift.form.relations.<key>`), so a sender on
 * the English page sending a Spanish gift picks "Grandma" and Santa says "Abuela".
 */
export const GIFT_RELATIONS = ["grandma", "grandpa", "mom", "dad", "aunt", "uncle"] as const;
export type GiftRelation = (typeof GIFT_RELATIONS)[number];
/** "" = no relationship given, "other" = the sender's own words. */
export type RelationChoice = GiftRelation | "other" | "";

export function relationWord(choice: RelationChoice, custom: string, t: Translate): string {
  if (!choice) return "";
  if (choice === "other") return custom;
  return t(`gift.form.relations.${choice}`);
}

/**
 * Restores the chip after sign-in. Drafts saved before the chips existed only have free text,
 * which comes back as "other" so nothing the sender typed is lost.
 */
export function restoreRelation(saved: { draft: { relation?: string }; relationChoice?: RelationChoice }): { choice: RelationChoice; custom: string } {
  const custom = saved.draft.relation ?? "";
  const choice = saved.relationChoice;
  if (choice === "other" || choice === "" || (choice && (GIFT_RELATIONS as readonly string[]).includes(choice))) return { choice, custom: choice === "other" ? custom : "" };
  return { choice: custom ? "other" : "", custom };
}
