import type { Response } from 'express';
import { ApiError } from './api-error.js';

/** Aborts when the client hangs up before getting its answer. */
export function clientSignal(response: Response): AbortSignal {
  const controller = new AbortController();
  response.once('close', () => {
    if (!response.writableFinished) controller.abort();
  });
  return controller.signal;
}

/** For the steps that would still run after the client left. */
export function throwIfCanceled(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new ApiError(499, 'CANCELED', 'O pedido foi cancelado.');
  }
}
