import type { RunOutcome, WorkflowRun } from '@devsync/shared';
import { Badge, type Tone } from '../../components/badge';

export const outcomeLabels: Record<RunOutcome, string> = {
  running: 'Running',
  succeeded: 'Succeeded',
  failed: 'Failed',
  other: 'Cancelled, skipped or other',
};

const tones: Record<RunOutcome, Tone> = {
  running: 'busy',
  succeeded: 'good',
  failed: 'bad',
  other: 'neutral',
};

/** Uses GitHub's own word where ours would be vague, such as "Timed out". */
export function runLabel({ outcome, status, conclusion }: WorkflowRun): string {
  if (outcome === 'succeeded' || conclusion === 'failure') return outcomeLabels[outcome];
  const word = outcome === 'running' ? status : (conclusion ?? status);
  if (word === 'in_progress') return outcomeLabels.running;
  const text = word.replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function RunBadge({ run }: { run: WorkflowRun }) {
  return <Badge tone={tones[run.outcome]}>{runLabel(run)}</Badge>;
}
