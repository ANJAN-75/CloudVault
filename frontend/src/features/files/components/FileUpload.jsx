import { useEffect, useId, useState } from 'react'
import { Button } from '../../../components/ui/button'
import FileDropzone from './FileDropzone'
import UploadProgress from './UploadProgress'

const MiB = 1024 ** 2
const formats = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'text/plain': ['.txt'],
}

function selectionError(files) {
  if (files.length !== 1) return 'Choose one file at a time.'

  const [file] = files
  const name = file.name.trim()
  if (!name || name.length > 255 || /[\p{Cc}/\\]/u.test(file.name)) return 'Choose a file with a valid name of up to 255 characters.'
  if (file.size === 0) return 'Choose a file that is not empty.'
  if (file.size > 25 * MiB) return 'Choose a file no larger than 25 MiB.'
  if (!Object.hasOwn(formats, file.type) || !formats[file.type].some((extension) => name.toLowerCase().endsWith(extension))) {
    return 'Choose a PDF, JPG, PNG or TXT file with a matching extension.'
  }
  return ''
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`
  const value = bytes < MiB ? bytes / 1024 : bytes / MiB
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)} ${bytes < MiB ? 'KiB' : 'MiB'}`
}

export default function FileUpload() {
  const hintId = useId()
  const errorId = useId()
  const [file, setFile] = useState(null)
  const [error, setError] = useState('')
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

  function select(files) {
    if (busy) return
    const message = selectionError(files)
    setError(message)
    setFile(message ? null : files[0])
    setPhase('idle')
  }

  function startPreview(event) {
    event.preventDefault()
    if (busy || !file) return
    setPercent(0)
    setPhase('uploading')
  }

  function cancel() {
    setFile(null)
    setPhase('cancelled')
  }

  return (
    <form onSubmit={startPreview} className="grid min-w-0 gap-4">
      <FileDropzone disabled={busy} hintId={hintId} errorId={error ? errorId : undefined} onSelect={select} />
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
        <Button variant="outline" onClick={cancel} disabled={!file}>Cancel</Button>
        <Button type="submit" disabled={!file || busy}>Preview upload</Button>
      </div>
    </form>
  )
}
