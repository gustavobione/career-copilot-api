import { z } from 'zod';
import { LANGUAGES } from '../profile/languages.js';
import { cleanStrings, removeCurriculoTags } from './clean-text.js';
import { FoundIdentitySchema, HiddenSchema } from './hide.js';

const MAX_TEXT = 60_000;
const MAX_FILE_NAME = 200;

/** Whether nothing is left once cleaned. */
const isBlank = (text: string) => cleanStrings(text).trim() === '';

/** A CV the owner confirmed: what `/cv-import/pdf` answered, and its file. */
export const CvImportSchema = z.strictObject({
  fileName: z
    .string()
    .max(MAX_FILE_NAME, 'O nome do arquivo passa de 200 caracteres.')
    .refine((name) => !isBlank(name), 'O nome do arquivo está vazio.'),
  lang: z.enum(LANGUAGES),
  text: z
    .string()
    .max(MAX_TEXT, 'O texto do CV passa de 60 mil caracteres.')
    .refine(
      (text) => !isBlank(removeCurriculoTags(cleanStrings(text))),
      'O texto do CV está vazio.',
    ),
  hidden: z.array(
    z.strictObject({
      ...HiddenSchema.shape,
      placeholder: z
        .string()
        .regex(/^\[[A-Z]+_\d+\]$/, 'A marca deve ter o formato [NOME_1].'),
      value: z
        .string()
        .refine((value) => !isBlank(value), 'O valor está vazio.'),
    }),
  ),
  identity: z.strictObject({
    ...FoundIdentitySchema.shape,
    links: z.array(
      z.strictObject(FoundIdentitySchema.shape.links.element.shape),
    ),
  }),
});

export type CvImport = z.infer<typeof CvImportSchema>;
