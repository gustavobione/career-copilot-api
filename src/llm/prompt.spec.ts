import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadPrompt } from './prompt.js';

describe('loadPrompt', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'prompts-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const write = (content: string) =>
    writeFileSync(join(dir, 'exemplo.md'), content);

  it('tira o cabeçalho e devolve a versão', () => {
    write('---\r\nversion: 2\r\n---\r\n\r\nCopie o texto.\r\n---\r\nFim.\r\n');
    expect(loadPrompt('exemplo', dir)).toEqual({
      version: '2',
      text: 'Copie o texto.\r\n---\r\nFim.',
    });
  });

  it('recusa um prompt sem versão', () => {
    write('Copie o texto.');
    expect(() => loadPrompt('exemplo', dir)).toThrow('exemplo');
  });
});
