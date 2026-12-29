import {
  allTranslations,
  type ProfileDraft,
} from '../../profile-draft/profile-draft.schema.js';
import type { TranslationLanguage } from '../../profile/languages.js';
import type { CvRead } from '../cv-read.js';
import {
  isTranslation,
  type Match,
  type Merge,
  same,
  type SpokenLanguage,
  write,
} from './shared.js';

type ReadLanguage = CvRead['languages'][number] & { name: string };

export type LanguageMatch = Match & {
  read: ReadLanguage;
  found?: SpokenLanguage;
};

/** Notes need something to point at, and a language has no id. */
export const languageKey = (
  { name, translations }: SpokenLanguage,
  language: TranslationLanguage,
) => name || translations[language].name;

const noteItem = (itemId: string) => ({ list: 'languages', itemId }) as const;

export function matchLanguages(
  draft: ProfileDraft,
  read: ReadLanguage[],
  language?: TranslationLanguage,
): LanguageMatch[] {
  return read.map((entry) => ({
    read: entry,
    found: draft.profile.languages.find(
      (spoken) =>
        same(spoken.name, entry.name) ||
        (!!language &&
          isTranslation(
            draft,
            language,
            spoken,
            'name',
            noteItem(languageKey(spoken, language)),
            entry.name,
          )),
    ),
  }));
}

export function mergeLanguage(merge: Merge, match: LanguageMatch): void {
  const { read } = match;
  const { language } = merge;
  let spoken = match.found;
  if (!spoken) {
    spoken = {
      name: '',
      level: '',
      translations: allTranslations({}, 'name', 'level'),
    };
    merge.draft.profile.languages.push(spoken);
  }
  const key = spoken.name || (language ? languageKey(spoken, language) : '');
  const at = noteItem(key || read.name);
  // An equal name needs no translation.
  if (!language || !same(spoken.name, read.name)) {
    write(merge, spoken, 'name', read.name, at);
  }
  write(merge, spoken, 'level', read.level, at);
}
