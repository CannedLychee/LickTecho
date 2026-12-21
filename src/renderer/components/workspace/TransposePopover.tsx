import { ArrowLeftRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  STANDARD_MAJOR_ROOTS,
  STANDARD_MINOR_ROOTS,
  parseKeySignature,
  transposeLick,
  type TransposeStrategy
} from '@core/music'
import type { EffectiveLickSettings, Lick } from '@core/schema'
import { useLibraryStore } from '@renderer/store/useLibraryStore'
import { usePlaybackStore } from '@renderer/store/usePlaybackStore'

interface TransposePopoverProps {
  lick: Lick
  effective: EffectiveLickSettings
}

export function TransposePopover({ lick, effective }: TransposePopoverProps) {
  const { applyLickEdit } = useLibraryStore()
  const { stopPlayback } = usePlaybackStore()

  const [open, setOpen] = useState(false)
  const [strategy, setStrategy] = useState<TransposeStrategy>('keep-shape')
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const keyInfo = parseKeySignature(effective.key)
  const targetRoots = keyInfo.mode === 'minor' ? STANDARD_MINOR_ROOTS : STANDARD_MAJOR_ROOTS

  const applySemitones = (semitones: number): void => {
    if (semitones === 0) return
    stopPlayback()
    applyLickEdit((cur) => transposeLick(cur, effective, semitones, strategy))
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="一键转调（支持撤销 Cmd+Z）"
        className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors ${
          open
            ? 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] font-medium text-[var(--accent-primary)]'
            : 'border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
        }`}
      >
        <ArrowLeftRight className="h-3 w-3" />
        <span>转调</span>
      </button>

      {open && (
        <div className="absolute top-full right-0 z-50 mt-1.5 w-72 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-xs shadow-xl">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                一键转调
              </div>
              <div className="text-[10px] text-[var(--text-muted)]">
                同步平移音符、和弦与各 Cell 调性/音阶
              </div>
            </div>
            <span className="shrink-0 text-[10px] text-[var(--text-muted)]">
              基准：{effective.key}
            </span>
          </div>

          {/* Strategy */}
          <div className="mb-2.5 grid grid-cols-2 gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setStrategy('keep-shape')}
              className={`rounded py-1 transition-colors ${
                strategy === 'keep-shape'
                  ? 'bg-[var(--bg-surface)] font-semibold text-[var(--accent-primary)] shadow-2xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              保持指型平移
            </button>
            <button
              type="button"
              onClick={() => setStrategy('keep-position')}
              className={`rounded py-1 transition-colors ${
                strategy === 'keep-position'
                  ? 'bg-[var(--bg-surface)] font-semibold text-[var(--accent-secondary)] shadow-2xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              贴近原把位重排
            </button>
          </div>

          {/* Quick Semitone Steppers */}
          <div className="mb-2.5">
            <div className="mb-1 text-[10px] text-[var(--text-muted)]">按半音微调</div>
            <div className="grid grid-cols-4 gap-1">
              {[-2, -1, 1, 2].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => applySemitones(delta)}
                  className="font-mono-fret rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent-primary-border)] hover:bg-[var(--accent-primary-soft)] hover:text-[var(--accent-primary)]"
                >
                  {delta > 0 ? `+${delta}` : delta}
                </button>
              ))}
            </div>
          </div>

          {/* Target Key Grid */}
          <div>
            <div className="mb-1 text-[10px] text-[var(--text-muted)]">
              直接转到目标调性（{keyInfo.mode === 'minor' ? '小调' : '大调'}）
            </div>
            <div className="grid grid-cols-6 gap-1">
              {targetRoots.map((root, chroma) => {
                const isCurrent = chroma === keyInfo.tonicChroma
                let delta = chroma - keyInfo.tonicChroma
                if (delta > 6) delta -= 12
                if (delta < -6) delta += 12

                return (
                  <button
                    key={root}
                    type="button"
                    disabled={isCurrent}
                    onClick={() => {
                      applySemitones(delta)
                      setOpen(false)
                    }}
                    className={`font-mono-fret rounded border py-1 text-[11px] transition-colors ${
                      isCurrent
                        ? 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] font-bold text-[var(--accent-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {root}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
