import type { Logger } from '@nestjs/common';
import { ApiError } from './api-error.js';

/**
 * Runs a write of personal data. When it fails, only the kind of error is
 * logged: Postgres quotes the failing row, and Prisma prints it.
 */
export async function writePersonalData<T>(
  logger: Logger,
  what: 'o perfil' | 'o rascunho' | 'os termos ocultos',
  write: () => PromiseLike<T>,
): Promise<T> {
  try {
    return await write();
  } catch (error) {
    // Already answered for, as by a write inside this one.
    if (error instanceof ApiError) throw error;
    const { name, code } = error as { name?: string; code?: string };
    logger.error(`Falha ao salvar ${what}: ${name} ${code ?? ''}`);
    throw new ApiError(500, 'INTERNAL', `Não consegui salvar ${what}.`);
  }
}
