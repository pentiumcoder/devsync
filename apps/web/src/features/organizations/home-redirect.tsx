import { Navigate } from 'react-router';
import { LoadError, LoadingRows } from '../../components/feedback';
import { useOrganizations } from './organizations-api';

export function HomeRedirect() {
  const { data: organizations, error, refetch } = useOrganizations();
  if (error && !organizations) return <LoadError error={error} onRetry={() => void refetch()} />;
  if (!organizations) return <LoadingRows label="Loading your organizations" />;

  const [first] = organizations;
  return <Navigate to={first ? `/o/${first.slug}` : '/organizations/new'} replace />;
}
