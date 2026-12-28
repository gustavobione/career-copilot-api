import type { Language } from '../profile/languages.js';

// Common words and CV headings that the other language does not use.
const PORTUGUESE =
  /^(de|da|dos|das|e|o|os|em|na|para|com|que|um|uma|por|ao|não|resumo|experiência|formação|habilidades|competências|projetos|idiomas)$/;
const ENGLISH =
  /^(the|and|of|to|in|for|with|on|at|from|by|an|is|summary|experience|education|skills|projects|languages)$/;

/** Portuguese unless English words are the majority. */
export function detectLanguage(text: string): Language {
  const words =
    text
      .normalize('NFC')
      .toLowerCase()
      .match(/\p{L}+/gu) ?? [];
  const count = (pattern: RegExp) =>
    words.filter((word) => pattern.test(word)).length;
  return count(ENGLISH) > count(PORTUGUESE) ? 'en' : 'pt-BR';
}
