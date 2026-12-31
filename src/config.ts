// Auth API base URL for the frontend.
// - Explicit VITE_API_URL: used when injected at build time (e.g. GitHub Pages).
// - Same-origin Express host (AI Studio Cloud Run preview or local server.ts on
//   port 3000): uses '' so browser requests hit /api/* on the same origin
//   (zero CORS errors; server/app.ts proxies to the live Supabase API when
//   local SUPABASE_URL is unset).
// - Static / Capacitor Android APK builds: falls back to the live Supabase
//   Edge Function API.
const REMOTE_SUPABASE_API = 'https://koonfalejvsrtgiwylqr.supabase.co/functions/v1/api';

function isSameOriginServerHost(): boolean {
  if (typeof window === 'undefined') return false;
  const { protocol, hostname, port } = window.location;
  if (protocol === 'capacitor:' || protocol === 'file:') return false;
  if (/^ais-(dev|pre)-[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i.test(hostname)) {
    return true;
  }
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && port === '3000') {
    return true;
  }
  return false;
}

const envApiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.trim();

export const API_BASE: string = (
  envApiUrl && envApiUrl.length > 0
    ? envApiUrl
    : isSameOriginServerHost()
      ? ''
      : REMOTE_SUPABASE_API
).replace(/\/$/, '');

export const API_CONFIGURED: boolean = import.meta.env.VITE_DISABLE_API !== 'true';

export function apiUrl(path: string): string {
  return API_BASE.length > 0 ? `${API_BASE}${path}` : path;
}

export const ADMIN_PANEL_URL = 'https://navvidreza.github.io/admin/';

// The update gate stores the real installed Android versionCode here. Every
// API request carries it so the server can refuse online activity from an
// outdated app even if the client UI is bypassed. The fallback is the
// bundled release version; keep it in sync with src/engine/appVersion.ts.
export const APP_VERSION_CODE_STORAGE_KEY = 'simatic-app-version-code';
const BUNDLED_APP_VERSION_CODE = '69';

function isApiRequestUrl(url: string): boolean {
  if (API_BASE.length > 0 && url.startsWith(API_BASE)) return true;
  return url.startsWith('/api/') || url.includes('/functions/v1/api/');
}

function installAppVersionHeader(): void {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  const marker = '__simaticAppVersionFetchInstalled';
  const win = window as unknown as Record<string, unknown>;
  if (win[marker]) return;
  win[marker] = true;

  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (isApiRequestUrl(url)) {
        const headers = new Headers(
          init?.headers ?? (input instanceof Request ? input.headers : undefined)
        );
        if (!headers.has('X-App-Version-Code')) {
          let versionCode = BUNDLED_APP_VERSION_CODE;
          try {
            versionCode =
              window.localStorage.getItem(APP_VERSION_CODE_STORAGE_KEY) ||
              BUNDLED_APP_VERSION_CODE;
          } catch {
            /* storage unavailable: bundled version is the fallback */
          }
          headers.set('X-App-Version-Code', versionCode);
        }
        if (input instanceof Request && !init) {
          input = new Request(input, { headers });
        } else {
          init = { ...init, headers };
        }
      }
    } catch {
      /* never let version tagging break a request */
    }
    return originalFetch(input, init);
  };
}

installAppVersionHeader();
