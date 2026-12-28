import { appearsIn, monthsIn } from './source.js';

describe('appearsIn', () => {
  it.each([
    ['ignores case and spaces', 'Testei o App', 'TESTEI   O APP.'],
    ['joins broken lines', 'Testei o aplicativo', 'Testei o\naplicativo'],
    ['joins a word split at a hyphen', 'Desenvolvi', 'Desen-\nvolvi telas'],
    ['joins a soft hyphen', 'Desenvolvi', 'Desen\u00advolvi telas'],
    ['takes a hyphen turned into a space', 'front-end', 'Dev front end'],
    ['takes a space around a hyphen', 'front-end', 'front- end'],
    ['takes any kind of dash', 'QA - Web', 'QA – Web'],
    ['reads ligatures', 'fluxo final', 'ﬂuxo ﬁnal'],
    ['finds a text before punctuation', 'Criei telas', 'Criei telas, testes.'],
  ])('%s', (_, text, source) => {
    expect(appearsIn(text, source)).toBe(true);
  });

  it.each([
    ['another word', 'Criei relatórios', 'Criei telas'],
    ['part of a longer word', 'Java', 'JavaScript e TypeScript'],
    ['the end of a word', 'Script', 'JavaScript'],
    ['words in another order', 'telas Criei', 'Criei telas'],
    ['other accents', 'Analise', 'Análise'],
    ['a number cut short', 'reduzi 1', 'reduzi 15%'],
    ['nothing at all', '', 'Criei telas'],
  ])('refuses %s', (_, text, source) => {
    expect(appearsIn(text, source)).toBe(false);
  });
});

describe('monthsIn', () => {
  it.each([
    'mar. de 2024',
    'mar/2024',
    'março de 2024',
    'MARÇO 2024',
    'March 2024',
    'March, 2024',
    'Mar 2024',
    '03/2024',
    '3/2024',
    '15/03/2024',
    'março de\n2024',
  ])('reads %j', (text) => {
    expect([...monthsIn(`Acme (${text} - atual)`)]).toEqual(['2024-03']);
  });

  it('reads every month in Portuguese and in English', () => {
    const lists = [
      'jan fev mar abr mai jun jul ago set out nov dez',
      'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec',
      'janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro',
      'January February March April May June July August September October November December',
    ];
    const year = Array.from(
      { length: 12 },
      (_, i) => `2023-${String(i + 1).padStart(2, '0')}`,
    );
    for (const list of lists) {
      const text = list
        .split(' ')
        .map((month) => `${month} 2023`)
        .join('; ');
      expect([...monthsIn(text)]).toEqual(year);
    }
  });

  it('finds no month where there is none', () => {
    expect([...monthsIn('2022 - 2024, 13/2024, margem 2024')]).toEqual([]);
  });
});
