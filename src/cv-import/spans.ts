import { PLACEHOLDER } from './hide-patterns.js';
import type { HiddenKind } from './hide.js';

export type Span = { start: number; end: number; kind: HiddenKind };

/** The parts of a text already spoken for, so that no two values overlap. */
export class Spans {
  found: Span[] = [];
  private readonly taken: Uint8Array;

  constructor(readonly text: string) {
    this.taken = new Uint8Array(text.length);
    for (const match of text.matchAll(PLACEHOLDER)) {
      this.taken.fill(1, match.index, match.index + match[0].length);
    }
  }

  isFree(start: number, end: number): boolean {
    return this.freeUntil(start, end) === end;
  }

  add(kind: HiddenKind, start: number, end: number): void {
    if (end <= start || !this.isFree(start, end)) return;
    this.taken.fill(1, start, end);
    this.found.push({ start, end, kind });
  }

  /** Every match, or its first group when the pattern has the `d` flag. */
  addMatches(kind: HiddenKind, pattern: RegExp, until = Infinity): void {
    for (const match of this.text.matchAll(pattern)) {
      if (match.index >= until) break;
      const group = match.indices?.[1];
      const [start, end] = group ?? [
        match.index,
        match.index + match[0].length,
      ];
      this.add(kind, start, end);
    }
  }

  /**
   * Makes each range that is not inside one span take the place of the spans it
   * touches, as one `OUTRO` from the first start to the last end. A range on a
   * placeholder is left out. All at once, so that their order does not matter.
   */
  cover(ranges: [number, number][]): void {
    // What holds each position: a span, a placeholder (-1) or nothing.
    const owner = new Int32Array(this.text.length);
    for (const match of this.text.matchAll(PLACEHOLDER)) {
      owner.fill(-1, match.index, match.index + match[0].length);
    }
    this.found.forEach(({ start, end }, i) => owner.fill(i + 1, start, end));

    const added: Span[] = ranges
      .filter(([start, end]) => {
        const inOneSpan = owner[start] > 0 && owner[start] === owner[end - 1];
        return !inOneSpan && !owner.subarray(start, end).includes(-1);
      })
      .map(([start, end]) => ({ start, end, kind: 'OUTRO' }));
    const merged: Span[] = [];
    for (const span of [...this.found, ...added].sort(
      (a, b) => a.start - b.start,
    )) {
      const last = merged.at(-1);
      if (last && span.start < last.end) {
        // Spans do not overlap each other, so one of these is a new range.
        last.end = Math.max(last.end, span.end);
        last.kind = 'OUTRO';
      } else {
        merged.push({ ...span });
      }
    }
    for (const { start, end } of merged) this.taken.fill(1, start, end);
    this.found = merged;
  }

  /** The first taken position at or after `start`, or `end`. */
  freeUntil(start: number, end: number): number {
    // A view of the range: searching on to the end of the text for every value
    // would be quadratic.
    const next = this.taken.subarray(start, end).indexOf(1);
    return next === -1 ? end : start + next;
  }

  value({ start, end }: Span): string {
    return this.text.slice(start, end);
  }

  /** Spans in text order. */
  sorted(): Span[] {
    return this.found.sort((a, b) => a.start - b.start);
  }
}

/** Where the needle is written, as it is. */
export function* occurrences(
  text: string,
  needle: string,
): Generator<[number, number]> {
  let start = text.indexOf(needle);
  while (start !== -1) {
    yield [start, start + needle.length];
    start = text.indexOf(needle, start + 1);
  }
}

/** Where its words are written in a row, whatever space is between them. */
export function* wordsIn(
  text: string,
  needle: string,
): Generator<[number, number]> {
  // Literal words apart from the spaces, so no backtracking builds up.
  const pattern = new RegExp(needle.split(' ').map(escape).join('\\s+'), 'g');
  for (let match; (match = pattern.exec(text));) {
    yield [match.index, match.index + match[0].length];
    // An occurrence may overlap one that cuts a word.
    pattern.lastIndex = match.index + 1;
  }
}

export function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** What tells two terms apart: no case, no accents, single spaces. */
export function termKey(term: string): string {
  return fold(term).text.trim().replace(/\s+/g, ' ');
}

/**
 * The text in lower case without accents, and where each of its characters
 * starts in the original.
 */
export function fold(text: string): { text: string; starts: number[] } {
  let folded = '';
  const starts: number[] = [];
  let index = 0;
  for (const character of text) {
    const plain = character
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase();
    folded += plain;
    for (let i = 0; i < plain.length; i += 1) starts.push(index);
    index += character.length;
  }
  return { text: folded, starts };
}
