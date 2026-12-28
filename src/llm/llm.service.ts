import { mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { z } from 'zod';
import { ApiError } from '../common/api-error.js';
import { type ClaudeCommand, findClaude, runClaude } from './claude-cli.js';

export const LlmStatusSchema = z.object({
  connected: z.boolean(),
  reason: z.enum(['NOT_INSTALLED', 'LOGGED_OUT', 'NOT_A_PLAN']).optional(),
  message: z.string(),
});

export type LlmStatus = z.infer<typeof LlmStatusSchema>;

export type LlmTask<S extends z.ZodType> = {
  /** The system prompt. */
  prompt: string;
  schema: S;
};

const CONNECTED: LlmStatus = {
  connected: true,
  message: 'Claude conectado pelo seu plano.',
};
const NOT_INSTALLED: LlmStatus = {
  connected: false,
  reason: 'NOT_INSTALLED',
  message: 'Não achei o Claude Code neste computador.',
};
const LOGGED_OUT: LlmStatus = {
  connected: false,
  reason: 'LOGGED_OUT',
  message:
    'O Claude Code está sem login. Entre com a sua conta pela extensão do VS Code.',
};
const NOT_A_PLAN: LlmStatus = {
  connected: false,
  reason: 'NOT_A_PLAN',
  message:
    'O Claude Code está com um login que cobra por uso. Entre com a conta do seu plano.',
};

const STATUS_TIMEOUT_MS = 30_000;
const LIMIT =
  /hit your .*limit|usage limit|(session|weekly|opus|sonnet) limit|\(429\)/i;
const LOGIN = /log ?in|authenticat|oauth/i;
const PAY_PER_USE = /credit balance/i;

/** What `claude -p --output-format json` prints, as far as it matters here. */
type Reply = {
  is_error?: boolean;
  result?: unknown;
  api_error_status?: unknown;
  structured_output?: unknown;
};

/** Talks to the owner's Claude plan through the installed Claude Code. */
@Injectable()
export class LlmService implements OnModuleDestroy {
  /** Per attempt. Tests shorten it. */
  timeoutMs = 120_000;

  private readonly logger = new Logger(LlmService.name);
  private readonly shutdown = new AbortController();
  private queue: Promise<unknown> = Promise.resolve();
  private workDir?: Promise<string>;

  async status(signal?: AbortSignal): Promise<LlmStatus> {
    const command = this.find();
    return command
      ? this.authStatus(command, this.stopOn(signal))
      : NOT_INSTALLED;
  }

  /** One task at a time, in the order asked. */
  run<S extends z.ZodType>(
    task: LlmTask<S>,
    input: string,
    signal?: AbortSignal,
  ): Promise<z.output<S>> {
    return new Promise((resolve, reject) => {
      // Only while waiting: a running task rejects once its process is gone.
      const leave = () => reject(canceled());
      signal?.addEventListener('abort', leave, { once: true });
      const turn = this.queue.then(() => {
        signal?.removeEventListener('abort', leave);
        return this.timed(task, input, this.stopOn(signal));
      });
      this.queue = turn.catch(() => undefined);
      turn.then(resolve, reject);
    });
  }

  async onModuleDestroy(): Promise<void> {
    this.shutdown.abort();
    // Windows can't remove the folder while a process runs in it.
    await this.queue;
    if (this.workDir) {
      await rm(await this.workDir, {
        recursive: true,
        force: true,
        maxRetries: 3,
      });
    }
  }

  private async timed<S extends z.ZodType>(
    task: LlmTask<S>,
    input: string,
    signal: AbortSignal,
  ): Promise<z.output<S>> {
    if (signal.aborted) throw canceled();
    const startedAt = Date.now();
    let outcome = 'ok';
    try {
      return await this.ask(task, input, signal);
    } catch (error) {
      outcome = error instanceof ApiError ? error.code : 'INTERNAL';
      throw error;
    } finally {
      this.logger.log(`Claude task ${outcome} in ${Date.now() - startedAt} ms`);
    }
  }

  private async ask<S extends z.ZodType>(
    task: LlmTask<S>,
    input: string,
    signal: AbortSignal,
  ): Promise<z.output<S>> {
    // Before every call, so a pay-per-use login is never charged.
    const command = this.find();
    if (!command) throw unavailable(NOT_INSTALLED);
    const status = await this.authStatus(command, signal);
    if (!status.connected) throw unavailable(status);

    const args = [
      '-p',
      '--model',
      process.env.CLAUDE_MODEL_READ || 'sonnet',
      '--effort',
      'low',
      // No tools, settings, MCP servers or saved conversation.
      '--tools',
      '',
      '--strict-mcp-config',
      '--setting-sources',
      '',
      '--no-session-persistence',
      '--output-format',
      'json',
      '--json-schema',
      // The program rejects Zod's default draft (2020-12).
      JSON.stringify(z.toJSONSchema(task.schema, { target: 'draft-7' })),
      '--system-prompt',
      task.prompt,
    ];
    // A second attempt only for an unusable answer.
    for (let attempt = 1; attempt <= 2; attempt++) {
      const run = await runClaude(command, args, {
        cwd: await this.folder(),
        input,
        timeoutMs: this.timeoutMs,
        signal,
      });
      if (signal.aborted) throw canceled();
      if (run.timedOut) {
        throw new ApiError(
          504,
          'LLM_FAILED',
          'O Claude demorou mais de 2 minutos e foi interrompido.',
        );
      }
      const reply = parseJson<Reply>(run.stdout);
      if (reply && !reply.is_error && run.code === 0) {
        const output = task.schema.safeParse(reply.structured_output);
        if (output.success) return output.data;
      } else if (reply) {
        throwIfAccountProblem(reply);
      }
      // Only the number: the program's output may quote the input.
      this.logger.warn(
        `Claude attempt ${attempt} gave no usable answer (exit code ${run.code})`,
      );
    }
    throw new ApiError(
      502,
      'LLM_FAILED',
      'O Claude não devolveu uma resposta que desse para usar. Tente de novo.',
    );
  }

  private async authStatus(
    command: ClaudeCommand,
    signal: AbortSignal,
  ): Promise<LlmStatus> {
    const run = await runClaude(command, ['auth', 'status'], {
      cwd: await this.folder(),
      input: '',
      timeoutMs: STATUS_TIMEOUT_MS,
      signal,
    });
    if (signal.aborted) throw canceled();
    if (run.spawnFailed) return NOT_INSTALLED;
    // Signed out exits with code 1 and still prints the JSON.
    const auth = parseJson<{ loggedIn?: unknown; authMethod?: unknown }>(
      run.stdout,
    );
    if (typeof auth?.loggedIn !== 'boolean') {
      throw new ApiError(
        502,
        'LLM_FAILED',
        'Não consegui conferir o login do Claude Code.',
      );
    }
    if (!auth.loggedIn) return LOGGED_OUT;
    return auth.authMethod === 'claude.ai' ? CONNECTED : NOT_A_PLAN;
  }

  private find(): ClaudeCommand | null {
    return findClaude(process.env, homedir(), process.platform);
  }

  /** Aborts on the caller's cancel or when the app shuts down. */
  private stopOn(signal?: AbortSignal): AbortSignal {
    return signal
      ? AbortSignal.any([signal, this.shutdown.signal])
      : this.shutdown.signal;
  }

  /** An empty folder, so the program finds no project files around it. */
  private folder(): Promise<string> {
    return (this.workDir ??= mkdtemp(join(tmpdir(), 'career-copilot-claude-')));
  }
}

function parseJson<T>(text: string): T | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null
      ? (value as T)
      : undefined;
  } catch {
    return undefined;
  }
}

/** Limit and login failures: trying again would not help. */
function throwIfAccountProblem(reply: Reply): void {
  const text = typeof reply.result === 'string' ? reply.result : '';
  if (reply.api_error_status === 429 || LIMIT.test(text)) {
    // The original text says when the limit resets.
    throw new ApiError(
      429,
      'LLM_LIMIT',
      `O limite do seu plano do Claude acabou por agora. ${text}`.trim(),
    );
  }
  if (PAY_PER_USE.test(text)) throw unavailable(NOT_A_PLAN);
  if (LOGIN.test(text)) throw unavailable(LOGGED_OUT);
}

function unavailable(status: LlmStatus): ApiError {
  return new ApiError(503, 'LLM_UNAVAILABLE', status.message);
}

function canceled(): ApiError {
  return new ApiError(499, 'CANCELED', 'O pedido ao Claude foi cancelado.');
}
