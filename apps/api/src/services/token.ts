import crypto from 'node:crypto';

/** Generates a 256-bit opaque bearer token encoded as URL-safe base64. */
export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/** Returns the SHA-256 hex digest stored in Postgres instead of the raw bearer token. */
export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}
