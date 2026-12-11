import { FileText, Image } from 'lucide-react'
import { Button } from '../../../components/ui/button'
import { StatusMessage } from '../../../components/ui/status-message'
import { formatFileSize } from '../formatFileSize.js'

const fileTypes = { 'application/pdf': 'PDF', 'image/jpeg': 'JPEG', 'image/png': 'PNG', 'text/plain': 'TXT' }
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

export default function FileList({ query }) {
  const { data, error, isPending, isFetching, isFetchingNextPage, isFetchNextPageError, hasNextPage, refetch, fetchNextPage } = query
  const files = data?.pages.flatMap((page) => page.files) ?? []

  if (isPending) return <StatusMessage busy>Loading your files…</StatusMessage>

  return (
    <div className="grid w-full min-w-0 gap-3">
      {error && (
        <div className="grid justify-items-start gap-2">
          <StatusMessage tone="error">{error.message}</StatusMessage>
          {!isFetchNextPageError && (
            <Button variant="outline" className="min-h-11" disabled={isFetching} onClick={() => refetch()}>
              Retry file list
            </Button>
          )}
        </div>
      )}
      {!files.length && !error && <StatusMessage>No uploaded files yet.</StatusMessage>}
      {files.length > 0 && (
        <>
          <StatusMessage>{files.length} {files.length === 1 ? 'file' : 'files'} shown</StatusMessage>
          <ul aria-label="Uploaded files" className="m-0 list-none divide-y divide-vault-line p-0">
            {files.map((file) => <FileRow key={file.id} file={file} />)}
          </ul>
        </>
      )}
      {hasNextPage && (
        <Button variant="outline" className="min-h-11 justify-self-start" disabled={isFetching} onClick={() => fetchNextPage()}>
          {isFetchingNextPage ? 'Loading more…' : isFetchNextPageError ? 'Retry loading more' : 'Load more'}
        </Button>
      )}
    </div>
  )
}

function FileRow({ file }) {
  const { name, mimeType, size, createdAt } = file
  const image = mimeType.startsWith('image/')

  return (
    <li className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
      <span className="flex min-w-0 items-center gap-2 font-semibold">
        {image ? <Image aria-hidden="true" size={18} className="shrink-0 text-vault-blue" />
          : <FileText aria-hidden="true" size={18} className="shrink-0 text-vault-blue" />}
        <span className="min-w-0 wrap-anywhere">{name}</span>
      </span>
      <dl className="m-0 flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-vault-muted sm:grid sm:grid-cols-[minmax(3.5rem,auto)_minmax(5rem,auto)_minmax(7rem,auto)]">
        <div><dt className="sr-only">File type</dt><dd className="m-0 wrap-anywhere">{fileTypes[mimeType] ?? mimeType}</dd></div>
        <div><dt className="sr-only">File size</dt><dd className="m-0">{formatFileSize(size)}</dd></div>
        <div><dt className="sr-only">Date added</dt><dd className="m-0"><time dateTime={createdAt}>{dateFormat.format(new Date(createdAt))}</time></dd></div>
      </dl>
    </li>
  )
}
