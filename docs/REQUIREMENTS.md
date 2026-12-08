# CloudVault Requirements

## MVP

### Functional requirements

- Users can register and log in.
- Users can upload private files and download files they own.
- Users can organize their files into folders, create and rename folders, move files, and delete their own files and folders.
- After a file is successfully uploaded, the uploader can receive a personalized confirmation email.

### Non-functional requirements

- Authenticate users securely and authorize each file and folder operation.
- Store file contents in private Amazon S3 storage with public access blocked.
- Isolate each user's files, folders, and metadata from other users.
- Grant services only the IAM permissions they need.
- Process upload events and send notifications asynchronously.
- Retry transient processing failures and handle duplicate events without sending duplicate confirmation emails.
- Keep cloud infrastructure cost-effective for expected usage.
- Log service activity and monitor errors, including failures in upload processing and notification delivery.

## Future features

- Users can configure which notifications they receive.
- Users can view activity history for their files.
- Users can generate AI summaries of their PDF documents.
