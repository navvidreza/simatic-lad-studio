// Netlify serverless entry point for the auth/admin API.
//
// Netlify maps every /api/* request to this function (see netlify.toml
// redirect: /api/* -> /.netlify/functions/api/:splat). It lazily builds
// the same Express app as the local server (server/app.ts) once per
// function instance and delegates the request to it via serverless-http,
// so all API routes (/api/auth/*, /api/admin/*, /api/health) behave
// exactly as they do locally. The SPA itself is served by Netlify from
// dist/ on the same origin, so no CORS is needed for the app.
//
// Path note: depending on how the request reaches the function, the
// event path may be the original /api/... path (redirect rewrite) or the
// function path /.netlify/functions/api/... (direct call). Both are
// normalised to /api/... before Express sees them.
//
// The store is Supabase Postgres in production (SUPABASE_URL +
// SUPABASE_SERVICE_ROLE_KEY); the file store is local-dev only and is
// NOT durable on serverless.
import serverless from 'serverless-http';
import { createApp } from '../../server/app.ts';

let handlerPromise: Promise<ReturnType<typeof serverless>> | null = null;

function getHandler(): Promise<ReturnType<typeof serverless>> {
  if (!handlerPromise) {
    handlerPromise = createApp().then(({ app }) => serverless(app));
  }
  return handlerPromise;
}

export const handler = async (event: any, context: any): Promise<any> => {
  const handlerFn = await getHandler();
  // Normalise the path for Express: a direct call arrives as
  // /.netlify/functions/api/... — rewrite it to /api/... (a call via the
  // netlify.toml redirect already arrives as /api/... and is untouched).
  const rawPath = typeof event?.path === 'string' ? event.path : '/';
  const normalised = rawPath.replace(/^\/.netlify\/functions\/api(?=\/|$)/, '/api') || '/';
  return handlerFn({ ...event, path: normalised }, context);
};
