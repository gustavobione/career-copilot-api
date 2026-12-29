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
        ? isTranslation(draft, language, bullet, 'text', noteItem(bullet), read)
        : same(bullet.text, read),
    ),
  }));
}

/** Tells apart items that have no name to be found by. */
export function sharesBullet(
  draft: ProfileDraft,
  existing: Bullet[],
  texts: string[],
  language?: TranslationLanguage,
): boolean {
  return matchBullets(draft, existing, texts, language).some((b) => b.found);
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
  write(merge, bullet, 'text', match.read, noteItem(bullet));
  merge.bulletIds.push(bullet.id);
}

const noteItem = ({ id }: Bullet) => ({ list: 'bullets', itemId: id }) as const;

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
