import { useMemo, useState } from 'react'
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react'
import { formatTime } from '../telemetry/format'

export interface ChartDatum {
  time: number
  [key: string]: number
}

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

function displayValue(series: ChartSeries, value: number): string {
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
  return data
    .map((point, index) => {
      const command = index === 0 ? 'M' : 'L'
      return `${command} ${x(point.time).toFixed(2)} ${y(point[seriesKey]).toFixed(2)}`
    })
    .join(' ')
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

  const geometry = useMemo(() => {
    if (data.length === 0) return null

    const xMin = xDomain?.[0] ?? data[0].time
    const xMax = xDomain?.[1] ?? data[data.length - 1].time
    const safeXMax = xMax > xMin ? xMax : xMin + 1
    let rawMin = Number.POSITIVE_INFINITY
    let rawMax = Number.NEGATIVE_INFINITY

    for (const point of data) {
      for (const item of series) {
        const value = point[item.key]
        if (!Number.isFinite(value)) continue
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
  }, [data, series, yDomain, xDomain])

  const safeActiveIndex =
    activeIndex !== null && activeIndex < data.length ? activeIndex : null
  const activePoint = safeActiveIndex === null ? null : data[safeActiveIndex]

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!geometry || data.length === 0) return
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
    setActiveIndex(nearestIndex(data, targetTime))
  }

  const handleKeyDown = (event: ReactKeyboardEvent<SVGRectElement>) => {
    if (!geometry || data.length === 0) return
    let nextIndex = safeActiveIndex ?? 0
    if (event.key === 'ArrowLeft') nextIndex = Math.max(0, nextIndex - 1)
    else if (event.key === 'ArrowRight') {
      nextIndex = Math.min(data.length - 1, nextIndex + 1)
    } else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = data.length - 1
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
        <p className="chart-empty">Aucune donnée pour ce pilote.</p>
      </section>
    )
  }

  const activeX = activePoint ? geometry.x(activePoint.time) : 0
  const tooltipWidth = 260
  const tooltipHeight = 42 + series.length * 23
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
          {showTable ? 'Masquer le tableau' : 'Voir les données'}
        </button>
      </div>

      {series.length > 1 && (
        <ul className="chart-legend" aria-label="Légende">
          {series.map((item) => (
            <li key={item.key}>
              <span
                className="legend-swatch"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              {item.label}
            </li>
          ))}
        </ul>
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
            Temps de session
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
              d={makePath(data, item.key, geometry.x, geometry.y)}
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
                {series.map((item, index) => (
                  <g key={item.key} transform={`translate(14 ${47 + index * 23})`}>
                    <line
                      x1={0}
                      x2={18}
                      y1={-4}
                      y2={-4}
                      stroke={item.color}
                      strokeWidth={3}
                      strokeLinecap="round"
                    />
                    <text x={27} y={0} className="chart-tooltip-text">
                      {item.label} : {displayValue(item, activePoint[item.key])}
                    </text>
                  </g>
                ))}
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
            aria-label={`Explorer ${title}`}
            aria-valuemin={0}
            aria-valuemax={data.length - 1}
            aria-valuenow={safeActiveIndex ?? 0}
            aria-valuetext={
              activePoint
                ? `${formatTime(activePoint.time, 1)} : ${series
                    .map((item) => `${item.label} ${displayValue(item, activePoint[item.key])}`)
                    .join(', ')}`
                : 'Utilisez les flèches pour explorer les points'
            }
            onKeyDown={handleKeyDown}
            onFocus={() => setActiveIndex((index) => index ?? 0)}
            onBlur={() => setActiveIndex(null)}
          />
        </svg>
      </div>
      <div className="sr-only" aria-live="polite">
        {activePoint
          ? `${formatTime(activePoint.time, 1)} : ${series
              .map((item) => `${item.label} ${displayValue(item, activePoint[item.key])}`)
              .join(', ')}`
          : ''}
      </div>

      {showTable && (
        <div className="table-scroll">
          <table>
            <caption className="sr-only">Données de {title}</caption>
            <thead>
              <tr>
                <th scope="col">Temps</th>
                {series.map((item) => (
                  <th scope="col" key={item.key}>
                    {item.label} ({item.unit})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((point, index) => (
                <tr key={`${point.time}-${index}`}>
                  <th scope="row">{formatTime(point.time, 1)}</th>
                  {series.map((item) => (
                    <td key={item.key}>{displayValue(item, point[item.key])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
