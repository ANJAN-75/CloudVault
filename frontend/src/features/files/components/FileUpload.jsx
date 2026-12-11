import { useEffect, useId, useRef } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { FileText } from 'lucide-react'
import { Button } from '../../../components/ui/button'
import { StatusMessage } from '../../../components/ui/status-message'
import { useFileUpload } from '../hooks/useFileUpload'
import { fileSelectionSchema } from '../schemas/file.schema'
import FileDropzone from './FileDropzone'
import UploadProgress from './UploadProgress'
import '../upload.css'

const MiB = 1024 ** 2

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`
  const value = bytes < MiB ? bytes / 1024 : bytes / MiB
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)} ${bytes < MiB ? 'KiB' : 'MiB'}`
}

export default function FileUpload({ onUploadConfirmed }) {
  const hintId = useId()
  const errorId = useId()
  const { control, handleSubmit, reset, setValue, formState: { errors, isValid } } = useForm({
    defaultValues: { files: [] },
    mode: 'onChange',
    resolver: zodResolver(fileSelectionSchema, undefined, { mode: 'sync' }),
  })
  const files = useWatch({ name: 'files', control })
  const file = isValid ? files[0] : undefined
  const error = errors.files?.message || errors.files?.[0]?.message
  const { upload, locked, startUpload, retryConfirmation, cancel, clearStatus } = useFileUpload()
  const { confirmedFileId } = upload
  const lastConfirmedFileId = useRef(null)

  useEffect(() => {
    if (!confirmedFileId || confirmedFileId === lastConfirmedFileId.current) return
    lastConfirmedFileId.current = confirmedFileId
    reset()
    onUploadConfirmed?.(confirmedFileId)
  }, [confirmedFileId, onUploadConfirmed, reset])

  function select(selection) {
    if (locked) return
    setValue('files', Array.from(selection), { shouldValidate: true })
    clearStatus()
  }

  function clearSelection() {
    reset()
    clearStatus()
  }

  return (
    <form onSubmit={handleSubmit(({ files }) => startUpload(files))} className="grid min-w-0 gap-4">
      <FileDropzone
        disabled={locked}
        hasSelection={Boolean(file)}
        hintId={hintId}
        errorId={error ? errorId : undefined}
        onSelect={select}
      />
      <StatusMessage id={errorId} tone="error">{error}</StatusMessage>
      {file && (
        <dl className="upload-file-row m-0 flex min-w-0 flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="min-w-0">
            <dt className="sr-only">Selected file</dt>
            <dd className="m-0 flex items-center gap-2 font-semibold">
              <FileText size={18} className="shrink-0 text-vault-blue" aria-hidden="true" />
              <span className="min-w-0 wrap-anywhere">{file.name}</span>
            </dd>
          </div>
          <div className="shrink-0">
            <dt className="sr-only">File size</dt>
            <dd className="m-0 text-sm text-vault-muted">{formatSize(file.size)}</dd>
          </div>
        </dl>
      )}
      <UploadProgress upload={upload} />
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        {locked ? (
          <Button className="min-h-11" variant="outline" onClick={cancel} disabled={upload.cancelling || upload.phase === 'verifying'}>
            {upload.cancelFailed ? 'Retry cancellation' : 'Cancel upload'}
          </Button>
        ) : (
          <Button className="min-h-11" variant="outline" onClick={clearSelection} disabled={!file}>Remove file</Button>
        )}
        {upload.canRetry ? (
          <Button className="min-h-11" variant="solid" onClick={retryConfirmation} disabled={upload.cancelling || Boolean(upload.retryAt)}>Retry confirmation</Button>
        ) : (
          <Button className="min-h-11" variant="solid" type="submit" disabled={!file || locked || upload.phase === 'success'}>Upload file</Button>
        )}
      </div>
    </form>
  )
}
