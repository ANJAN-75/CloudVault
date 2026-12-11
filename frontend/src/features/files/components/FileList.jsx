import { FileText, Image, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '../../../components/ui/button'
import { StatusMessage } from '../../../components/ui/status-message'
import { formatFileSize } from '../formatFileSize.js'
import DeleteFileDialog from './DeleteFileDialog.jsx'

const fileTypes = { 'application/pdf': 'PDF', 'image/jpeg': 'JPEG', 'image/png': 'PNG', 'text/plain': 'TXT' }
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

export default function FileList({ query, onDeleted }) {
  const [selectedFile, setSelectedFile] = useState(null)
  const [notice, setNotice] = useState(null)
  const trigger = useRef(null)
  const list = useRef(null)
  const { data, error, isPending, isFetching, isFetchingNextPage, isFetchNextPageError, hasNextPage, refetch, fetchNextPage } = query
  const files = data?.pages.flatMap((page) => page.files) ?? []

  function chooseFile(file, button) {
    trigger.current = button
    setSelectedFile(file)
  }

  function cancelDeletion() {
    setSelectedFile(null)
    if (trigger.current?.isConnected) trigger.current.focus()
    else list.current.focus()
  }

  function finishDeletion(file, status) {
    setSelectedFile(null)
    setNotice({ name: file.name, pending: status === 202 })
    list.current.focus()
    void onDeleted()
  }

  return (
    <div ref={list} tabIndex={-1} className="grid w-full min-w-0 gap-3">
      {notice && (
        <StatusMessage tone={notice.pending ? 'info' : 'success'}>
          {notice.pending ? `Deletion requested for ${notice.name}. Storage cleanup is pending.` : `Deleted ${notice.name}.`}
        </StatusMessage>
      )}
      {isPending && <StatusMessage busy>Loading your files…</StatusMessage>}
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
      {!files.length && !error && !isPending && <StatusMessage>No uploaded files yet.</StatusMessage>}
      {files.length > 0 && (
        <>
          <StatusMessage>{files.length} {files.length === 1 ? 'file' : 'files'} shown</StatusMessage>
          <ul aria-label="Uploaded files" className="m-0 list-none divide-y divide-vault-line p-0">
            {files.map((file) => <FileRow key={file.id} file={file} onDelete={chooseFile} />)}
          </ul>
        </>
      )}
      {hasNextPage && (
        <Button variant="outline" className="min-h-11 justify-self-start" disabled={isFetching} onClick={() => fetchNextPage()}>
          {isFetchingNextPage ? 'Loading more…' : isFetchNextPageError ? 'Retry loading more' : 'Load more'}
        </Button>
      )}
      {selectedFile && <DeleteFileDialog file={selectedFile} onDismiss={cancelDeletion} onDeleted={finishDeletion} />}
    </div>
  )
}

function FileRow({ file, onDelete }) {
  const { name, mimeType, size, createdAt } = file
  const image = mimeType.startsWith('image/')

  return (
    <li className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-x-4">
      <span className="flex min-w-0 items-center gap-2 font-semibold">
        {image ? <Image aria-hidden="true" size={18} className="shrink-0 text-vault-blue" />
          : <FileText aria-hidden="true" size={18} className="shrink-0 text-vault-blue" />}
        <span className="min-w-0 wrap-anywhere">{name}</span>
      </span>
      <dl className="col-start-1 row-start-2 m-0 flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-vault-muted sm:col-start-2 sm:row-start-1 sm:grid sm:grid-cols-[minmax(3.5rem,auto)_minmax(5rem,auto)_minmax(7rem,auto)]">
        <div><dt className="sr-only">File type</dt><dd className="m-0 wrap-anywhere">{fileTypes[mimeType] ?? mimeType}</dd></div>
        <div><dt className="sr-only">File size</dt><dd className="m-0">{formatFileSize(size)}</dd></div>
        <div><dt className="sr-only">Date added</dt><dd className="m-0"><time dateTime={createdAt}>{dateFormat.format(new Date(createdAt))}</time></dd></div>
      </dl>
      <Button
        variant="outline"
        className="col-start-2 row-start-1 size-11 px-0 sm:col-start-3"
        aria-label={`Delete ${name}`}
        onClick={(event) => onDelete(file, event.currentTarget)}
      >
        <Trash2 aria-hidden="true" />
      </Button>
    </li>
  )
}
