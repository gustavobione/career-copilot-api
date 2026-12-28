import { applyDecorators } from '@nestjs/common';
import {
  ApiDefaultResponse,
  ApiResponse,
  getSchemaPath,
} from '@nestjs/swagger';

/**
 * Documents a route's errors: one response per status given, plus `default`
 * for 500 and anything unexpected.
 */
export function ApiErrorResponses(descriptions: Record<number, string> = {}) {
  // An explicit `content` keeps errors as JSON on routes with `@ApiProduces`.
  // The `ApiError` component is registered in `src/openapi.ts`.
  const content = {
    'application/json': { schema: { $ref: getSchemaPath('ApiError') } },
  };
  return applyDecorators(
    ...Object.entries(descriptions).map(([status, description]) =>
      ApiResponse({ status: Number(status), description, content }),
    ),
    ApiDefaultResponse({ description: 'Erro inesperado.', content }),
  );
}
