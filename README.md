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

Open `http://localhost:5173`. Register with a name, email, and password at `/register`. Log in at `/login` and confirm logout at `/logout`. The account page at `/` requires a valid session. Email ownership verification remains a Phase 1 requirement before enabling file notifications.

Run `npm run lint` and `npm run build` from `frontend`. For production, set `NODE_ENV=production` and `APP_ORIGIN` to your public HTTPS origin. Route `/api` to Express and serve `index.html` for direct visits to frontend routes. If Express is behind a reverse proxy, set `TRUST_PROXY` to the trusted proxy address or subnet so the API can rate-limit by client IP.

## File storage configuration

The backend S3 integration uses `AWS_S3_BUCKET=cloudvault-storage-dev-2026` for local development and requires `AWS_REGION` to match that bucket's actual region. Configure AWS credentials through the SDK's default provider chain. The optional environment credential placeholders in `backend/.env.example` can stay blank when using a role or another provider. Use temporary credentials in production and keep real credentials outside version control.

Set the S3 region and bucket before starting the backend. A signed-in client can send `{ fileName, mimeType, size }` as same-origin JSON to `POST /api/files/upload-url` and receive `{ fileId, uploadUrl, expiresIn, headers }`. Send the original file directly to S3 with a PUT and the returned headers.

Confirm the upload by sending a same-origin authenticated `POST /api/files/:id/complete` with an empty body. Use the returned `fileId` in the path. The API verifies the stored object's size and declared MIME metadata and returns `{ fileId, status: "uploaded" }`. If confirmation fails temporarily, retry it with the same file ID. See the [file upload design](docs/features/file-upload/FILE_UPLOAD_DESIGN.md) for expiry and error behavior.

### Recover and reconcile uploads

If the S3 PUT times out, returns a conflict, or its result is uncertain, try confirmation with the same file ID first. A `503` during confirmation also calls for retrying the same ID. If S3 confirms absence and the upload URL has expired, request a new upload URL and file ID. A metadata mismatch is terminal for that attempt.

Operators can preview reconciliation for one file ID. Verify that the configured MongoDB database and S3 bucket belong to the same deployment. The preview reads the record and S3 metadata. It requires no delete permission.

```sh
cd backend
node --env-file-if-exists=.env scripts/reconcile-upload.js FILE_ID
```

Only a pending or failed record at least one hour past both the upload URL expiry and confirmation deadline is eligible. After separate authorization to apply cleanup, pass the same file ID and the `reviewedObject` value from the preview to the command. Use a separately authorized identity with permission to delete the reviewed object or version.

```sh
node --env-file-if-exists=.env scripts/reconcile-upload.js FILE_ID --apply REVIEWED_OBJECT
```

Apply claims a pending record as failed, rechecks eligibility, and deletes only the reviewed version or current object with a matching ETag. It retains MongoDB metadata. Record the reported outcome and file ID for follow-up. For `unavailable`, resolve the access or network issue and retry the same command. For `changed` or `delete-marker`, review the current object or version history before any further deletion. Run a fresh preview later to check for objects that arrived after cleanup. [AWS conditional deletes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-deletes.html) · [AWS object versions](https://docs.aws.amazon.com/AmazonS3/latest/userguide/DeletingObjectVersions.html)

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
3. Register a test account and check that the browser opens `/login`. Log in and check that the account page displays the email.
4. Open `/logout` and confirm. The browser should return to `/login`, and revisiting `/` should send you back to login.

## Working with coding agents

| Agent | Project instructions |
| --- | --- |
| Codex | Reads [AGENTS.md](AGENTS.md). See [CODEX.md](CODEX.md) for the Codex entry note. |
| Cursor | Reads [AGENTS.md](AGENTS.md) from the workspace root. |
| Claude Code | Loads [CLAUDE.md](CLAUDE.md), which imports [AGENTS.md](AGENTS.md). |
| Other agents | Use [AGENTS.md](AGENTS.md). If the tool needs an explicit pointer, ask it to read `README.md` and `AGENTS.md` before making changes. |
