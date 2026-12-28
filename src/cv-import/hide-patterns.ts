export const PLACEHOLDER = /\[([A-Z]+)_(\d+)\]/g;

// Every pattern runs over whole files, so none may backtrack without bound:
// repetitions are bounded or split by a literal, and a lookbehind keeps a
// match from starting in the middle of a run.

/** A space that is not a line break. */
const GAP = '[^\\S\\n]';

export const EMAIL =
  /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;

// `http(s)://…`, `www.…` or `domain.tld/path`.
export const LINK =
  /(?<![\p{L}\p{N}@._-])(?:https?:\/\/[^\s|·<>,;()]+|www\.[^\s|·<>,;()]+|(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}\/[^\s|·<>,;()]*)/giu;

// Technology names that look like a domain before a slash.
export const NOT_A_DOMAIN =
  /^(?:[\p{L}\p{N}-]+\.(?:js|ts)|(?:asp|vb|ado)\.net|socket\.io)$/iu;

// A site with no path, only looked for in the header. Lower case, so that
// "ASP.NET" stays.
export const BARE_DOMAIN =
  /(?<![\p{L}\p{N}@._/-])(?:[a-z0-9-]+\.)+(?:com|br|dev|me|net|org|site|online|xyz|tech|design|github\.io|vercel\.app|netlify\.app)(?![\p{L}\p{N}/-]|\.[\p{L}\p{N}])/gu;

export const DOCUMENTS = [
  // CPF, formatted or after its label.
  /(?<![\p{N}.])\d{3}\.\d{3}\.\d{3}-\d{2}(?!\p{N})/dgu,
  /(?<![\p{L}\p{N}])CPF[^\d\n]{0,15}(\d{3}[. ]?\d{3}[. ]?\d{3}[-. ]?\d{2})(?!\p{N})/dgiu,
  // A CEP without its hyphen, also only after the label.
  /(?<![\p{L}\p{N}])CEP[^\d\n]{0,15}(\d{2}\.?\d{3}-?\d{3})(?!\p{N})/dgiu,
  // RG has no format of its own: only the label tells.
  /(?<![\p{L}\p{N}])RG(?!\p{L})[^\d\n]{0,15}(\d[\d.-]{3,12}[\dX])(?![\p{L}\p{N}])/dgiu,
];

export const CEP = /(?<![\p{N}.-])(?:\d{5}|\d{2}\.\d{3})-\d{3}(?![\p{N}-])/gu;

// Hyphens and dashes, typographic ones included.
const HYPHENS = '\\-‐‑‒–';
// Between groups of digits: spaces, or one punctuation mark.
const TIGHT = `(?:${GAP}{1,3}|[.${HYPHENS}])`;
// The same, with the mark spaced out or not.
const SPACED = `(?:${GAP}{0,3}[.${HYPHENS}]${GAP}{0,3}|${GAP}{1,3})`;
const YEAR = '(?:19|20)\\d\\d';
// A Brazilian number with its area code, or a mobile without it.
const BRAZILIAN_PHONE =
  // Sure to be a phone, with the country or parentheses.
  `(?:(?:\\+?55${SPACED}?)?\\(0?[1-9]{2}\\)${SPACED}?|\\+55${SPACED}?[1-9]{2}${SPACED}?)` +
  `(?:9${SPACED}?)?\\d{4}${SPACED}?\\d{4}` +
  // A bare area code: only a mobile may space its hyphen out, and two years in
  // a row are not a number.
  `|(?:55${TIGHT})?0?[1-9]{2}${TIGHT}?` +
  `(?!${YEAR}[\\s.${HYPHENS}]{0,7}${YEAR})` +
  `(?:9${TIGHT}?\\d{4}${SPACED}?\\d{4}|\\d{4}${TIGHT}?\\d{4})` +
  `|9\\d{4}${GAP}{0,3}[${HYPHENS}]${GAP}{0,3}\\d{4}`;
// Any other country, told apart by the `+`; the digits are counted later.
const FOREIGN_PHONE = `\\+\\d{1,3}(?:${TIGHT}?\\(?\\d{1,5}\\)?){2,5}`;
export const PHONE = new RegExp(
  `(?<![\\p{L}\\p{N}]|\\d[.,/-])(?:${BRAZILIAN_PHONE}|${FOREIGN_PHONE})(?![\\p{N}]|[.,]\\d)`,
  'gu',
);
export const MIN_FOREIGN_DIGITS = 10;

// Capitalized, so that "na rua" in a sentence stays.
export const ADDRESS =
  /(?<![\p{L}\p{N}])(?:(?:Rua|RUA|Avenida|AVENIDA|Travessa|TRAVESSA|Alameda|ALAMEDA|Av|AV) |(?:R|Av|AV)\. ?)[^\n|·•]+/gu;

const UF =
  'AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO';
const CITY_WORD = "\\p{Lu}[\\p{L}'’]{0,30}";
// `City, UF`, `City - UF` or `City/UF`.
export const LOCATION = new RegExp(
  `(?<![\\p{L}\\p{N}])${CITY_WORD}(?:[ -](?:(?:da|de|do|das|dos) )?${CITY_WORD}){0,5}` +
    `${GAP}?[,/–-]${GAP}?(?:${UF})(?![\\p{L}\\p{N}])`,
  'gu',
);

export const HEADER_LINES = 8;
export const NAME_WORD = /^\p{L}[\p{L}\p{M}'’.-]*$/u;
// Words as `fold` writes them. A section title starts with one of these.
export const HEADING_STARTS = new Set(
  (
    'curriculo curriculum resume cv dados contato contatos contact ' +
    'informacoes information sobre about resumo summary perfil profile ' +
    'objetivo objective experiencia experiencias experience formacao ' +
    'educacao education habilidades skills competencias projetos projects ' +
    'idiomas languages certificacoes certifications cursos courses ' +
    'historico personal professional work rg cpf cep endereco address ' +
    'telefone fone phone celular'
  ).split(' '),
);
// And a headline, maybe after the name on its line, holds one of these.
export const JOB_WORDS = new Set(
  (
    'desenvolvedor desenvolvedora developer programador programadora ' +
    'engenheiro engenheira engineer analista analyst designer arquiteto ' +
    'arquiteta architect cientista scientist consultor consultora ' +
    'consultant especialista specialist gerente manager coordenador ' +
    'coordenadora estagiario estagiaria intern estudante student ' +
    'front-end back-end full-stack fullstack software full senior pleno web ' +
    'mobile tech product'
  ).split(' '),
);
// A label left before a contact on the name's line.
export const CONTACT_LABEL =
  /\s*(?<!\p{L})(?:e-?mail|telefone|tel|celular|whatsapp|linkedin|github|portf[oó]lio)\.?:?$/iu;
export const NAME_CONNECTORS = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

export const LINK_LABELS = [
  ['linkedin.com', 'LinkedIn'],
  ['github.com', 'GitHub'],
  ['behance.net', 'Behance'],
] as const;
