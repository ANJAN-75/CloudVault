# VaultFlow Technology Stack

This is the approved stack for implementation work. See the [requirements](REQUIREMENTS.md) for Phase 1 behavior and the [architecture](ARCHITECTURE.md) for target structure, current differences, and pending decisions.

## Backend

| Technology | Purpose |
| --- | --- |
| JavaScript on Node.js | Backend language and runtime. Use ES modules. |
| Express.js | HTTP API and middleware. |
| MongoDB | Stores users, sessions, rate-limit counters, and planned file and operation records. |
| Mongoose | Defines models and manages MongoDB access. |
| bcrypt | Hashes new passwords. Existing scrypt hashes remain valid for login. |
| JWT | Authenticates browser sessions. The existing `jsonwebtoken` library signs and verifies JWTs. |
| Zod | Validates untrusted input and environment configuration. |
| Vitest | Runs backend unit and integration tests. |
| Supertest | Exercises Express HTTP endpoints in tests. |
| `@aws-sdk/client-s3` | Proposed for authenticated file uploads. Provides the server-side S3 client and PutObject and HeadObject commands. |
| `@aws-sdk/s3-request-presigner` | Proposed for authenticated file uploads. Creates short-lived SigV4 presigned PUT URLs. |

## Frontend

| Technology | Purpose |
| --- | --- |
| JavaScript and React | Build the UI with ES modules, JSX, and function components. |
| Vite | Runs the frontend development server and builds the app. |
| Tailwind CSS | Provides styling utilities. |
| shadcn/ui | Provides reusable UI primitives. |
| React Router | Handles client-side routing. |
| TanStack Query | Manages server state. |
| React Hook Form | Manages form state and submission. |
| Zod | Validates form input. |
| Vitest | Runs frontend tests. |
| React Testing Library | Tests component behavior and user interactions. |

## Cloud and infrastructure

| Technology | Purpose |
| --- | --- |
| Amazon S3 | Stores private files with public access blocked. |
| AWS IAM | Grants least-privilege permissions to the API and Lambda. |
| AWS Lambda | Handles asynchronous file events. |
| Amazon SNS | Distributes events. Direct SNS email delivery remains the approved Phase 1 requirement. |
| Amazon SES | Approved capability for email delivery. Using SES for Phase 1 file notifications requires a decision on the existing SNS requirement. |
| Amazon CloudWatch | Collects logs and metrics and raises alarms. |
| Docker | Packages the backend for consistent execution. |
| GitHub | Hosts the version-controlled repository. |
| GitHub Actions | Provides CI/CD for approved workflows. |

## Adoption

The backend auth module uses ES modules, bcrypt, Zod, Vitest, and Supertest. The current frontend uses React and Vite with CSS, manual route selection, local form state, and a feature-local fetch wrapper. Adopt the remaining approved technologies when a task requires them and the implementation plan has been approved.

The two proposed AWS SDK packages are scoped to the [file upload design](features/file-upload/FILE_UPLOAD_DESIGN.md). Installation and scoped frontend tooling adoption require approval of their implementation tasks.
