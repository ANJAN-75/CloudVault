# Backend authentication design

## Scope

Users register, log in, resume sessions, and log out through the existing Express API. The backend uses JavaScript ES modules, Mongoose, Zod, bcrypt, and JWT. The Phase 1 email verification requirement is tracked separately from this migration.

## Request flow and data

Routes apply same-origin protection to state-changing requests and rate limiting to registration and login. Zod validates credentials before a controller calls the auth service. The service uses the existing MongoDB `users`, `auth_sessions`, and `auth_attempts` collections. User emails remain unique and session and rate-limit records expire through TTL indexes. A shared Express error handler preserves the `{ error }` response shape.

| Method and path | Success response |
| --- | --- |
| `POST /api/auth/register` | `201` with `{ message }`. Requires name, email, and password. |
| `POST /api/auth/login` | `200` with `{ user: { id, email } }` and a session cookie. |
| `GET /api/auth/session` | `200` with `{ user: { id, email, name } }` for an active session. |
| `POST /api/auth/logout` | `204`, with the cookie cleared and the active session revoked. |

Invalid input returns `400`, invalid credentials and sessions return `401`, cross-origin mutations return `403`, duplicate email addresses return `409`, and rate-limited requests return `429`.

## Security and compatibility

- Store new password credentials as a versioned bcrypt hash of a peppered, base64-encoded HMAC-SHA-384 digest. This preserves the existing 128-character limit and covers all UTF-8 bytes. Keep `PASSWORD_PEPPER` stable and separate from the JWT signing key.
- Verify both existing scrypt formats during login. Existing records do not require a bulk rewrite, and their stored hashes are retained when users log in.
- Sign seven-day JWTs, verify the signature, issuer, audience, expiry, and session owner, and check the token hash in MongoDB on each authenticated request. Existing opaque session cookies remain valid until expiration or rotation. Keep cookies HTTP-only, SameSite Lax, and Secure in production.
- Read active sessions from the MongoDB primary. Acknowledge logout revocation with majority write concern before clearing the cookie. Apply majority write concern to the transaction that revokes the old session and inserts its replacement during login.
- Count registration and login together against the existing 15-request per-IP limit for each 15-minute window. Use only validated registration fields when creating users.

## Verification

Use Vitest and Supertest against isolated local MongoDB databases. Cover endpoint contracts, normalized input, duplicate email, password hashing and long-password behavior, both legacy scrypt formats, cookie security, session expiry, forged JWTs, logout revocation, rate limiting, CSRF protection, and startup validation.
