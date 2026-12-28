import { spawn } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** `args` is a prefix, used when the program is a script run by Node. */
export type ClaudeCommand = { file: string; args: string[] };

export type ProcessResult = {
  /** `null` when the program was killed or could not start. */
  code: number | null;
  stdout: string;
  spawnFailed: boolean;
  timedOut: boolean;
};

export function findClaude(
  env: NodeJS.ProcessEnv,
  home: string,
  platform: NodeJS.Platform,
): ClaudeCommand | null {
  // A configured path never falls back to another program.
  if (env.CLAUDE_PATH) {
    return isFile(env.CLAUDE_PATH) ? toCommand(env.CLAUDE_PATH) : null;
  }
  const name = platform === 'win32' ? 'claude.exe' : 'claude';
  const separator = platform === 'win32' ? ';' : ':';
  const folders = [
    ...(env.PATH ?? env.Path ?? '').split(separator).filter(Boolean),
    join(home, '.local', 'bin'),
    ...extensionFolders(home),
  ];
  const file = folders.map((folder) => join(folder, name)).find(isFile);
  return file ? toCommand(file) : null;
}

/** The binary folders of the VS Code extension, newest version first. */
function extensionFolders(home: string): string[] {
  const root = join(home, '.vscode', 'extensions');
  let names: string[];
  try {
    names = readdirSync(root);
  } catch {
    return [];
  }
  return names
    .filter((name) => name.startsWith('anthropic.claude-code-'))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    .map((name) => join(root, name, 'resources', 'native-binary'));
}

function isFile(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

function toCommand(file: string): ClaudeCommand {
  return /\.m?js$/.test(file)
    ? { file: process.execPath, args: [file] }
    : { file, args: [] };
}

/**
 * The child's environment: nothing that could switch it to a paid key or
 * provider, or make it think it runs inside another Claude Code session.
 */
export function childEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(env).filter(
      ([key]) =>
        key === 'CLAUDE_CONFIG_DIR' || !/^(ANTHROPIC|CLAUDE)/i.test(key),
    ),
  );
}

/** Runs the program once, feeding `input` to stdin. */
export function runClaude(
  command: ClaudeCommand,
  args: string[],
  options: {
    cwd: string;
    input: string;
    timeoutMs: number;
    signal: AbortSignal;
  },
): Promise<ProcessResult> {
  const { cwd, input, timeoutMs, signal } = options;
  return new Promise((resolve) => {
    const result: ProcessResult = {
      code: null,
      stdout: '',
      spawnFailed: false,
      timedOut: false,
    };
    if (signal.aborted) return resolve(result);

    const child = spawn(command.file, [...command.args, ...args], {
      cwd,
      env: childEnv(process.env),
      shell: false,
      windowsHide: true,
    });
    const kill = () => child.kill('SIGKILL');
    const timer = setTimeout(() => {
      result.timedOut = true;
      kill();
    }, timeoutMs);
    signal.addEventListener('abort', kill);

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => (result.stdout += chunk));
    child.stderr.resume();
    child.on('error', () => (result.spawnFailed = child.pid === undefined));
    child.on('close', (code) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', kill);
      resolve({ ...result, code });
    });
    // A program that exits before reading everything breaks the pipe.
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
  });
}
