import { useCallback, useEffect, useRef, useState } from "react";

/**
 * A "leaving for another site" flag (e.g. "Opening Google…") that can never get stuck.
 *
 * Starting an OAuth redirect sets the flag and then navigates away, so nothing in the page clears it.
 * If the visitor cancels on Google or presses Back, the browser may restore this page from the
 * back/forward cache with the flag still set. It clears on `pageshow` (fires on bfcache restore,
 * `event.persisted`), when the tab becomes visible again, and after a fallback timeout.
 * `onReturn` runs once when the visitor came back to this page (not for the timeout).
 */
export function useLeavingFlag(timeoutMs = 8000, onReturn?: () => void) {
  const [leaving, setLeaving] = useState(false);
  const returned = useRef(onReturn);
  returned.current = onReturn;
  useEffect(() => {
    if (!leaving) return;
    let done = false;
    const reset = (cameBack: boolean) => {
      if (done) return;
      done = true;
      setLeaving(false);
      if (cameBack) returned.current?.();
    };
    const shown = () => reset(true);
    const visible = () => { if (document.visibilityState === "visible") reset(true); };
    const timer = setTimeout(() => reset(false), timeoutMs);
    window.addEventListener("pageshow", shown);
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", shown);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [leaving, timeoutMs]);
  const start = useCallback(() => setLeaving(true), []);
  const stop = useCallback(() => setLeaving(false), []);
  return { leaving, start, stop };
}
