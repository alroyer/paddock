export interface ChartDatum {
  time: number
  [key: string]: number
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

/**
 * Keep the shape of every series while reducing the number of SVG points.
 * Each bucket contributes its endpoints and the minimum/maximum point of each
 * series. The caller still has the original data for tables and statistics.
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
      let minimumIndex = start
      let maximumIndex = start
      for (let index = start + 1; index < end; index += 1) {
        if (data[index][key] < data[minimumIndex][key]) minimumIndex = index
        if (data[index][key] > data[maximumIndex][key]) maximumIndex = index
      }
      selected.add(minimumIndex)
      selected.add(maximumIndex)
    }
  }

  const indices = [...selected].sort((a, b) => a - b)
  // Very small limits can produce more candidates than requested. Keep the
  // global extrema and endpoints when there is enough room for them.
  if (indices.length > limit) {
    const requiredIndices = [0, data.length - 1]
    for (const key of seriesKeys) {
      let minimumIndex = 0
      let maximumIndex = 0
      for (let index = 1; index < data.length; index += 1) {
        if (data[index][key] < data[minimumIndex][key]) minimumIndex = index
        if (data[index][key] > data[maximumIndex][key]) maximumIndex = index
      }
      requiredIndices.push(minimumIndex, maximumIndex)
    }
    return evenlySample(data, limit, requiredIndices)
  }
  return indices.map((index) => data[index])
}
