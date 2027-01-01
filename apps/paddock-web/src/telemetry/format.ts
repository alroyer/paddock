export function formatTime(seconds: number, decimals = 0): string {
  if (!Number.isFinite(seconds)) return '—'

  const safeSeconds = Math.max(0, seconds)
  const factor = 10 ** decimals
  const roundedSeconds = Math.round(safeSeconds * factor) / factor
  const minutes = Math.floor(roundedSeconds / 60)
  const remaining = roundedSeconds - minutes * 60
  const formattedSeconds = remaining.toFixed(decimals)

  const secondsWidth = decimals === 0 ? 2 : decimals + 3
  return `${minutes}:${formattedSeconds.padStart(secondsWidth, '0')}`
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`

  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }

  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unitIndex]}`
}

export function formatNumber(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '—'
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value)
}
