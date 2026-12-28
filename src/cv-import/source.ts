// Checks what Claude answered against the text of the PDF.

// What the extraction of a PDF may add, drop or swap: spaces and hyphens.
const BREAK = /[\s\p{Pd}\u00ad\u2212]/u;
const WORD = /[\p{L}\p{N}]/u;

/**
 * The text in lower case without breaks, and the places where a break was.
 */
function compact(text: string): { text: string; breaks: Set<number> } {
  let kept = '';
  const breaks = new Set<number>();
  // NFKC undoes the ligatures a PDF may hold ("ﬁ").
  for (const character of text.normalize('NFKC').toLowerCase()) {
    if (BREAK.test(character)) breaks.add(kept.length);
    else kept += character;
  }
  return { text: kept, breaks };
}

/**
 * Whether the text is written in the source, ignoring case, spaces, line breaks
 * and hyphens. It has to start and end where a word does.
 */
export function appearsIn(text: string, source: string): boolean {
  const needle = compact(text).text;
  if (needle === '') return false;
  const { text: hay, breaks } = compact(source);
  const isEdge = (i: number) =>
    breaks.has(i) || !WORD.test(hay[i - 1] ?? '') || !WORD.test(hay[i] ?? '');
  for (
    let at = hay.indexOf(needle);
    at !== -1;
    at = hay.indexOf(needle, at + 1)
  ) {
    if (isEdge(at) && isEdge(at + needle.length)) return true;
  }
  return false;
}

const MONTH_NAMES = [
  'janeiro jan january',
  'fevereiro fev february feb',
  'marco mar march',
  'abril abr april apr',
  'maio mai may',
  'junho jun june',
  'julho jul july',
  'agosto ago august aug',
  'setembro set september sep sept',
  'outubro out october oct',
  'novembro nov november',
  'dezembro dez december dec',
];
const MONTHS = new Map(
  MONTH_NAMES.flatMap((names, i) =>
    names.split(' ').map((name) => [name, i + 1] as const),
  ),
);

// "mar. de 2024", "March, 2024", "mar/2024"
const NAMED_MONTH =
  /(?<!\p{L})(\p{L}+)[.,]?[\s/\p{Pd}]*(?:(?:de|of)\s+)?(\d{4})(?!\d)/gu;
// "03/2024", also at the end of "15/03/2024"
const NUMBERED_MONTH = /(?<!\d)(0?[1-9]|1[0-2])\s*\/\s*(\d{4})(?!\d)/g;

/** The months written in the source, as "AAAA-MM". */
export function monthsIn(source: string): Set<string> {
  const plain = source.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const found = new Set<string>();
  const add = (year: string, month: number) =>
    found.add(`${year}-${String(month).padStart(2, '0')}`);
  for (const [, name, year] of plain.matchAll(NAMED_MONTH)) {
    const month = MONTHS.get(name);
    if (month) add(year, month);
  }
  for (const [, month, year] of plain.matchAll(NUMBERED_MONTH)) {
    add(year, Number(month));
  }
  return found;
}

/** Whether an "AAAA-MM" or "AAAA" date is written in the source. */
export function dateAppearsIn(date: string, source: string): boolean {
  return date.length === 4
    ? new RegExp(`(?<!\\d)${date}(?!\\d)`).test(source)
    : monthsIn(source).has(date);
}
