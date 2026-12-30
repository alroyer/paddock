import { useId, useState } from 'react'
import type { DragEvent } from 'react'

type FileImportProps = {
  onFile: (file: File) => void
  busy?: boolean
  compact?: boolean
}

export function FileImport({ onFile, busy = false, compact = false }: FileImportProps) {
  const inputId = useId()
  const [dragging, setDragging] = useState(false)

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    // Stop the event so the window-level drop handler in App does not import
    // the same file twice.
    event.stopPropagation()
    setDragging(false)
    const file = event.dataTransfer.files[0]
    if (file && !busy) onFile(file)
  }

  if (compact) {
    return (
      <div className="file-picker file-picker-compact">
        <input
          id={inputId}
          className="file-input"
          type="file"
          accept=".jsonl,.json,.txt,application/x-ndjson,text/plain"
          disabled={busy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            if (file) onFile(file)
            event.currentTarget.value = ''
          }}
        />
        <label htmlFor={inputId} className="button button-secondary">
          {busy ? 'Analyzing…' : 'New file'}
        </label>
      </div>
    )
  }

  return (
    <div
      className={`drop-zone${dragging ? ' drop-zone-active' : ''}`}
      onDragEnter={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDragging(false)
        }
      }}
      onDrop={handleDrop}
    >
      <div className="drop-zone-icon" aria-hidden="true">
        ⌁
      </div>
      <p className="drop-zone-title">Drag your JSONL file here</p>
      <p className="drop-zone-copy">
        One packet per line · local analysis in your browser
      </p>
      <div className="file-picker">
        <input
          id={inputId}
          className="file-input"
          type="file"
          accept=".jsonl,.json,.txt,application/x-ndjson,text/plain"
          disabled={busy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            if (file) onFile(file)
            event.currentTarget.value = ''
          }}
        />
        <label htmlFor={inputId} className="button button-primary">
          {busy ? 'Analyzing…' : 'Select a file'}
        </label>
      </div>
      <p className="drop-zone-hint">
        The file can be hundreds of MB: processing happens in the background.
      </p>
    </div>
  )
}
