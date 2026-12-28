import {
  hideAgain,
  hidePersonalData,
  restore,
  withIdentities,
  withTerms,
} from './hide.js';

const CV = `Ana Exemplo
Recife - PE | (81) 90000-0000 | ana@example.com
linkedin.com/in/ana-exemplo · github.com/anaexemplo

Resumo
ANA EXEMPLO é analista de QA. Ana testa apps com Next.js.
Experiência
2022 - 2024 | Acme Fictícia
Reduzi 30% do tempo em 1500 2000 3000 testes; R$ 1.200.000 e 10.000 usuários.`;

/** Every sample also checks that the text shown is the one that would be sent. */
const hide = (text: string) => {
  const result = hidePersonalData(text);
  expect(hideAgain(result.text, result.hidden)).toEqual({
    text: result.text,
    hidden: result.hidden,
  });
  return result;
};
/** A header line under a fictional name, so the name rule has its target. */
const withHeader = (line: string) => `Ana Exemplo\n${line}`;

describe('hidePersonalData', () => {
  it('tira nome, local, telefone, e-mail e links, e devolve tudo', () => {
    const { text, hidden, identity } = hide(CV);

    expect(text).not.toMatch(/\bana\b|exemplo|recife|90000|@|linkedin/i);
    expect(text).toContain('Next.js');
    expect(text).toContain('2022 - 2024');
    expect(text).toContain('30% do tempo em 1500 2000 3000 testes');
    expect(text).toContain('R$ 1.200.000 e 10.000 usuários');
    expect(restore(text, hidden)).toBe(CV);
    expect(identity).toEqual({
      name: 'Ana Exemplo',
      location: 'Recife - PE',
      email: 'ana@example.com',
      phone: '(81) 90000-0000',
      links: [
        { label: 'LinkedIn', url: 'https://linkedin.com/in/ana-exemplo' },
        { label: 'GitHub', url: 'https://github.com/anaexemplo' },
      ],
    });
  });

  it('dá uma marca a cada grafia, numerada na ordem do texto', () => {
    const { text, hidden } = hide(CV);

    expect(text).toMatch(/^\[NOME_1\]\n\[LOCAL_1\] \| \[TELEFONE_1\]/);
    expect(text).toContain('[NOME_2] é analista de QA. [NOME_3] testa');
    expect(hidden.filter((item) => item.kind === 'NOME')).toEqual([
      { placeholder: '[NOME_1]', value: 'Ana Exemplo', kind: 'NOME' },
      { placeholder: '[NOME_2]', value: 'ANA EXEMPLO', kind: 'NOME' },
      { placeholder: '[NOME_3]', value: 'Ana', kind: 'NOME' },
    ]);
  });

  it('o mesmo valor recebe a mesma marca', () => {
    const { text } = hide('ana@example.com e de novo ana@example.com');
    expect(text).toBe('[EMAIL_1] e de novo [EMAIL_1]');
  });

  it.each([
    ['sem acento', 'João Exemplo', 'Joao assinou; EXEMPLO também.'],
    ['com acento decomposto', 'João Exemplo', 'Joa\u0303o assinou.'],
    [
      'junto num apelido',
      'Ana Maria Exemplo',
      'perfil @anaexemplo e AnaExemplo',
    ],
    ['separado por ponto', 'Ana Exemplo', 'usuário ana.exemplo no time'],
  ])('tira o nome %s', (_, name, line) => {
    const original = `${name}\n${line}`;
    const { text, hidden } = hide(original);

    expect(text.normalize('NFD').replace(/\p{M}/gu, '')).not.toMatch(
      /joao|\bana|exemplo/i,
    );
    expect(restore(text, hidden)).toBe(original);
  });

  it('tira só palavras inteiras e deixa as partes curtas e as ligações', () => {
    const { text } = hide(
      'Ana da Silva Sá\nAnalisei dados da Silvana; Sá-leitura e banana.',
    );
    expect(text).toBe(
      '[NOME_1]\nAnalisei dados da Silvana; Sá-leitura e banana.',
    );
  });

  it.each([
    'Currículo\nAna Exemplo',
    'Curriculum Vitae\nAna Exemplo',
    'São Paulo, SP\nAna Exemplo',
    'ana@example.com\nAna Exemplo | Desenvolvedora Front-end',
    'Ana Exemplo - Analista de QA',
    'Ana Exemplo (ela/dela)',
  ])('acha o nome no cabeçalho %j', (header) => {
    expect(hide(header).identity.name).toBe('Ana Exemplo');
  });

  it.each([
    'Ana Exemplo ana@example.com\nResumo\n- 1',
    'Ana Exemplo linkedin.com/in/x\nAnalista de QA\nReferências: Ana Exemplo',
    'Ana Exemplo E-mail: ana@example.com',
    'Ana Exemplo (81) 90000-0000',
    'Ana Exemplo Recife - PE | ana.exemplo@example.com',
    'Ana Exemplo Recife - PE\ngithub.com/anaexemplo',
    'Ana Exemplo Desenvolvedora Front-end',
    'Full Stack Developer\nAna Exemplo',
    'Dados Pessoais\nAna Exemplo',
    'Sobre mim\nAna Exemplo',
    'Desenvolvedora Front-end\nAna Exemplo',
    'Contato\nDados de contato\nAna Exemplo',
    'About Me\nAna Exemplo',
    'Work Experience\nAna Exemplo',
    'Qualidade de Software\nAna Exemplo\nana.exemplo@example.com',
    'Quality Assurance\nAna Exemplo\ngithub.com/anaexemplo',
  ])('acha o nome apesar do que está em volta: %j', (header) => {
    const { text, identity } = hide(header);
    expect(identity.name).toBe('Ana Exemplo');
    expect(text).not.toMatch(/\bAna\b|Exemplo/);
  });

  it('separa a cidade do nome na mesma linha', () => {
    const { identity } = hide('Ana Exemplo Recife - PE | ana.exemplo@x.com');
    expect(identity.location).toBe('Recife - PE');
  });

  it('não procura o nome depois da oitava linha', () => {
    const text = `${'- 1\n'.repeat(8)}Ana Exemplo`;
    expect(hide(text).identity.name).toBe('');
  });

  it.each([
    '(81) 90000-0000',
    '+55 81 90000-0000',
    '+55 (81) 9 0000-0000',
    '81 90000-0000',
    '81900000000',
    '+5581900000000',
    '(81) 3000-0000',
    '90000-0000',
    '+351 912 345 678',
    '+1 (415) 555-2671',
    '(81) 90000 - 0000',
    '90000 - 0000',
    '(81) 9 0000 - 0000',
    '81 90000 - 0000',
    '90000\u20110000',
    '90000\u20100000',
    '(81) 90000\u20110000',
    '(81)  90000-0000',
  ])('trata %s como telefone', (phone) => {
    const { text, identity } = hide(`Telefone: ${phone}.`);
    expect(text).toBe('Telefone: [TELEFONE_1].');
    expect(identity.phone).toBe(phone);
  });

  it.each([
    '2022 - 2024',
    '2019-2024',
    '01/2022 – 12/2024',
    'de 10.000 para 25.000 usuários',
    '+30% em 2024',
    '+1 000 000 downloads',
    'ISO 27001 e 9001',
    'R$ 1.250.000,00',
    'pedido 123456789012345',
    '2022 \u2010 2024',
    'turmas de 15 1500 - 2500 alunos',
    'faixa de 90000 - 95000 acessos',
  ])('não confunde %s com dado pessoal', (line) => {
    expect(hide(line).hidden).toEqual([]);
  });

  it.each([
    ['CPF: 000.000.000-00', 'CPF: [DOCUMENTO_1]'],
    ['CPF 00000000000', 'CPF [DOCUMENTO_1]'],
    ['000.000.000-00', '[DOCUMENTO_1]'],
    ['RG: 0.000.000 SDS', 'RG: [DOCUMENTO_1] SDS'],
    ['RG nº 00.000.000-X', 'RG nº [DOCUMENTO_1]'],
    ['CEP 50000-000', 'CEP [DOCUMENTO_1]'],
    ['CEP: 50.000-000', 'CEP: [DOCUMENTO_1]'],
    ['CEP 50000000', 'CEP [DOCUMENTO_1]'],
    ['CPF 000 000 000 00', 'CPF [DOCUMENTO_1]'],
  ])('documento em %s', (line, expected) => {
    expect(hide(line).text).toBe(expected);
  });

  it.each([
    'Rua das Flores, 100, Boa Vista',
    'R. das Flores, 100',
    'Av. Fictícia, 10 - apto 2',
    'Avenida Fictícia 10',
    'Travessa do Exemplo, s/n',
    'ALAMEDA DOS TESTES, 5',
    'Av Fictícia, 10',
    'Av.Fictícia, 10',
  ])('endereço %s vai até o separador', (address) => {
    const line = `${address} | disponível`;
    expect(hide(line).text).toBe('[ENDERECO_1] | disponível');
  });

  it('separa endereço, cidade, CEP e contatos na mesma linha', () => {
    const line =
      'Rua das Flores, 100 - Recife - PE, CEP 50000-000 - (81) 90000-0000';
    const { text, identity } = hide(withHeader(line));

    expect(text).toBe(
      '[NOME_1]\n[ENDERECO_1] - [LOCAL_1], CEP [DOCUMENTO_1] - [TELEFONE_1]',
    );
    expect(identity.location).toBe('Recife - PE');
  });

  it.each(['Recife, PE', 'Recife/PE', 'RECIFE - PE', 'São José dos Campos-SP'])(
    'local %s',
    (location) => {
      const { identity } = hide(withHeader(`${location} · Brasil`));
      expect(identity.location).toBe(location);
    },
  );

  it('tira o local do cabeçalho onde mais ele aparecer', () => {
    const original = `Ana Exemplo\nRecife - PE\n${'- 1\n'.repeat(8)}Acme, Recife - PE; recife - pe; RECIFE - PE`;
    const { text, hidden } = hide(original);

    expect(text).toMatch(/Acme, \[LOCAL_1\]; \[LOCAL_2\]; \[LOCAL_3\]$/);
    expect(restore(text, hidden)).toBe(original);
  });

  it('só tira o local do cabeçalho', () => {
    const text = `${'- 1\n'.repeat(8)}Acme Fictícia, Recife - PE`;
    expect(hide(text).text).toBe(text);
  });

  it.each([
    [
      'https://anaexemplo.dev/cv',
      'anaexemplo.dev',
      'https://anaexemplo.dev/cv',
    ],
    ['www.example.com', 'example.com', 'https://www.example.com'],
    ['behance.net/anaexemplo', 'Behance', 'https://behance.net/anaexemplo'],
    ['br.linkedin.com/in/ana', 'LinkedIn', 'https://br.linkedin.com/in/ana'],
    ['anaexemplo.dev', 'anaexemplo.dev', 'https://anaexemplo.dev'],
    [
      'anaexemplo.github.io',
      'anaexemplo.github.io',
      'https://anaexemplo.github.io',
    ],
    ['GITHUB.COM/ANAEXEMPLO', 'GitHub', 'https://GITHUB.COM/ANAEXEMPLO'],
  ])('link %s', (link, label, url) => {
    const { text, identity } = hide(withHeader(`(${link}).`));

    expect(text).toBe('[NOME_1]\n([LINK_1]).');
    expect(identity.links).toEqual([{ label, url }]);
  });

  it.each([
    'Next.js, Node.js e C#/.NET',
    'Next.js/React e Vue.js/Nuxt',
    'ASP.NET/C# e Socket.IO/WebSocket',
    'ASP.NET, CI/CD, e.g. 3.5/4',
  ])('não trata %s como link', (line) => {
    expect(hide(withHeader(line)).text).toBe(`[NOME_1]\n${line}`);
  });

  it('tira de novo, mais abaixo, o site que está no cabeçalho', () => {
    const text = `anaexemplo.dev\n${'- 1\n'.repeat(8)}Veja anaexemplo.dev`;
    expect(hide(text).text).toContain('Veja [LINK_1]');
  });

  it('tira um documento conhecido também onde ele está sem o rótulo', () => {
    expect(hide('RG 0.000.000\nnúmero 0.000.000').text).toBe(
      'RG [DOCUMENTO_1]\nnúmero [DOCUMENTO_1]',
    );
  });

  it('não confunde com as marcas uma que já estava no texto', () => {
    const original = 'Modelo [EMAIL_1] ana@example.com';
    const { text, hidden } = hide(original);

    expect(text).toBe('Modelo [EMAIL_1] [EMAIL_2]');
    expect(restore(text, hidden)).toBe(original);
  });

  it('não trava em textos longos e repetitivos', () => {
    const text = [
      'a'.repeat(200_000),
      'a.'.repeat(100_000),
      '1 '.repeat(100_000),
      '+1'.repeat(100_000),
      `RG${' '.repeat(100_000)}`,
      'Aa '.repeat(100_000),
      `http://${'.'.repeat(100_000)}a`,
      'site.com/ana '.repeat(20_000),
    ].join('\n');
    const start = performance.now();

    hidePersonalData(`${text}\n${text}`);

    expect(performance.now() - start).toBeLessThan(5_000);
  });
});

describe('hideAgain', () => {
  const first = hidePersonalData(CV);

  it('troca os conhecidos e oculta os novos sem renumerar', () => {
    const edited = `${first.text}
Ana, ana exemplo e ANAEXEMPLO; ana@example.com
outra@example.com, (81) 98888-7777, 000.000.000-00, Rua Nova, 1 | site.com/ana
Recife - PE, [EMAIL_1]`;

    const { text, hidden } = hideAgain(edited, first.hidden);

    expect(hidden.slice(0, first.hidden.length)).toEqual(first.hidden);
    expect(text).toContain('[NOME_3], [NOME_4] e [NOME_5]; [EMAIL_1]');
    expect(text).toContain(
      '[EMAIL_2], [TELEFONE_2], [DOCUMENTO_1], [ENDERECO_1] | [LINK_3]',
    );
    expect(text).toContain('[LOCAL_1], [EMAIL_1]');
    expect(restore(text, hidden)).toBe(restore(edited, first.hidden));
  });

  it.each([
    ['Recife - PE', 'recife - pe', '[LOCAL_2]'],
    ['Rua Fictícia, 1', 'RUA FICTICIA, 1', '[ENDERECO_2]'],
  ])('acha %s escrito como %s', (value, typed, placeholder) => {
    const known = hidePersonalData(value).hidden;
    const { text, hidden } = hideAgain(`em ${typed}.`, known);

    expect(text).toBe(`em ${placeholder}.`);
    expect(restore(text, hidden)).toBe(`em ${typed}.`);
  });

  it('não marca um pedaço de um valor conhecido dentro de outro maior', () => {
    const known = hidePersonalData('Rua Nova, 1').hidden;
    expect(hideAgain('sala Rua Nova, 10', known).text).toBe(
      'sala [ENDERECO_2]',
    );
  });
});

describe('restore', () => {
  const hidden = [
    { placeholder: '[LINK_1]', value: 'um.com', kind: 'LINK' as const },
    { placeholder: '[LINK_10]', value: 'dez.com', kind: 'LINK' as const },
  ];

  it('percorre objetos e listas e deixa marcas desconhecidas', () => {
    const value = {
      a: '[LINK_10] e [LINK_1]',
      b: ['[LINK_2]', 3, null, { c: '[LINK_1][LINK_1]' }],
    };

    expect(restore(value, hidden)).toEqual({
      a: 'dez.com e um.com',
      b: ['[LINK_2]', 3, null, { c: 'um.comum.com' }],
    });
  });
});

describe('withIdentities', () => {
  const empty = { name: '', location: '', email: '', phone: '', links: [] };
  const identity = {
    name: 'Ana Exemplo',
    location: 'Recife-PE',
    email: 'ana@example.com',
    phone: '(81) 90000-0000',
    links: [{ label: 'GitHub', url: 'https://github.com/anaexemplo' }],
  };
  const item = (placeholder: string, value: string) => ({
    placeholder,
    value,
    kind: placeholder.slice(1, placeholder.indexOf('_')) as 'NOME',
  });

  it('junta os valores da identidade, cada um com o seu tipo', () => {
    expect(withIdentities([], identity)).toEqual([
      item('[NOME_1]', 'Ana Exemplo'),
      item('[LOCAL_1]', 'Recife-PE'),
      item('[EMAIL_1]', 'ana@example.com'),
      item('[TELEFONE_1]', '(81) 90000-0000'),
      item('[LINK_1]', 'https://github.com/anaexemplo'),
      item('[LINK_2]', 'github.com/anaexemplo'),
    ]);
  });

  it('não repete o que já está na lista e segue a numeração', () => {
    const known = [
      item('[NOME_4]', 'Ana Exemplo'),
      item('[EMAIL_2]', 'outra@example.com'),
    ];

    const result = withIdentities(known, {
      ...empty,
      name: 'Bia Modelo',
      email: ' outra@example.com ',
    });

    expect(result).toEqual([...known, item('[NOME_5]', 'Bia Modelo')]);
    expect(known).toHaveLength(2);
  });

  it('o mesmo valor em outro tipo entra, e duas identidades não repetem', () => {
    const known = [item('[OUTRO_1]', 'Ana Exemplo')];
    const name = { ...empty, name: 'Ana Exemplo' };

    expect(withIdentities(known, name, name)).toEqual([
      ...known,
      item('[NOME_1]', 'Ana Exemplo'),
    ]);
  });

  it('ignora o que está vazio', () => {
    const blank = {
      ...empty,
      name: '  ',
      links: [{ label: 'Site', url: '' }],
    };
    expect(withIdentities([], blank)).toEqual([]);
  });

  it('esconde o site escrito sem o protocolo', () => {
    const hidden = withIdentities([], {
      ...empty,
      links: [{ label: 'Site', url: 'https://www.anaexemplo.dev/' }],
    });
    const body = `${'linha\n'.repeat(9)}Veja anaexemplo.dev hoje.`;

    expect(hideAgain(body, hidden).text).not.toContain('anaexemplo');
  });
});

describe('sites e e-mails já conhecidos', () => {
  const empty = { name: '', location: '', email: '', phone: '', links: [] };
  // Past the header, where a bare domain is not detected by itself.
  const body = (line: string) => `${'linha\n'.repeat(9)}${line}`;
  const link = (url: string) =>
    withIdentities([], { ...empty, links: [{ label: 'Site', url }] });

  it.each([
    'www.estudioaurora.dev',
    'WWW.EstudioAurora.dev/',
    'https://estudioaurora.dev',
    'http://www.estudioaurora.dev',
    'estudioaurora.dev/',
  ])('%s esconde o domínio puro no corpo', (url) => {
    const result = hideAgain(body('Veja estudioaurora.dev hoje.'), link(url));

    expect(result.text).not.toContain('estudioaurora');
  });

  it('ignora maiúsculas e devolve cada grafia como foi escrita', () => {
    const text = body(
      'Veja EstudioAurora.dev, estudioaurora.dev e ANA@Example.com.',
    );
    const known = withIdentities([], {
      ...empty,
      email: 'ana@example.com',
      links: [{ label: 'Site', url: 'https://estudioaurora.dev' }],
    });

    const result = hideAgain(text, known);

    expect(result.text).not.toMatch(/estudioaurora|example/i);
    expect(restore(result.text, result.hidden)).toBe(text);
    expect(hideAgain(result.text, result.hidden)).toEqual(result);
  });

  it('o link do cabeçalho some do corpo em qualquer caixa, e fica estável', () => {
    const text = `Ana Exemplo\nestudioaurora.dev\n${body('Fiz o EstudioAurora.DEV.')}`;

    const result = hide(text);

    expect(result.text).not.toMatch(/estudioaurora/i);
    expect(restore(result.text, result.hidden)).toBe(text);
  });
});

describe('termos que o dono mandou ocultar', () => {
  const other = (value: string, n = 1) => ({
    placeholder: `[OUTRO_${n}]`,
    value,
    kind: 'OUTRO' as const,
  });

  it.each([
    'Acme Secreta',
    'acme secreta',
    'ACME  SECRETA',
    'Acme\nSecreta',
    'Acme \n\t Secreta',
    'Ácme Secretá',
  ])('acha %j como foi escrito e devolve igual', (spelling) => {
    const text = `App da ${spelling}, em React.`;

    const result = hideAgain(text, [other('Acme Secreta')]);

    expect(result.text).toMatch(/^App da \[OUTRO_\d\], em React\.$/);
    expect(restore(result.text, result.hidden)).toBe(text);
    expect(hideAgain(result.text, result.hidden)).toEqual(result);
  });

  it('só como palavras inteiras', () => {
    const text = 'Acme Secretaria, MegaAcme Secreta e AcmeSecreta.';

    expect(hideAgain(text, [other('Acme Secreta')]).text).toBe(text);
  });

  it('um termo com símbolos também', () => {
    const { text } = hideAgain('Sou de C# (Sigma) há anos.', [
      other('c#  (sigma)'),
    ]);

    expect(text).toBe('Sou de [OUTRO_2] há anos.');
  });

  it('é linear num texto de 60 mil caracteres', () => {
    const text = `${'acme '.repeat(6_000)}${' '.repeat(15_000)}${'acme\n'.repeat(3_000)}`;
    const started = Date.now();

    const result = hideAgain(text, [other('acme acme Secreta')]);

    expect(result.text).toBe(text);
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it('withTerms junta cada termo como OUTRO, sem repetir', () => {
    const known = [other('Acme Secreta', 3)];

    expect(withTerms(known, ['Acme Secreta', 'Projeto Lua', '  '])).toEqual([
      ...known,
      other('Projeto Lua', 4),
    ]);
  });
});

describe('um termo com outro dado dentro ou em volta', () => {
  const item = (kind: 'NOME' | 'OUTRO', value: string, n = 1) => ({
    placeholder: `[${kind}_${n}]`,
    value,
    kind,
  });
  const owner = item('NOME', 'Ana Exemplo');

  /** Hides the terms and checks the round trip and that twice is the same. */
  const hideTerms = (text: string, ...terms: string[]) => {
    const known = [
      owner,
      ...terms.map((term, i) => item('OUTRO', term, i + 1)),
    ];
    const result = hideAgain(text, known);
    expect(restore(result.text, result.hidden)).toBe(restore(text, known));
    expect(hideAgain(result.text, result.hidden)).toEqual(result);
    /** The text with what each new placeholder stands for. */
    const shown = result.text.replace(/\[([A-Z]+)_\d+\]/g, (found, kind) => {
      const value = result.hidden.find((h) => h.placeholder === found)?.value;
      return value === undefined ? found : `{${kind}:${value}}`;
    });
    return { ...result, shown };
  };

  it.each([
    [
      'com um link dentro',
      'O Projeto acme.com/app saiu.',
      ['Projeto acme'],
      'O {OUTRO:Projeto acme.com/app} saiu.',
    ],
    [
      'com o sobrenome do dono',
      'Trabalhei no Grupo Exemplo.',
      ['Grupo Exemplo'],
      'Trabalhei no {OUTRO:Grupo Exemplo}.',
    ],
    [
      'em parte sobre o nome',
      'A Ana Exemplo Consultoria cresceu.',
      ['exemplo consultoria'],
      'A {OUTRO:Ana Exemplo Consultoria} cresceu.',
    ],
    [
      'dentro de um e-mail',
      'Escreva para ana@acme.com hoje.',
      ['acme'],
      'Escreva para {EMAIL:ana@acme.com} hoje.',
    ],
    ['dentro do nome', 'Sou Ana Exemplo.', ['Ana'], 'Sou {NOME:Ana Exemplo}.'],
    [
      'sobre outro termo',
      'Fiz o Acme Secreta Lua ontem.',
      ['Acme Secreta', 'Secreta Lua'],
      'Fiz o {OUTRO:Acme Secreta Lua} ontem.',
    ],
    [
      'entre dois dados',
      'Fale: ana@example.com e site.com/x.',
      ['com e site'],
      'Fale: {OUTRO:ana@example.com e site.com/x}.',
    ],
    [
      'em parte sobre um endereço',
      'Sede na Rua Nova, 1 | centro',
      ['na rua'],
      'Sede {OUTRO:na Rua Nova, 1} | centro',
    ],
    [
      'quebrado em linhas sobre um link',
      'Projeto\nacme.com',
      ['Projeto acme'],
      '{OUTRO:Projeto\nacme.com}',
    ],
    [
      'ao lado de marcas já escritas',
      'Projeto [NOME_1] Lua [LINK_1]Lua',
      ['Projeto', 'Lua'],
      '{OUTRO:Projeto} {NOME:Ana Exemplo} {OUTRO:Lua} [LINK_1]{OUTRO:Lua}',
    ],
    [
      'que só está no miolo de uma marca',
      'Modelo [NOME_1] e [EMAIL_9].',
      ['NOME', 'EMAIL_9'],
      'Modelo {NOME:Ana Exemplo} e [EMAIL_9].',
    ],
    [
      'que atravessaria uma marca',
      'Modelo [EMAIL_9] novo.',
      ['Modelo [EMAIL_9]'],
      'Modelo [EMAIL_9] novo.',
    ],
  ])('um termo %s', (_, text, terms, shown) => {
    expect(hideTerms(text, ...terms).shown).toBe(shown);
  });

  it('a ordem dos termos não muda o que sai', () => {
    const text = 'O Projeto acme.com do Grupo Exemplo Lua.';
    const terms = ['Projeto acme', 'Grupo Exemplo', 'Exemplo Lua', 'acme'];

    const forward = hideTerms(text, ...terms).shown;

    expect(hideTerms(text, ...[...terms].reverse()).shown).toBe(forward);
    expect(forward).toBe(
      'O {OUTRO:Projeto acme.com} do {OUTRO:Grupo Exemplo Lua}.',
    );
  });

  it('o que ficou dentro do termo continua conhecido', () => {
    const { hidden } = hideTerms('Projeto acme.com', 'Projeto acme');

    expect(hidden.map(({ value }) => value)).toEqual([
      'Ana Exemplo',
      'Projeto acme',
      'Projeto acme.com',
    ]);
  });

  it('é linear com 50 termos em 60 mil caracteres', () => {
    const terms = Array.from({ length: 49 }, (_, i) => `Projeto p${i}`);
    const line = 'Projeto p1.com e Projeto p2 Lua Lua de Grupo Exemplo.\n';
    const text = `${line.repeat(600)}${'lua '.repeat(7_000)}`;
    expect(text.length).toBeGreaterThan(60_000);
    const known = [...terms, 'lua lua'].map((term, i) =>
      item('OUTRO', term, i + 1),
    );
    const started = Date.now();

    const result = hideAgain(text, [owner, ...known]);

    expect(Date.now() - started).toBeLessThan(2_000);
    expect(result.text).not.toMatch(/Projeto|lua|Exemplo/i);
    expect(restore(result.text, result.hidden)).toBe(text);
  });
});

describe('hidePersonalData com os termos guardados', () => {
  const header = 'Ana Exemplo\nRecife - PE | acme.com/ana';

  /** Also checks that the text shown is the one that would be sent. */
  const hideWith = (text: string, ...terms: string[]) => {
    const result = hidePersonalData(text, terms);
    expect(restore(result.text, result.hidden)).toBe(text);
    expect(hideAgain(result.text, result.hidden)).toEqual({
      text: result.text,
      hidden: result.hidden,
    });
    return result;
  };

  it('lista só os termos achados, com a grafia do texto', () => {
    const text = `${header}\nFiz o ACME  Secretá.`;

    const result = hideWith(text, 'Projeto Lua', 'Acme Secreta');

    expect(result.text).toMatch(/Fiz o \[OUTRO_1\]\.$/);
    expect(result.hidden.filter(({ kind }) => kind === 'OUTRO')).toEqual([
      { placeholder: '[OUTRO_1]', value: 'ACME  Secretá', kind: 'OUTRO' },
    ]);
  });

  it('sem termo no texto, o resultado é o mesmo', () => {
    expect(hidePersonalData(CV, ['Projeto Lua'])).toEqual(hidePersonalData(CV));
  });

  it('o que o termo tomou continua escondido no resto e na identidade', () => {
    const body = 'linha\n'.repeat(9);
    const text = `${header}\n${body}Estive em Recife - PE e acme.com/ana.`;

    const result = hideWith(text, 'PE | acme');

    expect(result.text).toContain('[OUTRO_1]\n');
    expect(result.text).not.toMatch(/Recife|acme/);
    expect(result.identity).toEqual(hidePersonalData(text).identity);
    expect(result.identity.location).toBe('Recife - PE');
  });
});
