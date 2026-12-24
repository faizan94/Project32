import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HttpError } from './errors.ts';
import type { Project } from './project.ts';
import { aiRoutes } from './routes/ai.ts';
import { mapRoutes } from './routes/map.ts';
import { pointRoutes } from './routes/points.ts';
import { reviewRoutes } from './routes/reviews.ts';
import { runRoutes } from './routes/runs.ts';

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const WEB_DIST = join(dirname(fileURLToPath(import.meta.url)), '../../web/dist');

// The biggest thing the page sends is the overlay: about 4 MB with 20,000 saved places and texts.
const MAX_BODY = 8 * 1024 * 1024;

// The page shows text the AI wrote. It may load nothing from, and send nothing to, other sites.
// React sets sizes and colors with inline styles.
const PAGE_POLICY = [
  "default-src 'self'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

export const pagePolicy: MiddlewareHandler = async (c, next) => {
  await next();
  c.header('Content-Security-Policy', PAGE_POLICY);
};

/** This server reads the person's code. Only its own pages may call it. */
export const localOnly: MiddlewareHandler = async (c, next) => {
  const origin = c.req.header('origin');
  const host = c.req.header('host') ?? '';
  // The browser says which site asks. A page on another local port is another site too.
  const site = c.req.header('sec-fetch-site') ?? 'same-origin';
  if (
    !['same-origin', 'none'].includes(site) ||
    !LOCAL.test(host) ||
    (origin && !LOCAL.test(origin.replace(/^https?:\/\//, '')))
  ) {
    return c.json({ error: 'Only local requests are allowed.' }, 403);
  }
  await next();
};

export const sizeLimit: MiddlewareHandler = bodyLimit({
  maxSize: MAX_BODY,
  onError: (c) => c.json({ error: 'This is too much to save in one go.' }, 413),
});

/** The local server: the API under /api and the built UI under /. */
export function createApp(project: Project, webDist = WEB_DIST): Hono {
  const app = new Hono();
  app.use('*', pagePolicy);
  app.use('/api/*', localOnly, sizeLimit);

  const api = new Hono();
  api.route('/', mapRoutes(project));
  api.route('/', reviewRoutes(project));
  api.route('/', pointRoutes(project));
  api.route('/', runRoutes(project));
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
