export const SHORT_ID_LENGTH = 5;
const ALPHABET = "ABCDEFGHJKMNPQRTUVWXY34679";
const NEW_ID = new RegExp(`^[${ALPHABET}]{${SHORT_ID_LENGTH}}$`);
const LEGACY_ID = /^[0-9A-Za-z]{8}$/;
const BYTE_LIMIT = 256 - (256 % ALPHABET.length);

export const isShortId = (value: unknown): value is string => typeof value === "string"
  && (NEW_ID.test(value) || LEGACY_ID.test(value));

/** Called with a locale-free pathname. */
export const isShortGiftPath = (path: string) => path.startsWith("/gift/") && isShortId(path.slice(6));

export function newShortId(random: (bytes: Uint8Array) => Uint8Array = b => crypto.getRandomValues(b)): string {
  let id = "";
  while (id.length < SHORT_ID_LENGTH) {
    for (const byte of random(new Uint8Array(16))) {
      // Reject the incomplete final block so every character is equally likely.
      if (byte < BYTE_LIMIT && id.length < SHORT_ID_LENGTH) id += ALPHABET[byte % ALPHABET.length];
    }
  }
  return id;
}
