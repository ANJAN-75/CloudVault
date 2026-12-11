import { useEffect, useRef, useState } from 'react'
import { QueryClient, useMutation } from '@tanstack/react-query'
import { cancelUpload, completeUpload, requestUploadUrl } from '../api/file.api.js'
import { uploadFileToS3 } from '../api/s3Upload.js'
import { fileSelectionSchema } from '../schemas/file.schema.js'

const idle = { phase: 'idle' }
const confirmationTimeoutMs = 30 * 1000
const terminalConfirmationMessages = {
  400: 'This upload could not be verified. Cancel this attempt before starting again.',
  401: 'Your session expired. Sign in to continue.',
  403: 'Verification is unavailable for this upload. Cancel this attempt before starting again.',
  404: 'This upload is no longer available. Cancel this attempt before starting again.',
  410: 'The upload permission or confirmation window expired. Cancel this attempt before starting again.',
  422: 'This file did not pass verification. Cancel this attempt before starting again.',
}

function confirmationFailure(error) {
  const terminalMessage = terminalConfirmationMessages[error.status]
  if (terminalMessage) return { message: terminalMessage }
  if (error.status === 409) {
    return { message: 'Storage has not confirmed the file. Retry confirmation or cancel this attempt.', canRetry: true }
  }
  if (error.status === 429) {
    const now = Date.now()
    const after = error.retryAfter ?? ''
    const deadline = /^\d+$/.test(after) ? now + Number(after) * 1000 : Date.parse(after)
    const retryAt = Number.isFinite(deadline) && deadline > now ? deadline : 0
    return { message: 'Too many verification requests. Wait before retrying confirmation.', canRetry: true, retryAt }
  }
  return { message: 'Could not verify the upload. Retry confirmation for the same file.', canRetry: true }
}

export function useFileUpload({ onQuotaChanged }) {
  const active = useRef(null)
  const [upload, setUpload] = useState(idle)
  const [queryClient] = useState(() => new QueryClient())
  const { mutateAsync: confirm, reset: resetConfirmation } = useMutation({
    mutationFn: ({ fileId, signal }) => completeUpload(fileId, { signal }),
    retry: false,
    networkMode: 'always',
    gcTime: 0,
  }, queryClient)
  const retryAt = upload.retryAt

  useEffect(() => () => {
    const attempt = active.current
    active.current = null
    attempt?.controller.abort()
  }, [])

  useEffect(() => {
    if (!retryAt) return
    const timer = window.setTimeout(() => {
      setUpload((current) => current.retryAt === retryAt ? { ...current, retryAt: 0 } : current)
    }, Math.max(0, retryAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [retryAt])

  async function verify(attempt) {
    const { fileId } = attempt
    const controller = new AbortController()
    attempt.controller = controller
    attempt.operation = 'verifying'
    const timeout = window.setTimeout(() => controller.abort(), confirmationTimeoutMs)
    setUpload({ phase: 'verifying', fileId })
    try {
      await confirm({ fileId, signal: controller.signal })
      if (active.current !== attempt) return
      active.current = null
      setUpload({ phase: 'success', confirmedFileId: fileId })
    } catch (error) {
      if (active.current !== attempt) return
      attempt.operation = null
      setUpload({ phase: 'error', fileId, ...confirmationFailure(error) })
    } finally {
      window.clearTimeout(timeout)
      resetConfirmation()
    }
  }

  async function startUpload(files) {
    if (active.current || upload.phase === 'success') return

    const selection = fileSelectionSchema.safeParse({ files })
    if (!selection.success) {
      setUpload({ phase: 'error', message: selection.error.issues[0].message })
      return
    }

    const [file] = selection.data.files
    const controller = new AbortController()
    const { signal } = controller
    const attempt = { controller, fileId: null, operation: 'transfer' }
    active.current = attempt
    setUpload({ phase: 'requesting' })

    try {
      const permission = await requestUploadUrl({ fileName: file.name, mimeType: file.type, size: file.size }, { signal })
      if (active.current !== attempt || signal.aborted) return

      const { fileId } = permission
      attempt.fileId = fileId
      setUpload({ phase: 'uploading', fileId, percent: 0 })
      void onQuotaChanged?.()
      await uploadFileToS3(file, permission, {
        signal,
        onProgress: (bytesSent) => {
          if (signal.aborted) return
          setUpload({ phase: 'uploading', fileId, percent: Math.floor(bytesSent * 100 / file.size) })
        },
      })
      if (active.current === attempt && !signal.aborted) await verify(attempt)
    } catch (error) {
      if (active.current !== attempt || signal.aborted) return
      if (attempt.fileId && error.uncertain) {
        await verify(attempt)
        return
      }
      attempt.operation = null
      if (!attempt.fileId) active.current = null
      setUpload({ phase: 'error', fileId: attempt.fileId, message: error.message })
    }
  }

  function retryConfirmation() {
    const attempt = active.current
    if (!attempt?.fileId || attempt.operation || !upload.canRetry || Date.now() < (retryAt ?? 0)) return
    return verify(attempt)
  }

  async function cancel() {
    const attempt = active.current
    if (!attempt || ['verifying', 'cancelling'].includes(attempt.operation)) return

    attempt.controller.abort()
    const { fileId } = attempt
    if (!fileId) {
      active.current = null
      setUpload({ phase: 'cancelled' })
      void onQuotaChanged?.()
      return
    }

    attempt.operation = 'cancelling'
    attempt.controller = new AbortController()
    setUpload({ ...upload, cancelling: true, message: undefined })
    try {
      await cancelUpload(fileId, { signal: attempt.controller.signal })
    } catch (error) {
      if (active.current !== attempt) return
      if (error.status !== 404) {
        attempt.operation = null
        setUpload({ ...upload, phase: 'error', fileId, cancelFailed: true, message: 'Could not schedule upload cleanup. Retry cancellation.' })
        return
      }
    }
    if (active.current !== attempt) return
    active.current = null
    setUpload({ phase: 'cancelled' })
    void onQuotaChanged?.()
  }

  function clearStatus() {
    if (!active.current) setUpload(idle)
  }

  const locked = Boolean(upload.fileId) || upload.phase === 'requesting'
  return { upload, locked, startUpload, retryConfirmation, cancel, clearStatus }
}
