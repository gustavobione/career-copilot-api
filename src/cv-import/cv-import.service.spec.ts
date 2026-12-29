import { makeProfile } from '../../test/fixtures/profile.js';
import type { HiddenTermsService } from '../hidden-terms/hidden-terms.service.js';
import { ApiError } from '../common/api-error.js';
import type { LlmService } from '../llm/llm.service.js';
import {
  draftFromProfile,
  emptyDraft,
  type ProfileDraft,
} from '../profile-draft/profile-draft.schema.js';
import type { ProfileDraftService } from '../profile-draft/profile-draft.service.js';
import type { CvImport } from './cv-import.schema.js';
import { CvImportService } from './cv-import.service.js';

// What needs the order of the steps to be seen; the rest is in the e2e suite.

const cv: CvImport = {
  fileName: 'QA.pdf',
  lang: 'pt-BR',
  text: 'Testei o app.',
  hidden: [],
  identity: { name: '', location: '', email: '', phone: '', links: [] },
};

const answer = {
  headline: null,
  summary: null,
  experiences: [],
  projects: [],
  skills: [],
  education: [],
  languages: [],
};

/** The stored terms, in memory. */
function fakeTerms(steps: string[] = []) {
  const stored: string[] = [];
  const service = {
    list: async () => stored.map((value, id) => ({ id, value })),
    add: async (values: string[]) => {
      steps.push('keep');
      stored.push(...values);
    },
  };
  return { stored, service: service as unknown as HiddenTermsService };
}

const gone = () =>
  new ApiError(404, 'NOT_FOUND', 'Nenhum rascunho em andamento.');

function setUp(run: () => Promise<unknown>, started = true) {
  const steps: string[] = [];
  let draft: ProfileDraft = emptyDraft();
  const drafts = {
    load: async () => {
      steps.push('load');
      if (!started) throw gone();
      return { draft: structuredClone(draft), version: 'v1' };
    },
    save: async ({ draft: next }: { draft: ProfileDraft }) => {
      steps.push('save');
      draft = next;
      return { draft, issues: [], version: 'v2' };
    },
  };
  const llm = {
    run: async () => {
      steps.push('claude');
      return run();
    },
  };
  const service = new CvImportService(
    llm as unknown as LlmService,
    drafts as unknown as ProfileDraftService,
    fakeTerms(steps).service,
  );
  return { service, steps };
}

const live = () => new AbortController().signal;

describe('CvImportService.import', () => {
  it('uma importação por vez, do começo ao fim', async () => {
    const { service, steps } = setUp(async () => answer);

    await Promise.all([
      service.import(cv, live()),
      service.import({ ...cv, fileName: 'Dev.pdf' }, live()),
    ]);

    const one = ['load', 'claude', 'load', 'load', 'save'];
    // The terms are kept on arrival, ahead of the queue.
    expect(steps).toEqual(['keep', 'keep', ...one, ...one]);
  });

  it('sem rascunho é 404, sem chamar o Claude', async () => {
    const { service, steps } = setUp(async () => answer, false);

    await expect(service.import(cv, live())).rejects.toMatchObject({
      status: 404,
    });
    expect(steps).toEqual(['keep', 'load']);
  });

  it('cancelada depois da última chamada não salva', async () => {
    const controller = new AbortController();
    const { service, steps } = setUp(async () => {
      controller.abort();
      return answer;
    });

    await expect(service.import(cv, controller.signal)).rejects.toMatchObject({
      status: 499,
      code: 'CANCELED',
    });
    expect(steps).not.toContain('save');
  });

  it('cancelada antes da vez nem começa, e não trava a fila', async () => {
    const { service, steps } = setUp(async () => answer);
    const controller = new AbortController();
    controller.abort();

    await expect(service.import(cv, controller.signal)).rejects.toMatchObject({
      code: 'CANCELED',
    });
    expect(steps).toEqual(['keep']);
    await service.import(cv, live());
    expect(steps).toContain('save');
  });
});

describe('CvImportService.import, com o rascunho mexido durante os pares', () => {
  const english: CvImport = { ...cv, lang: 'en', text: 'Portuguese, native.' };
  const read = {
    ...answer,
    languages: [{ name: 'Portuguese', level: 'Native' }],
  };

  /** `during` changes the stored draft while the first pair call runs. */
  function setUpPairs(
    during: (draft: ProfileDraft, terms: string[]) => ProfileDraft | undefined,
    onSave: (
      draft: ProfileDraft,
      write: (next: ProfileDraft | undefined) => void,
    ) => void = () => undefined,
  ) {
    let stored: ProfileDraft | undefined = draftFromProfile(makeProfile());
    const inputs: string[] = [];
    const terms = fakeTerms();
    let version = 1;
    /** Another writer: the draft changes and so does its version. */
    const write = (next: ProfileDraft | undefined) => {
      stored = next;
      version += 1;
    };
    const drafts = {
      load: async () => {
        if (!stored) throw gone();
        return { draft: structuredClone(stored), version: `v${version}` };
      },
      save: async (body: { version: string; draft: ProfileDraft }) => {
        onSave(structuredClone(stored!), write);
        if (!stored) throw gone();
        if (body.version !== `v${version}`) {
          throw new ApiError(409, 'CONFLICT', 'Mudou.');
        }
        write(body.draft);
        return { draft: body.draft, issues: [], version: `v${version}` };
      },
    };
    const llm = {
      run: async (_: unknown, input: string) => {
        if (input.startsWith('<curriculo>')) return read;
        inputs.push(input);
        if (inputs.length === 1) {
          write(during(structuredClone(stored!), terms.stored));
        }
        const id = /"id":"(pt\d+)","kind":"language","text":"Português"/.exec(
          input,
        )![1];
        return { pairs: [{ source: 'en1', target: id }] };
      },
    };
    const service = new CvImportService(
      llm as unknown as LlmService,
      drafts as unknown as ProfileDraftService,
      terms.service,
    );
    return { service, inputs };
  }

  const paired = expect.objectContaining({
    name: 'Português',
    translations: { en: { name: 'Portuguese', level: 'Native' } },
  });

  it('guarda a edição que não muda as listas, com um só pedido de pares', async () => {
    const { service, inputs } = setUpPairs((draft) => {
      draft.profile.identity.name = 'Bia Modelo';
      return draft;
    });

    const { draft } = await service.import(english, live());

    expect(inputs).toHaveLength(1);
    expect(draft.profile.identity.name).toBe('Bia Modelo');
    expect(draft.profile.languages).toEqual([paired]);
  });

  it('pede os pares de novo quando a edição muda as listas', async () => {
    const { service, inputs } = setUpPairs((draft) => {
      draft.profile.languages.unshift({
        name: 'Espanhol',
        level: 'Básico',
        translations: { en: { name: '', level: '' } },
      });
      return draft;
    });

    const { draft } = await service.import(english, live());

    expect(inputs).toHaveLength(2);
    expect(inputs[1]).toContain('Espanhol');
    expect(draft.profile.languages).toEqual([
      expect.objectContaining({ name: 'Espanhol' }),
      paired,
    ]);
  });

  it('lê os termos de novo ao pedir os pares de novo', async () => {
    const { service, inputs } = setUpPairs((draft, terms) => {
      terms.push('Espanhol');
      draft.profile.languages.unshift({
        name: 'Espanhol',
        level: 'Básico',
        translations: { en: { name: '', level: '' } },
      });
      return draft;
    });

    await service.import(english, live());

    expect(inputs).toHaveLength(2);
    expect(inputs[1]).not.toContain('Espanhol');
    expect(inputs[1]).toContain('[OUTRO_1]');
  });

  it('o que foi descartado durante o pedido não volta: 404', async () => {
    let saved = false;
    const { service, inputs } = setUpPairs(
      () => undefined,
      () => {
        saved = true;
      },
    );

    await expect(service.import(english, live())).rejects.toMatchObject({
      status: 404,
    });
    expect(inputs).toHaveLength(1);
    expect(saved).toBe(false);
  });

  /** Another write lands after the last read, before the import's. */
  const beforeSave = (change: (draft: ProfileDraft) => void) => {
    let saves = 0;
    return setUpPairs(
      (draft) => draft,
      (draft, write) => {
        saves += 1;
        if (saves > 1) return;
        change(draft);
        write(draft);
      },
    );
  };

  it('uma edição antes da gravação fica, com o CV e os mesmos pares', async () => {
    const { service, inputs } = beforeSave((draft) => {
      draft.profile.identity.name = 'Bia Modelo';
    });

    const { draft } = await service.import(english, live());

    expect(inputs).toHaveLength(1);
    expect(draft.profile.identity.name).toBe('Bia Modelo');
    expect(draft.profile.languages).toEqual([paired]);
  });

  it('se a edição antes da gravação muda as listas, pede os pares de novo', async () => {
    const { service, inputs } = beforeSave((draft) => {
      draft.profile.languages.unshift({
        name: 'Espanhol',
        level: 'Básico',
        translations: { en: { name: '', level: '' } },
      });
    });

    const { draft } = await service.import(english, live());

    expect(inputs).toHaveLength(2);
    expect(draft.profile.languages).toEqual([
      expect.objectContaining({ name: 'Espanhol' }),
      paired,
    ]);
  });
});
