import { z } from 'zod';

/** What `GET /hidden-terms` answers. */
export const HiddenTermsSchema = z.object({
  terms: z.array(z.object({ id: z.int(), value: z.string() })),
});

export type HiddenTerm = z.infer<typeof HiddenTermsSchema>['terms'][number];
