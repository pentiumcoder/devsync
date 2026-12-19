import { Link, Outlet } from 'react-router';

export function AppLayout() {
  return (
    <div className="min-h-screen">
      <header className="bg-brand text-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center px-4 sm:px-6">
          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-sm text-lg font-semibold focus-visible:outline-white"
          >
            <img src="/favicon.svg" alt="" className="size-7" />
            DevSync
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
