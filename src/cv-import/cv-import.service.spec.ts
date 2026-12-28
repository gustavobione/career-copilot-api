import type { LlmService } from '../llm/llm.service.js';
import {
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

function setUp(run: () => Promise<unknown>) {
  const steps: string[] = [];
  let draft: ProfileDraft = emptyDraft();
  const drafts = {
    read: async () => {
      steps.push('read');
      return structuredClone(draft);
    },
    save: async (next: ProfileDraft) => {
      steps.push('save');
      draft = next;
      return { draft, issues: [] };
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

    const one = ['read', 'claude', 'read', 'save'];
    expect(steps).toEqual([...one, ...one]);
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
    expect(steps).toEqual([]);
    await service.import(cv, live());
    expect(steps).toContain('save');
  });
});
