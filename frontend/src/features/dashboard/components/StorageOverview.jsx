import { Button } from '../../../components/ui/button'
import { Progress } from '../../../components/ui/progress'
import { StatusMessage } from '../../../components/ui/status-message'
import { formatFileSize } from '../../files/formatFileSize.js'

const percentFormat = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 })

export default function StorageOverview({ query }) {
  const { data, error, isPending, isFetching, refetch } = query

  if (isPending) return <StatusMessage busy>Loading storage usage…</StatusMessage>

  return (
    <div className="grid w-full min-w-0 gap-4">
      {error && (
        <div className="grid justify-items-start gap-2">
          <StatusMessage tone="error">{error.message}</StatusMessage>
          <Button variant="outline" className="min-h-11" disabled={isFetching} onClick={() => refetch()}>
            Retry storage usage
          </Button>
        </div>
      )}
      {data && <StorageTotals quota={data} />}
    </div>
  )
}

function StorageTotals({ quota }) {
  const { totalBytes, usedBytes, reservedBytes, availableBytes } = quota
  const usage = totalBytes ? usedBytes / totalBytes : Number(usedBytes > 0)
  const usageLabel = !totalBytes && usedBytes > 0 ? 'Over storage limit' : `${percentFormat.format(usage)} used`
  const usedPercent = Math.min(100, usage * 100)
  const reservedPercent = totalBytes ? reservedBytes / totalBytes * 100 : Number(reservedBytes > 0) * 100
  const occupiedPercent = Math.min(100, usedPercent + reservedPercent)

  return (
    <>
      <div
        aria-hidden="true"
        className="storage-ring mx-auto"
        style={{ '--storage-used': `${usedPercent}%`, '--storage-occupied': `${occupiedPercent}%` }}
      >
        <div className="storage-ring-center">
          <span className="font-montserrat text-lg font-semibold tabular-nums">{formatFileSize(availableBytes)}</span>
          <span className="text-xs text-vault-muted">Free space</span>
        </div>
      </div>
      <div className="grid gap-2">
        <span className="text-sm font-semibold tabular-nums">{usageLabel}</span>
        <Progress aria-label="Storage used" aria-valuetext={usageLabel} value={usedPercent} className="h-2" />
      </div>
      <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 text-sm tabular-nums">
        <StorageAmount label="Total" bytes={totalBytes} />
        <StorageAmount label="Used" bytes={usedBytes} swatch="used" />
        {reservedBytes > 0 && <StorageAmount label="Reserved" bytes={reservedBytes} swatch="reserved" />}
        <StorageAmount label="Available" bytes={availableBytes} swatch="available" />
      </dl>
    </>
  )
}

function StorageAmount({ label, bytes, swatch }) {
  return (
    <>
      <dt className="flex items-center gap-2 text-vault-muted">
        {swatch && <span aria-hidden="true" className="storage-swatch" data-storage-segment={swatch} />}
        {label}
      </dt>
      <dd className="m-0 text-right">{formatFileSize(bytes)}</dd>
    </>
  )
}
