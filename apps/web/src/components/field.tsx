import { useId, type ComponentProps, type ReactNode } from 'react';

const controlClass =
  'w-full rounded-md border border-field bg-surface px-3 py-2 aria-invalid:border-down';

interface FieldProps {
  label: string;
  hint?: string;
  error?: string | undefined;
}

function useFieldIds({ hint, error }: FieldProps) {
  const id = useId();
  const messageId = error || hint ? `${id}-message` : undefined;
  return {
    messageId,
    control: { id, 'aria-invalid': Boolean(error), 'aria-describedby': messageId },
  };
}

function FieldLayout({
  label,
  hint,
  error,
  controlId,
  messageId,
  children,
}: FieldProps & { controlId: string; messageId: string | undefined; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={controlId} className="mb-1.5 block font-medium">
        {label}
      </label>
      {children}
      {messageId && (
        <p id={messageId} className={`mt-1.5 text-sm ${error ? 'text-down' : 'text-muted'}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

export function TextField({ label, hint, error, ...props }: FieldProps & ComponentProps<'input'>) {
  const field = { label, ...(hint && { hint }), error };
  const { control, messageId } = useFieldIds(field);
  return (
    <FieldLayout {...field} controlId={control.id} messageId={messageId}>
      <input className={controlClass} {...control} {...props} />
    </FieldLayout>
  );
}

export function SelectField({
  label,
  hint,
  error,
  ...props
}: FieldProps & ComponentProps<'select'>) {
  const field = { label, ...(hint && { hint }), error };
  const { control, messageId } = useFieldIds(field);
  return (
    <FieldLayout {...field} controlId={control.id} messageId={messageId}>
      <select className={controlClass} {...control} {...props} />
    </FieldLayout>
  );
}
