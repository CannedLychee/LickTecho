import { ChevronDown, Minus, Plus, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  GUITAR_SCALES,
  analyzeFretboardScope,
  expandActiveChords,
  findSamePitchClassPositions,
  findUnisonPositions,
  getChordToneRole,
  getScaleDegree,
  resolveNoteDisplay,
  spellMidiInKey,
  type IntervalCategory
} from '@core/music'
import { CELL_COLOR_PALETTE, pickPlaybackCellForBeat, updateLickCell } from '@core/notation'
import { resolveLickSettings, type FretWindow } from '@core/schema'
import {
  useLibraryStore,
  type DisplayMode
} from '@renderer/store/useLibraryStore'
import { usePlaybackStore } from '@renderer/store/usePlaybackStore'

const INLAY_FRETS = new Set([3, 5, 7, 9, 12, 15, 17, 19, 21])
const ROOTS_LIST = ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const
const FRETBOARD_DISPLAY_OPTIONS: ReadonlyArray<{ value: DisplayMode; label: string }> = [
  { value: 'fret', label: '品位' },
  { value: 'note', label: '音名' },
  { value: 'degree', label: '级数' },
  { value: 'chordTone', label: '和弦音' }
]

function categoryToColor(category: IntervalCategory): string {
  switch (category) {
    case 'root':
      return 'var(--cat-root)'
    case 'guide':
      return 'var(--cat-guide)'
    case 'fifth':
      return 'var(--cat-fifth)'
    case 'tension':
      return 'var(--cat-tension)'
    case 'chromatic':
      return 'var(--cat-chromatic)'
  }
}

export function FretboardDrawer() {
  const {
    activeTecho,
    activeLickId,
    mode,
    fretboardDisplayMode,
    fretboardOpen,
    colorCoding,
    showOctaves,
    showScaleOverlay,
    showChordOverlay,
    showLickOverlay,
    selectedPreviewNote,
    previewRange,
    activePreviewCellId,
    updateLick,
    applyLickEdit,
    setFretboardDisplayMode,
    toggleShowScaleOverlay,
    toggleShowChordOverlay,
    toggleShowLickOverlay,
    setSelectedPreviewNote,
    selectPreviewCell
  } = useLibraryStore()

  const { isPlaying, activePlayBeat, activePlayPositions, previewNote } = usePlaybackStore()

  const [scaleMenuOpen, setScaleMenuOpen] = useState(false)
  const [cellKeyDraft, setCellKeyDraft] = useState('')
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!scaleMenuOpen) return
    const onDown = (e: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setScaleMenuOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setScaleMenuOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [scaleMenuOpen])

  const lick = activeTecho?.licks.find((l) => l.id === activeLickId) ?? null

  const expandedChords = useMemo(
    () => (lick ? expandActiveChords(lick.measures) : []),
    [lick]
  )

  const playbackCell = useMemo(() => {
    if (!isPlaying || !activePlayBeat || !lick) return null
    return pickPlaybackCellForBeat(lick, activePlayBeat.measureIndex, activePlayBeat.beatIndex)
  }, [isPlaying, activePlayBeat, lick])

  const previewCell = useMemo(
    () =>
      mode === 'preview' && activePreviewCellId
        ? (lick?.cells?.find((c) => c.id === activePreviewCellId) ?? null)
        : null,
    [mode, activePreviewCellId, lick?.cells]
  )

  const activeCell = playbackCell ?? previewCell
  const isPlaybackFollowingCell = Boolean(playbackCell)
  const activeCellPalette = activeCell ? CELL_COLOR_PALETTE[activeCell.color] : null

  useEffect(() => {
    setCellKeyDraft(activeCell?.key ?? '')
  }, [activeCell?.id, activeCell?.key])

  const hasPlaybackBeat = Boolean(isPlaying && activePlayBeat)

  const playbackActiveChord =
    hasPlaybackBeat && activePlayBeat
      ? (expandedChords[activePlayBeat.measureIndex]?.[activePlayBeat.beatIndex] ?? undefined)
      : undefined

  const effective = useMemo(() => {
    if (!activeTecho || !lick) return null
    return resolveLickSettings(activeTecho, lick)
  }, [activeTecho, lick])

  const scopedEffective = useMemo(
    () => (effective && activeCell?.key ? { ...effective, key: activeCell.key } : effective),
    [effective, activeCell?.key]
  )

  const analysis = useMemo(() => {
    if (!lick || !scopedEffective) return null
    return analyzeFretboardScope(lick, scopedEffective, {
      beatRange: activeCell ? { start: activeCell.start, end: activeCell.end } : null,
      range: !activeCell && !isPlaying && mode === 'preview' ? previewRange : null,
      scopeScale: activeCell?.scale ?? null,
      useAutoScale: Boolean(activeCell && !activeCell.scale),
      selectedChord: hasPlaybackBeat
        ? playbackActiveChord
        : mode === 'preview'
          ? (selectedPreviewNote?.activeChord ?? undefined)
          : undefined
    })
  }, [
    lick,
    scopedEffective,
    mode,
    activeCell,
    isPlaying,
    hasPlaybackBeat,
    playbackActiveChord,
    previewRange,
    selectedPreviewNote?.activeChord
  ])

  const allUnisons = useMemo(() => {
    if (!selectedPreviewNote || !effective) return []
    return findUnisonPositions(selectedPreviewNote.midi, effective.tuning, effective.capo, {
      maxFret: 24,
      exclude: {
        string: selectedPreviewNote.string,
        fret: selectedPreviewNote.fret
      }
    })
  }, [selectedPreviewNote, effective])

  const octavePositions = useMemo(() => {
    if (!selectedPreviewNote || !effective || !showOctaves || !analysis) return []
    return findSamePitchClassPositions(
      selectedPreviewNote.midi,
      effective.tuning,
      effective.capo,
      analysis.visibleRange
    ).filter((p) => p.midi !== selectedPreviewNote.midi)
  }, [selectedPreviewNote, effective, showOctaves, analysis])

  if (!fretboardOpen) return null

  const tuning = effective?.tuning ?? activeTecho?.defaults?.tuning ?? ['E2', 'A2', 'D3', 'G3', 'B3', 'E4']
  const capo = effective?.capo ?? 0
  const stringsTopToBottom = [...tuning].reverse()

  const minFret = analysis?.visibleRange.minFret ?? 0
  const maxFret = analysis?.visibleRange.maxFret ?? 15
  const isFullView = analysis?.isFullView ?? false
  const fretWindowMode = lick?.fretWindow?.mode ?? 'auto'

  const hasOpenSlot = minFret === 0
  const frettedStart = hasOpenSlot ? 1 : minFret
  const frettedCount = Math.max(1, maxFret - frettedStart + 1)

  const width = 940
  const height = 160
  const leftPad = 46
  const rightPad = 20
  const topPad = 20
  const bottomPad = 24
  const boardWidth = width - leftPad - rightPad
  const boardHeight = height - topPad - bottomPad
  const openSlotWidth = hasOpenSlot ? (isFullView ? 24 : 34) : 0
  const nutX = leftPad + openSlotWidth
  const frettedWidth = boardWidth - openSlotWidth
  const fretWidth = frettedWidth / frettedCount
  const stringGap = boardHeight / 5

  const getFretCenterX = (fret: number): number => {
    if (fret === 0 && hasOpenSlot) {
      return leftPad + openSlotWidth / 2
    }
    return nutX + (fret - frettedStart + 0.5) * fretWidth
  }

  const getStringY = (stringNum: number): number => topPad + (stringNum - 1) * stringGap

  const dotScale = isFullView ? 0.8 : 1
  const rScale = 8.5 * dotScale
  const rPlayed = 10.5 * dotScale
  const rChord = 12 * dotScale

  const hiddenUnisonsCount = allUnisons.filter(
    (u) => u.fret < minFret || u.fret > maxFret
  ).length

  const setFretWindow = (fw: FretWindow): void => {
    if (!lick) return
    updateLick(lick.id, { fretWindow: fw })
  }

  const setScale = (root: string, name: string): void => {
    if (!lick) return
    if (activeCell) {
      applyLickEdit((cur) => updateLickCell(cur, activeCell.id, { scale: { root, name } }))
    } else {
      updateLick(lick.id, { scale: { root, name } })
    }
  }

  // 合并相同 (string, fret) 的乐句落点
  const playedMap = new Map<
    string,
    {
      string: number
      fret: number
      midi: number
      activeChord?: string
      label: string
      category: IntervalCategory
      isOutside: boolean
    }
  >()
  if (analysis && scopedEffective) {
    for (const sn of analysis.scopedNotes) {
      if (sn.fret < minFret || sn.fret > maxFret) continue
      const key = `${sn.string}:${sn.fret}`
      if (playedMap.has(key)) continue
      const disp = resolveNoteDisplay(
        { string: sn.string, fret: sn.fret, accidental: sn.accidental },
        sn.activeChord,
        scopedEffective,
        fretboardDisplayMode
      )
      playedMap.set(key, {
        string: sn.string,
        fret: sn.fret,
        midi: sn.midi,
        activeChord: sn.activeChord,
        label: disp.text,
        category: disp.category,
        isOutside: analysis.outsideNoteKeys.has(key)
      })
    }
  }

  const playedPathPoints =
    analysis && showLickOverlay
      ? analysis.scopedNotes
          .filter((n) => n.fret >= minFret && n.fret <= maxFret)
          .map((n) => `${getFretCenterX(n.fret)},${getStringY(n.string)}`)
          .join(' ')
      : ''

  return (
    <section className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-2.5">
      {/* Controls Bar */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        {/* Left: Fret Window + Display Mode + Layer Toggles */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[var(--text-primary)]">指板透镜</span>

          {activeCell && activeCellPalette && (
            <span
              className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: activeCellPalette.softBg,
                borderColor: activeCellPalette.border,
                color: activeCellPalette.stroke
              }}
            >
              <span
                className={`h-2 w-2 rounded-full ${isPlaybackFollowingCell ? 'animate-pulse' : ''}`}
                style={{ backgroundColor: activeCellPalette.stroke }}
              />
              <span>
                {isPlaybackFollowingCell ? `试听跟随 · ${activeCell.label}` : `Cell: ${activeCell.label}`}
                {activeCell.key ? ` · ${activeCell.key}` : ''}
              </span>
              {!isPlaybackFollowingCell && (
                <button
                  type="button"
                  onClick={() => selectPreviewCell(null)}
                  title="退出 Cell 作用域"
                  className="ml-0.5 rounded hover:opacity-75"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          )}

          {/* Dedicated Fretboard Display Switcher */}
          <div className="flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
            {FRETBOARD_DISPLAY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setFretboardDisplayMode(opt.value)}
                className={`rounded px-1.5 py-0.5 transition-colors ${
                  fretboardDisplayMode === opt.value
                    ? 'bg-[var(--accent-secondary-soft)] font-semibold text-[var(--accent-secondary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Fret Window Mode */}
          {lick && analysis && (
            <div className="flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
              <button
                type="button"
                onClick={() => setFretWindow({ mode: 'auto' })}
                className={`rounded px-2 py-0.5 transition-colors ${
                  fretWindowMode === 'auto'
                    ? 'bg-[var(--accent-primary-soft)] font-semibold text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                自动 ({analysis.autoWindow.min}–{analysis.autoWindow.max}品)
              </button>
              <button
                type="button"
                onClick={() =>
                  setFretWindow({
                    mode: 'manual',
                    min: minFret,
                    max: Math.max(minFret, maxFret)
                  })
                }
                className={`rounded px-2 py-0.5 transition-colors ${
                  fretWindowMode === 'manual'
                    ? 'bg-[var(--accent-primary-soft)] font-semibold text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                手动
              </button>
              <button
                type="button"
                onClick={() => setFretWindow({ mode: 'full' })}
                className={`rounded px-2 py-0.5 transition-colors ${
                  fretWindowMode === 'full'
                    ? 'bg-[var(--accent-primary-soft)] font-semibold text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                全指板
              </button>
            </div>
          )}

          {/* Manual Min/Max Steppers */}
          {lick && lick.fretWindow?.mode === 'manual' && (
            <div className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5">
              <button
                type="button"
                onClick={() =>
                  setFretWindow({
                    mode: 'manual',
                    min: Math.max(0, minFret - 1),
                    max: maxFret
                  })
                }
                className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="font-mono-fret text-[var(--text-primary)]">
                {minFret}–{maxFret}品
              </span>
              <button
                type="button"
                onClick={() =>
                  setFretWindow({
                    mode: 'manual',
                    min: minFret,
                    max: Math.min(24, maxFret + 1)
                  })
                }
                className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* 3-Layer Toggles */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleShowScaleOverlay}
              className={`rounded border px-2 py-0.5 transition-colors ${
                showScaleOverlay
                  ? 'border-[var(--accent-secondary-border)] bg-[var(--accent-secondary-soft)] font-medium text-[var(--accent-secondary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
              }`}
            >
              音阶底图
            </button>
            <button
              type="button"
              onClick={toggleShowChordOverlay}
              className={`rounded border px-2 py-0.5 transition-colors ${
                showChordOverlay
                  ? 'border-[var(--accent-secondary-border)] bg-[var(--accent-secondary-soft)] font-medium text-[var(--accent-secondary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
              }`}
            >
              和弦骨架{analysis?.activeChord ? ` (${analysis.activeChord})` : ''}
            </button>
            <button
              type="button"
              onClick={toggleShowLickOverlay}
              className={`rounded border px-2 py-0.5 transition-colors ${
                showLickOverlay
                  ? 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] font-medium text-[var(--accent-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
              }`}
            >
              乐句落点
            </button>
          </div>
        </div>

        {/* Right: Scale Matcher + Unison Status */}
        <div className="flex flex-wrap items-center gap-1.5">
          {selectedPreviewNote && (
            <div className="flex items-center gap-1.5 rounded border border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] px-2 py-0.5 text-[var(--accent-primary)]">
              <span>同音高替代：{allUnisons.length} 处</span>
              {hiddenUnisonsCount > 0 && lick && (
                <button
                  type="button"
                  onClick={() => setFretWindow({ mode: 'full' })}
                  className="underline hover:opacity-80"
                >
                  (窗外 {hiddenUnisonsCount} 处·切全指板)
                </button>
              )}
            </div>
          )}

          {analysis && analysis.scaleMatches.length > 0 && (
            <div className="hidden items-center gap-1 xl:flex">
              <Sparkles className="h-3 w-3 text-[var(--accent-primary)]" />
              {analysis.scaleMatches.slice(0, 3).map((m) => {
                const isCurrent =
                  analysis.activeScale?.root === m.root &&
                  analysis.activeScale?.name === m.name
                return (
                  <button
                    key={`${m.root}-${m.name}`}
                    type="button"
                    onClick={() => setScale(m.root, m.name)}
                    title={m.label}
                    className={`rounded border px-1.5 py-0.5 transition-colors ${
                      isCurrent
                        ? 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] font-semibold text-[var(--accent-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {m.root} {m.name} {Math.round(m.coverage * 100)}%
                  </button>
                )
              })}
            </div>
          )}

          {/* Scale Picker Dropdown */}
          {lick && analysis && (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setScaleMenuOpen((v) => !v)}
                className="flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <span>
                  {analysis.activeScale
                    ? `${analysis.activeScale.root} ${analysis.activeScale.name}`
                    : '选择音阶'}
                </span>
                <ChevronDown className="h-3 w-3 text-[var(--text-muted)]" />
              </button>

              {scaleMenuOpen && (
                <div className="absolute right-0 bottom-full z-50 mb-1.5 w-72 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 shadow-xl">
                  <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                    智能音阶推荐 (Scale Matcher)
                  </div>
                  <div className="max-h-44 space-y-0.5 overflow-y-auto">
                    {analysis.scaleMatches.map((m) => {
                      const active =
                        analysis.activeScale?.root === m.root &&
                        analysis.activeScale?.name === m.name
                      return (
                        <button
                          key={`${m.root}-${m.name}`}
                          type="button"
                          onClick={() => {
                            setScale(m.root, m.name)
                            setScaleMenuOpen(false)
                          }}
                          className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-xs ${
                            active
                              ? 'bg-[var(--accent-primary-soft)] font-semibold text-[var(--accent-primary)]'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span className="truncate">
                            {m.root} {m.name}
                          </span>
                          <span className="font-mono-fret shrink-0 text-[10px] opacity-80">
                            {Math.round(m.coverage * 100)}%
                          </span>
                        </button>
                      )
                    })}
                  </div>

                  <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
                    {activeCell && (
                      <div className="mb-2">
                        <div className="mb-1 flex items-center justify-between text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                          <span>当前 Cell 调性</span>
                          {activeCell.key && (
                            <button
                              type="button"
                              onClick={() =>
                                applyLickEdit((cur) =>
                                  updateLickCell(cur, activeCell.id, { key: undefined })
                                )
                              }
                              className="font-normal text-[var(--accent-secondary)] normal-case hover:underline"
                            >
                              清除
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={cellKeyDraft}
                          placeholder={effective?.key ?? '例如 Eb minor'}
                          onChange={(e) => setCellKeyDraft(e.target.value)}
                          onBlur={() => {
                            const nextKey = cellKeyDraft.trim() || undefined
                            if ((activeCell.key ?? undefined) !== nextKey) {
                              applyLickEdit((cur) =>
                                updateLickCell(cur, activeCell.id, { key: nextKey })
                              )
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              const nextKey = cellKeyDraft.trim() || undefined
                              if ((activeCell.key ?? undefined) !== nextKey) {
                                applyLickEdit((cur) =>
                                  updateLickCell(cur, activeCell.id, { key: nextKey })
                                )
                              }
                            }
                          }}
                          className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent-secondary)]"
                        />
                      </div>
                    )}
                    <div className="mb-1 flex items-center justify-between text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                      <span>{activeCell ? '指定当前 Cell 音阶' : '手动指定音阶'}</span>
                      {activeCell?.scale && (
                        <button
                          type="button"
                          onClick={() => {
                            applyLickEdit((cur) =>
                              updateLickCell(cur, activeCell.id, { scale: undefined })
                            )
                            setScaleMenuOpen(false)
                          }}
                          className="font-normal text-[var(--accent-secondary)] normal-case hover:underline"
                        >
                          恢复 Cell 自动匹配
                        </button>
                      )}
                    </div>
                    <div className="flex gap-1.5">
                      <select
                        value={analysis.activeScale?.root ?? 'A'}
                        onChange={(e) =>
                          setScale(e.target.value, analysis.activeScale?.name ?? 'minor pentatonic')
                        }
                        className="w-16 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 py-1 text-xs text-[var(--text-primary)] outline-none"
                      >
                        {ROOTS_LIST.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <select
                        value={analysis.activeScale?.name ?? 'minor pentatonic'}
                        onChange={(e) =>
                          setScale(analysis.activeScale?.root ?? 'A', e.target.value)
                        }
                        className="min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 py-1 text-xs text-[var(--text-primary)] outline-none"
                      >
                        {GUITAR_SCALES.map((s) => (
                          <option key={s.name} value={s.name}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3-Layer SVG Fretboard */}
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-36 w-full min-w-[680px] select-none">
          {/* Fretboard wood background */}
          <rect
            x={leftPad}
            y={topPad}
            width={boardWidth}
            height={boardHeight}
            rx={4}
            fill="var(--fretboard-bg)"
            stroke="var(--fretboard-border)"
          />

          {/* Spotlight box when in full-neck view */}
          {isFullView && analysis && (
            <rect
              x={
                analysis.autoWindow.min === 0
                  ? leftPad
                  : nutX + (analysis.autoWindow.min - frettedStart) * fretWidth
              }
              y={topPad + 1}
              width={Math.max(
                fretWidth,
                (analysis.autoWindow.max === 0
                  ? openSlotWidth
                  : nutX + (analysis.autoWindow.max - frettedStart + 1) * fretWidth) -
                  (analysis.autoWindow.min === 0
                    ? leftPad
                    : nutX + (analysis.autoWindow.min - frettedStart) * fretWidth)
              )}
              height={boardHeight - 2}
              rx={3}
              fill="rgba(255, 255, 255, 0.06)"
              stroke="var(--accent-primary)"
              strokeWidth={1.4}
              strokeDasharray="4 2"
            />
          )}

          {/* Nut (if fret 0 visible) or left boundary fret */}
          {hasOpenSlot ? (
            <>
              <line
                x1={nutX}
                y1={topPad}
                x2={nutX}
                y2={topPad + boardHeight}
                stroke="var(--fretboard-nut)"
                strokeWidth={3.5}
              />
              <text
                x={leftPad + openSlotWidth / 2}
                y={height - 5}
                textAnchor="middle"
                fill="var(--fretboard-label)"
                fontSize={10}
                className="font-mono-fret"
              >
                0
              </text>
            </>
          ) : null}

          {/* Frets, Inlays & Fret Numbers */}
          {Array.from({ length: frettedCount }, (_, idx) => {
            const fret = frettedStart + idx
            const xRight = nutX + (idx + 1) * fretWidth
            const centerX = getFretCenterX(fret)
            const centerY = topPad + boardHeight / 2

            return (
              <g key={fret}>
                <line
                  x1={xRight}
                  y1={topPad}
                  x2={xRight}
                  y2={topPad + boardHeight}
                  stroke="var(--fretboard-fret)"
                  strokeWidth={1.2}
                />
                {INLAY_FRETS.has(fret) &&
                  (fret === 12 ? (
                    <>
                      <circle
                        cx={centerX}
                        cy={centerY - 22}
                        r={3.5}
                        fill="var(--fretboard-inlay)"
                        fillOpacity={0.55}
                      />
                      <circle
                        cx={centerX}
                        cy={centerY + 22}
                        r={3.5}
                        fill="var(--fretboard-inlay)"
                        fillOpacity={0.55}
                      />
                    </>
                  ) : (
                    <circle
                      cx={centerX}
                      cy={centerY}
                      r={3.5}
                      fill="var(--fretboard-inlay)"
                      fillOpacity={0.55}
                    />
                  ))}
                <text
                  x={centerX}
                  y={height - 5}
                  textAnchor="middle"
                  fill="var(--fretboard-label)"
                  fontSize={10}
                  className="font-mono-fret"
                >
                  {fret}
                </text>
              </g>
            )
          })}

          {/* 6 Strings */}
          {stringsTopToBottom.map((pitch, idx) => {
            const stringNum = idx + 1
            const y = getStringY(stringNum)
            const thickness = 1 + idx * 0.25
            return (
              <g key={stringNum}>
                <text
                  x={leftPad - 10}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="var(--fretboard-label)"
                  fontSize={10}
                  className="font-mono-fret"
                >
                  {pitch}
                </text>
                <line
                  x1={leftPad}
                  y1={y}
                  x2={leftPad + boardWidth}
                  y2={y}
                  stroke="var(--fretboard-string)"
                  strokeWidth={thickness}
                  strokeOpacity={0.8}
                />
              </g>
            )
          })}

          {/* Layer 1: Background Scale Points */}
          {showScaleOverlay &&
            analysis?.scalePoints.map((pt) => {
              const cx = getFretCenterX(pt.fret)
              const cy = getStringY(pt.string)
              const label = (() => {
                if (fretboardDisplayMode === 'fret') return String(pt.fret)
                if (fretboardDisplayMode === 'degree') {
                  return scopedEffective ? getScaleDegree(pt.midi, scopedEffective.key).label : pt.interval
                }
                if (fretboardDisplayMode === 'chordTone') {
                  if (analysis.activeChord) {
                    const role = getChordToneRole(pt.midi, analysis.activeChord)
                    if (role) return role.label
                  }
                  return scopedEffective ? getScaleDegree(pt.midi, scopedEffective.key).label : pt.interval
                }
                return scopedEffective ? spellMidiInKey(pt.midi, scopedEffective.key).pitchClass : pt.pitchClass
              })()

              return (
                <g
                  key={`sc-${pt.string}-${pt.fret}`}
                  onClick={() => {
                    previewNote(pt.midi)
                    setSelectedPreviewNote({
                      measureIndex: -1,
                      beatIndex: -1,
                      string: pt.string,
                      fret: pt.fret,
                      midi: pt.midi,
                      activeChord: analysis.activeChord ?? undefined
                    })
                  }}
                  className="cursor-pointer"
                >
                  {pt.isRoot ? (
                    <rect
                      x={cx - rScale}
                      y={cy - rScale}
                      width={rScale * 2}
                      height={rScale * 2}
                      rx={3.5}
                      fill="var(--bg-surface)"
                      fillOpacity={0.88}
                      stroke="var(--cat-root)"
                      strokeWidth={1.6}
                    />
                  ) : (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={rScale}
                      fill="var(--bg-panel)"
                      fillOpacity={0.82}
                      stroke="var(--border-strong)"
                      strokeWidth={1.1}
                    />
                  )}
                  <text
                    x={cx}
                    y={cy + 3}
                    textAnchor="middle"
                    fill={pt.isRoot ? 'var(--cat-root)' : 'var(--text-secondary)'}
                    fontSize={isFullView ? 7.5 : 8.5}
                    fontWeight={pt.isRoot ? 700 : 500}
                    className="font-mono-fret pointer-events-none"
                  >
                    {label}
                  </text>
                </g>
              )
            })}

          {/* Layer 2: Active Chord Skeleton */}
          {showChordOverlay &&
            analysis?.chordPoints.map((pt) => {
              const cx = getFretCenterX(pt.fret)
              const cy = getStringY(pt.string)
              const chordLabel = (() => {
                if (fretboardDisplayMode === 'fret') return String(pt.fret)
                if (fretboardDisplayMode === 'note') {
                  return scopedEffective ? spellMidiInKey(pt.midi, scopedEffective.key).pitchClass : pt.label
                }
                if (fretboardDisplayMode === 'degree') {
                  return scopedEffective ? getScaleDegree(pt.midi, scopedEffective.key).label : pt.label
                }
                return pt.label
              })()
              return (
                <g key={`ch-${pt.string}-${pt.fret}`} className="pointer-events-none">
                  {!showScaleOverlay && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={rScale}
                      fill="var(--bg-surface)"
                      fillOpacity={0.88}
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={rChord}
                    fill="none"
                    stroke={pt.isRoot ? 'var(--cat-root)' : 'var(--accent-secondary)'}
                    strokeWidth={pt.isRoot ? 1.8 : 1.4}
                    strokeOpacity={0.9}
                  />
                  {!showScaleOverlay && (
                    <text
                      x={cx}
                      y={cy + 3}
                      textAnchor="middle"
                      fill={pt.isRoot ? 'var(--cat-root)' : 'var(--accent-secondary)'}
                      fontSize={isFullView ? 7.5 : 8.5}
                      fontWeight={700}
                      className="font-mono-fret"
                    >
                      {chordLabel}
                    </text>
                  )}
                </g>
              )
            })}

          {/* Layer 3: Lick Played Path & Dots */}
          {showLickOverlay && playedPathPoints && (
            <polyline
              points={playedPathPoints}
              fill="none"
              stroke="var(--accent-primary)"
              strokeOpacity={0.35}
              strokeWidth={1.6}
              strokeLinejoin="round"
              className="pointer-events-none"
            />
          )}

          {showLickOverlay &&
            Array.from(playedMap.values()).map((item) => {
              const cx = getFretCenterX(item.fret)
              const cy = getStringY(item.string)
              const dotFill = colorCoding
                ? categoryToColor(item.category)
                : 'var(--accent-secondary)'

              return (
                <g
                  key={`pl-${item.string}-${item.fret}`}
                  onClick={() => {
                    previewNote(item.midi)
                    setSelectedPreviewNote({
                      measureIndex: -1,
                      beatIndex: -1,
                      string: item.string,
                      fret: item.fret,
                      midi: item.midi,
                      activeChord: item.activeChord
                    })
                  }}
                  className="cursor-pointer"
                >
                  {item.isOutside && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={rPlayed + 3}
                      fill="none"
                      stroke="var(--fret-outside)"
                      strokeWidth={1.8}
                      strokeDasharray="3 2"
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={rPlayed}
                    fill={dotFill}
                    stroke="#ffffff"
                    strokeWidth={1.2}
                  />
                  <text
                    x={cx}
                    y={cy + 3.5}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize={item.label.length > 2 ? 7.5 : isFullView ? 8.5 : 9.5}
                    fontWeight={700}
                    className="font-mono-fret pointer-events-none"
                  >
                    {item.label}
                  </text>
                </g>
              )
            })}

          {/* Layer 4: Octave Same-Pitch-Class Hints */}
          {octavePositions
            .filter((pos) => pos.fret >= minFret && pos.fret <= maxFret)
            .map((pos) => {
              const cx = getFretCenterX(pos.fret)
              const cy = getStringY(pos.string)
              return (
                <circle
                  key={`oct-${pos.string}-${pos.fret}`}
                  cx={cx}
                  cy={cy}
                  r={rPlayed + 1}
                  fill="none"
                  stroke="var(--accent-secondary)"
                  strokeWidth={1.5}
                  strokeDasharray="2.5 2"
                  className="pointer-events-none"
                />
              )
            })}

          {/* Layer 4: Unison Alternatives (Hollow Double Ring) */}
          {allUnisons
            .filter((u) => u.fret >= minFret && u.fret <= maxFret)
            .map((u) => {
              const cx = getFretCenterX(u.fret)
              const cy = getStringY(u.string)
              const uLabel = effective
                ? resolveNoteDisplay(
                    { string: u.string, fret: u.fret },
                    selectedPreviewNote?.activeChord ?? analysis?.activeChord ?? undefined,
                    effective,
                    fretboardDisplayMode
                  ).text
                : String(u.fret)
              return (
                <g key={`uni-${u.string}-${u.fret}`} className="pointer-events-none">
                  <circle
                    cx={cx}
                    cy={cy}
                    r={rPlayed + 2}
                    fill="var(--score-paper)"
                    stroke="var(--accent-primary)"
                    strokeWidth={2.2}
                  />
                  <text
                    x={cx}
                    y={cy + 3.2}
                    textAnchor="middle"
                    fill="var(--accent-primary)"
                    fontSize={uLabel.length > 2 ? 7 : isFullView ? 8 : 9}
                    fontWeight={700}
                    className="font-mono-fret"
                  >
                    {uLabel}
                  </text>
                </g>
              )
            })}

          {/* Layer 4: Exact Selected Note Primary Highlight */}
          {selectedPreviewNote &&
            selectedPreviewNote.fret >= minFret &&
            selectedPreviewNote.fret <= maxFret &&
            (() => {
              const selLabel = effective
                ? resolveNoteDisplay(
                    { string: selectedPreviewNote.string, fret: selectedPreviewNote.fret },
                    selectedPreviewNote.activeChord ?? analysis?.activeChord ?? undefined,
                    effective,
                    fretboardDisplayMode
                  ).text
                : String(selectedPreviewNote.fret)
              return (
                <g className="pointer-events-none">
                  <circle
                    cx={getFretCenterX(selectedPreviewNote.fret)}
                    cy={getStringY(selectedPreviewNote.string)}
                    r={rPlayed + 3.5}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                  <circle
                    cx={getFretCenterX(selectedPreviewNote.fret)}
                    cy={getStringY(selectedPreviewNote.string)}
                    r={rPlayed + 1}
                    fill="var(--accent-primary)"
                    stroke="#ffffff"
                    strokeWidth={1.4}
                  />
                  <text
                    x={getFretCenterX(selectedPreviewNote.fret)}
                    y={getStringY(selectedPreviewNote.string) + 3.5}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize={selLabel.length > 2 ? 7.5 : isFullView ? 8.5 : 9.5}
                    fontWeight={700}
                    className="font-mono-fret"
                  >
                    {selLabel}
                  </text>
                </g>
              )
            })()}

          {/* Layer 5: Live Playback Pulse Highlights */}
          {activePlayPositions
            .filter((pos) => pos.fret >= minFret && pos.fret <= maxFret)
            .map((pos) => {
              const cx = getFretCenterX(pos.fret)
              const cy = getStringY(pos.string)
              const playLabel = effective
                ? resolveNoteDisplay(
                    { string: pos.string, fret: pos.fret },
                    analysis?.activeChord ?? undefined,
                    effective,
                    fretboardDisplayMode
                  ).text
                : String(pos.fret)
              return (
                <g key={`play-${pos.string}-${pos.fret}`} className="pointer-events-none">
                  <circle
                    cx={cx}
                    cy={cy}
                    r={rPlayed + 4.5}
                    fill="none"
                    stroke="var(--accent-secondary)"
                    strokeWidth={2}
                    strokeOpacity={0.85}
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={rPlayed + 1}
                    fill="var(--accent-secondary)"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                  />
                  <text
                    x={cx}
                    y={cy + 3.5}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize={playLabel.length > 2 ? 7.5 : isFullView ? 8.5 : 9.5}
                    fontWeight={700}
                    className="font-mono-fret"
                  >
                    {playLabel}
                  </text>
                </g>
              )
            })}
        </svg>
      </div>

      {capo > 0 && (
        <div className="mt-1 text-[10px] text-[var(--text-muted)]">
          提示：当前已启用变调夹 Capo = {capo}，指板与五线谱音高已自动按移调后实际音高映射。
        </div>
      )}
    </section>
  )
}
