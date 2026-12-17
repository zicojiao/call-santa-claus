import { useEffect, useRef, useState } from "react";
import { pwaUpdateAction } from "../lib/pwa";

const dialogSelector = "dialog[open], [role=dialog][data-state=open], [role=dialog][data-pwa-call]";
const draftSelector = "[data-pwa-draft]";
const callSelector = "[data-pwa-call]";

type Notice = { reason: "updateAfterCall" | "updateAfterSave"; dialog: Element | null };

export function usePwaUpdate(route: string) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const syncRoute = useRef<() => void>(() => {});
  const dismiss = useRef<() => void>(() => {});
  const previousRoute = useRef(route);

  useEffect(() => {
    if (route === previousRoute.current) return;
    previousRoute.current = route;
    syncRoute.current();
  }, [route]);

  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    const serviceWorker = navigator.serviceWorker;
    let disposed = false;
    let registration: ServiceWorkerRegistration | undefined;
    let controller = serviceWorker.controller;
    let waiting: ServiceWorker | null = null;
    let reloadReady = false;
    let deferred = false;
    let dismissed = false;
    let safeBoundary = false;
    let requested: ServiceWorker | null = null;
    let retryAt = 0;
    let lastCheck = 0;
    let reloading = false;
    let installing: ServiceWorker | null = null;

    const sync = () => {
      if (disposed || reloading) return;
      const next = controller ? registration?.waiting ?? null : null;
      if (waiting !== next) {
        if (next && !reloadReady) {
          deferred = false;
          dismissed = false;
        }
        waiting = next;
        retryAt = 0;
      }
      const pending = !!waiting || reloadReady;
      const dialog = [...document.querySelectorAll(dialogSelector)].at(-1) ?? null;
      const call = !!document.querySelector(callSelector);
      const draft = !!document.querySelector(draftSelector);
      const reason = call ? "updateAfterCall" : draft ? "updateAfterSave" : null;
      if (pending && reason) deferred = true;
      // A Radix select owns focus and pointer input while its list is open.
      const popup = !!document.querySelector("[role=listbox][data-state=open]");
      const show = pending && reason && !dismissed && !popup;
      setNotice(current => show
        ? current?.reason === reason && current.dialog === dialog ? current : { reason, dialog }
        : null);
      const action = pwaUpdateAction({
        pending, activated: reloadReady, blocked: !!(reason || dialog || popup || document.querySelector("[data-pwa-hold]")),
        online: navigator.onLine, boundary: safeBoundary || document.hidden || deferred,
      });
      if (action === "reload") {
        reloading = true;
        window.location.reload();
      } else if (action === "activate" && waiting && Date.now() >= retryAt) {
        // An older waiting worker can reject this while several tabs are open.
        // Retry at the next safe boundary and keep the current page working meanwhile.
        requested = waiting;
        retryAt = Date.now() + 12_000;
        try { waiting.postMessage({ type: "APPLY_UPDATE" }); } catch { /* The worker may have been replaced. */ }
      }
    };

    const watch = () => {
      if (installing !== registration?.installing) {
        installing?.removeEventListener("statechange", sync);
        installing = registration?.installing ?? null;
        installing?.addEventListener("statechange", sync);
      }
      sync();
    };
    const register = async () => {
      try {
        const result = await serviceWorker.register("/sw.js", { updateViaCache: "none" });
        if (disposed) return;
        registration = result;
        registration.addEventListener("updatefound", watch);
        watch();
      } catch { /* Installation is optional. */ }
    };
    const check = () => {
      sync();
      if (!registration || document.hidden || !navigator.onLine || Date.now() - lastCheck < 30 * 60_000) return;
      lastCheck = Date.now();
      void registration.update().catch(() => {});
    };
    const atBoundary = () => {
      safeBoundary = true;
      check();
      // If the check discovers a worker asynchronously while this page is visible,
      // wait for another boundary unless work is already being protected.
      safeBoundary = false;
    };
    const controllerChanged = () => {
      const next = serviceWorker.controller;
      if (next && next !== controller && (controller || requested === next)) {
        reloadReady = true;
        safeBoundary = requested === next || safeBoundary;
      }
      controller = next;
      sync();
    };
    dismiss.current = () => { dismissed = true; setNotice(null); };
    syncRoute.current = atBoundary;
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true,
      attributeFilter: ["open", "data-pwa-call", "data-pwa-draft", "data-pwa-hold", "data-state"] });
    serviceWorker.addEventListener("controllerchange", controllerChanged);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    window.addEventListener("pageshow", check);
    if (document.readyState === "complete") void register();
    else window.addEventListener("load", register, { once: true });
    return () => {
      disposed = true;
      observer.disconnect();
      window.removeEventListener("load", register);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
      window.removeEventListener("pageshow", check);
      serviceWorker.removeEventListener("controllerchange", controllerChanged);
      registration?.removeEventListener("updatefound", watch);
      installing?.removeEventListener("statechange", sync);
    };
  }, []);

  return { notice, dismissNotice: () => dismiss.current() };
}
