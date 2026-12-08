# VaultFlow contributor guide

VaultFlow is a cloud-based file storage and automation platform. This guide applies across the repository. Before starting a task, read [README.md](README.md), the [requirements](docs/REQUIREMENTS.md), the [approved stack](docs/TECH_STACK.md), the [architecture](docs/ARCHITECTURE.md), the relevant feature design and task documents, and any applicable nested `AGENTS.md` files.

## Communication

- Write repository files in English, including documentation and code comments.
- Use simple Hinglish in chat. Keep replies concise, use short paragraphs, and avoid em dashes.
- Inspect the relevant code and documentation before answering or editing. Review linked repositories in depth when they are part of the task.

## Workflow

- Inspect the working tree and relevant implementation, confirm the scope and acceptance criteria, and identify conflicts with existing decisions. Ask for clarification when the requirements are ambiguous.
- Propose a concise implementation plan and wait for approval before editing. Implement only the approved task and preserve unrelated work.
- Use JavaScript and ES modules for the target architecture. Reuse existing code where practical, introduce technologies only when the task requires them, and preserve API contracts unless a change is approved. Keep source files small and focused.
- Use the documented checks relevant to the task. Review the diff and report actual results, security considerations, and known limitations.
- In the handoff, include the task ID when assigned, the implementation summary, created and modified files, technical decisions, verification results, and the recommended next task. Stop after the handoff and wait for human review before moving on or marking the task complete.
- Update the README when setup, commands, or usage change. Keep shared contributor instructions in this file.

## Approval boundaries

Get explicit approval before changing the approved architecture or stack, installing dependencies, undertaking a large refactor, deleting files, changing database schemas outside the approved scope, or running destructive commands. Get explicit approval before provisioning AWS resources, deploying, pushing, or merging.

## Security

- Keep secrets in environment variables. Keep real `.env` files out of version control, and keep passwords, tokens, and secrets out of logs.
- Enforce authentication, authorization, and ownership on the backend. Treat client-supplied roles and ownership as untrusted.
- Keep S3 storage private with public access blocked and grant AWS roles only the permissions required for their work.
- Use isolated test data and report which checks were executed.
