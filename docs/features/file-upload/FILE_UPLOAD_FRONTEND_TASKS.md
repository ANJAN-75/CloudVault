# Authenticated file upload frontend tasks

These tasks are proposed. Approve and implement one task at a time. Record actual verification results and obtain human review before marking a task complete. See the [frontend design](FILE_UPLOAD_FRONTEND_DESIGN.md).

## FILE-UPLOAD-FE-001 — Frontend foundation for the protected route

| Item | Detail |
| --- | --- |
| Description | Provide the smallest shared routing, session, API, styling, and test foundations required by the upload feature. |
| Dependencies | Approved design and explicit approval for dependency installation and scoped frontend architecture adoption. |
| Scope | Wire React Router while keeping existing route behavior, add the reusable session guard and same-origin client, and set up the approved UI, form, query, and test dependencies required by this feature. |
| Acceptance criteria | Existing auth screens and URLs still work. The guard handles loading, authenticated, unauthorized, and retryable states. The API client preserves backend error and status handling and sends cookies only to the application API. A frontend test command is documented. |
| Verification | Run frontend lint and build, verify login, logout, registration, and account navigation, and test session guard behavior with Vitest and React Testing Library. |
| Completion status | Proposed, pending implementation approval. |

## FILE-UPLOAD-FE-002 — Protected upload page and file selection

| Item | Detail |
| --- | --- |
| Description | Add the protected upload page and accessible file selection and validation. |
| Dependencies | FILE-UPLOAD-FE-001 and approved metadata limits in FILE-UPLOAD-BE-001. |
| Scope | Account link, protected route, form, dropzone, file schema, and selected-file display. |
| Acceptance criteria | Only authenticated users can reach the upload UI. Users can select one accepted file by keyboard or drop, see its name and size, and correct validation errors. The UI blocks invalid submissions. |
| Verification | Test file selection, drag and drop, unsupported types, mismatched metadata, empty and oversized files, and unauthorized route access. Run lint and build. |
| Completion status | Proposed, pending implementation approval. |

## FILE-UPLOAD-FE-003 — Direct transfer, progress, and confirmation

| Item | Detail |
| --- | --- |
| Description | Wire the signed upload flow and its success and retry states. |
| Dependencies | FILE-UPLOAD-FE-002 and FILE-UPLOAD-BE-003. |
| Scope | File API functions, XHR transfer, progress component, lifecycle hook, confirmation, and retry UI. |
| Acceptance criteria | Browser sends the raw file to S3 with the signed headers and no app auth. Progress and verification are distinct. Success requires backend confirmation. Retry confirmation uses the existing ID and a new transfer attempt requests a new ID only when needed. Never persist a signing URL. |
| Verification | Mock application requests and XHR in Vitest and React Testing Library. Cover progress, successful upload and confirmation, expired URL, transfer interruption, authentication expiry, transient confirmation failure, repeated clicks, and unmount. Run lint and build. Verify real S3 interoperability only under FILE-UPLOAD-BE-004. |
| Completion status | Proposed, pending implementation approval. |
