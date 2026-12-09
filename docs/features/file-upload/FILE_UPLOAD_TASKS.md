# Authenticated file upload backend tasks

Approve and implement one task at a time. Local verification uses an isolated MongoDB replica set, mocked AWS operations, and offline signing. Obtain human review before marking a task complete. See the [backend design](FILE_UPLOAD_DESIGN.md).

## FILE-UPLOAD-BE-001 — File model and S3 integration

| Item | Detail |
| --- | --- |
| Description | Add the storage and configuration needed to sign and inspect a private upload. |
| Dependencies | Approved design, explicit approval to install the two AWS SDK packages, existing Mongoose connection and Zod configuration. |
| Scope | File model and indexes, S3 client and injected adapter, configuration validation, placeholder environment example, and setup documentation. |
| Acceptance criteria | Validate required bucket and region while preserving credential-chain behavior. Enforce file fields and key uniqueness on the existing connection. Sign the assigned key for 300 seconds with create-only, exact size, and content-type headers. Surface safe HEAD outcomes and avoid logging URLs or credentials. |
| Verification | Use a fake signer and stubbed S3 commands to check generated inputs and metadata mapping. With disposable signing credentials and no network, inspect signed headers and expiry. Verify file schema and indexes against an isolated test database. Confirm auth-only app tests can run without AWS credentials. |
| Completion status | Implemented and verified locally. AWS permissions and bucket settings remain pending live verification. |

## FILE-UPLOAD-BE-002 — Protected upload initiation

| Item | Detail |
| --- | --- |
| Description | Create a pending file for a verified user and return its upload permission. |
| Dependencies | FILE-UPLOAD-BE-001 and the existing auth service, origin middleware, and error handler. |
| Scope | File router, controller, initiation service, Zod validation, and user-based rate-limit support. Wire the router with shared auth dependencies. |
| Acceptance criteria | Require a valid session and origin, validate declared metadata, derive ownership and keys on the server, enforce limits, and return the designed `201` contract. Each initiation has a unique key. Database failure issues no URL. Signing failure returns a safe error and leaves a failed or reconcilable record. Existing auth endpoints keep their contracts. |
| Verification | Vitest and Supertest cover unauthenticated and wrong-origin requests, metadata, rate limits, key generation, ownership, signing and database failures, and cache controls against isolated MongoDB and mocked AWS operations. Delayed signing tests also verify the remaining lifetime and withholding expired URLs. |
| Completion status | Implemented and verified locally. Browser uploads against S3 remain pending live verification. |

## FILE-UPLOAD-BE-003 — Idempotent upload confirmation

| Item | Detail |
| --- | --- |
| Description | Verify S3 metadata and safely transition pending files to uploaded. |
| Dependencies | FILE-UPLOAD-BE-002. |
| Scope | Completion endpoint and state transitions, including expiry and retry responses. |
| Acceptance criteria | Query by owner and file ID before contacting S3, verify expected size and MIME type, and apply a conditional update. Repeating a successful confirmation returns the same result. Transient S3 and MongoDB failures allow retries. Missing, mismatched, expired, and unauthorized cases follow the design. |
| Verification | Use Vitest and Supertest with an isolated database and mocked S3. Cover success, missing object, permission denial, size and MIME mismatch, unauthorized ID, concurrent and repeated confirmations, deadline, and a retry after a database update failure. Verify existing auth cases and ensure automated runs use no real AWS credentials. |
| Completion status | Implemented and verified locally with mocked S3 metadata, concurrent confirmation, and retry tests. Live S3 verification is pending. |

## FILE-UPLOAD-BE-004 — Storage readiness and operational handoff

| Item | Detail |
| --- | --- |
| Description | Verify the signed upload behavior and document how operators reconcile abandoned uploads. |
| Dependencies | FILE-UPLOAD-BE-003, FILE-UPLOAD-FE-003, approved browser coverage, and explicit authorization for live AWS testing and any bucket or IAM changes. |
| Scope | Review operator-provided region, private bucket settings, IAM and CORS. Run a smoke test with isolated test keys and document manual recovery. |
| Acceptance criteria | Confirm a browser can send the signed size, altered sizes are rejected, replay cannot replace the object, exact-origin CORS works, the application completes the upload, and no credentials or URLs appear in application logs. Record the missing-key behavior under the approved IAM policy and an owner for orphan reconciliation. |
| Verification | Separately approved live run with approved frontend origins and supported browsers, followed by an explicitly authorized disposition of test objects. Record results and limitations before release. |
| Completion status | Manual smoke test and cleanup tooling implemented and verified locally with mocks. Live AWS and browser checks require separate approval. |

The latest local backend run for FILE-001 through FILE-010 passed 73 tests across 8 test files, including 16 auth cases. The Phase 1 review still requires live storage verification before release.
