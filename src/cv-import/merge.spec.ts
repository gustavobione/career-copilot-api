import {
  draftIssues,
  emptyDraft,
  type ProfileDraft,
  ProfileDraftSchema,
} from '../profile-draft/profile-draft.schema.js';
import type { Language } from '../profile/languages.js';
import type { CvRead, Pairs } from './cv-read.js';
import { mergeCv, pairItems, type ReadCv } from './merge.js';

// Every person, company and school here is made up.

type Experience = CvRead['experiences'][number];
type Project = CvRead['projects'][number];
type Education = CvRead['education'][number];

function experience(fields: Partial<Experience> = {}): Experience {
  return {
    company: 'Nimbus Fictícia',
    role: 'Analista de QA',
    contract: null,
    start: '2024-03',
    end: null,
    current: true,
    context: null,
    bullets: [],
    ...fields,
  };
}

function project(fields: Partial<Project> = {}): Project {
  return {
    name: 'Estudo em Dia',
    url: null,
    description: null,
    bullets: [],
    ...fields,
  };
}

function education(fields: Partial<Education> = {}): Education {
  return {
    institution: 'Faculdade Modelo',
    course: 'Sistemas',
    kind: null,
    start: '2021-02',
    end: '2023-12',
    status: 'CONCLUIDO',
    ...fields,
  };
}

const skill = (name: string) => ({ name, category: null });

/** The PDF text: everything read, with months written as MM/AAAA. */
function textOf(value: unknown): string {
  if (typeof value === 'string') {
    return value.replace(/^(\d{4})-(\d{2})$/, '$2/$1');
  }
  if (value === null || typeof value !== 'object') return '';
  return Object.values(value).map(textOf).join('\n');
}

const noIdentity = {
  name: '',
  location: '',
  email: '',
  phone: '',
  links: [],
};

function cv(
  fields: Partial<CvRead> = {},
  options: Partial<Omit<ReadCv, 'read'>> = {},
): ReadCv {
  const read: CvRead = {
    headline: null,
    summary: null,
    experiences: [],
    projects: [],
    skills: [],
    education: [],
    languages: [],
    ...fields,
  };
  return {
    fileName: 'QA.pdf',
    lang: 'pt-BR',
    source: textOf(read),
    identity: noIdentity,
    read,
    ...options,
  };
}

const en = (fields: Partial<CvRead> = {}, fileName = 'QA EN.pdf') =>
  cv(fields, { fileName, lang: 'en' as Language });

/** Pairs written as [English text, Portuguese text]. */
function pairsByText(
  draft: ProfileDraft,
  read: ReadCv,
  texts: [string, string][],
): Pairs {
  const { source, target } = pairItems(draft, read);
  return {
    pairs: texts.flatMap(([english, portuguese]) => {
      const from = source.find((item) => item.text === english);
      const to = target.find((item) => item.text === portuguese);
      return from && to ? [{ source: from.id, target: to.id }] : [];
    }),
  };
}

/** Merges in order, on an empty draft, checking the shape every time. */
function merge(...cvs: (ReadCv | [ReadCv, [string, string][]])[]) {
  return cvs.reduce<ProfileDraft>((draft, entry) => {
    const [read, texts] = Array.isArray(entry) ? entry : [entry, []];
    const before = structuredClone(draft);
    const next = mergeCv(draft, read, pairsByText(draft, read, texts));
    expect(draft).toEqual(before);
    return ProfileDraftSchema.parse(next);
  }, emptyDraft());
}

const messages = (draft: ProfileDraft) =>
  draft.notes.map(
    ({ list, itemId, field, message }) =>
      `${list} ${itemId} ${field}: ${message}`,
  );

const NOT_FOUND = 'Não achei este texto no PDF. Confira.';
const CHECK_DATE = 'Confira esta data com o PDF.';
const NO_PORTUGUESE = 'Falta o texto em português.';
const ENGLISH_NAME =
  'Este nome veio de um CV em inglês. Confira se é o mesmo em português.';

const full = () =>
  cv(
    {
      headline: 'Analista de QA',
      summary: 'QA com foco em automação.',
      experiences: [
        experience({
          contract: 'CLT',
          context: 'Plataforma fictícia de agendamento.',
          bullets: [
            'Automatizei testes com Playwright e TypeScript.',
            'Escrevi planos de teste.',
          ],
        }),
      ],
      projects: [
        project({
          url: 'https://example.com/estudo',
          description: 'Rotina de estudos.',
          bullets: ['Construí a interface em Next.js.'],
        }),
      ],
      skills: [skill('Playwright'), skill('TypeScript'), skill('Next.js')],
      education: [education({ kind: 'GRADUACAO' })],
      languages: [{ name: 'Português', level: 'Nativo' }],
    },
    {
      fileName: 'Currículo - Ana Exemplo - QA.pdf',
      identity: {
        name: 'Ana Exemplo',
        location: 'Recife-PE',
        email: 'ana@example.com',
        phone: '',
        links: [{ label: 'Portfólio', url: 'https://example.com/ana' }],
      },
    },
  );

const fullEnglish = () =>
  cv(
    {
      headline: 'QA Analyst',
      summary: 'QA focused on automation.',
      experiences: [
        experience({
          role: 'QA Analyst',
          context: 'Fictional scheduling platform.',
          bullets: [
            'Automated tests with Playwright and TypeScript.',
            'Wrote test plans.',
          ],
        }),
      ],
      projects: [
        project({
          url: 'example.com/estudo/',
          description: 'Study routine.',
          bullets: ['Built the interface with Next.js.'],
        }),
      ],
      skills: [skill('playwright'), skill('TypeScript'), skill('Next.js')],
      education: [education({ course: 'Systems' })],
      languages: [{ name: 'Portuguese', level: 'Native' }],
    },
    { fileName: 'Resume - Ana Exemplo - QA.pdf', lang: 'en' },
  );

const fullPairs: [string, string][] = [
  [
    'Automated tests with Playwright and TypeScript.',
    'Automatizei testes com Playwright e TypeScript.',
  ],
  ['Wrote test plans.', 'Escrevi planos de teste.'],
  ['Built the interface with Next.js.', 'Construí a interface em Next.js.'],
  ['Systems — Faculdade Modelo', 'Sistemas — Faculdade Modelo'],
  ['Portuguese', 'Português'],
];

describe('mergeCv', () => {
  it('turns one CV into a draft with a variant', () => {
    const draft = merge(full());
    const { experiences, projects, skills, variants } = draft.profile;
    expect(experiences).toEqual([
      expect.objectContaining({
        id: 'nimbus-ficticia',
        role: 'Analista de QA',
        contract: 'CLT',
        start: '2024-03',
        end: null,
      }),
    ]);
    expect(experiences[0].bullets.map(({ id }) => id)).toEqual([
      'nimbus-ficticia-1',
      'nimbus-ficticia-2',
    ]);
    expect(projects[0].id).toBe('estudo-em-dia');
    expect(draft.profile.education[0].id).toBe('faculdade-modelo');
    expect(skills.map(({ level }) => level)).toEqual(['', '', '']);
    expect(variants).toEqual([
      {
        id: 'qa-pt',
        name: 'QA PT',
        lang: 'pt-BR',
        headline: 'Analista de QA',
        summary: 'QA com foco em automação.',
        bulletIds: [
          'nimbus-ficticia-1',
          'nimbus-ficticia-2',
          'estudo-em-dia-1',
        ],
        skillNames: ['Playwright', 'TypeScript', 'Next.js'],
        sourceDocUrl: '',
      },
    ]);
    expect(draft.files).toEqual([
      {
        name: 'Currículo - Ana Exemplo - QA.pdf',
        lang: 'pt-BR',
        variantId: 'qa-pt',
      },
    ]);
    expect(draft.notes).toEqual([]);
  });

  it('leaves only what the CV cannot say pending', () => {
    const draft = merge(full());
    expect(draftIssues(draft.profile).map(({ path }) => path)).toEqual([
      'skills.0.category',
      'skills.0.level',
      'skills.1.category',
      'skills.1.level',
      'skills.2.category',
      'skills.2.level',
    ]);
    for (const item of draft.profile.skills) {
      item.category = 'QA';
      item.level = 'AVANCADO';
    }
    draft.profile.targets.roles = ['Analista de QA'];
    expect(draftIssues(draft.profile)).toEqual([]);
  });

  describe('the same file again', () => {
    it('changes nothing', () => {
      const once = merge(full());
      expect(mergeCv(once, full())).toEqual(once);
    });

    it('changes nothing for the English version either', () => {
      const once = merge(full(), [fullEnglish(), fullPairs]);
      expect(pairItems(once, fullEnglish())).toEqual({
        source: [],
        target: [],
      });
      expect(mergeCv(once, fullEnglish())).toEqual(once);
    });

    it('changes nothing when there are notes', () => {
      const read = cv({
        headline: 'Inventado',
        experiences: [experience({ bullets: ['Frase inventada.'] })],
        skills: [skill('Go')],
      });
      read.source = 'Nimbus Fictícia';
      const once = merge(read);
      expect(mergeCv(once, read)).toEqual(once);
    });

    it('replaces the variant, keeping its id, name and place', () => {
      const first = cv({
        headline: 'QA',
        experiences: [experience({ bullets: ['Testei o app.'] })],
      });
      const other = cv(
        { experiences: [experience({ bullets: ['Criei telas.'] })] },
        { fileName: 'Front.pdf' },
      );
      const draft = merge(first, other);
      draft.profile.variants[0].name = 'Qualidade';
      draft.profile.variants[0].sourceDocUrl = 'https://example.com/doc';

      const next = mergeCv(
        draft,
        cv({
          headline: 'QA Pleno',
          experiences: [experience({ bullets: ['Revisei o app.'] })],
        }),
      );

      expect(next.profile.variants).toEqual([
        expect.objectContaining({
          id: 'qa-pt',
          name: 'Qualidade',
          headline: 'QA Pleno',
          bulletIds: ['nimbus-ficticia-3'],
          sourceDocUrl: 'https://example.com/doc',
        }),
        expect.objectContaining({ id: 'front-pt' }),
      ]);
      expect(next.files).toHaveLength(2);
    });

    it('recognizes what it paired when the file comes again', () => {
      const read = en({
        projects: [
          project({
            name: 'Study Daily',
            description: 'Routine.',
            bullets: ['Shipped the app.'],
          }),
        ],
        education: [
          education({ institution: 'Model College', course: 'Systems' }),
        ],
      });
      const once = merge(
        cv({
          projects: [
            project({ description: 'Rotina.', bullets: ['Publiquei o app.'] }),
          ],
          education: [education()],
        }),
        [
          read,
          [
            ['Study Daily: Routine.', 'Estudo em Dia: Rotina.'],
            ['Shipped the app.', 'Publiquei o app.'],
            ['Systems — Model College', 'Sistemas — Faculdade Modelo'],
          ],
        ],
      );
      expect(once.profile.education).toHaveLength(1);
      expect(pairItems(once, read)).toEqual({ source: [], target: [] });
      expect(mergeCv(once, read)).toEqual(once);
    });

    it('recognizes what it created without a pair', () => {
      const read = en({
        experiences: [
          experience({ role: 'QA Analyst', bullets: ['Tested the app.'] }),
        ],
        projects: [project({ name: 'Diary', description: 'A diary.' })],
        skills: [skill('Manual testing')],
        education: [education({ course: 'Systems' })],
        languages: [{ name: 'English', level: 'Advanced' }],
      });
      const once = merge(read);
      expect(pairItems(once, read)).toEqual({ source: [], target: [] });
      expect(mergeCv(once, read)).toEqual(once);
    });

    it('drops the notes of the text it replaces', () => {
      const invented = cv({ headline: 'Inventado' });
      invented.source = '';
      const draft = mergeCv(merge(invented), cv({ headline: 'QA' }));
      expect(draft.notes).toEqual([]);
    });
  });

  describe('entries inside one CV', () => {
    it('drops blank texts and repeated entries', () => {
      const draft = merge(
        cv({
          headline: '  ',
          experiences: [
            experience({ context: '', bullets: ['A.', ' ', 'a.'] }),
            experience({ bullets: ['A.', 'B.'] }),
          ],
          projects: [project(), project({ name: 'estudo em dia' })],
          skills: [skill('SQL'), skill('sql'), skill(' ')],
          education: [education(), education()],
          languages: [
            { name: 'Inglês', level: '' },
            { name: 'inglês', level: null },
          ],
        }),
      );
      const { profile } = draft;
      expect(profile.variants[0].headline).toBe('');
      expect(profile.experiences).toHaveLength(1);
      expect(profile.experiences[0].context).toBe('');
      expect(profile.experiences[0].bullets.map(({ text }) => text)).toEqual([
        'A.',
        'B.',
      ]);
      expect(profile.projects).toHaveLength(1);
      expect(profile.skills.map(({ name }) => name)).toEqual(['SQL']);
      expect(profile.education).toHaveLength(1);
      expect(profile.languages).toHaveLength(1);
    });

    it('keeps two roles that started together apart', () => {
      const read = cv({
        experiences: [
          experience({ role: 'QA', start: '2024' }),
          experience({ role: 'Dev', start: '2024' }),
        ],
      });
      const once = merge(read);
      expect(once.profile.experiences.map(({ id }) => id)).toEqual([
        'nimbus-ficticia',
        'nimbus-ficticia-2',
      ]);
      expect(mergeCv(once, read)).toEqual(once);
    });
  });

  describe('two CVs about the same experience', () => {
    it('give one experience and two variants', () => {
      const draft = merge(
        cv({
          experiences: [experience({ bullets: ['Testei o app.'] })],
          skills: [skill('SQL')],
        }),
        cv(
          {
            experiences: [
              experience({
                company: 'NIMBUS  FICTICIA',
                role: 'analista de qa',
                context: 'Clínicas.',
                contract: 'PJ',
                bullets: ['TESTEI o app.', 'Criei telas.'],
              }),
            ],
            skills: [skill('sql')],
          },
          { fileName: 'Front.pdf' },
        ),
      );
      expect(draft.profile.experiences).toEqual([
        expect.objectContaining({
          company: 'Nimbus Fictícia',
          context: 'Clínicas.',
          contract: 'PJ',
        }),
      ]);
      expect(draft.profile.experiences[0].bullets).toHaveLength(2);
      expect(draft.profile.variants.map(({ bulletIds }) => bulletIds)).toEqual([
        ['nimbus-ficticia-1'],
        ['nimbus-ficticia-1', 'nimbus-ficticia-2'],
      ]);
      expect(draft.profile.skills.map(({ name }) => name)).toEqual(['SQL']);
      expect(draft.notes).toEqual([]);
    });

    it('keep the first value of a filled field', () => {
      const draft = merge(
        cv({
          experiences: [experience({ context: 'Clínicas.', contract: 'CLT' })],
        }),
        cv(
          {
            experiences: [experience({ context: 'Saúde.', contract: 'PJ' })],
          },
          { fileName: 'Front.pdf' },
        ),
      );
      expect(draft.profile.experiences[0]).toMatchObject({
        context: 'Clínicas.',
        contract: 'CLT',
      });
    });

    it('note a different role, once', () => {
      const other = cv(
        { experiences: [experience({ role: 'Tester' })] },
        { fileName: 'Front.pdf' },
      );
      const draft = merge(cv({ experiences: [experience()] }), other, other);
      expect(draft.profile.experiences[0].role).toBe('Analista de QA');
      expect(messages(draft)).toEqual([
        'experiences nimbus-ficticia role: Outro CV traz o cargo "Tester".',
      ]);
    });

    it('keep apart other companies and other starts', () => {
      const draft = merge(
        cv({ experiences: [experience()] }),
        cv(
          {
            experiences: [
              experience({ start: '2022-01' }),
              experience({ company: 'Órbita Exemplo' }),
            ],
          },
          { fileName: 'Front.pdf' },
        ),
      );
      expect(draft.profile.experiences.map(({ id }) => id)).toEqual([
        'nimbus-ficticia',
        'nimbus-ficticia-2',
        'orbita-exemplo',
      ]);
    });

    it('take a year as the same start and complete its month', () => {
      const year = cv({
        experiences: [experience({ start: '2024', end: '2025' })],
      });
      year.read.experiences[0].current = false;
      const month = cv(
        {
          experiences: [
            experience({ start: '2024-03', end: '2025-06', current: false }),
          ],
        },
        { fileName: 'Front.pdf' },
      );
      for (const draft of [merge(year, month), merge(month, year)]) {
        expect(draft.profile.experiences).toEqual([
          expect.objectContaining({ start: '2024-03', end: '2025-06' }),
        ]);
      }
    });

    it('prefer the experience with the exact start', () => {
      const draft = merge(
        cv({
          experiences: [
            experience({ start: '2024-01', bullets: ['A.'] }),
            experience({ start: '2024-03', bullets: ['B.'] }),
          ],
        }),
        cv(
          { experiences: [experience({ bullets: ['C.'] })] },
          { fileName: 'Front.pdf' },
        ),
      );
      expect(draft.profile.experiences[1].bullets).toHaveLength(2);
    });

    it('need the same role when a start is missing', () => {
      const draft = merge(
        cv({ experiences: [experience()] }),
        cv(
          { experiences: [experience({ start: null })] },
          { fileName: 'B.pdf' },
        ),
        cv(
          { experiences: [experience({ start: null, role: 'Dev' })] },
          { fileName: 'C.pdf' },
        ),
      );
      expect(draft.profile.experiences.map(({ role }) => role)).toEqual([
        'Analista de QA',
        'Dev',
      ]);
    });
  });

  describe('dates', () => {
    const dates = (fields: Partial<Experience>) =>
      merge(cv({ experiences: [experience(fields)] })).profile.experiences[0];

    it('writes a null end only for a current job', () => {
      expect(dates({ current: true, end: '2025-01' }).end).toBeNull();
      expect(dates({ current: false, end: null }).end).toBe('');
      expect(dates({ current: null, end: null }).end).toBe('');
    });

    it('keeps a year alone and drops what is not a date', () => {
      expect(dates({ start: '2024' }).start).toBe('2024');
      expect(dates({ start: '2024-13' }).start).toBe('');
      expect(dates({ start: 'março de 2024' }).start).toBe('');
    });

    it('writes a null end only for an ongoing course', () => {
      const end = (fields: Partial<Education>) =>
        merge(cv({ education: [education(fields)] })).profile.education[0].end;
      expect(end({ status: 'EM_ANDAMENTO', end: null })).toBeNull();
      expect(end({ status: 'EM_ANDAMENTO', end: '2027' })).toBe('2027');
      expect(end({ status: 'CONCLUIDO', end: null })).toBe('');
      expect(end({ status: null, end: null })).toBe('');
    });

    it('notes a month or a year the PDF does not have', () => {
      const read = cv({
        experiences: [
          experience({ start: '2024-03', end: '2025', current: false }),
        ],
      });
      read.source = 'Nimbus Fictícia\nAnalista de QA\n2024';
      expect(messages(merge(read))).toEqual([
        `experiences nimbus-ficticia start: ${CHECK_DATE}`,
        `experiences nimbus-ficticia end: ${CHECK_DATE}`,
      ]);
    });
  });

  describe('texts the PDF does not have', () => {
    it('get a note, each where it was written', () => {
      const read = full();
      read.source = read.source
        .replace('Escrevi planos de teste.', '')
        .replace('Rotina de estudos.', '')
        .replace('QA com foco em automação.', '');
      expect(messages(merge(read))).toEqual([
        `bullets nimbus-ficticia-2 text: ${NOT_FOUND}`,
        `projects estudo-em-dia description: ${NOT_FOUND}`,
        `variants qa-pt summary: ${NOT_FOUND}`,
      ]);
    });

    it('are every field the CV wrote', () => {
      const read = full();
      read.source = '03/2024 02/2021 12/2023';
      const fields = merge(read).notes.map(({ field }) => field);
      expect(fields).toEqual(
        expect.arrayContaining([
          'company',
          'role',
          'context',
          'text',
          'name',
          'url',
          'description',
          'institution',
          'course',
          'level',
          'headline',
          'summary',
        ]),
      );
    });

    it('do not include what another CV wrote', () => {
      const second = cv(
        { experiences: [experience()] },
        { fileName: 'Front.pdf' },
      );
      second.source = '';
      expect(merge(cv({ experiences: [experience()] }), second).notes).toEqual(
        [],
      );
    });
  });

  describe('identity', () => {
    const identity = (fields: Partial<ReadCv['identity']>) => ({
      ...noIdentity,
      ...fields,
    });

    it('only completes what is empty, and joins links by address', () => {
      const link = (url: string) => ({ label: 'Site', url });
      const draft = merge(
        cv(
          {},
          {
            identity: identity({
              name: 'Ana Exemplo',
              links: [link('https://www.example.com/Ana/')],
            }),
          },
        ),
        cv(
          {},
          {
            fileName: 'Front.pdf',
            identity: identity({
              name: 'Ana E.',
              email: 'ana@example.com',
              links: [
                link('http://example.com/ana'),
                link('https://example.com/outro'),
              ],
            }),
          },
        ),
      );
      expect(draft.profile.identity).toMatchObject({
        name: 'Ana Exemplo',
        email: 'ana@example.com',
        links: [
          link('https://www.example.com/Ana/'),
          link('https://example.com/outro'),
        ],
      });
    });

    it('leaves the link of a project to the project', () => {
      const links = [{ label: 'Site', url: 'https://example.com/estudo' }];
      const plain = cv({}, { identity: identity({ links }) });
      const withProject = cv(
        { projects: [project({ url: 'www.example.com/estudo' })] },
        { fileName: 'Front.pdf', identity: identity({ links }) },
      );
      for (const draft of [
        merge(plain, withProject),
        merge(withProject, plain),
      ]) {
        expect(draft.profile.identity.links).toEqual([]);
        expect(draft.profile.projects[0].url).toBe(
          'https://www.example.com/estudo',
        );
      }
    });

    it('leaves empty a project address that is not one', () => {
      const url = (value: string) =>
        merge(cv({ projects: [project({ url: value })] })).profile.projects[0]
          .url;
      expect(url('example.com/x')).toBe('https://example.com/x');
      expect(url('ver no portfólio')).toBe('');
      expect(url('mailto:ana@example.com')).toBe('');
      expect(url('GitHub')).toBe('');
    });
  });

  describe('skills in bullets', () => {
    const linked = (text: string, ...names: string[]) =>
      merge(
        cv({
          experiences: [experience({ bullets: [text] })],
          skills: names.map(skill),
        }),
      ).profile.experiences[0].bullets[0].skills;

    it('matches whole words only', () => {
      expect(linked('Usei JavaScript.', 'Java', 'JavaScript')).toEqual([
        'JavaScript',
      ]);
      expect(linked('Java, C++ e C#.', 'C', 'C++', 'C#', 'Java')).toEqual([
        'C++',
        'C#',
        'Java',
      ]);
      expect(linked('APIs em .NET e Node.js.', '.NET', 'Node.js')).toEqual([
        '.NET',
        'Node.js',
      ]);
      expect(linked('Programei em C.', 'C')).toEqual(['C']);
    });

    it('ignores case only for names longer than 4 characters', () => {
      expect(linked('Testes com CYPRESS.', 'Cypress')).toEqual(['Cypress']);
      expect(linked('Levei o go next level.', 'Go', 'Next')).toEqual([]);
      expect(linked('APIs em Go com Next.', 'Go', 'Next')).toEqual([
        'Go',
        'Next',
      ]);
    });

    it('finds aliases and English texts', () => {
      const draft = merge(
        cv({ experiences: [experience({ bullets: ['Usei TS.'] })] }),
      );
      draft.profile.skills.push({
        name: 'TypeScript',
        translations: { en: { name: '' } },
        category: '',
        level: '',
        aliases: ['TS'],
      });
      const next = mergeCv(
        draft,
        cv(
          {
            experiences: [experience({ bullets: ['Criei telas em TS.'] })],
            skills: [skill('TS')],
          },
          { fileName: 'Front.pdf' },
        ),
      );
      expect(next.profile.skills).toHaveLength(1);
      expect(next.profile.variants[1].skillNames).toEqual(['TypeScript']);
      expect(next.profile.experiences[0].bullets[1].skills).toEqual([
        'TypeScript',
      ]);
      // An old bullet gains nothing from a skill that was already there.
      expect(next.profile.experiences[0].bullets[0].skills).toEqual([]);
    });

    it('adds to old bullets only the skills this CV brought', () => {
      const draft = merge(
        cv({
          experiences: [experience({ bullets: ['Testei com SQL e Jest.'] })],
          skills: [skill('SQL')],
        }),
      );
      const bullet = () => draft.profile.experiences[0].bullets[0];
      expect(bullet().skills).toEqual(['SQL']);
      bullet().skills = [];
      const next = mergeCv(
        draft,
        cv({ skills: [skill('Jest')] }, { fileName: 'Front.pdf' }),
      );
      expect(next.profile.experiences[0].bullets[0].skills).toEqual(['Jest']);
    });
  });

  describe('variant names', () => {
    const name = (fileName: string, lang: Language = 'pt-BR') =>
      merge(
        cv(
          { headline: 'Analista de QA' },
          {
            fileName,
            lang,
            identity: { ...noIdentity, name: 'Ana de Souza Exemplo' },
          },
        ),
      ).profile.variants[0].name;

    it.each([
      ['Currículo - Ana Exemplo - QA.pdf', 'QA PT'],
      ['CV_Ana_de_Souza_Front-end.pdf', 'Front-end PT'],
      ['curriculo-ana-exemplo-full-stack.pdf', 'full-stack PT'],
      ['Resume [2024] Analista de QA.pdf', 'Analista de QA PT'],
      ['CV QA PT-BR.pdf', 'QA PT'],
      ['CV QA Português.pdf', 'QA PT'],
      ['AnaExemplo_CV_.NET.pdf', '.NET PT'],
      ['Currículo de Ana.pdf', 'Analista de QA PT'],
    ])('reads %j', (file, expected) => {
      expect(name(file)).toBe(expected);
    });

    it.each(['Resume QA EN.pdf', 'CV QA English.pdf', 'CV QA em Inglês.pdf'])(
      'does not repeat the language of %j',
      (file) => {
        expect(name(file, 'en')).toBe('QA EN');
      },
    );

    it('numbers two files that end with the same name', () => {
      const draft = merge(
        cv({}, { fileName: 'QA.pdf' }),
        cv({}, { fileName: 'CV QA.pdf' }),
        cv({}, { fileName: 'Resume QA.pdf' }),
      );
      expect(draft.profile.variants.map(({ id, name }) => [id, name])).toEqual([
        ['qa-pt', 'QA PT'],
        ['qa-pt-2', 'QA PT 2'],
        ['qa-pt-3', 'QA PT 3'],
      ]);
    });
  });

  describe('an English CV', () => {
    it('lists what is left to pair, with short ids', () => {
      const draft = merge(full());
      const { source, target } = pairItems(draft, fullEnglish());
      expect(source.map(({ id, kind, text }) => [id, kind, text])).toEqual([
        ['en1', 'bullet', 'Automated tests with Playwright and TypeScript.'],
        ['en2', 'bullet', 'Wrote test plans.'],
        ['en3', 'bullet', 'Built the interface with Next.js.'],
        ['en4', 'education', 'Systems — Faculdade Modelo'],
        ['en5', 'language', 'Portuguese'],
      ]);
      expect(target.map(({ id, kind, text }) => [id, kind, text])).toEqual([
        ['pt1', 'bullet', 'Automatizei testes com Playwright e TypeScript.'],
        ['pt2', 'bullet', 'Escrevi planos de teste.'],
        ['pt3', 'bullet', 'Construí a interface em Next.js.'],
        ['pt4', 'education', 'Sistemas — Faculdade Modelo'],
        ['pt5', 'language', 'Português'],
      ]);
    });

    it('has nothing to pair when it is in Portuguese', () => {
      expect(pairItems(merge(full()), full())).toEqual({
        source: [],
        target: [],
      });
    });

    it('writes into the translations of the same items', () => {
      const draft = merge(full(), [fullEnglish(), fullPairs]);
      const { experiences, projects, skills, variants } = draft.profile;
      expect(experiences).toHaveLength(1);
      expect(experiences[0].translations.en).toEqual({
        role: 'QA Analyst',
        context: 'Fictional scheduling platform.',
      });
      expect(experiences[0].bullets.map((b) => b.translations.en.text)).toEqual(
        [
          'Automated tests with Playwright and TypeScript.',
          'Wrote test plans.',
        ],
      );
      expect(projects).toHaveLength(1);
      expect(projects[0].translations.en.description).toBe('Study routine.');
      expect(skills.map((s) => s.translations.en.name)).toEqual(['', '', '']);
      expect(draft.profile.education[0].translations.en.course).toBe('Systems');
      expect(draft.profile.languages[0].translations.en).toEqual({
        name: 'Portuguese',
        level: 'Native',
      });
      expect(variants[1].bulletIds).toEqual(variants[0].bulletIds);
      expect(variants[1].skillNames).toEqual(variants[0].skillNames);
      expect(draft.notes).toEqual([]);

      for (const item of skills) {
        item.category = 'QA';
        item.level = 'AVANCADO';
      }
      expect(draftIssues(draft.profile)).toEqual([]);
    });

    it('makes a new item without a pair, and says so', () => {
      const draft = merge(
        cv({ experiences: [experience()] }),
        en({
          experiences: [
            experience({ role: 'QA Analyst', bullets: ['Tested the app.'] }),
            experience({
              company: 'Órbita Exemplo',
              role: 'Developer',
              context: 'Online store.',
            }),
          ],
          projects: [project({ name: 'Diary', description: 'A diary.' })],
          skills: [skill('Manual testing')],
          education: [education({ course: 'Systems' })],
          languages: [{ name: 'English', level: 'Advanced' }],
        }),
      );
      const { experiences, projects, skills, languages } = draft.profile;
      expect(experiences[0].bullets[0]).toMatchObject({
        text: '',
        translations: { en: { text: 'Tested the app.' } },
      });
      expect(experiences[1]).toMatchObject({
        company: 'Órbita Exemplo',
        role: '',
        context: '',
        translations: {
          en: { role: 'Developer', context: 'Online store.' },
        },
      });
      expect(projects[0]).toMatchObject({ name: 'Diary', description: '' });
      // Variants refer to skills by name, so a skill keeps its English one.
      expect(skills[0]).toMatchObject({
        name: 'Manual testing',
        translations: { en: { name: 'Manual testing' } },
      });
      expect(draft.profile.education[0]).toMatchObject({
        institution: 'Faculdade Modelo',
        course: '',
      });
      expect(languages[0]).toMatchObject({
        name: '',
        level: '',
        translations: { en: { name: 'English', level: 'Advanced' } },
      });
      expect(messages(draft).filter((m) => !m.startsWith('skills '))).toEqual(
        [
          'bullets nimbus-ficticia-1 text',
          'experiences orbita-exemplo role',
          'experiences orbita-exemplo context',
          'projects diary description',
          'education faculdade-modelo course',
          'languages English name',
          'languages English level',
        ].map((where) => `${where}: ${NO_PORTUGUESE}`),
      );
      expect(messages(draft)).toContain(
        `skills Manual testing name: ${ENGLISH_NAME}`,
      );
    });

    it('stops asking for a text once a Portuguese CV brings it', () => {
      const draft = merge(
        en({ experiences: [experience({ role: 'QA Analyst' })] }),
        cv({ experiences: [experience()] }),
      );
      expect(draft.profile.experiences[0].role).toBe('Analista de QA');
      expect(draft.notes).toEqual([]);
    });

    it('stops asking once a Portuguese CV has the same skill', () => {
      const english = en({ skills: [skill('Docker')] });
      expect(messages(merge(english))).toEqual([
        `skills Docker name: ${ENGLISH_NAME}`,
      ]);
      const draft = merge(english, cv({ skills: [skill('Docker')] }));
      expect(draft.profile.skills).toHaveLength(1);
      expect(draft.notes).toEqual([]);
    });

    it('matches a skill, a language and a project by name or alias', () => {
      const draft = merge(
        cv({
          projects: [project()],
          skills: [skill('React')],
          languages: [{ name: 'Esperanto', level: null }],
        }),
      );
      draft.profile.skills[0].aliases = ['ReactJS'];
      const read = en({
        projects: [project()],
        skills: [skill('ReactJS'), skill('react')],
        languages: [{ name: 'esperanto', level: 'Basic' }],
      });
      expect(pairItems(draft, read).source).toEqual([]);
      const next = mergeCv(draft, read);
      expect(next.profile.skills).toEqual([draft.profile.skills[0]]);
      expect(next.profile.projects).toHaveLength(1);
      expect(next.profile.languages[0].translations.en).toEqual({
        name: '',
        level: 'Basic',
      });
    });

    it('pairs a skill, and a project that changed its name', () => {
      const draft = merge(
        cv({
          projects: [
            project({ description: 'Rotina.', bullets: ['Publiquei o app.'] }),
          ],
          skills: [skill('Testes manuais')],
        }),
        [
          en({
            projects: [
              project({
                name: 'Study Daily',
                description: 'Routine.',
                bullets: ['Shipped the app.'],
              }),
            ],
            skills: [skill('Manual testing')],
          }),
          [
            ['Shipped the app.', 'Publiquei o app.'],
            ['Study Daily: Routine.', 'Estudo em Dia: Rotina.'],
            ['Manual testing', 'Testes manuais'],
          ],
        ],
      );
      expect(draft.profile.projects).toEqual([
        expect.objectContaining({
          name: 'Estudo em Dia',
          translations: { en: { description: 'Routine.' } },
        }),
      ]);
      expect(draft.profile.projects[0].bullets).toEqual([
        expect.objectContaining({
          translations: { en: { text: 'Shipped the app.' } },
        }),
      ]);
      expect(draft.profile.skills).toEqual([
        expect.objectContaining({
          name: 'Testes manuais',
          translations: { en: { name: 'Manual testing' } },
        }),
      ]);
    });

    it('ignores pairs that do not hold', () => {
      const draft = merge(
        cv({
          experiences: [
            experience({ bullets: ['Um.'] }),
            experience({ company: 'Órbita Exemplo', bullets: ['Dois.'] }),
          ],
          skills: [skill('Testes')],
        }),
      );
      const read = en({
        experiences: [
          experience({ bullets: ['One.', 'Uno.'] }),
          experience({ company: 'Órbita Exemplo' }),
        ],
        skills: [skill('Testing')],
      });
      const { source, target } = pairItems(draft, read);
      const id = (items: typeof source, text: string) =>
        items.find((item) => item.text === text)!.id;
      const next = mergeCv(draft, read, {
        pairs: [
          { source: 'en99', target: id(target, 'Um.') },
          { source: id(source, 'One.'), target: 'pt99' },
          { source: id(source, 'One.'), target: null },
          // Another kind, then another experience.
          { source: id(source, 'One.'), target: id(target, 'Testes') },
          { source: id(source, 'One.'), target: id(target, 'Dois.') },
          { source: id(source, 'One.'), target: id(target, 'Um.') },
          // Already used by this CV.
          { source: id(source, 'Uno.'), target: id(target, 'Um.') },
        ],
      });
      expect(
        next.profile.experiences[0].bullets.map((b) => [
          b.text,
          b.translations.en.text,
        ]),
      ).toEqual([
        ['Um.', 'One.'],
        ['', 'Uno.'],
      ]);
      expect(next.profile.experiences[1].bullets[0].translations.en.text).toBe(
        '',
      );
      expect(next.profile.skills).toHaveLength(2);
    });

    it('does not offer a Portuguese item this CV already matched', () => {
      const draft = merge(
        cv({ experiences: [experience({ bullets: ['Um.', 'Dois.'] })] }),
        [
          en({ experiences: [experience({ bullets: ['One.'] })] }),
          [['One.', 'Um.']],
        ],
      );
      const read = en(
        { experiences: [experience({ bullets: ['One.', 'Two.'] })] },
        'Front EN.pdf',
      );
      expect(pairItems(draft, read).target.map((i) => i.text)).toEqual([
        'Dois.',
      ]);
    });

    it('keeps the first translation, with a note, and learns the other', () => {
      const other = en(
        {
          experiences: [
            experience({ role: 'Tester', bullets: ['I tested the app.'] }),
          ],
        },
        'Front EN.pdf',
      );
      const draft = merge(
        cv({ experiences: [experience({ bullets: ['Testei o app.'] })] }),
        [
          en({
            experiences: [
              experience({
                role: 'QA Analyst',
                bullets: ['Tested the app.'],
              }),
            ],
          }),
          [['Tested the app.', 'Testei o app.']],
        ],
        [other, [['I tested the app.', 'Testei o app.']]],
      );
      const [bullet] = draft.profile.experiences[0].bullets;
      expect(draft.profile.experiences[0].bullets).toHaveLength(1);
      expect(bullet.translations.en.text).toBe('Tested the app.');
      expect(messages(draft)).toEqual([
        'experiences nimbus-ficticia translations.en.role: Outro CV traz outra tradução: "Tester".',
        'bullets nimbus-ficticia-1 translations.en.text: Outro CV traz outra tradução: "I tested the app.".',
      ]);
      expect(pairItems(draft, other)).toEqual({ source: [], target: [] });
      expect(mergeCv(draft, other)).toEqual(draft);
    });
  });
});

describe('two roles that started together', () => {
  const job = (role: string, bullet: string) =>
    experience({ role, start: '2024', bullets: [bullet] });
  const roles = (draft: ProfileDraft) =>
    draft.profile.experiences.map((e) => [
      e.role,
      e.translations.en.role,
      ...e.bullets.map((b) => [b.text, b.translations.en.text].join('|')),
    ]);
  const portuguese = () =>
    cv({
      experiences: [
        job('Desenvolvedor', 'Programei.'),
        job('Testador', 'Testei.'),
      ],
    });
  const english = () =>
    en({ experiences: [job('Tester', 'Tested.'), job('Developer', 'Coded.')] });

  it('gives each entry the experience with its role, whatever the order', () => {
    const draft = merge(
      cv({ experiences: [job('Dev', 'Programei.')] }),
      cv(
        { experiences: [job('QA', 'Testei.'), job('Dev', 'Programei.')] },
        { fileName: 'B.pdf' },
      ),
    );
    expect(roles(draft)).toEqual([
      ['Dev', '', 'Programei.|'],
      ['QA', '', 'Testei.|'],
    ]);
    expect(draft.notes).toEqual([]);
  });

  it('asks for the pair instead of guessing in English', () => {
    const { source, target } = pairItems(merge(portuguese()), english());
    expect(source.map(({ kind, text }) => [kind, text])).toEqual([
      ['bullet', 'Tested.'],
      ['bullet', 'Coded.'],
      ['experience', 'Tester — Nimbus Fictícia'],
      ['experience', 'Developer — Nimbus Fictícia'],
    ]);
    expect(target.map(({ kind, text }) => [kind, text])).toEqual([
      ['bullet', 'Programei.'],
      ['bullet', 'Testei.'],
      ['experience', 'Desenvolvedor — Nimbus Fictícia'],
      ['experience', 'Testador — Nimbus Fictícia'],
    ]);
  });

  it('follows the pairs, bullets included', () => {
    const draft = merge(portuguese(), [
      english(),
      [
        ['Tester — Nimbus Fictícia', 'Testador — Nimbus Fictícia'],
        ['Developer — Nimbus Fictícia', 'Desenvolvedor — Nimbus Fictícia'],
        ['Tested.', 'Testei.'],
        ['Coded.', 'Programei.'],
      ],
    ]);
    expect(roles(draft)).toEqual([
      ['Desenvolvedor', 'Developer', 'Programei.|Coded.'],
      ['Testador', 'Tester', 'Testei.|Tested.'],
    ]);
    expect(draft.notes).toEqual([]);
    expect(pairItems(draft, english())).toEqual({ source: [], target: [] });
    expect(mergeCv(draft, english())).toEqual(draft);
  });

  it('makes new ones without a pair, and finds them again', () => {
    const draft = merge(portuguese(), english());
    expect(
      roles(draft).map(([role, translated]) => [role, translated]),
    ).toEqual([
      ['Desenvolvedor', ''],
      ['Testador', ''],
      ['', 'Tester'],
      ['', 'Developer'],
    ]);
    expect(pairItems(draft, english())).toEqual({ source: [], target: [] });
    expect(mergeCv(draft, english())).toEqual(draft);
  });

  it('does not give one experience to whichever entry comes first', () => {
    const one = () => cv({ experiences: [job('Desenvolvedor', 'Programei.')] });
    const read = english();
    expect(
      pairItems(merge(one()), read).source.filter(
        (i) => i.kind === 'experience',
      ),
    ).toHaveLength(2);
    const draft = merge(one(), [
      read,
      [['Developer — Nimbus Fictícia', 'Desenvolvedor — Nimbus Fictícia']],
    ]);
    expect(draft.profile.experiences[0].translations.en.role).toBe('Developer');
  });

  it('matches a single candidate with no pair', () => {
    const draft = merge(
      cv({ experiences: [job('Desenvolvedor', 'Programei.')] }),
    );
    const read = en({ experiences: [job('Developer', 'Coded.')] });
    expect(pairItems(draft, read).source.map(({ kind }) => kind)).toEqual([
      'bullet',
    ]);
    expect(mergeCv(draft, read).profile.experiences).toHaveLength(1);
  });
});

describe('entries with no name', () => {
  const unnamed = (description: string | null, bullets: string[] = []) =>
    project({ name: null, description, bullets });

  it('keeps unnamed projects apart, in one CV and across two', () => {
    const one = cv({ projects: [unnamed('Uma loja.'), unnamed('Um blog.')] });
    const two = cv(
      { projects: [unnamed('Um jogo.'), unnamed('Um blog.')] },
      { fileName: 'B.pdf' },
    );
    const draft = merge(one, two);
    expect(draft.profile.projects.map((p) => p.description)).toEqual([
      'Uma loja.',
      'Um blog.',
      'Um jogo.',
    ]);
    expect(mergeCv(draft, two)).toEqual(draft);
  });

  it('tells unnamed projects without a description by their bullets', () => {
    const read = cv({
      projects: [
        unnamed(null, ['Fiz a loja.']),
        unnamed(null, ['Fiz o blog.']),
      ],
    });
    const draft = merge(read);
    expect(draft.profile.projects).toHaveLength(2);
    expect(mergeCv(draft, read)).toEqual(draft);
  });

  it('finds an unnamed project again in English', () => {
    const read = en({ projects: [unnamed('A store.')] });
    const draft = merge(read);
    expect(mergeCv(draft, read)).toEqual(draft);
  });

  it.each([
    ['no company nor role', { company: null, role: null, start: null }],
    ['no company', { company: null, start: null, role: null }],
  ])('keeps experiences with %s apart', (_, fields) => {
    const read = cv({
      experiences: [
        experience({ ...fields, bullets: ['Um.'] }),
        experience({ ...fields, bullets: ['Dois.'] }),
      ],
    });
    const draft = merge(read);
    expect(draft.profile.experiences).toHaveLength(2);
    expect(mergeCv(draft, read)).toEqual(draft);
  });

  it('does not take two missing roles as the same role', () => {
    const at = (fileName: string, bullet: string) =>
      cv(
        {
          experiences: [
            experience({ role: null, start: null, bullets: [bullet] }),
          ],
        },
        { fileName },
      );
    expect(
      merge(at('A.pdf', 'Um.'), at('B.pdf', 'Dois.')).profile.experiences,
    ).toHaveLength(2);
  });

  it.each([
    ['course', { course: null }],
    ['institution', { institution: null }],
  ])('keeps two educations with no %s apart', (_, fields) => {
    const draft = merge(
      cv({ education: [education(fields)] }),
      cv(
        { education: [education({ ...fields, start: '2019-01' })] },
        { fileName: 'B.pdf' },
      ),
    );
    expect(draft.profile.education).toHaveLength(2);
    const read = cv({
      education: [
        education(fields),
        education({ ...fields, start: '2019-01' }),
      ],
    });
    const once = merge(read);
    expect(once.profile.education).toHaveLength(2);
    expect(mergeCv(once, read)).toEqual(once);
  });
});

describe('courses with no institution, in English', () => {
  it('are told apart by their start', () => {
    const at = (start: string) =>
      en(
        { education: [education({ institution: null, start })] },
        `${start}.pdf`,
      );
    expect(merge(at('2019-01'), at('2021-02')).profile.education).toHaveLength(
      2,
    );
  });
});

describe('repeated entries of one CV', () => {
  it('complete the first with what only a repeat has', () => {
    const draft = merge(
      cv({
        experiences: [experience(), experience({ context: 'Clínicas.' })],
        projects: [
          project(),
          project({ url: 'example.com/x', description: 'Rotina.' }),
        ],
        skills: [skill('SQL'), { name: 'sql', category: 'DATA' }],
        education: [education(), education({ kind: 'GRADUACAO' })],
        languages: [
          { name: 'Inglês', level: null },
          { name: 'Inglês', level: 'Avançado' },
        ],
      }),
    );
    const { profile } = draft;
    expect(profile.experiences[0].context).toBe('Clínicas.');
    expect(profile.projects[0]).toMatchObject({
      url: 'https://example.com/x',
      description: 'Rotina.',
    });
    expect(profile.skills[0].category).toBe('DATA');
    expect(profile.education[0].kind).toBe('GRADUACAO');
    expect(profile.languages[0].level).toBe('Avançado');
  });
});

describe('dates that differ between CVs', () => {
  const ONGOING = 'Outro CV diz que ainda está em andamento.';
  const otherDate = (date: string) => `Outro CV traz a data ${date}.`;
  const two = (first: Partial<Experience>, second: Partial<Experience>) => {
    const other = cv(
      { experiences: [experience(second)] },
      { fileName: 'B.pdf' },
    );
    return merge(cv({ experiences: [experience(first)] }), other, other);
  };

  it('keeps the first and notes an end for a current job', () => {
    const draft = two({}, { current: false, end: '2025-03' });
    expect(draft.profile.experiences[0].end).toBeNull();
    expect(messages(draft)).toEqual([
      `experiences nimbus-ficticia end: ${otherDate('2025-03')}`,
    ]);
  });

  it('notes a current job that had ended', () => {
    const draft = two({ current: false, end: '2025-03' }, {});
    expect(draft.profile.experiences[0].end).toBe('2025-03');
    expect(messages(draft)).toEqual([
      `experiences nimbus-ficticia end: ${ONGOING}`,
    ]);
  });

  it('notes another end', () => {
    const draft = two(
      { current: false, end: '2025-03' },
      { current: false, end: '2025-05' },
    );
    expect(messages(draft)).toEqual([
      `experiences nimbus-ficticia end: ${otherDate('2025-05')}`,
    ]);
  });

  it('notes another start of the same course', () => {
    const draft = merge(
      cv({ education: [education()] }),
      cv(
        { education: [education({ start: '2020-02' })] },
        { fileName: 'B.pdf' },
      ),
    );
    expect(messages(draft)).toEqual([
      `education faculdade-modelo start: ${otherDate('2020-02')}`,
    ]);
  });

  it('says nothing about a year against its month', () => {
    expect(
      two(
        { start: '2024-03', current: false, end: '2025-03' },
        { start: '2024', current: false, end: '2025' },
      ).notes,
    ).toEqual([]);
  });

  it('compares what each CV says about an ongoing course', () => {
    const courses = (first: Partial<Education>, second: Partial<Education>) =>
      messages(
        merge(
          cv({ education: [education(first)] }),
          cv({ education: [education(second)] }, { fileName: 'B.pdf' }),
        ),
      );
    const ongoing = { status: 'EM_ANDAMENTO', end: null } as const;
    expect(courses({}, ongoing)).toEqual([
      `education faculdade-modelo end: ${ONGOING}`,
    ]);
    expect(courses(ongoing, {})).toEqual([
      `education faculdade-modelo end: ${otherDate('2023-12')}`,
    ]);
    // An expected end does not contradict "ongoing".
    expect(
      courses({ status: 'EM_ANDAMENTO', end: '2027-12' }, ongoing),
    ).toEqual([]);
    expect(courses(ongoing, { status: null, end: null })).toEqual([]);
  });
});

describe('small cases', () => {
  it('keeps in the identity a second address of a project', () => {
    const links = [
      { label: 'Site', url: 'https://example.com/a' },
      { label: 'Site', url: 'https://example.com/b' },
    ];
    const draft = merge(
      cv({ projects: [project({ url: 'example.com/a' })] }),
      cv(
        { projects: [project({ url: 'example.com/b' })] },
        { fileName: 'B.pdf', identity: { ...noIdentity, links } },
      ),
    );
    expect(draft.profile.projects[0].url).toBe('https://example.com/a');
    expect(draft.profile.identity.links).toEqual([links[1]]);
  });

  it.each([
    ['Currículo (QA).pdf', 'QA PT'],
    ['QA (1).pdf', 'QA PT'],
    ['QA (1) (2).pdf', 'QA PT'],
    ['CV - Dev (Sênior).pdf', 'Dev Sênior PT'],
  ])('names the variant of %j', (fileName, expected) => {
    expect(merge(cv({}, { fileName })).profile.variants[0].name).toBe(expected);
  });

  it('does not take money for the R language', () => {
    const draft = merge(
      cv({
        experiences: [
          experience({ bullets: ['Economizei R$ 10 mil.', 'Usei R.'] }),
        ],
        skills: [skill('R')],
      }),
    );
    expect(draft.profile.experiences[0].bullets.map((b) => b.skills)).toEqual([
      [],
      ['R'],
    ]);
  });

  it('offers a project without description by its name', () => {
    const { target } = pairItems(
      merge(cv({ projects: [project()] })),
      en({ projects: [project({ name: 'Study Daily' })] }),
    );
    expect(target.map(({ kind, text }) => [kind, text])).toEqual([
      ['project', 'Estudo em Dia'],
    ]);
  });
});

describe('the same career in five CVs', () => {
  const contact = {
    ...noIdentity,
    name: 'Ana Exemplo',
    email: 'ana@example.com',
  };
  const portuguese = (fileName: string, bullets: string[], skills: string[]) =>
    cv(
      {
        headline: 'Analista de QA',
        experiences: [experience({ bullets })],
        skills: skills.map(skill),
        education: [education()],
      },
      { fileName, identity: contact },
    );
  const english = (fileName: string, bullets: string[], skills: string[]) =>
    cv(
      {
        headline: 'QA Analyst',
        experiences: [experience({ role: 'QA Analyst', bullets })],
        skills: skills.map(skill),
        education: [education({ course: 'Systems' })],
      },
      { fileName, lang: 'en', identity: contact },
    );

  const pairs: [string, string][] = [
    ['Automated the tests.', 'Automatizei os testes.'],
    ['Wrote test plans.', 'Escrevi planos.'],
    ['Built screens in React.', 'Criei telas em React.'],
    ['Systems — Faculdade Modelo', 'Sistemas — Faculdade Modelo'],
  ];
  const qa = portuguese(
    'CV QA.pdf',
    ['Automatizei os testes.', 'Escrevi planos.'],
    ['Playwright', 'SQL'],
  );
  const front = portuguese(
    'CV Front.pdf',
    ['Criei telas em React.', 'Automatizei os testes.'],
    ['React', 'Playwright'],
  );
  const stack = portuguese(
    'CV Full Stack.pdf',
    ['Criei telas em React.', 'Escrevi planos.'],
    ['React', 'SQL'],
  );
  const qaEn = english(
    'Resume QA.pdf',
    ['Automated the tests.', 'Wrote test plans.'],
    ['Playwright', 'SQL'],
  );
  const frontEn = english(
    'Resume Front.pdf',
    ['Built screens in React.', 'Automated the tests.'],
    ['React', 'Playwright'],
  );

  const run = (cvs: ReadCv[]) =>
    merge(...cvs.map((read): [ReadCv, [string, string][]] => [read, pairs]));

  /** What the draft says, whatever the order it was built in. */
  const sorted = <T>(list: T[]) =>
    list.toSorted((a, b) => String(a).localeCompare(String(b)));
  const facts = ({ profile, notes }: ProfileDraft) => {
    const [job] = profile.experiences;
    const text = new Map(job.bullets.map((b) => [b.id, b.text]));
    return {
      experiences: profile.experiences.length,
      education: profile.education.map((e) => [
        e.course,
        e.translations.en.course,
      ]),
      bullets: sorted(
        job.bullets.map((b) => [
          b.text,
          b.translations.en.text,
          ...b.skills.toSorted(),
        ]),
      ),
      skills: sorted(profile.skills.map(({ name }) => name)),
      variants: sorted(
        profile.variants.map((v) => [
          v.name,
          ...v.bulletIds.map((id) => text.get(id)!),
          ...v.skillNames,
        ]),
      ),
      notes: notes.length,
    };
  };

  const expected = facts(run([qa, front, stack, qaEn, frontEn]));

  it('has each thing once', () => {
    expect(expected).toEqual({
      experiences: 1,
      education: [['Sistemas', 'Systems']],
      bullets: [
        ['Automatizei os testes.', 'Automated the tests.'],
        ['Criei telas em React.', 'Built screens in React.', 'React'],
        ['Escrevi planos.', 'Wrote test plans.'],
      ],
      skills: ['Playwright', 'React', 'SQL'],
      variants: [
        [
          'Front EN',
          'Criei telas em React.',
          'Automatizei os testes.',
          'React',
          'Playwright',
        ],
        [
          'Front PT',
          'Criei telas em React.',
          'Automatizei os testes.',
          'React',
          'Playwright',
        ],
        [
          'Full Stack PT',
          'Criei telas em React.',
          'Escrevi planos.',
          'React',
          'SQL',
        ],
        [
          'QA EN',
          'Automatizei os testes.',
          'Escrevi planos.',
          'Playwright',
          'SQL',
        ],
        [
          'QA PT',
          'Automatizei os testes.',
          'Escrevi planos.',
          'Playwright',
          'SQL',
        ],
      ],
      notes: 0,
    });
  });

  it.each([
    ['another order', [stack, front, qa, frontEn, qaEn]],
    ['a repeated file', [front, qa, front, stack, qaEn, frontEn, qaEn, qa]],
  ])('says the same in %s', (_, cvs) => {
    expect(facts(run(cvs))).toEqual(expected);
  });
});

describe('items of different lists with the same id', () => {
  const school = 'Universidade Exemplo';
  const worked = experience({
    company: school,
    start: '2024-03',
    end: '2025-05',
    current: false,
  });
  const studied = education({ institution: school });

  it('keeps a note for each, and none twice', () => {
    const read = cv({ experiences: [worked], education: [studied] });
    read.source = read.source.replace('05/2025', '').replace('12/2023', '');

    const draft = merge(read);

    expect(messages(draft)).toEqual([
      `experiences universidade-exemplo end: ${CHECK_DATE}`,
      `education universidade-exemplo end: ${CHECK_DATE}`,
    ]);
    expect(mergeCv(draft, read)).toEqual(draft);
  });

  it('keeps a note for a skill and one for a language of the same name', () => {
    const read = cv({
      skills: [skill('Esperanto')],
      languages: [{ name: 'Esperanto', level: null }],
    });
    read.source = '';

    expect(messages(merge(read))).toEqual([
      `skills Esperanto name: ${NOT_FOUND}`,
      `languages Esperanto name: ${NOT_FOUND}`,
    ]);
  });

  it('settles the skill without settling the language', () => {
    const draft = merge(
      en({
        skills: [skill('Esperanto')],
        languages: [{ name: 'Esperanto', level: null }],
      }),
      cv({ skills: [skill('Esperanto')] }),
    );

    expect(messages(draft)).toEqual([
      `languages Esperanto name: ${NO_PORTUGUESE}`,
    ]);
  });

  it('does not take what was noted for a skill as said of a language', () => {
    const draft = merge(cv({ languages: [{ name: 'Libras', level: null }] }));
    draft.notes.push({
      id: 'note-1',
      list: 'skills',
      itemId: 'Libras',
      field: 'translations.en.name',
      message: 'Outro CV traz outra tradução: "Sign language".',
    });

    const next = mergeCv(
      draft,
      en({ languages: [{ name: 'Sign language', level: null }] }),
    );

    expect(next.profile.languages).toHaveLength(2);
  });
});
