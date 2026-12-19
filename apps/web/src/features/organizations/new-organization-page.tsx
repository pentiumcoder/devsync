import { organizationInputSchema } from '@devsync/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { Button } from '../../components/button';
import { ErrorNotice } from '../../components/feedback';
import { TextField } from '../../components/field';
import { showServerErrors } from '../../lib/form-errors';
import { useCreateOrganization } from './organizations-api';

export function NewOrganizationPage() {
  const createOrganization = useCreateOrganization();
  const navigate = useNavigate();
  const { register, handleSubmit, setError, formState } = useForm({
    resolver: zodResolver(organizationInputSchema),
    defaultValues: { name: '' },
  });
  const { errors } = formState;

  const onSubmit = handleSubmit((input) =>
    createOrganization.mutateAsync(input).then(
      ({ slug }) => navigate(`/o/${slug}`),
      (error: unknown) => showServerErrors(error, setError, ['name']),
    ),
  );

  return (
    <div className="max-w-md">
      <h1 className="text-2xl font-semibold">Create an organization</h1>
      <p className="mt-2 text-muted">
        An organization holds your team. You will be its admin and can invite others. If a colleague
        already has one, ask them for an invitation link instead.
      </p>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-6 space-y-5">
        {errors.root && <ErrorNotice>{errors.root.message}</ErrorNotice>}
        <TextField
          label="Organization name"
          autoComplete="organization"
          error={errors.name?.message}
          {...register('name')}
        />
        <Button type="submit" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? 'Creating…' : 'Create organization'}
        </Button>
      </form>
    </div>
  );
}
