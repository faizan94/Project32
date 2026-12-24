// Stands in for Claude Code in tests. The prompt picks the behaviour.
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const arg = (name) => args[args.indexOf(name) + 1];
const send = (message) => process.stdout.write(JSON.stringify(message) + '\n');
const finish = (fields) => send({ type: 'result', subtype: 'success', is_error: false, ...fields });
const delta = (text) =>
  send({
    type: 'stream_event',
    event: { type: 'content_block_delta', delta: { type: 'text_delta', text } },
  });

if (args[0] === '--version') {
  console.log('9.9.9 (Claude Code)');
} else if (args[0] === 'auth') {
  console.log('{\n  "loggedIn": true\n}');
} else {
  let prompt = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) prompt += chunk;

  if (prompt === 'fail') {
    process.stderr.write('boom on stderr');
    process.exit(2);
  } else if (prompt === 'cli-error') {
    finish({ is_error: true, result: 'Failed to authenticate' });
    process.exit(1);
  } else if (prompt === 'hang') {
    setInterval(() => {}, 1000);
  } else if (prompt === 'stream') {
    // Split one line over two writes to prove lines are joined.
    const line = JSON.stringify({
      type: 'stream_event',
      event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'one ' } },
    });
    process.stdout.write(line.slice(0, 20));
    await new Promise((r) => setTimeout(r, 30));
    process.stdout.write(line.slice(20) + '\n');
    delta('two ');
    delta('three');
    finish({ result: 'one two three' });
  } else if (prompt === 'inspect') {
    finish({
      result: JSON.stringify({
        args,
        system: readFileSync(arg('--system-prompt-file'), 'utf8'),
        cwd: process.cwd(),
        env: Object.keys(process.env),
      }),
    });
  } else if (args.includes('--json-schema')) {
    finish({ result: '', structured_output: { schema: JSON.parse(arg('--json-schema')), prompt } });
  } else {
    finish({ result: prompt });
  }
}
