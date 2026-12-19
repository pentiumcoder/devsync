import { registerSchema } from '@devsync/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { Button } from '../../components/button';
import { ErrorNotice } from '../../components/feedback';
import { TextField } from '../../components/field';
import { showServerErrors } from '../../lib/form-errors';
import { useRegister } from './auth-api';
import { useReturnState } from './return-to';

export function RegisterPage() {
  const registerUser = useRegister();
  const returnState = useReturnState();
  const { register, handleSubmit, setError, formState } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { displayName: '', email: returnState.email ?? '', password: '' },
  });
  const { errors } = formState;

  const onSubmit = handleSubmit((input) =>
    registerUser.mutateAsync(input).catch((error: unknown) => {
      showServerErrors(error, setError, ['displayName', 'email', 'password']);
    }),
  );

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-semibold">Create your account</h1>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-6 space-y-5">
        {errors.root && <ErrorNotice>{errors.root.message}</ErrorNotice>}
        <TextField
          label="Name"
          autoComplete="name"
          error={errors.displayName?.message}
          {...register('displayName')}
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          hint="Use at least 12 characters."
          error={errors.password?.message}
          {...register('password')}
        />
        <Button type="submit" className="w-full" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
      <p className="mt-6 text-muted">
        Already have an account?{' '}
        <Link
          to="/login"
          state={returnState}
          className="font-medium text-ink underline underline-offset-4"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
