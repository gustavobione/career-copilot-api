import type { ProfileDraft } from '../../profile-draft/profile-draft.schema.js';
import {
  BASE_LANGUAGE,
  type Language,
  type TranslationLanguage,
} from '../../profile/languages.js';
import type { CvRead } from '../cv-read.js';
import type { FoundIdentity } from '../hide.js';
import { appearsIn, dateAppearsIn } from '../source.js';

// What every kind of item needs: comparing, writing a field and noting it.

/** One CV as Claude read it, with the personal data already put back. */
export type ReadCv = {
  fileName: string;
  lang: Language;
  source: string;
  identity: FoundIdentity;
  read: CvRead;
};

type Profile = ProfileDraft['profile'];
export type Experience = Profile['experiences'][number];
export type Project = Profile['projects'][number];
export type Bullet = Experience['bullets'][number];
export type Skill = Profile['skills'][number];
export type Education = Profile['education'][number];
export type SpokenLanguage = Profile['languages'][number];
type Note = ProfileDraft['notes'][number];

/** The item a note is about. */
export type NoteItem = Pick<Note, 'list' | 'itemId'>;

export const isAbout = (note: Note, at: NoteItem, field: string) =>
  note.list === at.list && note.itemId === at.itemId && note.field === field;

/** An entry of the CV and the draft item it is about, if there is one. */
export type Match = { found?: object };

/** The merge of one CV in progress. */
export type Merge = {
  draft: ProfileDraft;
  cv: ReadCv;
  /** Where the texts of a CV that is not in Portuguese go. */
  language?: TranslationLanguage;
  /** What the variant of this CV shows, in the CV's order. */
  bulletIds: string[];
  skillNames: string[];
  /** What this merge created. */
  newBullets: Set<Bullet>;
  newSkills: Set<Skill>;
};

export function translationLanguage(
  lang: Language,
): TranslationLanguage | undefined {
  return lang === BASE_LANGUAGE ? undefined : lang;
}

/** A text as it is compared: no case, accents or spaces. */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\p{M}\s]/gu, '')
    .toLowerCase();
}

export function same(a: string, b: string): boolean {
  return fold(a) === fold(b);
}

/** `same`, for what identifies an item: nothing is not equal to nothing. */
export function sameKey(a: string, b: string): boolean {
  return fold(a) !== '' && same(a, b);
}

/** Equal dates, or one is only the year of the other. */
export function sameDate(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}-`) || b.startsWith(`${a}-`);
}

export function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** The slug of the text, numbered when another item already has it. */
export function newId(
  text: string,
  fallback: string,
  items: { id: string }[],
): string {
  const base = slug(text) || fallback;
  const taken = new Set(items.map(({ id }) => id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

export const NOT_FOUND = 'Não achei este texto no PDF. Confira.';
export const CHECK_DATE = 'Confira esta data com o PDF.';
export const NO_PORTUGUESE = 'Falta o texto em português.';
// A skill only an English CV has is named already: what is left is to check it.
export const ENGLISH_NAME =
  'Este nome veio de um CV em inglês. Confira se é o mesmo em português.';
const ASKS_FOR_PORTUGUESE = new Set([NO_PORTUGUESE, ENGLISH_NAME]);
export const otherRole = (role: string) => `Outro CV traz o cargo "${role}".`;
const otherDate = (date: string) => `Outro CV traz a data ${date}.`;
const STILL_ONGOING = 'Outro CV diz que ainda está em andamento.';
const otherTranslation = (text: string) =>
  `Outro CV traz outra tradução: "${text}".`;

export function addNote(
  { draft }: Pick<Merge, 'draft'>,
  at: NoteItem,
  field: string,
  message: string,
): void {
  const repeated = draft.notes.some(
    (note) => isAbout(note, at, field) && note.message === message,
  );
  if (repeated) return;
  let n = draft.notes.length + 1;
  while (draft.notes.some(({ id }) => id === `note-${n}`)) n++;
  draft.notes.push({ id: `note-${n}`, ...at, field, message });
}

export function checkText(
  merge: Merge,
  value: string,
  at: NoteItem,
  field: string,
): void {
  if (!appearsIn(value, merge.cv.source)) {
    addNote(merge, at, field, NOT_FOUND);
  }
}

/** Completes an empty Portuguese field, or one that is never translated. */
export function fill<K extends string>(
  merge: Merge,
  item: Record<K, string>,
  key: K,
  value: string | null,
  at: NoteItem,
): void {
  if (item[key] !== '' || !value) return;
  item[key] = value;
  checkText(merge, value, at, key);
  dropMissingPortuguese(merge, at, key);
}

/** A Portuguese CV brought the text a note was asking for. */
export function dropMissingPortuguese(
  { draft }: Merge,
  at: NoteItem,
  field: string,
): void {
  draft.notes = draft.notes.filter(
    (note) =>
      !(isAbout(note, at, field) && ASKS_FOR_PORTUGUESE.has(note.message)),
  );
}

type Translatable<K extends string> = Record<K, string> & {
  translations: Record<TranslationLanguage, Record<K, string>>;
};

/**
 * Whether the draft already knows this text as the item's translation: the one
 * it keeps, or another noted before.
 */
export function isTranslation<K extends string>(
  draft: ProfileDraft,
  language: TranslationLanguage,
  item: Translatable<K>,
  key: K,
  at: NoteItem,
  text: string,
): boolean {
  const kept = item.translations[language][key];
  const field = `translations.${language}.${key}`;
  return (
    (kept !== '' && same(kept, text)) ||
    draft.notes.some(
      (note) =>
        isAbout(note, at, field) && note.message === otherTranslation(text),
    )
  );
}

/** Writes a text of the CV where its language goes. */
export function write<K extends string>(
  merge: Merge,
  item: Translatable<K>,
  key: K,
  value: string | null,
  at: NoteItem,
): void {
  const { language } = merge;
  if (!language) return fill(merge, item, key, value, at);
  if (!value) return;
  const translation = item.translations[language];
  const field = `translations.${language}.${key}`;
  if (translation[key] === '') {
    // Records of a generic key do not take assignment by property.
    Object.assign(translation, { [key]: value });
    checkText(merge, value, at, field);
    if (item[key] === '') addNote(merge, at, key, NO_PORTUGUESE);
  } else if (!same(translation[key], value)) {
    addNote(merge, at, field, otherTranslation(value));
  }
}

/** An "AAAA-MM" or "AAAA" date; '' for anything else. */
export function cleanDate(date: string | null): string {
  return date && /^\d{4}(-(0[1-9]|1[0-2]))?$/.test(date) ? date : '';
}

/** A year and month completes an empty date, or one with only that year. */
function completed(current: string, found: string): string {
  return current === '' || found.startsWith(`${current}-`)
    ? found || current
    : current;
}

function checkDate(
  merge: Merge,
  date: string,
  at: NoteItem,
  field: string,
): void {
  if (!dateAppearsIn(date, merge.cv.source)) {
    addNote(merge, at, field, CHECK_DATE);
  }
}

export function fillStart(
  merge: Merge,
  item: { start: string },
  at: NoteItem,
  found: string,
): void {
  if (found && item.start && !sameDate(item.start, found)) {
    addNote(merge, at, 'start', otherDate(found));
  }
  const start = completed(item.start, found);
  if (start === item.start) return;
  item.start = start;
  checkDate(merge, start, at, 'start');
}

/** `null` is "still going on": it only takes the place of a missing date. */
export function fillEnd(
  merge: Merge,
  item: { end: string | null },
  at: NoteItem,
  found: string | null,
): void {
  if (item.end === null) {
    if (found) addNote(merge, at, 'end', otherDate(found));
    return;
  }
  if (found === null) {
    if (item.end === '') item.end = null;
    else addNote(merge, at, 'end', STILL_ONGOING);
    return;
  }
  if (found && item.end && !sameDate(item.end, found)) {
    addNote(merge, at, 'end', otherDate(found));
  }
  const end = completed(item.end, found);
  if (end === item.end) return;
  item.end = end;
  checkDate(merge, end, at, 'end');
}
