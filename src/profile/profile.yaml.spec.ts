import { ApiError } from '../common/api-error.js';
import { makeProfile } from '../../test/fixtures/profile.js';
import { parseProfileYaml, stringifyProfileYaml } from './profile.yaml.js';

function errorOf(text: string): ApiError {
  try {
    parseProfileYaml(text);
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }
  throw new Error('expected parseProfileYaml to throw');
}

describe('profile YAML', () => {
  it('ida e volta preserva o perfil', () => {
    const profile = makeProfile();
    expect(parseProfileYaml(stringifyProfileYaml(profile))).toEqual(profile);
  });

  it('YAML inválido gera YAML_PARSE_ERROR com a linha', () => {
    const error = errorOf('identity:\n  name: Ana\n  location: "Recife\n');
    expect(error.getStatus()).toBe(400);
    expect(error.code).toBe('YAML_PARSE_ERROR');
    expect(error.issues).toEqual([
      { path: 'linha 4', message: 'Erro de sintaxe na coluna 1.' },
    ]);
  });

  it('alias inexistente gera YAML_PARSE_ERROR sem issues', () => {
    const error = errorOf('a: *x');
    expect(error.getStatus()).toBe(400);
    expect(error.code).toBe('YAML_PARSE_ERROR');
    expect(error.issues).toBeUndefined();
  });

  it('documento vazio gera VALIDATION_ERROR', () => {
    const error = errorOf('');
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.issues?.map((i) => i.path)).toEqual(['(raiz)']);
  });

  it('schema inválido gera VALIDATION_ERROR com os paths', () => {
    const profile = makeProfile();
    profile.identity.email = 'ana';
    profile.experiences[0].start = '2024-13';
    const error = errorOf(stringifyProfileYaml(profile));
    expect(error.getStatus()).toBe(400);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.issues?.map((i) => i.path)).toEqual([
      'identity.email',
      'experiences.0.start',
    ]);
  });
});
