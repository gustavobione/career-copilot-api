import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { throwIfCanceled } from '../common/client-signal.js';
import { LlmService } from '../llm/llm.service.js';
import type {
  ProfileDraft,
  ProfileDraftView,
} from '../profile-draft/profile-draft.schema.js';
import { ProfileDraftService } from '../profile-draft/profile-draft.service.js';
import { LANGUAGES } from '../profile/languages.js';
import { cleanStrings, removeCurriculoTags } from './clean-text.js';
import type { CvImport } from './cv-import.schema.js';
import {
  type PairItem,
  pairInput,
  type Pairs,
  pairTranslationsTask,
  readCvTask,
} from './cv-read.js';
import { detectLanguage } from './detect-language.js';
import {
  FoundIdentitySchema,
  type Hidden,
  HiddenSchema,
  hideAgain,
  hidePersonalData,
  restore,
  withIdentities,
} from './hide.js';
import { mergeCv, pairItems, type ReadCv } from './merge.js';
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
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly llm: LlmService,
    private readonly drafts: ProfileDraftService,
  ) {}

  async read(pdf: Uint8Array): Promise<CvText> {
    const text = await readPdfText(pdf);
    return { lang: detectLanguage(text), ...hidePersonalData(text) };
  }

  /**
   * Adds one CV to the draft. One at a time from start to end, so that no
   * import saves over another.
   */
  import(cv: CvImport, signal: AbortSignal): Promise<ProfileDraftView> {
    const turn = this.queue.then(() => {
      throwIfCanceled(signal);
      return this.importNow(cleanStrings(cv), signal);
    });
    this.queue = turn.catch(() => undefined);
    return turn;
  }

  /** Nothing is written before the last step. */
  private async importNow(
    cv: CvImport,
    signal: AbortSignal,
  ): Promise<ProfileDraftView> {
    const { profile } = await this.drafts.read();
    // The text may have been edited: it is hidden again before it leaves.
    const { text, hidden } = hideAgain(
      removeCurriculoTags(cv.text),
      withIdentities(cv.hidden, cv.identity, profile.identity),
    );
    const answer = await this.llm.run(
      readCvTask,
      `<curriculo>\n${text}\n</curriculo>`,
      signal,
    );
    const read: ReadCv = {
      fileName: cv.fileName,
      lang: cv.lang,
      source: restore(text, hidden),
      identity: cv.identity,
      read: restore(cleanStrings(answer), hidden),
    };
    // Read again: the owner may have edited it while Claude was reading.
    const draft = await this.drafts.read();
    const pairs = await this.pair(draft, read, hidden, signal);
    throwIfCanceled(signal);
    return this.drafts.save(mergeCv(draft, read, pairs));
  }

  /** Asks Claude which of the new texts translate ones the draft has. */
  private async pair(
    draft: ProfileDraft,
    cv: ReadCv,
    hidden: Hidden[],
    signal: AbortSignal,
  ): Promise<Pairs> {
    const { source, target } = pairItems(draft, cv);
    // There are targets only of the kinds the sources have.
    if (target.length === 0) return { pairs: [] };
    let known = withIdentities(hidden, draft.profile.identity);
    // One list for all, so that a value keeps one placeholder across items.
    const hide = (item: PairItem) => {
      const result = hideAgain(item.text, known);
      known = result.hidden;
      return { ...item, text: result.text };
    };
    const input = pairInput({
      source: source.map(hide),
      target: target.map(hide),
    });
    return this.llm.run(pairTranslationsTask, input, signal);
  }
}
