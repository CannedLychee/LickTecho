import { Check, Palette } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { THEMES, getThemeMeta } from '@core/theme'
import { useLibraryStore } from '@renderer/store/useLibraryStore'

export function ThemePicker() {
  const { theme, setTheme } = useLibraryStore()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const currentMeta = getThemeMeta(theme)

  useEffect(() => {
    if (!open) return

    const onMouseDown = (e: MouseEvent): void => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setOpen(false)
      }
    }

    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="切换界面配色主题"
        className={`flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs transition-colors ${
          open
            ? 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
      >
        <Palette className="h-3.5 w-3.5" />
        <span className="flex items-center -space-x-1">
          <span
            className="h-2.5 w-2.5 rounded-full border border-black/15"
            style={{ backgroundColor: currentMeta.swatches[0] }}
          />
          <span
            className="h-2.5 w-2.5 rounded-full border border-black/15"
            style={{ backgroundColor: currentMeta.swatches[1] }}
          />
        </span>
        <span className="hidden sm:inline">{currentMeta.name}</span>
      </button>

      {open && (
        <div className="absolute top-full right-0 z-50 mt-1.5 w-64 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-xl">
          <div className="px-2.5 py-1 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            界面配色主题
          </div>
          <div className="space-y-0.5">
            {THEMES.map((item) => {
              const selected = item.id === theme
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    void setTheme(item.id)
                    setOpen(false)
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                    selected
                      ? 'bg-[var(--accent-primary-soft)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {/* 3-dot swatch */}
                  <div className="flex shrink-0 items-center -space-x-1">
                    {item.swatches.map((hex, idx) => (
                      <span
                        key={idx}
                        className="h-3.5 w-3.5 rounded-full border border-black/15 shadow-xs"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-[var(--text-primary)]">
                      {item.name}
                    </div>
                    <div className="truncate text-[10px] text-[var(--text-muted)]">
                      {item.subtitle}
                    </div>
                  </div>

                  {selected && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
