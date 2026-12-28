import { isDeepStrictEqual } from 'node:util';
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
  rememberTerms,
  restore,
  withIdentities,
  withTerms,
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
    const { profile, hiddenTerms } = await this.drafts.read();
    // The text may have been edited: it is hidden again before it leaves.
    const { text, hidden } = hideAgain(
      removeCurriculoTags(cv.text),
      withTerms(
        withIdentities(cv.hidden, cv.identity, profile.identity),
        hiddenTerms,
      ),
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
    return this.pairAndSave(read, hidden, cv.hidden, signal);
  }

  /**
   * Merges into the draft as it is now: the owner may edit, discard or publish
   * it while Claude answers. The pairs name items by position, so they only
   * hold while the lists sent are the same; otherwise it asks again.
   */
  private async pairAndSave(
    read: ReadCv,
    hidden: Hidden[],
    received: Hidden[],
    signal: AbortSignal,
  ): Promise<ProfileDraftView> {
    let draft = await this.drafts.read();
    for (;;) {
      const sent = pairItems(draft, read);
      const pairs = await this.pair(sent, draft, hidden, signal);
      draft = await this.drafts.read();
      if (isDeepStrictEqual(pairItems(draft, read), sent)) {
        throwIfCanceled(signal);
        const merged = mergeCv(draft, read, pairs);
        merged.hiddenTerms = rememberTerms(merged.hiddenTerms, received);
        return this.drafts.save(merged);
      }
    }
  }

  /** Asks Claude which of the new texts translate ones the draft has. */
  private async pair(
    { source, target }: ReturnType<typeof pairItems>,
    draft: ProfileDraft,
    hidden: Hidden[],
    signal: AbortSignal,
  ): Promise<Pairs> {
    // There are targets only of the kinds the sources have.
    if (target.length === 0) return { pairs: [] };
    let known = withTerms(
      withIdentities(hidden, draft.profile.identity),
      draft.hiddenTerms,
    );
    // One list for all, so that a value keeps one placeholder across items.
    const hide = (item: PairItem) => {
      // The owner may have typed it: NFC, as everything that is hidden.
      const result = hideAgain(item.text.normalize('NFC'), known);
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
