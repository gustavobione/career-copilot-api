import { parse, stringify, YAMLParseError } from 'yaml';
import { ApiError } from '../common/api-error.js';
import { type Profile, validateProfile } from './profile.schema.js';

export function parseProfileYaml(text: string): Profile {
  return validateProfile(parseYaml(text));
}

export function stringifyProfileYaml(profile: Profile): string {
  return stringify(profile);
}

function parseYaml(text: string): unknown {
  try {
    return parse(text);
  } catch (error) {
    // Besides YAMLParseError, `yaml` throws plain errors with no position
    // (e.g. ReferenceError for an unresolved alias).
    const position =
      error instanceof YAMLParseError ? error.linePos?.[0] : undefined;
    throw new ApiError(
      400,
      'YAML_PARSE_ERROR',
      'Não foi possível ler o YAML. Verifique a sintaxe.',
      position && [
        {
          path: `linha ${position.line}`,
          message: `Erro de sintaxe na coluna ${position.col}.`,
        },
      ],
    );
  }
}
