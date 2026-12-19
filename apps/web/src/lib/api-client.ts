import { errorResponseSchema, type ErrorResponse } from '@devsync/shared';
import type { z } from 'zod';

const API_BASE = '/api/v1';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: NonNullable<ErrorResponse['error']['fields']> = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  /** Error statuses whose body is still a normal answer. */
  accept?: number[];
}

async function send(path: string, { method = 'GET', body, signal, accept }: RequestOptions) {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      signal: signal ?? null,
      ...(body !== undefined && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach DevSync. Check your connection.');
  }
  if (response.ok || accept?.includes(response.status)) return response;

  const parsed = errorResponseSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    throw new ApiError(response.status, 'UNKNOWN', 'DevSync is not responding. Please try again.');
  }
  const { code, message, fields } = parsed.data.error;
  throw new ApiError(response.status, code, message, fields);
}

/** Calls the API and checks that the answer has the expected shape. */
export async function request<Schema extends z.ZodType>(
  schema: Schema,
  path: string,
  options: RequestOptions = {},
): Promise<z.infer<Schema>> {
  const response = await send(path, options);
  return schema.parse(await response.json());
}

/** Calls an endpoint that answers without a body. */
export async function requestNothing(path: string, options: RequestOptions): Promise<void> {
  await send(path, options);
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}
