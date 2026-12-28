import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { ApiError } from '../common/api-error.js';
import { LANGUAGES } from '../profile/languages.js';
import type { Profile } from '../profile/profile.schema.js';
import { ProfileService } from '../profile/profile.service.js';
import { PdfService } from './pdf.service.js';
import { renderResumeHtml } from './resume-html.js';

export const VariantSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  lang: z.enum(LANGUAGES),
});

export type VariantSummary = z.infer<typeof VariantSummarySchema>;

@Injectable()
export class ResumeService {
  constructor(
    private readonly profiles: ProfileService,
    private readonly pdfs: PdfService,
  ) {}

  async listVariants(): Promise<VariantSummary[]> {
    let profile: Profile;
    try {
      profile = await this.profiles.get();
    } catch (error) {
      // No profile yet means no variants; anything else is still an error.
      if (error instanceof ApiError && error.code === 'NOT_FOUND') return [];
      throw error;
    }
    return profile.variants.map(({ id, name, lang }) => ({ id, name, lang }));
  }

  async renderHtml(variantId: string): Promise<string> {
    return renderResumeHtml(await this.profiles.get(), variantId);
  }

  async renderPdf(variantId: string): Promise<Buffer> {
    return this.pdfs.render(await this.renderHtml(variantId));
  }
}
