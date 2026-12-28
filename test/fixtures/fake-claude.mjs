// Stands in for Claude Code (point CLAUDE_PATH here). Answers `auth status`
// and `-p`. Like the real program, `-p` fails on a `--json-schema` that is not
// draft-07. Controlled by:
//   FAKE_LLM_AUTH      plan (default) | logged_out | console
//   FAKE_LLM_REPLIES   JSON list, or path to a file with one: one item per `-p`
//                      call, the last one repeating (needs FAKE_LLM_LOG to
//                      count the calls). Items:
//                        { "output": {...} }                 success
//                        { "error": "text", "status": 429 }  failure, exit 1
//                        { "raw": "text" }                   stdout as is
//                      each may set "delayMs". Default: [{ "output": {} }]
//   FAKE_LLM_DELAY_MS  delay before every `-p` reply
//   FAKE_LLM_LOG       file that gets one JSON line when a call starts (kind,
//                      pid, args, env names, input, cwd) and one when it ends
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const env = process.env;
const args = process.argv.slice(2);
const kind = args[0] === 'auth' ? 'auth' : 'prompt';

function log(entry) {
  if (env.FAKE_LLM_LOG) {
    appendFileSync(env.FAKE_LLM_LOG, `${JSON.stringify(entry)}\n`);
  }
}

function previousPrompts() {
  if (!env.FAKE_LLM_LOG) return 0;
  try {
    return readFileSync(env.FAKE_LLM_LOG, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((e) => e.kind === 'prompt' && e.event === 'start').length;
  } catch {
    return 0;
  }
}

// The message the real program prints for a schema it can't use, if any.
function schemaError() {
  const flag = args.indexOf('--json-schema');
  if (flag === -1) return undefined;
  const prefix = 'Error: --json-schema is not a valid JSON Schema';
  try {
    const { $schema } = JSON.parse(args[flag + 1]);
    if (!$schema || /draft-07/.test($schema)) return undefined;
    return `${prefix}: no schema with key or ref "${$schema}"`;
  } catch {
    return prefix;
  }
}

function finish(stdout, exitCode) {
  log({ kind, event: 'end', pid: process.pid });
  process.stdout.write(stdout);
  process.exitCode = exitCode;
}

let input = '';
if (kind === 'prompt') {
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) input += chunk;
}
const index = previousPrompts();
log({
  kind,
  event: 'start',
  pid: process.pid,
  args,
  env: Object.keys(env),
  input,
  cwd: process.cwd(),
  cwdFiles: readdirSync(process.cwd()),
});

const badSchema = schemaError();
if (badSchema) {
  process.stderr.write(`${badSchema}\n`);
  finish('', 1);
} else if (kind === 'auth') {
  const mode = env.FAKE_LLM_AUTH || 'plan';
  const loggedIn = mode !== 'logged_out';
  const status = {
    loggedIn,
    authMethod: !loggedIn ? 'none' : mode === 'plan' ? 'claude.ai' : mode,
    apiProvider: 'firstParty',
    ...(loggedIn && { email: 'pessoa@example.com' }),
  };
  finish(JSON.stringify(status), loggedIn ? 0 : 1);
} else {
  const source = env.FAKE_LLM_REPLIES || '[{"output":{}}]';
  const replies = JSON.parse(
    source.trimStart().startsWith('[') ? source : readFileSync(source, 'utf8'),
  );
  const reply = replies[Math.min(index, replies.length - 1)];
  await sleep(Number(reply.delayMs ?? env.FAKE_LLM_DELAY_MS ?? 0));
  if (reply.raw !== undefined) {
    finish(reply.raw, 1);
  } else {
    const failed = reply.error !== undefined;
    finish(
      JSON.stringify({
        type: 'result',
        // The real program says "success" even on failures.
        subtype: reply.subtype ?? 'success',
        is_error: failed,
        result: failed ? reply.error : JSON.stringify(reply.output),
        ...(failed
          ? { api_error_status: reply.status }
          : { structured_output: reply.output }),
      }),
      failed ? 1 : 0,
    );
  }
}
