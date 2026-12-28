import {
  allTranslations,
  type ProfileDraft,
} from '../../profile-draft/profile-draft.schema.js';
import type { TranslationLanguage } from '../../profile/languages.js';
import type { CvRead } from '../cv-read.js';
import {
  cleanDate,
  type Education,
  fill,
  fillEnd,
  fillStart,
  isTranslation,
  type Match,
  type Merge,
  newId,
  same,
  write,
} from './shared.js';

type ReadEducation = CvRead['education'][number];

export type EducationMatch = Match & {
  read: ReadEducation;
  found?: Education;
};

export function matchEducation(
  draft: ProfileDraft,
  read: ReadEducation[],
  language?: TranslationLanguage,
): EducationMatch[] {
  return read.map((entry) => {
    const course = entry.course ?? '';
    const start = cleanDate(entry.start);
    const found = draft.profile.education.find((education) => {
      const sameSchool = same(education.institution, entry.institution ?? '');
      if (sameSchool && same(education.course, course)) return true;
      // The school's name may be translated too: then the start has to agree.
      return (
        !!language &&
        (sameSchool || (start !== '' && education.start === start)) &&
        isTranslation(
          draft,
          language,
          education,
          'course',
          education.id,
          course,
        )
      );
    });
    return { read: entry, found };
  });
}

export function mergeEducation(merge: Merge, match: EducationMatch): void {
  const { read } = match;
  const education = match.found ?? addEducation(merge.draft, read);
  const { id } = education;
  fill(merge, education, 'institution', read.institution, id);
  write(merge, education, 'course', read.course, id);
  education.kind ||= read.kind ?? '';
  education.status ||= read.status ?? '';
  fillStart(merge, education, cleanDate(read.start));
  const end = cleanDate(read.end);
  const ongoing = !end && education.status === 'EM_ANDAMENTO';
  fillEnd(merge, education, ongoing ? null : end);
}

function addEducation(
  { profile }: ProfileDraft,
  read: ReadEducation,
): Education {
  const education: Education = {
    id: newId(read.institution ?? '', 'formacao', profile.education),
    institution: '',
    course: '',
    kind: '',
    start: '',
    end: '',
    status: '',
    translations: allTranslations({}, 'course'),
  };
  profile.education.push(education);
  return education;
}
