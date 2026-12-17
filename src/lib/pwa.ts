export type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function installHelpPlatform(userAgent: string, touchPoints: number) {
  if (/iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return "ios";
  if (/Android/.test(userAgent)) return "android";
  return "desktop";
}

export function pwaUpdateAction(state: {
  pending: boolean; activated: boolean; blocked: boolean; online: boolean; boundary: boolean;
}) {
  if (!state.pending || state.blocked || !state.online || !state.boundary) return "wait";
  return state.activated ? "reload" : "activate";
}

export function isKeyboardOpen(focused: boolean, height: number, viewportHeight: number, scale: number) {
  return focused && scale === 1 && height - viewportHeight > 140;
}
