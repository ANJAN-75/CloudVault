# Backend authentication tasks

## AUTH-001

Migrate the existing Express auth backend to the approved module structure and technology stack.

| Item | Detail |
| --- | --- |
| Dependencies | Existing MongoDB/Mongoose collections and auth API. Approved bcrypt, Zod, Vitest, and Supertest dependencies. |
| Scope | JavaScript ES modules, separate Express composition and startup, feature routes/controller/service/validation, reusable auth middleware, validated environment variables, and backend auth tests. |
| Acceptance criteria | Existing auth API contracts, scrypt login, JWT cookies, opaque-session compatibility, logout revocation, origin checks, and rate limiting keep working. New registrations use bcrypt and Zod validation. |
| Verification | All 16 local Vitest/Supertest auth cases passed. Coverage includes logout revocation, a failed logout acknowledgement, rotation rollback, and the majority write concern sent on standalone revocation and rotation commit. Multi-node failover verification is pending. |
| Status | Implemented and verified locally. Awaiting human review. |
