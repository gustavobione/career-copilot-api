import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';

// Two levels up from both `src/llm` and `dist/llm`.
const PROMPTS_DIR = join(import.meta.dirname, '..', '..', 'prompts');

const HeaderSchema = z.object({
  version: z.union([z.string(), z.number()]).transform(String),
});

/** Reads `prompts/<name>.md`: a YAML header with `version`, then the prompt. */
export function loadPrompt(
  name: string,
  dir = PROMPTS_DIR,
): { version: string; text: string } {
  const content = readFileSync(join(dir, `${name}.md`), 'utf8');
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(content);
  const header = HeaderSchema.safeParse(match && parse(match[1]));
  if (!match || !header.success) {
    throw new Error(`Prompt "${name}" has no header with a version`);
  }
  return { version: header.data.version, text: match[2].trim() };
}
