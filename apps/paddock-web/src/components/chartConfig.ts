import type { ChartSeries } from './LineChart'
import { formatNumber } from '../telemetry/format'

export const SPEED_SERIES: ChartSeries[] = [
  {
    key: 'speed',
    label: 'Speed',
    color: 'var(--series-1)',
    unit: 'km/h',
    format: (value) => `${formatNumber(value)} km/h`,
  },
]

export const PEDAL_SERIES: ChartSeries[] = [
  {
    key: 'throttle',
    label: 'Throttle',
    color: 'var(--series-1)',
    unit: '%',
    format: (value) => `${formatNumber(value)} %`,
  },
  {
    key: 'brake',
    label: 'Brake',
    color: 'var(--series-2)',
    unit: '%',
    dash: '6 4',
    format: (value) => `${formatNumber(value)} %`,
  },
]

export const G_SERIES: ChartSeries[] = [
  {
    key: 'gLongitudinal',
    label: 'Longitudinal G',
    color: 'var(--series-1)',
    unit: 'g',
    format: (value) => `${formatNumber(value, 2)} g`,
  },
  {
    key: 'gLateral',
    label: 'Lateral G',
    color: 'var(--series-2)',
    unit: 'g',
    dash: '6 4',
    format: (value) => `${formatNumber(value, 2)} g`,
  },
]

export const PEDAL_DOMAIN: [number, number] = [0, 100]

// The parser supports at most 24 cars. After the first eight colors, use a
// different dash pattern instead of generating or cycling through new hues.
export const DRIVER_COLOR_SLOTS = 8
