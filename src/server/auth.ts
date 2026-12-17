import { removeVideo, type VideoBindings } from "./gift-video-media";
import { queueWelcomeEmail } from "./welcome-email";
import { betterAuth } from "better-auth/minimal";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../db/auth-schema";
import { magicLink } from "better-auth/plugins/magic-link";
import { site } from "../lib/site";
import { MAGIC_LINK_SECONDS, sendLoginEmail } from "./login-email";

/**
 * Callers and gift senders sign in with Better Auth: Google, or an emailed sign-in link sent through Resend.
 */
export type AuthEnv = VideoBindings & {
  DB: D1Database;
  SESSION_SECRET: string;
  BETTER_AUTH_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
};

const productionHosts = new Set([new URL(site.origin).hostname]);

export const googleEnabled = (env: Pick<AuthEnv, "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET">) => !!(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim());

export const emailEnabled = (env: Pick<AuthEnv, "RESEND_API_KEY" | "EMAIL_FROM">) => !!(env.RESEND_API_KEY?.trim() && env.EMAIL_FROM?.trim());
export const authOptions = (env: AuthEnv) => ({ google: googleEnabled(env), email: emailEnabled(env) });

/** Built per request: the base URL is the request's own origin (production, preview or local). */
export function getAuth(env: AuthEnv, origin: string) {
  if (!env.BETTER_AUTH_SECRET && productionHosts.has(new URL(origin).hostname)) throw new Error("BETTER_AUTH_SECRET is required in production");
  return betterAuth({
    baseURL: origin,
    basePath: "/api/auth",
    trustedOrigins: [origin],
    appName: "Call Santa Claus",
    // Local development may derive the secret; production requires its own.
    secret: env.BETTER_AUTH_SECRET || `${env.SESSION_SECRET}:better-auth`,
    database: drizzleAdapter(drizzle(env.DB, { schema }), { provider: "sqlite", schema }),
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24, cookieCache: { enabled: false } },
    emailAndPassword: { enabled: false },
    socialProviders: googleEnabled(env) ? {
      google: {
        clientId: env.GOOGLE_CLIENT_ID!,
        clientSecret: env.GOOGLE_CLIENT_SECRET!,
        prompt: "select_account",
        // 已有账号再次通过 Google 登录时也同步头像和显示名称。
        overrideUserInfoOnSignIn: true,
      },
    } : {},
    // Login needs the provider account id. No Google API is called on a sender’s behalf.
    account: { updateAccountOnSignIn: false },
    databaseHooks: {
      account: { create: { before: async account => ({ data: { ...account, accessToken: null, refreshToken: null, idToken: null } }) } },
      session: { create: {
        before: async session => ({ data: { ...session, userAgent: null, ipAddress: null } }),
        after: async (session, context) => {
          await queueWelcomeEmail(env.DB, session.userId, context?.request?.headers)
            .catch(() => console.error("welcome_email_enqueue_failed"));
        },
      } },
    },
    // Deleting the account removes its gift rows too; the migration enforces ON DELETE CASCADE.
    user: { deleteUser: { enabled: true, beforeDelete: async user => {
      if (!env.GIFT_VIDEO) return;
      const gifts = await env.DB.prepare("SELECT id FROM gift WHERE user_id=? AND expires_day>=?")
        .bind(user.id, Math.floor(Date.now() / 86400_000)).all<{ id: string }>();
      for (const { id } of gifts.results) await removeVideo(env, id);
    } } },
    // Links last 15 minutes and work once (the token is deleted when used). Requests are also
    // limited per email address and network before they reach this plugin (see api.ts).
    plugins: emailEnabled(env) ? [magicLink({ expiresIn: MAGIC_LINK_SECONDS, storeToken: "hashed", rateLimit: { window: 60, max: 3 },
      sendMagicLink: async ({ email, url }) => { await sendLoginEmail(env.RESEND_API_KEY!, email, url, undefined, env.EMAIL_FROM); } })] : [],
    advanced: { defaultCookieAttributes: { sameSite: "lax" } },
  });
}

export async function sessionUser(env: AuthEnv, request: Request) {
  const session = await getAuth(env, new URL(request.url).origin).api.getSession({ headers: request.headers });
  return session?.user ?? null;
}
