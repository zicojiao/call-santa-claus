import type { CharacterId } from "../lib/model";

// Calls are English-only for now; the other lines are reviewed drafts kept for when a language passes real-call testing.
type Language = "en" | "es" | "fr" | "de" | "it" | "pt" | "zh";
/** `who` is the joined name list, or "" when no name was given; `many` is true for two or more children. */
type Line = (who: string, many: boolean) => string;
type Lines = {
  /** Separator between names and before the last name. */
  comma: string; and: string;
  failure: string;
  santaWish: Line; santaExcited: Line; mrsClaus: Line; comet: Line;
};

// Spoken directly by TTS before the model replies, so it must already be in the call language.
// Without names, use a plain gender-neutral hello instead of a gendered "my friend".
const lines: Record<Language, Lines> = {
  en: { comma: ", ", and: " and ", failure: "One little moment, please.",
    santaWish: w => `Ho ho ho! ${w ? `Hello ${w}! ` : ""}What would you like for Christmas?`,
    santaExcited: w => `Ho ho ho! ${w ? `Hello ${w}! ` : ""}What are you most excited about this Christmas?`,
    mrsClaus: w => `Hello${w ? ` ${w}` : ""}, dear! Mrs. Claus here. Shall we talk about cookies or a little Christmas story?`,
    comet: w => `Hello${w ? ` ${w}` : ""}! Comet here, your reindeer friend. Shall we imagine a snowy sleigh ride?` },
  es: { comma: ", ", and: " y ", failure: "Un momentito, por favor.",
    santaWish: (w, m) => `¡Jo, jo, jo! ${w ? `¡Hola, ${w}! ` : ""}${m ? "¿Qué les gustaría para Navidad?" : "¿Qué te gustaría para Navidad?"}`,
    santaExcited: (w, m) => `¡Jo, jo, jo! ${w ? `¡Hola, ${w}! ` : ""}${m ? "¿Qué es lo que más les emociona de esta Navidad?" : "¿Qué es lo que más te emociona de esta Navidad?"}`,
    mrsClaus: w => `¡Hola${w ? `, ${w}` : ""}! Soy Mamá Noel. ¿Hablamos de galletas o de un pequeño cuento de Navidad?`,
    comet: w => `¡Hola${w ? `, ${w}` : ""}! Soy Cometa, el reno. ¿Imaginamos un paseo en trineo por la nieve?` },
  fr: { comma: ", ", and: " et ", failure: "Un petit instant, s’il te plaît.",
    santaWish: (w, m) => `Oh oh oh ! ${w ? `Bonjour ${w} ! ` : ""}${m ? "Qu’est-ce que vous aimeriez pour Noël ?" : "Qu’est-ce que tu aimerais pour Noël ?"}`,
    santaExcited: (w, m) => `Oh oh oh ! ${w ? `Bonjour ${w} ! ` : ""}${m ? "Qu’est-ce que vous attendez le plus pour Noël ?" : "Qu’est-ce que tu attends le plus pour Noël ?"}`,
    mrsClaus: w => `Bonjour${w ? ` ${w}` : ""} ! C’est la Mère Noël. On parle de biscuits ou d’une petite histoire de Noël ?`,
    comet: w => `Bonjour${w ? ` ${w}` : ""} ! C’est Comète, le renne. On imagine une balade en traîneau dans la neige ?` },
  de: { comma: ", ", and: " und ", failure: "Einen kleinen Moment, bitte.",
    santaWish: (w, m) => `Ho ho ho! ${w ? `Hallo ${w}! ` : ""}${m ? "Was wünscht ihr euch zu Weihnachten?" : "Was wünschst du dir zu Weihnachten?"}`,
    santaExcited: (w, m) => `Ho ho ho! ${w ? `Hallo ${w}! ` : ""}${m ? "Worauf freut ihr euch an Weihnachten am meisten?" : "Worauf freust du dich an Weihnachten am meisten?"}`,
    mrsClaus: w => `Hallo${w ? ` ${w}` : ""}! Hier ist Frau Weihnachtsmann. Sollen wir über Plätzchen reden oder uns eine kleine Weihnachtsgeschichte erzählen?`,
    comet: w => `Hallo${w ? ` ${w}` : ""}! Hier ist Komet, das Rentier. Wollen wir uns eine Schlittenfahrt durch den Schnee ausdenken?` },
  it: { comma: ", ", and: " e ", failure: "Un momentino, per favore.",
    santaWish: (w, m) => `Oh oh oh! ${w ? `Ciao ${w}! ` : ""}${m ? "Cosa vi piacerebbe per Natale?" : "Cosa ti piacerebbe per Natale?"}`,
    santaExcited: (w, m) => `Oh oh oh! ${w ? `Ciao ${w}! ` : ""}${m ? "Cosa aspettate di più da questo Natale?" : "Cosa aspetti di più da questo Natale?"}`,
    mrsClaus: w => `Ciao${w ? ` ${w}` : ""}! Sono Mamma Natale. Parliamo di biscotti o di una piccola storia di Natale?`,
    comet: w => `Ciao${w ? ` ${w}` : ""}! Sono Cometa, la renna. Immaginiamo un giro in slitta sulla neve?` },
  pt: { comma: ", ", and: " e ", failure: "Só um momentinho, por favor.",
    santaWish: (w, m) => `Ho ho ho! ${w ? `Oi, ${w}! ` : ""}${m ? "O que vocês gostariam de ganhar no Natal?" : "O que você gostaria de ganhar no Natal?"}`,
    santaExcited: (w, m) => `Ho ho ho! ${w ? `Oi, ${w}! ` : ""}${m ? "O que vocês mais esperam deste Natal?" : "O que você mais espera deste Natal?"}`,
    mrsClaus: w => `Oi${w ? `, ${w}` : ""}! Aqui é a Mamãe Noel. Vamos falar de biscoitos ou de uma historinha de Natal?`,
    comet: w => `Oi${w ? `, ${w}` : ""}! Aqui é o Cometa, a rena. Vamos imaginar um passeio de trenó na neve?` },
  zh: { comma: "、", and: "和", failure: "请稍等一下哦。",
    santaWish: (w, m) => `嚯嚯嚯！${w ? `${m ? "你们好" : "你好"}，${w}！` : ""}${m ? "你们圣诞节想要什么礼物呀？" : "你圣诞节想要什么礼物呀？"}`,
    santaExcited: (w, m) => `嚯嚯嚯！${w ? `${m ? "你们好" : "你好"}，${w}！` : ""}${m ? "这个圣诞节你们最期待什么呀？" : "这个圣诞节你最期待什么呀？"}`,
    mrsClaus: (w, m) => `${m ? "你们好呀" : "你好呀"}${w ? `，${w}` : ""}！我是圣诞老奶奶。我们是聊聊饼干，还是讲个圣诞小故事呢？`,
    comet: (w, m) => `${m ? "你们好" : "你好"}${w ? `，${w}` : ""}！我是驯鹿彗星，${m ? "你们" : "你"}的好朋友。我们一起想象坐雪橇在雪地里飞奔，好不好？` },
};

export function failureMessage(language: Language) {
  return lines[language].failure;
}

/** "A", "A and B", "A, B and C" in the call language. */
export function joinNames(names: string[], language: Language) {
  const { comma, and } = lines[language];
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(comma)}${and}${names[names.length - 1]}`;
}

export function greetingFor(character: CharacterId, language: Language, childNames: string[], hasGiftWish: boolean) {
  const l = lines[language];
  const who = joinNames(childNames, language), many = childNames.length > 1;
  if (character === "santa") return hasGiftWish ? l.santaExcited(who, many) : l.santaWish(who, many);
  return character === "mrs-claus" ? l.mrsClaus(who, many) : l.comet(who, many);
}
