#!/usr/bin/env node
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { serve } from '@hono/node-server';
import open from 'open';
import { createApp } from './app.ts';
import { claimFolder } from './claim.ts';
import { createProject } from './project.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    port: { type: 'string', default: '4320' },
    'no-open': { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

if (values.help) {
  console.log(
    'Usage: p32 [folder] [--port 4320] [--no-open]\nOpens the map of a project folder. Default folder: the current one.',
  );
  process.exit(0);
}

// pnpm runs scripts from the package folder. INIT_CWD is where the person really is.
const here = process.env.INIT_CWD ?? process.cwd();
const folder = resolve(here, positionals[0] ?? '.');
if (!existsSync(folder) || !statSync(folder).isDirectory()) {
  console.error(`Not a folder: ${folder}`);
  process.exit(1);
}
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`Not a port: ${values.port}`);
  process.exit(1);
}

const stopWith = (error: Error): never => {
  console.error(error.message);
  process.exit(1);
};
const release = await claimFolder(folder, port).catch(stopWith);
process.on('exit', release);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(signal, () => process.exit(0));
}
const project = await createProject(folder).catch(stopWith);
const app = createApp(project);
const server = serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, () => {
  const url = `http://localhost:${port}`;
  console.log(`Project 32: ${project.name}\n${folder}\n${url}`);
  if (!values['no-open']) void open(url);
});
server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(
    error.code === 'EADDRINUSE' ? `Port ${port} is in use. Try --port.` : error.message,
  );
  process.exit(1);
});
// "localhost" can mean the IPv6 address first. Without a listener there, Windows waits
// about two seconds on every request before it falls back.
serve({ fetch: app.fetch, port, hostname: '::1' }).on('error', () => {
  // No IPv6 on this machine. The IPv4 listener is enough.
});
