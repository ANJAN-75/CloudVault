# Authenticated file upload frontend design

## Repository fit

The current frontend uses React, Vite, a manual route switch in `src/auth/Auth.jsx`, an auth-specific request wrapper, and an account page that calls `GET /api/auth/session` to check the session. Vite proxies same-origin `/api` requests. There is currently no shared session guard, shared API client, React Router setup, Tailwind or shadcn UI setup, TanStack Query, React Hook Form, Zod, or frontend component test runner.

Build the feature under `src/features/files/` using the approved frontend stack after a scoped foundation task is approved. Introduce routing and shared API and session hooks incrementally. Reuse the existing auth endpoint and redirect behavior, and preserve login, registration, logout, and account screens and their contracts. Keep broader auth UI migration separate.

## Page and components

Add a protected `/files/upload` route and an entry point from the authenticated account page. During session lookup, show a loading state. For `401`, redirect to `/login`. For temporary session lookup errors, show a retryable error. The backend authorizes each request independently.

| File | Responsibility |
| --- | --- |
| `pages/UploadPage.jsx` | Host the authenticated upload UI. |
| `components/FileUpload.jsx` | Render the form, transfer status, and retry actions. |
| `components/FileDropzone.jsx` | Accept one file via a labeled keyboard-accessible picker or drag-and-drop. |
| `components/UploadProgress.jsx` | Show bytes sent and progress where available, with accessible status changes and a separate verification state. |
| `schemas/file.schema.js` | Mirror the backend's metadata rules with Zod. |
| `hooks/useFileUpload.js` | Coordinate initiation, XHR transfer, and confirmation. |
| `api/file.api.js` | Call file endpoints via the shared API client and perform the direct XHR transfer. |

Use React Hook Form for selected-file validation and submission. Use TanStack Query for session state and confirmation mutations. Keep the signing response in the upload hook for the transfer so it never enters a mutation cache. Keep progress and the XHR handle local to the feature. Use approved Tailwind and shadcn components where they fit accessible controls and feedback.

## Browser workflow

1. Accept a single file and show its name and size. Reject empty, oversized, disallowed, or mismatched metadata before calling the API. The file picker filter helps selection. The backend validates independently.
2. On submit, send `{ fileName, mimeType, size }` to `POST /api/files/upload-url` using same-origin session cookies. Prevent repeat submissions while an attempt is active.
3. Use `XMLHttpRequest` to PUT the original `File` directly to the returned S3 URL. Apply the returned `Content-Type` and `If-None-Match` headers. Leave `Content-Length` to the browser and keep `withCredentials` false. Exclude application cookies, authorization headers, and request interceptors from the S3 transfer. Attach upload progress listeners and handle preflight through the approved S3 CORS configuration. [MDN XMLHttpRequest upload events](https://developer.mozilla.org/en-US/docs/Web/API/XMLHttpRequest/upload)
4. After the transfer succeeds, request `POST /api/files/:id/complete` with the app session. Display “Verifying upload” during confirmation and report success only after the backend confirms it.
5. Release progress listeners and abort outstanding browser work on unmount. If a transfer result is uncertain after a network interruption or an S3 conflict, keep the file ID in memory and try confirmation before issuing another URL.

## Failure and retry behavior

| Situation | UI behavior |
| --- | --- |
| Invalid file | Show the relevant field error and allow a new selection. |
| API session expires | Redirect on API `401`. An S3 authorization error gets upload-specific guidance. |
| Expired URL or definite unsuccessful upload | Check confirmation first when an object might exist. A confirmation `410` or a confirmed absence after a failed transfer can lead to a new attempt with a new ID and key. |
| Confirmation request fails temporarily | Keep the file ID and offer “Retry confirmation” for that attempt. A confirmation `409` means S3 reported no object. A `503` means verification was unavailable. |
| Attempt is terminal | On confirmation `422`, explain that the upload could not be completed and offer an explicit new attempt. |
| Rate limit | Use `Retry-After` when available and avoid automatic retry loops. |

Render file names as text. Use a labeled progress element and announce major state changes politely. Keep the picker and retry controls keyboard accessible. The page supports one upload at a time, with no resume after a reload and no multipart transfer.

See the [backend API and lifecycle](FILE_UPLOAD_DESIGN.md#api-and-lifecycle) and [frontend tasks](FILE_UPLOAD_FRONTEND_TASKS.md).
