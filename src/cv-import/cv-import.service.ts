import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { LANGUAGES } from '../profile/languages.js';
import { detectLanguage } from './detect-language.js';
import { FoundIdentitySchema, HiddenSchema, hidePersonalData } from './hide.js';
import { readPdfText } from './pdf-text.js';

/** A CV as it may leave the PC, and what was taken out of it. */
export const CvTextSchema = z.object({
  lang: z.enum(LANGUAGES),
  text: z.string(),
  hidden: z.array(HiddenSchema),
  identity: FoundIdentitySchema,
});

export type CvText = z.infer<typeof CvTextSchema>;

@Injectable()
export class CvImportService {
  async read(pdf: Uint8Array): Promise<CvText> {
    const text = await readPdfText(pdf);
    return { lang: detectLanguage(text), ...hidePersonalData(text) };
  }
}
