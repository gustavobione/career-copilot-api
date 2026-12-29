import { readFileSync } from 'node:fs';
import { makeProfile } from '../../test/fixtures/profile.js';
import { ApiError } from '../common/api-error.js';
import type { Profile, Variant } from '../profile/profile.schema.js';
import { parseProfileYaml } from '../profile/profile.yaml.js';
import { renderResumeHtml } from './resume-html.js';
import { formatPeriod, headings } from './resume-i18n.js';

/** An English variant over the fixture, with every translation it needs. */
function makeEnglishProfile(): Profile {
  const profile = makeProfile();
  const [acme, beta] = profile.experiences;
  acme.translations = { en: { role: 'QA Analyst' } };
  acme.bullets[0].translations = { en: { text: 'Tested the API.' } };
  acme.bullets[1].translations = {
    en: { text: 'Documented critical cases.' },
  };
  beta.translations = { en: { role: 'Front-end Developer' } };
  beta.bullets[0].translations = { en: { text: 'Built screens.' } };
  const [project] = profile.projects;
  project.translations = { en: { description: 'Study planner.' } };
  project.bullets[0].translations = { en: { text: 'Shipped the app.' } };
  profile.education[0].translations = {
    en: { course: 'Information Systems' },
  };
  profile.languages[0].translations = {
    en: { name: 'Portuguese', level: 'Native' },
  };
  profile.variants.push({
    id: 'qa-en',
    name: 'QA EN',
    lang: 'en',
    headline: 'QA Analyst',
    summary: 'QA focused on automation.',
    bulletIds: ['acme-1', 'agenda-1'],
    skillNames: ['Cypress'],
  });
  return profile;
}

const variantOf = (profile: Profile, id: string): Variant =>
  profile.variants.find((variant) => variant.id === id)!;

function errorOf(profile: Profile, variantId: string): ApiError {
  try {
    renderResumeHtml(profile, variantId);
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }
  throw new Error('expected renderResumeHtml to throw');
}

/** Visible text of every element with the tag, in document order. */
const textsOf = (html: string, tag: string) =>
  [...html.matchAll(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, 'gs'))].map(
    (match) => match[1].replace(/<[^>]+>/g, '').trim(),
  );

describe('formatPeriod', () => {
  it('formata o período em português', () => {
    expect(formatPeriod('2026-08', '2026-12', 'pt-BR')).toBe(
      'ago/2026 – dez/2026',
    );
    expect(formatPeriod('2026-08', null, 'pt-BR')).toBe('ago/2026 – atual');
  });

  it('formata o período em inglês', () => {
    expect(formatPeriod('2026-08', '2026-12', 'en')).toBe(
      'Aug 2026 – Dec 2026',
    );
    expect(formatPeriod('2026-01', null, 'en')).toBe('Jan 2026 – Present');
  });

  it.each([
    ['pt-BR', 'dez/2023'],
    ['en', 'Dec 2023'],
  ] as const)(
    'começo e fim no mesmo mês aparecem uma vez (%s)',
    (lang, text) => {
      expect(formatPeriod('2023-12', '2023-12', lang)).toBe(text);
    },
  );
});

describe('headings', () => {
  it('tem os títulos das seções nos dois idiomas', () => {
    expect(Object.values(headings('pt-BR'))).toEqual([
      'Resumo',
      'Experiência',
      'Projetos',
      'Habilidades',
      'Formação',
      'Idiomas',
    ]);
    expect(Object.values(headings('en'))).toEqual([
      'Summary',
      'Experience',
      'Projects',
      'Skills',
      'Education',
      'Languages',
    ]);
  });
});

describe('renderResumeHtml', () => {
  it('variante pt usa títulos em português e datas "atual"', () => {
    const html = renderResumeHtml(makeProfile(), 'qa-pt');
    expect(textsOf(html, 'h2')).toEqual([
      'Resumo',
      'Experiência',
      'Projetos',
      'Habilidades',
      'Formação',
      'Idiomas',
    ]);
    expect(html).toContain('<html lang="pt-BR">');
    expect(html).toContain('jan/2024 – atual');
    expect(textsOf(html, 'h3')).toContain('QA · Acme Fictícia');
  });

  it('variante en usa títulos em inglês, traduções e "Present"', () => {
    const html = renderResumeHtml(makeEnglishProfile(), 'qa-en');
    expect(textsOf(html, 'h2')).toEqual([
      'Summary',
      'Experience',
      'Projects',
      'Skills',
      'Education',
      'Languages',
    ]);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('Jan 2024 – Present');
    expect(textsOf(html, 'h3')).toEqual([
      'QA Analyst · Acme Fictícia',
      'Agenda',
      'Information Systems',
    ]);
    expect(textsOf(html, 'li')).toEqual([
      'Tested the API.',
      'Shipped the app.',
      'Cypress',
      'Portuguese — Native',
    ]);
    expect(html).toContain('Study planner.');
    expect(html).not.toMatch(/Testei|Agenda de estudos|Publiquei|Nativo/);
  });

  it('monta o documento com nome, headline, contato e resumo', () => {
    const profile = makeProfile();
    profile.identity.phone = '+55 81 90000-0000';
    profile.identity.links = [
      { label: 'Portfólio', url: 'https://example.com/ana/' },
      { label: 'Código', url: 'http://example.org/ana/codigo' },
    ];
    const html = renderResumeHtml(profile, 'qa-pt');
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<meta charset="utf-8">');
    expect(textsOf(html, 'title')).toEqual(['Ana Exemplo – Analista de QA']);
    expect(textsOf(html, 'h1')).toEqual(['Ana Exemplo']);
    expect(textsOf(html, 'p').slice(0, 3)).toEqual([
      'Analista de QA',
      'Recife-PE · ana@example.com · +55 81 90000-0000 · example.com/ana · example.org/ana/codigo',
      'QA com foco em automação.',
    ]);
    expect(html).toContain(
      '<a href="https://example.com/ana/">example.com/ana</a>',
    );
    expect(html).not.toContain('Portfólio');
  });

  it('não deixa separador sobrando sem telefone e links', () => {
    const html = renderResumeHtml(makeProfile(), 'qa-pt');
    expect(textsOf(html, 'p')[1]).toBe('Recife-PE · ana@example.com');
  });

  it('inclui só os bullets da variante, na ordem de bulletIds', () => {
    const profile = makeProfile();
    variantOf(profile, 'qa-pt').bulletIds = ['acme-2', 'agenda-1', 'acme-1'];
    const html = renderResumeHtml(profile, 'qa-pt');
    expect(textsOf(html, 'li').slice(0, 3)).toEqual([
      'Documentei: &quot;casos&quot; # críticos.',
      'Testei C# &amp; .NET &lt;API&gt;.',
      'Publiquei o app.',
    ]);
    expect(html).not.toContain('Criei telas.');
  });

  it('ordena experiências da mais recente para a mais antiga', () => {
    const profile = makeProfile();
    profile.experiences.reverse();
    variantOf(profile, 'qa-pt').bulletIds = ['beta-1', 'acme-1'];
    const html = renderResumeHtml(profile, 'qa-pt');
    expect(textsOf(html, 'h3').slice(0, 2)).toEqual([
      'QA · Acme Fictícia',
      'Dev Front-end · Beta Fictícia',
    ]);
    expect(profile.experiences.map((e) => e.id)).toEqual(['beta', 'acme']);
  });

  it('omite experiência sem bullets selecionados', () => {
    const html = renderResumeHtml(makeProfile(), 'qa-pt');
    expect(html).not.toContain('Beta Fictícia');
  });

  it('mantém os projetos na ordem do perfil, com URL e descrição', () => {
    const profile = makeProfile();
    profile.projects[0].url = 'https://example.com/agenda/';
    profile.projects.push({
      id: 'notas',
      name: 'Notas',
      description: 'Bloco de notas.',
      bullets: [{ id: 'notas-1', text: 'Criei o app.', skills: [] }],
    });
    variantOf(profile, 'qa-pt').bulletIds = ['notas-1', 'agenda-1'];
    const html = renderResumeHtml(profile, 'qa-pt');
    expect(textsOf(html, 'h3').slice(0, 2)).toEqual(['Agenda', 'Notas']);
    expect(html).toContain(
      '<a href="https://example.com/agenda/">example.com/agenda</a>',
    );
    expect(textsOf(html, 'p')).toContain('Agenda de estudos.');
  });

  it('mostra as skills na ordem da variante', () => {
    const profile = makeProfile();
    variantOf(profile, 'qa-pt').skillNames = ['React', 'Cypress'];
    const html = renderResumeHtml(profile, 'qa-pt');
    expect(html).toMatch(/<li>React<\/li>\s*<li>Cypress<\/li>/);
  });

  it('traduz o nome da skill só na variante en, sem exigir tradução', () => {
    const profile = makeEnglishProfile();
    profile.skills[0].translations = { en: { name: 'Cypress testing' } };
    variantOf(profile, 'qa-en').skillNames = ['Cypress', 'React'];
    const en = renderResumeHtml(profile, 'qa-en');
    expect(en).toContain('<li>Cypress testing</li>');
    expect(en).toContain('<li>React</li>');
    expect(renderResumeHtml(profile, 'qa-pt')).toContain('<li>Cypress</li>');
  });

  it.each([
    ['CONCLUIDO', 'Concluído', 'Completed'],
    ['EM_ANDAMENTO', 'Em andamento', 'In progress'],
    ['TRANCADO', 'Trancado', 'On hold'],
  ] as const)('mostra o status da formação %s', (status, pt, en) => {
    const profile = makeEnglishProfile();
    profile.education[0].status = status;
    expect(textsOf(renderResumeHtml(profile, 'qa-pt'), 'p')).toContain(
      `Faculdade Fictícia · fev/2021 – dez/2025 · ${pt}`,
    );
    expect(textsOf(renderResumeHtml(profile, 'qa-en'), 'p')).toContain(
      `Faculdade Fictícia · Feb 2021 – Dec 2025 · ${en}`,
    );
  });

  it('não mostra campos internos do perfil', () => {
    const profile = makeProfile();
    profile.experiences[0].context = 'CONTEXTO-INTERNO';
    profile.experiences[0].contract = 'PJ';
    profile.targets = {
      roles: ['CARGO-ALVO'],
      contracts: ['CLT'],
      workModels: ['REMOTO'],
      cities: ['CIDADE-ALVO'],
      salaryMin: 4321,
      salaryTarget: 8765,
    };
    variantOf(profile, 'qa-pt').sourceDocUrl = 'https://example.com/DOC';
    const html = renderResumeHtml(profile, 'qa-pt');
    expect(html).not.toMatch(
      /CONTEXTO-INTERNO|\bPJ\b|CLT|CARGO-ALVO|REMOTO|CIDADE-ALVO|4321|8765|example\.com\/DOC|QA PT/,
    );
  });

  it('omite seções sem itens, inclusive o título', () => {
    const profile = makeProfile();
    profile.projects = [];
    profile.education = [];
    profile.languages = [];
    variantOf(profile, 'qa-pt').bulletIds = ['acme-1'];
    const html = renderResumeHtml(profile, 'qa-pt');
    expect(textsOf(html, 'h2')).toEqual([
      'Resumo',
      'Experiência',
      'Habilidades',
    ]);
  });

  it('escapa & < > " \'', () => {
    const profile = makeProfile();
    const nasty = `A&B <i> "q" 'a'`;
    const escaped = 'A&amp;B &lt;i&gt; &quot;q&quot; &#39;a&#39;';
    const [acme] = profile.experiences;
    profile.identity = {
      name: nasty,
      location: nasty,
      email: 'ana@example.com',
      phone: nasty,
      links: [{ label: 'x', url: `https://example.com/?a=1&b="<'>` }],
    };
    acme.company = nasty;
    acme.role = nasty;
    acme.bullets[0].text = nasty;
    profile.projects[0].name = nasty;
    profile.projects[0].description = nasty;
    profile.projects[0].url = `https://example.com/p?"<'>`;
    profile.education[0].course = nasty;
    profile.education[0].institution = nasty;
    profile.languages = [{ name: nasty, level: nasty }];
    profile.skills[0].name = nasty;
    const variant = variantOf(profile, 'qa-pt');
    variant.headline = nasty;
    variant.summary = nasty;
    variant.skillNames = [nasty];

    const html = renderResumeHtml(profile, 'qa-pt');
    expect(html).not.toContain('<i>');
    expect(html).not.toContain('"q"');
    expect(html).not.toContain("'a'");
    expect(html).not.toContain('A&B');
    // title, h1, headline, location, phone, summary, role, company, bullet,
    // project name, description, skill, course, institution, language, level.
    expect(html.split(escaped).length - 1).toBe(17);
    expect(html).toContain(
      'href="https://example.com/?a=1&amp;b=&quot;&lt;&#39;&gt;"',
    );
    expect(html).toContain('href="https://example.com/p?&quot;&lt;&#39;&gt;"');
  });

  it('gera um documento autocontido e pronto para impressão', () => {
    const html = renderResumeHtml(makeProfile(), 'qa-pt');
    expect(html).not.toMatch(/<(script|link|img|table)\b|@import|url\(/i);
    expect(html).toMatch(/@page\s*{\s*size: A4;\s*}/);
    expect(html).toContain('@media screen');
  });

  it('o meta só evita a quebra de página quando algo o segue no item', () => {
    const html = renderResumeHtml(makeProfile(), 'qa-pt');
    expect(html).toContain(
      'h1, h2, h3, .meta:not(:last-child) { break-after: avoid; }',
    );
  });

  it('a descrição do projeto não fica separada dos bullets', () => {
    const html = renderResumeHtml(makeProfile(), 'qa-pt');
    expect(html).toContain(
      'article > p:not(:last-child) { break-after: avoid; }',
    );
  });

  // In a wrapping line, the address moves down whole instead of breaking at a
  // hyphen, which text extractors would drop.
  it('um link não quebra de linha no hífen', () => {
    const html = renderResumeHtml(makeProfile(), 'qa-pt');
    expect(html).toMatch(/\ba\s*{[^}]*display: inline-block;/);
  });

  const whole = (word: string) => `<span class="nowrap">${word}</span>`;

  it('palavras com hífen não quebram de linha em nenhum texto do CV', () => {
    const profile = makeProfile();
    profile.identity.name = 'Ana-Maria';
    profile.experiences[0].role = 'Dev full-stack';
    profile.experiences[0].bullets[0].text = 'Fiz testes end-to-end.';
    profile.projects[0].description = 'App open-source.';
    profile.skills[0].name = 'Cross-browser';
    const variant = variantOf(profile, 'qa-pt');
    variant.headline = 'QA front-end';
    variant.summary = 'Base em front-end.';
    variant.skillNames = ['Cross-browser'];

    const html = renderResumeHtml(profile, 'qa-pt');

    expect(html).toContain(`<h1>${whole('Ana-Maria')}</h1>`);
    expect(html).toContain(`Dev ${whole('full-stack')} · `);
    expect(html).toContain(`testes ${whole('end-to-end.')}</li>`);
    expect(html).toContain(`App ${whole('open-source.')}</p>`);
    expect(html).toContain(`<li>${whole('Cross-browser')}</li>`);
    expect(html).toContain(`QA ${whole('front-end')}</p>`);
    expect(html).toContain(`Base em ${whole('front-end.')}</p>`);
    expect(html).toMatch(/\.nowrap\s*{\s*white-space: nowrap;\s*}/);
  });

  it('o título do documento e os links ficam sem marcação', () => {
    const profile = makeProfile();
    profile.identity.links = [
      { label: 'Site', url: 'https://ana-exemplo.example.com/meu-site' },
    ];
    variantOf(profile, 'qa-pt').headline = 'QA front-end';

    const html = renderResumeHtml(profile, 'qa-pt');

    expect(html).toContain('<title>Ana Exemplo – QA front-end</title>');
    expect(html).toContain(
      '<a href="https://ana-exemplo.example.com/meu-site">ana-exemplo.example.com/meu-site</a>',
    );
  });

  it('escapa o texto dentro e fora das palavras com hífen', () => {
    const profile = makeProfile();
    variantOf(profile, 'qa-pt').summary = '<b>-x & "y-z"';

    const html = renderResumeHtml(profile, 'qa-pt');

    expect(html).toContain(
      `<p>${whole('&lt;b&gt;-x')} &amp; ${whole('&quot;y-z&quot;')}</p>`,
    );
  });

  it('variante en com bullet sem tradução → TRANSLATION_MISSING listando o id', () => {
    const profile = makeEnglishProfile();
    delete profile.experiences[0].bullets[0].translations;
    const error = errorOf(profile, 'qa-en');
    expect(error.getStatus()).toBe(422);
    expect(error.code).toBe('TRANSLATION_MISSING');
    expect(error.message).toBe('Faltam traduções para o CV em "en".');
    expect(error.issues).toEqual([
      { path: 'acme-1', message: 'Falta a tradução em "en" do campo "text".' },
    ]);
  });

  it('lista de uma vez todas as traduções que a variante usa', () => {
    const profile = makeProfile();
    profile.variants[0].lang = 'en';
    profile.languages.push({
      name: 'Inglês',
      level: 'Intermediário',
      translations: { en: { name: 'English' } },
    });
    const paths = errorOf(profile, 'qa-pt').issues?.map((issue) => issue.path);
    // Nothing from "beta", which the variant does not show.
    expect(paths).toEqual([
      'acme.role',
      'acme-1',
      'agenda.description',
      'agenda-1',
      'faculdade.course',
      'languages.0.name',
      'languages.0.level',
      'languages.1.level',
    ]);
  });

  it('variante inexistente → NOT_FOUND', () => {
    const error = errorOf(makeProfile(), 'sumiu');
    expect(error.getStatus()).toBe(404);
    expect(error.code).toBe('NOT_FOUND');
    expect(error.message).toBe('Versão de CV não encontrada: "sumiu".');
  });

  it.each(['qa-pt', 'front-en'])('renderiza o exemplo %s', (variantId) => {
    const example = new URL(
      '../../examples/profile.example.yaml',
      import.meta.url,
    );
    const profile = parseProfileYaml(readFileSync(example, 'utf8'));
    expect(textsOf(renderResumeHtml(profile, variantId), 'h1')).toEqual([
      'Ana Exemplo',
    ]);
  });
});
