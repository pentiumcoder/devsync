import { Link } from 'react-router';

export function BrandLink() {
  return (
    <Link
      to="/"
      className="flex items-center gap-2.5 rounded-sm text-lg font-semibold focus-visible:outline-white"
    >
      <img src="/favicon.svg" alt="" className="size-7" />
      DevSync
    </Link>
  );
}
