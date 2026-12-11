import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../../../components/ui/button'
import { StatusMessage } from '../../../components/ui/status-message'
import { deleteFile } from '../api/file.api.js'

export default function DeleteFileDialog({ file, onDismiss, onDeleted }) {
  const titleId = useId()
  const descriptionId = useId()
  const dialog = useRef(null)
  const cancelButton = useRef(null)
  const request = useRef(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    cancelButton.current.focus()
    return () => {
      request.current?.abort()
      if (element.open) element.close()
    }
  }, [])

  function dismiss(event) {
    event.preventDefault()
    if (request.current) return
    dialog.current.close()
    onDismiss()
  }

  async function confirm(event) {
    event.preventDefault()
    if (request.current) return

    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setError('')
    let status
    try {
      status = await deleteFile(file.id, { signal: controller.signal })
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message)
      return
    } finally {
      request.current = null
      if (!controller.signal.aborted) setPending(false)
    }
    if (controller.signal.aborted) return

    dialog.current.close()
    onDeleted(file, status)
  }

  return (
    <dialog
      ref={dialog}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={dismiss}
      className="card-chai m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-auto p-0 text-foreground backdrop:bg-vault-modal-backdrop"
    >
      <form onSubmit={confirm} className="grid gap-4 p-5 sm:p-6">
        <h3 id={titleId} className="m-0 font-montserrat text-lg font-semibold">Delete file?</h3>
        <p id={descriptionId} className="m-0 text-sm text-vault-muted">
          <strong className="text-foreground wrap-anywhere">{file.name}</strong> will be removed from My files and scheduled for permanent deletion.
        </p>
        {error && <StatusMessage tone="error">{error}</StatusMessage>}
        {pending && <StatusMessage busy>Requesting deletion…</StatusMessage>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button ref={cancelButton} variant="outline" className="min-h-11" disabled={pending} onClick={dismiss}>Cancel</Button>
          <Button type="submit" className="min-h-11 bg-red-700 text-white hover:bg-red-800" disabled={pending}>Delete</Button>
        </div>
      </form>
    </dialog>
  )
}
