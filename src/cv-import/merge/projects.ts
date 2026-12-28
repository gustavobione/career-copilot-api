import {
  allTranslations,
  type ProfileDraft,
} from '../../profile-draft/profile-draft.schema.js';
import type { TranslationLanguage } from '../../profile/languages.js';
import type { CvRead } from '../cv-read.js';
import { type BulletMatch, matchBullets, mergeBullet } from './bullets.js';
import {
  checkText,
  fill,
  isTranslation,
  type Match,
  type Merge,
  newId,
  type Project,
  same,
  write,
} from './shared.js';

type ReadProject = CvRead['projects'][number];

export type ProjectMatch = Match & {
  read: ReadProject;
  found?: Project;
  bullets: BulletMatch[];
};

export function matchProjects(
  draft: ProfileDraft,
  read: ReadProject[],
  language?: TranslationLanguage,
): ProjectMatch[] {
  return read.map((entry) => {
    // A translated project may have another name; its description tells it.
    const found = draft.profile.projects.find(
      (project) =>
        same(project.name, entry.name ?? '') ||
        (!!language &&
          isTranslation(
            draft,
            language,
            project,
            'description',
            project.id,
            entry.description ?? '',
          )),
    );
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

export function mergeProject(merge: Merge, match: ProjectMatch): void {
  const { read } = match;
  const project = match.found ?? addProject(merge.draft, read);
  const { id } = project;
  fill(merge, project, 'name', read.name, id);
  const url = webAddress(read.url);
  if (!project.url && url) {
    project.url = url;
    // As the CV wrote it, without the protocol added here.
    checkText(merge, read.url!, id, 'url');
  }
  write(merge, project, 'description', read.description, id);
  for (const bullet of match.bullets) mergeBullet(merge, project, bullet);
}

/** The text as an http(s) address; '' when it is not one. */
export function webAddress(text: string | null): string {
  if (!text || /\s/.test(text)) return '';
  const url = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  const parsed = URL.canParse(url) ? new URL(url) : undefined;
  return parsed &&
    /^https?:$/.test(parsed.protocol) &&
    parsed.hostname.includes('.')
    ? url
    : '';
}

function addProject({ profile }: ProfileDraft, read: ReadProject): Project {
  const project: Project = {
    id: newId(read.name ?? '', 'projeto', profile.projects),
    name: '',
    url: '',
    description: '',
    translations: allTranslations({}, 'description'),
    bullets: [],
  };
  profile.projects.push(project);
  return project;
}
