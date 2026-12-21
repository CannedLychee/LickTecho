import {
  ChevronDown,
  ChevronUp,
  FileText,
  HelpCircle,
  Palette,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Sparkles,
  Square,
  Tag,
  Timer,
  Volume2,
  WrapText,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  findUnisonPositions,
  getChordToneRole,
  spellMidiInKey
} from '@core/music'
import {
  CELL_COLOR_PALETTE,
  findCellsContainingBeat,
  resolveBeatKey
} from '@core/notation'
import {
  STANDARD_TUNING,
  TUNING_PRESETS,
  type EffectiveLickSettings,
  type Lick
} from '@core/schema'
import { ScoreEditorBar } from '@renderer/components/notation/ScoreEditorBar'
import { TransposePopover } from '@renderer/components/workspace/TransposePopover'
import { GUITAR_TONE_OPTIONS, type GuitarToneId } from '@renderer/services/soundfontLoader'
import {
  useLibraryStore,
  type DisplayMode
} from '@renderer/store/useLibraryStore'
import {
  usePlaybackStore,
  type PlaybackTrackMode,
  type SpeedRatio
} from '@renderer/store/usePlaybackStore'

interface WorkspaceHeaderProps {
  lick: Lick | null
  effective: EffectiveLickSettings | null
  onReturnFocus: () => void
}

const SPEED_OPTIONS: ReadonlyArray<{ value: SpeedRatio; label: string }> = [
  { value: 0.5, label: '50%' },
  { value: 0.75, label: '75%' },
  { value: 1, label: '100%' }
]

const TRACK_MODE_OPTIONS: ReadonlyArray<{
  value: PlaybackTrackMode
  label: string
  title: string
}> = [
  { value: 'melody', label: '旋律', title: '仅播放六线谱旋律音符' },
  { value: 'chords', label: '仅伴奏', title: '仅播放和弦伴奏，静音旋律以便自己跟着弹奏' },
  { value: 'both', label: '双轨', title: '同时播放旋律与和弦伴奏' }
]

const SCORE_DISPLAY_OPTIONS: ReadonlyArray<{ value: DisplayMode; label: string }> = [
  { value: 'fret', label: '品位' },
  { value: 'note', label: '音名' },
  { value: 'degree', label: '级数' },
  { value: 'chordTone', label: '和弦音' }
]

const TIME_SIGNATURES = ['4/4', '3/4', '6/8', '12/8', '2/4', '5/4', 'free'] as const

const COLOR_LEGEND: ReadonlyArray<{ label: string; cssVar: string }> = [
  { label: '根音', cssVar: 'var(--cat-root)' },
  { label: '3·7 导向', cssVar: 'var(--cat-guide)' },
  { label: '五音', cssVar: 'var(--cat-fifth)' },
  { label: '延伸', cssVar: 'var(--cat-tension)' },
  { label: '外音', cssVar: 'var(--cat-chromatic)' }
]

type MetaPopoverKind = 'tags' | 'notes' | 'help' | null

export function WorkspaceHeader({
  lick,
  effective,
  onReturnFocus
}: WorkspaceHeaderProps) {
  const {
    activeTecho,
    mode,
    scoreDisplayMode,
    scoreZoom,
    scoreAutoWrap,
    headerExpanded,
    colorCoding,
    showOctaves,
    selectedPreviewNote,
    previewRange,
    activePreviewCellId,
    updateTechoMeta,
    updateLick,
    setScoreDisplayMode,
    setScoreZoom,
    toggleScoreAutoWrap,
    toggleHeaderExpanded,
    setHeaderExpanded,
    toggleColorCoding,
    toggleShowOctaves,
    selectPreviewCell,
    clearPreviewSelection
  } = useLibraryStore()

  const {
    isPlaying,
    isLoadingTone,
    guitarTone,
    speedRatio,
    trackMode,
    loopEnabled,
    loopRange,
    metronomeEnabled,
    countInEnabled,
    countInBeat,
    startPlayback,
    stopPlayback,
    togglePlayback,
    setGuitarTone,
    preloadGuitarTone,
    setSpeedRatio,
    setTrackMode,
    toggleLoop,
    setLoopRange,
    toggleMetronome,
    toggleCountIn
  } = usePlaybackStore()

  const [openPopover, setOpenPopover] = useState<MetaPopoverKind>(null)
  const [newTag, setNewTag] = useState('')
  const [bpmDraft, setBpmDraft] = useState(() => String(effective?.bpm ?? 100))
  const [capoDraft, setCapoDraft] = useState(() => String(effective?.capo ?? 0))
  const headerRef = useRef<HTMLElement>(null)

  useEffect(() => {
    setBpmDraft(String(effective?.bpm ?? 100))
  }, [lick?.id, effective?.bpm])

  useEffect(() => {
    setCapoDraft(String(effective?.capo ?? 0))
  }, [lick?.id, effective?.capo])

  // 组件挂载或音色切换时预解码采样库，确保按空格/点击试听零等待
  useEffect(() => {
    preloadGuitarTone()
  }, [guitarTone, preloadGuitarTone])

  // 当切换 Lick 或小节数变少导致 loopRange 越界时重置
  useEffect(() => {
    if (lick && loopRange && loopRange.endMeasure >= lick.measures.length) {
      setLoopRange(null)
    }
  }, [lick?.id, lick?.measures.length, loopRange, setLoopRange])

  useEffect(() => {
    if (!openPopover) return
    const onDown = (e: MouseEvent): void => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenPopover(null)
      }
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpenPopover(null)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [openPopover])

  if (!activeTecho) return null

  const restartIfPlaying = (): void => {
    if (lick && effective && usePlaybackStore.getState().isPlaying) {
      startPlayback(lick, effective)
    }
  }

  const handleAddTag = (): void => {
    const trimmed = newTag.trim()
    if (!trimmed) return
    const existing = activeTecho.tags ?? []
    if (!existing.includes(trimmed)) {
      updateTechoMeta({ tags: [...existing, trimmed] })
    }
    setNewTag('')
  }

  const currentTuning = effective?.tuning ?? [...STANDARD_TUNING]
  const currentTuningStr = currentTuning.join(',')
  const matchedPreset = TUNING_PRESETS.find((p) => p.tuning.join(',') === currentTuningStr)
  const isStandardTuning = currentTuningStr === STANDARD_TUNING.join(',')

  const hasAnyChord = lick
    ? lick.measures.some((m) => m.beats.some((b) => Boolean(b.chord?.trim())))
    : false
  const measureCount = lick?.measures.length ?? 0
  const maxMeasureIdx = Math.max(0, measureCount - 1)
  const startA = loopRange ? Math.min(loopRange.startMeasure, maxMeasureIdx) : 0
  const endB = loopRange ? Math.min(loopRange.endMeasure, maxMeasureIdx) : maxMeasureIdx

  const hasNotes = Boolean(activeTecho.notes?.trim() || lick?.notes?.trim())
  const tagCount = activeTecho.tags?.length ?? 0

  // Preview contextual state
  const activeCell =
    lick && activePreviewCellId
      ? (lick.cells?.find((c) => c.id === activePreviewCellId) ?? null)
      : null
  const activeCellPalette = activeCell ? CELL_COLOR_PALETTE[activeCell.color] : null
  const matchingCells =
    lick && selectedPreviewNote
      ? findCellsContainingBeat(lick, selectedPreviewNote.measureIndex, selectedPreviewNote.beatIndex)
      : []
  const selectedKey =
    lick && effective && selectedPreviewNote
      ? resolveBeatKey(
          lick,
          selectedPreviewNote.measureIndex,
          selectedPreviewNote.beatIndex,
          effective.key,
          activeCell?.id
        )
      : (effective?.key ?? 'C major')
  const selectedPitch = selectedPreviewNote
    ? spellMidiInKey(selectedPreviewNote.midi, selectedKey).fullName
    : null
  const unisonCount =
    effective && selectedPreviewNote
      ? findUnisonPositions(selectedPreviewNote.midi, effective.tuning, effective.capo).length
      : 0
  const selectedChordRole = selectedPreviewNote?.activeChord
    ? getChordToneRole(selectedPreviewNote.midi, selectedPreviewNote.activeChord)
    : null
  const rangeLabel = previewRange
    ? previewRange.startMeasure === previewRange.endMeasure
      ? `第 ${previewRange.startMeasure + 1} 小节`
      : `第 ${previewRange.startMeasure + 1}–${previewRange.endMeasure + 1} 小节`
    : null
  const showPreviewContextBar =
    mode === 'preview' &&
    Boolean(selectedPreviewNote || previewRange || activePreviewCellId)

  const summaryParts: string[] = []
  if (effective) {
    summaryParts.push(`${effective.bpm} BPM`)
    summaryParts.push(effective.timeSignature)
    if (effective.capo > 0) summaryParts.push(`Capo ${effective.capo}`)
    if (!isStandardTuning) {
      summaryParts.push(matchedPreset ? matchedPreset.label.split(' ')[0] : 'Custom')
    }
  }

  return (
    <header
      ref={headerRef}
      className="relative z-20 shrink-0 overflow-visible border-b border-[var(--border-subtle)] bg-[var(--bg-toolbar)]"
    >
      {/* Row 1: Unified Techo/Lick Breadcrumb + Core Playback + Compact/Expanded Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
        {/* Left: Techo / Lick Combined Title Breadcrumb */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <input
            type="text"
            value={activeTecho.title}
            onChange={(e) => updateTechoMeta({ title: e.target.value })}
            title="Techo 名称"
            placeholder="未命名 Techo..."
            style={{ width: `${Math.max(6, Math.min(20, activeTecho.title.length + 2))}ch` }}
            className="max-w-[190px] truncate rounded px-1 py-0.5 text-xs font-medium text-[var(--text-secondary)] outline-none transition-colors hover:bg-[var(--bg-hover)] focus:bg-[var(--bg-surface)] focus:text-[var(--accent-primary)]"
          />

          <span className="shrink-0 text-xs text-[var(--text-muted)]">/</span>

          {lick ? (
            <input
              type="text"
              value={lick.title}
              onChange={(e) => updateLick(lick.id, { title: e.target.value })}
              title="当前乐句标题"
              placeholder="输入乐句标题..."
              className="min-w-[120px] flex-1 truncate rounded px-1.5 py-0.5 text-sm font-semibold text-[var(--text-primary)] outline-none transition-colors hover:bg-[var(--bg-hover)] focus:bg-[var(--bg-surface)] focus:text-[var(--accent-secondary)]"
            />
          ) : (
            <span className="px-1.5 text-xs text-[var(--text-muted)]">暂无乐句</span>
          )}

          {!headerExpanded && lick && effective && (
            <button
              type="button"
              onClick={() => setHeaderExpanded(true)}
              title="点击展开乐句设置（调弦 / BPM / 拍号 / Capo / 转调 / 视图）"
              className="font-mono-fret hidden shrink-0 items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] md:inline-flex"
            >
              {summaryParts.join(' · ')}
            </button>
          )}
        </div>

        {/* Right: Core Playback Group + Compact/Expanded Toggle */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {lick && effective && (
            <>
              <button
                type="button"
                onClick={() => togglePlayback(lick, effective)}
                title="播放 / 停止 (Space)"
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  isPlaying
                    ? 'bg-[var(--accent-primary)] text-white shadow-2xs'
                    : 'border border-[var(--accent-secondary-border)] bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] hover:opacity-90'
                }`}
              >
                {isPlaying ? (
                  <>
                    <Square className="h-3 w-3 fill-current" />
                    <span>停止</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3 fill-current" />
                    <span>试听</span>
                  </>
                )}
              </button>

              {countInBeat !== null && (
                <span className="font-mono-fret animate-pulse rounded bg-[var(--accent-primary-soft)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--accent-primary)]">
                  预备 {countInBeat}
                </span>
              )}

              {isLoadingTone && (
                <span className="animate-pulse text-[10px] text-[var(--text-muted)]">
                  加载音源...
                </span>
              )}

              {/* Track Mode */}
              <div className="flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-[11px]">
                {TRACK_MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    title={opt.title}
                    onClick={() => {
                      setTrackMode(opt.value)
                      setTimeout(restartIfPlaying, 0)
                    }}
                    className={`rounded px-1.5 py-0.5 transition-colors ${
                      trackMode === opt.value
                        ? 'bg-[var(--accent-secondary-soft)] font-semibold text-[var(--accent-secondary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {trackMode !== 'melody' && !hasAnyChord && (
                <span
                  title="请在谱面上方为拍位标注和弦后再试听伴奏"
                  className="text-[10px] text-[var(--text-muted)]"
                >
                  无和弦
                </span>
              )}

              {/* Speed Ratio */}
              <div className="flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-[11px]">
                {SPEED_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setSpeedRatio(opt.value)
                      setTimeout(restartIfPlaying, 0)
                    }}
                    className={`font-mono-fret rounded px-1.5 py-0.5 transition-colors ${
                      speedRatio === opt.value
                        ? 'bg-[var(--accent-primary-soft)] font-semibold text-[var(--accent-primary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  toggleLoop()
                  setTimeout(restartIfPlaying, 0)
                }}
                title="开启 / 关闭循环练习"
                className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] transition-colors ${
                  loopEnabled
                    ? 'border-[var(--accent-secondary-border)] bg-[var(--accent-secondary-soft)] font-medium text-[var(--accent-secondary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Repeat className="h-3 w-3" />
                <span>循环</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  toggleMetronome()
                  setTimeout(restartIfPlaying, 0)
                }}
                title="节拍器"
                className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] transition-colors ${
                  metronomeEnabled
                    ? 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] font-medium text-[var(--accent-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Volume2 className="h-3 w-3" />
                <span>节拍器</span>
              </button>

              <span className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />
            </>
          )}

          {/* Compact / Expanded Toggle */}
          <button
            type="button"
            onClick={toggleHeaderExpanded}
            title={headerExpanded ? '切换为精简顶栏，扩大乐谱视野' : '展开全部 Lick 配置与视图设置'}
            className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
              headerExpanded
                ? 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {headerExpanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>精简</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>展开</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Expanded Area */}
      {headerExpanded && (
        <div className="space-y-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-2 text-xs">
          {/* Expanded Row A: Lick Performance Config (Tuning, BPM, TimeSig, Capo, Transpose) + Meta Popovers */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {lick && effective ? (
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px]">
                  <span className="text-[var(--text-muted)]">调弦</span>
                  <select
                    value={matchedPreset ? matchedPreset.label : 'custom'}
                    onChange={(e) => {
                      const found = TUNING_PRESETS.find((p) => p.label === e.target.value)
                      if (found) {
                        updateLick(lick.id, { tuning: [...found.tuning] })
                      }
                    }}
                    className="bg-transparent text-[var(--text-primary)] outline-none"
                  >
                    {TUNING_PRESETS.map((preset) => (
                      <option
                        key={preset.label}
                        value={preset.label}
                        className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                      >
                        {preset.label}
                      </option>
                    ))}
                    {!matchedPreset && (
                      <option
                        value="custom"
                        className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                      >
                        Custom ({currentTuning.join(' ')})
                      </option>
                    )}
                  </select>
                </label>

                <label className="flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px]">
                  <span className="text-[var(--text-muted)]">BPM</span>
                  <input
                    type="number"
                    min={20}
                    max={320}
                    value={bpmDraft}
                    onChange={(e) => {
                      const val = e.target.value
                      setBpmDraft(val)
                      const n = Number(val)
                      if (val !== '' && Number.isFinite(n) && n >= 20 && n <= 320) {
                        updateLick(lick.id, { bpm: n })
                      }
                    }}
                    onBlur={() => {
                      const n = Number(bpmDraft)
                      if (bpmDraft !== '' && Number.isFinite(n) && n >= 20 && n <= 320) {
                        const clamped = Math.round(n)
                        setBpmDraft(String(clamped))
                        if (clamped !== effective.bpm) {
                          updateLick(lick.id, { bpm: clamped })
                        }
                      } else {
                        setBpmDraft(String(effective.bpm))
                      }
                    }}
                    className="font-mono-fret w-12 bg-transparent text-[var(--text-primary)] outline-none"
                  />
                </label>

                <label className="flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px]">
                  <span className="text-[var(--text-muted)]">拍号</span>
                  <select
                    value={effective.timeSignature}
                    onChange={(e) => updateLick(lick.id, { timeSignature: e.target.value })}
                    className="font-mono-fret bg-transparent text-[var(--text-primary)] outline-none"
                  >
                    {TIME_SIGNATURES.map((ts) => (
                      <option
                        key={ts}
                        value={ts}
                        className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                      >
                        {ts}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px]">
                  <span className="text-[var(--text-muted)]">Capo</span>
                  <input
                    type="number"
                    min={0}
                    max={12}
                    value={capoDraft}
                    onChange={(e) => {
                      const val = e.target.value
                      setCapoDraft(val)
                      const n = Number(val)
                      if (val !== '' && Number.isInteger(n) && n >= 0 && n <= 12) {
                        updateLick(lick.id, { capo: n })
                      }
                    }}
                    onBlur={() => {
                      const n = Number(capoDraft)
                      if (capoDraft !== '' && Number.isInteger(n) && n >= 0 && n <= 12) {
                        setCapoDraft(String(n))
                        if (n !== effective.capo) {
                          updateLick(lick.id, { capo: n })
                        }
                      } else {
                        setCapoDraft(String(effective.capo))
                      }
                    }}
                    className="font-mono-fret w-9 bg-transparent text-[var(--text-primary)] outline-none"
                  />
                </label>

                <TransposePopover lick={lick} effective={effective} />
              </div>
            ) : (
              <div />
            )}

            {/* Meta Popovers: Tags + Notes */}
            <div className="relative flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setOpenPopover((cur) => (cur === 'tags' ? null : 'tags'))}
                className={`flex items-center gap-1 rounded-md border px-2 py-1 transition-colors ${
                  openPopover === 'tags'
                    ? 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Tag className="h-3 w-3" />
                <span>标签{tagCount > 0 ? ` (${tagCount})` : ''}</span>
              </button>

              <button
                type="button"
                onClick={() => setOpenPopover((cur) => (cur === 'notes' ? null : 'notes'))}
                className={`flex items-center gap-1 rounded-md border px-2 py-1 transition-colors ${
                  openPopover === 'notes'
                    ? 'border-[var(--accent-secondary-border)] bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <FileText className="h-3 w-3" />
                <span>笔记</span>
                {hasNotes && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]" />
                )}
              </button>

              {/* Tags Popover */}
              {openPopover === 'tags' && (
                <div className="absolute top-full right-0 z-50 mt-1.5 w-72 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-[var(--text-primary)]">
                    <span>Techo 标签</span>
                    <button
                      type="button"
                      onClick={() => setOpenPopover(null)}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(activeTecho.tags ?? []).map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                      >
                        #{tag}
                        <button
                          type="button"
                          onClick={() =>
                            updateTechoMeta({
                              tags: (activeTecho.tags ?? []).filter((t) => t !== tag)
                            })
                          }
                          className="text-[var(--text-muted)] hover:text-[var(--status-error-text)]"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newTag}
                      onChange={(e) => setNewTag(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          handleAddTag()
                        }
                      }}
                      placeholder="输入标签后回车..."
                      className="min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent-primary-border)]"
                    />
                    <button
                      type="button"
                      onClick={handleAddTag}
                      className="flex items-center gap-1 rounded bg-[var(--accent-primary)] px-2 py-1 text-[11px] font-medium text-white hover:opacity-90"
                    >
                      <Plus className="h-3 w-3" />
                      <span>添加</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Notes Popover */}
              {openPopover === 'notes' && (
                <div className="absolute top-full right-0 z-50 mt-1.5 w-80 space-y-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 shadow-xl">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-primary)]">
                    <span>项目与乐句笔记</span>
                    <button
                      type="button"
                      onClick={() => setOpenPopover(null)}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div>
                    <div className="mb-1 text-[10px] text-[var(--text-muted)]">
                      Techo 笔记
                    </div>
                    <textarea
                      rows={2}
                      value={activeTecho.notes ?? ''}
                      onChange={(e) => updateTechoMeta({ notes: e.target.value })}
                      placeholder="记录这本 Techo 的练习目标、曲目背景..."
                      className="w-full resize-none rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent-primary-border)]"
                    />
                  </div>
                  {lick && (
                    <div>
                      <div className="mb-1 text-[10px] text-[var(--text-muted)]">
                        当前 Lick 笔记
                      </div>
                      <textarea
                        rows={2}
                        value={lick.notes ?? ''}
                        onChange={(e) => updateLick(lick.id, { notes: e.target.value })}
                        placeholder="记录这条乐句的指法要点或和声解决思路..."
                        className="w-full resize-none rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent-secondary-border)]"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Expanded Row B: Score View Controls + Advanced Playback + Help */}
          {lick && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              {/* Left: Score Display + Zoom + Wrap + Preview Toggles */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                  <span className="px-1.5 text-[var(--text-muted)]">谱面</span>
                  {SCORE_DISPLAY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setScoreDisplayMode(opt.value)}
                      className={`rounded px-2 py-0.5 transition-colors ${
                        scoreDisplayMode === opt.value
                          ? 'bg-[var(--accent-secondary-soft)] font-semibold text-[var(--accent-secondary)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Zoom & Auto-Wrap */}
                <div className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5">
                  <button
                    type="button"
                    disabled={scoreZoom <= 0.4}
                    onClick={() => setScoreZoom(scoreZoom - 0.1)}
                    title="缩小乐谱"
                    className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35"
                  >
                    <ZoomOut className="h-3 w-3" />
                  </button>
                  <input
                    type="range"
                    min={0.4}
                    max={1.8}
                    step={0.05}
                    value={scoreZoom}
                    onChange={(e) => setScoreZoom(Number(e.target.value))}
                    aria-label="乐谱缩放"
                    className="h-1 w-20 cursor-pointer accent-[var(--accent-primary)]"
                  />
                  <button
                    type="button"
                    disabled={scoreZoom >= 1.8}
                    onClick={() => setScoreZoom(scoreZoom + 0.1)}
                    title="放大乐谱"
                    className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35"
                  >
                    <ZoomIn className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setScoreZoom(1)}
                    title="点击重置为 100%"
                    className="font-mono-fret min-w-[34px] text-right text-[10.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"
                  >
                    {Math.round(scoreZoom * 100)}%
                  </button>
                  <span className="h-3 w-px bg-[var(--border-subtle)]" />
                  <button
                    type="button"
                    onClick={toggleScoreAutoWrap}
                    title="开启后按缩放比例与窗口宽度自动重排每行小节数"
                    className={`flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors ${
                      scoreAutoWrap
                        ? 'bg-[var(--accent-secondary-soft)] font-semibold text-[var(--accent-secondary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <WrapText className="h-3 w-3" />
                    <span>自动换行</span>
                  </button>
                </div>

                {/* Preview-only Toggles */}
                {mode === 'preview' && (
                  <>
                    <button
                      type="button"
                      onClick={toggleColorCoding}
                      className={`flex items-center gap-1 rounded-md border px-2 py-0.5 transition-colors ${
                        colorCoding
                          ? 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] font-medium text-[var(--accent-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Palette className="h-3 w-3" />
                      <span>音程色彩</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleShowOctaves}
                      className={`flex items-center gap-1 rounded-md border px-2 py-0.5 transition-colors ${
                        showOctaves
                          ? 'border-[var(--accent-secondary-border)] bg-[var(--accent-secondary-soft)] font-medium text-[var(--accent-secondary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>跨八度同名音</span>
                    </button>
                  </>
                )}
              </div>

              {/* Right: Guitar Tone + A-B Loop Range + Count-In + Help */}
              <div className="relative flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5">
                  <span className="text-[var(--text-muted)]">音色</span>
                  <select
                    aria-label="吉他试听音色"
                    title={GUITAR_TONE_OPTIONS.find((t) => t.id === guitarTone)?.description}
                    value={guitarTone}
                    onChange={(e) => {
                      setGuitarTone(e.target.value as GuitarToneId)
                      setTimeout(restartIfPlaying, 0)
                    }}
                    className="bg-transparent font-medium text-[var(--text-primary)] outline-none"
                  >
                    {GUITAR_TONE_OPTIONS.map((tone) => (
                      <option key={tone.id} value={tone.id} className="bg-[var(--bg-surface)]">
                        {tone.label}
                      </option>
                    ))}
                  </select>
                </div>

                {measureCount > 1 && (
                  <div className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5">
                    <span className="text-[var(--text-muted)]">区间</span>
                    <select
                      value={loopRange ? String(startA) : 'all'}
                      onChange={(e) => {
                        if (e.target.value === 'all') {
                          setLoopRange(null)
                        } else {
                          const a = Number(e.target.value)
                          const b = Math.max(a, loopRange ? endB : a)
                          setLoopRange({ startMeasure: a, endMeasure: b })
                        }
                        setTimeout(restartIfPlaying, 0)
                      }}
                      className="font-mono-fret bg-transparent text-[var(--text-primary)] outline-none"
                    >
                      <option value="all" className="bg-[var(--bg-surface)]">
                        整句
                      </option>
                      {lick.measures.map((_, idx) => (
                        <option key={idx} value={idx} className="bg-[var(--bg-surface)]">
                          M{idx + 1}
                        </option>
                      ))}
                    </select>

                    {loopRange && (
                      <>
                        <span className="text-[var(--text-muted)]">–</span>
                        <select
                          value={endB}
                          onChange={(e) => {
                            const b = Number(e.target.value)
                            setLoopRange({
                              startMeasure: Math.min(startA, b),
                              endMeasure: b
                            })
                            setTimeout(restartIfPlaying, 0)
                          }}
                          className="font-mono-fret bg-transparent text-[var(--text-primary)] outline-none"
                        >
                          {lick.measures.map((_, idx) => (
                            <option
                              key={idx}
                              value={idx}
                              disabled={idx < startA}
                              className="bg-[var(--bg-surface)]"
                            >
                              M{idx + 1}
                            </option>
                          ))}
                        </select>
                      </>
                    )}

                    {previewRange && (
                      <button
                        type="button"
                        onClick={() => {
                          setLoopRange({ ...previewRange })
                          setTimeout(restartIfPlaying, 0)
                        }}
                        title="一键使用当前预览框选小节作为循环区间"
                        className="ml-0.5 rounded bg-[var(--accent-secondary-soft)] px-1 text-[10px] text-[var(--accent-secondary)] hover:opacity-80"
                      >
                        用选区
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    toggleCountIn()
                    if (isPlaying) stopPlayback()
                  }}
                  className={`flex items-center gap-1 rounded-md border px-2 py-0.5 transition-colors ${
                    countInEnabled
                      ? 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] font-medium text-[var(--accent-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Timer className="h-3 w-3" />
                  <span>预备拍</span>
                </button>

                <button
                  type="button"
                  onClick={() => setOpenPopover((cur) => (cur === 'help' ? null : 'help'))}
                  title="快捷键与音程图例"
                  className={`flex h-6 w-6 items-center justify-center rounded-md border transition-colors ${
                    openPopover === 'help'
                      ? 'border-[var(--accent-secondary-border)] bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                </button>

                {openPopover === 'help' && (
                  <div className="absolute top-full right-0 z-50 mt-1.5 w-80 space-y-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-[11px] shadow-xl">
                    <div className="flex items-center justify-between font-semibold text-[var(--text-primary)]">
                      <span>快捷键与色标图例</span>
                      <button
                        type="button"
                        onClick={() => setOpenPopover(null)}
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="space-y-1 text-[var(--text-secondary)]">
                      <div>
                        <span className="font-medium text-[var(--text-primary)]">编辑：</span>
                        点击拍位上方标和弦 · 方向键移动 · 0–9 输品位 · +/- 改时值 · ⌥↑↓ 移弦 · ⌘C/X/V 复制选区
                      </div>
                      <div>
                        <span className="font-medium text-[var(--text-primary)]">预览：</span>
                        点击音符查同音把位 · 点小节号聚焦音阶（Shift 多选） · 1–4 切谱面 · Space 试听
                      </div>
                    </div>
                    <div className="border-t border-[var(--border-subtle)] pt-2">
                      <div className="mb-1 text-[10px] text-[var(--text-muted)]">音程色彩图例</div>
                      <div className="flex flex-wrap items-center gap-2.5 text-[10.5px] text-[var(--text-secondary)]">
                        {COLOR_LEGEND.map((item) => (
                          <span key={item.label} className="inline-flex items-center gap-1">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: item.cssVar }}
                            />
                            <span>{item.label}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Contextual Strip */}
      {lick && mode === 'edit' && (
        <ScoreEditorBar lick={lick} onReturnFocus={onReturnFocus} />
      )}

      {lick && showPreviewContextBar && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            {selectedPreviewNote && (
              <div className="flex items-center gap-1.5 rounded-md border border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] px-2 py-0.5 text-[var(--accent-primary)]">
                <span className="font-mono-fret font-semibold">
                  {selectedPitch} ({selectedPreviewNote.string}弦{selectedPreviewNote.fret}品)
                </span>
                {selectedChordRole && (
                  <span className="opacity-85">
                    · {selectedChordRole.chordSymbol} 的 {selectedChordRole.label}
                  </span>
                )}
                <span className="opacity-85">· 全指板同音 {unisonCount} 处</span>
              </div>
            )}

            {activeCell && activeCellPalette && (
              <div
                className="flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-medium"
                style={{
                  backgroundColor: activeCellPalette.softBg,
                  borderColor: activeCellPalette.border,
                  color: activeCellPalette.stroke
                }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: activeCellPalette.stroke }}
                />
                <span>
                  Cell: {activeCell.label}
                  {activeCell.key ? ` · ${activeCell.key}` : ''}
                </span>
              </div>
            )}

            {matchingCells.length > 1 && (
              <div className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5">
                <span className="text-[10px] text-[var(--text-muted)]">枢纽音所属：</span>
                {matchingCells.map((cell) => {
                  const p = CELL_COLOR_PALETTE[cell.color]
                  const selected = activeCell?.id === cell.id
                  return (
                    <button
                      key={cell.id}
                      type="button"
                      onClick={() => selectPreviewCell(cell.id)}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] transition-colors"
                      style={
                        selected
                          ? {
                              backgroundColor: p.softBg,
                              color: p.stroke,
                              fontWeight: 600
                            }
                          : undefined
                      }
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: p.stroke }}
                      />
                      <span>{cell.label}</span>
                    </button>
                  )
                })}
              </div>
            )}

            {rangeLabel && (
              <div className="flex items-center gap-1 rounded-md border border-[var(--accent-secondary-border)] bg-[var(--accent-secondary-soft)] px-2 py-0.5 text-[var(--accent-secondary)]">
                <span>聚焦：{rangeLabel}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={clearPreviewSelection}
            title="恢复整句视图 (Esc)"
            className="flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3 w-3" />
            <span>重置 ({lick.measures.length}小节)</span>
          </button>
        </div>
      )}
    </header>
  )
}
