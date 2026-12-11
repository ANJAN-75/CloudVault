import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FileUpload from '../src/features/files/components/FileUpload.jsx'
import { useFileUpload } from '../src/features/files/hooks/useFileUpload.js'
import UploadPage from '../src/features/files/pages/UploadPage.jsx'
import AppRoutes from '../src/routes/AppRoutes.jsx'

const fileId = '0123456789abcdef01234567'
const s3Url = 'https://storage.example.test/upload?signature=fixture'
const headers = { 'Content-Type': 'text/plain', 'If-None-Match': '*' }
let backend
let transfers
let unexpectedRequests

function response(status, body, extraHeaders) {
  return body === undefined ? new Response(null, { status }) : Response.json(body, { status, headers: extraHeaders })
}

function deferred() {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

class MockUpload extends EventTarget {
  upload = new EventTarget()
  headers = {}

  open(method, url) {
    this.method = method
    this.url = url
  }

  setRequestHeader(name, value) {
    this.headers[name] = value
  }

  send(file) {
    this.file = file
    transfers.push(this)
  }

  abort() {
    this.aborted = true
    this.dispatchEvent(new Event('abort'))
  }

  progress(loaded) {
    this.upload.dispatchEvent(new ProgressEvent('progress', { loaded, total: this.file.size, lengthComputable: true }))
  }

  reply(status, responseText = '') {
    this.status = status
    this.responseText = responseText
    this.dispatchEvent(new Event('load'))
  }
}

function mockLoginNavigation() {
  const replace = vi.fn()
  const browser = window
  vi.stubGlobal('window', new Proxy(browser, {
    get(target, property) {
      if (property === 'location') return { origin: browser.location.origin, replace }
      return Reflect.get(target, property, target)
    },
  }))
  return replace
}

function file(name = 'notes.txt', type = 'text/plain', content = 'abcdefgh') {
  return new File([content], name, { type })
}

function drop(...files) {
  fireEvent.drop(screen.getByText('Drop a file here'), { dataTransfer: { files, types: ['Files'] } })
}

function button(name) {
  return screen.getByRole('button', { name })
}

async function openUploadPage(element = <UploadPage />) {
  const page = render(element)
  await screen.findByRole('button', { name: 'Choose file' })
  return { ...page, user: userEvent.setup({ applyAccept: false }), picker: page.container.querySelector('input[type="file"]') }
}

async function startTransfer(element) {
  const page = await openUploadPage(element)
  const selected = file()
  await page.user.upload(page.picker, selected)
  await page.user.click(button('Upload file'))
  const progress = await screen.findByRole('progressbar', { name: 'Transferring file to storage…' })
  return { ...page, selected, progress, transfer: transfers[0] }
}

beforeEach(() => {
  transfers = []
  unexpectedRequests = []
  backend = {
    session: vi.fn(async () => response(200, { user: { id: fileId, email: 'fixture@example.test' } })),
    files: vi.fn(async () => response(200, { files: [], nextCursor: null })),
    quota: vi.fn(async () => response(200, { totalBytes: 16, usedBytes: 0, reservedBytes: 0, availableBytes: 16 })),
    permission: vi.fn(async () => response(201, { fileId, uploadUrl: s3Url, expiresIn: 299, headers })),
    complete: vi.fn(async () => response(200, { fileId, status: 'uploaded' })),
    cancel: vi.fn(async () => response(202)),
  }
  const routes = new Map([
    ['/api/auth/session', backend.session],
    ['/api/files', backend.files],
    ['/api/files/quota', backend.quota],
    ['/api/files/upload-url', backend.permission],
    [`/api/files/${fileId}/complete`, backend.complete],
    [`/api/files/${fileId}/cancel`, backend.cancel],
  ])
  vi.stubGlobal('fetch', vi.fn((path, options) => {
    const handler = routes.get(path)
    if (handler) return handler(options)
    unexpectedRequests.push(path)
    throw new Error('Unexpected fetch in the upload test.')
  }))
  vi.stubGlobal('XMLHttpRequest', MockUpload)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(unexpectedRequests).toEqual([])
})

describe('dashboard upload integration', () => {
  it('refreshes the dashboard list after confirmation retry without retransferring', async () => {
    backend.quota.mockResolvedValueOnce(response(200, { totalBytes: 16, usedBytes: 0, reservedBytes: 0, availableBytes: 16 }))
      .mockResolvedValueOnce(response(200, { totalBytes: 16, usedBytes: 0, reservedBytes: 8, availableBytes: 8 }))
      .mockResolvedValueOnce(response(200, { totalBytes: 16, usedBytes: 8, reservedBytes: 0, availableBytes: 8 }))
    backend.files.mockResolvedValueOnce(response(200, { files: [], nextCursor: null }))
      .mockResolvedValueOnce(response(200, { files: [{
        id: fileId, name: 'notes.txt', mimeType: 'text/plain', size: 8, createdAt: '2026-12-11T10:00:00.000Z',
      }], nextCursor: null }))
    backend.complete.mockResolvedValueOnce(response(503, { error: 'Temporary error' }))
    const { user, progress, transfer } = await startTransfer(
      <MemoryRouter initialEntries={['/account']}><AppRoutes /></MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'File upload' })).toBeTruthy()
    expect(await screen.findByText('Reserved')).toBeTruthy()
    expect(screen.getByText('Available').nextElementSibling.textContent).toBe('8 bytes')
    expect(backend.session).toHaveBeenCalledOnce()
    act(() => transfer.progress(4))
    expect(progress.getAttribute('aria-valuenow')).toBe('50')

    act(() => transfer.reply(200))
    await screen.findByText(/Could not verify the upload/)
    expect(screen.queryByText('Upload complete.')).toBeNull()
    expect(backend.files).toHaveBeenCalledOnce()
    await user.click(button('Retry confirmation'))

    expect(await screen.findByText('Upload complete.')).toBeTruthy()
    expect(await screen.findByRole('list', { name: 'Uploaded files' })).toHaveProperty('textContent', expect.stringContaining('notes.txt'))
    expect(await screen.findByText('50% used')).toBeTruthy()
    expect(screen.queryByText('Reserved')).toBeNull()
    expect(backend.files).toHaveBeenCalledTimes(2)
    expect(backend.permission).toHaveBeenCalledOnce()
    expect(backend.complete).toHaveBeenCalledTimes(2)
    expect(transfers).toHaveLength(1)
  })

  it('refreshes quota after upload cancellation and displays bytes still reserved for cleanup', async () => {
    const reserved = { totalBytes: 16, usedBytes: 0, reservedBytes: 8, availableBytes: 8 }
    backend.quota.mockResolvedValueOnce(response(200, { ...reserved, reservedBytes: 0, availableBytes: 16 }))
      .mockResolvedValue(response(200, reserved))
    const { user } = await startTransfer(<MemoryRouter initialEntries={['/account']}><AppRoutes /></MemoryRouter>)
    await screen.findByText('Reserved')
    await user.click(button('Cancel upload'))
    await screen.findByText(/Upload cancelled/)

    await waitFor(() => expect(backend.quota).toHaveBeenCalledTimes(3))
    expect(screen.getByText('Reserved').nextElementSibling.textContent).toBe('8 bytes')
    expect(screen.getByText('Available').nextElementSibling.textContent).toBe('8 bytes')
  })

  it('notifies the host once with the confirmed ID after backend verification', async () => {
    const onUploadConfirmed = vi.fn()
    const verification = deferred()
    backend.complete.mockReturnValueOnce(verification.promise)
    const { rerender, transfer } = await startTransfer(<FileUpload onUploadConfirmed={onUploadConfirmed} />)
    act(() => transfer.reply(200))
    await screen.findByText('Verifying upload…')
    expect(onUploadConfirmed).not.toHaveBeenCalled()

    verification.resolve(response(200, { fileId, status: 'uploaded' }))
    await screen.findByText('Upload complete.')
    expect(onUploadConfirmed).toHaveBeenCalledExactlyOnceWith(fileId)
    const updatedHandler = vi.fn()
    rerender(<FileUpload onUploadConfirmed={updatedHandler} />)
    expect(updatedHandler).not.toHaveBeenCalled()
  })
})

describe('file selection', () => {
  it('opens the native picker by keyboard, displays the name and size, and removes the file', async () => {
    const { user, picker } = await openUploadPage()
    const openPicker = vi.spyOn(picker, 'click')
    await user.tab()
    const backLink = screen.getByRole('link', { name: 'Back to dashboard' })
    expect(backLink.getAttribute('href')).toBe('/account')
    expect(document.activeElement).toBe(backLink)
    await user.tab()
    expect(document.activeElement).toBe(button('Choose file'))
    await user.keyboard('{Enter}')
    expect(openPicker).toHaveBeenCalledOnce()
    await user.upload(picker, file())

    expect(await screen.findByText('notes.txt')).toBeTruthy()
    expect(screen.getByText('8 bytes')).toBeTruthy()
    expect(button('Upload file').disabled).toBe(false)
    await user.click(button('Remove file'))
    expect(screen.queryByText('notes.txt')).toBeNull()
    expect(button('Upload file').disabled).toBe(true)
  })

  it('accepts a dropped file and replaces it with another selection', async () => {
    const { user, picker } = await openUploadPage()
    drop(file('dropped.txt'))
    expect(await screen.findByText('dropped.txt')).toBeTruthy()
    expect(button('Replace file')).toBeTruthy()
    await user.upload(picker, file('replacement.txt'))
    expect(await screen.findByText('replacement.txt')).toBeTruthy()
    expect(screen.queryByText('dropped.txt')).toBeNull()
    expect(backend.permission).not.toHaveBeenCalled()
  })

  it('blocks an invalid MIME type selected through the picker', async () => {
    const { user, picker } = await openUploadPage()
    await user.upload(picker, file('unsupported.gif', 'image/gif'))
    const error = await screen.findByText('Choose a PDF, JPG, PNG or TXT file.')
    expect(error.getAttribute('role')).toBe('alert')
    expect(screen.getByRole('button', { name: 'Choose file', description: /Choose a PDF, JPG, PNG or TXT file/ })).toBeTruthy()
    expect(button('Upload file').disabled).toBe(true)
    await user.click(button('Upload file'))
    expect(backend.permission).not.toHaveBeenCalled()
  })

  it('blocks a dropped file above 25 MiB', async () => {
    await openUploadPage()
    drop(file('large.txt', 'text/plain', new Uint8Array(25 * 1024 ** 2 + 1)))
    expect((await screen.findByText('Choose a file no larger than 25 MiB.')).getAttribute('role')).toBe('alert')
    expect(button('Upload file').disabled).toBe(true)
    expect(backend.permission).not.toHaveBeenCalled()
    expect(transfers).toHaveLength(0)
  })
})

describe('upload lifecycle', () => {
  it('shows a permission network error without sending any bytes to S3', async () => {
    backend.permission.mockRejectedValueOnce(new TypeError('permission network diagnostic'))
    const { user, picker } = await openUploadPage()
    await user.upload(picker, file())
    await user.click(button('Upload file'))

    const error = await screen.findByText('Unable to reach the file service. Please try again.')
    expect(error.getAttribute('role')).toBe('alert')
    expect(screen.queryByText(/permission network diagnostic/)).toBeNull()
    expect(transfers).toHaveLength(0)
    expect(backend.complete).not.toHaveBeenCalled()
    expect(button('Upload file').disabled).toBe(false)
  })

  it('requests permission, sends raw bytes and progress to S3, and waits for backend confirmation before success', async () => {
    const verification = deferred()
    backend.complete.mockReturnValueOnce(verification.promise)
    const { selected, progress, transfer } = await startTransfer()

    expect(backend.permission).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      body: JSON.stringify({ fileName: 'notes.txt', mimeType: 'text/plain', size: 8 }),
    }))
    expect(transfer).toMatchObject({ method: 'PUT', url: s3Url, withCredentials: false })
    expect(transfer.headers).toEqual(headers)
    expect(transfer.file).toBe(selected)
    act(() => transfer.progress(4))
    expect(progress.getAttribute('aria-valuenow')).toBe('50')
    act(() => transfer.progress(8))
    expect(backend.complete).not.toHaveBeenCalled()

    act(() => transfer.reply(200))
    const verifying = await screen.findByRole('progressbar', { name: 'Verifying upload…' })
    expect(verifying.hasAttribute('aria-valuenow')).toBe(false)
    expect(screen.queryByText('Upload complete.')).toBeNull()
    await waitFor(() => expect(backend.complete).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      method: 'POST', credentials: 'same-origin', body: undefined,
    })))

    verification.resolve(response(200, { fileId, status: 'uploaded' }))
    expect((await screen.findByText('Upload complete.')).getAttribute('role')).toBe('status')
    await screen.findByRole('button', { name: 'Choose file' })
    expect(screen.queryByText('notes.txt')).toBeNull()
    expect(button('Upload file').disabled).toBe(true)
  })

  it('blocks repeated submissions while requesting permission and transferring', async () => {
    const permission = deferred()
    backend.permission.mockReturnValueOnce(permission.promise)
    const { user, picker } = await openUploadPage()
    await user.upload(picker, file())
    const form = button('Upload file').form
    fireEvent.submit(form)
    fireEvent.submit(form)
    await screen.findByText('Preparing upload...')
    expect(backend.permission).toHaveBeenCalledOnce()
    expect(button('Upload file').disabled).toBe(true)

    permission.resolve(response(201, { fileId, uploadUrl: s3Url, expiresIn: 299, headers }))
    await screen.findByRole('progressbar')
    fireEvent.submit(form)
    expect(backend.permission).toHaveBeenCalledOnce()
    expect(transfers).toHaveLength(1)
  })

  it('aborts an active PUT and schedules cleanup for its file ID', async () => {
    const { user, transfer } = await startTransfer()
    await user.click(button('Cancel upload'))
    await screen.findByText(/Upload cancelled/)
    expect(transfer.aborted).toBe(true)
    expect(backend.cancel).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ method: 'POST', body: undefined }))
    expect(backend.complete).not.toHaveBeenCalled()
    expect(button('Upload file').disabled).toBe(false)
  })

  it('disables cancellation until permission returns the file ID, then cancels the transfer', async () => {
    const permission = deferred()
    backend.permission.mockReturnValueOnce(permission.promise)
    const { user, picker } = await openUploadPage()
    await user.upload(picker, file())
    await user.click(button('Upload file'))
    expect((await screen.findByText('Preparing upload...')).getAttribute('role')).toBe('status')
    expect(button('Cancel upload').disabled).toBe(true)
    await user.click(button('Cancel upload'))
    expect(backend.permission.mock.calls[0][0].signal.aborted).toBe(false)
    expect(backend.cancel).not.toHaveBeenCalled()
    expect(transfers).toHaveLength(0)

    permission.resolve(response(201, { fileId, uploadUrl: s3Url, expiresIn: 299, headers }))
    await screen.findByRole('progressbar', { name: 'Transferring file to storage…' })
    expect(button('Cancel upload').disabled).toBe(false)
    await user.click(button('Cancel upload'))
    await screen.findByText(/Upload cancelled/)
    expect(transfers[0].aborted).toBe(true)
    expect(backend.cancel).toHaveBeenCalledOnce()
  })

  it('ignores direct cancellation calls before a valid file ID is received', async () => {
    const permission = deferred()
    backend.permission.mockReturnValueOnce(permission.promise)
    const { result } = renderHook(() => useFileUpload({}))

    act(() => { void result.current.startUpload([file()]) })
    await act(async () => result.current.cancel())
    expect(result.current.upload.phase).toBe('requesting')
    expect(backend.permission.mock.calls[0][0].signal.aborted).toBe(false)

    await act(async () => permission.resolve(response(201, { fileId: 'invalid', uploadUrl: s3Url, expiresIn: 299, headers })))
    expect(result.current.upload.phase).toBe('error')
    expect(transfers).toHaveLength(0)
    expect(backend.cancel).not.toHaveBeenCalled()
  })

  it('checks the existing file after an uncertain network failure during PUT', async () => {
    backend.complete.mockResolvedValueOnce(response(409, { error: 'Object not found yet.' }))
    const { transfer } = await startTransfer()
    act(() => transfer.dispatchEvent(new Event('error')))
    expect((await screen.findByText(/Storage has not confirmed the file/)).getAttribute('role')).toBe('alert')
    expect(button('Retry confirmation').disabled).toBe(false)
    expect(backend.complete).toHaveBeenCalledOnce()
    expect(backend.permission).toHaveBeenCalledOnce()
    expect(transfers).toHaveLength(1)
  })

  it('shows an expired presigned URL without displaying diagnostics or claiming success', async () => {
    const { transfer } = await startTransfer()
    act(() => transfer.reply(403, '<Error><Code>ExpiredToken</Code><Message>internal diagnostic</Message></Error>'))
    expect(await screen.findByText(/The upload permission expired/)).toBeTruthy()
    expect(screen.queryByText(/internal diagnostic|signature=fixture|Upload complete/)).toBeNull()
    expect(backend.complete).not.toHaveBeenCalled()
    expect(button('Upload file').disabled).toBe(true)
  })

  it('retries only confirmation after a backend failure and confirmation network failure', async () => {
    backend.complete.mockResolvedValueOnce(response(503, { error: 'internal diagnostic' }))
      .mockRejectedValueOnce(new TypeError('network diagnostic'))
    const { user, transfer } = await startTransfer()
    act(() => transfer.reply(200))

    expect((await screen.findByText(/Could not verify the upload/)).getAttribute('role')).toBe('alert')
    await user.click(button('Retry confirmation'))
    await waitFor(() => expect(backend.complete).toHaveBeenCalledTimes(2))
    await screen.findByText(/Could not verify the upload/)
    expect(screen.queryByText(/internal diagnostic|network diagnostic/)).toBeNull()
    await user.click(button('Retry confirmation'))
    await screen.findByText('Upload complete.')
    expect(backend.complete).toHaveBeenCalledTimes(3)
    expect(backend.permission).toHaveBeenCalledOnce()
    expect(transfers).toHaveLength(1)
  })

  it('treats a verification metadata mismatch as terminal until cleanup', async () => {
    backend.complete.mockResolvedValueOnce(response(422, { error: 'Metadata mismatch.' }))
    const { user, transfer } = await startTransfer()
    act(() => transfer.reply(200))
    await screen.findByText(/This file did not pass verification/)
    expect(screen.queryByRole('button', { name: 'Retry confirmation' })).toBeNull()
    await user.click(button('Cancel upload'))
    await screen.findByText(/Upload cancelled/)
    expect(button('Upload file').disabled).toBe(false)
  })

  it('aborts verification on unmount', async () => {
    const verification = deferred()
    backend.complete.mockReturnValueOnce(verification.promise)
    const { transfer, unmount } = await startTransfer()
    act(() => transfer.reply(200))
    await waitFor(() => expect(backend.complete).toHaveBeenCalledOnce())
    unmount()
    expect(backend.complete.mock.calls[0][0].signal.aborted).toBe(true)
    await act(async () => verification.resolve(response(200, { fileId, status: 'uploaded' })))
    expect(screen.queryByText('Upload complete.')).toBeNull()
  })
})

describe('authentication', () => {
  it('keeps upload controls hidden and redirects when there is no session', async () => {
    const navigate = mockLoginNavigation()
    backend.session.mockResolvedValueOnce(response(401, { error: 'Log in to continue.' }))
    render(<UploadPage />)
    expect(screen.getByRole('status').textContent).toMatch(/Checking your session/)
    await waitFor(() => expect(navigate).toHaveBeenCalledExactlyOnceWith('/login'))
    expect(screen.queryByRole('button', { name: 'Choose file' })).toBeNull()
    expect(backend.permission).not.toHaveBeenCalled()
  })

  it('redirects on session expiry during verification without showing success', async () => {
    const navigate = mockLoginNavigation()
    backend.complete.mockResolvedValueOnce(response(401, { error: 'Log in to continue.' }))
    const { transfer } = await startTransfer()
    act(() => transfer.reply(200))
    await waitFor(() => expect(navigate).toHaveBeenCalledExactlyOnceWith('/login'))
    expect(screen.queryByText('Upload complete.')).toBeNull()
    expect(backend.permission).toHaveBeenCalledOnce()
  })

  it('lets the user retry a temporary session lookup failure before showing upload controls', async () => {
    backend.session.mockResolvedValueOnce(response(503, { error: 'Session service unavailable.' }))
    const user = userEvent.setup()
    render(<UploadPage />)
    const error = await screen.findByRole('alert')
    expect(error.textContent).toBe('Session service unavailable.')
    expect(screen.queryByRole('button', { name: 'Choose file' })).toBeNull()
    await user.click(button('Retry session check'))
    await screen.findByRole('button', { name: 'Choose file' })
    expect(backend.session).toHaveBeenCalledTimes(2)
  })
})
