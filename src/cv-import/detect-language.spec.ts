import { detectLanguage } from './detect-language.js';

describe('detectLanguage', () => {
  it.each([
    [
      'pt-BR',
      'Resumo\nAnalista de QA com foco em automação.\nExperiência\nTestei telas e documentei casos para o time.\nFormação\nSistemas de Informação',
    ],
    [
      'en',
      'Summary\nQA analyst focused on test automation.\nExperience\nTested screens and documented cases for the team.\nEducation\nInformation Systems',
    ],
  ])('reconhece %s', (lang, text) => {
    expect(detectLanguage(text)).toBe(lang);
  });

  it('sem pistas, fica no idioma do perfil', () => {
    expect(detectLanguage('React, TypeScript, Cypress')).toBe('pt-BR');
  });
});
