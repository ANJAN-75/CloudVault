# VaultFlow Architecture

VaultFlow is a cloud-based file storage and automation platform. The browser uses a React application, Express handles the API, MongoDB stores records, and AWS provides private file storage and asynchronous processing. The structures below describe the target architecture. The [requirements](REQUIREMENTS.md) define approved Phase 1 behavior and the [technology stack](TECH_STACK.md) lists approved tools.

## Backend

Express runs as a feature-based modular monolith. Routes define endpoints and attach reusable middleware and Zod validation. Controllers handle HTTP input and responses. Services own business logic and call Mongoose models or external integrations. A centralized error handler keeps error responses consistent. Application composition is separate from process startup so tests can exercise the app directly.

```text
backend/
  AGENTS.md
  src/
    config/
    modules/
      user/
        user.model.js
      auth/
        auth.routes.js
        auth.controller.js
        auth.service.js
        auth.validation.js
    middlewares/
    integrations/
    utils/
    app.js
    server.js
  tests/
  .env.example
  .gitignore
  package.json
```

**Request flow**

Request → route → middleware → validation → controller → service → model or integration → response

Use validated environment configuration and keep secrets on the server. Auth middleware verifies the session and routes enforce required role and ownership checks. Use Vitest and Supertest for the approved testing structure, with isolated databases for integration tests.

## Frontend

Organize React by feature. Route definitions and page layouts are shared at the app level. Feature hooks coordinate TanStack Query and call feature API modules through a central API client. Forms use React Hook Form and Zod. Pages render loading, error, empty, and success states as applicable and use accessible, responsive UI components.

```text
frontend/
  AGENTS.md
  src/
    features/
      auth/
        components/
        pages/
        hooks/
        api/
        schemas/
    components/
      ui/
    layouts/
    routes/
    hooks/
    lib/
      apiClient.js
    utils/
    assets/
    App.jsx
    main.jsx
  tests/
  .env.example
  .gitignore
  package.json
```

**Request flow**

Page → component → feature hook → feature API → central API client → backend

React Router owns navigation and protected page redirects. The browser sends authentication cookies with API requests, and the API makes authorization decisions. Use Vitest and React Testing Library for component behavior, form validation, protected routes, and key interactions.

## Proposed authenticated file upload

1. The protected upload page sends JSON metadata to Express. The file router reuses the auth service, session middleware, origin checks, and centralized error handler. The file service stores pending metadata using a file model on the existing Mongoose connection.
2. The server-side adapter under `backend/src/integrations/aws/` signs a short-lived, create-only PUT for a server-generated key in the private bucket. It uses the configured bucket region and the AWS SDK default credential chain.
3. The browser sends the file directly to S3 and displays transfer progress. It uses the application session only for application API calls.
4. Express authorizes confirmation by file ID and owner, verifies S3 object metadata, and conditionally transitions the pending record to uploaded. Retrying confirmation can recover from an interrupted response or a transient database failure.

The files feature lives in `backend/src/modules/file/` and `frontend/src/features/files/`. Live S3 dependencies are composed at server startup. HTTP integration tests inject a mock adapter. See the [backend design](features/file-upload/FILE_UPLOAD_DESIGN.md) and [frontend design](features/file-upload/FILE_UPLOAD_FRONTEND_DESIGN.md) for contracts, failure handling, and release checks.

## Phase 1 file events and notifications

1. Express verifies the session and checks file ownership before issuing short-lived S3 permissions or allowing a file operation. MongoDB records the operation and owner before the S3 change, including enough information to resolve ownership after deletion.
2. Upload and replacement write to a new S3 key. Rename copies the existing object to a new key, updates the file name, and preserves the file contents. After a successful replacement or rename, Express updates the file record and removes the old object. A user-requested deletion removes the active object and retains the operation record.
3. Private S3 storage invokes Lambda on creation and removal events. An upload event can arrive before the client confirms the file. Lambda correlates the event with the completed operation before notifying and ignores removals caused by replacement or rename cleanup. It retries transient failures and uses the operation ID to suppress duplicate notification publishes. CloudWatch surfaces persistent failures. [Amazon S3 event types and delivery](https://docs.aws.amazon.com/AmazonS3/latest/userguide/notification-how-to-event-types-and-destinations.html)
4. The approved Phase 1 flow looks up the owner's verified email and publishes to their private SNS topic once the subscription is confirmed. SNS sends the activity email. Pending confirmation does not block file operations. [Amazon SNS email subscriptions](https://docs.aws.amazon.com/sns/latest/dg/sns-email-notifications.html)

SNS event distribution with SES email delivery is an approved stack capability. Adopting that flow for Phase 1 file notifications requires approval to revise the direct SNS email and subscription-confirmation requirements.

## Current implementation and conflicts

| Area | Current implementation | Target or pending decision |
| --- | --- | --- |
| Backend layout | Express auth uses ES modules in `backend/src/modules/auth/` with separate routes, controller, service, and validation. The Mongoose schema lives in `user.model.js`. `app.js` composes the app and `server.js` handles startup. | Extend the same module structure for future features. |
| Auth | Zod validates requests, bcrypt hashes new passwords, and scrypt remains supported for existing credentials. Signed JWTs use HTTP-only cookies and token hashes are stored in MongoDB for revocation. | See the [auth design](features/auth/AUTH_DESIGN.md) for compatibility and security behavior. |
| Backend tests | `backend/tests/auth.test.js` uses Vitest, Supertest, and a temporary local MongoDB database. | Add coverage as new routes and permissions are introduced. |
| Frontend layout and patterns | Auth lives in `frontend/src/auth/` with plain CSS, manual route selection, local form and request state, and a feature-local fetch wrapper. | Feature layout, React Router, Tailwind CSS and shadcn/ui, TanStack Query, React Hook Form with Zod, and a shared API client. |
| Frontend tests | Lint and build checks and a documented browser checklist cover the current UI. There is no automated component suite in the repository. | Vitest and React Testing Library under `frontend/tests/`. |
| Feature status | Registration, login, logout, and session restoration are implemented. Email ownership verification, file operations, and file activity notifications remain Phase 1 work. | Define and approve feature-specific implementation tasks before changing code or provisioning infrastructure. |

## Feature documentation

Keep design and task documents for major features under `docs/features/<feature>/`. The target auth documents are `AUTH_DESIGN.md`, `AUTH_TASKS.md`, `AUTH_FRONTEND_DESIGN.md`, and `AUTH_FRONTEND_TASKS.md`.

- Design documents cover functional and non-functional requirements, architecture, database design where applicable, API contracts, user flows, security, failure handling, and the testing strategy.
- Task documents record a unique ID, description, dependencies, implementation scope, acceptance criteria, verification, and completion status. Completion requires human review.
