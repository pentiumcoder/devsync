import { useLocation } from 'react-router';

/**
 * Where to go after signing in. It is kept in the browser's history state rather than
 * the address, so a crafted link cannot send someone to another website.
 */
export interface ReturnState {
  returnTo: string;
  /** Filled in for people who arrive from an invitation. */
  email?: string;
}

export function useReturnState(): ReturnState {
  const state = useLocation().state as Partial<ReturnState> | null;
  return { returnTo: state?.returnTo ?? '/', ...(state?.email && { email: state.email }) };
}
