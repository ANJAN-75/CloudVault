# Authenticated dashboard tasks

Approve and implement one task at a time. Review the diff and record verification results before handing off for human review. See the [dashboard design](DASHBOARD_DESIGN.md).

## DASH-001 - Dashboard and user profile

| Item | Detail |
| --- | --- |
| Dependencies | Existing account route, session gate, user model, and landing theme. |
| Scope | Render the dashboard at `/account`. Add the stored name to the existing session response and show the read-only name and email with logout access. Preserve existing login and account navigation. |
| Acceptance criteria | An authenticated user sees their profile. An unauthenticated user is redirected to login. A temporary session error can be retried. The workspace matches the landing page on desktop and mobile. |
| Verification | Passed 73 backend tests, 44 frontend tests, frontend lint, and production build. Chrome verified login, session restoration, logout, signed-out redirects, keyboard order, and layouts at 1440 px and 375 px. |
| Completion status | Implemented and verified locally. Awaiting human review. |

## DASH-002 - Integrate the existing file upload

| Item | Detail |
| --- | --- |
| Dependencies | DASH-001 and the existing `/files/upload` route. |
| Scope | Embed the shared uploader in the protected dashboard. Retain the standalone route and expose confirmation to future file list and storage views. |
| Acceptance criteria | Signed-in users can upload from the dashboard. The same form supports selection, validation, progress, cancellation, and confirmation retry. Success and the confirmation callback follow backend verification. |
| Verification | Passed 46 frontend tests with mocked upload requests, lint, and production build. Chrome verified file selection on the dashboard, the standalone upload route, and layouts at 1440 px and 375 px. |
| Completion status | Implemented and verified locally. Awaiting human review. |

## DASH-003 - List the user's uploaded files

| Item | Detail |
| --- | --- |
| Dependencies | DASH-001, DASH-002, and the existing file model and session middleware. |
| Scope | Add `GET /api/files` and connect it to an accessible list with bounded pagination and loading, empty, error, and retry states. |
| Acceptance criteria | The list shows only confirmed uploads owned by the session user, newest first. It shows the filename, type, size, and date added. The response exposes only public fields and handles invalid cursors consistently. The list refreshes immediately after the dashboard confirms an upload. |
| Verification | Passed 75 backend tests against an isolated replica set, 48 frontend tests, frontend lint, and production build. Chrome verified the authenticated list after page refresh and layouts at 1440 px and 375 px. |
| Completion status | Implemented and verified locally. Awaiting human review. |

## DASH-004 - Delete files from the dashboard

| Item | Detail |
| --- | --- |
| Dependencies | DASH-003, the existing DELETE endpoint, and the existing cleanup worker. |
| Scope | Add a named confirmation dialog and wire the existing DELETE request. Refresh the list and distinguish queued cleanup from completion. |
| Acceptance criteria | Cancel leaves the file unchanged. Confirm submits once. The UI reports `202` as queued and `204` as complete, removes the file from the uploaded list after refresh, and shows retryable errors where appropriate. |
| Verification | Passed 75 backend tests with isolated MongoDB and mocked S3, 53 frontend tests, lint, and production build. Chrome verified the dialog, Cancel focus, Escape dismissal, pending cleanup feedback, and list refresh at desktop and mobile widths. |
| Completion status | Implemented and verified locally. Awaiting human review. |

## DASH-005 - Show storage totals

| Item | Detail |
| --- | --- |
| Dependencies | DASH-001, existing quota fields, and DASH-002 and DASH-004 for refresh after file actions. |
| Scope | Add `GET /api/files/quota` and display total, used, reserved, and available storage from the persisted counters. |
| Acceptance criteria | Each user sees their own current quota. Over-limit accounts show zero available bytes. Uninitialized quota has a retry state. Queued deletion keeps its charge until the worker releases it. |
| Verification | Passed 77 backend tests, 55 frontend tests, lint, and production build. Chrome verified login, reservation, confirmation, file listing after reload, deletion, worker quota release, automatic refresh, and logout at desktop and mobile widths. The browser run used isolated MongoDB and mocked S3. |
| Completion status | Implemented and verified locally. Awaiting human review. |
