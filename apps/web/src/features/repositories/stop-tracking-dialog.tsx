import type { Repository } from '@devsync/shared';
import { ConfirmDialog } from '../../components/confirm-dialog';
import { useOrganization } from '../organizations/organization-layout';
import { useTrackRepository } from './repositories-api';

export function StopTrackingDialog({
  repository,
  onClose,
}: {
  repository: Repository;
  onClose: () => void;
}) {
  const { organization } = useOrganization();
  const track = useTrackRepository(organization.id);
  return (
    <ConfirmDialog
      title={`Stop tracking ${repository.fullName}?`}
      description="DevSync deletes its copies of the pull requests, runs and notifications. Nothing changes on GitHub, and you can track it again later."
      confirmLabel="Stop tracking"
      isPending={track.isPending}
      error={track.error}
      onConfirm={() =>
        track.mutate({ id: repository.id, isTracked: false }, { onSuccess: onClose })
      }
      onClose={onClose}
    />
  );
}
