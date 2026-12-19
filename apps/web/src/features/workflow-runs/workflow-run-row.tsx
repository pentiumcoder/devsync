import type { WorkflowRun } from '@devsync/shared';
import { Link } from 'react-router';
import { TimeAgo } from '../../components/time-ago';
import { useOrganization } from '../organizations/organization-layout';
import { RunBadge } from './run-outcome';

export function WorkflowRunRow({ run }: { run: WorkflowRun }) {
  const { organization } = useOrganization();
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4 sm:px-5">
      <div className="min-w-0">
        <Link
          to={`/o/${organization.slug}/workflow-runs/${run.id}`}
          className="font-medium break-words underline-offset-4 hover:underline"
        >
          {run.title}
        </Link>
        <p className="mt-0.5 text-sm break-words text-muted">
          {run.repositoryName}, {run.workflowName} #{run.runNumber}
          {run.branch && ` on ${run.branch}`}, started <TimeAgo iso={run.startedAt} />
        </p>
      </div>
      <RunBadge run={run} />
    </li>
  );
}
