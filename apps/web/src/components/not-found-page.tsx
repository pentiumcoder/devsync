import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-muted">
        It may have moved, or you may not have access to it. Check the address or start again.
      </p>
      <Link to="/" className="mt-6 inline-block font-medium underline underline-offset-4">
        Go to the start page
      </Link>
    </>
  );
}
