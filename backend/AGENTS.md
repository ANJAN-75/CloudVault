# VaultFlow backend contributor guide

Follow the [root contributor guide](../AGENTS.md), the [approved stack](../docs/TECH_STACK.md), and the [backend architecture](../docs/ARCHITECTURE.md#backend). Review the relevant feature design and task before proposing changes.

## Structure

- Use JavaScript ES modules in the target feature-based Express modular monolith.
- Put endpoints in feature route files, Zod schemas in validation files, HTTP handling in controllers, business logic in services, and Mongoose schemas in their owning modules.
- Put reusable middleware in `src/middlewares/`, generic helpers in `src/utils/`, external service clients in `src/integrations/`, and validated environment configuration in `src/config/`.
- Compose the Express app and centralized error handler in `src/app.js`. Keep connection setup and server startup in `src/server.js`. Preserve existing API response shapes unless a change is approved.
- Prefer async/await and focused functions. Keep dependencies directed toward services, models, or integrations and avoid circular imports.

## Security

- Validate untrusted input with Zod. Use bcrypt for new password hashes and preserve verification of existing scrypt credentials as described in the [auth design](../docs/features/auth/AUTH_DESIGN.md).
- Exclude password hashes from API responses. Verify JWT signature and expiry, use HTTP-only cookies with the Secure attribute in production, and protect cookie-authenticated state changes from CSRF.
- Rate-limit authentication endpoints. Enforce role and resource ownership checks on the backend wherever the route requires them.
- Use isolated databases for tests. Use Vitest for approved unit and integration tests and Supertest for HTTP coverage. Cover success, validation failures, authentication, authorization, and edge cases.

Run `npm test` from `backend/`. The [README](../README.md#auth-tests) documents how to run the suite and select an individual case.
