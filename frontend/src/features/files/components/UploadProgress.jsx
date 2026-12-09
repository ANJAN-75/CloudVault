import { useId } from 'react'
import { Progress } from '../../../components/ui/progress'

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

  return (
    <div className={status || message ? undefined : 'contents'}>
      <p id={statusId} role="status" className="m-0 text-sm text-vault-muted empty:sr-only data-[complete=true]:text-vault-success" data-complete={phase === 'success'}>{status}</p>
      <p role="alert" className="m-0 text-sm text-vault-error empty:sr-only">{message}</p>
      {phase === 'uploading' && !cancelling && (
        <div className="mt-2 flex items-center gap-3">
          <Progress value={percent} aria-labelledby={statusId} />
          <span aria-hidden="true" className="min-w-10 text-right text-sm text-vault-muted tabular-nums">{percent}%</span>
        </div>
      )}
      {phase === 'verifying' && <Progress value={null} aria-labelledby={statusId} className="mt-2" />}
    </div>
  )
}
