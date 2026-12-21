import { Check, Copy, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { serializeTechoFile } from '@core/schema'
import { useLibraryStore } from '@renderer/store/useLibraryStore'

export function JsonDrawer() {
  const { activeTecho, activeFilePath, jsonDrawerOpen, toggleJsonDrawer } = useLibraryStore()
  const [copied, setCopied] = useState(false)

  const jsonResult = useMemo(() => {
    if (!activeTecho) return { text: '', error: null as string | null }
    try {
      return { text: serializeTechoFile(activeTecho), error: null }
    } catch (err) {
      return {
        text: JSON.stringify(activeTecho, null, 2),
        error: err instanceof Error ? err.message : 'Schema 校验失败'
      }
    }
  }, [activeTecho])

  if (!jsonDrawerOpen || !activeTecho) return null

  const handleCopy = async (): Promise<void> => {
    await navigator.clipboard.writeText(jsonResult.text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <aside className="flex w-96 shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-panel)]">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[var(--text-primary)]">Techo JSON 实时预览</div>
          <div className="truncate text-[10px] text-[var(--text-muted)]" title={activeFilePath ?? ''}>
            {activeFilePath ?? '未绑定文件路径'}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-[var(--status-saved-text)]" />
                <span>已复制</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>复制</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={toggleJsonDrawer}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {jsonResult.error && (
        <div className="border-b border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-3 py-1.5 text-[11px] text-[var(--status-error-text)]">
          校验警告：{jsonResult.error}
        </div>
      )}

      <pre className="font-mono-fret flex-1 overflow-auto p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
        {jsonResult.text}
      </pre>
    </aside>
  )
}
