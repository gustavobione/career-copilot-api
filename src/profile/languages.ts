/** The language of the profile's own fields (`text`, `role`, ...). */
export const BASE_LANGUAGE = 'pt-BR';

/** Supported languages, as BCP 47 tags. Add a code here to support another. */
export const LANGUAGES = [BASE_LANGUAGE, 'en'] as const;

export type Language = (typeof LANGUAGES)[number];

/** Languages that need a `translations` entry. */
export type TranslationLanguage = Exclude<Language, typeof BASE_LANGUAGE>;

export const TRANSLATION_LANGUAGES = LANGUAGES.filter(
  (language): language is TranslationLanguage => language !== BASE_LANGUAGE,
);
