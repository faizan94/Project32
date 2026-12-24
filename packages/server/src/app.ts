import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { HttpError } from './errors.ts';
import type { Project } from './project.ts';
import { aiRoutes } from './routes/ai.ts';
import { mapRoutes } from './routes/map.ts';
import { reviewRoutes } from './routes/reviews.ts';

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const WEB_DIST = join(dirname(fileURLToPath(import.meta.url)), '../../web/dist');

/** The local server: the API under /api and the built UI under /. */
export function createApp(project: Project, webDist = WEB_DIST): Hono {
  const app = new Hono();

  // This server reads the person's code. Only pages served from this machine may call it.
  app.use('/api/*', async (c, next) => {
    const origin = c.req.header('origin');
    const host = c.req.header('host') ?? '';
    if (!LOCAL.test(host) || (origin && !LOCAL.test(origin.replace(/^https?:\/\//, '')))) {
      return c.json({ error: 'Only local requests are allowed.' }, 403);
    }
    await next();
  });

  const api = new Hono();
  api.route('/', mapRoutes(project));
  api.route('/', reviewRoutes(project));
  api.route('/', aiRoutes(project));
  api.all('*', (c) => c.json({ error: 'No such route.' }, 404));
  app.route('/api', api);

  app.onError((error, c) => {
    if (error instanceof HttpError) return c.json({ error: error.message }, error.status);
    if (error instanceof SyntaxError)
      return c.json({ error: 'The request body is not valid JSON.' }, 400);
    console.error(error);
    return c.json({ error: error.message || 'Something went wrong.' }, 500);
  });

  if (existsSync(join(webDist, 'index.html'))) {
    app.use('*', serveStatic({ root: webDist }));
    // Any other path is a page of the app.
    app.get('*', async (c) => c.html(await readFile(join(webDist, 'index.html'), 'utf8')));
  } else {
    app.get('*', (c) =>
      c.text('The UI is not built yet. Run `pnpm build`, or use `pnpm dev`.', 503),
    );
  }
  return app;
}
