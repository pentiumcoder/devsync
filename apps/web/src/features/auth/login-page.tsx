import { loginSchema } from '@devsync/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { Button } from '../../components/button';
import { ErrorNotice } from '../../components/feedback';
import { TextField } from '../../components/field';
import { showServerErrors } from '../../lib/form-errors';
import { useLogin } from './auth-api';
import { useReturnState } from './return-to';

export function LoginPage() {
  const login = useLogin();
  const returnState = useReturnState();
  const { register, handleSubmit, setError, formState } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: returnState.email ?? '', password: '' },
  });
  const { errors } = formState;

  const onSubmit = handleSubmit((input) =>
    login.mutateAsync(input).catch((error: unknown) => {
      showServerErrors(error, setError, ['email', 'password']);
    }),
  );

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-6 space-y-5">
        {errors.root && <ErrorNotice>{errors.root.message}</ErrorNotice>}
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
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <Button type="submit" className="w-full" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
      <p className="mt-6 text-muted">
        New to DevSync?{' '}
        <Link
          to="/register"
          state={returnState}
          className="font-medium text-ink underline underline-offset-4"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
