import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_MAX_CHART_POINTS,
  downsampleChartData,
  sliceByTimeRange,
} from '../src/components/chartData.ts'

function makeData(length = 1000) {
  return Array.from({ length }, (_, index) => ({
    time: index,
    speed: Math.sin(index / 17) * 200 + index / 10,
    throttle: index % 101 === 0 ? 100 : (index * 37) % 100,
  }))
}

test('caps the point count while preserving order and extrema', () => {
  const data = makeData()
  const snapshot = structuredClone(data)
  const sampled = downsampleChartData(data, ['speed', 'throttle'], 120)

  assert.ok(sampled.length > 0)
  assert.ok(sampled.length <= 120)
  assert.equal(sampled[0], data[0])
  assert.equal(sampled[sampled.length - 1], data[data.length - 1])
  assert.ok(
    sampled.every((point, index) => index === 0 || point.time > sampled[index - 1].time),
  )

  for (const key of ['speed', 'throttle']) {
    const values = data.map((point) => point[key])
    assert.ok(sampled.some((point) => point[key] === Math.min(...values)))
    assert.ok(sampled.some((point) => point[key] === Math.max(...values)))
  }
  assert.deepEqual(data, snapshot)
})

test('preserves global extrema in the fallback when the limit allows', () => {
  const data = makeData()
  const sampled = downsampleChartData(data, ['speed', 'throttle'], 10)

  assert.ok(sampled.length <= 10)
  for (const key of ['speed', 'throttle']) {
    const values = data.map((point) => point[key])
    assert.ok(sampled.some((point) => point[key] === Math.min(...values)))
    assert.ok(sampled.some((point) => point[key] === Math.max(...values)))
  }
})

test('respects very small limits without modifying source data', () => {
  const data = makeData()
  const snapshot = structuredClone(data)

  for (const limit of [1, 2, 3, 10]) {
    const sampled = downsampleChartData(data, ['speed', 'throttle'], limit)
    assert.ok(sampled.length > 0)
    assert.ok(sampled.length <= limit)
    assert.equal(sampled[0], data[0])
    if (limit > 1) assert.equal(sampled[sampled.length - 1], data[data.length - 1])
  }
  assert.deepEqual(data, snapshot)
})

test('returns small series without copying them and handles empty input', () => {
  const data = makeData(10)
  assert.equal(downsampleChartData(data, ['speed'], 100), data)
  assert.deepEqual(downsampleChartData([], ['speed']), [])
  assert.ok(DEFAULT_MAX_CHART_POINTS > 0)
})

test('slices time-ordered data by range with binary search', () => {
  const data = makeData(1000)

  assert.deepEqual(sliceByTimeRange(data, 100, 199), data.slice(100, 200))
  // Boundaries are inclusive.
  assert.equal(sliceByTimeRange(data, 0, 0).length, 1)
  assert.equal(sliceByTimeRange(data, 0, 0)[0], data[0])
  assert.equal(sliceByTimeRange(data, 999, 1000).length, 1)
  assert.equal(sliceByTimeRange(data, 999, 1000)[0], data[999])
  // Full range returns everything.
  assert.equal(sliceByTimeRange(data, 0, 999).length, 1000)
  // Range outside the data.
  assert.deepEqual(sliceByTimeRange(data, 2000, 3000), [])
  assert.deepEqual(sliceByTimeRange(data, -100, -1), [])
  // Empty input.
  assert.deepEqual(sliceByTimeRange([], 0, 10), [])
})

test('ignores missing values while preserving sparse series extrema', () => {
  const data = Array.from({ length: 100 }, (_, index) => ({
    time: index,
    car0: index % 3 === 0 ? index : null,
    car1: index % 5 === 0 ? -index : null,
  }))
  const sampled = downsampleChartData(data, ['car0', 'car1'], 30)

  assert.ok(sampled.length > 0)
  assert.ok(sampled.length <= 30)
  const car0Values = data.flatMap((point) =>
    point.car0 === null ? [] : [point.car0],
  )
  const car1Values = data.flatMap((point) =>
    point.car1 === null ? [] : [point.car1],
  )
  assert.ok(sampled.some((point) => point.car0 === Math.min(...car0Values)))
  assert.ok(sampled.some((point) => point.car0 === Math.max(...car0Values)))
  assert.ok(sampled.some((point) => point.car1 === Math.min(...car1Values)))
  assert.ok(sampled.some((point) => point.car1 === Math.max(...car1Values)))
})
