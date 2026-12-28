import { z } from 'zod';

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

const PLACEHOLDER = /\[([A-Z]+)_(\d+)\]/g;

// Every pattern runs over whole files, so none may backtrack without bound:
// repetitions are bounded or split by a literal, and a lookbehind keeps a
// match from starting in the middle of a run.

/** A space that is not a line break. */
const GAP = '[^\\S\\n]';

const EMAIL =
  /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;

// `http(s)://…`, `www.…` or `domain.tld/path`.
const LINK =
  /(?<![\p{L}\p{N}@._-])(?:https?:\/\/[^\s|·<>,;()]+|www\.[^\s|·<>,;()]+|(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}\/[^\s|·<>,;()]*)/giu;

// Technology names that look like a domain before a slash.
const NOT_A_DOMAIN =
  /^(?:[\p{L}\p{N}-]+\.(?:js|ts)|(?:asp|vb|ado)\.net|socket\.io)$/iu;

// A site with no path, only looked for in the header. Lower case, so that
// "ASP.NET" stays.
const BARE_DOMAIN =
  /(?<![\p{L}\p{N}@._/-])(?:[a-z0-9-]+\.)+(?:com|br|dev|me|net|org|site|online|xyz|tech|design|github\.io|vercel\.app|netlify\.app)(?![\p{L}\p{N}/-]|\.[\p{L}\p{N}])/gu;

const DOCUMENTS = [
  // CPF, formatted or after its label.
  /(?<![\p{N}.])\d{3}\.\d{3}\.\d{3}-\d{2}(?!\p{N})/dgu,
  /(?<![\p{L}\p{N}])CPF[^\d\n]{0,15}(\d{3}\.?\d{3}\.?\d{3}-?\d{2})(?!\p{N})/dgiu,
  // RG has no format of its own: only the label tells.
  /(?<![\p{L}\p{N}])RG(?!\p{L})[^\d\n]{0,15}(\d[\d.-]{3,12}[\dX])(?![\p{L}\p{N}])/dgiu,
];

const CEP = /(?<![\p{N}.-])(?:\d{5}|\d{2}\.\d{3})-\d{3}(?![\p{N}-])/gu;

const SEPARATOR = '[\\s.–-]';
// A Brazilian number with its area code, or a mobile without it.
const BRAZILIAN_PHONE =
  `(?:\\+?55${GAP}?[.-]?${GAP}?)?` +
  `(?:\\(0?[1-9]{2}\\)${GAP}?-?|0?[1-9]{2}(?:${GAP}|[.-])?` +
  // Without parentheses, two years in a row are not a number.
  `(?!(?:19|20)\\d\\d${SEPARATOR}{0,3}(?:19|20)\\d\\d))` +
  `(?:9(?:${GAP}|[.-])?)?\\d{4}(?:${GAP}|[.–-])?\\d{4}` +
  `|9\\d{4}-\\d{4}`;
// Any other country, told apart by the `+`; the digits are counted later.
const FOREIGN_PHONE = `\\+\\d{1,3}(?:(?:${GAP}|[.-])?\\(?\\d{1,5}\\)?){2,5}`;
const PHONE = new RegExp(
  `(?<![\\p{L}\\p{N}]|\\d[.,/-])(?:${BRAZILIAN_PHONE}|${FOREIGN_PHONE})(?![\\p{N}]|[.,]\\d)`,
  'gu',
);
const MIN_FOREIGN_DIGITS = 10;

// Capitalized, so that "na rua" in a sentence stays.
const ADDRESS =
  /(?<![\p{L}\p{N}])(?:Rua|RUA|R\.|Av\.|AV\.|Avenida|AVENIDA|Travessa|TRAVESSA|Alameda|ALAMEDA) [^\n|·•]+/gu;

const UF =
  'AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO';
const CITY_WORD = "\\p{Lu}[\\p{L}'’]{0,30}";
// `City, UF`, `City - UF` or `City/UF`.
const LOCATION = new RegExp(
  `(?<![\\p{L}\\p{N}])${CITY_WORD}(?:[ -](?:(?:da|de|do|das|dos) )?${CITY_WORD}){0,5}` +
    `${GAP}?[,/–-]${GAP}?(?:${UF})(?![\\p{L}\\p{N}])`,
  'gu',
);

const HEADER_LINES = 8;
const NAME_WORD = /^\p{L}[\p{L}\p{M}'’.-]*$/u;
const NOT_A_NAME = /^(?:curr[ií]culo|curriculum|resume|r[ée]sum[ée]|cv)\b/iu;
const NAME_CONNECTORS = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

const LINK_LABELS = [
  ['linkedin.com', 'LinkedIn'],
  ['github.com', 'GitHub'],
  ['behance.net', 'Behance'],
] as const;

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
    const next = this.taken.indexOf(1, start);
    return next === -1 || next >= end;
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
    const next = this.taken.indexOf(1, start);
    return next === -1 || next > end ? end : next;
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
  spans.addMatches('LOCAL', LOCATION, headerEnd);
  addAddresses(spans);

  const name = findName(spans, headerEnd);
  if (name) addNames(spans, [name]);

  const found = spans.sorted();
  const first = (kind: HiddenKind) => {
    const span = found.find((candidate) => candidate.kind === kind);
    return span ? spans.value(span) : '';
  };
  const links = [...new Set(valuesOf(spans, 'LINK').map(({ value }) => value))];
  return {
    ...replace(spans, []),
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

/** Every other occurrence of these values, longest first. */
function addValues(
  spans: Spans,
  values: { value: string; kind: HiddenKind }[],
): void {
  const wordCharacter = /[\p{L}\p{N}]/u;
  const cuts = (a = '', b = '') =>
    wordCharacter.test(a) && wordCharacter.test(b);
  const { text } = spans;
  for (const { value, kind } of values.toSorted(
    (a, b) => b.value.length - a.value.length,
  )) {
    if (!value) continue;
    let start = text.indexOf(value);
    while (start !== -1) {
      const end = start + value.length;
      // Not a piece of a longer word or number.
      if (!cuts(text[start - 1], value[0]) && !cuts(value.at(-1), text[end])) {
        spans.add(kind, start, end);
      }
      start = text.indexOf(value, start + 1);
    }
  }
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

/** The first header line that starts with 2 to 6 words of letters only. */
function findName(spans: Spans, headerEnd: number): string {
  for (const match of spans.text.slice(0, headerEnd).matchAll(/[^\n]+/g)) {
    const line = match[0].trim();
    // A headline may follow the name on its line.
    const candidate = line.split(/[|·•,(]| [–—-] /)[0].trim();
    const words = candidate.split(/\s+/);
    const start = match.index + match[0].indexOf(candidate);
    if (
      words.length >= 2 &&
      words.length <= 6 &&
      words.every((word) => NAME_WORD.test(word)) &&
      !NOT_A_NAME.test(candidate) &&
      spans.isFree(start, start + candidate.length)
    ) {
      return candidate;
    }
  }
  return '';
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
