import { useSearchParams } from 'react-router';

/** Keeps filters in the page address, so they survive a reload and can be shared. */
export function useFilters<Name extends string>(names: Name[]) {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = Object.fromEntries(
    names.map((name) => [name, searchParams.get(name) ?? '']),
  ) as Record<Name, string>;

  return {
    filters,
    isFiltered: names.some((name) => filters[name] !== ''),
    setFilter: (name: Name, value: string) =>
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (value) next.set(name, value);
          else next.delete(name);
          return next;
        },
        { replace: true },
      ),
    clear: () => setSearchParams({}, { replace: true }),
  };
}
