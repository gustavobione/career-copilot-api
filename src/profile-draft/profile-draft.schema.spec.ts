import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { makeProfile } from '../../test/fixtures/profile.js';
import { ProfileSchema, type Profile } from '../profile/profile.schema.js';
import { parseProfileYaml } from '../profile/profile.yaml.js';
import { renderResumeHtml } from '../resume/resume-html.js';
import {
  DraftProfileSchema,
  draftFromProfile,
  draftIssues,
  emptyDraft,
  ProfileDraftSchema,
  toProfileInput,
  type DraftProfile,
} from './profile-draft.schema.js';

const example = parseProfileYaml(
  readFileSync(
    new URL('../../examples/profile.example.yaml', import.meta.url),
    'utf8',
  ),
);

/**
 * The fixture with an English variant and only the translations it needs:
 * `beta` and `acme-2` are in no English resume, so they have none.
 */
function makeEnglishDraft(): DraftProfile {
  const { profile } = draftFromProfile(makeProfile());
  const [acme] = profile.experiences;
  acme.translations.en.role = 'QA Analyst';
  acme.bullets[0].translations.en.text = 'Tested the API.';
  const [project] = profile.projects;
  project.translations.en.description = 'Study planner.';
  project.bullets[0].translations.en.text = 'Shipped the app.';
  profile.education[0].translations.en.course = 'Information Systems';
  profile.languages[0].translations.en = {
    name: 'Portuguese',
    level: 'Native',
  };
  profile.variants.push({
    ...profile.variants[0],
    id: 'qa-en',
    name: 'QA EN',
    lang: 'en',
  });
  return profile;
}

const render = (draft: DraftProfile, variantId: string) =>
  renderResumeHtml(ProfileSchema.parse(toProfileInput(draft)), variantId);

/** Every property path of a schema, in declaration order. */
function propertyPaths(schema: z.ZodType): string[] {
  type Node = { properties?: Record<string, Node>; items?: Node };
  const walk = (node: Node, path: string): string[] => [
    ...Object.entries(node.properties ?? {}).flatMap(([key, child]) => [
      `${path}${key}`,
      ...walk(child, `${path}${key}.`),
    ]),
    ...(node.items ? walk(node.items, path) : []),
  ];
  return walk(z.toJSONSchema(schema, { target: 'openapi-3.0' }) as Node, '');
}

describe('DraftProfileSchema', () => {
  it('tem os mesmos campos do perfil, na mesma ordem', () => {
    expect(propertyPaths(DraftProfileSchema)).toEqual(
      propertyPaths(ProfileSchema),
    );
  });

  it('não aceita chave desconhecida nem campo faltando', () => {
    const draft = emptyDraft();
    expect(ProfileDraftSchema.safeParse(draft).success).toBe(true);
    const extra = { ...draft, extra: 1 };
    expect(ProfileDraftSchema.safeParse(extra).success).toBe(false);
    const { phone: _, ...identity } = draft.profile.identity;
    const missing = { ...draft, profile: { ...draft.profile, identity } };
    expect(ProfileDraftSchema.safeParse(missing).success).toBe(false);
  });
});

describe('draftFromProfile e toProfileInput', () => {
  it.each([
    ['de exemplo', example],
    ['de teste', makeProfile()],
  ] satisfies [string, Profile][])(
    'o perfil %s vai ao rascunho e volta igual',
    (_, profile) => {
      const draft = draftFromProfile(profile);

      expect(ProfileDraftSchema.parse(draft)).toEqual(draft);
      expect(ProfileSchema.parse(toProfileInput(draft.profile))).toEqual(
        profile,
      );
    },
  );

  it('preenche com vazio o que o perfil não tem', () => {
    const { profile } = draftFromProfile(makeProfile());

    expect(profile.identity.phone).toBe('');
    expect(profile.targets.salaryMin).toBeNull();
    expect(profile.experiences[0].contract).toBe('');
    expect(profile.experiences[0].translations).toEqual({
      en: { role: '', context: '' },
    });
    expect(profile.projects[0].url).toBe('');
    expect(profile.variants[0].sourceDocUrl).toBe('');
  });

  it('não tira nem reordena itens de lista vazios', () => {
    const { profile } = emptyDraft();
    profile.targets.roles = ['', 'QA'];

    expect(toProfileInput(profile)).toMatchObject({
      targets: { roles: ['', 'QA'] },
    });
    expect(draftIssues(profile)).toContainEqual({
      path: 'targets.roles.0',
      message: 'Preencha este campo.',
    });
  });
});

describe('draftIssues', () => {
  it('rascunho sem pendência gera o CV de todas as variantes', () => {
    for (const draft of [
      draftFromProfile(example).profile,
      makeEnglishDraft(),
    ]) {
      expect(draftIssues(draft)).toEqual([]);
      for (const { id } of draft.variants) {
        expect(render(draft, id)).toContain('<h1>');
      }
    }
  });

  it('rascunho vazio pede os dados de identidade', () => {
    expect(draftIssues(emptyDraft().profile)).toEqual(
      ['name', 'location', 'email'].map((field) => ({
        path: `identity.${field}`,
        message: 'Preencha este campo.',
      })),
    );
  });

  it('o caminho aponta para o mesmo índice do rascunho', () => {
    const draft = makeEnglishDraft();
    draft.experiences[1].company = '';

    expect(draftIssues(draft)).toEqual([
      { path: 'experiences.1.company', message: 'Preencha este campo.' },
    ]);
  });

  it.each([
    ['skills.0.level', (d: DraftProfile) => (d.skills[0].level = '')],
    ['education.0.status', (d: DraftProfile) => (d.education[0].status = '')],
    ['experiences.0.start', (d: DraftProfile) => (d.experiences[0].start = '')],
    ['experiences.1.end', (d: DraftProfile) => (d.experiences[1].end = '')],
    [
      'variants.0.bulletIds',
      (d: DraftProfile) => (d.variants[0].bulletIds = []),
    ],
  ])('campo vazio em %s gera uma pendência só', (path, blank) => {
    const draft = makeEnglishDraft();
    blank(draft);

    expect(draftIssues(draft)).toEqual([
      { path, message: 'Preencha este campo.' },
    ]);
  });

  it.each(['start', 'end'] as const)('ano sem mês em %s', (field) => {
    const draft = makeEnglishDraft();
    draft.experiences[1][field] = '2023';

    expect(draftIssues(draft)).toEqual([
      { path: `experiences.1.${field}`, message: 'Informe o mês e o ano.' },
    ]);
  });

  it.each([
    'experiences.0.translations.en.role',
    'experiences.0.bullets.0.translations.en.text',
    'projects.0.translations.en.description',
    'projects.0.bullets.0.translations.en.text',
    'education.0.translations.en.course',
    'languages.0.translations.en.name',
    'languages.0.translations.en.level',
  ])('sem %s há uma pendência, e o CV não sai', (path) => {
    const draft = makeEnglishDraft();
    const keys = path.split('.');
    const field = keys.pop()!;
    const parent = keys.reduce<any>((node, key) => node[key], draft);
    parent[field] = '';
    // A second variant in the same language must not repeat the message.
    draft.variants.push({ ...draft.variants[1], id: 'dev-en', name: 'Dev EN' });

    expect(draftIssues(draft)).toEqual([
      { path, message: 'Falta o texto em inglês, usado no CV "QA EN".' },
    ]);
    expect(() => render(draft, 'qa-en')).toThrow(/Faltam traduções/);
  });

  it('não pede tradução sem variante em outro idioma', () => {
    expect(draftIssues(draftFromProfile(makeProfile()).profile)).toEqual([]);
  });
});

describe('hiddenTerms', () => {
  it('começa vazio e é obrigatório', () => {
    expect(emptyDraft().hiddenTerms).toEqual([]);
    expect(draftFromProfile(makeProfile()).hiddenTerms).toEqual([]);
    const { hiddenTerms: _, ...without } = emptyDraft();
    expect(ProfileDraftSchema.safeParse(without).success).toBe(false);
  });
});
