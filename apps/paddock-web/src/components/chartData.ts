export interface ChartDatum {
  time: number
  [key: string]: number | null
}

export const DEFAULT_MAX_CHART_POINTS = 1200

function evenlySample(
  data: ChartDatum[],
  limit: number,
  requiredIndices: number[] = [],
): ChartDatum[] {
  if (limit === 1) return [data[requiredIndices[0] ?? 0]]

  const required = new Set(requiredIndices)
  if (required.size >= limit) {
    return [...required]
      .slice(0, limit)
      .sort((a, b) => a - b)
      .map((index) => data[index])
  }

  const indices = new Set<number>(required)
  const step = (data.length - 1) / (limit - 1)
  for (let index = 0; index < limit; index += 1) {
    indices.add(Math.round(index * step))
  }

  // Keep the requested points and remove regular samples only when necessary.
  const removable = [...indices]
    .filter((index) => !required.has(index))
    .sort((a, b) => b - a)
  while (indices.size > limit && removable.length > 0) {
    indices.delete(removable.pop() as number)
  }

  return [...indices].sort((a, b) => a - b).map((index) => data[index])
}

function extremaIndices(
  data: ChartDatum[],
  key: string,
  start: number,
  end: number,
): [number | null, number | null] {
  let minimumIndex: number | null = null
  let maximumIndex: number | null = null
  let minimum = Number.POSITIVE_INFINITY
  let maximum = Number.NEGATIVE_INFINITY

  for (let index = start; index < end; index += 1) {
    const value = data[index][key]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    if (value < minimum) {
      minimum = value
      minimumIndex = index
    }
    if (value > maximum) {
      maximum = value
      maximumIndex = index
    }
  }

  return [minimumIndex, maximumIndex]
}

/**
 * Return the points whose time falls within [min, max]. Assumes the data is
 * sorted by time (the parser guarantees it) and uses binary search, so it
 * stays cheap even for long sessions.
 */
export function sliceByTimeRange(
  data: ChartDatum[],
  min: number,
  max: number,
): ChartDatum[] {
  if (data.length === 0) return data

  let low = 0
  let high = data.length - 1
  let start = data.length
  while (low <= high) {
    const middle = Math.floor((low + high) / 2)
    if (data[middle].time >= min) {
      start = middle
      high = middle - 1
    } else {
      low = middle + 1
    }
  }
  if (start === data.length) return []

  low = start
  high = data.length - 1
  let end = -1
  while (low <= high) {
    const middle = Math.floor((low + high) / 2)
    if (data[middle].time <= max) {
      end = middle
      low = middle + 1
    } else {
      high = middle - 1
    }
  }
  if (end < start) return []

  return data.slice(start, end + 1)
}

/**
 * Keep the shape of every series while reducing the number of SVG points.
 * Each bucket contributes its endpoints and the minimum/maximum point of each
 * series. Missing values are ignored. The caller still has the original data
 * for tables and statistics.
 */
export function downsampleChartData(
  data: ChartDatum[],
  seriesKeys: string[],
  maxPoints = DEFAULT_MAX_CHART_POINTS,
): ChartDatum[] {
  if (data.length === 0) return data

  const limit = Number.isFinite(maxPoints)
    ? Math.max(1, Math.floor(maxPoints))
    : DEFAULT_MAX_CHART_POINTS
  if (data.length <= limit) return data
  if (limit === 1) return [data[0]]

  const candidatesPerBucket = 2 + seriesKeys.length * 2
  const bucketCount = Math.max(1, Math.floor(limit / candidatesPerBucket))
  const bucketSize = Math.ceil(data.length / bucketCount)
  const selected = new Set<number>()

  for (let start = 0; start < data.length; start += bucketSize) {
    const end = Math.min(data.length, start + bucketSize)
    selected.add(start)
    selected.add(end - 1)

    for (const key of seriesKeys) {
      const [minimumIndex, maximumIndex] = extremaIndices(data, key, start, end)
      if (minimumIndex !== null) selected.add(minimumIndex)
      if (maximumIndex !== null) selected.add(maximumIndex)
    }
  }

  const indices = [...selected].sort((a, b) => a - b)
  // Very small limits can produce more candidates than requested. Keep the
  // global extrema and endpoints when there is enough room for them.
  if (indices.length > limit) {
    const requiredIndices = [0, data.length - 1]
    for (const key of seriesKeys) {
      const [minimumIndex, maximumIndex] = extremaIndices(data, key, 0, data.length)
      if (minimumIndex !== null) requiredIndices.push(minimumIndex)
      if (maximumIndex !== null) requiredIndices.push(maximumIndex)
    }
    return evenlySample(data, limit, requiredIndices)
  }
  return indices.map((index) => data[index])
}
