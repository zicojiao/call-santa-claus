import type { TFunction } from 'i18next';
import { HEARTBEAT_TIMEOUT_MS } from './call-connection';
import { defaultT } from '../i18n';
export class RequestError extends Error {
  constructor(public errorKey: string, message: string, public status = 0, public retryAt?: string, public limitKind?: "browser" | "network") { super(message); this.name = 'RequestError'; }
}
export async function request<T>(path: string, body?: unknown, translate: TFunction = defaultT): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), (path === '/call/start' || path === '/gift/create') ? 45000 : path === '/call/heartbeat' ? HEARTBEAT_TIMEOUT_MS : path === '/call/stop' ? 5000 : 15000);
  try {
    const response = await fetch(`/api${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      keepalive: path === '/call/stop',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(typeof navigator !== 'undefined' && (navigator.doNotTrack === '1' || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) ? { 'X-Metrics-Opt-Out': '1' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal,
    });
    const data = await response.json().catch(() => null) as (T & { errorKey?: string; retryAt?: string; limitKind?: "browser" | "network" }) | null;
    if (!response.ok || !data) {
      const key = data?.errorKey && translate(data.errorKey) !== data.errorKey ? data.errorKey : 'common.somethingWentWrongPleaseTryAgain';
      throw new RequestError(key, translate(key), response.status, data?.retryAt, data?.limitKind);
    }
    return data;
  } catch (e) {
    if (e instanceof RequestError) throw e;
    const key = controller.signal.aborted ? 'common.requestTimedOut' : 'common.networkUnavailable';
    throw new RequestError(key, translate(key));
  } finally { clearTimeout(timeout); }
}
