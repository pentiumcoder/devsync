import { invitationInputSchema, roleSchema, type Invitation } from '@devsync/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '../../components/button';
import { ErrorNotice, LoadError, LoadingRows } from '../../components/feedback';
import { SelectField, TextField } from '../../components/field';
import { errorMessage } from '../../lib/api-client';
import { formatDate } from '../../lib/dates';
import { showServerErrors } from '../../lib/form-errors';
import { roleLabels } from '../../lib/roles';
import { useOrganization } from '../organizations/organization-layout';
import { useInvitations, useInvite, useRevokeInvitation } from './members-api';

export function InvitationsSection() {
  const { organization } = useOrganization();
  const invitations = useInvitations(organization.id);

  return (
    <section className="mt-12">
      <h2 className="text-xl font-semibold">Invite someone</h2>
      <p className="mt-1 text-muted">
        DevSync does not send email. Create a link, then share it with them yourself.
      </p>
      <InviteForm />

      <h3 className="mt-8 text-lg font-semibold">Open invitations</h3>
      <div className="mt-3">
        {invitations.data ? (
          invitations.data.length > 0 ? (
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
              {invitations.data.map((invitation) => (
                <InvitationRow key={invitation.id} invitation={invitation} />
              ))}
            </ul>
          ) : (
            <p className="text-muted">Nobody is waiting to join.</p>
          )
        ) : invitations.error ? (
          <LoadError error={invitations.error} onRetry={() => void invitations.refetch()} />
        ) : (
          <LoadingRows label="Loading invitations" />
        )}
      </div>
    </section>
  );
}

function InviteForm() {
  const { organization } = useOrganization();
  const invite = useInvite(organization.id);
  const { register, handleSubmit, setError, reset, formState } = useForm({
    resolver: zodResolver(invitationInputSchema),
    defaultValues: { email: '', role: 'developer' as const },
  });
  const { errors } = formState;

  const onSubmit = handleSubmit((input) =>
    invite.mutateAsync(input).then(
      () => reset(),
      (error: unknown) => showServerErrors(error, setError, ['email', 'role']),
    ),
  );

  return (
    <div className="mt-4 rounded-lg border border-line bg-surface p-5">
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="space-y-4">
        {errors.root && <ErrorNotice>{errors.root.message}</ErrorNotice>}
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          <TextField
            label="Their email"
            type="email"
            autoComplete="off"
            error={errors.email?.message}
            {...register('email')}
          />
          <SelectField label="Role" error={errors.role?.message} {...register('role')}>
            {roleSchema.options.map((role) => (
              <option key={role} value={role}>
                {roleLabels[role]}
              </option>
            ))}
          </SelectField>
        </div>
        <Button type="submit" disabled={formState.isSubmitting}>
          Create invitation link
        </Button>
      </form>
      {invite.data && (
        <InvitationLink
          key={invite.data.token}
          email={invite.data.invitation.email}
          token={invite.data.token}
        />
      )}
    </div>
  );
}

function InvitationLink({ email, token }: { email: string; token: string }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  // Browsers never send the part after "#" to a server, which keeps the token out of logs.
  const link = `${window.location.origin}/invite#${token}`;

  const copy = () =>
    navigator.clipboard.writeText(link).then(
      () => setCopyState('copied'),
      () => setCopyState('failed'),
    );

  return (
    <div className="mt-5 border-t border-line pt-5">
      <TextField
        label={`Link for ${email}`}
        readOnly
        value={link}
        onFocus={({ target }) => target.select()}
        hint="Copy it now, because it is not shown again. It works once and expires in 7 days."
      />
      <div className="mt-3 flex items-center gap-3">
        <Button variant="secondary" onClick={() => void copy()}>
          Copy link
        </Button>
        <p role="status">
          {copyState === 'copied' && 'Link copied.'}
          {copyState === 'failed' && 'Could not copy. Select the link and copy it yourself.'}
        </p>
      </div>
    </div>
  );
}

function InvitationRow({ invitation }: { invitation: Invitation }) {
  const { organization } = useOrganization();
  const revoke = useRevokeInvitation(organization.id);
  return (
    <li className="p-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium break-words">{invitation.email}</p>
          <p className="text-sm text-muted">
            {roleLabels[invitation.role]} · Expires {formatDate(invitation.expiresAt)}
          </p>
        </div>
        <Button
          variant="quiet"
          aria-label={`Revoke invitation for ${invitation.email}`}
          disabled={revoke.isPending}
          onClick={() => revoke.mutate(invitation.id)}
        >
          Revoke
        </Button>
      </div>
      {revoke.error && (
        <div className="mt-3">
          <ErrorNotice>{errorMessage(revoke.error)}</ErrorNotice>
        </div>
      )}
    </li>
  );
}
