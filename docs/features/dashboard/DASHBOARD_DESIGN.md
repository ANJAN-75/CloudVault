# Authenticated dashboard design

## Scope and repository fit

The dashboard gives signed-in users a read-only profile, access to the existing upload flow, a list of their confirmed uploads, deletion controls, and a storage summary. Reuse the existing React Router setup, session gate, shared API client, Express modules, and MongoDB models. Extend the upload workflow described in the [frontend design](../file-upload/FILE_UPLOAD_FRONTEND_DESIGN.md) and the quota and deletion behavior described in the [backend design](../file-upload/FILE_UPLOAD_DESIGN.md#storage-quota).

## Page and components

- Use `/account` as the dashboard so the existing login redirect and upload and logout links continue to work. Keep the profile read-only, showing the stored name and email. Show a session check, a retryable error, or the existing redirect to login as appropriate.
- Place the page and its profile and quota components under `frontend/src/features/dashboard/`. Keep file list and deletion components and API functions under `frontend/src/features/files/`. Embed the existing `FileUpload` inside the dashboard session gate. Keep `/files/upload` available as a direct entry point with a link back to the dashboard.
- Use the landing page as the visual reference for the wordmark, typography, dark background, color tokens, spacing, borders, icons, and motion. Reuse the local ChaiUI-derived `Button`, `Card`, `Progress`, and feedback components. Use a responsive list and a load-more action for file metadata. The deletion confirmation uses a native modal dialog with those same controls and tokens.
- Give the workspace one primary upload action. Keep the profile concise and the file list easy to scan. Use keyboard-accessible controls, readable layouts on narrow screens, and the existing reduced-motion rules.

### Upload confirmation

The dashboard and the standalone upload page share the file form and upload lifecycle. The optional `FileUpload` prop `onUploadConfirmed(fileId)` runs once per confirmed upload after the backend verifies it, including confirmation after a retry. The dashboard uses it to reload My files and storage usage. The `onQuotaChanged` callback refreshes quota after receiving upload permission or cancelling the attempt.

## API contracts

| Method and path | Contract | Status |
| --- | --- | --- |
| `GET /api/auth/session` | Returns `user.id`, `user.email`, and the stored `user.name` for the dashboard. The login response continues to return the ID and email. | Implemented in DASH-001. |
| `GET /api/files` | Returns `{ files, nextCursor }` for the signed-in owner. Each file includes `id`, `name`, `mimeType`, `size`, and `createdAt`. Send the returned value as `cursor` for the next page. `nextCursor` is `null` on the last page. | Implemented in DASH-003. |
| `DELETE /api/files/:id` | `202` means deletion was accepted and cleanup is pending. `204` means cleanup has finished. | Existing. |
| `GET /api/files/quota` | Returns `{ totalBytes, usedBytes, reservedBytes, availableBytes }` for the signed-in owner. | Implemented in DASH-005. |

### File listing

Filter MongoDB records by the session owner's ID and `uploaded` status. Sort newest first by creation time and ID with a compound index on owner, status, creation time, and ID. Return up to 20 files per page, validate the cursor, and project the public fields explicitly. Use the existing session middleware and `Cache-Control: no-store` on reads. The list works with confirmed legacy records that have their core metadata. Display the time the upload request created the record as “Date added” and label the count as files shown.

### Deletion

Show the filename in a confirmation dialog and focus Cancel first. Disable duplicate submissions while the request is active. Reuse the existing same-origin DELETE endpoint and preserve its HTTP status in the frontend. On `202`, show that cleanup is pending and refresh the list. On `204`, show completion and refresh the list. Keep network or API failures actionable in the dialog. If the result is uncertain, retry with the same file ID. A queued file leaves the uploaded list once the backend records it as `deleting`.

An accepted deletion resets the file list and invalidates the `['storage', userId]` query on the dashboard's shared TanStack Query client. Until the worker finishes, a storage read can still report the deleted file's bytes as used.

### Storage summary

Read the persisted `storageLimit`, `usedStorage`, and `reservedStorage` counters in one owner-scoped MongoDB read. Compute available bytes as `max(0, totalBytes - usedBytes - reservedBytes)`. A legacy account with uninitialized quota returns `503` and the dashboard shows a retry state. Display used and reserved storage separately. The cleanup worker releases charged bytes after verifying cleanup, so a `202` response can leave storage usage unchanged until the worker finishes. Refresh storage on dashboard entry, after relevant file actions, on window focus, and every 10 seconds while the dashboard is visible so completed worker operations can appear automatically.

## Verification

Use Vitest and Supertest against isolated MongoDB data for session and read APIs. Exercise cross-user isolation, pagination, response fields, quota states, and deletion status handling. Use frontend tests for session guarding, upload navigation, loading and empty states, deletion confirmation and retry, and storage refresh. Run frontend tests, lint, and build. Check desktop and mobile layout, keyboard focus, and reduced motion against the landing page. Use mocked S3 for automated checks.
