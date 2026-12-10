import { useRef, useState } from 'react'
import { UploadCloud } from 'lucide-react'
import { Button } from '../../../components/ui/button'
import { acceptedFiles, maxFileSizeMiB } from '../schemas/file.schema'

export default function FileDropzone({ disabled, hasSelection, hintId, errorId, onSelect }) {
  const input = useRef(null)
  const dragDepth = useRef(0)
  const [dragging, setDragging] = useState(false)

  function clearDrag() {
    dragDepth.current = 0
    setDragging(false)
  }

  function handleDragEnter(event) {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    if (disabled) return
    dragDepth.current += 1
    setDragging(true)
  }

  function handleDragLeave() {
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }

  function handleDragOver(event) {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = disabled ? 'none' : 'copy'
  }

  function handleDrop(event) {
    event.preventDefault()
    clearDrag()
    if (!disabled && event.dataTransfer.files.length) onSelect(event.dataTransfer.files)
  }

  function handleChange(event) {
    if (event.currentTarget.files.length) onSelect(event.currentTarget.files)
    event.currentTarget.value = ''
  }

  return (
    <div
      className="upload-dropzone grid min-w-0 justify-items-center gap-3 px-4 py-7 text-center sm:px-8 sm:py-9"
      data-dragging={dragging && !disabled}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <input ref={input} type="file" accept={acceptedFiles} disabled={disabled} onChange={handleChange} hidden />
      <UploadCloud size={28} className="text-vault-blue" aria-hidden="true" />
      <p className="m-0 font-semibold">Drop a file here</p>
      <Button
        className="min-h-11"
        variant="outline"
        disabled={disabled}
        aria-describedby={errorId ? `${hintId} ${errorId}` : hintId}
        onClick={() => input.current.click()}
      >
        {hasSelection ? 'Replace file' : 'Choose file'}
      </Button>
      <p id={hintId} className="m-0 text-sm text-vault-muted">PDF, JPG, PNG or TXT. Up to {maxFileSizeMiB} MiB.</p>
    </div>
  )
}
