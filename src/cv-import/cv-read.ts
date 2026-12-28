import { z } from 'zod';
import type { LlmTask } from '../llm/llm.service.js';
import { loadPrompt } from '../llm/prompt.js';
import { ProfileSchema } from '../profile/profile.schema.js';

// What Claude answers. Every key is required: what the CV does not say is null.

const profileShape = ProfileSchema.shape;
const experienceShape = profileShape.experiences.element.shape;
const skillShape = profileShape.skills.element.shape;
const educationShape = profileShape.education.unwrap().element.shape;

const Text = z.string().nullable();
// No pattern: the real program was not tried with one. `mergeCv` checks it.
const CvDate = Text.describe(
  'AAAA-MM, ou AAAA quando o mês não aparece; null se não houver data',
);
const Bullets = z.array(z.string());

export const CvReadSchema = z.strictObject({
  headline: Text,
  summary: Text,
  experiences: z.array(
    z.strictObject({
      company: Text,
      role: Text,
      contract: experienceShape.contract.unwrap().nullable(),
      start: CvDate,
      end: CvDate,
      current: z.boolean().nullable(),
      context: Text,
      bullets: Bullets,
    }),
  ),
  projects: z.array(
    z.strictObject({
      name: Text,
      url: Text,
      description: Text,
      bullets: Bullets,
    }),
  ),
  skills: z.array(
    z.strictObject({
      name: Text,
      category: skillShape.category.nullable(),
    }),
  ),
  education: z.array(
    z.strictObject({
      institution: Text,
      course: Text,
      kind: educationShape.kind.nullable(),
      start: CvDate,
      end: CvDate,
      status: educationShape.status.nullable(),
    }),
  ),
  languages: z.array(z.strictObject({ name: Text, level: Text })),
});

export type CvRead = z.infer<typeof CvReadSchema>;

export const PairsSchema = z.strictObject({
  pairs: z.array(
    z.strictObject({ source: z.string(), target: z.string().nullable() }),
  ),
});

export type Pairs = z.infer<typeof PairsSchema>;

/** A text to be matched with its translation. */
export type PairItem = {
  id: string;
  kind:
    'bullet' | 'experience' | 'project' | 'skill' | 'education' | 'language';
  text: string;
};

export const readCvTask: LlmTask<typeof CvReadSchema> = {
  prompt: loadPrompt('read-cv').text,
  schema: CvReadSchema,
};

export const pairTranslationsTask: LlmTask<typeof PairsSchema> = {
  prompt: loadPrompt('pair-translations').text,
  schema: PairsSchema,
};

/** The input of `pairTranslationsTask`. */
export function pairInput({
  source,
  target,
}: {
  source: PairItem[];
  target: PairItem[];
}): string {
  // Escaped, so that no text can close its tag and pass for an instruction.
  const tagged = (tag: string, items: PairItem[]) =>
    `<${tag}>\n${JSON.stringify(items).replaceAll('<', '\\u003c')}\n</${tag}>`;
  return [
    tagged('itens_em_ingles', source),
    tagged('itens_em_portugues', target),
  ].join('\n');
}
