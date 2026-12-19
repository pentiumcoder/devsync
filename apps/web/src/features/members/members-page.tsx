import { can, roleSchema, type Member, type Role } from '@devsync/shared';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../../components/button';
import { ConfirmDialog } from '../../components/confirm-dialog';
import { ErrorNotice, LoadError, LoadingRows } from '../../components/feedback';
import { errorMessage } from '../../lib/api-client';
import { formatDate } from '../../lib/dates';
import { roleLabels } from '../../lib/roles';
import { useOrganization } from '../organizations/organization-layout';
import { InvitationsSection } from './invitations-section';
import { useChangeRole, useLeaveOrganization, useMembers, useRemoveMember } from './members-api';

export function MembersPage() {
  const { organization } = useOrganization();
  const canManage = can(organization.role, 'members:manage');
  const members = useMembers(organization.id);

  return (
    <>
      <h1 className="text-2xl font-semibold">Members</h1>
      <div className="mt-6">
        {members.data ? (
          <>
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
              {members.data.pages
                .flatMap((page) => page.members)
                .map((member) => (
                  <MemberRow key={member.userId} member={member} canManage={canManage} />
                ))}
            </ul>
            {members.hasNextPage && (
              <Button
                variant="secondary"
                className="mt-4"
                disabled={members.isFetchingNextPage}
                onClick={() => void members.fetchNextPage()}
              >
                Show more members
              </Button>
            )}
          </>
        ) : members.error ? (
          <LoadError error={members.error} onRetry={() => void members.refetch()} />
        ) : (
          <LoadingRows label="Loading members" />
        )}
      </div>
      {canManage && <InvitationsSection />}
    </>
  );
}

function MemberRow({ member, canManage }: { member: Member; canManage: boolean }) {
  const { user, organization } = useOrganization();
  const changeRole = useChangeRole(organization.id);
  const isSelf = member.userId === user.id;
  const [isRemoving, setIsRemoving] = useState(false);
  const [ownNewRole, setOwnNewRole] = useState<Role | null>(null);

  const selectRole = (role: Role) => {
    changeRole.reset();
    if (isSelf) setOwnNewRole(role);
    else changeRole.mutate({ userId: member.userId, role });
  };

  return (
    <li className="p-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="font-medium">
            {member.displayName}
            {isSelf && <span className="font-normal text-muted"> (you)</span>}
          </p>
          <p className="text-sm break-words text-muted">
            {member.email} · Joined {formatDate(member.joinedAt)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canManage ? (
            <select
              aria-label={`Role of ${member.displayName}`}
              value={member.role}
              disabled={changeRole.isPending}
              onChange={({ target }) => selectRole(roleSchema.parse(target.value))}
              className="rounded-md border border-field bg-surface px-2 py-1.5"
            >
              {roleSchema.options.map((role) => (
                <option key={role} value={role}>
                  {roleLabels[role]}
                </option>
              ))}
            </select>
          ) : (
            <span>{roleLabels[member.role]}</span>
          )}
          {(canManage || isSelf) && (
            <Button
              variant="quiet"
              aria-label={isSelf ? undefined : `Remove ${member.displayName}`}
              onClick={() => setIsRemoving(true)}
            >
              {isSelf ? 'Leave' : 'Remove'}
            </Button>
          )}
        </div>
      </div>
      {changeRole.error && ownNewRole === null && (
        <div className="mt-3">
          <ErrorNotice>{errorMessage(changeRole.error)}</ErrorNotice>
        </div>
      )}
      {ownNewRole && (
        <ConfirmDialog
          title="Change your own role?"
          description={`You will become a ${roleLabels[ownNewRole].toLowerCase()} and can no longer manage ${organization.name}. Only another admin can undo this.`}
          confirmLabel="Change my role"
          isPending={changeRole.isPending}
          error={changeRole.error}
          onConfirm={() =>
            changeRole.mutate(
              { userId: member.userId, role: ownNewRole },
              { onSuccess: () => setOwnNewRole(null) },
            )
          }
          onClose={() => {
            changeRole.reset();
            setOwnNewRole(null);
          }}
        />
      )}
      {isRemoving &&
        (isSelf ? (
          <LeaveDialog onClose={() => setIsRemoving(false)} />
        ) : (
          <RemoveDialog member={member} onClose={() => setIsRemoving(false)} />
        ))}
    </li>
  );
}

function RemoveDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const { organization } = useOrganization();
  const removeMember = useRemoveMember(organization.id);
  return (
    <ConfirmDialog
      title={`Remove ${member.displayName}?`}
      description={`They will lose access to ${organization.name} right away. You can invite them again later.`}
      confirmLabel="Remove member"
      isPending={removeMember.isPending}
      error={removeMember.error}
      onConfirm={() => removeMember.mutate(member.userId)}
      onClose={onClose}
    />
  );
}

function LeaveDialog({ onClose }: { onClose: () => void }) {
  const { user, organization } = useOrganization();
  const leave = useLeaveOrganization(organization.id);
  const navigate = useNavigate();
  return (
    <ConfirmDialog
      title={`Leave ${organization.name}?`}
      description="You will lose access right away and need a new invitation to come back."
      confirmLabel="Leave organization"
      isPending={leave.isPending}
      error={leave.error}
      onConfirm={() =>
        void leave.mutateAsync(user.id).then(
          () => navigate('/'),
          () => undefined,
        )
      }
      onClose={onClose}
    />
  );
}
