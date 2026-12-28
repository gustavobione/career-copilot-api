import { z } from 'zod';
import { validateWith } from '../common/zod-validation.js';
import {
  LANGUAGES,
  TRANSLATION_LANGUAGES,
  type TranslationLanguage,
} from './languages.js';

const YearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const Id = z.string().regex(/^[a-z0-9-]+$/); // slug, e.g. "acme-qa-1"
// Links end up in an href, so no `javascript:` and the like.
const WebUrl = z.url({ protocol: /^https?$/ });

/**
 * The optional `translations` block: one entry per non-base language, with the
 * translatable fields of the object. Explicit keys, so that the OpenAPI schema
 * gives the web app typed translations.
 */
function translations<Field extends string>(...fields: Field[]) {
  const text = z.string().min(1).optional();
  const entry = z
    .strictObject(
      Object.fromEntries(fields.map((field) => [field, text])) as Record<
        Field,
        typeof text
      >,
    )
    .optional();
  return z
    .strictObject(
      Object.fromEntries(
        TRANSLATION_LANGUAGES.map((language) => [language, entry]),
      ) as Record<TranslationLanguage, typeof entry>,
    )
    .optional();
}

const Bullet = z.strictObject({
  id: Id,
  text: z.string().min(1), // PT
  translations: translations('text'),
  skills: z.array(z.string()).default([]), // names that exist in skills[]
});

const Experience = z.strictObject({
  id: Id,
  company: z.string(),
  role: z.string(),
  contract: z.enum(['CLT', 'PJ', 'ESTAGIO', 'FREELA', 'SOCIO']).optional(),
  start: YearMonth,
  end: YearMonth.nullable(), // null = current
  context: z.string().optional(),
  translations: translations('role', 'context'),
  bullets: z.array(Bullet).min(1),
});

const Project = z.strictObject({
  id: Id,
  name: z.string(),
  url: WebUrl.optional(),
  description: z.string(),
  translations: translations('description'),
  bullets: z.array(Bullet).default([]),
});

const Skill = z.strictObject({
  name: z.string(),
  translations: translations('name'), // only when the name is Portuguese
  category: z.enum([
    'FRONT',
    'BACK',
    'DATA',
    'QA',
    'INFRA',
    'DESIGN',
    'BUSINESS',
    'OTHER',
  ]),
  level: z.enum(['BASICO', 'INTERMEDIARIO', 'AVANCADO']),
  aliases: z.array(z.string()).default([]), // e.g. "Next" for "Next.js"
});

const Education = z.strictObject({
  id: Id,
  institution: z.string(),
  course: z.string(),
  kind: z.enum(['GRADUACAO', 'CURSO', 'EXTENSAO']),
  start: YearMonth,
  end: YearMonth.nullable(),
  status: z.enum(['CONCLUIDO', 'EM_ANDAMENTO', 'TRANCADO']),
  translations: translations('course'),
});

const Language = z.strictObject({
  name: z.string(),
  level: z.string(),
  translations: translations('name', 'level'),
});

const Variant = z.strictObject({
  id: Id,
  name: z.string(), // e.g. "QA PT"
  lang: z.enum(LANGUAGES),
  headline: z.string(), // title at the top of the resume
  summary: z.string(), // in the variant's language
  bulletIds: z.array(Id).min(1), // order = order in the resume
  skillNames: z.array(z.string()).min(1),
  sourceDocUrl: WebUrl.optional(), // source Google Docs link
});

export const ProfileSchema = z
  .strictObject({
    identity: z.strictObject({
      name: z.string(),
      location: z.string(),
      email: z.email(),
      phone: z.string().optional(),
      links: z
        .array(z.strictObject({ label: z.string(), url: WebUrl }))
        .default([]),
    }),
    targets: z.strictObject({
      roles: z.array(z.string()).default([]),
      contracts: z
        .array(z.enum(['CLT', 'PJ', 'ESTAGIO', 'FREELA']))
        .default([]),
      workModels: z
        .array(z.enum(['REMOTO', 'HIBRIDO', 'PRESENCIAL']))
        .default([]),
      cities: z.array(z.string()).default([]),
      salaryMin: z.number().int().positive().optional(),
      salaryTarget: z.number().int().positive().optional(),
    }),
    experiences: z.array(Experience),
    projects: z.array(Project).default([]),
    skills: z.array(Skill),
    education: z.array(Education).default([]),
    languages: z.array(Language).default([]),
    variants: z.array(Variant).default([]),
  })
  .superRefine((profile, ctx) => {
    const report = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message });

    for (const list of [
      'experiences',
      'projects',
      'education',
      'variants',
    ] as const) {
      const seen = new Set<string>();
      profile[list].forEach(({ id }, i) => {
        if (seen.has(id)) report([list, i, 'id'], `Id repetido: "${id}".`);
        seen.add(id);
      });
    }

    // Reports each occurrence after the first one.
    const checkRepeated = (
      values: string[],
      path: (index: number) => (string | number)[],
      label: string,
    ) =>
      values.forEach((value, i) => {
        if (values.indexOf(value) < i) {
          report(path(i), `${label}: "${value}".`);
        }
      });

    const names = profile.skills.map((skill) => skill.name);
    checkRepeated(names, (i) => ['skills', i, 'name'], 'Skill repetida');

    const skillNames = new Set(names);
    const checkSkills = (names: string[], path: (string | number)[]) =>
      names.forEach((name, i) => {
        if (!skillNames.has(name)) {
          report([...path, i], `Skill não cadastrada em skills: "${name}".`);
        }
      });

    // Bullet ids are unique across experiences and projects.
    const bulletIds = new Set<string>();
    for (const list of ['experiences', 'projects'] as const) {
      profile[list].forEach(({ bullets }, i) => {
        bullets.forEach((bullet, j) => {
          const path = [list, i, 'bullets', j];
          if (bulletIds.has(bullet.id)) {
            report([...path, 'id'], `Id de bullet repetido: "${bullet.id}".`);
          }
          bulletIds.add(bullet.id);
          checkSkills(bullet.skills, [...path, 'skills']);
        });
      });
    }

    profile.variants.forEach((variant, i) => {
      variant.bulletIds.forEach((id, j) => {
        if (!bulletIds.has(id)) {
          report(
            ['variants', i, 'bulletIds', j],
            `Bullet inexistente: "${id}".`,
          );
        }
      });
      checkSkills(variant.skillNames, ['variants', i, 'skillNames']);
      checkRepeated(
        variant.bulletIds,
        (j) => ['variants', i, 'bulletIds', j],
        'Bullet repetido na variante',
      );
      checkRepeated(
        variant.skillNames,
        (j) => ['variants', i, 'skillNames', j],
        'Skill repetida na variante',
      );
    });

    // A null end means "still going on".
    profile.education.forEach(({ end, status }, i) => {
      if (end === null && status !== 'EM_ANDAMENTO') {
        report(
          ['education', i, 'end'],
          'A data final é obrigatória quando o curso não está em andamento.',
        );
      }
    });

    for (const list of ['experiences', 'education'] as const) {
      profile[list].forEach(({ start, end }, i) => {
        // YYYY-MM sorts chronologically as text.
        if (end !== null && end < start) {
          report(
            [list, i, 'end'],
            'A data final não pode ser anterior à inicial.',
          );
        }
      });
    }
  });

export type Profile = z.infer<typeof ProfileSchema>;
export type Bullet = z.infer<typeof Bullet>;
export type Variant = z.infer<typeof Variant>;

export function validateProfile(input: unknown): Profile {
  return validateWith(ProfileSchema, input, 'Perfil inválido.');
}
