import { BlobSource, BufferTarget, Conversion, Input, MP4, Mp4OutputFormat, Output, QUALITY_HIGH } from "mediabunny";
import { GIFT_VIDEO_FILENAME, GIFT_VIDEO_WATERMARK } from "./gift-config";

const width = 720;
const height = 1280;

export async function exportGiftPortrait(source: File, signal: AbortSignal): Promise<File> {
  const artwork = await fetch(GIFT_VIDEO_WATERMARK.url, { signal });
  if (!artwork.ok) throw new Error("Gift video watermark is unavailable");
  const badge = await createImageBitmap(await artwork.blob());
  const input = new Input({ source: new BlobSource(source), formats: [MP4] });
  const target = new BufferTarget();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  const output = new Output({ format: new Mp4OutputFormat(), target });
  try {
    signal.throwIfAborted();
    if (!ctx) throw new Error("Video canvas is unavailable");
    const conversion = await Conversion.init({
      input, output,
      video: {
        codec: "avc", quality: QUALITY_HIGH, processedWidth: width, processedHeight: height,
        process: sample => {
          const scale = Math.max(width / sample.displayWidth, height / sample.displayHeight) * 1.24;
          const frameWidth = sample.displayWidth * scale;
          const frameHeight = sample.displayHeight * scale;
          // Keep the upper part of the shot and center on Santa's face.
          sample.draw(ctx, width / 2 - frameWidth * .52, (height - frameHeight) * .2, frameWidth, frameHeight);
          const { width: badgeWidth, height: badgeHeight } = GIFT_VIDEO_WATERMARK;
          ctx.drawImage(badge, width - badgeWidth - 24, height - badgeHeight - 24, badgeWidth, badgeHeight);
          return canvas;
        },
      },
    });
    if (!conversion.isValid || conversion.discardedTracks.some(({ track }) => track.type === "audio" || track.type === "video")) {
      throw new Error("Gift video codecs are unavailable");
    }
    signal.throwIfAborted();
    const cancel = () => { void conversion.cancel().catch(() => {}); };
    signal.addEventListener("abort", cancel, { once: true });
    try {
      await conversion.execute();
    } finally {
      signal.removeEventListener("abort", cancel);
    }
    signal.throwIfAborted();
    if (!target.buffer) throw new Error("Gift video export failed");
    return new File([target.buffer], GIFT_VIDEO_FILENAME, { type: "video/mp4" });
  } finally {
    input.dispose();
    badge.close();
  }
}
