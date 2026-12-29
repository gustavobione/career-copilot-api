import { isDeepStrictEqual } from 'node:util';
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { ApiError } from '../common/api-error.js';
import { throwIfCanceled } from '../common/client-signal.js';
import { HiddenTermsService } from '../hidden-terms/hidden-terms.service.js';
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
    private readonly terms: HiddenTermsService,
  ) {}

  async read(pdf: Uint8Array): Promise<CvText> {
    const text = await readPdfText(pdf);
    const hidden = hidePersonalData(text, await this.storedTerms());
    return { lang: detectLanguage(text), ...hidden };
  }

  /**
   * Adds one CV to the draft. One at a time from start to end, so that no
   * import saves over another.
   */
  import(cv: CvImport, signal: AbortSignal): Promise<ProfileDraftView> {
    const cleaned = cleanStrings(cv);
    // Stored on arrival, so that no failure or cancel forgets them.
    const kept = this.terms.add(ownTerms(cleaned.hidden));
    // Awaited in its turn: failing before that must not go unhandled.
    kept.catch(() => undefined);
    const turn = this.queue.then(async () => {
      await kept;
      throwIfCanceled(signal);
      return this.importNow(cleaned, signal);
    });
    this.queue = turn.catch(() => undefined);
    return turn;
  }

  /** Apart from the terms, nothing is written before the last step. */
  private async importNow(
    cv: CvImport,
    signal: AbortSignal,
  ): Promise<ProfileDraftView> {
    // Asked before anything is spent on Claude.
    const { draft } = await this.drafts.load();
    // The text may have been edited: it is hidden again before it leaves.
    const { text, hidden } = hideAgain(
      removeCurriculoTags(cv.text),
      withTerms(
        withIdentities(cv.hidden, cv.identity, draft.profile.identity),
        await this.storedTerms(),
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
    return this.pairAndSave(read, hidden, signal);
  }

  /**
   * Merges into the draft as it is now: the owner may edit it while Claude
   * answers, or discard or publish it, which ends in a 404. The pairs name
   * items by position, so they only hold while the lists sent are the same;
   * otherwise it asks again.
   */
  private async pairAndSave(
    read: ReadCv,
    hidden: Hidden[],
    signal: AbortSignal,
  ): Promise<ProfileDraftView> {
    let stored = await this.drafts.load();
    let asked: { sent: ReturnType<typeof pairItems>; pairs: Pairs } | undefined;
    for (;;) {
      const sent = pairItems(stored.draft, read);
      if (!asked || !isDeepStrictEqual(sent, asked.sent)) {
        const pairs = await this.pair(sent, stored.draft, hidden, signal);
        asked = { sent, pairs };
        stored = await this.drafts.load();
        continue;
      }
      throwIfCanceled(signal);
      try {
        return await this.drafts.save({
          version: stored.version,
          draft: mergeCv(stored.draft, read, asked.pairs),
        });
      } catch (error) {
        // Written by another since it was read: read it and check again.
        const conflict = error instanceof ApiError && error.code === 'CONFLICT';
        if (!conflict) throw error;
        stored = await this.drafts.load();
      }
    }
  }

  private async storedTerms(): Promise<string[]> {
    return (await this.terms.list()).map(({ value }) => value);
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
      await this.storedTerms(),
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

/** What the owner asked to hide in this CV, written with the real text. */
function ownTerms(hidden: Hidden[]): string[] {
  return hidden
    .filter(({ kind }) => kind === 'OUTRO')
    .map(({ value }) => restore(value, hidden));
}
