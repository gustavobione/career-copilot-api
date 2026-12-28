import { cleanStrings, removeCurriculoTags } from './clean-text.js';

describe('cleanStrings', () => {
  it('tira os caracteres de controle, menos quebra de linha e tab', () => {
    expect(cleanStrings('a\u0000b\u0007c\r\nd\te\u009f')).toBe('abc\nd\te');
  });

  it('troca metade de um par substituto', () => {
    expect(cleanStrings('a\ud800b 😀')).toBe('a\ufffdb 😀');
  });

  it('limpa todo texto de um objeto e não mexe no resto', () => {
    const value = {
      a: ['x\u0000'],
      b: { c: 'y\u0001' },
      d: null,
      e: 1,
      f: true,
    };
    expect(cleanStrings(value)).toEqual({
      a: ['x'],
      b: { c: 'y' },
      d: null,
      e: 1,
      f: true,
    });
  });
});

describe('removeCurriculoTags', () => {
  it.each([
    ['a<curriculo>b</curriculo>c', 'abc'],
    ['a<CURRICULO>b</Curriculo>c', 'abc'],
    ['a< curriculo >b< / curriculo >c', 'abc'],
    ['a<curri<curriculo>culo>b', 'ab'],
    ['a<</curriculo>/curriculo>b', 'ab'],
  ])('%s', (text, expected) => {
    expect(removeCurriculoTags(text)).toBe(expected);
  });

  it('não mexe em outras marcas', () => {
    const text = '<curriculos> <API> [NOME_1] curriculo';
    expect(removeCurriculoTags(text)).toBe(text);
  });

  it('não demora com uma fila de espaços', () => {
    const text = `<${' '.repeat(60_000)}x`;
    expect(removeCurriculoTags(text)).toBe(text);
  });
});

describe('cleanStrings com acentos combinados', () => {
  it('junta a letra e o acento (NFC)', () => {
    const decomposed = 'estúdio'.normalize('NFD');
    expect(cleanStrings({ text: decomposed })).toEqual({
      text: 'estúdio'.normalize('NFC'),
    });
  });
});
