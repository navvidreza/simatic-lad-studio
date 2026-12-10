// Vercel serverless entry point for the admin web panel (/admin).
//
// /admin is not under /api/*, so Vercel would not route it to
// api/index.ts on its own — vercel.json rewrites /admin to this
// function, which delegates to the same Express app with the URL
// rewritten to /admin, so the panel served is exactly server/admin.html
// (the connected panel: login as navid/matin, approve/suspend/VIP/renew).
import { createApp } from '../server/app.ts';

let appPromise: ReturnType<typeof createApp> | null = null;

export default async function handler(req: any, res: any): Promise<void> {
  if (!appPromise) appPromise = createApp();
  const { app } = await appPromise;
  req.url = '/admin';
  app(req, res);
}
