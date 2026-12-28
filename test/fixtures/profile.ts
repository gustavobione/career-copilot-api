import type { Profile } from '../../src/profile/profile.schema.js';

/** A small valid profile. Every call returns a new object, safe to mutate. */
export function makeProfile(): Profile {
  return {
    identity: {
      name: 'Ana Exemplo',
      location: 'Recife-PE',
      email: 'ana@example.com',
      links: [],
    },
    targets: { roles: [], contracts: [], workModels: [], cities: [] },
    experiences: [
      {
        id: 'acme',
        company: 'Acme Fictícia',
        role: 'QA',
        start: '2024-01',
        end: null,
        bullets: [
          {
            id: 'acme-1',
            text: 'Testei C# & .NET <API>.',
            skills: ['Cypress'],
          },
          { id: 'acme-2', text: 'Documentei: "casos" # críticos.', skills: [] },
        ],
      },
      {
        id: 'beta',
        company: 'Beta Fictícia',
        role: 'Dev Front-end',
        start: '2022-03',
        end: '2023-12',
        bullets: [{ id: 'beta-1', text: 'Criei telas.', skills: ['React'] }],
      },
    ],
    projects: [
      {
        id: 'agenda',
        name: 'Agenda',
        description: 'Agenda de estudos.',
        bullets: [{ id: 'agenda-1', text: 'Publiquei o app.', skills: [] }],
      },
    ],
    skills: [
      { name: 'Cypress', category: 'QA', level: 'AVANCADO', aliases: [] },
      { name: 'React', category: 'FRONT', level: 'INTERMEDIARIO', aliases: [] },
    ],
    education: [
      {
        id: 'faculdade',
        institution: 'Faculdade Fictícia',
        course: 'Sistemas de Informação',
        kind: 'GRADUACAO',
        start: '2021-02',
        end: '2025-12',
        status: 'CONCLUIDO',
      },
    ],
    languages: [{ name: 'Português', level: 'Nativo' }],
    variants: [
      {
        id: 'qa-pt',
        name: 'QA PT',
        lang: 'pt-BR',
        headline: 'Analista de QA',
        summary: 'QA com foco em automação.',
        bulletIds: ['acme-1', 'agenda-1'],
        skillNames: ['Cypress'],
      },
    ],
  };
}
