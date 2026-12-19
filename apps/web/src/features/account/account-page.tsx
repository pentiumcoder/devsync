import { changePasswordSchema, updateProfileSchema } from '@devsync/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Button } from '../../components/button';
import { ErrorNotice, SuccessNotice } from '../../components/feedback';
import { TextField } from '../../components/field';
import { showServerErrors } from '../../lib/form-errors';
import { useChangePassword, useUpdateProfile } from '../auth/auth-api';
import { useUser } from '../auth/auth-guards';
import { AccountLinkSection } from '../github/account-link-section';

export function AccountPage() {
  return (
    <div className="max-w-md">
      <h1 className="text-2xl font-semibold">Your account</h1>
      <ProfileForm />
      <AccountLinkSection />
      <PasswordForm />
    </div>
  );
}

function ProfileForm() {
  const { displayName, email } = useUser();
  const updateProfile = useUpdateProfile();
  const { register, handleSubmit, setError, formState } = useForm({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: { displayName },
  });
  const { errors } = formState;

  const onSubmit = handleSubmit((input) =>
    updateProfile.mutateAsync(input).catch((error: unknown) => {
      showServerErrors(error, setError, ['displayName']);
    }),
  );

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-6 space-y-5">
      {errors.root && <ErrorNotice>{errors.root.message}</ErrorNotice>}
      {updateProfile.isSuccess && <SuccessNotice>Your name has been saved.</SuccessNotice>}
      <TextField
        label="Name"
        autoComplete="name"
        hint={`Signed in as ${email}`}
        error={errors.displayName?.message}
        {...register('displayName')}
      />
      <Button type="submit" disabled={formState.isSubmitting}>
        Save name
      </Button>
    </form>
  );
}

function PasswordForm() {
  const changePassword = useChangePassword();
  const { register, handleSubmit, setError, reset, formState } = useForm({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });
  const { errors } = formState;

  const onSubmit = handleSubmit((input) =>
    changePassword.mutateAsync(input).then(
      () => reset(),
      (error: unknown) => showServerErrors(error, setError, ['currentPassword', 'newPassword']),
    ),
  );

  return (
    <form
      noValidate
      onSubmit={(event) => void onSubmit(event)}
      className="mt-10 space-y-5 border-t border-line pt-8"
    >
      <h2 className="text-lg font-semibold">Change password</h2>
      {errors.root && <ErrorNotice>{errors.root.message}</ErrorNotice>}
      {changePassword.isSuccess && (
        <SuccessNotice>Your password has changed. Other devices were signed out.</SuccessNotice>
      )}
      <TextField
        label="Current password"
        type="password"
        autoComplete="current-password"
        error={errors.currentPassword?.message}
        {...register('currentPassword')}
      />
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        hint="Use at least 12 characters."
        error={errors.newPassword?.message}
        {...register('newPassword')}
      />
      <Button type="submit" disabled={formState.isSubmitting}>
        Change password
      </Button>
    </form>
  );
}
