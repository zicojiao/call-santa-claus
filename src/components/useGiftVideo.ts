import { useEffect, useState } from "react";
import { GIFT_VIDEO_FILENAME } from "../lib/gift-config";

export function useGiftVideo(token: string) {
  const [video, setVideo] = useState<File>();
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setVideo(undefined);
    setExpired(false);
    async function loadArchive() {
      try {
        const response = await fetch("/api/gift/video?existing=1", {
          headers: { "X-Gift-Token": token }, signal, cache: "no-store",
        });
        if (signal.aborted) return;
        if (response.status === 410) { setExpired(true); return; }
        if (!response.ok || response.headers.get("Content-Type")?.split(";")[0] !== "video/mp4") return;
        const blob = await response.blob();
        if (!signal.aborted && blob.size) setVideo(new File([blob], GIFT_VIDEO_FILENAME, { type: "video/mp4" }));
      } catch {
        // The downloadable archive is optional. Live replay and recording have their own state.
      }
    }
    void loadArchive();
    return () => controller.abort();
  }, [token]);

  return { video, expired };
}
