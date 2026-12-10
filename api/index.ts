// Vercel serverless entry point for the auth/admin API.
//
// Vercel maps every /api/* request to this function (see vercel.json).
// It lazily builds the same Express app as the local server (server/app.ts)
// once per lambda instance and delegates the request to it, so all API
// routes (/api/auth/*, /api/admin/*, /api/health) and the /admin panel
// behave exactly as they do locally. The SPA itself is served by Vercel
// from dist/ on the same origin, so no CORS is needed for the app.
//
// The store is Supabase Postgres in production (SUPABASE_URL +
// SUPABASE_SERVICE_ROLE_KEY); the file store is local-dev only and is
// NOT durable on serverless.
import { createApp } from '../server/app.ts';

let appPromise: ReturnType<typeof createApp> | null = null;

export default async function handler(req: any, res: any): Promise<void> {
  if (!appPromise) appPromise = createApp();
  const { app } = await appPromise;
  app(req, res);
}
