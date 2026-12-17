import { z } from "zod";
import { characterIds } from "./model";
import { GIFT_LIMITS, GIFT_OCCASIONS, GIFT_TOPICS } from "./gift";
import { supportedLocales } from "./ui-locales";
export const childSchema = z.object({
  id: z.string().max(64),
  name: z.string().trim().min(1).max(30),
  age: z.number().int().min(3).max(17).optional(),
  wish: z.string().max(250),
  deed: z.string().max(250),
});
export type Child = z.infer<typeof childSchema>;
export const callSchema = z.object({
  character: z.enum(characterIds),
  mode: z.enum(["voice", "video"]).optional(),
  children: z.array(childSchema).max(4),
  // A call answered from a gift link: who arranged it and what the recorded greeting said.
  gift: z.object({
    lang: z.enum(supportedLocales),
    relation: z.string().max(GIFT_LIMITS.relation).optional(),
    from: z.string().trim().min(1).max(GIFT_LIMITS.from),
    topic: z.enum(GIFT_TOPICS),
    occasion: z.enum(GIFT_OCCASIONS),
    detail: z.string().trim().max(GIFT_LIMITS.detail),
  }).strict().optional(),
  /** Server-only: a gift call that opens with the personal greeting (see liveGreeting). */
  spokenGreeting: z.string().max(1200).optional(),
  // Calls are English-only until other languages pass real voice testing; old stored choices fall back to English.
  language: z.literal("en").catch("en"),
});
export type CallInput = z.infer<typeof callSchema>;
