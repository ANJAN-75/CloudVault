const MiB = 1024 ** 2

export function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`
  const value = bytes < MiB ? bytes / 1024 : bytes / MiB
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)} ${bytes < MiB ? 'KiB' : 'MiB'}`
}
