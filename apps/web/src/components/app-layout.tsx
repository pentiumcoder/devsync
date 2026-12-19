import type { ReactNode } from 'react';
import { Link, Outlet } from 'react-router';
import { BrandLink } from './brand-link';

/** The frame around every page. Signed-in pages add their own controls to the header. */
export function AppLayout({ header, children }: { header?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-brand text-white">
        <div className="mx-auto flex min-h-14 max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2 sm:px-6">
          <BrandLink />
          {header}
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl grow px-4 py-8 sm:px-6 sm:py-10">
        {children ?? <Outlet />}
      </main>
      <footer className="mx-auto w-full max-w-5xl px-4 py-6 text-sm text-muted sm:px-6">
        <Link to="/status" className="underline underline-offset-4">
          System status
        </Link>
      </footer>
    </div>
  );
}
