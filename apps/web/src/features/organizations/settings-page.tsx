import { organizationInputSchema } from '@devsync/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Button } from '../../components/button';
import { ErrorNotice, SuccessNotice } from '../../components/feedback';
import { TextField } from '../../components/field';
import { showServerErrors } from '../../lib/form-errors';
import { useOrganization } from './organization-layout';
import { useRenameOrganization } from './organizations-api';

export function SettingsPage() {
  const { organization } = useOrganization();
  const rename = useRenameOrganization(organization.id);
  const { register, handleSubmit, setError, formState } = useForm({
    resolver: zodResolver(organizationInputSchema),
    defaultValues: { name: organization.name },
  });
  const { errors } = formState;

  const onSubmit = handleSubmit((input) =>
    rename.mutateAsync(input).catch((error: unknown) => {
      showServerErrors(error, setError, ['name']);
    }),
  );

  return (
    <div className="max-w-md">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-6 space-y-5">
        {errors.root && <ErrorNotice>{errors.root.message}</ErrorNotice>}
        {rename.isSuccess && <SuccessNotice>The name has been saved.</SuccessNotice>}
        <TextField
          label="Organization name"
          hint="Its web address stays the same, so existing links keep working."
          error={errors.name?.message}
          {...register('name')}
        />
        <Button type="submit" disabled={formState.isSubmitting}>
          Save name
        </Button>
      </form>
    </div>
  );
}
