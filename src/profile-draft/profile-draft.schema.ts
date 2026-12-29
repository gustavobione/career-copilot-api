import { z } from 'zod';
import {
  type ApiErrorIssue,
  ApiErrorIssueSchema,
} from '../common/api-error.js';
import { localeError, toIssues } from '../common/zod-validation.js';
import {
  BASE_LANGUAGE,
  LANGUAGES,
  TRANSLATION_LANGUAGES,
  type TranslationLanguage,
} from '../profile/languages.js';
import {
  type Bullet,
  type Profile,
  ProfileSchema,
} from '../profile/profile.schema.js';

// The draft is strict about shape (every field present) and loose about
// content: '' (or a null salary) means "missing". Fields are declared in the
// order of `ProfileSchema`.

const Text = z.string();
const Id = z.string().regex(/^[a-z0-9-]+$/);
const Texts = z.array(Text);
const Ids = z.array(Id);

const profileShape = ProfileSchema.shape;
const targetsShape = profileShape.targets.shape;
const experienceShape = profileShape.experiences.element.shape;
const skillShape = profileShape.skills.element.shape;
const educationShape = profileShape.education.unwrap().element.shape;

/** The profile's enum, plus '' for "not chosen yet". */
function orEmpty<Value extends string>(field: { options: readonly Value[] }) {
  return z.enum(['', ...field.options]);
}

function translations<Field extends string>(...fields: Field[]) {
  const entry = z.strictObject(
    Object.fromEntries(fields.map((field) => [field, Text])) as Record<
      Field,
      typeof Text
    >,
  );
  return z.strictObject(
    Object.fromEntries(
      TRANSLATION_LANGUAGES.map((language) => [language, entry]),
    ) as Record<TranslationLanguage, typeof entry>,
  );
}

const Bullet = z.strictObject({
  id: Id,
  text: Text,
  translations: translations('text'),
  skills: Texts,
});

const Experience = z.strictObject({
  id: Id,
  company: Text,
  role: Text,
  contract: orEmpty(experienceShape.contract.unwrap()),
  start: Text,
  end: Text.nullable(), // null = current, '' = missing
  context: Text,
  translations: translations('role', 'context'),
  bullets: z.array(Bullet),
});

const Project = z.strictObject({
  id: Id,
  name: Text,
  url: Text,
  description: Text,
  translations: translations('description'),
  bullets: z.array(Bullet),
});

const Skill = z.strictObject({
  name: Text,
  translations: translations('name'),
  category: orEmpty(skillShape.category),
  level: orEmpty(skillShape.level),
  aliases: Texts,
});

const Education = z.strictObject({
  id: Id,
  institution: Text,
  course: Text,
  kind: orEmpty(educationShape.kind),
  start: Text,
  end: Text.nullable(),
  status: orEmpty(educationShape.status),
  translations: translations('course'),
});

const SpokenLanguage = z.strictObject({
  name: Text,
  level: Text,
  translations: translations('name', 'level'),
});

const Variant = z.strictObject({
  id: Id,
  name: Text,
  lang: z.enum(['', ...LANGUAGES]),
  headline: Text,
  summary: Text,
  bulletIds: Ids,
  skillNames: Texts,
  sourceDocUrl: Text,
});

export const DraftProfileSchema = z.strictObject({
  identity: z.strictObject({
    name: Text,
    location: Text,
    email: Text,
    phone: Text,
    links: z.array(z.strictObject({ label: Text, url: Text })),
  }),
  targets: z.strictObject({
    roles: Texts,
    contracts: targetsShape.contracts.unwrap(),
    workModels: targetsShape.workModels.unwrap(),
    cities: Texts,
    salaryMin: z.number().nullable(),
    salaryTarget: z.number().nullable(),
  }),
  experiences: z.array(Experience),
  projects: z.array(Project),
  skills: z.array(Skill),
  education: z.array(Education),
  languages: z.array(SpokenLanguage),
  variants: z.array(Variant),
});

/** The lists of the profile: an item's id is only unique inside its own. */
const NoteList = z.enum([
  'experiences',
  'projects',
  'bullets',
  'skills',
  'education',
  'languages',
  'variants',
]);

export const ProfileDraftSchema = z.strictObject({
  profile: DraftProfileSchema,
  /** Things the owner should check; `list` and `itemId` say where. */
  notes: z.array(
    z.strictObject({
      id: Id,
      list: NoteList,
      itemId: Text,
      field: Text,
      message: Text,
    }),
  ),
  /** The imported files and the variant each one became. */
  files: z.array(
    z.strictObject({ name: Text, lang: z.enum(LANGUAGES), variantId: Id }),
  ),
});

/** The body of a save: the draft, and the version it was edited from. */
export const SaveDraftSchema = z.strictObject({
  version: Text,
  draft: ProfileDraftSchema,
});

/** The body of a publish: the version the owner saw. */
export const PublishDraftSchema = z.strictObject({ version: Text });

/** What the routes answer: the draft and what is still pending in it. */
export const ProfileDraftViewSchema = z.object({
  draft: ProfileDraftSchema,
  issues: z.array(ApiErrorIssueSchema),
  /** Another on every write: who saves or publishes says which one they saw. */
  version: z.string(),
});

export type ProfileDraftView = z.infer<typeof ProfileDraftViewSchema>;
export type DraftProfile = z.infer<typeof DraftProfileSchema>;
export type ProfileDraft = z.infer<typeof ProfileDraftSchema>;

export function emptyDraft(): ProfileDraft {
  return {
    profile: {
      identity: { name: '', location: '', email: '', phone: '', links: [] },
      targets: {
        roles: [],
        contracts: [],
        workModels: [],
        cities: [],
        salaryMin: null,
        salaryTarget: null,
      },
      experiences: [],
      projects: [],
      skills: [],
      education: [],
      languages: [],
      variants: [],
    },
    notes: [],
    files: [],
  };
}

/** Every translatable field in every language, '' where there is none. */
export function allTranslations<Field extends string>(
  source: Partial<
    Record<TranslationLanguage, Partial<Record<Field, string>>>
  > = {},
  ...fields: Field[]
) {
  return Object.fromEntries(
    TRANSLATION_LANGUAGES.map((language) => [
      language,
      Object.fromEntries(
        fields.map((field) => [field, source[language]?.[field] ?? '']),
      ),
    ]),
  ) as Record<TranslationLanguage, Record<Field, string>>;
}

function draftBullet(bullet: Bullet) {
  return {
    ...bullet,
    translations: allTranslations(bullet.translations, 'text'),
  };
}

export function draftFromProfile(profile: Profile): ProfileDraft {
  const { identity, targets } = profile;
  // Parsing puts the added keys in the schema's order.
  return ProfileDraftSchema.parse({
    ...emptyDraft(),
    profile: {
      identity: { ...identity, phone: identity.phone ?? '' },
      targets: {
        ...targets,
        salaryMin: targets.salaryMin ?? null,
        salaryTarget: targets.salaryTarget ?? null,
      },
      experiences: profile.experiences.map((experience) => ({
        ...experience,
        contract: experience.contract ?? '',
        context: experience.context ?? '',
        translations: allTranslations(
          experience.translations,
          'role',
          'context',
        ),
        bullets: experience.bullets.map(draftBullet),
      })),
      projects: profile.projects.map((project) => ({
        ...project,
        url: project.url ?? '',
        translations: allTranslations(project.translations, 'description'),
        bullets: project.bullets.map(draftBullet),
      })),
      skills: profile.skills.map((skill) => ({
        ...skill,
        translations: allTranslations(skill.translations, 'name'),
      })),
      education: profile.education.map((education) => ({
        ...education,
        translations: allTranslations(education.translations, 'course'),
      })),
      languages: profile.languages.map((language) => ({
        ...language,
        translations: allTranslations(language.translations, 'name', 'level'),
      })),
      variants: profile.variants.map((variant) => ({
        ...variant,
        sourceDocUrl: variant.sourceDocUrl ?? '',
      })),
    },
  });
}

/** A copy without the optional keys that are '' or null. */
function omitEmpty<T extends object>(value: T, ...keys: (keyof T)[]) {
  const copy: Partial<T> = { ...value };
  for (const key of keys) {
    if (copy[key] === '' || copy[key] === null) delete copy[key];
  }
  return copy;
}

/** Drops the empty translations, and the whole key when none is left. */
function filledTranslations<
  T extends {
    translations: Record<TranslationLanguage, Record<string, string>>;
  },
>({ translations, ...item }: T) {
  const entries = TRANSLATION_LANGUAGES.flatMap((language) => {
    const filled = Object.entries(translations[language]).filter(
      ([, text]) => text !== '',
    );
    return filled.length > 0
      ? [[language, Object.fromEntries(filled)] as const]
      : [];
  });
  return entries.length > 0
    ? { ...item, translations: Object.fromEntries(entries) }
    : item;
}

/**
 * The draft as input for `ProfileSchema`: empty optional fields are left out.
 * List items are never removed or reordered, so issue paths keep pointing at
 * the draft.
 */
export function toProfileInput(draft: DraftProfile): unknown {
  return {
    ...draft,
    identity: omitEmpty(draft.identity, 'phone'),
    targets: omitEmpty(draft.targets, 'salaryMin', 'salaryTarget'),
    experiences: draft.experiences.map((experience) => ({
      ...omitEmpty(filledTranslations(experience), 'contract', 'context'),
      bullets: experience.bullets.map(filledTranslations),
    })),
    projects: draft.projects.map((project) => ({
      ...omitEmpty(filledTranslations(project), 'url'),
      bullets: project.bullets.map(filledTranslations),
    })),
    skills: draft.skills.map(filledTranslations),
    education: draft.education.map(filledTranslations),
    languages: draft.languages.map(filledTranslations),
    variants: draft.variants.map((variant) =>
      omitEmpty(variant, 'sourceDocUrl'),
    ),
  };
}

/** Zod's own messages do not read well next to an empty field. */
const fieldError: z.core.$ZodErrorMap = (issue) => {
  const { input, path } = issue;
  if (input === '' || (Array.isArray(input) && input.length === 0)) {
    return 'Preencha este campo.';
  }
  const field = path?.at(-1);
  if (
    (field === 'start' || field === 'end') &&
    typeof input === 'string' &&
    /^\d{4}$/.test(input)
  ) {
    return 'Informe o mês e o ano.';
  }
  return localeError(issue);
};

const LANGUAGE_NAMES: Record<TranslationLanguage, string> = { en: 'inglês' };

/**
 * The translations a variant in another language needs for its resume: the
 * same fields `renderResumeHtml` requires.
 */
function missingTranslations(profile: DraftProfile): ApiErrorIssue[] {
  const issues: ApiErrorIssue[] = [];
  for (const { lang, name, bulletIds } of profile.variants) {
    if (lang === '' || lang === BASE_LANGUAGE) continue;
    const message = `Falta o texto em ${LANGUAGE_NAMES[lang]}, usado no CV "${name}".`;
    const require = (text: string, path: string) => {
      if (text === '') issues.push({ path, message });
    };
    const selected = new Set(bulletIds);
    const isSelected = ({ id }: { id: string }) => selected.has(id);
    const requireBullets = (
      bullets: DraftProfile['experiences'][number]['bullets'],
      path: string,
    ) =>
      bullets.forEach((bullet, i) => {
        if (!isSelected(bullet)) return;
        require(bullet.translations[lang]
          .text, `${path}.bullets.${i}.translations.${lang}.text`);
      });

    profile.experiences.forEach(({ bullets, translations }, i) => {
      if (!bullets.some(isSelected)) return;
      const path = `experiences.${i}`;
      require(translations[lang].role, `${path}.translations.${lang}.role`);
      requireBullets(bullets, path);
    });
    profile.projects.forEach(({ bullets, translations }, i) => {
      if (!bullets.some(isSelected)) return;
      const path = `projects.${i}`;
      require(translations[lang]
        .description, `${path}.translations.${lang}.description`);
      requireBullets(bullets, path);
    });
    profile.education.forEach(({ translations }, i) =>
      require(translations[lang]
        .course, `education.${i}.translations.${lang}.course`),
    );
    profile.languages.forEach(({ translations }, i) => {
      const path = `languages.${i}.translations.${lang}`;
      require(translations[lang].name, `${path}.name`);
      require(translations[lang].level, `${path}.level`);
    });
  }
  return issues;
}

/** What is still pending in the draft, one issue per field. */
export function draftIssues(draft: DraftProfile): ApiErrorIssue[] {
  const result = ProfileSchema.safeParse(toProfileInput(draft), {
    error: fieldError,
  });
  const issues = [
    ...(result.success ? [] : toIssues(result.error)),
    ...missingTranslations(draft),
  ];
  // The first issue of a field says the most: later ones follow from it.
  return issues.filter(
    ({ path }, i) => issues.findIndex((other) => other.path === path) === i,
  );
}
