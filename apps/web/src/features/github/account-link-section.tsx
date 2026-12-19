import { Button } from '../../components/button';
import { ErrorNotice } from '../../components/feedback';
import { errorMessage } from '../../lib/api-client';
import { useUser } from '../auth/auth-guards';
import { useLinkAccount, useUnlinkAccount } from './github-api';
import { GitHubReturnNotice } from './return-notice';

export function AccountLinkSection() {
  const { githubLogin } = useUser();
  const link = useLinkAccount();
  const unlink = useUnlinkAccount();
  const error = link.error ?? unlink.error;

  return (
    <section className="mt-10 space-y-4 border-t border-line pt-8">
      <h2 className="text-lg font-semibold">GitHub account</h2>
      <GitHubReturnNotice />
      {error && <ErrorNotice>{errorMessage(error)}</ErrorNotice>}
      {githubLogin ? (
        <>
          <p>
            Linked to <span className="font-medium">{githubLogin}</span>. If you unlink it, you stop
            seeing private repositories and getting personal notifications.
          </p>
          <Button variant="secondary" disabled={unlink.isPending} onClick={() => unlink.mutate()}>
            Unlink GitHub account
          </Button>
        </>
      ) : (
        <>
          <p className="text-muted">
            Link it to see the private repositories you can read on GitHub, and to be notified about
            your own reviews and runs.
          </p>
          <Button
            variant="secondary"
            disabled={link.isPending || link.isSuccess}
            onClick={() => link.mutate()}
          >
            Link GitHub account
          </Button>
        </>
      )}
    </section>
  );
}
