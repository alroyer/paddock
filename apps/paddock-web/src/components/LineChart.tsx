import { useMemo, useState } from 'react'
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react'
import { formatNumber, formatTime } from '../telemetry/format'
import { downsampleChartData } from './chartData'
import type { ChartDatum } from './chartData'

export type { ChartDatum } from './chartData'

export interface ChartSeries {
  key: string
  label: string
  color: string
  unit: string
  dash?: string
  format?: (value: number) => string
}

type LineChartProps = {
  title: string
  description: string
  data: ChartDatum[]
  series: ChartSeries[]
  yDomain?: [number, number]
  xDomain?: [number, number]
}

const WIDTH = 960
const HEIGHT = 300
const MARGIN = { top: 22, right: 24, bottom: 48, left: 62 }
const PLOT_WIDTH = WIDTH - MARGIN.left - MARGIN.right
const PLOT_HEIGHT = HEIGHT - MARGIN.top - MARGIN.bottom
const TABLE_PAGE_SIZE = 200

function ChartDataTable({
  title,
  data,
  series,
}: {
  title: string
  data: ChartDatum[]
  series: ChartSeries[]
}) {
  const [page, setPage] = useState(0)
  const pageCount = Math.max(1, Math.ceil(data.length / TABLE_PAGE_SIZE))
  const currentPage = Math.min(page, pageCount - 1)
  const start = currentPage * TABLE_PAGE_SIZE
  const rows = data.slice(start, start + TABLE_PAGE_SIZE)

  return (
    <>
      <div className="table-scroll">
        <table>
          <caption className="sr-only">Data for {title}</caption>
          <thead>
            <tr>
              <th scope="col">Time</th>
              {series.map((item) => (
                <th scope="col" key={item.key}>
                  {item.label} ({item.unit})
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((point, index) => (
              <tr key={`${point.time}-${start + index}`}>
                <th scope="row">{formatTime(point.time, 1)}</th>
                {series.map((item) => (
                  <td key={item.key}>{displayValue(item, point[item.key])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.length > TABLE_PAGE_SIZE && (
        <div className="table-pagination">
          <span>
            {formatNumber(start + 1)}–
            {formatNumber(Math.min(start + TABLE_PAGE_SIZE, data.length))} of{' '}
            {formatNumber(data.length)}
          </span>
          <div className="table-page-actions">
            <button
              type="button"
              className="button button-secondary table-page-button"
              disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}
            >
              Previous
            </button>
            <span>
              Page {formatNumber(currentPage + 1)} of {formatNumber(pageCount)}
            </span>
            <button
              type="button"
              className="button button-secondary table-page-button"
              disabled={currentPage === pageCount - 1}
              onClick={() => setPage(currentPage + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </>
  )
}

function displayValue(series: ChartSeries, value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  if (series.format) return series.format(value)
  const decimals = Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 10 ? 1 : 2
  return `${value.toFixed(decimals)} ${series.unit}`.trim()
}

function nearestIndex(data: ChartDatum[], targetTime: number): number {
  let low = 0
  let high = data.length - 1
  while (low <= high) {
    const middle = Math.floor((low + high) / 2)
    const time = data[middle].time
    if (time < targetTime) low = middle + 1
    else if (time > targetTime) high = middle - 1
    else return middle
  }
  if (low === 0) return 0
  if (low >= data.length) return data.length - 1
  return Math.abs(data[low - 1].time - targetTime) <
    Math.abs(data[low].time - targetTime)
    ? low - 1
    : low
}

function makePath(
  data: ChartDatum[],
  seriesKey: string,
  x: (time: number) => number,
  y: (value: number) => number,
): string {
  const commands: string[] = []
  let hasPoint = false

  for (const point of data) {
    const value = point[seriesKey]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    const command = hasPoint ? 'L' : 'M'
    commands.push(`${command} ${x(point.time).toFixed(2)} ${y(value).toFixed(2)}`)
    hasPoint = true
  }

  // A driver can have measurements at different timestamps. Connect only its
  // actual measurements instead of inventing values for the other drivers' rows.
  return commands.join(' ')
}

export function LineChart({
  title,
  description,
  data,
  series,
  yDomain,
  xDomain,
}: LineChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [showTable, setShowTable] = useState(false)

  const chartData = useMemo(
    () => downsampleChartData(data, series.map((item) => item.key)),
    [data, series],
  )

  const geometry = useMemo(() => {
    if (chartData.length === 0) return null

    const xMin = xDomain?.[0] ?? chartData[0].time
    const xMax = xDomain?.[1] ?? chartData[chartData.length - 1].time
    const safeXMax = xMax > xMin ? xMax : xMin + 1
    let rawMin = Number.POSITIVE_INFINITY
    let rawMax = Number.NEGATIVE_INFINITY

    for (const point of chartData) {
      for (const item of series) {
        const value = point[item.key]
        if (typeof value !== 'number' || !Number.isFinite(value)) continue
        rawMin = Math.min(rawMin, value)
        rawMax = Math.max(rawMax, value)
      }
    }

    if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) {
      rawMin = 0
      rawMax = 1
    }

    let yMin = yDomain?.[0] ?? (rawMin >= 0 ? 0 : rawMin)
    let yMax = yDomain?.[1] ?? rawMax
    if (!yDomain) {
      const padding = (rawMax - rawMin || Math.max(1, Math.abs(rawMax))) * 0.12
      if (rawMin >= 0) yMin = 0
      else yMin = rawMin - padding
      if (rawMax <= 0) yMax = 0
      else yMax = rawMax + padding
    }
    if (yMin === yMax) {
      yMin -= 1
      yMax += 1
    }

    const x = (time: number) =>
      MARGIN.left + ((time - xMin) / (safeXMax - xMin)) * PLOT_WIDTH
    const y = (value: number) =>
      MARGIN.top + ((yMax - value) / (yMax - yMin)) * PLOT_HEIGHT
    const xTicks = Array.from({ length: 5 }, (_, index) =>
      xMin + ((safeXMax - xMin) * index) / 4,
    )
    const yTicks = Array.from({ length: 5 }, (_, index) =>
      yMin + ((yMax - yMin) * index) / 4,
    )

    return { xMin, xMax: safeXMax, yMin, yMax, x, y, xTicks, yTicks }
  }, [chartData, series, yDomain, xDomain])

  const safeActiveIndex =
    activeIndex !== null && activeIndex < chartData.length ? activeIndex : null
  const activePoint = safeActiveIndex === null ? null : chartData[safeActiveIndex]

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!geometry || chartData.length === 0) return
    const bounds = event.currentTarget.getBoundingClientRect()
    if (bounds.width === 0) return
    const svgX = ((event.clientX - bounds.left) / bounds.width) * WIDTH
    const plotX = Math.min(
      Math.max(svgX, MARGIN.left),
      MARGIN.left + PLOT_WIDTH,
    )
    const targetTime =
      geometry.xMin +
      ((plotX - MARGIN.left) / PLOT_WIDTH) * (geometry.xMax - geometry.xMin)
    setActiveIndex(nearestIndex(chartData, targetTime))
  }

  const handleKeyDown = (event: ReactKeyboardEvent<SVGRectElement>) => {
    if (!geometry || chartData.length === 0) return
    let nextIndex = safeActiveIndex ?? 0
    if (event.key === 'ArrowLeft') nextIndex = Math.max(0, nextIndex - 1)
    else if (event.key === 'ArrowRight') {
      nextIndex = Math.min(chartData.length - 1, nextIndex + 1)
    } else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = chartData.length - 1
    else return
    event.preventDefault()
    setActiveIndex(nextIndex)
  }

  if (!geometry) {
    return (
      <section className="chart-card">
        <div className="chart-header">
          <div>
            <h2 className="chart-title">{title}</h2>
            <p className="chart-description">{description}</p>
          </div>
        </div>
        <p className="chart-empty">No data for this driver.</p>
      </section>
    )
  }

  const activeX = activePoint ? geometry.x(activePoint.time) : 0
  // Keep large comparison legends' tooltips inside the chart. Multi-column
  // tooltips also leave room for long driver names and values.
  const tooltipColumns = Math.min(3, Math.max(1, Math.ceil(series.length / 8)))
  const tooltipRows = Math.ceil(series.length / tooltipColumns)
  const tooltipColumnWidth = 280
  const tooltipWidth = tooltipColumnWidth * tooltipColumns
  const tooltipHeight = 42 + tooltipRows * 23
  const tooltipX = activePoint
    ? Math.min(
        Math.max(activeX + 14, MARGIN.left),
        WIDTH - MARGIN.right - tooltipWidth,
      )
    : 0
  const tooltipY = MARGIN.top + 8

  return (
    <section className="chart-card">
      <div className="chart-header">
        <div>
          <h2 className="chart-title">{title}</h2>
          <p className="chart-description">{description}</p>
        </div>
        <button
          type="button"
          className="table-toggle"
          aria-expanded={showTable}
          onClick={() => setShowTable((open) => !open)}
        >
          {showTable ? 'Hide table' : 'View data'}
        </button>
      </div>

      {series.length > 1 && (
        <ul className="chart-legend" aria-label="Legend">
          {series.map((item) => (
            <li key={item.key}>
              <svg
                className="legend-swatch"
                width="20"
                height="8"
                viewBox="0 0 20 8"
                aria-hidden="true"
              >
                <line
                  x1="1"
                  y1="4"
                  x2="19"
                  y2="4"
                  stroke={item.color}
                  strokeWidth="2"
                  strokeDasharray={item.dash}
                  strokeLinecap="round"
                />
              </svg>
              {item.label}
            </li>
          ))}
        </ul>
      )}

      {chartData.length < data.length && (
        <p className="chart-sampling-note">
          {formatNumber(chartData.length)} points shown out of {formatNumber(data.length)} for
          performance. The table retains all measurements.
        </p>
      )}

      <div className="chart-canvas">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="group"
          aria-label={`${title}. ${description}`}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setActiveIndex(null)}
        >
          <title>{title}</title>
          <desc>{description}</desc>
          {geometry.yTicks.map((tick) => (
            <g key={`y-${tick}`}>
              <line
                x1={MARGIN.left}
                x2={WIDTH - MARGIN.right}
                y1={geometry.y(tick)}
                y2={geometry.y(tick)}
                className="chart-grid-line"
              />
              <text
                x={MARGIN.left - 12}
                y={geometry.y(tick) + 4}
                textAnchor="end"
                className="chart-axis-label"
              >
                {Math.abs(tick) >= 100
                  ? tick.toFixed(0)
                  : Math.abs(tick) >= 10
                    ? tick.toFixed(1)
                    : tick.toFixed(2)}
              </text>
            </g>
          ))}
          {geometry.xTicks.map((tick, index) => (
            <text
              key={`x-${index}`}
              x={geometry.x(tick)}
              y={HEIGHT - 17}
              textAnchor={index === 0 ? 'start' : index === 4 ? 'end' : 'middle'}
              className="chart-axis-label"
            >
              {formatTime(tick)}
            </text>
          ))}
          <text
            x={MARGIN.left + PLOT_WIDTH / 2}
            y={HEIGHT - 2}
            textAnchor="middle"
            className="chart-axis-title"
          >
            Session time
          </text>
          {geometry.yMin < 0 && geometry.yMax > 0 && (
            <line
              x1={MARGIN.left}
              x2={WIDTH - MARGIN.right}
              y1={geometry.y(0)}
              y2={geometry.y(0)}
              className="chart-zero-line"
            />
          )}
          {series.map((item) => (
            <path
              key={item.key}
              d={makePath(chartData, item.key, geometry.x, geometry.y)}
              fill="none"
              stroke={item.color}
              strokeDasharray={item.dash}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {activePoint && (
            <g pointerEvents="none">
              <line
                x1={activeX}
                x2={activeX}
                y1={MARGIN.top}
                y2={MARGIN.top + PLOT_HEIGHT}
                className="chart-crosshair"
              />
              <g transform={`translate(${tooltipX} ${tooltipY})`}>
                <rect
                  width={tooltipWidth}
                  height={tooltipHeight}
                  rx={8}
                  className="chart-tooltip-background"
                />
                <text x={14} y={23} className="chart-tooltip-time">
                  {formatTime(activePoint.time, 1)}
                </text>
                {series.map((item, index) => {
                  const column = index % tooltipColumns
                  const row = Math.floor(index / tooltipColumns)
                  return (
                    <g
                      key={item.key}
                      transform={`translate(${14 + column * tooltipColumnWidth} ${47 + row * 23})`}
                    >
                      <line
                        x1={0}
                        x2={18}
                        y1={-4}
                        y2={-4}
                        stroke={item.color}
                        strokeWidth={3}
                        strokeDasharray={item.dash}
                        strokeLinecap="round"
                      />
                      <text x={27} y={0} className="chart-tooltip-text">
                        {item.label}: {displayValue(item, activePoint[item.key])}
                      </text>
                    </g>
                  )
                })}
              </g>
            </g>
          )}
          <rect
            x={MARGIN.left}
            y={MARGIN.top}
            width={PLOT_WIDTH}
            height={PLOT_HEIGHT}
            fill="transparent"
            tabIndex={0}
            role="slider"
            aria-label={`Explore ${title}`}
            aria-valuemin={0}
            aria-valuemax={chartData.length - 1}
            aria-valuenow={safeActiveIndex ?? 0}
            aria-valuetext={
              activePoint
                ? `${formatTime(activePoint.time, 1)}: ${series
                    .map((item) => `${item.label} ${displayValue(item, activePoint[item.key])}`)
                    .join(', ')}`
                : 'Use the arrow keys to explore points'
            }
            onKeyDown={handleKeyDown}
            onFocus={() => setActiveIndex((index) => index ?? 0)}
            onBlur={() => setActiveIndex(null)}
          />
        </svg>
      </div>
      <div className="sr-only" aria-live="polite">
        {activePoint
          ? `${formatTime(activePoint.time, 1)}: ${series
              .map((item) => `${item.label} ${displayValue(item, activePoint[item.key])}`)
              .join(', ')}`
          : ''}
      </div>

      {showTable && <ChartDataTable title={title} data={data} series={series} />}
    </section>
  )
}
