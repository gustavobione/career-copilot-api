import { z } from 'zod';
import {
  ADDRESS,
  BARE_DOMAIN,
  CEP,
  CONTACT_LABEL,
  DOCUMENTS,
  EMAIL,
  HEADER_LINES,
  HEADING_STARTS,
  JOB_WORDS,
  LINK,
  LINK_LABELS,
  LOCATION,
  MIN_FOREIGN_DIGITS,
  NAME_CONNECTORS,
  NAME_WORD,
  NOT_A_DOMAIN,
  PHONE,
  PLACEHOLDER,
} from './hide-patterns.js';

const HiddenKindSchema = z.enum([
  'NOME',
  'EMAIL',
  'TELEFONE',
  'DOCUMENTO',
  'ENDERECO',
  'LOCAL',
  'LINK',
  'OUTRO',
]);

export const HiddenSchema = z.object({
  placeholder: z.string(), // "[EMAIL_1]"
  value: z.string(),
  kind: HiddenKindSchema,
});

/** What the CV says about its owner; `''` when it was not found. */
export const FoundIdentitySchema = z.object({
  name: z.string(),
  location: z.string(),
  email: z.string(),
  phone: z.string(),
  links: z.array(z.object({ label: z.string(), url: z.string() })),
});

export type HiddenKind = z.infer<typeof HiddenKindSchema>;
export type Hidden = z.infer<typeof HiddenSchema>;
export type FoundIdentity = z.infer<typeof FoundIdentitySchema>;

type Span = { start: number; end: number; kind: HiddenKind };

/** The parts of a text already spoken for, so that no two values overlap. */
class Spans {
  readonly found: Span[] = [];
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

export function hidePersonalData(text: string): {
  text: string;
  hidden: Hidden[];
  identity: FoundIdentity;
} {
  const spans = new Spans(text);
  const headerEnd = endOfHeader(text);
  addContacts(spans, headerEnd);
  // Sites found once are hidden wherever else they are written.
  addValues(spans, valuesOf(spans, 'LINK'));
  addNumbers(spans);
  // Before the address, which would otherwise swallow the city.
  addLocations(spans, headerEnd);
  addAddresses(spans);

  const name = findName(spans, headerEnd);
  if (name) addNames(spans, [name]);

  const found = spans.sorted();
  const first = (kind: HiddenKind) => {
    const span = found.find((candidate) => candidate.kind === kind);
    return span ? spans.value(span) : '';
  };
  const links = [...new Set(valuesOf(spans, 'LINK').map(({ value }) => value))];
  const firstPass = replace(spans, []);
  return {
    // A second pass hides what was found once wherever else it is written, so
    // the text shown is the text `hideAgain` will send.
    ...hideAgain(firstPass.text, firstPass.hidden),
    identity: {
      name,
      location: first('LOCAL'),
      email: first('EMAIL'),
      phone: first('TELEFONE'),
      links: links.map(toLink),
    },
  };
}

/**
 * Hides, in a text edited after `hidePersonalData`, the values already known
 * and the new contacts, documents and addresses. Numbering goes on.
 */
export function hideAgain(
  text: string,
  hidden: Hidden[],
): { text: string; hidden: Hidden[] } {
  const spans = new Spans(text);
  addContacts(spans, endOfHeader(text));
  addValues(spans, [
    ...hidden.filter(({ kind }) => kind !== 'NOME'),
    ...valuesOf(spans, 'LINK'),
  ]);
  addNumbers(spans);
  addAddresses(spans);
  addNames(
    spans,
    hidden.filter(({ kind }) => kind === 'NOME').map(({ value }) => value),
  );
  return replace(spans, hidden);
}

// The protocol and `www.`, each on its own or both, and the final slash.
const ADDRESS_EXTRAS = /^(?:https?:\/\/)?(?:www\.)?|\/+$/gi;

/** Adds to the list, with the next number of its kind, what it lacks. */
function addKnown(list: Hidden[], kind: HiddenKind, raw: string): void {
  const value = raw.trim().normalize('NFC');
  const known = list.some((item) => item.kind === kind && item.value === value);
  if (!value || known) return;
  const numbers = list.flatMap(({ placeholder }) =>
    [...placeholder.matchAll(PLACEHOLDER)]
      .filter((match) => match[1] === kind)
      .map((match) => Number(match[2])),
  );
  const placeholder = `[${kind}_${Math.max(0, ...numbers) + 1}]`;
  list.push({ placeholder, value, kind });
}

/**
 * The list plus what these identities say, for `hideAgain`: a text may hold
 * the owner's data though nothing in it was recognized.
 */
export function withIdentities(
  hidden: Hidden[],
  ...identities: FoundIdentity[]
): Hidden[] {
  const list = [...hidden];
  for (const { name, location, email, phone, links } of identities) {
    addKnown(list, 'NOME', name);
    addKnown(list, 'LOCAL', location);
    addKnown(list, 'EMAIL', email);
    addKnown(list, 'TELEFONE', phone);
    for (const { url } of links) {
      addKnown(list, 'LINK', url);
      // And as a CV may write it: a site with no path has nothing else to be
      // told by.
      addKnown(list, 'LINK', url.trim().replace(ADDRESS_EXTRAS, ''));
    }
  }
  return list;
}

/** The list plus the terms the owner asked to hide before. */
export function withTerms(hidden: Hidden[], terms: string[]): Hidden[] {
  const list = [...hidden];
  for (const term of terms) addKnown(list, 'OUTRO', term);
  return list;
}

/** The terms plus those this list brings, one per spelling. */
export function rememberTerms(terms: string[], hidden: Hidden[]): string[] {
  const key = (term: string) => fold(term).text;
  const known = new Set(terms.map(key));
  const list = [...terms];
  for (const { kind, value } of hidden) {
    const term = value.trim().replace(/\s+/g, ' ');
    if (kind !== 'OUTRO' || !term || known.has(key(term))) continue;
    known.add(key(term));
    list.push(term);
  }
  return list;
}

/** Puts the values back into every string of an object or list. */
export function restore<T>(value: T, hidden: Hidden[]): T {
  const values = new Map(hidden.map((item) => [item.placeholder, item.value]));
  const visit = (node: unknown): unknown => {
    if (typeof node === 'string') {
      return node.replace(PLACEHOLDER, (found) => values.get(found) ?? found);
    }
    if (Array.isArray(node)) return node.map(visit);
    if (node === null || typeof node !== 'object') return node;
    return Object.fromEntries(
      Object.entries(node).map(([key, child]) => [key, visit(child)]),
    );
  };
  return visit(value) as T;
}

/** E-mails and links, ahead of the names they may hold. */
function addContacts(spans: Spans, headerEnd: number): void {
  spans.addMatches('EMAIL', EMAIL);
  for (const match of spans.text.matchAll(LINK)) {
    let end = match[0].length;
    while ('.:!?]'.includes(match[0][end - 1])) end -= 1;
    const link = match[0].slice(0, end);
    if (NOT_A_DOMAIN.test(link.split('/')[0])) continue;
    spans.add('LINK', match.index, match.index + end);
  }
  spans.addMatches('LINK', BARE_DOMAIN, headerEnd);
}

function addNumbers(spans: Spans): void {
  for (const pattern of DOCUMENTS) spans.addMatches('DOCUMENTO', pattern);
  for (const match of spans.text.matchAll(PHONE)) {
    const phone = match[0];
    const foreign = phone.startsWith('+') && !phone.startsWith('+55');
    if (foreign && phone.replace(/\D/g, '').length < MIN_FOREIGN_DIGITS) {
      continue;
    }
    spans.add('TELEFONE', match.index, match.index + phone.length);
  }
}

/** Addresses, up to whatever was already found on the line, and then CEPs. */
function addAddresses(spans: Spans): void {
  for (const match of spans.text.matchAll(ADDRESS)) {
    let end = spans.freeUntil(match.index, match.index + match[0].length);
    // The punctuation before what comes next is not part of it.
    while (' ,;.–-'.includes(spans.text[end - 1])) end -= 1;
    spans.add('ENDERECO', match.index, end);
  }
  // The CEPs written apart from an address.
  spans.addMatches('DOCUMENTO', CEP);
}

function valuesOf(
  spans: Spans,
  kind: HiddenKind,
): { value: string; kind: HiddenKind }[] {
  return spans
    .sorted()
    .filter((span) => span.kind === kind)
    .map((span) => ({ value: spans.value(span), kind }));
}

/** Kinds whose values are found however they are cased and accented. */
const ANY_SPELLING = new Set<HiddenKind>([
  'LOCAL',
  'ENDERECO',
  'EMAIL',
  'LINK',
  'OUTRO',
]);

/** Every other occurrence of these values, longest first. */
function addValues(
  spans: Spans,
  values: { value: string; kind: HiddenKind }[],
): void {
  const wordCharacter = /[\p{L}\p{N}]/u;
  const cuts = (a = '', b = '') =>
    wordCharacter.test(a) && wordCharacter.test(b);
  const exact = { text: spans.text, starts: undefined };
  let folded: ReturnType<typeof fold> | undefined;
  // One search for each thing to find, however often it was found.
  const searches = new Map(
    values.map(({ value, kind }) => {
      const loose = ANY_SPELLING.has(kind);
      // The owner's own terms are also found broken across lines.
      const spaced = kind === 'OUTRO';
      let needle = loose ? fold(value).text : value;
      if (spaced) needle = needle.trim().replace(/\s+/g, ' ');
      return [`${spaced} ${loose} ${needle}`, { needle, kind, loose, spaced }];
    }),
  );
  for (const { needle, kind, loose, spaced } of [...searches.values()].sort(
    (a, b) => b.needle.length - a.needle.length,
  )) {
    if (!needle) continue;
    const { text, starts } = loose ? (folded ??= fold(spans.text)) : exact;
    const found = spaced ? wordsIn(text, needle) : occurrences(text, needle);
    for (const [start, end] of found) {
      // Not a piece of a longer word or number.
      if (
        cuts(text[start - 1], text[start]) ||
        cuts(text[end - 1], text[end])
      ) {
        continue;
      }
      spans.add(
        kind,
        starts ? starts[start] : start,
        starts ? (starts[end] ?? spans.text.length) : end,
      );
    }
  }
}

/** Where the needle is written, as it is. */
function* occurrences(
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
function* wordsIn(text: string, needle: string): Generator<[number, number]> {
  // Literal words apart from the spaces, so no backtracking builds up.
  const pattern = new RegExp(needle.split(' ').map(escape).join('\\s+'), 'g');
  for (let match; (match = pattern.exec(text));) {
    yield [match.index, match.index + match[0].length];
    // An occurrence may overlap one that cuts a word.
    pattern.lastIndex = match.index + 1;
  }
}

/**
 * Cities in the header. A name written just before one, on the same line, is
 * told apart when the e-mail or a link spells it too.
 */
function addLocations(spans: Spans, headerEnd: number): void {
  const handle = handleOf(spans);
  for (const match of spans.text.matchAll(LOCATION)) {
    if (match.index >= headerEnd) break;
    const words = [...match[0].matchAll(/[\p{L}'’]+/gu)];
    let skip = 0;
    if (words.length > 2 && isSpeltIn(handle, words[0][0])) {
      // The last word before the state is always part of the city.
      for (let i = 1; i < words.length - 2; i += 1) {
        if (isSpeltIn(handle, words[i][0])) skip = words[i + 1].index;
      }
    }
    spans.add('LOCAL', match.index + skip, match.index + match[0].length);
  }
}

/** The user of each e-mail and the path of each link: they often spell a name. */
function handleOf(spans: Spans): string {
  const users = valuesOf(spans, 'EMAIL').map(
    ({ value }) => value.split('@')[0],
  );
  const paths = valuesOf(spans, 'LINK').map(({ value }) =>
    value.replace(/^https?:\/\//i, '').replace(/^[^/]*/, ''),
  );
  return fold([...new Set([...users, ...paths])].join(' ')).text;
}

function isSpeltIn(handle: string, word: string): boolean {
  const plain = fold(word).text;
  return (
    plain.length >= 3 && !NAME_CONNECTORS.has(plain) && handle.includes(plain)
  );
}

/** The end of the eighth line that has something in it. */
function endOfHeader(text: string): number {
  let lines = 0;
  for (const match of text.matchAll(/[^\n]+/g)) {
    if (match[0].trim() && ++lines === HEADER_LINES) {
      return match.index + match[0].length;
    }
  }
  return text.length;
}

/**
 * The header line that starts with 2 to 6 words of letters only and is spelt in
 * the e-mail or a link; failing that, the first that is not a heading.
 */
function findName(spans: Spans, headerEnd: number): string {
  const candidates: string[] = [];
  for (const match of spans.text.slice(0, headerEnd).matchAll(/[^\n]+/g)) {
    const start = match.index + match[0].length - match[0].trimStart().length;
    // Up to the contacts or city already found on the line.
    const free = spans.text.slice(
      start,
      spans.freeUntil(start, match.index + match[0].length),
    );
    // A headline may follow the name.
    const candidate = free
      .split(/[|·•,(]| [–—-] /)[0]
      .trim()
      .replace(CONTACT_LABEL, '');
    const words = beforeHeadline(candidate.split(/\s+/));
    if (
      words.length >= 2 &&
      words.length <= 6 &&
      words.every((word) => NAME_WORD.test(word)) &&
      !HEADING_STARTS.has(fold(words[0]).text)
    ) {
      candidates.push(words.join(' '));
    }
  }
  const handle = handleOf(spans);
  const spelt = candidates.find((candidate) =>
    candidate.split(/[\s-]+/).some((word) => isSpeltIn(handle, word)),
  );
  return spelt ?? candidates[0] ?? '';
}

/** The words ahead of the first one that belongs to a job title. */
function beforeHeadline(words: string[]): string[] {
  const job = words.findIndex((word) => JOB_WORDS.has(fold(word).text));
  return job === -1 ? words : words.slice(0, job);
}

/**
 * Hides each name whole, then its parts, as whole words and ignoring case and
 * accents. Written together (`anaexemplo`, `ana.exemplo`) counts as whole.
 */
function addNames(spans: Spans, names: string[]): void {
  const whole = new Set<string>();
  const parts = new Set<string>();
  for (const name of names) {
    const words = fold(name)
      .text.split(/[\s-]+/)
      .map((word) => word.replace(/\.$/, ''))
      .filter(Boolean);
    if (words.length === 0) continue;
    whole.add(together(words));
    if (words.length > 2) whole.add(together([words[0], words.at(-1)!]));
    for (const word of words) {
      const letters = word.match(/\p{L}/gu)?.length ?? 0;
      if (letters >= 3 && !NAME_CONNECTORS.has(word)) parts.add(escape(word));
    }
  }
  if (whole.size === 0) return;

  const folded = fold(spans.text);
  const longestFirst = (patterns: Set<string>) =>
    [...patterns].sort((a, b) => b.length - a.length);
  for (const pattern of [...longestFirst(whole), ...longestFirst(parts)]) {
    const word = new RegExp(
      `(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`,
      'gu',
    );
    for (const match of folded.text.matchAll(word)) {
      const end = match.index + match[0].length;
      spans.add(
        'NOME',
        folded.starts[match.index],
        folded.starts[end] ?? spans.text.length,
      );
    }
  }
}

function together(words: string[]): string {
  return words.map(escape).join('[\\s._-]*');
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The text in lower case without accents, and where each of its characters
 * starts in the original.
 */
function fold(text: string): { text: string; starts: number[] } {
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

/** Swaps each span for its placeholder; the same value gets the same one. */
function replace(
  spans: Spans,
  known: Hidden[],
): { text: string; hidden: Hidden[] } {
  const hidden = [...known];
  const placeholders = new Map(
    known.map((item) => [item.value, item.placeholder]),
  );
  // Numbers in use, including any placeholder already written in the text.
  const last = new Map<string, number>();
  for (const source of [spans.text, ...known.map((item) => item.placeholder)]) {
    for (const [, kind, number] of source.matchAll(PLACEHOLDER)) {
      last.set(kind, Math.max(last.get(kind) ?? 0, Number(number)));
    }
  }

  const pieces: string[] = [];
  let copied = 0;
  for (const span of spans.sorted()) {
    const value = spans.value(span);
    let placeholder = placeholders.get(value);
    if (!placeholder) {
      const number = (last.get(span.kind) ?? 0) + 1;
      last.set(span.kind, number);
      placeholder = `[${span.kind}_${number}]`;
      placeholders.set(value, placeholder);
      hidden.push({ placeholder, value, kind: span.kind });
    }
    pieces.push(spans.text.slice(copied, span.start), placeholder);
    copied = span.end;
  }
  pieces.push(spans.text.slice(copied));
  return { text: pieces.join(''), hidden };
}

function toLink(value: string): { label: string; url: string } {
  const url = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  const domain = url
    .split('/')[2]
    .toLowerCase()
    .replace(/^www\./, '');
  const known = LINK_LABELS.find(
    ([site]) => domain === site || domain.endsWith(`.${site}`),
  );
  return { label: known?.[1] ?? domain, url };
}
