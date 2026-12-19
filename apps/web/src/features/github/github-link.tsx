import type { ReactNode } from 'react';
import { useOrganization } from '../organizations/organization-layout';

/** Sample data has nothing to open on GitHub, so there it shows nothing. */
export function GitHubLink({ url, children }: { url: string; children: ReactNode }) {
  const { organization } = useOrganization();
  if (organization.isDemo) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="font-medium underline underline-offset-4"
    >
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
