import { useId } from 'react'
import { Progress } from '../../../components/ui/progress'

const statusText = {
  uploading: 'Simulating upload…',
  verifying: 'Simulating verification…',
  success: 'Upload preview complete.',
  cancelled: 'Upload preview cancelled.',
}

export default function UploadProgress({ phase, percent }) {
  const statusId = useId()

  return (
    <div className={statusText[phase] ? undefined : 'contents'}>
      <p id={statusId} role="status" className="m-0 text-sm text-vault-muted empty:sr-only data-[complete=true]:text-vault-success" data-complete={phase === 'success'}>
        {statusText[phase]}
      </p>
      {phase === 'uploading' && (
        <div className="mt-2 flex items-center gap-3">
          <Progress value={percent} aria-labelledby={statusId} />
          <span aria-hidden="true" className="min-w-10 text-right text-sm text-vault-muted tabular-nums">{percent}%</span>
        </div>
      )}
      {phase === 'verifying' && (
        <Progress value={null} aria-labelledby={statusId} className="mt-2" />
      )}
    </div>
  )
}
