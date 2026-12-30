import { useCallback, useEffect, useState } from 'react'

export const PLAYBACK_SPEEDS = [0.5, 1, 2, 4] as const

export type PlaybackState = {
  /** Current session time of the playback cursor, in seconds. */
  time: number
  playing: boolean
  speed: number
  play: () => void
  pause: () => void
  toggle: () => void
  /** Jump the cursor to an absolute session time, clamped to the range. */
  seek: (time: number) => void
  setSpeed: (speed: number) => void
}

/**
 * Drives a time cursor across [range[0], range[1]] with requestAnimationFrame.
 * The cursor advances at `speed` × real time and stops at the end of the
 * range; pressing play again restarts from the beginning.
 *
 * The cursor lives entirely in state: the animation loop uses functional
 * updates, and a new range (new dataset) rewinds it via a render-time state
 * adjustment, so consumers never observe a stale time.
 */
export function usePlayback(range: [number, number]): PlaybackState {
  const [time, setTime] = useState(range[0])
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<number>(1)
  const [rangeSource, setRangeSource] = useState(range)

  const [start, end] = range

  // A new range rewinds the cursor. Adjusting state during render (instead of
  // in an effect) keeps consumers from ever observing the stale time.
  if (rangeSource !== range) {
    setRangeSource(range)
    setTime(range[0])
    setPlaying(false)
  }

  const atEnd = end <= start || time >= end
  // Effective playback state: the loop stops on its own at the end of the
  // range, so report "not playing" once the cursor has reached it.
  const effectivePlaying = playing && !atEnd

  useEffect(() => {
    if (!playing || atEnd) return

    let frameId = 0
    let last = performance.now()

    const step = (now: number) => {
      // Clamp the frame gap so a background tab does not jump the cursor.
      const deltaSeconds = Math.min((now - last) / 1000, 0.25)
      last = now

      setTime((current) => Math.min(end, current + deltaSeconds * speed))
      frameId = requestAnimationFrame(step)
    }

    frameId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frameId)
  }, [playing, atEnd, end, speed])

  const play = useCallback(() => {
    if (end <= start) return
    // Restart from the beginning when the cursor already sits at the end.
    setTime((current) => (current >= end ? start : current))
    setPlaying(true)
  }, [start, end])

  const pause = useCallback(() => setPlaying(false), [])

  const toggle = useCallback(() => {
    if (effectivePlaying) {
      setPlaying(false)
      return
    }
    if (end <= start) return
    setTime((current) => (current >= end ? start : current))
    setPlaying(true)
  }, [effectivePlaying, start, end])

  const seek = useCallback(
    (nextTime: number) => {
      const [rangeStart, rangeEnd] = range
      setTime(Math.min(Math.max(nextTime, rangeStart), rangeEnd))
    },
    [range],
  )

  return {
    time,
    playing: effectivePlaying,
    speed,
    play,
    pause,
    toggle,
    seek,
    setSpeed,
  }
}