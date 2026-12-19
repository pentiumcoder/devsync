import type { AuditEntry, Role } from '@devsync/shared';
import { roleLabels } from '../../lib/roles';

const label = (role: Role | undefined) => (role ? roleLabels[role] : 'unknown role');

export function describeEntry({ action, actorName, details }: AuditEntry): string {
  const { subject = 'someone', role, previousRole, previousName } = details;
  switch (action) {
    case 'organization.created':
      return `${actorName} created the organization`;
    case 'organization.renamed':
      return `${actorName} renamed the organization from ${previousName} to ${subject}`;
    case 'member.joined':
      return `${actorName} joined as ${label(role)}`;
    case 'member.role_changed':
      return `${actorName} changed the role of ${subject} from ${label(previousRole)} to ${label(role)}`;
    case 'member.removed':
      return `${actorName} removed ${subject}`;
    case 'member.left':
      return `${actorName} left`;
    case 'invitation.created':
      return `${actorName} invited ${subject} as ${label(role)}`;
    case 'invitation.revoked':
      return `${actorName} revoked the invitation for ${subject}`;
    case 'github.connected':
      return `${actorName} connected the GitHub account ${subject}`;
    case 'github.disconnected':
      return `${actorName} disconnected the GitHub account ${subject}`;
    case 'repository.tracked':
      return `${actorName} started tracking ${subject}`;
    case 'repository.untracked':
      return `${actorName} stopped tracking ${subject}`;
  }
}
