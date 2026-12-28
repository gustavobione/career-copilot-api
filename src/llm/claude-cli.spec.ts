import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { childEnv, findClaude } from './claude-cli.js';

const exe = process.platform === 'win32' ? 'claude.exe' : 'claude';

describe('findClaude', () => {
  let home: string;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'find-claude-'));
  });

  afterEach(() => {
    rmSync(home, { recursive: true, force: true });
  });

  function install(...parts: string[]): string {
    const file = join(home, ...parts);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, '');
    return file;
  }

  const extension = (version: string) =>
    install(
      '.vscode',
      'extensions',
      `anthropic.claude-code-${version}-win32-x64`,
      'resources',
      'native-binary',
      exe,
    );

  const find = (env: NodeJS.ProcessEnv) =>
    findClaude(env, home, process.platform);

  it('usa CLAUDE_PATH antes de qualquer outro', () => {
    const chosen = install('custom', exe);
    install('.local', 'bin', exe);
    expect(find({ CLAUDE_PATH: chosen })).toEqual({ file: chosen, args: [] });
  });

  it('roda um CLAUDE_PATH .mjs com o Node', () => {
    const script = install('custom', 'claude.mjs');
    expect(find({ CLAUDE_PATH: script })).toEqual({
      file: process.execPath,
      args: [script],
    });
  });

  it('CLAUDE_PATH que não existe não cai em outro programa', () => {
    install('.local', 'bin', exe);
    expect(find({ CLAUDE_PATH: join(home, 'nada') })).toBeNull();
  });

  it('PATH vem antes de ~/.local/bin, que vem antes da extensão', () => {
    const inExtension = extension('2.1.1');
    expect(find({})?.file).toBe(inExtension);
    const local = install('.local', 'bin', exe);
    expect(find({})?.file).toBe(local);
    const inPath = install('tools', exe);
    const PATH = [join(home, 'vazio'), join(home, 'tools')].join(delimiter);
    expect(find({ PATH })?.file).toBe(inPath);
  });

  it('escolhe a versão 2.1.358 e não a 2.1.99', () => {
    extension('2.1.99');
    const newest = extension('2.1.358');
    expect(find({})).toEqual({ file: newest, args: [] });
  });

  it('devolve null sem nada instalado', () => {
    expect(find({})).toBeNull();
  });
});

describe('childEnv', () => {
  it('tira as variáveis de cobrança e do Claude Code', () => {
    const env = childEnv({
      PATH: '/bin',
      CLAUDE_CONFIG_DIR: '/config',
      ANTHROPIC_API_KEY: 'x',
      ANTHROPIC_AUTH_TOKEN: 'x',
      ANTHROPIC_BASE_URL: 'x',
      CLAUDE_CODE_USE_BEDROCK: '1',
      CLAUDECODE: '1',
      anthropic_model: 'x',
    });
    expect(env).toEqual({ PATH: '/bin', CLAUDE_CONFIG_DIR: '/config' });
  });
});
