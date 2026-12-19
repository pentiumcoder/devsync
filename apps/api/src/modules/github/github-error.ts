type GitHubErrorKind =
  | 'rate_limited'
  /** Missing permission, or the installation was suspended or removed. */
  | 'access_denied'
  | 'not_found'
  /** GitHub is down or unreachable, so trying again may help. */
  | 'unavailable';

export class GitHubError extends Error {
  constructor(
    readonly kind: GitHubErrorKind,
    /** When a rate limit ends. */
    readonly retryAt?: Date,
  ) {
    super(`GitHub request failed: ${kind}`);
    this.name = 'GitHubError';
  }
}

export function errorFromResponse({ status, headers }: Response, now = Date.now()): GitHubError {
  if (status === 403 || status === 429) {
    const retryAfter = Number(headers.get('retry-after'));
    if (retryAfter > 0) return new GitHubError('rate_limited', new Date(now + retryAfter * 1000));
    const reset = Number(headers.get('x-ratelimit-reset'));
    if (headers.get('x-ratelimit-remaining') === '0' && reset > 0) {
      return new GitHubError('rate_limited', new Date(reset * 1000));
    }
    if (status === 429) return new GitHubError('rate_limited', new Date(now + 60_000));
  }
  if (status === 404 || status === 410) return new GitHubError('not_found');
  if (status >= 500) return new GitHubError('unavailable');
  return new GitHubError('access_denied');
}
