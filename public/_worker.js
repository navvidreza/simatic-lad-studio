// SIMATIC LAD Studio web Worker.
// - /api/*  -> proxied to the Supabase Edge Function (same-origin for the
//   browser, so no CORS preflight blocks login).
// - everything else -> static assets with SPA fallback.
const API_ORIGIN = 'https://koonfalejvsrtgiwylqr.supabase.co/functions/v1';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204 });
      }
      const target = API_ORIGIN + url.pathname + url.search;
      const headers = new Headers(request.headers);
      headers.delete('host');
      headers.delete('origin');
      headers.delete('referer');
      const init = { method: request.method, headers, redirect: 'manual' };
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        init.body = request.body;
      }
      const res = await fetch(target, init);
      const out = new Headers(res.headers);
      out.delete('access-control-allow-origin');
      out.delete('access-control-allow-credentials');
      return new Response(res.body, { status: res.status, headers: out });
    }
    return env.ASSETS.fetch(request);
  },
};
