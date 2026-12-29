import {
  allTranslations,
  type ProfileDraft,
} from '../../profile-draft/profile-draft.schema.js';
import type { TranslationLanguage } from '../../profile/languages.js';
import type { CvRead } from '../cv-read.js';
import {
  type BulletMatch,
  matchBullets,
  mergeBullet,
  sharesBullet,
} from './bullets.js';
import {
  addNote,
  cleanDate,
  type Experience,
  fill,
  fillEnd,
  fillStart,
  fold,
  isTranslation,
  type Match,
  type Merge,
  newId,
  otherRole,
  same,
  sameDate,
  sameKey,
  write,
} from './shared.js';

type ReadExperience = CvRead['experiences'][number];

export type ExperienceMatch = Match & {
  read: ReadExperience;
  found?: Experience;
  /** When the role cannot tell which one it is: the pair has to. */
  candidates?: Experience[];
  bullets: BulletMatch[];
};

/**
 * First the entries whose role tells their experience, then the rest look among
 * those left.
 */
export function matchExperiences(
  draft: ProfileDraft,
  read: ReadExperience[],
  language?: TranslationLanguage,
): ExperienceMatch[] {
  const matches: ExperienceMatch[] = read.map((entry) => ({
    read: entry,
    bullets: [],
  }));
  // The role each experience was matched with: two roles of one CV that started
  // together stay apart.
  const claimed = new Map<Experience, string>();
  const roleOf = ({ read }: ExperienceMatch) => fold(read.role ?? '');
  const claim = (match: ExperienceMatch, experience: Experience) => {
    match.found = experience;
    claimed.set(experience, roleOf(match));
  };
  const candidates = new Map(
    matches.map((match) => [
      match,
      findExperiences(draft.profile.experiences, match.read),
    ]),
  );

  for (const match of matches) {
    const found = candidates
      .get(match)!
      .find(
        (experience) =>
          (claimed.get(experience) ?? roleOf(match)) === roleOf(match) &&
          tellsExperience(draft, experience, match.read, language),
      );
    if (found) claim(match, found);
  }

  const rest = matches.filter((match) => !match.found);
  const free = (match: ExperienceMatch) =>
    sameStartOnly(
      candidates.get(match)!.filter((experience) => !claimed.has(experience)),
      match.read,
    );
  const only = new Map(rest.map((match) => [match, free(match)]));
  // Whether another role has nowhere to go but this same experience.
  const contested = (match: ExperienceMatch, experience: Experience) =>
    rest.some(
      (other) =>
        roleOf(other) !== roleOf(match) &&
        only.get(other)!.length === 1 &&
        only.get(other)![0] === experience,
    );
  // Those with fewer to choose from go first.
  rest.sort((a, b) => only.get(a)!.length - only.get(b)!.length);
  for (const match of rest) {
    const left = free(match);
    if (left.length === 0) continue;
    // In Portuguese a different role gets a note; a translation cannot be
    // told from another role, so it is not guessed.
    if (!language || (left.length === 1 && !contested(match, left[0]))) {
      claim(match, left[0]);
    } else {
      match.candidates = left;
    }
  }

  for (const match of matches) {
    match.bullets = matchBullets(
      draft,
      match.found?.bullets ?? [],
      match.read.bullets,
      language,
    );
  }
  return matches;
}

/** The experiences of the same company and start, the exact start first. */
function findExperiences(
  experiences: Experience[],
  read: ReadExperience,
): Experience[] {
  const company = read.company ?? '';
  const start = cleanDate(read.start);
  const found = experiences.filter(
    (experience) =>
      same(experience.company, company) &&
      (!start || !experience.start || sameDate(experience.start, start)),
  );
  return found.sort(
    (a, b) => Number(b.start === start) - Number(a.start === start),
  );
}

/**
 * What an entry whose role matches nothing may still be: those with the exact
 * start, or failing that with its year.
 */
function sameStartOnly(
  experiences: Experience[],
  read: ReadExperience,
): Experience[] {
  const start = cleanDate(read.start);
  // Without a company or a start, only the role can tell.
  if (!read.company || !start) return [];
  const dated = experiences.filter((experience) => experience.start);
  const exact = dated.filter((experience) => experience.start === start);
  return exact.length ? exact : dated;
}

/** Whether the role, or without one the bullets, say it is this experience. */
function tellsExperience(
  draft: ProfileDraft,
  experience: Experience,
  read: ReadExperience,
  language?: TranslationLanguage,
): boolean {
  const { role, bullets } = read;
  if (!role) {
    return sharesBullet(draft, experience.bullets, bullets, language);
  }
  return (
    sameKey(experience.role, role) ||
    (!!language &&
      isTranslation(
        draft,
        language,
        experience,
        'role',
        noteItem(experience),
        role,
      ))
  );
}

export function mergeExperience(merge: Merge, match: ExperienceMatch): void {
  const { read } = match;
  const experience = match.found ?? addExperience(merge.draft, read);
  const { role } = experience;
  const at = noteItem(experience);
  fill(merge, experience, 'company', read.company, at);
  if (!merge.language && role && read.role && !same(role, read.role)) {
    addNote(merge, at, 'role', otherRole(read.role));
  }
  write(merge, experience, 'role', read.role, at);
  write(merge, experience, 'context', read.context, at);
  experience.contract ||= read.contract ?? '';
  fillStart(merge, experience, at, cleanDate(read.start));
  fillEnd(merge, experience, at, read.current ? null : cleanDate(read.end));
  for (const bullet of match.bullets) mergeBullet(merge, experience, bullet);
}

const noteItem = ({ id }: Experience) =>
  ({ list: 'experiences', itemId: id }) as const;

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
