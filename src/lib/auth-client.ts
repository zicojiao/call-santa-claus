import { request } from "./api-client";

/** Current account and enabled sign-in methods. */
export type SenderOptions = { google: boolean; email: boolean; user: { name: string; email: string; image?: string | null } | null };
let pendingOptions: Promise<SenderOptions> | undefined;
export function senderOptions() {
  if (!pendingOptions) {
    const pending = request<SenderOptions>("/gift/options").finally(() => {
      if (pendingOptions === pending) pendingOptions = undefined;
    });
    pendingOptions = pending;
  }
  return pendingOptions;
}

/** Better Auth's HTTP endpoints keep OAuth tokens and sessions in HttpOnly cookies. */
async function authPost<T>(path: string, body: object): Promise<T> {
  const response = await fetch('/api/auth/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!response.ok) throw Object.assign(new Error('Sign-in request failed'), { status: response.status });
  return response.json() as Promise<T>;
}

export async function signInWithGoogle(callbackURL: string) {
  const { url } = await authPost<{ url: string }>('sign-in/social', { provider: 'google', callbackURL, errorCallbackURL: callbackURL });
  location.assign(url);
}

export const signInWithEmail = (email: string, callbackURL: string) =>
  authPost('sign-in/magic-link', { email, callbackURL, errorCallbackURL: callbackURL });

export const senderSignedOut = "santa-sender-signed-out";
async function endSenderSession(path: string) {
  const result = await authPost(path, {});
  pendingOptions = undefined;
  window.dispatchEvent(new Event(senderSignedOut));
  return result;
}
export const signOut = () => endSenderSession("sign-out");
export const deleteAccount = () => endSenderSession("delete-user");

/** Only same-site paths may be used as the post-sign-in return address. */
export function returnPath(pathname: string, search: string, hash: string, resume: "gift" | "history" = "gift") {
  const path = pathname.startsWith("/") && !pathname.startsWith("//") && !pathname.includes("\\") ? pathname : "/";
  const params = new URLSearchParams(search);
  params.set("resume", resume);
  return new URL(`${path}?${params}${hash || "#send-a-call"}`, location.origin).href;
}
