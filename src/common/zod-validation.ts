import type { z } from 'zod';
import { ptBR } from 'zod/locales';
import { ApiError } from './api-error.js';

// Per-parse locale, so the global Zod config stays untouched.
const { localeError } = ptBR();

/** Parses client input, turning Zod issues into a 400 `VALIDATION_ERROR`. */
export function validateWith<T extends z.ZodType>(
  schema: T,
  input: unknown,
  message: string,
): z.output<T> {
  const result = schema.safeParse(input, { error: localeError });
  if (result.success) return result.data;
  throw new ApiError(
    400,
    'VALIDATION_ERROR',
    message,
    result.error.issues.map((issue) => ({
      path: issue.path.map(String).join('.') || '(raiz)',
      message: issue.message,
    })),
  );
}
