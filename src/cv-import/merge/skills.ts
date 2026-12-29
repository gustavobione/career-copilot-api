import {
  allTranslations,
  type ProfileDraft,
} from '../../profile-draft/profile-draft.schema.js';
import {
  TRANSLATION_LANGUAGES,
  type TranslationLanguage,
} from '../../profile/languages.js';
import type { CvRead } from '../cv-read.js';
import { allBullets } from './bullets.js';
import {
  addNote,
  type Bullet,
  checkText,
  dropMissingPortuguese,
  isTranslation,
  type Match,
  type Merge,
  NO_PORTUGUESE,
  same,
  type Skill,
  write,
} from './shared.js';

type ReadSkill = CvRead['skills'][number] & { name: string };

export type SkillMatch = Match & { read: ReadSkill; found?: Skill };

const hasName = ({ name, aliases }: Skill, wanted: string) =>
  [name, ...aliases].some((other) => same(other, wanted));

export function matchSkills(
  draft: ProfileDraft,
  read: ReadSkill[],
  language?: TranslationLanguage,
): SkillMatch[] {
  return read.map((entry) => ({
    read: entry,
    found: draft.profile.skills.find(
      (skill) =>
        hasName(skill, entry.name) ||
        (!!language &&
          isTranslation(
            draft,
            language,
            skill,
            'name',
            noteItem(skill),
            entry.name,
          )),
    ),
  }));
}

/** A skill has no id either: variants and bullets know it by name. */
const noteItem = ({ name }: Skill) =>
  ({ list: 'skills', itemId: name }) as const;

export function mergeSkill(merge: Merge, match: SkillMatch): void {
  const { read } = match;
  const { language } = merge;
  let skill = match.found;
  if (!skill) {
    // Variants and bullets refer to skills by name, so it is never empty: a
    // skill only an English CV has keeps its English name until renamed.
    skill = {
      name: read.name,
      translations: allTranslations(
        language ? { [language]: { name: read.name } } : {},
        'name',
      ),
      category: '',
      level: '',
      aliases: [],
    };
    merge.draft.profile.skills.push(skill);
    merge.newSkills.add(skill);
    checkText(merge, read.name, noteItem(skill), 'name');
    if (language) addNote(merge, noteItem(skill), 'name', NO_PORTUGUESE);
  } else if (language && !hasName(skill, read.name)) {
    write(merge, skill, 'name', read.name, noteItem(skill));
  } else if (!language) {
    dropMissingPortuguese(merge, noteItem(skill), 'name');
  }
  skill.category ||= read.category ?? '';
  merge.skillNames.push(skill.name);
}

/**
 * Links skills to the bullets that mention them: every skill on a new bullet,
 * and only the new ones on the others, so that a link the owner removed does
 * not come back.
 */
export function linkSkills(merge: Merge): void {
  for (const bullet of allBullets(merge.draft)) {
    const candidates = merge.newBullets.has(bullet)
      ? merge.draft.profile.skills
      : merge.newSkills;
    for (const skill of candidates) {
      if (!bullet.skills.includes(skill.name) && mentions(bullet, skill)) {
        bullet.skills.push(skill.name);
      }
    }
  }
}

/** Whether a name of the skill is a whole word of a text of the bullet. */
function mentions(bullet: Bullet, skill: Skill): boolean {
  const texts = [
    bullet.text,
    ...TRANSLATION_LANGUAGES.map((l) => bullet.translations[l].text),
  ];
  const names = [
    skill.name,
    ...skill.aliases,
    ...TRANSLATION_LANGUAGES.map((l) => skill.translations[l].name),
  ].filter(Boolean);
  return names.some((name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // "C" is not in "C#" or "C++", nor "R" in "R$". Short names are words too when written in
    // another case ("go", "next"), so they are taken as written.
    const word = new RegExp(
      `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}+#$])`,
      name.length <= 4 ? 'u' : 'iu',
    );
    return texts.some((text) => word.test(text));
  });
}
