import type { ReactNode } from 'react';
import { errorMessage } from '../lib/api-client';
import { Button } from './button';

export function ErrorNotice({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-md bg-down-soft px-4 py-3 text-down">
      {children}
    </div>
  );
}

export function SuccessNotice({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="rounded-md bg-up-soft px-4 py-3 text-up">
      {children}
    </div>
  );
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <ErrorNotice>
      <p>{errorMessage(error)}</p>
      <Button variant="secondary" className="mt-3 text-ink" onClick={onRetry}>
        Try again
      </Button>
    </ErrorNotice>
  );
}

export function LoadingRows({ label }: { label: string }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      <div aria-hidden className="space-y-3 motion-safe:animate-pulse">
        {[1, 2, 3].map((row) => (
          <div key={row} className="h-14 rounded-md bg-line" />
        ))}
      </div>
    </div>
  );
}
