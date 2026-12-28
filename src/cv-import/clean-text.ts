/// <reference lib="es2024.string" />
// What a request or an answer may carry that must not go on.

// Every control character but the line break and the tab.
const CONTROL = /(?![\n\t])\p{Cc}/gu;
// The space before the slash is its own group, so a long run of spaces is read
// only once.
const CURRICULO_TAG = /<\s*(?:\/\s*)?curriculo\s*>/giu;

/**
 * Every string in NFC, without control characters or half a surrogate pair: Postgres
 * refuses `\u0000` in JSON, which would fail the save after a paid call.
 */
export function cleanStrings<T>(value: T): T {
  const visit = (node: unknown): unknown => {
    if (typeof node === 'string') {
      return node.replace(CONTROL, '').toWellFormed().normalize('NFC');
    }
    if (Array.isArray(node)) return node.map(visit);
    if (node === null || typeof node !== 'object') return node;
    return Object.fromEntries(
      Object.entries(node).map(([key, child]) => [key, visit(child)]),
    );
  };
  return visit(value) as T;
}

/** So that no CV can close its tag and pass for an instruction. */
export function removeCurriculoTags(text: string): string {
  // Until none is left: removing one may put another together.
  let previous;
  do {
    previous = text;
    text = text.replace(CURRICULO_TAG, '');
  } while (text !== previous);
  return text;
}
