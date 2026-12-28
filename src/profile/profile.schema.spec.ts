import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { ApiError } from '../common/api-error.js';
import { makeProfile } from '../../test/fixtures/profile.js';
import { ProfileSchema, validateProfile } from './profile.schema.js';
import { parseProfileYaml, stringifyProfileYaml } from './profile.yaml.js';

function errorOf(input: unknown): ApiError {
  try {
    validateProfile(input);
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }
  throw new Error('expected validateProfile to throw');
}

const pathsOf = (input: unknown) => errorOf(input).issues?.map((i) => i.path);

describe('validateProfile', () => {
  it('devolve o perfil válido', () => {
    expect(validateProfile(makeProfile())).toEqual(makeProfile());
  });

  it('lança ApiError 400 VALIDATION_ERROR', () => {
    const error = errorOf({});
    expect(error.getStatus()).toBe(400);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe('Perfil inválido.');
  });

  it('usa o path (raiz) para problema no documento inteiro', () => {
    expect(pathsOf(null)).toEqual(['(raiz)']);
  });

  it('traduz as mensagens do Zod para português', () => {
    const profile = makeProfile();
    profile.identity.email = 'ana';
    expect(errorOf(profile).issues).toEqual([
      {
        path: 'identity.email',
        message: 'Formato do endereço de e-mail inválido',
      },
    ]);
  });

  it('rejeita campo desconhecido em objeto aninhado', () => {
    const profile = makeProfile();
    Object.assign(profile.experiences[0].bullets[0], { textEN: 'Tested.' });
    const error = errorOf(profile);
    expect(error.getStatus()).toBe(400);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.issues).toEqual([
      {
        path: 'experiences.0.bullets.0',
        message: 'Chave inválida: "textEN"',
      },
    ]);
  });

  it('rejeita campo desconhecido na raiz', () => {
    const error = errorOf({ ...makeProfile(), extra: 1 });
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.issues).toEqual([
      { path: '(raiz)', message: 'Chave inválida: "extra"' },
    ]);
  });

  it('rejeita id de bullet repetido', () => {
    const profile = makeProfile();
    profile.experiences[1].bullets[0].id = 'acme-1';
    expect(pathsOf(profile)).toEqual(['experiences.1.bullets.0.id']);
  });

  it('rejeita id de bullet repetido entre experiência e projeto', () => {
    const profile = makeProfile();
    profile.projects[0].bullets[0].id = 'acme-2';
    profile.variants[0].bulletIds = ['acme-1'];
    expect(errorOf(profile).issues).toEqual([
      {
        path: 'projects.0.bullets.0.id',
        message: 'Id de bullet repetido: "acme-2".',
      },
    ]);
  });

  it.each(['experiences', 'projects', 'education', 'variants'] as const)(
    'rejeita id repetido em %s',
    (list) => {
      const profile = makeProfile();
      const items: { id: string }[] = profile[list];
      const copy = structuredClone(items[0]) as { bullets?: unknown[] };
      if (copy.bullets) {
        // Keep bullet ids unique so only the item id is repeated.
        copy.bullets = [{ id: 'novo', text: 'Outro.' }];
      }
      items.push(copy as { id: string });
      expect(pathsOf(profile)).toEqual([`${list}.${items.length - 1}.id`]);
    },
  );

  it('rejeita variante apontando para bullet inexistente', () => {
    const profile = makeProfile();
    profile.variants[0].bulletIds.push('sumiu');
    expect(errorOf(profile).issues).toEqual([
      {
        path: 'variants.0.bulletIds.2',
        message: 'Bullet inexistente: "sumiu".',
      },
    ]);
  });

  it('rejeita skill de bullet que não está em skills', () => {
    const profile = makeProfile();
    profile.experiences[0].bullets[0].skills.push('Cobol');
    profile.projects[0].bullets[0].skills.push('Delphi');
    expect(pathsOf(profile)).toEqual([
      'experiences.0.bullets.0.skills.1',
      'projects.0.bullets.0.skills.0',
    ]);
  });

  it('rejeita skillName de variante desconhecida', () => {
    const profile = makeProfile();
    profile.variants[0].skillNames.push('Cobol');
    expect(errorOf(profile).issues).toEqual([
      {
        path: 'variants.0.skillNames.1',
        message: 'Skill não cadastrada em skills: "Cobol".',
      },
    ]);
  });

  it('rejeita bullet repetido na variante', () => {
    const profile = makeProfile();
    profile.variants[0].bulletIds.push('acme-1');
    expect(errorOf(profile).issues).toEqual([
      {
        path: 'variants.0.bulletIds.2',
        message: 'Bullet repetido na variante: "acme-1".',
      },
    ]);
  });

  it('rejeita skill repetida na variante', () => {
    const profile = makeProfile();
    profile.variants[0].skillNames.push('Cypress');
    expect(errorOf(profile).issues).toEqual([
      {
        path: 'variants.0.skillNames.1',
        message: 'Skill repetida na variante: "Cypress".',
      },
    ]);
  });

  it('rejeita nome de skill repetido em skills', () => {
    const profile = makeProfile();
    profile.skills.push({ ...profile.skills[0] });
    expect(errorOf(profile).issues).toEqual([
      { path: 'skills.2.name', message: 'Skill repetida: "Cypress".' },
    ]);
  });

  it('aceita a tradução de idiomas e skills', () => {
    const profile = makeProfile();
    Object.assign(profile.languages[0], {
      nameEn: 'Portuguese',
      levelEn: 'Native',
    });
    Object.assign(profile.skills[0], { nameEn: 'Cypress tests' });
    expect(validateProfile(profile)).toEqual(profile);
  });

  it('rejeita tradução vazia de idiomas e skills', () => {
    const profile = makeProfile();
    Object.assign(profile.skills[0], { nameEn: '' });
    Object.assign(profile.languages[0], { nameEn: '', levelEn: '' });
    expect(pathsOf(profile)).toEqual([
      'skills.0.nameEn',
      'languages.0.nameEn',
      'languages.0.levelEn',
    ]);
  });

  it('rejeita end antes de start', () => {
    const profile = makeProfile();
    profile.experiences[1].end = '2022-02';
    profile.education[0].end = '2020-12';
    expect(errorOf(profile).issues).toEqual([
      {
        path: 'experiences.1.end',
        message: 'A data final não pode ser anterior à inicial.',
      },
      {
        path: 'education.0.end',
        message: 'A data final não pode ser anterior à inicial.',
      },
    ]);
  });

  it('aceita end igual a start', () => {
    const profile = makeProfile();
    profile.experiences[1].end = profile.experiences[1].start;
    expect(() => validateProfile(profile)).not.toThrow();
  });

  it('aceita end null (emprego atual)', () => {
    const profile = makeProfile();
    profile.experiences[1].end = null;
    expect(validateProfile(profile).experiences[1].end).toBeNull();
  });
});

describe('examples/profile.example.yaml', () => {
  const example = new URL(
    '../../examples/profile.example.yaml',
    import.meta.url,
  );
  const load = () => ProfileSchema.parse(parse(readFileSync(example, 'utf8')));

  const selectedBullets = (variantId: string) => {
    const profile = load();
    const bullets = [...profile.experiences, ...profile.projects].flatMap(
      (item) => item.bullets,
    );
    const variant = profile.variants.find((v) => v.id === variantId);
    return (variant?.bulletIds ?? []).map((id) =>
      bullets.find((bullet) => bullet.id === id)!,
    );
  };

  it('aceita o perfil de exemplo', () => {
    expect(load().variants.map((v) => [v.id, v.lang])).toEqual([
      ['qa-pt', 'pt'],
      ['front-en', 'en'],
    ]);
  });

  it('traduz os idiomas e as skills com nome em português', () => {
    const { languages, skills } = load();
    expect(languages.map((l) => [l.nameEn, l.levelEn])).toEqual([
      ['Portuguese', 'Native'],
      ['English', 'Intermediate'],
    ]);
    expect(
      skills.flatMap((s) => (s.nameEn ? [[s.name, s.nameEn]] : [])),
    ).toEqual([
      ['Testes manuais', 'Manual testing'],
      ['Acessibilidade', 'Accessibility'],
    ]);
  });

  it('sobrevive à ida e volta em YAML', () => {
    expect(parseProfileYaml(stringifyProfileYaml(load()))).toEqual(load());
  });

  it('tem textEn em todos os bullets da variante em inglês', () => {
    const bullets = selectedBullets('front-en');
    expect(bullets.length).toBeGreaterThan(0);
    expect(bullets.filter((bullet) => !bullet.textEn)).toEqual([]);
  });

  it('tem um bullet com & e < na variante qa-pt', () => {
    const texts = selectedBullets('qa-pt').map((bullet) => bullet.text);
    expect(texts.some((t) => t.includes('&') && t.includes('<'))).toBe(true);
  });
});
