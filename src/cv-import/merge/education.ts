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
  sameDate,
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
    const institution = entry.institution ?? '';
    const start = cleanDate(entry.start);
    const found = draft.profile.education.find((education) => {
      const sameSchool = same(education.institution, institution);
      const translated =
        !!language &&
        isTranslation(
          draft,
          language,
          education,
          'course',
          noteItem(education),
          course,
        );
      // The school's name may be translated too: then the start has to agree.
      if (translated && !sameSchool) {
        return start !== '' && education.start === start;
      }
      if (!sameSchool || !(translated || same(education.course, course))) {
        return false;
      }
      // With the school or the course missing, the other one and the start
      // have to tell.
      return (
        (institution !== '' && course !== '') ||
        sameDate(education.start, start)
      );
    });
    return { read: entry, found };
  });
}

export function mergeEducation(merge: Merge, match: EducationMatch): void {
  const { read } = match;
  const education = match.found ?? addEducation(merge.draft, read);
  const at = noteItem(education);
  fill(merge, education, 'institution', read.institution, at);
  write(merge, education, 'course', read.course, at);
  education.kind ||= read.kind ?? '';
  education.status ||= read.status ?? '';
  fillStart(merge, education, at, cleanDate(read.start));
  const end = cleanDate(read.end);
  // Ongoing does not contradict the expected end of an ongoing course, and
  // does not make a finished course with no end a current one.
  const ongoing =
    !end &&
    read.status === 'EM_ANDAMENTO' &&
    (education.status === 'EM_ANDAMENTO' ? !education.end : !!education.end);
  fillEnd(merge, education, at, ongoing ? null : end);
}

const noteItem = ({ id }: Education) =>
  ({ list: 'education', itemId: id }) as const;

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
