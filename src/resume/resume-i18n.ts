import type { Language } from '../profile/languages.js';
import type { Profile } from '../profile/profile.schema.js';

type EducationStatus = Profile['education'][number]['status'];

interface Labels {
  htmlLang: string;
  headings: {
    summary: string;
    experience: string;
    projects: string;
    skills: string;
    education: string;
    languages: string;
  };
  status: Record<EducationStatus, string>;
  /** Stands for the end date of something still going on. */
  current: string;
  // Fixed lists instead of Intl, whose abbreviations vary with the ICU version.
  months: string[];
  monthYear: (month: string, year: string) => string;
}

/** Everything in the resume that depends on the language and not on the profile. */
const LABELS: Record<Language, Labels> = {
  'pt-BR': {
    htmlLang: 'pt-BR',
    headings: {
      summary: 'Resumo',
      experience: 'Experiência',
      projects: 'Projetos',
      skills: 'Habilidades',
      education: 'Formação',
      languages: 'Idiomas',
    },
    status: {
      CONCLUIDO: 'Concluído',
      EM_ANDAMENTO: 'Em andamento',
      TRANCADO: 'Trancado',
    },
    current: 'atual',
    months: 'jan fev mar abr mai jun jul ago set out nov dez'.split(' '),
    monthYear: (month, year) => `${month}/${year}`,
  },
  en: {
    htmlLang: 'en',
    headings: {
      summary: 'Summary',
      experience: 'Experience',
      projects: 'Projects',
      skills: 'Skills',
      education: 'Education',
      languages: 'Languages',
    },
    status: {
      CONCLUIDO: 'Completed',
      EM_ANDAMENTO: 'In progress',
      TRANCADO: 'On hold',
    },
    current: 'Present',
    months: 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' '),
    monthYear: (month, year) => `${month} ${year}`,
  },
};

export function htmlLang(lang: Language): string {
  return LABELS[lang].htmlLang;
}

export function headings(lang: Language) {
  return LABELS[lang].headings;
}

export function statusLabel(status: EducationStatus, lang: Language): string {
  return LABELS[lang].status[status];
}

/** `start` and `end` are YYYY-MM; a null `end` means up to today. */
export function formatPeriod(
  start: string,
  end: string | null,
  lang: Language,
): string {
  const { current, months, monthYear } = LABELS[lang];
  const format = (yearMonth: string) => {
    const [year, month] = yearMonth.split('-');
    return monthYear(months[Number(month) - 1], year);
  };
  if (start === end) return format(start);
  return `${format(start)} – ${end === null ? current : format(end)}`;
}
