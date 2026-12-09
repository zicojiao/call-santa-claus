import policy from "./demo-policy.json";
import en from "../locales/en.json";
import type { TFunction } from "i18next";
import { defaultT } from "../i18n";
export type { Child, CallInput } from "./schema";
export const characterIds = ["santa", "mrs-claus", "comet"] as const;
export type CharacterId = (typeof characterIds)[number];
export const getCharacters = (t: TFunction) => [
  {
    id: "santa" as const,
    name: t("characters.santa.name"),
    short: t("characters.santa.short"),
    image: "/images/santa.webp",
    tag: t("characters.santa.tag"),
    description: t("characters.santa.description"),
    greeting: t("characters.santa.greeting"),
    color: "#863b36",
    limit: policy.voiceMaxSeconds.santa,
  },
  {
    id: "mrs-claus" as const,
    name: t("characters.mrsClaus.name"),
    short: t("characters.mrsClaus.short"),
    image: "/images/mrs-claus.webp",
    tag: t("characters.mrsClaus.tag"),
    description: t("characters.mrsClaus.description"),
    greeting: t("characters.mrsClaus.greeting"),
    color: "#687252",
    limit: policy.voiceMaxSeconds["mrs-claus"],
  },
  {
    id: "comet" as const,
    name: t("characters.comet.name"),
    short: t("characters.comet.short"),
    image: "/images/comet.webp",
    tag: t("characters.comet.tag"),
    description: t("characters.comet.description"),
    greeting: t("characters.comet.greeting"),
    color: "#af7346",
    limit: policy.voiceMaxSeconds.comet,
  },
];
// Server prompts use the fixed English catalog; UI passes its own translator.
export const characters = getCharacters(defaultT);
export type Receipt = {
  id: string;
  character: CharacterId;
  started: number;
  seconds: number;
};
export type Account = {
  santaVideo?: { maxSeconds: number; spatius: NonNullable<CallSession["spatius"]> };
  callLimit?: import("./call-quota").CallLimit;
  seconds: number;
  history: Receipt[];
  paymentAvailable: boolean;
  active: boolean;
};
export type CallSession = {
  mode?: "voice" | "video";
  spatius?: { appId: string; avatarId: string };
  mediaUid?: string;
  id: string;
  appId: string;
  channel: string;
  uid: string;
  token: string;
  agentId: string;
  maxSeconds: number;
  character: CharacterId;
};
export const languageNames = en.languages;
export function timeLabel(seconds: number) {
  return `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, "0")}`;
}
