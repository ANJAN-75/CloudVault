# Authenticated file upload backend design

## Scope and repository fit

This proposal covers a single new file upload and its confirmation. Listing, replacement, rename, download, sharing, user-facing deletion, folders, multipart uploads, subscription plans, AI processing, Lambda, SNS, and SES are outside this increment. The broader Phase 1 notification requirement still applies. A future event consumer must reconcile object creation with a confirmed file operation before it publishes a notification.

The [storage quota increment](#storage-quota) adds upload cancellation, user-facing deletion, and automated reconciliation to the original upload flow.

- Reuse the MongoDB connection created in `backend/src/config/database.js` and register the file model on that connection. Keep the native session and rate-limit stores and the existing authentication contracts.
- Reuse `requireSession`, `requireAppOrigin`, and the centralized error handler. Compose a shared auth service instance for the auth and file routers when wiring the feature. Use `req.user.id` as the owner after server-side session verification.
- Keep app composition in `app.js` and live dependency construction in `server.js`. Inject the S3 adapter so existing Vitest and Supertest tests can exercise HTTP requests without AWS credentials. Keep upload JSON within the existing Express body limit.
- Add `modules/file/file.model.js`, `file.routes.js`, `file.controller.js`, `file.service.js`, and `file.validation.js`. Routes chain origin, session, rate limit, and validation middleware. Controllers translate HTTP input into service calls. The service owns state and authorization. Add `integrations/aws/s3.client.js` for client initialization and `s3.service.js` for signing and object metadata inspection.

## Upload limits and validation

| Input | Proposed policy |
| --- | --- |
| File count and size | One file per request, from 1 through 26,214,400 bytes (25 MiB), expressed as an integer. |
| Name | Trim outer whitespace and accept 1–255 characters. Reject control characters, path separators, and the names `.` and `..`. Store it for display only. |
| Declared type and extension | Allow PDF (`.pdf`), JPEG (`.jpg`, `.jpeg`), PNG (`.png`), and plain text (`.txt`) with their corresponding MIME types. Match extensions case-insensitively. Reject missing or mismatched types. |
| Signing lifetime | Issue a URL for 300 seconds. Temporary credentials can shorten the effective lifetime. |
| Rate limit | Start with 10 URL requests and 30 confirmations per authenticated user per 15-minute fixed window. Use separate counters and `Retry-After` on `429`. Keep auth rate limiting independent. |

Declared MIME type and extension restrict permitted requests. Matching S3 metadata verifies consistency with the signed request. The payload remains untrusted because this phase does no content inspection or malware scanning. Keep files private and review how future download or preview features serve them.

## Configuration and storage

Validate `AWS_REGION` and `AWS_S3_BUCKET` through the existing backend Zod configuration. Use the bucket's actual region supplied by the operator and the existing development bucket `cloudvault-storage-dev-2026`. The production entry point requires the S3 settings when upload routes are enabled. Tests supply nonsecret values and an injected adapter. Use the AWS SDK default credential provider chain. `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` are optional environment-provider inputs and should appear only as blank placeholders in `.env.example`. Prefer temporary credentials and IAM roles in production. Never copy credential values into application config responses or logs.

Use the `files` collection with an ObjectId `_id`, required ObjectId `userId`, required `originalName`, `objectKey`, `mimeType`, integer `size`, and required `status` in `pending`, `uploaded`, or `failed`. Use Mongoose timestamps for `createdAt` and `updatedAt`, and persist `uploadExpiresAt` and `confirmationDeadlineAt` for the pending attempt. Index `userId` and enforce a unique index on `objectKey`. Retain the metadata until orphan reconciliation can finish.

Build a new key for each initiation as `users/{authenticatedUserId}/{randomUUID}`. The prefix organizes objects. MongoDB ownership checks authorize access. Accept only name, size, and MIME type from the browser. Derive the object key and owner on the server.

## API and lifecycle

Both routes use cookie authentication and exact application-origin checks. Send `Cache-Control: no-store` and use the shared `{ error }` error shape. Keep signing URLs and upstream error details out of logs and responses other than the successful initiation response.

### POST /api/files/upload-url

Accept `{ fileName, mimeType, size }`. Generate the key, persist a pending record, and sign a raw S3 PUT. Return `201` with `{ fileId, uploadUrl, expiresIn, headers }`. `headers` supplies the exact `Content-Type` and `If-None-Match` values the browser sets. The browser supplies its own `Content-Length` from the selected file body. Configure the signer to bind all three headers and verify the generated signed-header list before returning permission. If the database insert fails, issue no URL. If signing fails after the insert, attempt a conditional update to `failed` and return a generic `503`. A failed update leaves a pending record for reconciliation.

`expiresIn` is the remaining signed lifetime in whole seconds when the API prepares the response. If signing leaves less than one whole second, the API withholds the URL and follows the signing failure path. Temporary credentials can shorten the effective lifetime.

### POST /api/files/:id/complete

1. Validate the identifier and look up the record by both `_id` and `userId`. Return `404` for unknown or other-user IDs before contacting S3. A malformed ID returns `400`.
2. An uploaded record returns `200` with `{ fileId, status: "uploaded" }` even after URL expiry. A failed record returns `422`. For a pending record, allow confirmation for 24 hours from initiation. A new upload attempt after that window receives a new ID and key.
3. Call `HeadObject` for the stored bucket and key. Compare `ContentLength` and `ContentType` with the stored values. Use a conditional database update scoped to ID, owner, pending status, and the confirmation deadline to move a matching record to `uploaded`. If concurrent requests race, read back the winning state and return the same success when it is uploaded.
4. When S3 confirms that the object is missing, return `409` while the URL is usable and `410` after URL expiry. If the object exists after URL expiry but within the confirmation window, continue verification. Once the confirmation window ends, return `410` for pending records. Leave them available for reconciliation.
5. Mark a metadata mismatch as `failed` with a conditional update and return `422`. Treat an S3 `403`, timeout, or upstream failure as unverifiable and return a generic retryable `503`. Leave the record pending. When MongoDB fails after a valid HEAD, return a generic transient failure and let the client repeat confirmation for the same ID. The next request can verify the same object or observe a previously committed update.

S3 can return `403` for a missing key when the caller lacks `s3:ListBucket`. Keep ambiguous responses retryable and verify whether the approved IAM policy produces a reliable `404` for missing keys. [AWS HeadObject API](https://docs.aws.amazon.com/AmazonS3/latest/API/API_HeadObject.html)

## PUT versus POST

| Option | Size enforcement at S3 | Replay and browser behavior |
| --- | --- | --- |
| Presigned PUT, recommended | Bind the validated exact `Content-Length` in the signature. Confirm size again through HEAD. | Sign `If-None-Match: *` to permit creation only. Send the original `File` as a raw XHR body. JavaScript cannot manually set `Content-Length`. |
| Presigned POST | A signed policy supports `content-length-range` and exact key and content-type conditions. | A browser sends form fields and a file. Protecting a confirmed object would require a revised design, such as staging followed by an immutable final key. Adoption would add `@aws-sdk/s3-presigned-post` and change the proposed signing response. |

Before release, an explicitly approved real-S3 smoke test must verify that each supported browser sends the signed exact length, altered sizes are rejected, and replay cannot replace an existing object. If browser compatibility prevents exact enforcement, seek approval for a revised design. HEAD validation alone detects an oversized upload after S3 has accepted the bytes. [AWS conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html) · [AWS POST policy](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sigv4-HTTPPOSTConstructPolicy.html) · [AWS SDK presigner](https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/Package/-aws-sdk-s3-request-presigner/) · [MDN forbidden request headers](https://developer.mozilla.org/en-US/docs/Glossary/Forbidden_request_header)

## Security and recovery

- Keep Block Public Access enabled. Scope runtime IAM permissions to `s3:PutObject` and `s3:GetObject` for the application object prefix. Review whether server-side missing-object detection justifies any bucket-level list permission. Leave cleanup deletion to a separately authorized operator or role.
- Configure S3 CORS manually after approval. Allow exact approved frontend origins, PUT, and the headers needed by the verified request, initially `Content-Type` and `If-None-Match`. Application origin validation remains separate from S3 CORS. Presigned URLs are bearer capabilities that can be used outside the browser. [AWS CORS troubleshooting](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cors-troubleshooting.html) · [AWS presigned URL guidance](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)
- Keep the existing object in place through the signing window. While it exists, replay of a conditional PUT cannot overwrite it. Treat a network failure or S3 `409`/`412` as an uncertain write and try confirmation by the same ID before asking the user to re-upload.
- Reconcile invalid and abandoned attempts manually under separate approval until cleanup automation has its own design. After the confirmation deadline and a grace period for in-flight uploads, claim an eligible pending record by conditionally marking it failed. Re-read status before deleting and never select uploaded records. Retain identifiers for a follow-up check for late objects and record the outcome before purging metadata. Avoid a TTL or prefix-wide S3 lifecycle rule that could discard ownership evidence or valid uploads. A request that began before URL expiry can still be in flight. [AWS presigned URL expiration](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)
- Log operation outcome and safe correlation identifiers. Monitor signing errors, HEAD failures, rejection counts, and unresolved pending attempts. Keep URL query strings, raw AWS errors, secrets, and file contents out of application telemetry.

## Open decisions

- Confirm the actual development bucket region, approved browser origins, and deployed IAM permissions before any separately approved S3 smoke test.
- Review the initial file types, limits, confirmation window, and cleanup ownership before implementation. Confirm which browsers the release gate covers.
- Confirm the scope of approved frontend tooling adoption and the rollout point for the broader Phase 1 notification integration.

## Storage quota

- Users have a persisted limit, used bytes, and reserved bytes. A MongoDB transaction reserves bytes and creates the upload record before permission is issued. Completion verifies the exact S3 byte length and moves reserved bytes to used in the same transaction as the file status update.
- A file record tracks its original bucket, accounted bytes, and whether accounting is reserved, used, or released. An owner can cancel an unfinished upload or queue deletion of a confirmed file. A worker also claims abandoned attempts after their confirmation deadline. Expiry does not select confirmed files.
- Before releasing bytes, the worker conditionally occupies the same object key with a zero-byte marker. This removes the current payload and blocks replay of create-only upload permissions. For versioned buckets, it removes exact historical object versions at that key and verifies the marker still owns the current version. Keep markers outside deletion lifecycle rules.
- MongoDB leases let another worker resume after a crash. S3 work takes place outside the database transaction. A verified marker can be retried, and a transaction releases counters only for the claimed accounting state. Ambiguous S3 results retain the charge and retry.
- Legacy counters are initialized once per user with file mutations paused. The migration verifies existing uploaded objects and conservatively accounts for unresolved attempts. See the [storage quota setup](../../../README.md#storage-quota-setup) for operational steps.

See [backend tasks](FILE_UPLOAD_TASKS.md) and the [frontend design](FILE_UPLOAD_FRONTEND_DESIGN.md).
