import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';

export const ApiErrorIssueSchema = z.object({
  path: z.string(),
  message: z.string(),
});

/** The body of every error response, also published in the OpenAPI docs. */
export const ApiErrorBodySchema = z.object({
  error: z.object({
    code: z.enum([
      'VALIDATION_ERROR',
      'YAML_PARSE_ERROR',
      'NOT_FOUND',
      'CONFLICT',
      'TRANSLATION_MISSING',
      'LLM_UNAVAILABLE',
      'LLM_LIMIT',
      'LLM_FAILED',
      'PDF_UNREADABLE',
      'CANCELED',
      'INTERNAL',
    ]),
    message: z.string(),
    issues: z.array(ApiErrorIssueSchema).optional(),
  }),
});

export type ApiErrorBody = z.infer<typeof ApiErrorBodySchema>;
export type ApiErrorCode = ApiErrorBody['error']['code'];
export type ApiErrorIssue = z.infer<typeof ApiErrorIssueSchema>;

export class ApiError extends HttpException {
  constructor(
    status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly issues?: ApiErrorIssue[],
  ) {
    super(message, status);
  }

  toBody(): ApiErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.issues && { issues: this.issues }),
      },
    };
  }
}

@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.toResponse(exception);
    response.status(status).json(body);
  }

  private toResponse(exception: unknown): {
    status: number;
    body: ApiErrorBody;
  } {
    if (exception instanceof ApiError) {
      return { status: exception.getStatus(), body: exception.toBody() };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (status < HttpStatus.INTERNAL_SERVER_ERROR) {
        const code =
          status === HttpStatus.NOT_FOUND ? 'NOT_FOUND' : 'VALIDATION_ERROR';
        return {
          status,
          body: { error: { code, message: exception.message } },
        };
      }
      this.logger.error(exception);
      return { status, body: internalBody() };
    }
    this.logger.error(exception);
    return { status: HttpStatus.INTERNAL_SERVER_ERROR, body: internalBody() };
  }
}

function internalBody(): ApiErrorBody {
  return {
    error: { code: 'INTERNAL', message: 'Erro interno do servidor.' },
  };
}
