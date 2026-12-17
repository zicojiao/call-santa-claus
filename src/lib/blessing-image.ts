export const blessingArtwork = "/images/santa-blessing-scene.webp";
const cardWidth = 900;
const textWidth = 710;
const artHeight = 460;

function wrapText(ctx: CanvasRenderingContext2D, text: string, language: string) {
  const segments = typeof Intl.Segmenter === "function"
    ? Array.from(new Intl.Segmenter(language, { granularity: "word" }).segment(text), part => part.segment)
    : text.match(/\s+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu) ?? [];
  const lines: string[] = [];
  let line = "";
  for (const segment of segments) {
    const next = line + segment;
    if (line.trim() && ctx.measureText(next.trim()).width > textWidth) {
      lines.push(line.trim());
      line = "";
    }
    line += segment;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

/** Render only the keepsake, with no link, call details, or recap. */
export async function makeBlessingImage(title: string, blessing: string, signature: string, language: string): Promise<File> {
  const headingFont = '600 78px "Fraunces", Georgia, serif';
  const messageFont = '600 40px "Nunito Sans", sans-serif';
  const signatureFont = '600 40px "Fraunces", Georgia, serif';
  const artwork = new Image();
  artwork.src = blessingArtwork;
  await Promise.all([
    artwork.decode(),
    document.fonts?.load(headingFont, title + signature),
    document.fonts?.load(messageFont, blessing),
  ]);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");

  const wrap = (font: string, words: string) => {
    ctx.font = font;
    return wrapText(ctx, words, language);
  };
  const titleLines = wrap(headingFont, title);
  const blessingLines = wrap(messageFont, blessing);
  const signatureLines = wrap(signatureFont, signature);
  const titleY = artHeight + 76;
  const blessingY = titleY + titleLines.length * 90 + 28;
  const signatureY = blessingY + blessingLines.length * 60 + 22;
  canvas.width = cardWidth;
  canvas.height = signatureY + signatureLines.length * 58 + 100;

  ctx.fillStyle = "#fff7e6";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(artwork, 0, 0, cardWidth, artHeight);
  ctx.fillStyle = "#9a2b43";
  ctx.fillRect(0, artHeight - 10, cardWidth, 10);
  ctx.strokeStyle = "#d4ad66";
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const draw = (lines: string[], font: string, color: string, top: number, gap: number) => {
    ctx.font = font;
    ctx.fillStyle = color;
    lines.forEach((line, index) => ctx.fillText(line, cardWidth / 2, top + index * gap, textWidth));
  };
  draw(titleLines, headingFont, "#561c29", titleY, 90);
  draw(blessingLines, messageFont, "#43382f", blessingY, 60);
  draw(signatureLines, signatureFont, "#853047", signatureY, 58);

  draw(["powered by agora"], "26px sans-serif", "#43382f", canvas.height - 68, 32);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(image => image ? resolve(image) : reject(new Error("PNG unavailable")), "image/png");
  });
  return new File([blob], "santas-blessing.png", { type: "image/png" });
}
