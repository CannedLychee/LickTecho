import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Copy,
  Eraser,
  Plus,
  Redo2,
  Scissors,
  Tag,
  Trash2,
  Undo2,
  X
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Chord } from 'tonal'
import { expandActiveChords } from '@core/music'
import {
  CELL_COLOR_PALETTE,
  addLickCell,
  addMeasure,
  batchChangeDuration,
  batchShiftString,
  batchToggleBeatFlag,
  batchToggleTech,
  changeBeatDuration,
  clampCursor,
  cycleNoteAccidental,
  deleteLickCell,
  deleteMeasure,
  deleteSelectedBeats,
  getSelectedBeatAddresses,
  insertBeatAfter,
  normalizeBeatSelection,
  pickNextCellColor,
  setBeatChord,
  shiftCursorNoteString,
  toggleBeatFlag,
  toggleNoteTech,
  toggleNoteTie,
  updateLickCell
} from '@core/notation'
import {
  CELL_COLORS,
  NOTE_DURATIONS,
  resolveLickSettings,
  type CellColor,
  type Lick,
  type NoteDuration,
  type NoteTech
} from '@core/schema'
import { useLibraryStore } from '@renderer/store/useLibraryStore'

interface ScoreEditorBarProps {
  lick: Lick
  onReturnFocus?: () => void
}

const DURATION_SHORT_LABELS: Record<NoteDuration, string> = {
  '1': '1',
  '2': '1/2',
  '4': '1/4',
  '8': '1/8',
  '16': '1/16',
  '32': '1/32'
}

const TECH_BUTTONS: ReadonlyArray<{ tech: NoteTech; label: string; title: string }> = [
  { tech: 'hammer-on', label: 'H', title: '击弦 Hammer-on (H)' },
  { tech: 'pull-off', label: 'P', title: '勾弦 Pull-off (P)' },
  { tech: 'slide-up', label: '/', title: '上滑音 Slide Up (/)' },
  { tech: 'slide-down', label: '\\', title: '下滑音 Slide Down (\\)' },
  { tech: 'bend-half', label: '½↑', title: '半音推弦 Half Bend (Shift+B)' },
  { tech: 'bend-full', label: 'full↑', title: '全音推弦 Full Bend (B)' },
  { tech: 'vibrato', label: '~', title: '揉弦 Vibrato (V)' },
  { tech: 'mute', label: 'x', title: '护弦闷音 Mute (X)' },
  { tech: 'palm-mute', label: 'P.M.', title: '手掌闷音 Palm Mute (M)' }
]

const CELL_LABEL_PRESETS = ['ii7', 'V7', 'Imaj7', 'Enclosure', '经过/解决'] as const

export function ScoreEditorBar({ lick, onReturnFocus }: ScoreEditorBarProps) {
  const {
    activeTecho,
    cursor,
    beatSelection,
    clipboardBeats,
    undoStack,
    redoStack,
    chordPromptOpen,
    cellPrompt,
    clearBeatSelection,
    copySelection,
    cutSelection,
    pasteClipboard,
    setChordPromptOpen,
    openCreateCellPrompt,
    closeCellPrompt,
    applyLickEdit,
    undo,
    redo
  } = useLibraryStore()

  const safeCursor = clampCursor(lick, cursor)
  const activeBeat = lick.measures[safeCursor.measureIndex]?.beats[safeCursor.beatIndex]
  const activeNote = activeBeat?.notes?.find((n) => n.string === safeCursor.string)
  const effective = activeTecho ? resolveLickSettings(activeTecho, lick) : null

  const selectedRange = useMemo(
    () => (beatSelection ? normalizeBeatSelection(lick, beatSelection) : null),
    [beatSelection, lick]
  )
  const selectedBeats = useMemo(() => {
    if (!beatSelection) return []
    return getSelectedBeatAddresses(lick, beatSelection)
      .map(({ measureIndex, beatIndex }) => lick.measures[measureIndex]?.beats[beatIndex])
      .filter((b): b is NonNullable<typeof b> => Boolean(b))
  }, [beatSelection, lick])
  const hasSelection = Boolean(beatSelection && selectedRange && selectedRange.count > 0)
  const selectedNotes = useMemo(
    () => selectedBeats.flatMap((b) => b.notes ?? []),
    [selectedBeats]
  )
  const hasSelectedNotes = selectedNotes.length > 0

  const [chordDraft, setChordDraft] = useState('')
  const chordInputRef = useRef<HTMLInputElement>(null)

  const [cellLabelDraft, setCellLabelDraft] = useState('')
  const [cellKeyDraft, setCellKeyDraft] = useState('')
  const [cellColorDraft, setCellColorDraft] = useState<CellColor>('terracotta')
  const cellInputRef = useRef<HTMLInputElement>(null)

  const editingCell =
    cellPrompt?.mode === 'edit'
      ? (lick.cells?.find((c) => c.id === cellPrompt.cellId) ?? null)
      : null

  const cellDisplayRange =
    cellPrompt?.mode === 'create'
      ? { start: cellPrompt.start, end: cellPrompt.end }
      : editingCell
        ? { start: editingCell.start, end: editingCell.end }
        : null

  useEffect(() => {
    if (!cellPrompt) return
    if (cellPrompt.mode === 'create') {
      const expanded = expandActiveChords(lick.measures)
      const startChord = expanded[cellPrompt.start.measure]?.[cellPrompt.start.beat]
      setCellLabelDraft(
        startChord ? `${startChord} Cell` : `Cell ${(lick.cells?.length ?? 0) + 1}`
      )
      setCellKeyDraft('')
      setCellColorDraft(pickNextCellColor(lick.cells))
    } else {
      const existing = lick.cells?.find((c) => c.id === cellPrompt.cellId)
      if (!existing) {
        closeCellPrompt()
        return
      }
      setCellLabelDraft(existing.label)
      setCellKeyDraft(existing.key ?? '')
      setCellColorDraft(existing.color)
    }
    requestAnimationFrame(() => {
      cellInputRef.current?.focus()
      cellInputRef.current?.select()
    })
  }, [cellPrompt])

  const commitCell = (): void => {
    if (!cellPrompt) return
    const label = cellLabelDraft.trim() || 'Cell'
    const key = cellKeyDraft.trim() || undefined
    if (cellPrompt.mode === 'create') {
      applyLickEdit((cur) => ({
        lick: addLickCell(cur, {
          label,
          key,
          color: cellColorDraft,
          start: cellPrompt.start,
          end: cellPrompt.end
        }).lick,
        selection: null
      }))
    } else {
      applyLickEdit((cur) =>
        updateLickCell(cur, cellPrompt.cellId, {
          label,
          key,
          color: cellColorDraft
        })
      )
    }
    closeCellPrompt()
    requestAnimationFrame(() => onReturnFocus?.())
  }

  const parsedChordInfo = useMemo(() => {
    const trimmed = chordDraft.trim()
    if (!trimmed) return null
    const parsed = Chord.get(trimmed)
    if (!parsed.tonic || parsed.notes.length === 0) {
      return { valid: false as const, notes: [] as string[] }
    }
    return { valid: true as const, notes: parsed.notes }
  }, [chordDraft])

  useEffect(() => {
    if (chordPromptOpen) {
      setChordDraft(activeBeat?.chord ?? '')
      requestAnimationFrame(() => {
        chordInputRef.current?.focus()
        chordInputRef.current?.select()
      })
    }
  }, [chordPromptOpen, activeBeat?.chord])

  const commitChord = (value: string | undefined): void => {
    applyLickEdit((cur) => setBeatChord(cur, safeCursor, value))
    setChordPromptOpen(false)
    requestAnimationFrame(() => onReturnFocus?.())
  }

  return (
    <div className="space-y-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-1.5">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {/* Undo / Redo */}
        <div className="flex items-center gap-0.5 border-r border-[var(--border-subtle)] pr-2">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={() => {
              undo()
              onReturnFocus?.()
            }}
            title="撤销 (Cmd+Z)"
            className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={() => {
              redo()
              onReturnFocus?.()
            }}
            title="重做 (Cmd+Shift+Z)"
            className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Duration */}
        <div
          className="flex items-center gap-0.5 border-r border-[var(--border-subtle)] pr-2"
          title="时值（快捷键 +/- 增减）"
        >
          {NOTE_DURATIONS.map((dur) => {
            const active = hasSelection
              ? selectedBeats.every((b) => b.duration === dur)
              : activeBeat?.duration === dur
            return (
              <button
                key={dur}
                type="button"
                onClick={() => {
                  if (beatSelection && hasSelection) {
                    applyLickEdit((cur) => batchChangeDuration(cur, beatSelection, dur))
                  } else {
                    applyLickEdit((cur) => changeBeatDuration(cur, safeCursor, dur))
                  }
                  onReturnFocus?.()
                }}
                className={`font-mono-fret rounded px-1.5 py-0.5 text-[11px] transition-colors ${
                  active
                    ? 'bg-[var(--accent-primary)] font-semibold text-white'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {DURATION_SHORT_LABELS[dur]}
              </button>
            )
          })}
        </div>

        {/* Beat Flags & Tie */}
        <div className="flex items-center gap-1 border-r border-[var(--border-subtle)] pr-2">
          <button
            type="button"
            onClick={() => {
              if (beatSelection && hasSelection) {
                applyLickEdit((cur) => batchToggleBeatFlag(cur, beatSelection, 'dotted'))
              } else {
                applyLickEdit((cur) => toggleBeatFlag(cur, safeCursor, 'dotted'))
              }
              onReturnFocus?.()
            }}
            title="附点 (.)"
            className={`rounded px-1.5 py-0.5 text-[11px] transition-colors ${
              (
                hasSelection
                  ? selectedBeats.every((b) => Boolean(b.dotted))
                  : Boolean(activeBeat?.dotted)
              )
                ? 'bg-[var(--accent-secondary-soft)] font-semibold text-[var(--accent-secondary)] ring-1 ring-[var(--accent-secondary-border)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            附点 .
          </button>
          <button
            type="button"
            onClick={() => {
              if (beatSelection && hasSelection) {
                applyLickEdit((cur) => batchToggleBeatFlag(cur, beatSelection, 'triplet'))
              } else {
                applyLickEdit((cur) => toggleBeatFlag(cur, safeCursor, 'triplet'))
              }
              onReturnFocus?.()
            }}
            title="三连音 (T)"
            className={`rounded px-1.5 py-0.5 text-[11px] transition-colors ${
              (
                hasSelection
                  ? selectedBeats.every((b) => Boolean(b.triplet))
                  : Boolean(activeBeat?.triplet)
              )
                ? 'bg-[var(--accent-secondary-soft)] font-semibold text-[var(--accent-secondary)] ring-1 ring-[var(--accent-secondary-border)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            3连 T
          </button>
          <button
            type="button"
            onClick={() => {
              if (beatSelection && hasSelection) {
                applyLickEdit((cur) => batchToggleBeatFlag(cur, beatSelection, 'rest'))
              } else {
                applyLickEdit((cur) => toggleBeatFlag(cur, safeCursor, 'rest'))
              }
              onReturnFocus?.()
            }}
            title="休止符 (R)"
            className={`rounded px-1.5 py-0.5 text-[11px] transition-colors ${
              (
                hasSelection
                  ? selectedBeats.every((b) => Boolean(b.rest))
                  : Boolean(activeBeat?.rest)
              )
                ? 'bg-[var(--accent-secondary-soft)] font-semibold text-[var(--accent-secondary)] ring-1 ring-[var(--accent-secondary-border)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            休止 R
          </button>
          <button
            type="button"
            disabled={!activeNote}
            onClick={() => {
              applyLickEdit((cur) => toggleNoteTie(cur, safeCursor))
              onReturnFocus?.()
            }}
            title="延音线 Tie (L)"
            className={`rounded px-1.5 py-0.5 text-[11px] transition-colors disabled:opacity-35 ${
              activeNote?.tie
                ? 'bg-[var(--accent-secondary-soft)] font-semibold text-[var(--accent-secondary)] ring-1 ring-[var(--accent-secondary-border)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            延音 L
          </button>
        </div>

        {/* Guitar Techniques */}
        <div className="flex flex-wrap items-center gap-0.5 border-r border-[var(--border-subtle)] pr-2">
          {TECH_BUTTONS.map((item) => {
            const active = hasSelection
              ? hasSelectedNotes && selectedNotes.every((n) => n.tech?.includes(item.tech))
              : (activeNote?.tech?.includes(item.tech) ?? false)
            return (
              <button
                key={item.tech}
                type="button"
                disabled={hasSelection ? !hasSelectedNotes : !activeNote}
                onClick={() => {
                  if (beatSelection && hasSelection) {
                    applyLickEdit((cur) => batchToggleTech(cur, beatSelection, item.tech))
                  } else {
                    applyLickEdit((cur) => toggleNoteTech(cur, safeCursor, item.tech))
                  }
                  onReturnFocus?.()
                }}
                title={item.title}
                className={`font-mono-fret rounded px-1.5 py-0.5 text-[11px] transition-colors disabled:opacity-35 ${
                  active
                    ? 'bg-[var(--accent-primary-soft)] font-semibold text-[var(--accent-primary)] ring-1 ring-[var(--accent-primary-border)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </div>

        {/* Chord, Shift String, Accidental */}
        <div className="flex items-center gap-1 border-r border-[var(--border-subtle)] pr-2">
          <button
            type="button"
            onClick={() => setChordPromptOpen(!chordPromptOpen)}
            title="编辑当前拍和弦 (C)"
            className={`rounded px-2 py-0.5 text-[11px] transition-colors ${
              chordPromptOpen || activeBeat?.chord
                ? 'bg-[var(--accent-primary-soft)] font-medium text-[var(--accent-primary)] ring-1 ring-[var(--accent-primary-border)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            和弦{activeBeat?.chord ? `: ${activeBeat.chord}` : ' C'}
          </button>

          <button
            type="button"
            onClick={() => openCreateCellPrompt()}
            title="将当前选区或光标拍位标记为 Cell 片段 (G)"
            className={`flex items-center gap-1 rounded px-2 py-0.5 text-[11px] transition-colors ${
              cellPrompt
                ? 'bg-[var(--accent-secondary-soft)] font-medium text-[var(--accent-secondary)] ring-1 ring-[var(--accent-secondary-border)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Tag className="h-3 w-3" />
            <span>Cell G</span>
          </button>

          <button
            type="button"
            disabled={(hasSelection ? !hasSelectedNotes : !activeNote) || !effective}
            onClick={() => {
              if (!effective) return
              if (beatSelection && hasSelection) {
                applyLickEdit((cur) =>
                  batchShiftString(cur, beatSelection, 'up', effective.tuning, effective.capo)
                )
              } else {
                applyLickEdit((cur) =>
                  shiftCursorNoteString(cur, safeCursor, 'up', effective.tuning, effective.capo)
                )
              }
              onReturnFocus?.()
            }}
            title="同音高移至上一弦 (Option+↑)"
            className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35"
          >
            <ArrowUp className="h-3 w-3" />
            <span>移弦</span>
          </button>

          <button
            type="button"
            disabled={(hasSelection ? !hasSelectedNotes : !activeNote) || !effective}
            onClick={() => {
              if (!effective) return
              if (beatSelection && hasSelection) {
                applyLickEdit((cur) =>
                  batchShiftString(cur, beatSelection, 'down', effective.tuning, effective.capo)
                )
              } else {
                applyLickEdit((cur) =>
                  shiftCursorNoteString(cur, safeCursor, 'down', effective.tuning, effective.capo)
                )
              }
              onReturnFocus?.()
            }}
            title="同音高移至下一弦 (Option+↓)"
            className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35"
          >
            <ArrowDown className="h-3 w-3" />
            <span>移弦</span>
          </button>

          <button
            type="button"
            disabled={!activeNote}
            onClick={() => {
              applyLickEdit((cur) => cycleNoteAccidental(cur, safeCursor))
              onReturnFocus?.()
            }}
            title="切换五线谱等音升降号 (A)"
            className={`rounded px-1.5 py-0.5 text-[11px] transition-colors disabled:opacity-35 ${
              activeNote?.accidental
                ? 'bg-[var(--accent-secondary-soft)] font-semibold text-[var(--accent-secondary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            等音{activeNote?.accidental ? `(${activeNote.accidental})` : ' A'}
          </button>
        </div>

        {/* Beat & Measure Controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              applyLickEdit((cur) => insertBeatAfter(cur, safeCursor))
              onReturnFocus?.()
            }}
            title="在当前拍后插入新拍 (Enter)"
            className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Plus className="h-3 w-3" />
            <span>拍</span>
          </button>
          <button
            type="button"
            onClick={() => {
              applyLickEdit((cur) => addMeasure(cur, safeCursor.measureIndex))
              onReturnFocus?.()
            }}
            title="在当前小节后添加小节"
            className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Plus className="h-3 w-3" />
            <span>小节</span>
          </button>
          <button
            type="button"
            onClick={() => {
              applyLickEdit((cur) => deleteMeasure(cur, safeCursor.measureIndex))
              onReturnFocus?.()
            }}
            title="删除当前小节"
            className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] hover:bg-[var(--status-error-bg)] hover:text-[var(--status-error-text)]"
          >
            <Trash2 className="h-3 w-3" />
            <span>删小节</span>
          </button>
          {!hasSelection && clipboardBeats.length > 0 && (
            <button
              type="button"
              onClick={() => {
                pasteClipboard()
                onReturnFocus?.()
              }}
              title="在当前位置粘贴剪贴板拍序列 (Cmd+V)"
              className="flex items-center gap-1 rounded border border-[var(--accent-secondary-border)] bg-[var(--accent-secondary-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-secondary)] hover:opacity-90"
            >
              <ClipboardPaste className="h-3 w-3" />
              <span>粘贴 ({clipboardBeats.length} 拍)</span>
            </button>
          )}
        </div>
      </div>

      {/* Contextual Batch Selection Action Bar */}
      {hasSelection && selectedRange && beatSelection && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--accent-secondary-border)] bg-[var(--accent-secondary-soft)] px-3 py-1.5 text-xs">
          <span className="font-semibold text-[var(--accent-secondary)]">
            已选 {selectedRange.count} 拍
          </span>
          <span className="text-[var(--text-muted)]">
            （第 {selectedRange.start.measureIndex + 1} 小节第 {selectedRange.start.beatIndex + 1} 拍 → 第{' '}
            {selectedRange.end.measureIndex + 1} 小节第 {selectedRange.end.beatIndex + 1} 拍）
          </span>
          <span className="mx-1 h-3.5 w-px bg-[var(--accent-secondary-border)]" />
          <button
            type="button"
            onClick={() => {
              copySelection()
              onReturnFocus?.()
            }}
            title="复制选中拍 (Cmd+C)"
            className="flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent-secondary-border)]"
          >
            <Copy className="h-3 w-3" />
            <span>复制 ⌘C</span>
          </button>
          <button
            type="button"
            onClick={() => {
              cutSelection()
              onReturnFocus?.()
            }}
            title="剪切选中拍 (Cmd+X)"
            className="flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent-secondary-border)]"
          >
            <Scissors className="h-3 w-3" />
            <span>剪切 ⌘X</span>
          </button>
          <button
            type="button"
            disabled={clipboardBeats.length === 0}
            onClick={() => {
              pasteClipboard()
              onReturnFocus?.()
            }}
            title="用剪贴板内容替换当前选区 (Cmd+V)"
            className="flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent-secondary-border)] disabled:opacity-40"
          >
            <ClipboardPaste className="h-3 w-3" />
            <span>
              粘贴替换{clipboardBeats.length > 0 ? ` (${clipboardBeats.length})` : ''} ⌘V
            </span>
          </button>
          <button
            type="button"
            disabled={!hasSelectedNotes}
            onClick={() => {
              applyLickEdit((cur) =>
                deleteSelectedBeats(cur, beatSelection, 'clear-notes', safeCursor.string)
              )
              onReturnFocus?.()
            }}
            title="清空选中拍音符但保留时值与小节结构 (Backspace)"
            className="flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <Eraser className="h-3 w-3" />
            <span>清空音符</span>
          </button>
          <button
            type="button"
            onClick={() => {
              applyLickEdit((cur) =>
                deleteSelectedBeats(cur, beatSelection, 'remove-beats', safeCursor.string)
              )
              onReturnFocus?.()
            }}
            title="从乐句中彻底移除选中拍位（自动合并/清理空小节）"
            className="flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-[var(--status-error-text)] hover:bg-[var(--status-error-bg)]"
          >
            <Trash2 className="h-3 w-3" />
            <span>移除拍位</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateCellPrompt()}
            title="将所选拍位标记为一个彩色 Cell 单元 (G)"
            className="flex items-center gap-1 rounded border border-[var(--accent-secondary-border)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-secondary)] hover:bg-[var(--accent-secondary-soft)]"
          >
            <Tag className="h-3 w-3" />
            <span>+ 标记 Cell (G)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              clearBeatSelection()
              onReturnFocus?.()
            }}
            title="取消多选 (Esc)"
            className="ml-auto flex items-center gap-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3 w-3" />
            <span>取消 Esc</span>
          </button>
        </div>
      )}

      {/* Inline Cell Editor Bar */}
      {cellPrompt && cellDisplayRange && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--accent-secondary-border)] bg-[var(--accent-secondary-soft)] px-3 py-1.5 text-xs">
          <span className="font-medium text-[var(--accent-secondary)]">
            {cellPrompt.mode === 'create' ? '新建 Cell' : '编辑 Cell'}（第{' '}
            {cellDisplayRange.start.measure + 1} 小节第 {cellDisplayRange.start.beat + 1} 拍 → 第{' '}
            {cellDisplayRange.end.measure + 1} 小节第 {cellDisplayRange.end.beat + 1} 拍）：
          </span>
          <input
            ref={cellInputRef}
            type="text"
            value={cellLabelDraft}
            onChange={(e) => setCellLabelDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commitCell()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                closeCellPrompt()
                requestAnimationFrame(() => onReturnFocus?.())
              }
            }}
            placeholder="例如 Dm7 上行 / V7 alt / 解决"
            className="w-40 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-secondary)]"
          />

          <input
            type="text"
            value={cellKeyDraft}
            onChange={(e) => setCellKeyDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commitCell()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                closeCellPrompt()
                requestAnimationFrame(() => onReturnFocus?.())
              }
            }}
            placeholder="调性 (可选，如 Eb minor)"
            className="w-36 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-secondary)]"
          />

          <div className="flex items-center gap-1">
            {CELL_LABEL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setCellLabelDraft(preset)}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 border-l border-[var(--border-subtle)] pl-2">
            {CELL_COLORS.map((colorId) => {
              const palette = CELL_COLOR_PALETTE[colorId]
              const selected = cellColorDraft === colorId
              return (
                <button
                  key={colorId}
                  type="button"
                  title={palette.name}
                  onClick={() => setCellColorDraft(colorId)}
                  className={`h-4 w-4 rounded-full transition-transform ${
                    selected
                      ? 'scale-110 ring-2 ring-[var(--text-primary)] ring-offset-1 ring-offset-[var(--bg-surface)]'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: palette.stroke }}
                />
              )
            })}
          </div>

          <button
            type="button"
            onClick={commitCell}
            className="rounded bg-[var(--accent-secondary)] px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90"
          >
            确定
          </button>

          {cellPrompt.mode === 'edit' && hasSelection && selectedRange && (
            <button
              type="button"
              onClick={() => {
                applyLickEdit((cur) => ({
                  lick: updateLickCell(cur, cellPrompt.cellId, {
                    label: cellLabelDraft.trim() || 'Cell',
                    key: cellKeyDraft.trim() || undefined,
                    color: cellColorDraft,
                    start: {
                      measure: selectedRange.start.measureIndex,
                      beat: selectedRange.start.beatIndex
                    },
                    end: {
                      measure: selectedRange.end.measureIndex,
                      beat: selectedRange.end.beatIndex
                    }
                  }),
                  selection: null
                }))
                closeCellPrompt()
                requestAnimationFrame(() => onReturnFocus?.())
              }}
              className="rounded border border-[var(--accent-secondary-border)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--accent-secondary)] hover:opacity-90"
            >
              更新为当前选区
            </button>
          )}

          {cellPrompt.mode === 'edit' && (
            <button
              type="button"
              onClick={() => {
                applyLickEdit((cur) => deleteLickCell(cur, cellPrompt.cellId))
                closeCellPrompt()
                requestAnimationFrame(() => onReturnFocus?.())
              }}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--status-error-text)] hover:bg-[var(--status-error-bg)]"
            >
              删除 Cell
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              closeCellPrompt()
              requestAnimationFrame(() => onReturnFocus?.())
            }}
            className="ml-auto text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            Esc 取消
          </button>
        </div>
      )}

      {/* Inline Chord Input Bar */}
      {chordPromptOpen && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] px-3 py-1.5 text-xs">
          <span className="font-medium text-[var(--accent-primary)]">
            第 {safeCursor.measureIndex + 1} 小节 · 第 {safeCursor.beatIndex + 1} 拍起和弦：
          </span>
          <input
            ref={chordInputRef}
            type="text"
            value={chordDraft}
            onChange={(e) => setChordDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commitChord(chordDraft)
              } else if (e.key === 'Escape') {
                e.preventDefault()
                setChordPromptOpen(false)
                requestAnimationFrame(() => onReturnFocus?.())
              }
            }}
            placeholder="输入如 Am7、G7b9、Cmaj7（留空回车清除）"
            className="w-56 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
          />
          {parsedChordInfo && (
            <span
              className={`font-mono-fret text-[11px] ${
                parsedChordInfo.valid
                  ? 'text-[var(--accent-secondary)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              {parsedChordInfo.valid
                ? `组成音: ${parsedChordInfo.notes.join(' · ')}`
                : '未识别为标准和弦代号（仍可作为文本标注）'}
            </span>
          )}
          <button
            type="button"
            onClick={() => commitChord(chordDraft)}
            className="rounded bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90"
          >
            确定
          </button>
          {activeBeat?.chord && (
            <button
              type="button"
              onClick={() => commitChord(undefined)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--status-error-text)]"
            >
              清除和弦
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setChordPromptOpen(false)
              requestAnimationFrame(() => onReturnFocus?.())
            }}
            className="ml-auto text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            Esc 取消
          </button>
        </div>
      )}
    </div>
  )
}
