# VaultFlow frontend contributor guide

Follow the [root contributor guide](../AGENTS.md), the [approved stack](../docs/TECH_STACK.md), and the [frontend architecture](../docs/ARCHITECTURE.md#frontend). Review the relevant feature design and task before proposing changes.

## Structure

- Use JavaScript ES modules, JSX, and React function components. Put feature pages, components, hooks, API functions, and form schemas in the feature that owns them under `src/features/`.
- Put reusable components in `src/components/`, shared UI primitives in `src/components/ui/`, layouts in `src/layouts/`, and shared hooks in `src/hooks/`. Configure React Router in `src/routes/`.
- Call the backend through feature API functions and the shared client in `src/lib/apiClient.js`. Use TanStack Query for server state, React Hook Form with Zod for forms, and local state for simple interactions.
- Reuse existing components and styles where practical. Use Tailwind CSS and shadcn/ui for approved UI work. Keep complex logic separate from rendering.

## Behavior and verification

- Handle loading, error, empty, and success states as applicable. Keep layouts responsive and interactions accessible through keyboard controls, meaningful labels, and visible focus.
- Allow the browser to send authentication cookies on API requests. Keep backend secrets out of frontend configuration, and rely on the backend for authorization.
- Use Vitest and React Testing Library for approved component tests. Cover form validation, loading and error states, protected routes, and important user interactions.

The current auth UI uses `src/auth/`, CSS, manual route selection, and a feature-local fetch wrapper. Migration to the approved stack requires a separately approved task. Use the current lint and build commands documented in the README.
