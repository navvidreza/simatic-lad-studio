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
