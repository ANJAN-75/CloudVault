import { useEffect, useRef, useState } from 'react'
import { cancelUpload, requestUploadUrl } from '../api/file.api.js'
import { uploadFileToS3 } from '../api/s3Upload.js'
import { fileSelectionSchema } from '../schemas/file.schema.js'

const idle = { phase: 'idle' }

export function useFileUpload() {
  const active = useRef(null)
  const [upload, setUpload] = useState(idle)

  useEffect(() => () => {
    const attempt = active.current
    active.current = null
    attempt?.controller.abort()
  }, [])

  async function startUpload(files) {
    if (active.current) return

    const selection = fileSelectionSchema.safeParse({ files })
    if (!selection.success) {
      setUpload({ phase: 'failed', message: selection.error.issues[0].message })
      return
    }

    const [file] = selection.data.files
    const controller = new AbortController()
    const { signal } = controller
    const attempt = { controller, fileId: null, cancelling: false }
    active.current = attempt
    setUpload({ phase: 'requesting' })

    try {
      const permission = await requestUploadUrl({ fileName: file.name, mimeType: file.type, size: file.size }, { signal })
      if (active.current !== attempt || signal.aborted) return

      const { fileId } = permission
      attempt.fileId = fileId
      setUpload({ phase: 'uploading', fileId, percent: 0 })
      await uploadFileToS3(file, permission, {
        signal,
        onProgress: (bytesSent) => {
          if (signal.aborted) return
          setUpload({ phase: 'uploading', fileId, percent: Math.floor(bytesSent * 100 / file.size) })
        },
      })
      if (active.current === attempt && !signal.aborted) setUpload({ phase: 'awaitingConfirmation', fileId })
    } catch (error) {
      if (active.current !== attempt || signal.aborted) return
      if (!attempt.fileId) active.current = null
      setUpload({ phase: 'failed', fileId: attempt.fileId, message: error.message })
    }
  }

  async function cancel() {
    const attempt = active.current
    if (!attempt || attempt.cancelling) return

    attempt.controller.abort()
    const { fileId } = attempt
    if (!fileId) {
      active.current = null
      setUpload({ phase: 'cancelled' })
      return
    }

    attempt.cancelling = true
    attempt.controller = new AbortController()
    setUpload({ phase: 'cancelling', fileId })
    try {
      await cancelUpload(fileId, { signal: attempt.controller.signal })
      if (active.current !== attempt) return
      active.current = null
      setUpload({ phase: 'cancelled' })
    } catch {
      if (active.current !== attempt) return
      attempt.cancelling = false
      setUpload({ phase: 'cancelFailed', fileId, message: 'Could not schedule upload cleanup. Retry cancellation.' })
    }
  }

  function clearStatus() {
    if (!active.current) setUpload(idle)
  }

  const locked = Boolean(upload.fileId) || upload.phase === 'requesting'
  return { upload, locked, startUpload, cancel, clearStatus }
}
