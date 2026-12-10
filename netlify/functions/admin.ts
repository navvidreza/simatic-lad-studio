// Netlify serverless entry point for the admin web panel (/admin).
//
// /admin is not under /api/*, so netlify.toml rewrites it to this
// function, which delegates to the same Express app with the path
// rewritten to /admin, so the panel served is exactly server/admin.html
// (the connected panel: login as navid/matin, approve/suspend/VIP/renew).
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
  return handlerFn({ ...event, path: '/admin' }, context);
};
