import {
  allTranslations,
  type ProfileDraft,
} from '../../profile-draft/profile-draft.schema.js';
import type { TranslationLanguage } from '../../profile/languages.js';
import {
  type Bullet,
  isTranslation,
  type Match,
  type Merge,
  same,
  write,
} from './shared.js';

export type BulletMatch = Match & { read: string; found?: Bullet };

/** Each text of the CV and the same bullet of the draft item, if it has it. */
export function matchBullets(
  draft: ProfileDraft,
  existing: Bullet[],
  texts: string[],
  language?: TranslationLanguage,
): BulletMatch[] {
  return texts.map((read) => ({
    read,
    found: existing.find((bullet) =>
      language
        ? isTranslation(draft, language, bullet, 'text', bullet.id, read)
        : same(bullet.text, read),
    ),
  }));
}

export function mergeBullet(
  merge: Merge,
  parent: { id: string; bullets: Bullet[] },
  match: BulletMatch,
): void {
  let bullet = match.found;
  if (!bullet) {
    bullet = {
      id: newBulletId(merge.draft, parent.id),
      text: '',
      translations: allTranslations({}, 'text'),
      skills: [],
    };
    parent.bullets.push(bullet);
    merge.newBullets.add(bullet);
  }
  write(merge, bullet, 'text', match.read, bullet.id);
  merge.bulletIds.push(bullet.id);
}

export function allBullets({ profile }: ProfileDraft): Bullet[] {
  return [...profile.experiences, ...profile.projects].flatMap(
    ({ bullets }) => bullets,
  );
}

function newBulletId(draft: ProfileDraft, parentId: string): string {
  const taken = new Set(allBullets(draft).map(({ id }) => id));
  let n = 1;
  while (taken.has(`${parentId}-${n}`)) n++;
  return `${parentId}-${n}`;
}
