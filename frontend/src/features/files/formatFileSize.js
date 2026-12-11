const KiB = 1024
const MiB = KiB ** 2
const GiB = KiB ** 3
const sizeFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

export function formatFileSize(bytes) {
  if (bytes < KiB) return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`
  if (bytes < MiB) return `${sizeFormat.format(bytes / KiB)} KiB`
  if (bytes < GiB) return `${sizeFormat.format(bytes / MiB)} MiB`
  return `${sizeFormat.format(bytes / GiB)} GiB`
}
