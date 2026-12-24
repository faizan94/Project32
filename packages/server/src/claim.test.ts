import { readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { claimFolder } from './claim.ts';
import { tempFolder } from './test-folder.ts';

const lockIn = (dir: string) => join(dir, readdirSync(dir)[0] ?? 'none');

it('lets one server have a folder, whatever name it is opened by', async () => {
  const [root, dir, links] = [tempFolder(), tempFolder(), tempFolder()];
  const release = await claimFolder(root, 4330, dir);
  symlinkSync(root, join(links, 'same'), 'junction');
  await expect(claimFolder(root, 4331, dir)).rejects.toThrow(
    'already open at http://localhost:4330',
  );
  await expect(claimFolder(join(links, 'same'), 4331, dir)).rejects.toThrow('already open');
  release();
  expect(readdirSync(dir)).toEqual([]);
  (await claimFolder(root, 4331, dir))();
});

it('takes over from a server that crashed', async () => {
  const [root, dir] = [tempFolder(), tempFolder()];
  await claimFolder(root, 4330, dir);
  const left = [
    { pid: 2 ** 30, port: 4330, at: Date.now() }, // no such process
    { pid: process.pid, port: 4330, at: 1000 }, // written before this machine started
  ];
  for (const text of [...left.map((claim) => JSON.stringify(claim)), 'broken']) {
    writeFileSync(lockIn(dir), text);
    (await claimFolder(root, 4331, dir))();
    await claimFolder(root, 4330, dir);
  }
});

it('is not fooled by another program that got the number of a dead server', async () => {
  const [root, dir] = [tempFolder(), tempFolder()];
  await claimFolder(root, 4330, dir);
  // This process is alive, but no server of ours: nothing listens on the port.
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as { port: number };
  const claim = JSON.stringify({ pid: process.pid, port, at: Date.now() - 61_000 });
  writeFileSync(lockIn(dir), claim);
  await expect(claimFolder(root, 4331, dir)).rejects.toThrow('already open');
  await new Promise((done) => server.close(done));
  (await claimFolder(root, 4331, dir))();
});

it('does not remove a claim that is not its own', async () => {
  const [root, dir] = [tempFolder(), tempFolder()];
  const release = await claimFolder(root, 4330, dir);
  writeFileSync(lockIn(dir), 'someone else');
  release();
  expect(readdirSync(dir)).toHaveLength(1);
});
