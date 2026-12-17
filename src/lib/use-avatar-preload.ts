import { useEffect } from "react";
import type { CallSession } from "./model";
import { loadSpatiusAvatar } from "./spatius-video";

export function useAvatarPreload(enabled = true) {
  useEffect(() => {
    if (!enabled || !window.isSecureContext) return;
    let active = true;
    let started = false;

    const preload = () => {
      if (started || document.hidden || !navigator.onLine) return;
      started = true;
      void fetch("/api/avatar/config", { credentials: "omit" }).then(async response => {
        if (!response.ok) throw new Error("Avatar configuration unavailable");
        if (response.status === 204) return;
        const config: CallSession["spatius"] = await response.json();
        if (active && config?.appId && config.avatarId) await loadSpatiusAvatar(config);
      }).catch(() => {
        started = false;
        // A later network recovery or the call itself can retry the load.
      });
    };

    window.addEventListener("online", preload);
    document.addEventListener("visibilitychange", preload);
    preload();
    return () => {
      active = false;
      window.removeEventListener("online", preload);
      document.removeEventListener("visibilitychange", preload);
    };
  }, [enabled]);
}
