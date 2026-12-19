import type { ReactNode } from 'react';

const tones = {
  good: 'bg-up-soft text-up',
  bad: 'bg-down-soft text-down',
  busy: 'bg-busy-soft text-busy',
  neutral: 'bg-line text-ink',
};

export type Tone = keyof typeof tones;

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
