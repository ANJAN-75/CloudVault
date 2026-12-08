# cloudVault guardrails

These rules apply to every agent working in this project.

1. **Ask before acting.** Before each command, tool call, or file change, explain what you intend to do and wait for the user's explicit approval. Keep the action within the approved scope. Ask again if the scope changes.
2. **Get approval before deleting anything.** List the files, folders, or data affected and explain the impact. Wait for explicit approval for that deletion.
3. **Get approval before critical operations.** Describe the operation, what it can affect, and whether it can be reversed. Wait for explicit approval for that operation.
4. **Stay inside cloudVault.** Limit file access and changes to the project root and its subfolders. Treat any path that resolves outside the project as out of scope.
5. **Keep work local.** Do not contact external people or services, send messages, or transfer project data outside the workspace.
6. **Leave GitHub operations to the user.** The user runs GitHub commands. Agents must not create or post GitHub comments.
