// Auth API base URL for the frontend.
// - Same-origin (empty): used when the API serves the SPA itself
//   (local dev, Docker, Netlify or Vercel — SPA + API share one origin there).
// - Absolute URL: set VITE_API_URL at build time, e.g. the Netlify
//   deployment URL, when the SPA is hosted statically on GitHub Pages.
export const API_BASE: string = (
  (import.meta.env.VITE_API_URL as string | undefined) ?? ''
).replace(/\/$/, '');

export const API_CONFIGURED: boolean = API_BASE.length > 0;

export function apiUrl(path: string): string {
  return API_CONFIGURED ? `${API_BASE}${path}` : path;
}
