import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import CredentialsForm from '../src/auth/components/CredentialsForm'
import LogoutPage from '../src/auth/pages/LogoutPage'
import AppRoutes from '../src/routes/AppRoutes'

const user = { id: 'test-user', name: 'Asha Rao', email: 'asha@example.test' }
const emptyFiles = { files: [], nextCursor: null }
const defaultQuota = { totalBytes: 1024 ** 3, usedBytes: 0, reservedBytes: 0, availableBytes: 1024 ** 3 }
const firstFile = {
  id: '0123456789abcdef01234567', name: 'Project brief.pdf', mimeType: 'application/pdf',
  size: 2048, createdAt: '2026-12-11T10:00:00.000Z',
}
let fetchApi
let fetchQuota
let replace
const dialogMethods = {
  showModal() { this.open = true },
  close() { this.open = false },
}
const installedDialogMethods = Object.keys(dialogMethods).filter((name) => !HTMLDialogElement.prototype[name])

beforeEach(() => {
  for (const name of installedDialogMethods) {
    Object.defineProperty(HTMLDialogElement.prototype, name, { configurable: true, value: dialogMethods[name] })
  }
  fetchApi = vi.fn(async (path) => {
    if (path === '/api/files') return Response.json(emptyFiles)
    throw new Error(`Unexpected dashboard test request: ${path}`)
  })
  fetchQuota = vi.fn(async () => Response.json(defaultQuota))
  replace = vi.fn()
  const browser = window
  vi.stubGlobal('fetch', (path, options) => path === '/api/files/quota' ? fetchQuota(options) : fetchApi(path, options))
  vi.stubGlobal('window', new Proxy(browser, {
    get(target, property) {
      if (property === 'location') return { origin: browser.location.origin, replace }
      return Reflect.get(target, property, target)
    },
  }))
})

afterEach(() => {
  cleanup()
  for (const name of installedDialogMethods) delete HTMLDialogElement.prototype[name]
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function openAccount() {
  return render(<MemoryRouter initialEntries={['/account']}><AppRoutes /></MemoryRouter>)
}

it('opens the dashboard after successful login', async () => {
  fetchApi.mockResolvedValueOnce(Response.json({ user: { id: user.id, email: user.email } }))
  const browser = userEvent.setup()
  render(<CredentialsForm />)
  await browser.type(screen.getByLabelText('Email address'), user.email)
  await browser.type(screen.getByLabelText('Password', { selector: 'input' }), 'isolated-test-password')
  await browser.click(screen.getByRole('button', { name: 'Log in' }))

  expect(fetchApi).toHaveBeenCalledWith('/api/auth/login', expect.objectContaining({ method: 'POST' }))
  expect(replace).toHaveBeenCalledWith('/account')
})

it('restores the account session and shows the profile and workspace sections', async () => {
  fetchApi.mockResolvedValueOnce(Response.json({ user }))
  openAccount()

  expect(await screen.findByRole('heading', { name: 'Welcome, Asha' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'CloudVault' }).getAttribute('href')).toBe('/')
  expect(screen.getByText(user.name)).toBeTruthy()
  expect(screen.getByText(user.email)).toBeTruthy()
  expect(screen.getByText('AR')).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'File upload' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'My files' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Storage overview' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Choose file' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Log out' }).getAttribute('href')).toBe('/logout')
  expect(await screen.findByText('No uploaded files yet.')).toBeTruthy()
  expect(await within(screen.getByRole('region', { name: 'Storage overview' })).findByText('0% used')).toBeTruthy()
  expect(fetchApi).toHaveBeenCalledTimes(2)
  expect(fetchApi).toHaveBeenCalledWith('/api/auth/session', expect.objectContaining({ credentials: 'same-origin' }))
})

it('redirects signed-out visitors before rendering the dashboard', async () => {
  fetchApi.mockResolvedValueOnce(Response.json({ error: 'Log in to continue.' }, { status: 401 }))
  openAccount()

  await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'))
  expect(screen.queryByRole('region', { name: 'Your profile' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Choose file' })).toBeNull()
  expect(fetchApi).toHaveBeenCalledTimes(1)
  expect(fetchQuota).not.toHaveBeenCalled()
})

it('uses actual storage totals and shows a retryable error before quota loads', async () => {
  const browser = userEvent.setup()
  const mebibyte = 1024 ** 2
  fetchApi.mockResolvedValueOnce(Response.json({ user }))
  fetchQuota.mockResolvedValueOnce(Response.json({ error: 'Storage accounting is not ready.' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({
      totalBytes: 2 * 1024 ** 3, usedBytes: 512 * mebibyte, reservedBytes: 256 * mebibyte, availableBytes: 1280 * mebibyte,
    }))
  openAccount()

  const overview = await screen.findByRole('region', { name: 'Storage overview' })
  expect(await within(overview).findByText('Storage accounting is not ready.')).toBeTruthy()
  expect(within(overview).queryByRole('progressbar')).toBeNull()
  await browser.click(within(overview).getByRole('button', { name: 'Retry storage usage' }))

  expect(await within(overview).findByText('25% used')).toBeTruthy()
  expect(within(overview).getByRole('progressbar', { name: 'Storage used' }).getAttribute('aria-valuenow')).toBe('25')
  for (const [label, value] of [['Total', '2 GiB'], ['Used', '512 MiB'], ['Reserved', '256 MiB'], ['Available', '1.3 GiB']]) {
    expect(within(overview).getByText(label).nextElementSibling.textContent).toBe(value)
  }
})

it('loads file metadata and appends the next page using the cursor', async () => {
  let respond
  const pending = new Promise((resolve) => { respond = resolve })
  const cursor = `${firstFile.createdAt}~${firstFile.id}`
  const nextFile = { ...firstFile, id: '1123456789abcdef01234567', name: 'Earlier file.pdf' }
  fetchApi.mockResolvedValueOnce(Response.json({ user }))
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce(Response.json({ files: [nextFile], nextCursor: null }))
  const browser = userEvent.setup()
  openAccount()

  expect(await screen.findByText('Loading your files…')).toBeTruthy()
  respond(Response.json({ files: [firstFile], nextCursor: cursor }))
  expect(await screen.findByText(firstFile.name)).toBeTruthy()
  expect(screen.getByText('PDF')).toBeTruthy()
  expect(screen.getByText('2 KiB')).toBeTruthy()
  expect(screen.getByText('Date added').nextElementSibling.firstElementChild.dateTime).toBe(firstFile.createdAt)
  expect(screen.getByText('1 file shown')).toBeTruthy()
  await browser.click(screen.getByRole('button', { name: 'Load more' }))

  expect(await screen.findByText(nextFile.name)).toBeTruthy()
  expect(screen.getByText(firstFile.name)).toBeTruthy()
  expect(screen.getByText('2 files shown')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
  expect(fetchApi).toHaveBeenLastCalledWith(`/api/files?${new URLSearchParams({ cursor })}`, expect.objectContaining({ method: 'GET' }))
})

it('shows a file list error and retries without affecting the account session', async () => {
  fetchApi.mockResolvedValueOnce(Response.json({ user }))
    .mockResolvedValueOnce(Response.json({ error: 'File list is unavailable.' }, { status: 503 }))
  const browser = userEvent.setup()
  openAccount()

  expect(await screen.findByText('File list is unavailable.')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Choose file' })).toBeTruthy()
  await browser.click(screen.getByRole('button', { name: 'Retry file list' }))
  expect(await screen.findByText('No uploaded files yet.')).toBeTruthy()
  expect(fetchApi.mock.calls.map(([path]) => path)).toEqual(['/api/auth/session', '/api/files', '/api/files'])
})

async function openDeleteDialog(browser) {
  fetchApi.mockResolvedValueOnce(Response.json({ user }))
    .mockResolvedValueOnce(Response.json({ files: [firstFile], nextCursor: null }))
  openAccount()
  const trigger = await screen.findByRole('button', { name: `Delete ${firstFile.name}` })
  await browser.click(trigger)
  const dialog = screen.getByRole('alertdialog', { name: 'Delete file?' })
  return { trigger, dialog }
}

it('shows the filename, focuses Cancel, and dismisses without deleting', async () => {
  const browser = userEvent.setup()
  const { trigger, dialog } = await openDeleteDialog(browser)

  expect(within(dialog).getByText(firstFile.name)).toBeTruthy()
  const cancel = within(dialog).getByRole('button', { name: 'Cancel' })
  expect(document.activeElement).toBe(cancel)
  await browser.click(cancel)

  expect(screen.queryByRole('alertdialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
  expect(fetchApi.mock.calls.map(([path]) => path)).toEqual(['/api/auth/session', '/api/files'])
})

it.each([
  [202, `Deletion requested for ${firstFile.name}. Storage cleanup is pending.`],
  [204, `Deleted ${firstFile.name}.`],
])('refreshes files and storage after deletion returns %s', async (status, message) => {
  const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries')
  const browser = userEvent.setup()
  const { dialog } = await openDeleteDialog(browser)
  let respond
  fetchApi.mockReturnValueOnce(new Promise((resolve) => { respond = resolve }))
  const confirm = within(dialog).getByRole('button', { name: 'Delete' })
  await browser.click(confirm)
  expect(confirm.disabled).toBe(true)
  expect(within(dialog).getByText('Requesting deletion…')).toBeTruthy()
  fireEvent.submit(confirm.form)
  expect(fetchApi).toHaveBeenCalledTimes(3)
  expect(fetchApi).toHaveBeenLastCalledWith(`/api/files/${firstFile.id}`, expect.objectContaining({ method: 'DELETE' }))
  expect(invalidate).not.toHaveBeenCalled()

  respond(new Response(null, { status }))
  expect(await screen.findByText(message)).toBeTruthy()
  expect(await screen.findByText('No uploaded files yet.')).toBeTruthy()
  expect(screen.queryByText(firstFile.name)).toBeNull()
  expect(fetchApi).toHaveBeenLastCalledWith('/api/files', expect.objectContaining({ method: 'GET' }))
  expect(invalidate).toHaveBeenCalledExactlyOnceWith({ queryKey: ['storage', user.id], exact: true })
  expect(fetchQuota).toHaveBeenCalledTimes(2)
})

it('keeps failed deletions in the list and retries the same file from the dialog', async () => {
  const browser = userEvent.setup()
  const { dialog } = await openDeleteDialog(browser)
  fetchApi.mockResolvedValueOnce(Response.json({ error: 'Could not schedule file cleanup.' }, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  const confirm = within(dialog).getByRole('button', { name: 'Delete' })
  await browser.click(confirm)

  expect(await within(dialog).findByText('Could not schedule file cleanup.')).toBeTruthy()
  expect(within(screen.getByRole('list', { name: 'Uploaded files' })).getByText(firstFile.name)).toBeTruthy()
  expect(fetchApi).toHaveBeenCalledTimes(3)
  await browser.click(confirm)

  expect(await screen.findByText(`Deleted ${firstFile.name}.`)).toBeTruthy()
  expect(fetchApi.mock.calls.slice(2).map(([path]) => path)).toEqual([`/api/files/${firstFile.id}`, `/api/files/${firstFile.id}`, '/api/files'])
})

it('lets the user retry a temporary session failure', async () => {
  fetchApi.mockRejectedValueOnce(new Error('Network error')).mockResolvedValueOnce(Response.json({ user }))
  const browser = userEvent.setup()
  openAccount()

  expect(await screen.findByRole('alert')).toBeTruthy()
  await browser.click(screen.getByRole('button', { name: 'Retry session check' }))

  expect(await screen.findByRole('heading', { name: 'Welcome, Asha' })).toBeTruthy()
})

it('keeps the existing logout confirmation and post-logout redirect', async () => {
  fetchApi.mockResolvedValueOnce(new Response(null, { status: 204 }))
  const browser = userEvent.setup()
  render(<LogoutPage />)
  await browser.click(screen.getByRole('button', { name: 'Log out' }))

  expect(fetchApi).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST' }))
  expect(replace).toHaveBeenCalledWith('/login?loggedOut=1')
})
