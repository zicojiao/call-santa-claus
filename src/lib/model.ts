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
    image: "/images/santa.webp?v=spatius-smile",
    tag: t("characters.santa.tag"),
    description: t("characters.santa.description"),
    greeting: t("characters.santa.greeting"),
    color: "#863b36",
    limit: 360,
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
    limit: 360,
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
    limit: 180,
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
  santaVideo?: { maxSeconds: number; spatius?: CallSession['spatius'] };
  callLimit?: import("./call-quota").CallLimit;
  seconds: number;
  history: Receipt[];
  paymentAvailable: boolean;
  active: boolean;
};
export type CallSession = {
  mode?: "voice" | "video";
  mediaUid?: string;
  spatius?: { appId: string; avatarId: string };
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
export const getPacks = (t: TFunction) => [
  {
    minutes: 5,
    price: 399,
    title: t("packs.hello.title"),
    caption: t("packs.hello.caption"),
  },
  {
    minutes: 12,
    price: 699,
    title: t("packs.moments.title"),
    caption: t("packs.moments.caption"),
  },
  {
    minutes: 30,
    price: 1599,
    title: t("packs.magic.title"),
    caption: t("packs.magic.caption"),
  },
];
// Server prompts use the fixed English catalog; UI passes its own translator.
export const packs = getPacks(defaultT);
export function timeLabel(seconds: number) {
  return `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, "0")}`;
}
