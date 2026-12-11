# cloudVault

CloudVault is a private file storage project. See the [Phase 1 requirements](docs/REQUIREMENTS.md) and [technology stack](docs/TECH_STACK.md).

## Getting started

React serves the authentication pages. Express handles email and password authentication and signs session JWTs. The browser sends the JWT in an HTTP-only cookie. Mongoose connects the API to MongoDB, which stores the token hash so logout can revoke the session.

Use Node.js 22.12 or later and a MongoDB replica set or a sharded cluster. Login uses a transaction to replace sessions atomically. For local development, run these commands from a directory outside the repository.

```sh
mkdir cloudvault-mongo-data
mongod --dbpath cloudvault-mongo-data --bind_ip 127.0.0.1 --port 27018 --replSet cloudvault-dev
```

From a second terminal, initialize the replica set once and wait for it to become primary before starting the API.

```sh
mongosh "mongodb://127.0.0.1:27018/?directConnection=true" --eval "rs.initiate({ _id: 'cloudvault-dev', members: [{ _id: 0, host: 'localhost:27018' }] })"
```

Copy `backend/.env.example` to `backend/.env`. For the local replica set above, set `MONGODB_URI=mongodb://localhost:27018/?replicaSet=cloudvault-dev`. For MongoDB Atlas, set `MONGODB_URI` and `MONGODB_DATABASE` for your cluster. Run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` twice to generate separate values for `JWT_SECRET` and `PASSWORD_PEPPER`. Set them in `backend/.env` and retain the password pepper across restarts and deployments because it is required to verify bcrypt passwords. Restart Express after changing these settings. Start the API from the repository root.

```sh
cd backend
npm install
npm run dev
```

In a second terminal, start the frontend from the repository root.

```sh
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` for the public landing page. Register with a name, email, and password at `/register`. Log in at `/login` to open the protected dashboard at `/account`, which displays your name and email. Use the dashboard's **Log out** link to open the confirmation page. Email ownership verification remains a Phase 1 requirement before enabling file notifications.

CloudVault defaults to dark mode. Use the Sun or Moon button in the page header to change the theme. The browser remembers your selection across page loads and sign-in changes.

Run `npm run lint` and `npm run build` from `frontend`. For production, set `NODE_ENV=production` and `APP_ORIGIN` to your public HTTPS origin. Route `/api` to Express and serve `index.html` for direct visits to frontend routes. If Express is behind a reverse proxy, set `TRUST_PROXY` to the trusted proxy address or subnet so the API can rate-limit by client IP.

To upload a file, sign in and use the **File upload** card on the dashboard, or open `/files/upload`. Choose or drop a single PDF, JPG, PNG, or TXT file up to 25 MiB. **Upload file** sends the raw file directly to S3 and displays progress. The page shows **Preparing upload...** while requesting permission, then enables **Cancel upload** once the backend returns a file ID. Cancellation stops an active transfer and requests cleanup. The page shows **Verifying upload** until the backend confirms the file. If verification fails temporarily, **Retry confirmation** checks the same file without transferring it again. Run `npm test` from `frontend` for the Node regression tests and the Vitest/React Testing Library dashboard and upload suites. Both suites use mocked requests and run without AWS credentials.

The dashboard's **My files** section shows your confirmed uploads, newest first by date added. The list refreshes when an upload is confirmed. Choose **Load more** to show the next page. To remove a file, select its **Delete** button and confirm the filename. The file leaves the list once the backend accepts deletion. The dashboard reports when storage cleanup is still pending.

**Storage overview** shows your total, used, reserved, and available storage from `GET /api/files/quota`. Upload actions and deletion trigger a refresh. While the dashboard is visible, it also checks every 10 seconds so the worker's completed cleanup can appear without a page reload.

## File storage configuration

The backend S3 integration uses `AWS_S3_BUCKET=cloudvault-storage-dev-2026` for local development and requires `AWS_REGION` to match that bucket's actual region. Configure AWS credentials through the SDK's default provider chain. The optional environment credential placeholders in `backend/.env.example` can stay blank when using a role or another provider. Use temporary credentials in production and keep real credentials outside version control.

Set the S3 region and bucket before starting the backend. A signed-in client can send `{ fileName, mimeType, size }` as same-origin JSON to `POST /api/files/upload-url` and receive `{ fileId, uploadUrl, expiresIn, headers }`. `expiresIn` reports whole seconds remaining in the signed URL when the API prepares the response. Send the original file directly to S3 with a PUT and the returned headers.

For browser uploads, S3 CORS must allow each approved frontend origin, the `PUT` method, and the `Content-Type` and `If-None-Match` request headers. The browser sets the signed `Content-Length` from the file body. See the [file upload design](docs/features/file-upload/FILE_UPLOAD_DESIGN.md#security-and-recovery) for CORS and browser verification requirements.

Confirm the upload by sending a same-origin authenticated `POST /api/files/:id/complete` with an empty body. Use the returned `fileId` in the path. The API verifies the stored object's size and declared MIME metadata and returns `{ fileId, status: "uploaded" }`. If confirmation fails temporarily, retry it with the same file ID. See the [file upload design](docs/features/file-upload/FILE_UPLOAD_DESIGN.md) for expiry and error behavior.

### Recover and reconcile uploads

If the S3 PUT times out, returns a conflict, or its result is uncertain, try confirmation with the same file ID first. A `503` during confirmation also calls for retrying the same ID. If S3 confirms absence and the upload URL has expired, request a new upload URL and file ID. A metadata mismatch is terminal for that attempt.

### Storage quota setup

Set `DEFAULT_STORAGE_LIMIT_BYTES` to a nonnegative integer. The default is `1073741824` bytes (1 GiB). The default is applied to new users and legacy users without an existing limit during backfill. Existing per-user limits are stored on the user record and can be changed through authorized database administration. A limit below current usage blocks new reservations while allowing deletions. The upload API returns `409` when the available quota cannot cover the requested size.

Use authenticated, same-origin `POST /api/files/:id/cancel` for an unfinished upload and `DELETE /api/files/:id` for a confirmed file. The API returns `202` while storage cleanup is pending and `204` once it is finished. Retry with the same ID. Cancellation and deletion retain the affected quota until the worker verifies that the key cannot accept a replay and that the payload has been removed. Abandoned uploads become eligible when the existing 24-hour confirmation deadline ends.

For existing data, pause file mutations, legacy cleanup jobs, and registration on any instance still running the old code. Confirm that the MongoDB database and bucket are paired and audit for S3 payloads without a matching file record. Run the preview first and investigate failed users before proceeding. The script verifies legacy uploaded objects and retains a conservative reservation for unresolved attempts. Apply is atomic per user and can be rerun. Users whose migration is incomplete receive `503` for new reservations and file mutations that require accounting.

```sh
cd backend
node --env-file-if-exists=.env scripts/migrate-storage-quota.js
node --env-file-if-exists=.env scripts/migrate-storage-quota.js --apply
```

Start the worker as a separately supervised process after authorizing its AWS role and verifying live conditional operations. The worker and migration scripts require MongoDB and S3 settings. Keep auth secrets in the API environment. Scope the worker role to the application object prefix and its bucket. The worker needs object HEAD and conditional PUT, bucket versioning lookup, and permission to distinguish a missing object from denied access. Versioned or suspended buckets also need version listing and deletion of exact versions. Keep the API's signing identity create-only. [AWS conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html) · [AWS HeadObject permissions](https://docs.aws.amazon.com/AmazonS3/latest/API/API_HeadObject.html)

```sh
node --env-file-if-exists=.env scripts/storage-quota-worker.js
```

The worker claims small batches from MongoDB and retries failed work. It leaves a zero-byte marker at each closed key, so a create-only PUT that is still usable cannot refill it. Exclude these markers from lifecycle deletion and ensure normal application credentials cannot remove them. Markers and file records consume object and database metadata. The byte quota covers file payloads. For an authorized one-record reconciliation, run `node --env-file-if-exists=.env scripts/reconcile-upload.js --apply-quota FILE_ID`. The legacy preview/apply form operates on pre-migration records only.

### Manual S3 smoke test

After explicit approval for a live write, run these commands from the repository root. Set `AWS_S3_BUCKET` to `cloudvault-storage-dev-2026` and `AWS_REGION` to that bucket's actual region through the backend environment configuration. Use an approved identity with `s3:PutObject` and `s3:GetObject` access limited to `smoke-tests/*`.

```sh
cd backend
node --env-file-if-exists=.env scripts/test-s3.js --execute
```

The script creates one small object at a fresh `smoke-tests/<uuid>.txt` key using a create-only PUT. It checks the size, content type, and test marker using HEAD and exits with a nonzero status on failure. It prints the exact key and the version ID when S3 returns one.

The script leaves the object for manual cleanup. After separate approval to delete it, verify that the exact key is under `smoke-tests/` and that its `cloudvault-smoke-test-id` metadata matches the UUID in the key. Delete only that verified object. In a versioned bucket, target the exact version ID so cleanup removes that version. If PUT failed or its outcome is uncertain, verify the marker before authorizing any cleanup. [AWS object-version cleanup](https://docs.aws.amazon.com/AmazonS3/latest/userguide/DeletingObjectVersions.html)

## Auth tests

The tests default to a local MongoDB replica set on `127.0.0.1:27017`. Set `TEST_MONGODB_URI` if your local replica set uses another address. For the setup above, run `$env:TEST_MONGODB_URI = 'mongodb://localhost:27018/?replicaSet=cloudvault-dev'` in PowerShell, or `export TEST_MONGODB_URI='mongodb://localhost:27018/?replicaSet=cloudvault-dev'` in a POSIX shell. From `backend`, run all cases in order or select a case by its number.

```sh
npm test
npm test -- -t "^01 "
```

Vitest and Supertest exercise the Express app using a uniquely named local test database. The runner removes that database when it finishes and supplies its own app configuration.

The same command also runs file storage and upload API tests. These use isolated MongoDB databases, fake S3 responses, and offline signing with disposable test credentials.

Check the browser flow with the app running against a test database.

1. Open `/register`. Check that Name, Email address, and Password are required.
2. On `/register` and `/login`, type a password and select **Show**, then **Hide**. The value should stay the same and neither click should submit the form.
3. Register a test account and check that the browser opens `/login`. Log in and check that the dashboard displays the name, initials, and email. Reload `/account` and check that the session still restores.
4. Open `/logout` and confirm. The browser should return to `/login`, and revisiting `/account` should send you back to login. The landing page at `/` remains publicly accessible.

## Working with coding agents

| Agent | Project instructions |
| --- | --- |
| Codex | Reads [AGENTS.md](AGENTS.md). See [CODEX.md](CODEX.md) for the Codex entry note. |
| Cursor | Reads [AGENTS.md](AGENTS.md) from the workspace root. |
| Claude Code | Loads [CLAUDE.md](CLAUDE.md), which imports [AGENTS.md](AGENTS.md). |
| Other agents | Use [AGENTS.md](AGENTS.md). If the tool needs an explicit pointer, ask it to read `README.md` and `AGENTS.md` before making changes. |
