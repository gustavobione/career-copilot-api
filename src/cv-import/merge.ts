import type { ProfileDraft } from '../profile-draft/profile-draft.schema.js';
import type { PairItem, Pairs } from './cv-read.js';
import { cleanRead } from './merge/clean.js';
import { mergeEducation } from './merge/education.js';
import { mergeExperience } from './merge/experiences.js';
import { mergeIdentity } from './merge/identity.js';
import { mergeLanguage } from './merge/languages.js';
import { applyPairs, matchCv, pairingOf } from './merge/pairing.js';
import { mergeProject } from './merge/projects.js';
import {
  type Merge,
  type ReadCv,
  translationLanguage,
} from './merge/shared.js';
import { linkSkills, mergeSkill } from './merge/skills.js';
import { saveVariant } from './merge/variant.js';

export type { PairItem, Pairs, ReadCv };

/**
 * What is left to pair before merging a CV that is not in Portuguese: its items
 * that match nothing, and the Portuguese items still free.
 */
export function pairItems(
  draft: ProfileDraft,
  cv: ReadCv,
): { source: PairItem[]; target: PairItem[] } {
  const clean = { ...cv, read: cleanRead(cv.read) };
  const { sources, targets } = pairingOf(draft, clean, matchCv(draft, clean));
  const item = ({ id, kind, text }: PairItem) => ({ id, kind, text });
  return { source: sources.map(item), target: targets.map(item) };
}

/**
 * The draft with one more CV: nothing is repeated, a filled field is never
 * changed and what the PDF does not show gets a note.
 */
export function mergeCv(
  draft: ProfileDraft,
  cv: ReadCv,
  pairs: Pairs = { pairs: [] },
): ProfileDraft {
  const next = structuredClone(draft);
  const clean = { ...cv, read: cleanRead(cv.read) };
  // Everything is matched before anything is written, as in `pairItems`, so the
  // ids of the pairs mean the same items.
  const matches = matchCv(next, clean);
  applyPairs(pairingOf(next, clean, matches), pairs);

  const merge: Merge = {
    draft: next,
    cv: clean,
    language: translationLanguage(cv.lang),
    bulletIds: [],
    skillNames: [],
    newBullets: new Set(),
    newSkills: new Set(),
  };
  for (const match of matches.experiences) mergeExperience(merge, match);
  for (const match of matches.projects) mergeProject(merge, match);
  for (const match of matches.skills) mergeSkill(merge, match);
  for (const match of matches.education) mergeEducation(merge, match);
  for (const match of matches.languages) mergeLanguage(merge, match);
  linkSkills(merge);
  mergeIdentity(merge);
  saveVariant(merge);
  return next;
}
