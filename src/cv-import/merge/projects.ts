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
  checkText,
  fill,
  isTranslation,
  type Match,
  type Merge,
  newId,
  type Project,
  sameKey,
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
    const found = draft.profile.projects.find((project) =>
      tellsProject(draft, project, entry, language),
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

/** By name; an unnamed one by description, or without it by the bullets. */
function tellsProject(
  draft: ProfileDraft,
  project: Project,
  { name, description, bullets }: ReadProject,
  language?: TranslationLanguage,
): boolean {
  if (name && sameKey(project.name, name)) return true;
  if (!description) {
    return !name && sharesBullet(draft, project.bullets, bullets, language);
  }
  // A translated project may have another name; its description tells it.
  if (
    language &&
    isTranslation(
      draft,
      language,
      project,
      'description',
      noteItem(project),
      description,
    )
  ) {
    return true;
  }
  return (!name || !project.name) && sameKey(project.description, description);
}

export function mergeProject(merge: Merge, match: ProjectMatch): void {
  const { read } = match;
  const project = match.found ?? addProject(merge.draft, read);
  const at = noteItem(project);
  fill(merge, project, 'name', read.name, at);
  const url = webAddress(read.url);
  if (!project.url && url) {
    project.url = url;
    // As the CV wrote it, without the protocol added here.
    checkText(merge, read.url!, at, 'url');
  }
  write(merge, project, 'description', read.description, at);
  for (const bullet of match.bullets) mergeBullet(merge, project, bullet);
}

const noteItem = ({ id }: Project) =>
  ({ list: 'projects', itemId: id }) as const;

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
