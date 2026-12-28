import {
  allTranslations,
  type ProfileDraft,
} from '../../profile-draft/profile-draft.schema.js';
import type { TranslationLanguage } from '../../profile/languages.js';
import type { CvRead } from '../cv-read.js';
import { type BulletMatch, matchBullets, mergeBullet } from './bullets.js';
import {
  addNote,
  cleanDate,
  type Experience,
  fill,
  fillEnd,
  fillStart,
  fold,
  type Match,
  type Merge,
  newId,
  otherRole,
  same,
  write,
} from './shared.js';

type ReadExperience = CvRead['experiences'][number];

export type ExperienceMatch = Match & {
  read: ReadExperience;
  found?: Experience;
  bullets: BulletMatch[];
};

export function matchExperiences(
  draft: ProfileDraft,
  read: ReadExperience[],
  language?: TranslationLanguage,
): ExperienceMatch[] {
  // The role each experience was matched with: two roles of one CV that started
  // together stay apart.
  const claimed = new Map<Experience, string>();
  return read.map((entry) => {
    const role = fold(entry.role ?? '');
    const free = draft.profile.experiences.filter(
      (experience) => (claimed.get(experience) ?? role) === role,
    );
    const found = findExperience(free, entry, language);
    if (found) claimed.set(found, role);
    return {
      read: entry,
      found,
      bullets: matchBullets(
        draft,
        found?.bullets ?? [],
        entry.bullets,
        language,
      ),
    };
  });
}

/** Same start: equal, or one is only the year of the other. */
function sameStart(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}-`) || b.startsWith(`${a}-`);
}

/** Same company and start. Without one of them, the role has to tell. */
function findExperience(
  experiences: Experience[],
  read: ReadExperience,
  language?: TranslationLanguage,
): Experience | undefined {
  const company = read.company ?? '';
  const start = cleanDate(read.start);
  const sameRole = ({ role, translations }: Experience) =>
    same(role, read.role ?? '') ||
    (!!language && same(translations[language].role, read.role ?? ''));
  const candidates = experiences.filter((experience) => {
    if (!same(experience.company, company)) return false;
    if (!start || !experience.start) return sameRole(experience);
    return (
      sameStart(experience.start, start) &&
      (company !== '' || sameRole(experience))
    );
  });
  // The exact start first, then the same role.
  const score = (experience: Experience) =>
    Number(experience.start === start) * 2 + Number(sameRole(experience));
  return candidates.sort((a, b) => score(b) - score(a))[0];
}

export function mergeExperience(merge: Merge, match: ExperienceMatch): void {
  const { read } = match;
  const experience = match.found ?? addExperience(merge.draft, read);
  const { id, role } = experience;
  fill(merge, experience, 'company', read.company, id);
  if (!merge.language && role && read.role && !same(role, read.role)) {
    addNote(merge, id, 'role', otherRole(read.role));
  }
  write(merge, experience, 'role', read.role, id);
  write(merge, experience, 'context', read.context, id);
  experience.contract ||= read.contract ?? '';
  fillStart(merge, experience, cleanDate(read.start));
  fillEnd(merge, experience, read.current ? null : cleanDate(read.end));
  for (const bullet of match.bullets) mergeBullet(merge, experience, bullet);
}

function addExperience(
  { profile }: ProfileDraft,
  read: ReadExperience,
): Experience {
  const experience: Experience = {
    id: newId(read.company ?? '', 'experiencia', profile.experiences),
    company: '',
    role: '',
    contract: '',
    start: '',
    end: '',
    context: '',
    translations: allTranslations({}, 'role', 'context'),
    bullets: [],
  };
  profile.experiences.push(experience);
  return experience;
}
