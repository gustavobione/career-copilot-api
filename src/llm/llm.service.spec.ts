import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Logger } from '@nestjs/common';
import { z } from 'zod';
import { LlmService } from './llm.service.js';

const fake = fileURLToPath(
  new URL('../../test/fixtures/fake-claude.mjs', import.meta.url),
);

const task = {
  prompt: 'Copie o nome.',
  schema: z.object({ name: z.string() }),
};
const ok = { output: { name: 'Ana Exemplo' } };
const limit = { error: "You've hit your session limit · resets 3pm" };

type Entry = {
  kind: 'auth' | 'prompt';
  event: 'start' | 'end';
  pid: number;
  args: string[];
  env: string[];
  input: string;
  cwd: string;
  cwdFiles: string[];
};

describe('LlmService', () => {
  let dir: string;
  let logFile: string;
  let service: LlmService;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'llm-spec-'));
    logFile = join(dir, 'calls.jsonl');
    vi.stubEnv('CLAUDE_PATH', fake);
    vi.stubEnv('FAKE_LLM_LOG', logFile);
    vi.stubEnv('FAKE_LLM_AUTH', 'plan');
    vi.stubEnv('FAKE_LLM_DELAY_MS', '0');
    replies(ok);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    service = new LlmService();
  });

  afterEach(async () => {
    await service.onModuleDestroy();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  const replies = (...list: object[]) =>
    vi.stubEnv('FAKE_LLM_REPLIES', JSON.stringify(list));

  const entries = (): Entry[] =>
    existsSync(logFile)
      ? readFileSync(logFile, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((line) => JSON.parse(line) as Entry)
      : [];

  const starts = (kind: Entry['kind']) =>
    entries().filter((e) => e.kind === kind && e.event === 'start');

  const promptStarted = () =>
    vi.waitFor(() => expect(starts('prompt')).toHaveLength(1), {
      timeout: 5000,
    });

  const isAlive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };

  it('devolve a saída validada', async () => {
    await expect(service.run(task, 'texto do CV')).resolves.toEqual(ok.output);
  });

  it('manda o texto por stdin, isolado e sem variáveis de cobrança', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-nao-usar');
    vi.stubEnv('CLAUDE_CODE_USE_BEDROCK', '1');
    vi.stubEnv('CLAUDE_MODEL_READ', '');

    await service.run(task, 'texto secreto do CV');

    const [call] = starts('prompt');
    expect(call.input).toBe('texto secreto do CV');
    expect(call.args.join(' ')).not.toContain('texto secreto');
    const schema = JSON.stringify(
      z.toJSONSchema(task.schema, { target: 'draft-7' }),
    );
    // prettier-ignore
    expect(call.args).toEqual([
      '-p',
      '--model', 'sonnet',
      '--effort', 'low',
      '--tools', '',
      '--strict-mcp-config',
      '--setting-sources', '',
      '--no-session-persistence',
      '--output-format', 'json',
      '--json-schema', schema,
      '--system-prompt', 'Copie o nome.',
    ]);
    expect(call.env).not.toContain('ANTHROPIC_API_KEY');
    expect(call.env).not.toContain('CLAUDE_CODE_USE_BEDROCK');
    expect(call.cwdFiles).toEqual([]);
  });

  it('usa o modelo de CLAUDE_MODEL_READ', async () => {
    vi.stubEnv('CLAUDE_MODEL_READ', 'haiku');
    await service.run(task, 'texto');
    const { args } = starts('prompt')[0];
    expect(args[args.indexOf('--model') + 1]).toBe('haiku');
  });

  it('apaga a pasta temporária ao desligar', async () => {
    await service.run(task, 'texto');
    const { cwd } = starts('prompt')[0];
    expect(existsSync(cwd)).toBe(true);
    await service.onModuleDestroy();
    expect(existsSync(cwd)).toBe(false);
  });

  it.each([
    ['console', 'que cobra por uso'],
    ['logged_out', 'sem login'],
  ])('login %s → 503 sem nenhuma chamada -p', async (auth, message) => {
    vi.stubEnv('FAKE_LLM_AUTH', auth);
    await expect(service.run(task, 'texto')).rejects.toMatchObject({
      status: 503,
      code: 'LLM_UNAVAILABLE',
      message: expect.stringContaining(message),
    });
    expect(starts('prompt')).toHaveLength(0);
  });

  it('sem o programa → 503', async () => {
    vi.stubEnv('CLAUDE_PATH', join(dir, 'nada.exe'));
    await expect(service.status()).resolves.toMatchObject({
      connected: false,
      reason: 'NOT_INSTALLED',
    });
    await expect(service.run(task, 'texto')).rejects.toMatchObject({
      status: 503,
      message: 'Não achei o Claude Code neste computador.',
    });
  });

  it.each([
    limit,
    { error: 'Request rejected (429)' },
    { error: 'Too many requests', status: 429 },
  ])(
    'limite → 429 com o texto original e uma só chamada: $error',
    async (r) => {
      replies(r);
      await expect(service.run(task, 'texto')).rejects.toMatchObject({
        status: 429,
        code: 'LLM_LIMIT',
        message: `O limite do seu plano do Claude acabou por agora. ${r.error}`,
      });
      expect(starts('prompt')).toHaveLength(1);
    },
  );

  it.each([
    ['Not logged in · Please run /login', 'sem login'],
    ['Login expired · Please run /login', 'sem login'],
    ['Failed to authenticate', 'sem login'],
    ['OAuth token revoked', 'sem login'],
    ['Credit balance is too low', 'que cobra por uso'],
  ])('"%s" → 503 sem nova tentativa', async (error, message) => {
    replies({ error });
    await expect(service.run(task, 'texto')).rejects.toMatchObject({
      status: 503,
      code: 'LLM_UNAVAILABLE',
      message: expect.stringContaining(message),
    });
    expect(starts('prompt')).toHaveLength(1);
  });

  it.each([
    ['fora do schema', { output: { name: 1 } }],
    ['sem structured_output', { output: undefined }],
    [
      'error_max_structured_output_retries',
      { error: 'x', subtype: 'error_max_structured_output_retries' },
    ],
    ['que não é JSON', { raw: 'quebrou' }],
  ])('resposta %s e depois válida → 2 chamadas', async (_, bad) => {
    replies(bad, ok);
    await expect(service.run(task, 'texto')).resolves.toEqual(ok.output);
    expect(starts('prompt')).toHaveLength(2);
  });

  it('inválida duas vezes → 502', async () => {
    replies({ output: { name: 1 } });
    await expect(service.run(task, 'texto')).rejects.toMatchObject({
      status: 502,
      code: 'LLM_FAILED',
    });
    expect(starts('prompt')).toHaveLength(2);
  });

  it('duas chamadas juntas não se sobrepõem', async () => {
    vi.stubEnv('FAKE_LLM_DELAY_MS', '200');
    await Promise.all([service.run(task, 'um'), service.run(task, 'dois')]);
    expect(
      entries()
        .filter((e) => e.kind === 'prompt')
        .map((e) => e.event),
    ).toEqual(['start', 'end', 'start', 'end']);
  });

  it('uma falha não trava a fila', async () => {
    replies(limit, ok);
    const first = service.run(task, 'um');
    const second = service.run(task, 'dois');
    await expect(first).rejects.toMatchObject({ code: 'LLM_LIMIT' });
    await expect(second).resolves.toEqual(ok.output);
  });

  it('cancelar na fila não abre processo', async () => {
    vi.stubEnv('FAKE_LLM_DELAY_MS', '500');
    const first = service.run(task, 'um');
    const controller = new AbortController();
    const second = service.run(task, 'dois', controller.signal);
    let firstDone = false;
    void first.then(() => (firstDone = true));
    controller.abort();

    await expect(second).rejects.toMatchObject({
      status: 499,
      code: 'CANCELED',
    });
    expect(firstDone).toBe(false);
    await first;
    // Give the queue a turn to reach the canceled job.
    await service.run(task, 'três');
    expect(starts('prompt').map((e) => e.input)).toEqual(['um', 'três']);
    expect(starts('auth')).toHaveLength(2);
  });

  it('cancelar rodando encerra o processo filho', async () => {
    vi.stubEnv('FAKE_LLM_DELAY_MS', '30000');
    const controller = new AbortController();
    const run = service.run(task, 'texto', controller.signal);
    const rejected = expect(run).rejects.toMatchObject({
      status: 499,
      code: 'CANCELED',
    });
    await promptStarted();
    controller.abort();
    await rejected;
    expect(isAlive(starts('prompt')[0].pid)).toBe(false);
  });

  it('desligar encerra o processo filho e apaga a pasta', async () => {
    vi.stubEnv('FAKE_LLM_DELAY_MS', '30000');
    const rejected = expect(service.run(task, 'texto')).rejects.toMatchObject({
      code: 'CANCELED',
    });
    await promptStarted();
    await service.onModuleDestroy();
    await rejected;
    const { pid, cwd } = starts('prompt')[0];
    expect(isAlive(pid)).toBe(false);
    expect(existsSync(cwd)).toBe(false);
  });

  it('tempo esgotado → 504 sem nova tentativa', async () => {
    vi.stubEnv('FAKE_LLM_DELAY_MS', '30000');
    service.timeoutMs = 1500;
    await expect(service.run(task, 'texto')).rejects.toMatchObject({
      status: 504,
      code: 'LLM_FAILED',
      message: 'O Claude demorou mais de 2 minutos e foi interrompido.',
    });
    expect(starts('prompt')).toHaveLength(1);
    expect(isAlive(starts('prompt')[0].pid)).toBe(false);
  });

  it('registra o código de saída quando não vem JSON', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    replies({ raw: 'texto secreto quebrado' }, ok);

    await service.run(task, 'texto');

    expect(warn.mock.calls).toEqual([
      ['Claude attempt 1 gave no usable answer (exit code 1)'],
    ]);
  });

  it('o log não contém a entrada nem a saída', async () => {
    const lines: unknown[] = [];
    for (const level of ['log', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(Logger.prototype, level).mockImplementation((...args) => {
        lines.push(...args);
      });
    }
    await service.run(task, 'texto secreto');
    replies({ error: 'texto secreto na falha', status: 429 });
    await expect(service.run(task, 'texto secreto')).rejects.toThrow();

    const logged = JSON.stringify(lines);
    expect(logged).toMatch(/ok in \d+ ms/);
    expect(logged).toMatch(/LLM_LIMIT in \d+ ms/);
    expect(logged).not.toMatch(/secreto|Ana Exemplo|pessoa@example\.com/);
  });
});
