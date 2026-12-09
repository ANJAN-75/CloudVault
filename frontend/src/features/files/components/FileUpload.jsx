import { useEffect, useId, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '../../../components/ui/button'
import { fileSelectionSchema } from '../schemas/file.schema'
import FileDropzone from './FileDropzone'
import UploadProgress from './UploadProgress'

const MiB = 1024 ** 2

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`
  const value = bytes < MiB ? bytes / 1024 : bytes / MiB
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)} ${bytes < MiB ? 'KiB' : 'MiB'}`
}

export default function FileUpload() {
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
  const [phase, setPhase] = useState('idle')
  const [percent, setPercent] = useState(0)
  const busy = phase === 'uploading' || phase === 'verifying'

  useEffect(() => {
    if (phase === 'uploading') {
      const timer = window.setTimeout(() => {
        if (percent === 100) setPhase('verifying')
        else setPercent(percent + 10)
      }, 140)
      return () => window.clearTimeout(timer)
    }
    if (phase === 'verifying') {
      const timer = window.setTimeout(() => setPhase('success'), 550)
      return () => window.clearTimeout(timer)
    }
  }, [phase, percent])

  function select(selection) {
    if (busy) return
    setValue('files', Array.from(selection), { shouldValidate: true })
    setPhase('idle')
  }

  function startPreview() {
    if (busy) return
    setPercent(0)
    setPhase('uploading')
  }

  function clearSelection() {
    reset()
    setPhase(busy ? 'cancelled' : 'idle')
  }

  return (
    <form onSubmit={handleSubmit(startPreview)} className="grid min-w-0 gap-4">
      <FileDropzone
        disabled={busy}
        hasSelection={Boolean(file)}
        hintId={hintId}
        errorId={error ? errorId : undefined}
        onSelect={select}
      />
      <p id={errorId} role="alert" className="m-0 text-sm text-vault-error empty:sr-only">{error}</p>
      {file && (
        <dl className="m-0 flex min-w-0 flex-col gap-1 rounded-md border border-solid border-vault-line/60 px-4 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <dt className="sr-only">Selected file</dt>
            <dd className="m-0 font-semibold wrap-anywhere">{file.name}</dd>
          </div>
          <div className="shrink-0">
            <dt className="sr-only">File size</dt>
            <dd className="m-0 text-sm text-vault-muted">{formatSize(file.size)}</dd>
          </div>
        </dl>
      )}
      <UploadProgress phase={phase} percent={percent} />
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={clearSelection} disabled={!file}>{busy ? 'Cancel' : 'Remove file'}</Button>
        <Button type="submit" disabled={!file || busy}>Preview upload</Button>
      </div>
    </form>
  )
}
