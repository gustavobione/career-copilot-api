import { expect } from 'vitest';

type Responses = Record<string, { description: string; content?: unknown }>;

/** A route documents exactly these errors, all with the `ApiError` JSON body. */
export function expectDocumentedErrors(
  responses: Responses,
  keys: string[],
): void {
  const errors = Object.entries(responses).filter(
    ([status]) => !status.startsWith('2'),
  );
  expect(errors.map(([status]) => status)).toEqual(keys);
  for (const [, response] of errors) {
    expect(response.description).not.toBe('');
    expect(response.content).toEqual({
      'application/json': {
        schema: { $ref: '#/components/schemas/ApiError' },
      },
    });
  }
}
