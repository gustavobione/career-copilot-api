import type { ProfileDraft } from '../../profile-draft/profile-draft.schema.js';
import type { PairItem, Pairs } from '../cv-read.js';
import type { CleanRead } from './clean.js';
import { matchEducation } from './education.js';
import { matchExperiences } from './experiences.js';
import { matchLanguages } from './languages.js';
import { matchProjects } from './projects.js';
import { type Match, type ReadCv, translationLanguage } from './shared.js';
import { matchSkills } from './skills.js';

// The items of a CV that match nothing by themselves are paired, by meaning,
// with Portuguese items of the draft.

/** A text of the CV without a match; `parent` is where a bullet is. */
type Source = PairItem & {
  match: Match;
  parent?: Match;
  /** The only items it may take, when its kind does not say enough. */
  candidates?: object[];
};
/** A Portuguese item of the draft; `parent` is where a bullet is. */
type Target = PairItem & { item: object; parent?: object };

/** What each entry of the CV is about, before anything is written. */
export function matchCv(draft: ProfileDraft, cv: ReadCv & { read: CleanRead }) {
  const language = translationLanguage(cv.lang);
  const { read } = cv;
  return {
    experiences: matchExperiences(draft, read.experiences, language),
    projects: matchProjects(draft, read.projects, language),
    skills: matchSkills(draft, read.skills, language),
    education: matchEducation(draft, read.education, language),
    languages: matchLanguages(draft, read.languages, language),
  };
}

export type CvMatches = ReturnType<typeof matchCv>;

const joined = (separator: string, ...parts: (string | null)[]) =>
  parts.filter(Boolean).join(separator);

/** The entries left without a match, with short ids in the CV's order. */
function sourcesOf(matches: CvMatches): Source[] {
  const sources: Source[] = [];
  const add = (
    kind: PairItem['kind'],
    text: string,
    match: Match,
    { parent, candidates }: Pick<Source, 'parent' | 'candidates'> = {},
  ) => {
    if (match.found || !text) return;
    const id = `en${sources.length + 1}`;
    sources.push({ id, kind, text, match, parent, candidates });
  };
  // A bullet of a new experience has nothing to pair with; an experience or a
  // project may still be paired, and its bullets with it.
  for (const experience of matches.experiences) {
    if (!experience.found && !experience.candidates) continue;
    for (const bullet of experience.bullets) {
      add('bullet', bullet.read, bullet, { parent: experience });
    }
  }
  for (const project of matches.projects) {
    for (const bullet of project.bullets) {
      add('bullet', bullet.read, bullet, { parent: project });
    }
  }
  for (const experience of matches.experiences) {
    const { candidates, read } = experience;
    if (!candidates) continue;
    const text = joined(' — ', read.role, read.company);
    add('experience', text, experience, { candidates });
  }
  for (const project of matches.projects) {
    const { name, description } = project.read;
    add('project', joined(': ', name, description), project);
  }
  for (const skill of matches.skills) add('skill', skill.read.name, skill);
  for (const education of matches.education) {
    const { course, institution } = education.read;
    add('education', joined(' — ', course, institution), education);
  }
  for (const language of matches.languages) {
    add('language', language.read.name, language);
  }
  return sources;
}

/** What this CV has already matched, so it takes no other entry. */
function matched(matches: CvMatches): Set<object> {
  const { experiences, projects, skills, education, languages } = matches;
  const all: Match[] = [
    ...experiences,
    ...experiences.flatMap(({ bullets }) => bullets),
    ...projects,
    ...projects.flatMap(({ bullets }) => bullets),
    ...skills,
    ...education,
    ...languages,
  ];
  return new Set(all.flatMap(({ found }) => (found ? [found] : [])));
}

/** The Portuguese items still free, with short ids in the draft's order. */
function targetsOf({ profile }: ProfileDraft, matches: CvMatches): Target[] {
  const taken = matched(matches);
  const targets: Target[] = [];
  const add = (
    kind: PairItem['kind'],
    text: string,
    item: object,
    portuguese: string,
    parent?: object,
  ) => {
    if (!portuguese || taken.has(item)) return;
    const id = `pt${targets.length + 1}`;
    targets.push({ id, kind, text, item, parent });
  };
  const candidates = new Set<object>(
    matches.experiences.flatMap((match) => match.candidates ?? []),
  );
  const experiences = profile.experiences.filter(
    (e) => taken.has(e) || candidates.has(e),
  );
  for (const parent of [...experiences, ...profile.projects]) {
    for (const bullet of parent.bullets) {
      add('bullet', bullet.text, bullet, bullet.text, parent);
    }
  }
  for (const experience of profile.experiences) {
    if (!candidates.has(experience)) continue;
    const { role, company } = experience;
    add('experience', joined(' — ', role, company), experience, role);
  }
  for (const project of profile.projects) {
    const { name, description, translations } = project;
    // Without a description, the name of one no English CV described.
    const untranslated = Object.values(translations).every(
      (t) => !t.description,
    );
    const portuguese = description || (untranslated ? name : '');
    add('project', joined(': ', name, description), project, portuguese);
  }
  for (const skill of profile.skills) {
    add('skill', skill.name, skill, skill.name);
  }
  for (const education of profile.education) {
    const { course, institution } = education;
    const text = joined(' — ', course, institution);
    add('education', text, education, course);
  }
  for (const language of profile.languages) {
    add('language', language.name, language, language.name);
  }
  return targets;
}

/** Both sides of what is left to pair; nothing for a CV in Portuguese. */
export function pairingOf(
  draft: ProfileDraft,
  cv: ReadCv,
  matches: CvMatches,
): { sources: Source[]; targets: Target[] } {
  if (!translationLanguage(cv.lang)) return { sources: [], targets: [] };
  const sources = sourcesOf(matches);
  const kinds = new Set(sources.map(({ kind }) => kind));
  return {
    sources,
    targets: targetsOf(draft, matches).filter(({ kind }) => kinds.has(kind)),
  };
}

/** Writes Claude's pairs into the matches, ignoring those that do not hold. */
export function applyPairs(
  { sources, targets }: { sources: Source[]; targets: Target[] },
  { pairs }: Pairs,
): void {
  const chosen = pairs.flatMap(({ source, target }) => {
    const from = sources.find(({ id }) => id === source);
    const to = targets.find(({ id }) => id === target);
    return from && to && from.kind === to.kind ? [{ from, to }] : [];
  });
  // Bullets last: a project's bullets pair once the project has.
  const last = (kind: PairItem['kind']) => Number(kind === 'bullet');
  chosen.sort((a, b) => last(a.from.kind) - last(b.from.kind));

  const used = new Set<object>();
  for (const { from, to } of chosen) {
    if (from.match.found || used.has(to.item)) continue;
    if (from.candidates && !from.candidates.includes(to.item)) continue;
    if (from.kind === 'bullet' && from.parent?.found !== to.parent) continue;
    from.match.found = to.item;
    used.add(to.item);
  }
}
