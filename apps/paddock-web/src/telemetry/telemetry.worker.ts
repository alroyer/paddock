import {
  RELEVANT_PACKETS,
  TelemetryAccumulator,
  packetNameFromLine,
} from './parser'
import type { WorkerMessage } from './types'

type ParseRequest = {
  type: 'parse'
  file: File
  sourceName: string
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<ParseRequest>) => void) | null
  postMessage: (message: WorkerMessage) => void
}

workerScope.onmessage = (event) => {
  if (event.data.type === 'parse') void parseFile(event.data)
}

async function parseFile({ file, sourceName }: ParseRequest): Promise<void> {
  const accumulator = new TelemetryAccumulator()
  const reader = file.stream().getReader()
  const decoder = new TextDecoder()
  let pending = ''
  let linesRead = 0
  let relevantPackets = 0
  let parseErrors = 0
  let bytesRead = 0
  let lastProgressBytes = 0

  const processLine = (line: string) => {
    const trimmed = line.trim()
    if (!trimmed) return
    linesRead += 1

    const name = packetNameFromLine(trimmed)
    if (!name || !RELEVANT_PACKETS.has(name)) return
    relevantPackets += 1

    try {
      const packet = JSON.parse(trimmed) as unknown
      accumulator.add(name, packet, linesRead)
    } catch {
      parseErrors += 1
    }
  }

  const reportProgress = () => {
    workerScope.postMessage({
      type: 'progress',
      linesRead,
      relevantPackets,
      bytesRead,
      totalBytes: file.size,
    })
    lastProgressBytes = bytesRead
  }

  try {
    reportProgress()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytesRead += value.byteLength
      pending += decoder.decode(value, { stream: true })

      const lines = pending.split('\n')
      pending = lines.pop() ?? ''
      for (const line of lines) processLine(line)

      if (bytesRead - lastProgressBytes >= 2 * 1024 * 1024) reportProgress()
    }

    pending += decoder.decode()
    if (pending.trim()) processLine(pending)
    reportProgress()

    const dataset = accumulator.finish(
      sourceName,
      linesRead,
      relevantPackets,
      parseErrors,
    )
    if (dataset.samples.length === 0) {
      throw new Error(
        'No usable CAR_TELEMETRY samples found in this file.',
      )
    }
    workerScope.postMessage({ type: 'done', dataset })
  } catch (error) {
    workerScope.postMessage({
      type: 'error',
      message:
        error instanceof Error
          ? error.message
          : 'Unable to read this JSONL file.',
    })
  }
}
