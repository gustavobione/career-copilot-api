import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { ApiError } from '../common/api-error.js';
import { makeProfile } from '../../test/fixtures/profile.js';
import {
  type Profile,
  ProfileSchema,
  validateProfile,
} from './profile.schema.js';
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
        message: 'Id de item repetido: "acme-2".',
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
        message: 'Item inexistente: "sumiu".',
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
        message: 'Item repetido na versão de CV: "acme-1".',
      },
    ]);
  });

  it('rejeita skill repetida na variante', () => {
    const profile = makeProfile();
    profile.variants[0].skillNames.push('Cypress');
    expect(errorOf(profile).issues).toEqual([
      {
        path: 'variants.0.skillNames.1',
        message: 'Skill repetida na versão de CV: "Cypress".',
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

  /** The fixture with every translatable field translated to English. */
  const translated = () => {
    const profile = makeProfile();
    const [experience] = profile.experiences;
    experience.translations = {
      en: { role: 'QA Analyst', context: 'Scheduling platform.' },
    };
    experience.bullets[0].translations = { en: { text: 'Tested the API.' } };
    profile.projects[0].translations = { en: { description: 'Planner.' } };
    profile.skills[0].translations = { en: { name: 'Cypress testing' } };
    profile.education[0].translations = { en: { course: 'Systems.' } };
    profile.languages[0].translations = {
      en: { name: 'Portuguese', level: 'Native' },
    };
    return profile;
  };

  it('aceita a tradução de todos os campos traduzíveis', () => {
    expect(validateProfile(translated())).toEqual(translated());
  });

  it('aceita variante em qualquer idioma suportado', () => {
    for (const lang of ['pt-BR', 'en'] as const) {
      const profile = makeProfile();
      profile.variants[0].lang = lang;
      expect(validateProfile(profile).variants[0].lang).toBe(lang);
    }
  });

  it.each(['eng', 'pt', 'xx'])(
    'rejeita variante em idioma não suportado: %s',
    (lang) => {
      const profile = makeProfile();
      Object.assign(profile.variants[0], { lang });
      expect(errorOf(profile).code).toBe('VALIDATION_ERROR');
      expect(pathsOf(profile)).toEqual(['variants.0.lang']);
    },
  );

  it.each([
    ['idioma desconhecido', 'eng'],
    ['o idioma base', 'pt-BR'],
  ])('rejeita %s em translations', (_, lang) => {
    const profile = makeProfile();
    Object.assign(profile.experiences[0].bullets[0], {
      translations: { [lang]: { text: 'Tested.' } },
    });
    const error = errorOf(profile);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.issues).toEqual([
      {
        path: 'experiences.0.bullets.0.translations',
        message: `Chave inválida: "${lang}"`,
      },
    ]);
  });

  it('rejeita campo desconhecido dentro da tradução', () => {
    const profile = makeProfile();
    Object.assign(profile.experiences[0], {
      translations: { en: { company: 'Acme' } },
    });
    expect(errorOf(profile).issues).toEqual([
      {
        path: 'experiences.0.translations.en',
        message: 'Chave inválida: "company"',
      },
    ]);
  });

  it('rejeita tradução vazia', () => {
    const profile = translated();
    profile.skills[0].translations = { en: { name: '' } };
    profile.languages[0].translations = { en: { name: '', level: '' } };
    expect(pathsOf(profile)).toEqual([
      'skills.0.translations.en.name',
      'languages.0.translations.en.name',
      'languages.0.translations.en.level',
    ]);
  });

  it('rejeita texto vazio nos campos em português', () => {
    const profile = makeProfile();
    profile.experiences[0].company = '';
    profile.projects[0].description = '';
    expect(pathsOf(profile)).toEqual([
      'experiences.0.company',
      'projects.0.description',
    ]);
  });

  it('rejeita texto vazio nos opcionais e nos itens de lista', () => {
    const profile = makeProfile();
    profile.identity.phone = '';
    profile.identity.links = [{ label: '', url: 'https://example.com' }];
    profile.targets.roles = [''];
    profile.targets.cities = [''];
    profile.experiences[0].context = '';
    profile.skills[0].aliases = [''];
    expect(pathsOf(profile)).toEqual([
      'identity.phone',
      'identity.links.0.label',
      'targets.roles.0',
      'targets.cities.0',
      'experiences.0.context',
      'skills.0.aliases.0',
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

  it.each(['CONCLUIDO', 'TRANCADO'] as const)(
    'rejeita curso %s sem data final',
    (status) => {
      const profile = makeProfile();
      Object.assign(profile.education[0], { status, end: null });
      expect(errorOf(profile).code).toBe('VALIDATION_ERROR');
      expect(errorOf(profile).issues).toEqual([
        {
          path: 'education.0.end',
          message:
            'A data final é obrigatória quando o curso não está em andamento.',
        },
      ]);
    },
  );

  it.each([null, '2027-12'])(
    'aceita curso EM_ANDAMENTO com data final %s',
    (end) => {
      const profile = makeProfile();
      Object.assign(profile.education[0], { status: 'EM_ANDAMENTO', end });
      expect(validateProfile(profile).education[0].end).toBe(end);
    },
  );

  const urlFields = {
    'identity.links.0.url': (profile: Profile, url: string) => {
      profile.identity.links = [{ label: 'Site', url }];
    },
    'projects.0.url': (profile: Profile, url: string) => {
      profile.projects[0].url = url;
    },
    'variants.0.sourceDocUrl': (profile: Profile, url: string) => {
      profile.variants[0].sourceDocUrl = url;
    },
  };

  describe.each(Object.entries(urlFields))('%s', (path, setUrl) => {
    it.each([
      'javascript:alert(1)',
      'mailto:ana@example.com',
      'ftp://example.com',
    ])('rejeita %s', (url) => {
      const profile = makeProfile();
      setUrl(profile, url);
      expect(errorOf(profile).code).toBe('VALIDATION_ERROR');
      expect(pathsOf(profile)).toEqual([path]);
    });

    it.each(['http://example.com/a', 'https://example.com/a'])(
      'aceita %s',
      (url) => {
        const profile = makeProfile();
        setUrl(profile, url);
        expect(() => validateProfile(profile)).not.toThrow();
      },
    );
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
      ['qa-pt', 'pt-BR'],
      ['front-en', 'en'],
    ]);
  });

  it('traduz os idiomas e as skills com nome em português', () => {
    const { languages, skills } = load();
    expect(languages.map((language) => language.translations?.en)).toEqual([
      { name: 'Portuguese', level: 'Native' },
      { name: 'English', level: 'Intermediate' },
    ]);
    expect(
      skills.flatMap(({ name, translations }) =>
        translations?.en ? [[name, translations.en.name]] : [],
      ),
    ).toEqual([
      ['Testes manuais', 'Manual testing'],
      ['Acessibilidade', 'Accessibility'],
    ]);
  });

  it('sobrevive à ida e volta em YAML', () => {
    expect(parseProfileYaml(stringifyProfileYaml(load()))).toEqual(load());
  });

  it('tem tradução de todos os bullets da variante em inglês', () => {
    const bullets = selectedBullets('front-en');
    expect(bullets.length).toBeGreaterThan(0);
    expect(bullets.filter((bullet) => !bullet.translations?.en?.text)).toEqual(
      [],
    );
  });

  it('tem um bullet com & e < na variante qa-pt', () => {
    const texts = selectedBullets('qa-pt').map((bullet) => bullet.text);
    expect(texts.some((t) => t.includes('&') && t.includes('<'))).toBe(true);
  });
});
