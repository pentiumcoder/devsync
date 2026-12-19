import { useSearchParams } from 'react-router';
import { ErrorNotice, SuccessNotice } from '../../components/feedback';

const problems: Record<string, string> = {
  cancelled: 'You cancelled on GitHub, so nothing has changed.',
  failed: 'GitHub could not confirm the sign-in. Please try again.',
  expired: 'That took too long, or was started by someone else. Please try again.',
  taken: 'That GitHub account is already linked to another DevSync user.',
};

/** Explains how a trip to GitHub ended, as given in the page address. */
export function GitHubReturnNotice() {
  const [searchParams] = useSearchParams();
  const result = searchParams.get('github');
  if (!result) return null;
  if (result === 'linked') return <SuccessNotice>Your GitHub account is linked.</SuccessNotice>;
  const problem = problems[result];
  return problem ? <ErrorNotice>{problem}</ErrorNotice> : null;
}
