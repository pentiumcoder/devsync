import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError, errorMessage } from './api-client';

/** Shows server errors beside the matching fields, or above the form when none match. */
export function showServerErrors<Values extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<Values>,
  fieldNames: Path<Values>[],
): void {
  const matches =
    error instanceof ApiError
      ? error.fields.flatMap(({ path, message }) => {
          const name = fieldNames.find((fieldName) => fieldName === path);
          return name ? [{ name, message }] : [];
        })
      : [];
  for (const { name, message } of matches) setError(name, { message });
  if (matches.length === 0) setError('root', { message: errorMessage(error) });
}
