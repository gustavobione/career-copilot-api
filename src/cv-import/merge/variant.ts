import type { ProfileDraft } from '../../profile-draft/profile-draft.schema.js';
import type { Language } from '../../profile/languages.js';
import { appearsIn } from '../source.js';
import {
  addNote,
  fold,
  isAbout,
  type Merge,
  NOT_FOUND,
  type ReadCv,
  slug,
} from './shared.js';

type Variant = ProfileDraft['profile']['variants'][number];

const SUFFIX: Record<Language, string> = { 'pt-BR': 'PT', en: 'EN' };
// Words of a file name that say nothing about the variant.
const NOISE = [
  'curriculo',
  'curriculum',
  'vitae',
  'resume',
  'cv',
  'pt',
  'en',
  'english',
  'ingles',
  'portugues',
  'portuguese',
];
// Left alone at the start or end once the other words are gone.
const CONNECTORS = new Set(['da', 'de', 'do', 'das', 'dos', 'e', 'em', 'in']);

/** The variant of this file: a new one, or the one it had, replaced. */
export function saveVariant({ draft, cv, bulletIds, skillNames }: Merge): void {
  const { variants } = draft.profile;
  const file = draft.files.find(({ name }) => name === cv.fileName);
  const index = variants.findIndex(({ id }) => id === file?.variantId);
  const previous: Variant | undefined = variants[index];
  const label =
    previous?.lang === cv.lang
      ? { id: previous.id, name: previous.name }
      : newLabel(draft, cv, file?.variantId);
  const variant: Variant = {
    ...label,
    lang: cv.lang,
    headline: cv.read.headline ?? '',
    summary: cv.read.summary ?? '',
    bulletIds: [...new Set(bulletIds)],
    skillNames: [...new Set(skillNames)],
    sourceDocUrl: previous?.sourceDocUrl ?? '',
  };
  if (previous) variants[index] = variant;
  else variants.push(variant);
  if (file) file.lang = cv.lang;
  else {
    draft.files.push({
      name: cv.fileName,
      lang: cv.lang,
      variantId: variant.id,
    });
  }

  for (const field of ['headline', 'summary'] as const) {
    const value = variant[field];
    // An unchanged text keeps the notes it has, or the owner dismissed.
    if (previous?.[field] === value) continue;
    const at = { list: 'variants', itemId: variant.id } as const;
    draft.notes = draft.notes.filter((note) => !isAbout(note, at, field));
    if (value && !appearsIn(value, cv.source)) {
      addNote({ draft }, at, field, NOT_FOUND);
    }
  }
}

/** A name no other variant has, and its id; `id` is kept when the file has one. */
function newLabel(
  draft: ProfileDraft,
  cv: ReadCv,
  id: string | undefined,
): { id: string; name: string } {
  const others = draft.profile.variants.filter((other) => other.id !== id);
  const ids = new Set([
    ...others.map((other) => other.id),
    ...draft.files.map(({ variantId }) => variantId),
  ]);
  const names = new Set(others.map((other) => fold(other.name)));
  const base = `${baseName(cv, draft)} ${SUFFIX[cv.lang]}`;
  for (let n = 1; ; n++) {
    const name = n === 1 ? base : `${base} ${n}`;
    const candidate = id ?? (slug(name) || `cv-${n}`);
    if (!names.has(fold(name)) && (id || !ids.has(candidate))) {
      return { id: candidate, name };
    }
  }
}

/**
 * The file name without extension, "CV" and the like, the person's name,
 * language markers and what is in brackets; failing that, the CV's title.
 */
function baseName(cv: ReadCv, draft: ProfileDraft): string {
  const person = (cv.identity.name || draft.profile.identity.name)
    .split(/[\s-]+/)
    .map(fold)
    .filter((part) => part && !CONNECTORS.has(part));
  // Also written together, whole or as first and last name.
  const together = [person.join(''), `${person[0]}${person.at(-1)}`];
  const dropped = new Set([...NOISE, ...person, ...together]);
  const words = cv.fileName
    .normalize('NFC')
    .replace(/\.[a-z0-9]{1,4}$/i, '')
    // "(1)" at the end is the browser's copy of a download.
    .replace(/(\s*\(\d+\))+\s*$/, '')
    .replace(/\[[^\]]*\]|[()]/g, ' ')
    .replace(/_/g, ' ')
    .replace(/(?<![\p{L}\p{N}])pt[\s-]?br(?![\p{L}\p{N}])/giu, ' ')
    .replace(/[\p{L}\p{N}]+/gu, (word) =>
      dropped.has(fold(word)) ? ' ' : word,
    )
    // What is left of the separators around the words dropped.
    .replace(/\.(?![\p{L}\p{N}])/gu, ' ')
    .replace(/[-–—|,;]*\s[-–—|,;\s]*/g, ' ')
    .split(' ')
    .filter(Boolean);
  while (words.length && CONNECTORS.has(fold(words[0]))) words.shift();
  while (words.length && CONNECTORS.has(fold(words.at(-1)!))) words.pop();
  return words.join(' ') || cv.read.headline || 'CV';
}
