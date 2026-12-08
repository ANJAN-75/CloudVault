# CloudVault Technology Stack

| Technology | Responsibility |
| --- | --- |
| React | Runs the frontend. It lets users sign in, select a file, upload it, and view upload status. |
| Node.js | Runs the backend REST API and its TypeScript application code after compilation. |
| Express + TypeScript | Provides the main REST API on Node.js. Express handles routes and middleware. TypeScript defines API contracts and types for application logic. The API verifies authentication, authorizes access to file records, and issues short-lived S3 upload permissions. |
| Clerk | Manages user sign-in and sessions. The API verifies Clerk session tokens and uses the Clerk user ID to associate authenticated users with their application records. |
| PostgreSQL + Prisma | PostgreSQL stores application user records and file metadata, including Clerk user IDs, file ownership, S3 object keys, and upload status. Prisma provides typed queries and manages database migrations. |
| AWS S3 | Stores file contents in a private bucket. Clients upload directly using short-lived permissions issued by the API. Object creation events start asynchronous processing. |
| AWS IAM Roles | Give the API and each Lambda function the service permissions needed for its work. Scope permissions to the required actions and resources, such as the upload bucket, SNS topic, and SES sender identity. |
| AWS Lambda | Processes S3 object creation events and runs background workloads. An event-processing function publishes upload events to SNS, and a separate notification function handles the email workflow. |
| AWS SNS | Distributes upload events to subscribers. Fan-out lets the notification function and future consumers process the same event independently. |
| AWS SES | Delivers personalized confirmation emails. The notification function resolves the uploader from file ownership metadata and looks up the corresponding email address. |
| AWS CloudWatch | Collects service logs and metrics. Use alarms to surface API errors, Lambda failures, and notification delivery problems. |
| Docker | Packages the Express API and its runtime dependencies into a backend container image for consistent execution across environments. |
