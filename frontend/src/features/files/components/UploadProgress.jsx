import { useId } from 'react'
import { Progress } from '../../../components/ui/progress'
import { StatusMessage } from '../../../components/ui/status-message'

const statusText = {
  requesting: 'Requesting upload permission…',
  uploading: 'Transferring file to storage…',
  verifying: 'Verifying upload…',
  success: 'Upload complete.',
  cancelled: 'Upload cancelled. Storage cleanup may still be pending.',
}

export default function UploadProgress({ upload: { phase, percent, message, cancelling } }) {
  const statusId = useId()
  const status = cancelling ? 'Cancelling upload…' : statusText[phase]
  const busy = cancelling || phase === 'requesting' || phase === 'verifying'

  return (
    <div className={status || message ? 'upload-file-row grid gap-2 px-4 py-3' : 'contents'}>
      <StatusMessage id={statusId} tone={phase === 'success' ? 'success' : 'info'} busy={busy}>{status}</StatusMessage>
      <StatusMessage tone="error">{message}</StatusMessage>
      {phase === 'uploading' && !cancelling && (
        <div className="flex items-center gap-3">
          <Progress value={percent} aria-labelledby={statusId} />
          <span aria-hidden="true" className="min-w-10 text-right text-sm text-vault-blue tabular-nums">{percent}%</span>
        </div>
      )}
      {phase === 'verifying' && <Progress value={null} aria-labelledby={statusId} />}
    </div>
  )
}
