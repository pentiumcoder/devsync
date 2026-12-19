import { createHash, randomBytes } from 'node:crypto';

export function createSecretToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Only hashes are stored, so a leaked database does not reveal usable tokens.
 * A fast hash is enough because the tokens are long and random, unlike passwords.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
