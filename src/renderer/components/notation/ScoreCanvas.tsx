import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent
} from 'react'
import {
  expandActiveChords,
  parseKeySignature,
  resolveMeasureStaffNotes,
  resolveNoteDisplay,
  type IntervalCategory,
  type ResolvedStaffNote
} from '@core/music'
import {
  CELL_COLOR_PALETTE,
  assignCellLanes,
  batchChangeDuration,
  batchShiftString,
  batchToggleBeatFlag,
  batchToggleTech,
  beamCountForDuration,
  beatQuarterLength,
  changeBeatDuration,
  clampCursor,
  computeBeamGroups,
  computeTripletSpans,
  cycleNoteAccidental,
  deleteNoteOrBeat,
  deleteSelectedBeats,
  formatBeatDurationLabel,
  getMeasureBeatStatus,
  insertBeatAfter,
  isBeatInCell,
  isBeatInSelection,
  moveCursorHorizontal,
  normalizeBeatSelection,
  pickPlaybackCellForBeat,
  resolveBeatKey,
  setNoteFret,
  shiftCursorNoteString,
  stepBeatAddress,
  toggleBeatFlag,
  toggleNoteTech,
  toggleNoteTie,
  type BeatAddress,
  type EditorCursor,
  type MeasureBeatStatus
} from '@core/notation'
import type {
  Beat,
  Lick,
  Measure,
  NoteDuration,
  NoteTech
} from '@core/schema'
import type { EffectiveLickSettings } from '@core/schema'
import {
  useLibraryStore,
  type ScoreView
} from '@renderer/store/useLibraryStore'
import { usePlaybackStore } from '@renderer/store/usePlaybackStore'

export interface ScoreCanvasHandle {
  focus: () => void
}

interface ScoreCanvasProps {
  lick: Lick
  effective: EffectiveLickSettings
}

interface PlacedBeat {
  beatIndex: number
  beat: Beat
  x: number
  width: number
  activeChord?: string
  staffNotes: ResolvedStaffNote[]
}

interface PlacedMeasure {
  measureIndex: number
  measure: Measure
  x: number
  width: number
  showTimeSignature: boolean
  timeSignatureLabel: string
  beatStatus: MeasureBeatStatus
  beats: PlacedBeat[]
}

interface SystemRow {
  rowIndex: number
  measures: PlacedMeasure[]
  contentWidth: number
  clefWidth: number
  keySigWidth: number
  keyAlteration: number
}

interface HoveredBeatInfo {
  measureIndex: number
  beatIndex: number
  beat: Beat
  activeChord?: string
}

const DEFAULT_SYSTEM_WIDTH = 920
const LEFT_PAD = 14
const RIGHT_PAD = 16
const TS_WIDTH = 26
const MEASURE_LEFT_PAD = 16
const MEASURE_RIGHT_PAD = 14

const STAFF_STEP_PX = 4.5 // 9px per staff space -> 36px total 5-line height
const TAB_STRING_GAP = 16

const BASE_BEAT_WIDTHS: Record<NoteDuration, number> = {
  '1': 108,
  '2': 82,
  '4': 60,
  '8': 46,
  '16': 38,
  '32': 32
}

const TECH_LABELS: Record<NoteTech, string> = {
  'hammer-on': 'H',
  'pull-off': 'P',
  'slide-up': '/',
  'slide-down': '\\',
  'bend-half': '½↑',
  'bend-full': 'full↑',
  vibrato: '~',
  mute: 'x',
  'palm-mute': 'P.M.'
}

const SHARP_STEPS = [8, 5, 9, 6, 3, 7, 4] // F5, C5, G5, D5, A4, E5, B4
const FLAT_STEPS = [4, 7, 3, 6, 2, 5, 1] // B4, E5, A4, D5, G4, C5, F4

function getBeatBaseWidth(beat: Beat): number {
  let w = BASE_BEAT_WIDTHS[beat.duration]
  if (beat.dotted) w += 8
  if (beat.triplet) w = Math.max(32, Math.round(w * 0.85))
  return w
}

function layoutSystems(
  lick: Lick,
  effective: EffectiveLickSettings,
  scoreView: ScoreView,
  systemWidth = DEFAULT_SYSTEM_WIDTH
): SystemRow[] {
  const measures = lick.measures
  if (measures.length === 0) return []

  const showStaff = scoreView === 'staff' || scoreView === 'both'
  const keyInfo = parseKeySignature(effective.key)
  const accCount = Math.abs(keyInfo.alteration)
  const clefWidth = showStaff ? 38 : 34
  const keySigWidth = showStaff && accCount > 0 ? accCount * 8 + 8 : 0

  const expandedChords = expandActiveChords(measures)
  let prevTs = effective.timeSignature

  interface RawMeasure {
    measureIndex: number
    measure: Measure
    showTimeSignature: boolean
    timeSignatureLabel: string
    beatStatus: MeasureBeatStatus
    beatWidths: number[]
    beatChords: Array<string | undefined>
    staffNotesByBeat: ResolvedStaffNote[][]
    minWidth: number
  }

  const rawMeasures: RawMeasure[] = measures.map((measure, mIdx) => {
    const curTs = measure.timeSignature ?? prevTs
    const showTimeSignature =
      mIdx === 0 || (measure.timeSignature !== undefined && measure.timeSignature !== prevTs)
    prevTs = curTs

    const beatChords = expandedChords[mIdx] ?? []
    const beatWidths: number[] =
      measure.beats.length === 0 ? [64] : measure.beats.map((b) => getBeatBaseWidth(b))

    const staffNotesByBeat = showStaff
      ? resolveMeasureStaffNotes(measure, effective.tuning, effective.capo, effective.key)
      : measure.beats.map(() => [])

    const beatsTotal = beatWidths.reduce((acc, w) => acc + w, 0)
    const tsExtra = showTimeSignature ? TS_WIDTH : 0
    const minWidth = tsExtra + MEASURE_LEFT_PAD + beatsTotal + MEASURE_RIGHT_PAD

    return {
      measureIndex: mIdx,
      measure,
      showTimeSignature,
      timeSignatureLabel: curTs,
      beatStatus: getMeasureBeatStatus(measure, curTs),
      beatWidths,
      beatChords,
      staffNotesByBeat,
      minWidth
    }
  })

  const usableWidth = Math.max(
    180,
    systemWidth - LEFT_PAD - RIGHT_PAD - clefWidth - keySigWidth
  )
  const groupedRows: RawMeasure[][] = []
  let currentRow: RawMeasure[] = []
  let currentRowWidth = 0

  for (const rm of rawMeasures) {
    if (currentRow.length > 0 && currentRowWidth + rm.minWidth > usableWidth) {
      groupedRows.push(currentRow)
      currentRow = [rm]
      currentRowWidth = rm.minWidth
    } else {
      currentRow.push(rm)
      currentRowWidth += rm.minWidth
    }
  }
  if (currentRow.length > 0) {
    groupedRows.push(currentRow)
  }

  return groupedRows.map((rowMeasures, rowIdx) => {
    const sumMin = rowMeasures.reduce((acc, m) => acc + m.minWidth, 0)
    const isLastRow = rowIdx === groupedRows.length - 1
    const shouldStretch =
      (!isLastRow && sumMin < usableWidth) ||
      (isLastRow && rowMeasures.length > 1 && sumMin > usableWidth * 0.72)

    const scale = shouldStretch ? Math.min(1.45, usableWidth / Math.max(1, sumMin)) : 1

    let cursorX = LEFT_PAD + clefWidth + keySigWidth
    const placedMeasures: PlacedMeasure[] = rowMeasures.map((rm) => {
      const tsSpace = rm.showTimeSignature ? TS_WIDTH : 0
      const measureStart = cursorX
      const scaledWidth = rm.minWidth * scale
      const beatsArea = scaledWidth - tsSpace - MEASURE_LEFT_PAD - MEASURE_RIGHT_PAD
      const rawBeatsSum = rm.beatWidths.reduce((a, b) => a + b, 0)

      let beatCursor = measureStart + tsSpace + MEASURE_LEFT_PAD
      const placedBeats: PlacedBeat[] = rm.measure.beats.map((beat, bIdx) => {
        const bw = (rm.beatWidths[bIdx] / Math.max(1, rawBeatsSum)) * beatsArea
        const cx = beatCursor + bw / 2
        beatCursor += bw
        return {
          beatIndex: bIdx,
          beat,
          x: cx,
          width: bw,
          activeChord: rm.beatChords[bIdx],
          staffNotes: rm.staffNotesByBeat[bIdx] ?? []
        }
      })

      cursorX += scaledWidth
      return {
        measureIndex: rm.measureIndex,
        measure: rm.measure,
        x: measureStart,
        width: scaledWidth,
        showTimeSignature: rm.showTimeSignature,
        timeSignatureLabel: rm.timeSignatureLabel,
        beatStatus: rm.beatStatus,
        beats: placedBeats
      }
    })

    return {
      rowIndex: rowIdx,
      measures: placedMeasures,
      contentWidth: cursorX,
      clefWidth,
      keySigWidth,
      keyAlteration: keyInfo.alteration
    }
  })
}

function RestGlyph({
  x,
  centerY,
  wholeHangY,
  halfSitY,
  duration,
  dotted
}: {
  x: number
  centerY: number
  wholeHangY: number
  halfSitY: number
  duration: NoteDuration
  dotted?: boolean
}) {
  return (
    <g>
      <rect
        x={x - 9}
        y={centerY - 14}
        width={18}
        height={28}
        rx={3}
        fill="var(--score-paper)"
      />

      {duration === '1' && (
        <g>
          <line
            x1={x - 9}
            y1={wholeHangY}
            x2={x + 9}
            y2={wholeHangY}
            stroke="var(--score-barline)"
            strokeWidth={1.2}
          />
          <rect x={x - 6} y={wholeHangY} width={12} height={6} fill="var(--score-rest)" rx={1} />
        </g>
      )}

      {duration === '2' && (
        <g>
          <line
            x1={x - 9}
            y1={halfSitY}
            x2={x + 9}
            y2={halfSitY}
            stroke="var(--score-barline)"
            strokeWidth={1.2}
          />
          <rect
            x={x - 6}
            y={halfSitY - 6}
            width={12}
            height={6}
            fill="var(--score-rest)"
            rx={1}
          />
        </g>
      )}

      {duration === '4' && (
        <path
          d={`M ${x - 2.5} ${centerY - 11} L ${x + 3.5} ${centerY - 5} L ${x - 3} ${centerY + 1} L ${x + 3} ${centerY + 7} Q ${x - 2} ${centerY + 10} ${x + 1} ${centerY + 13}`}
          fill="none"
          stroke="var(--score-rest)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {(duration === '8' || duration === '16' || duration === '32') && (
        <g>
          <line
            x1={x + 4}
            y1={centerY - 9}
            x2={x - 3}
            y2={centerY + 10}
            stroke="var(--score-rest)"
            strokeWidth={1.6}
            strokeLinecap="round"
          />
          <circle cx={x - 3} cy={centerY - 6} r={2.3} fill="var(--score-rest)" />
          <path
            d={`M ${x - 2} ${centerY - 5} Q ${x + 2} ${centerY - 3} ${x + 3.5} ${centerY - 8}`}
            fill="none"
            stroke="var(--score-rest)"
            strokeWidth={1.4}
          />
          {(duration === '16' || duration === '32') && (
            <>
              <circle cx={x - 4.5} cy={centerY + 1} r={2.3} fill="var(--score-rest)" />
              <path
                d={`M ${x - 3.5} ${centerY + 2} Q ${x + 0.5} ${centerY + 4} ${x + 1.5} ${centerY - 1}`}
                fill="none"
                stroke="var(--score-rest)"
                strokeWidth={1.4}
              />
            </>
          )}
          {duration === '32' && (
            <>
              <circle cx={x - 6} cy={centerY + 8} r={2.3} fill="var(--score-rest)" />
              <path
                d={`M ${x - 5} ${centerY + 9} Q ${x - 1} ${centerY + 11} ${x} ${centerY + 6}`}
                fill="none"
                stroke="var(--score-rest)"
                strokeWidth={1.4}
              />
            </>
          )}
        </g>
      )}

      {dotted && <circle cx={x + 11} cy={centerY + 2} r={2} fill="var(--score-rest)" />}
    </g>
  )
}

function TrebleClef8vb({ x, staffBottomY }: { x: number; staffBottomY: number }) {
  // G4 线位置 = staffBottomY - 2 * STAFF_STEP_PX (9px above bottom line)
  const g4Y = staffBottomY - 9
  return (
    <g>
      <path
        d={`
          M ${x + 2} ${g4Y + 16}
          C ${x - 6} ${g4Y + 18}, ${x - 9} ${g4Y + 11}, ${x - 5} ${g4Y + 9}
          C ${x - 2} ${g4Y + 8}, ${x - 2} ${g4Y + 13}, ${x - 4} ${g4Y + 13}
          M ${x + 2} ${g4Y + 16}
          L ${x + 3} ${g4Y - 25}
          C ${x + 3} ${g4Y - 30}, ${x + 8} ${g4Y - 29}, ${x + 8} ${g4Y - 22}
          C ${x + 8} ${g4Y - 14}, ${x - 6} ${g4Y - 9}, ${x - 7} ${g4Y - 1}
          C ${x - 8} ${g4Y + 7}, ${x + 8} ${g4Y + 8}, ${x + 9} ${g4Y + 1}
          C ${x + 9} ${g4Y - 5}, ${x + 1} ${g4Y - 6}, ${x - 1} ${g4Y - 1}
          C ${x - 2} ${g4Y + 2}, ${x + 1} ${g4Y + 5}, ${x + 4} ${g4Y + 4}
        `}
        fill="none"
        stroke="var(--score-stem)"
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text
        x={x + 1}
        y={staffBottomY + 15}
        textAnchor="middle"
        fill="var(--score-barline)"
        fontSize={9.5}
        fontWeight={700}
        className="font-mono-fret"
      >
        8
      </text>
    </g>
  )
}

function formatTechText(techs?: NoteTech[]): string | null {
  if (!techs || techs.length === 0) return null
  return techs.map((t) => TECH_LABELS[t]).join(' ')
}

function categoryToCssColor(category: IntervalCategory): string {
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

function renderBeamsForGroup(
  beatXs: number[],
  beamCounts: number[],
  group: { startIndex: number; endIndex: number; maxBeams: number },
  baseBeamY: number,
  stepDir: -1 | 1, // -1 moves upward (TAB bottom beams stack up), +1 moves inward
  strokeColor: string
) {
  const lines: Array<{ level: number; x1: number; x2: number }> = []
  for (let level = 1; level <= group.maxBeams; level++) {
    if (level === 1) {
      lines.push({
        level: 1,
        x1: beatXs[group.startIndex],
        x2: beatXs[group.endIndex]
      })
      continue
    }

    let runStart = -1
    for (let i = group.startIndex; i <= group.endIndex + 1; i++) {
      const qualifies = i <= group.endIndex && beamCounts[i] >= level
      if (qualifies && runStart === -1) {
        runStart = i
      } else if (!qualifies && runStart !== -1) {
        const runEnd = i - 1
        if (runEnd > runStart) {
          lines.push({ level, x1: beatXs[runStart], x2: beatXs[runEnd] })
        } else {
          const bx = beatXs[runStart]
          const pointRight = runStart === group.startIndex
          lines.push({
            level,
            x1: pointRight ? bx : bx - 9,
            x2: pointRight ? bx + 9 : bx
          })
        }
        runStart = -1
      }
    }
  }

  return lines.map((line, idx) => {
    const ly = baseBeamY + stepDir * (line.level - 1) * 4.5
    return (
      <line
        key={idx}
        x1={line.x1}
        y1={ly}
        x2={line.x2}
        y2={ly}
        stroke={strokeColor}
        strokeWidth={2.5}
        strokeLinecap="butt"
      />
    )
  })
}

export const ScoreCanvas = forwardRef<ScoreCanvasHandle, ScoreCanvasProps>(
  function ScoreCanvas({ lick, effective }, ref) {
    const {
      mode,
      scoreView,
      scoreDisplayMode,
      scoreZoom,
      scoreAutoWrap,
      cursor,
      beatSelection,
      chordPromptOpen,
      cellPrompt,
      colorCoding,
      showOctaves,
      selectedPreviewNote,
      previewRange,
      activePreviewCellId,
      setCursor,
      setBeatSelection,
      clearBeatSelection,
      setChordPromptOpen,
      openCreateCellPrompt,
      openEditCellPrompt,
      setSelectedPreviewNote,
      selectPreviewMeasure,
      selectPreviewCell,
      applyLickEdit
    } = useLibraryStore()

    const { isPlaying, activePlayBeat, previewNote } = usePlaybackStore()

    const containerRef = useRef<HTMLDivElement>(null)
    const digitBufferRef = useRef<{
      digit: number
      time: number
      cursorKey: string
    } | null>(null)
    const dragAnchorRef = useRef<BeatAddress | null>(null)
    const isDraggingRef = useRef(false)
    const [hovered, setHovered] = useState<HoveredBeatInfo | null>(null)
    const [hoveredCellId, setHoveredCellId] = useState<string | null>(null)
    const [containerWidth, setContainerWidth] = useState(DEFAULT_SYSTEM_WIDTH)

    useEffect(() => {
      const handleWindowMouseUp = (): void => {
        isDraggingRef.current = false
        dragAnchorRef.current = null
      }
      window.addEventListener('mouseup', handleWindowMouseUp)
      return () => window.removeEventListener('mouseup', handleWindowMouseUp)
    }, [])

    useEffect(() => {
      const el = containerRef.current
      if (!el) return
      const updateWidth = (): void => {
        const w = Math.max(320, el.clientWidth - 24)
        setContainerWidth((prev) => (prev === w ? prev : w))
      }
      updateWidth()
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(updateWidth)
        ro.observe(el)
        return () => ro.disconnect()
      }
      window.addEventListener('resize', updateWidth)
      return () => window.removeEventListener('resize', updateWidth)
    }, [])

    useImperativeHandle(ref, () => ({
      focus: () => containerRef.current?.focus()
    }))

    const safeCursor = clampCursor(lick, cursor)
    const selectedRange = useMemo(
      () =>
        mode === 'edit' && beatSelection ? normalizeBeatSelection(lick, beatSelection) : null,
      [mode, beatSelection, lick]
    )
    const cellLanes = useMemo(() => assignCellLanes(lick.cells ?? []), [lick.cells])
    const playbackCell = useMemo(() => {
      if (!isPlaying || !activePlayBeat) return null
      return pickPlaybackCellForBeat(lick, activePlayBeat.measureIndex, activePlayBeat.beatIndex)
    }, [isPlaying, activePlayBeat, lick])
    const activePreviewCell = useMemo(
      () =>
        mode === 'preview' && activePreviewCellId
          ? (lick.cells?.find((c) => c.id === activePreviewCellId) ?? null)
          : null,
      [mode, activePreviewCellId, lick.cells]
    )
    const highlightedCell = playbackCell ?? activePreviewCell
    const showStaff = scoreView === 'staff' || scoreView === 'both'
    const showTab = scoreView === 'tablature' || scoreView === 'both'

    const STAFF_E4_Y = 104
    const STAFF_TOP_LINE_Y = STAFF_E4_Y - 8 * STAFF_STEP_PX // 68
    const TAB_TOP = showStaff ? 178 : 54
    const TAB_BOTTOM = TAB_TOP + 5 * TAB_STRING_GAP
    const TAB_CENTER_Y = (TAB_TOP + TAB_BOTTOM) / 2
    const TAB_STEM_TOP_FULL = TAB_BOTTOM + 9
    const TAB_STEM_TOP_HALF = TAB_BOTTOM + 20
    const TAB_STEM_BOTTOM = TAB_BOTTOM + 34
    const TAB_TRIPLET_Y = TAB_STEM_BOTTOM + 14
    const BASE_SYSTEM_HEIGHT = showTab
      ? TAB_TRIPLET_Y + 14
      : STAFF_E4_Y + 68
    const CELL_LANE_HEIGHT = 24
    const CELL_TRACK_TOP = BASE_SYSTEM_HEIGHT + 4

    const effectiveSystemWidth = scoreAutoWrap
      ? Math.max(320, Math.round(containerWidth / scoreZoom))
      : DEFAULT_SYSTEM_WIDTH

    const rows = useMemo(
      () => layoutSystems(lick, effective, scoreView, effectiveSystemWidth),
      [lick, effective, scoreView, effectiveSystemWidth]
    )

    const handleBeatMouseDown = (
      measureIndex: number,
      beatIndex: number,
      stringNum: number,
      shiftKey: boolean
    ): void => {
      digitBufferRef.current = null
      containerRef.current?.focus()
      const targetAddr: BeatAddress = { measureIndex, beatIndex }

      if (shiftKey) {
        const anchor: BeatAddress = beatSelection
          ? beatSelection.anchor
          : { measureIndex: safeCursor.measureIndex, beatIndex: safeCursor.beatIndex }
        setBeatSelection({ anchor, focus: targetAddr })
        setCursor({ measureIndex, beatIndex, string: stringNum })
        return
      }

      clearBeatSelection()
      setCursor({ measureIndex, beatIndex, string: stringNum })
      dragAnchorRef.current = targetAddr
      isDraggingRef.current = true
    }

    const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
      if (mode !== 'edit' || chordPromptOpen || cellPrompt !== null) return
      if (e.metaKey || e.ctrlKey) return

      const key = e.key
      const cursorKey = `${safeCursor.measureIndex}:${safeCursor.beatIndex}:${safeCursor.string}`

      if (key === 'Escape' && beatSelection) {
        e.preventDefault()
        clearBeatSelection()
        return
      }

      // 0-9: 输入品位（350ms 内连按两位可组成 10-24 品）
      if (/^[0-9]$/.test(key) && !e.altKey) {
        e.preventDefault()
        if (beatSelection) clearBeatSelection()
        const d = Number(key)
        const now = Date.now()
        const prev = digitBufferRef.current
        let nextFret = d

        if (
          prev &&
          prev.cursorKey === cursorKey &&
          now - prev.time < 350 &&
          prev.digit > 0 &&
          prev.digit * 10 + d <= 24
        ) {
          nextFret = prev.digit * 10 + d
          digitBufferRef.current = null
        } else {
          digitBufferRef.current = { digit: d, time: now, cursorKey }
        }

        applyLickEdit((cur) => setNoteFret(cur, safeCursor, nextFret))
        return
      }

      if (key === 'ArrowLeft') {
        e.preventDefault()
        digitBufferRef.current = null
        if (e.shiftKey) {
          const anchor: BeatAddress = beatSelection
            ? beatSelection.anchor
            : { measureIndex: safeCursor.measureIndex, beatIndex: safeCursor.beatIndex }
          const currentFocus: BeatAddress = beatSelection ? beatSelection.focus : anchor
          const nextFocus = stepBeatAddress(lick, currentFocus, -1)
          setBeatSelection({ anchor, focus: nextFocus })
          setCursor({
            measureIndex: nextFocus.measureIndex,
            beatIndex: nextFocus.beatIndex,
            string: safeCursor.string
          })
        } else {
          clearBeatSelection()
          const res = moveCursorHorizontal(lick, safeCursor, -1)
          setCursor(res.cursor)
        }
        return
      }

      if (key === 'ArrowRight') {
        e.preventDefault()
        digitBufferRef.current = null
        if (e.shiftKey) {
          const anchor: BeatAddress = beatSelection
            ? beatSelection.anchor
            : { measureIndex: safeCursor.measureIndex, beatIndex: safeCursor.beatIndex }
          const currentFocus: BeatAddress = beatSelection ? beatSelection.focus : anchor
          const nextFocus = stepBeatAddress(lick, currentFocus, 1)
          setBeatSelection({ anchor, focus: nextFocus })
          setCursor({
            measureIndex: nextFocus.measureIndex,
            beatIndex: nextFocus.beatIndex,
            string: safeCursor.string
          })
          return
        }
        clearBeatSelection()
        const res = moveCursorHorizontal(lick, safeCursor, 1, {
          autoAppend: true,
          effectiveTimeSignature: effective.timeSignature
        })
        if (res.lick !== lick) {
          applyLickEdit((cur) =>
            moveCursorHorizontal(cur, safeCursor, 1, {
              autoAppend: true,
              effectiveTimeSignature: effective.timeSignature
            })
          )
        } else {
          setCursor(res.cursor)
        }
        return
      }

      if (key === 'ArrowUp') {
        e.preventDefault()
        digitBufferRef.current = null
        if (e.altKey) {
          if (beatSelection) {
            applyLickEdit((cur) =>
              batchShiftString(cur, beatSelection, 'up', effective.tuning, effective.capo)
            )
          } else {
            applyLickEdit((cur) =>
              shiftCursorNoteString(cur, safeCursor, 'up', effective.tuning, effective.capo)
            )
          }
        } else {
          clearBeatSelection()
          setCursor({ ...safeCursor, string: Math.max(1, safeCursor.string - 1) })
        }
        return
      }

      if (key === 'ArrowDown') {
        e.preventDefault()
        digitBufferRef.current = null
        if (e.altKey) {
          if (beatSelection) {
            applyLickEdit((cur) =>
              batchShiftString(cur, beatSelection, 'down', effective.tuning, effective.capo)
            )
          } else {
            applyLickEdit((cur) =>
              shiftCursorNoteString(cur, safeCursor, 'down', effective.tuning, effective.capo)
            )
          }
        } else {
          clearBeatSelection()
          setCursor({ ...safeCursor, string: Math.min(6, safeCursor.string + 1) })
        }
        return
      }

      if (key === 'Backspace' || key === 'Delete') {
        e.preventDefault()
        digitBufferRef.current = null
        if (beatSelection) {
          applyLickEdit((cur) =>
            deleteSelectedBeats(cur, beatSelection, 'smart', safeCursor.string)
          )
        } else {
          applyLickEdit((cur) => deleteNoteOrBeat(cur, safeCursor))
        }
        return
      }

      if (key === 'Enter') {
        e.preventDefault()
        digitBufferRef.current = null
        clearBeatSelection()
        applyLickEdit((cur) => insertBeatAfter(cur, safeCursor))
        return
      }

      if (key === '+' || key === '=') {
        e.preventDefault()
        if (beatSelection) {
          applyLickEdit((cur) => batchChangeDuration(cur, beatSelection, 'longer'))
        } else {
          applyLickEdit((cur) => changeBeatDuration(cur, safeCursor, 'longer'))
        }
        return
      }

      if (key === '-' || key === '_') {
        e.preventDefault()
        if (beatSelection) {
          applyLickEdit((cur) => batchChangeDuration(cur, beatSelection, 'shorter'))
        } else {
          applyLickEdit((cur) => changeBeatDuration(cur, safeCursor, 'shorter'))
        }
        return
      }

      if (key === '.') {
        e.preventDefault()
        if (beatSelection) {
          applyLickEdit((cur) => batchToggleBeatFlag(cur, beatSelection, 'dotted'))
        } else {
          applyLickEdit((cur) => toggleBeatFlag(cur, safeCursor, 'dotted'))
        }
        return
      }

      const lower = key.toLowerCase()
      const applyTech = (tech: NoteTech): void => {
        if (beatSelection) {
          applyLickEdit((cur) => batchToggleTech(cur, beatSelection, tech))
        } else {
          applyLickEdit((cur) => toggleNoteTech(cur, safeCursor, tech))
        }
      }

      if (lower === 't') {
        e.preventDefault()
        if (beatSelection) {
          applyLickEdit((cur) => batchToggleBeatFlag(cur, beatSelection, 'triplet'))
        } else {
          applyLickEdit((cur) => toggleBeatFlag(cur, safeCursor, 'triplet'))
        }
      } else if (lower === 'r') {
        e.preventDefault()
        if (beatSelection) {
          applyLickEdit((cur) => batchToggleBeatFlag(cur, beatSelection, 'rest'))
        } else {
          applyLickEdit((cur) => toggleBeatFlag(cur, safeCursor, 'rest'))
        }
      } else if (lower === 'l') {
        e.preventDefault()
        clearBeatSelection()
        applyLickEdit((cur) => toggleNoteTie(cur, safeCursor))
      } else if (lower === 'a') {
        e.preventDefault()
        clearBeatSelection()
        applyLickEdit((cur) => cycleNoteAccidental(cur, safeCursor))
      } else if (lower === 'c') {
        e.preventDefault()
        clearBeatSelection()
        setChordPromptOpen(true)
      } else if (lower === 'g') {
        e.preventDefault()
        openCreateCellPrompt()
      } else if (lower === 'h') {
        e.preventDefault()
        applyTech('hammer-on')
      } else if (lower === 'p') {
        e.preventDefault()
        applyTech('pull-off')
      } else if (key === '/') {
        e.preventDefault()
        applyTech('slide-up')
      } else if (key === '\\') {
        e.preventDefault()
        applyTech('slide-down')
      } else if (lower === 'b') {
        e.preventDefault()
        applyTech(e.shiftKey ? 'bend-half' : 'bend-full')
      } else if (lower === 'v') {
        e.preventDefault()
        applyTech('vibrato')
      } else if (lower === 'x') {
        e.preventDefault()
        applyTech('mute')
      } else if (lower === 'm') {
        e.preventDefault()
        applyTech('palm-mute')
      }
    }

    if (rows.length === 0) {
      return (
        <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--score-paper)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
          当前乐句暂无小节数据
        </div>
      )
    }

    return (
      <div className="space-y-2">
        <div
          ref={containerRef}
          tabIndex={0}
          onKeyDown={handleKeyDown}
          onClick={() => containerRef.current?.focus()}
          className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--score-paper)] p-3 outline-none focus:ring-1 focus:ring-[var(--accent-primary-border)]"
        >
          <div
            className="space-y-5"
            style={
              scoreAutoWrap
                ? undefined
                : {
                    width: `${Math.round(scoreZoom * 100)}%`,
                    minWidth: `${Math.round(740 * scoreZoom)}px`
                  }
            }
          >
            {rows.map((row) => {
              const totalMeasureCount = lick.measures.length
              const lastMeasureInRow = row.measures[row.measures.length - 1]
              const endX = Math.max(row.contentWidth, LEFT_PAD + row.clefWidth + 120)

              const keySteps =
                row.keyAlteration > 0 ? SHARP_STEPS : row.keyAlteration < 0 ? FLAT_STEPS : []
              const keyGlyph = row.keyAlteration > 0 ? '♯' : '♭'
              const keyCount = Math.min(Math.abs(row.keyAlteration), 7)

              const rowBeats = row.measures.flatMap((pm) =>
                pm.beats.map((pb) => ({
                  measureIndex: pm.measureIndex,
                  beatIndex: pb.beatIndex,
                  x: pb.x,
                  width: pb.width
                }))
              )
              const rowSegments = (lick.cells ?? []).flatMap((cell) => {
                const matched = rowBeats.filter((b) =>
                  isBeatInCell(cell, b.measureIndex, b.beatIndex)
                )
                if (matched.length === 0) return []
                const first = matched[0]
                const last = matched[matched.length - 1]
                const startsInRow =
                  first.measureIndex === cell.start.measure &&
                  first.beatIndex === cell.start.beat
                const endsInRow =
                  last.measureIndex === cell.end.measure &&
                  last.beatIndex === cell.end.beat
                const rawX1 = startsInRow
                  ? first.x - Math.min(first.width * 0.42, 18)
                  : LEFT_PAD + row.clefWidth + row.keySigWidth + 4
                const rawX2 = endsInRow
                  ? last.x + Math.min(last.width * 0.42, 18)
                  : endX
                return [
                  {
                    cell,
                    lane: cellLanes.get(cell.id) ?? 0,
                    x1: rawX1,
                    x2: Math.max(rawX1 + 12, rawX2),
                    startsInRow,
                    endsInRow
                  }
                ]
              })
              const rowLaneCount =
                rowSegments.length > 0
                  ? Math.max(...rowSegments.map((s) => s.lane)) + 1
                  : 0
              const rowHeight =
                BASE_SYSTEM_HEIGHT +
                (rowLaneCount > 0 ? 8 + rowLaneCount * CELL_LANE_HEIGHT : 0)
              const rowSvgWidth = scoreAutoWrap
                ? Math.max(effectiveSystemWidth, Math.ceil(row.contentWidth + RIGHT_PAD))
                : DEFAULT_SYSTEM_WIDTH
              const rowSvgStyle =
                scoreAutoWrap && rowSvgWidth > effectiveSystemWidth
                  ? { width: `${(rowSvgWidth / effectiveSystemWidth) * 100}%` }
                  : undefined

              return (
                <svg
                  key={row.rowIndex}
                  viewBox={`0 0 ${rowSvgWidth} ${rowHeight}`}
                  style={rowSvgStyle}
                  className="block w-full select-none"
                >
                  {/* 双谱左侧连接线 */}
                  {scoreView === 'both' && (
                    <line
                      x1={LEFT_PAD}
                      y1={STAFF_TOP_LINE_Y}
                      x2={LEFT_PAD}
                      y2={TAB_BOTTOM}
                      stroke="var(--score-barline)"
                      strokeWidth={2}
                    />
                  )}

                  {/* 五线谱 5 根横线 + 谱号 + 调号 */}
                  {showStaff && (
                    <g>
                      {[0, 2, 4, 6, 8].map((step) => {
                        const y = STAFF_E4_Y - step * STAFF_STEP_PX
                        return (
                          <line
                            key={step}
                            x1={LEFT_PAD}
                            y1={y}
                            x2={endX}
                            y2={y}
                            stroke="var(--score-line)"
                            strokeWidth={1.05}
                          />
                        )
                      })}
                      <line
                        x1={LEFT_PAD}
                        y1={STAFF_TOP_LINE_Y}
                        x2={LEFT_PAD}
                        y2={STAFF_E4_Y}
                        stroke="var(--score-barline)"
                        strokeWidth={1.5}
                      />
                      <TrebleClef8vb x={LEFT_PAD + 19} staffBottomY={STAFF_E4_Y} />

                      {/* 调号 */}
                      {Array.from({ length: keyCount }, (_, kIdx) => {
                        const step = keySteps[kIdx]
                        const ky = STAFF_E4_Y - step * STAFF_STEP_PX + 4
                        const kx = LEFT_PAD + row.clefWidth + 4 + kIdx * 8
                        return (
                          <text
                            key={kIdx}
                            x={kx}
                            y={ky}
                            fill="var(--score-stem)"
                            fontSize={13}
                            fontFamily="Times New Roman, Georgia, serif"
                          >
                            {keyGlyph}
                          </text>
                        )
                      })}
                    </g>
                  )}

                  {/* 六线谱 6 根弦线 + TAB 谱号 */}
                  {showTab && (
                    <g>
                      {[0, 1, 2, 3, 4, 5].map((sIdx) => {
                        const y = TAB_TOP + sIdx * TAB_STRING_GAP
                        return (
                          <line
                            key={sIdx}
                            x1={LEFT_PAD}
                            y1={y}
                            x2={endX}
                            y2={y}
                            stroke="var(--score-line)"
                            strokeWidth={1.1}
                          />
                        )
                      })}
                      <line
                        x1={LEFT_PAD}
                        y1={TAB_TOP}
                        x2={LEFT_PAD}
                        y2={TAB_BOTTOM}
                        stroke="var(--score-barline)"
                        strokeWidth={1.6}
                      />
                      {(['T', 'A', 'B'] as const).map((ch, idx) => (
                        <text
                          key={ch}
                          x={LEFT_PAD + 17}
                          y={TAB_TOP + 18 + idx * 24}
                          textAnchor="middle"
                          fill="var(--score-barline)"
                          fontSize={14}
                          fontWeight={700}
                          letterSpacing={1}
                        >
                          {ch}
                        </text>
                      ))}
                    </g>
                  )}

                  {/* 逐小节渲染 */}
                  {row.measures.map((pm) => {
                    const beats = pm.measure.beats
                    const beamGroups = computeBeamGroups(beats)
                    const tripletSpans = computeTripletSpans(beats)
                    const beamedBeatSet = new Set<number>()
                    for (const g of beamGroups) {
                      for (let i = g.startIndex; i <= g.endIndex; i++) {
                        beamedBeatSet.add(i)
                      }
                    }

                    const beatXs = pm.beats.map((b) => b.x)
                    const beamCounts = beats.map((b) =>
                      b.rest ? 0 : beamCountForDuration(b.duration)
                    )

                    const measureEndX = pm.x + pm.width
                    const isLastMeasureOverall = pm.measureIndex === totalMeasureCount - 1
                    const showBeatWarning =
                      pm.beatStatus.status === 'under' || pm.beatStatus.status === 'over'
                    const isInPreviewRange =
                      previewRange !== null &&
                      pm.measureIndex >= previewRange.startMeasure &&
                      pm.measureIndex <= previewRange.endMeasure
                    const isDimmedByScope =
                      mode === 'preview' && previewRange !== null && !isInPreviewRange

                    // 预先计算五线谱符杠组方向与 beamY
                    const staffGroupLayouts = new Map<
                      number,
                      { stemDown: boolean; beamY: number; group: (typeof beamGroups)[number] }
                    >()
                    if (showStaff) {
                      for (const g of beamGroups) {
                        const groupSteps: number[] = []
                        const noteYs: number[] = []
                        for (let i = g.startIndex; i <= g.endIndex; i++) {
                          for (const sn of pm.beats[i]?.staffNotes ?? []) {
                            groupSteps.push(sn.staffStep)
                            noteYs.push(STAFF_E4_Y - sn.staffStep * STAFF_STEP_PX)
                          }
                        }
                        if (groupSteps.length > 0) {
                          const avgStep =
                            groupSteps.reduce((a, b) => a + b, 0) / groupSteps.length
                          const stemDown = avgStep >= 4
                          const beamY = stemDown
                            ? Math.max(...noteYs) + 27
                            : Math.min(...noteYs) - 27
                          for (let i = g.startIndex; i <= g.endIndex; i++) {
                            staffGroupLayouts.set(i, { stemDown, beamY, group: g })
                          }
                        }
                      }
                    }

                    return (
                      <g
                        key={pm.measureIndex}
                        style={isDimmedByScope ? { opacity: 0.36 } : undefined}
                      >
                        {/* 小节序号 + 拍数警示（预览模式下点击可框选局部小节聚焦音阶） */}
                        <g
                          onClick={(e) => {
                            if (mode === 'preview') {
                              e.stopPropagation()
                              selectPreviewMeasure(pm.measureIndex, e.shiftKey)
                            }
                          }}
                          className={mode === 'preview' ? 'cursor-pointer' : undefined}
                        >
                          {isInPreviewRange && (
                            <rect
                              x={pm.x + 1}
                              y={2}
                              width={18}
                              height={13}
                              rx={3}
                              fill="var(--accent-secondary-soft)"
                              stroke="var(--accent-secondary-border)"
                              strokeWidth={0.8}
                            />
                          )}
                          <text
                            x={pm.x + 4}
                            y={12}
                            fill={
                              isInPreviewRange
                                ? 'var(--accent-secondary)'
                                : showBeatWarning
                                  ? 'var(--status-dirty-text)'
                                  : 'var(--text-muted)'
                            }
                            fontSize={10}
                            fontWeight={isInPreviewRange ? 700 : 400}
                            className="font-mono-fret"
                          >
                            {pm.measureIndex + 1}
                            {showBeatWarning && pm.beatStatus.expectedQuarters !== null
                              ? ` (${Number(pm.beatStatus.actualQuarters.toFixed(2))}/${pm.beatStatus.expectedQuarters})`
                              : ''}
                          </text>
                        </g>

                        {/* 左小节线 */}
                        {pm.measureIndex !== row.measures[0].measureIndex && (
                          <>
                            {showStaff && (
                              <line
                                x1={pm.x}
                                y1={STAFF_TOP_LINE_Y}
                                x2={pm.x}
                                y2={STAFF_E4_Y}
                                stroke="var(--score-barline)"
                                strokeWidth={1.1}
                              />
                            )}
                            {showTab && (
                              <line
                                x1={pm.x}
                                y1={TAB_TOP}
                                x2={pm.x}
                                y2={TAB_BOTTOM}
                                stroke="var(--score-barline)"
                                strokeWidth={1.2}
                              />
                            )}
                          </>
                        )}

                        {/* 拍号 */}
                        {pm.showTimeSignature && (
                          <g>
                            {showStaff &&
                              (pm.timeSignatureLabel === 'free' ? (
                                <text
                                  x={pm.x + 13}
                                  y={STAFF_E4_Y - 14}
                                  textAnchor="middle"
                                  fill="var(--score-stem)"
                                  fontSize={10}
                                  fontWeight={700}
                                >
                                  Free
                                </text>
                              ) : (
                                <>
                                  <text
                                    x={pm.x + 13}
                                    y={STAFF_TOP_LINE_Y + 16}
                                    textAnchor="middle"
                                    fill="var(--score-stem)"
                                    fontSize={15}
                                    fontWeight={700}
                                    className="font-mono-fret"
                                  >
                                    {pm.timeSignatureLabel.split('/')[0]}
                                  </text>
                                  <text
                                    x={pm.x + 13}
                                    y={STAFF_TOP_LINE_Y + 34}
                                    textAnchor="middle"
                                    fill="var(--score-stem)"
                                    fontSize={15}
                                    fontWeight={700}
                                    className="font-mono-fret"
                                  >
                                    {pm.timeSignatureLabel.split('/')[1]}
                                  </text>
                                </>
                              ))}

                            {showTab &&
                              (pm.timeSignatureLabel === 'free' ? (
                                <text
                                  x={pm.x + 13}
                                  y={TAB_CENTER_Y + 4}
                                  textAnchor="middle"
                                  fill="var(--score-stem)"
                                  fontSize={11}
                                  fontWeight={700}
                                >
                                  Free
                                </text>
                              ) : (
                                <>
                                  <text
                                    x={pm.x + 13}
                                    y={TAB_TOP + 31}
                                    textAnchor="middle"
                                    fill="var(--score-stem)"
                                    fontSize={18}
                                    fontWeight={700}
                                    className="font-mono-fret"
                                  >
                                    {pm.timeSignatureLabel.split('/')[0]}
                                  </text>
                                  <text
                                    x={pm.x + 13}
                                    y={TAB_TOP + 63}
                                    textAnchor="middle"
                                    fill="var(--score-stem)"
                                    fontSize={18}
                                    fontWeight={700}
                                    className="font-mono-fret"
                                  >
                                    {pm.timeSignatureLabel.split('/')[1]}
                                  </text>
                                </>
                              ))}
                          </g>
                        )}

                        {/* 逐拍渲染 */}
                        {pm.beats.map((pb) => {
                          const { beat, beatIndex, x, width, activeChord, staffNotes } = pb
                          const isHovered =
                            hovered?.measureIndex === pm.measureIndex &&
                            hovered?.beatIndex === beatIndex
                          const isActiveBeat =
                            mode === 'edit' &&
                            safeCursor.measureIndex === pm.measureIndex &&
                            safeCursor.beatIndex === beatIndex
                          const isPlayingBeat =
                            activePlayBeat?.measureIndex === pm.measureIndex &&
                            activePlayBeat?.beatIndex === beatIndex
                          const isSelectedBeat =
                            mode === 'edit' &&
                            isBeatInSelection(lick, beatSelection, pm.measureIndex, beatIndex)
                          const isInHighlightedCell =
                            highlightedCell !== null &&
                            isBeatInCell(highlightedCell, pm.measureIndex, beatIndex)
                          const highlightedCellPalette = highlightedCell
                            ? CELL_COLOR_PALETTE[highlightedCell.color]
                            : null

                          const isRest = beat.rest === true
                          const beams = isRest ? 0 : beamCountForDuration(beat.duration)
                          const isBeamed = beamedBeatSet.has(beatIndex)
                          const beatKey = resolveBeatKey(
                            lick,
                            pm.measureIndex,
                            beatIndex,
                            effective.key,
                            highlightedCell?.id
                          )
                          const beatEffective =
                            beatKey === effective.key ? effective : { ...effective, key: beatKey }

                          // 五线谱排序音符用于避让和符干
                          const sortedStaff = [...staffNotes].sort(
                            (a, b) => a.staffStep - b.staffStep
                          )

                          return (
                            <g
                              key={beatIndex}
                              onMouseEnter={() => {
                                setHovered({
                                  measureIndex: pm.measureIndex,
                                  beatIndex,
                                  beat,
                                  activeChord
                                })
                                if (mode === 'edit' && isDraggingRef.current && dragAnchorRef.current) {
                                  const anchor = dragAnchorRef.current
                                  if (
                                    anchor.measureIndex !== pm.measureIndex ||
                                    anchor.beatIndex !== beatIndex
                                  ) {
                                    setBeatSelection({
                                      anchor,
                                      focus: { measureIndex: pm.measureIndex, beatIndex }
                                    })
                                    setCursor({
                                      measureIndex: pm.measureIndex,
                                      beatIndex,
                                      string: safeCursor.string
                                    })
                                  } else if (beatSelection) {
                                    clearBeatSelection()
                                  }
                                }
                              }}
                              onMouseLeave={() => setHovered(null)}
                            >
                              {/* 拍列背景高亮（播放光标 / 多选选区 / Cell 预览范围 / 编辑光标 / 悬浮） */}
                              <rect
                                x={x - width / 2}
                                y={34}
                                width={width}
                                height={BASE_SYSTEM_HEIGHT - 38}
                                rx={4}
                                onMouseDown={(e) => {
                                  if (mode !== 'edit' || e.button !== 0) return
                                  e.stopPropagation()
                                  handleBeatMouseDown(
                                    pm.measureIndex,
                                    beatIndex,
                                    safeCursor.string,
                                    e.shiftKey
                                  )
                                }}
                                fill={
                                  isPlayingBeat
                                    ? 'var(--accent-secondary-soft)'
                                    : isSelectedBeat
                                      ? 'var(--accent-secondary-soft)'
                                      : isInHighlightedCell && highlightedCellPalette
                                        ? highlightedCellPalette.softBg
                                        : isActiveBeat
                                          ? 'var(--accent-primary-soft)'
                                          : isHovered
                                            ? 'var(--score-hover-col)'
                                            : 'transparent'
                                }
                                stroke={isSelectedBeat ? 'var(--accent-secondary-border)' : 'none'}
                                strokeWidth={isSelectedBeat ? 1 : 0}
                              />

                              {isPlayingBeat && (
                                <line
                                  x1={x}
                                  y1={showStaff ? STAFF_TOP_LINE_Y - 6 : TAB_TOP - 6}
                                  x2={x}
                                  y2={showTab ? TAB_BOTTOM + 6 : STAFF_E4_Y + 8}
                                  stroke="var(--accent-secondary)"
                                  strokeWidth={1.8}
                                  strokeOpacity={0.72}
                                  className="pointer-events-none"
                                />
                              )}

                              {/* 和弦轨道：当前拍显式和弦 / 延续虚线 / 点击标注 */}
                              <g
                                onMouseDown={(e) => {
                                  if (mode === 'edit') e.stopPropagation()
                                }}
                                onClick={(e) => {
                                  if (mode !== 'edit') return
                                  e.stopPropagation()
                                  digitBufferRef.current = null
                                  clearBeatSelection()
                                  setCursor({
                                    measureIndex: pm.measureIndex,
                                    beatIndex,
                                    string: safeCursor.string
                                  })
                                  setChordPromptOpen(true)
                                }}
                                className={mode === 'edit' ? 'cursor-pointer' : 'cursor-default'}
                              >
                                <rect
                                  x={x - width / 2}
                                  y={16}
                                  width={width}
                                  height={18}
                                  rx={3}
                                  fill="transparent"
                                />

                                {!beat.chord && activeChord && (
                                  <line
                                    x1={x - width / 2}
                                    y1={25}
                                    x2={x + width / 2}
                                    y2={25}
                                    stroke="var(--score-chord)"
                                    strokeOpacity={0.32}
                                    strokeWidth={1.3}
                                    strokeDasharray="3 3"
                                  />
                                )}

                                {beat.chord ? (
                                  <g>
                                    {(isHovered || isActiveBeat) && mode === 'edit' && (
                                      <rect
                                        x={x - Math.max(20, beat.chord.length * 4 + 8)}
                                        y={16}
                                        width={Math.max(40, beat.chord.length * 8 + 16)}
                                        height={17}
                                        rx={4}
                                        fill="var(--accent-primary-soft)"
                                        stroke="var(--accent-primary-border)"
                                        strokeWidth={0.9}
                                      />
                                    )}
                                    <text
                                      x={x}
                                      y={28}
                                      textAnchor="middle"
                                      fill="var(--score-chord)"
                                      fontSize={12}
                                      fontWeight={700}
                                    >
                                      {beat.chord}
                                    </text>
                                  </g>
                                ) : (
                                  mode === 'edit' &&
                                  (isHovered || isActiveBeat) && (
                                    <g>
                                      <rect
                                        x={x - 16}
                                        y={17}
                                        width={32}
                                        height={15}
                                        rx={3.5}
                                        fill="var(--bg-panel)"
                                        stroke="var(--border-strong)"
                                        strokeWidth={0.8}
                                        strokeDasharray="2 1.5"
                                      />
                                      <text
                                        x={x}
                                        y={27.5}
                                        textAnchor="middle"
                                        fill="var(--text-muted)"
                                        fontSize={9}
                                        fontWeight={600}
                                      >
                                        +和弦
                                      </text>
                                    </g>
                                  )
                                )}
                              </g>

                              {/* 五线谱渲染 */}
                              {showStaff && (
                                <g
                                  onMouseDown={(e) => {
                                    if (mode !== 'edit' || e.button !== 0) return
                                    e.stopPropagation()
                                    handleBeatMouseDown(
                                      pm.measureIndex,
                                      beatIndex,
                                      safeCursor.string,
                                      e.shiftKey
                                    )
                                  }}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    if (mode === 'edit') return
                                    if (sortedStaff.length === 1) {
                                      const only = sortedStaff[0]
                                      previewNote(only.actualMidi)
                                      setSelectedPreviewNote({
                                        measureIndex: pm.measureIndex,
                                        beatIndex,
                                        string: only.string,
                                        fret: only.fret,
                                        midi: only.actualMidi,
                                        activeChord
                                      })
                                    }
                                  }}
                                  className="cursor-pointer"
                                >
                                  {isRest ? (
                                    <RestGlyph
                                      x={x}
                                      centerY={STAFF_E4_Y - 18}
                                      wholeHangY={STAFF_TOP_LINE_Y + 9}
                                      halfSitY={STAFF_TOP_LINE_Y + 18}
                                      duration={beat.duration}
                                      dotted={beat.dotted}
                                    />
                                  ) : sortedStaff.length > 0 ? (
                                    <>
                                      {/* 符干与符尾 */}
                                      {beat.duration !== '1' &&
                                        (() => {
                                          const groupLayout = staffGroupLayouts.get(beatIndex)
                                          const avgStep =
                                            sortedStaff.reduce((a, b) => a + b.staffStep, 0) /
                                            sortedStaff.length
                                          const stemDown = groupLayout
                                            ? groupLayout.stemDown
                                            : avgStep >= 4
                                          const minY =
                                            STAFF_E4_Y -
                                            sortedStaff[sortedStaff.length - 1].staffStep *
                                              STAFF_STEP_PX
                                          const maxY =
                                            STAFF_E4_Y - sortedStaff[0].staffStep * STAFF_STEP_PX
                                          const stemX = stemDown ? x - 4.5 : x + 4.5
                                          const yStart = stemDown ? minY : maxY
                                          const yEnd = groupLayout
                                            ? groupLayout.beamY
                                            : stemDown
                                              ? maxY + 28
                                              : minY - 28

                                          return (
                                            <g>
                                              <line
                                                x1={stemX}
                                                y1={yStart}
                                                x2={stemX}
                                                y2={yEnd}
                                                stroke={
                                                  isActiveBeat
                                                    ? 'var(--accent-primary)'
                                                    : 'var(--score-stem)'
                                                }
                                                strokeWidth={1.3}
                                              />
                                              {!isBeamed &&
                                                beams > 0 &&
                                                Array.from({ length: beams }, (_, fIdx) => {
                                                  const fy = stemDown
                                                    ? yEnd - fIdx * 4.5
                                                    : yEnd + fIdx * 4.5
                                                  return (
                                                    <path
                                                      key={fIdx}
                                                      d={
                                                        stemDown
                                                          ? `M ${stemX} ${fy} Q ${stemX + 6} ${fy - 4} ${stemX + 7} ${fy - 9}`
                                                          : `M ${stemX} ${fy} Q ${stemX + 6} ${fy + 4} ${stemX + 7} ${fy + 9}`
                                                      }
                                                      fill="none"
                                                      stroke="var(--score-stem)"
                                                      strokeWidth={1.4}
                                                      strokeLinecap="round"
                                                    />
                                                  )
                                                })}
                                            </g>
                                          )
                                        })()}

                                      {/* 加线 + 音符头 + 临时升降号 + 附点 + Tie */}
                                      {sortedStaff.map((sn, snIdx) => {
                                        const prev = sortedStaff[snIdx - 1]
                                        const needsOffset =
                                          prev && sn.staffStep - prev.staffStep === 1
                                        const nx = needsOffset ? x + 9 : x
                                        const ny = STAFF_E4_Y - sn.staffStep * STAFF_STEP_PX
                                        const hollow =
                                          beat.duration === '1' || beat.duration === '2'

                                        const rawNote = beat.notes?.find(
                                          (n) => n.string === sn.string
                                        )
                                        const resolved = resolveNoteDisplay(
                                          rawNote ?? { string: sn.string, fret: sn.fret },
                                          activeChord,
                                          beatEffective,
                                          scoreDisplayMode
                                        )
                                        const isExactSelected =
                                          mode === 'preview' &&
                                          selectedPreviewNote?.measureIndex === pm.measureIndex &&
                                          selectedPreviewNote?.beatIndex === beatIndex &&
                                          selectedPreviewNote?.string === sn.string
                                        const isUnisonMatch =
                                          mode === 'preview' &&
                                          !isExactSelected &&
                                          selectedPreviewNote !== null &&
                                          sn.actualMidi === selectedPreviewNote.midi
                                        const isOctaveMatch =
                                          mode === 'preview' &&
                                          !isExactSelected &&
                                          showOctaves &&
                                          selectedPreviewNote !== null &&
                                          sn.actualMidi !== selectedPreviewNote.midi &&
                                          ((sn.actualMidi % 12) + 12) % 12 ===
                                            ((selectedPreviewNote.midi % 12) + 12) % 12

                                        const useSemanticColor =
                                          colorCoding &&
                                          (mode === 'preview' || scoreDisplayMode !== 'fret')
                                        const noteTone = isExactSelected
                                          ? 'var(--accent-primary)'
                                          : isActiveBeat
                                            ? 'var(--accent-primary)'
                                            : useSemanticColor
                                              ? categoryToCssColor(resolved.category)
                                              : 'var(--score-note)'

                                        return (
                                          <g
                                            key={`${sn.string}-${snIdx}`}
                                            onClick={(e) => {
                                              if (mode === 'preview') {
                                                e.stopPropagation()
                                                previewNote(sn.actualMidi)
                                                setSelectedPreviewNote({
                                                  measureIndex: pm.measureIndex,
                                                  beatIndex,
                                                  string: sn.string,
                                                  fret: sn.fret,
                                                  midi: sn.actualMidi,
                                                  activeChord
                                                })
                                              }
                                            }}
                                          >
                                            {sn.ledgerLines.map((lStep) => {
                                              const ly = STAFF_E4_Y - lStep * STAFF_STEP_PX
                                              return (
                                                <line
                                                  key={lStep}
                                                  x1={nx - 8}
                                                  y1={ly}
                                                  x2={nx + 8}
                                                  y2={ly}
                                                  stroke="var(--score-line)"
                                                  strokeWidth={1.1}
                                                />
                                              )
                                            })}

                                            {(isExactSelected || isUnisonMatch || isOctaveMatch) && (
                                              <circle
                                                cx={nx}
                                                cy={ny}
                                                r={8}
                                                fill="none"
                                                stroke={
                                                  isExactSelected
                                                    ? 'var(--accent-primary)'
                                                    : 'var(--accent-secondary)'
                                                }
                                                strokeWidth={isExactSelected ? 1.8 : 1.4}
                                                strokeDasharray={isOctaveMatch ? '2.5 2' : undefined}
                                              />
                                            )}

                                            {sn.displayedAccidental && (
                                              <text
                                                x={nx - 11}
                                                y={ny + 4}
                                                textAnchor="middle"
                                                fill="var(--score-stem)"
                                                fontSize={12.5}
                                                fontFamily="Times New Roman, Georgia, serif"
                                              >
                                                {sn.displayedAccidental === '#'
                                                  ? '♯'
                                                  : sn.displayedAccidental === 'b'
                                                    ? '♭'
                                                    : '♮'}
                                              </text>
                                            )}

                                            <ellipse
                                              cx={nx}
                                              cy={ny}
                                              rx={4.8}
                                              ry={3.4}
                                              transform={`rotate(-20 ${nx} ${ny})`}
                                              fill={hollow ? 'var(--score-paper)' : noteTone}
                                              stroke={noteTone}
                                              strokeWidth={1.5}
                                            />

                                            {beat.dotted && (
                                              <circle
                                                cx={nx + 8}
                                                cy={sn.staffStep % 2 === 0 ? ny - 2 : ny}
                                                r={1.7}
                                                fill="var(--score-stem)"
                                              />
                                            )}

                                            {sn.tie &&
                                              beatIndex < pm.beats.length - 1 &&
                                              (() => {
                                                const nextBeatX = pm.beats[beatIndex + 1].x
                                                return (
                                                  <path
                                                    d={`M ${nx + 4} ${ny + 4} Q ${(nx + nextBeatX) / 2} ${ny + 12} ${nextBeatX - 4} ${ny + 4}`}
                                                    fill="none"
                                                    stroke="var(--score-stem)"
                                                    strokeWidth={1.2}
                                                  />
                                                )
                                              })()}
                                          </g>
                                        )
                                      })}
                                    </>
                                  ) : null}
                                </g>
                              )}

                              {/* 六线谱渲染 */}
                              {showTab && (
                                <g>
                                  {/* 编辑 / 预览点击热点：覆盖 1-6 弦 */}
                                  {[1, 2, 3, 4, 5, 6].map((stringNum) => {
                                    const sy = TAB_TOP + (stringNum - 1) * TAB_STRING_GAP
                                    const isCursorCell =
                                      isActiveBeat && safeCursor.string === stringNum
                                    const slotNote = beat.notes?.find((n) => n.string === stringNum)

                                    return (
                                      <g
                                        key={stringNum}
                                        onMouseDown={(e) => {
                                          if (mode !== 'edit' || e.button !== 0) return
                                          e.stopPropagation()
                                          handleBeatMouseDown(
                                            pm.measureIndex,
                                            beatIndex,
                                            stringNum,
                                            e.shiftKey
                                          )
                                        }}
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          if (mode === 'edit') return
                                          if (slotNote && !beat.rest) {
                                            const info = resolveNoteDisplay(
                                              slotNote,
                                              activeChord,
                                              effective,
                                              scoreDisplayMode
                                            )
                                            previewNote(info.midi)
                                            setSelectedPreviewNote({
                                              measureIndex: pm.measureIndex,
                                              beatIndex,
                                              string: slotNote.string,
                                              fret: slotNote.fret,
                                              midi: info.midi,
                                              activeChord
                                            })
                                          }
                                        }}
                                        className={
                                          mode === 'edit' || (slotNote && !beat.rest)
                                            ? 'cursor-pointer'
                                            : 'cursor-default'
                                        }
                                      >
                                        <rect
                                          x={x - width / 2}
                                          y={sy - TAB_STRING_GAP / 2}
                                          width={width}
                                          height={TAB_STRING_GAP}
                                          fill="transparent"
                                        />
                                        {isCursorCell && (
                                          <rect
                                            x={x - 12}
                                            y={sy - 8}
                                            width={24}
                                            height={16}
                                            rx={3}
                                            fill="var(--score-paper)"
                                            stroke="var(--accent-primary)"
                                            strokeWidth={1.6}
                                          />
                                        )}
                                      </g>
                                    )
                                  })}

                                  {isRest ? (
                                    <g className="pointer-events-none">
                                      <RestGlyph
                                        x={x}
                                        centerY={TAB_CENTER_Y}
                                        wholeHangY={TAB_TOP + 2 * TAB_STRING_GAP}
                                        halfSitY={TAB_TOP + 3 * TAB_STRING_GAP}
                                        duration={beat.duration}
                                        dotted={beat.dotted}
                                      />
                                    </g>
                                  ) : (
                                    <g className="pointer-events-none">
                                      {(beat.notes ?? []).map((note) => {
                                        const ny = TAB_TOP + (note.string - 1) * TAB_STRING_GAP
                                        const isCursorCell =
                                          isActiveBeat && safeCursor.string === note.string
                                        const resolved = resolveNoteDisplay(
                                          note,
                                          activeChord,
                                          beatEffective,
                                          mode === 'edit' && scoreDisplayMode === 'fret'
                                            ? 'fret'
                                            : scoreDisplayMode
                                        )
                                        const labelText = resolved.text
                                        const boxWidth = labelText.length > 2 ? 26 : labelText.length > 1 ? 20 : 14
                                        const techText = formatTechText(
                                          note.tech?.filter((t) => t !== 'mute')
                                        )

                                        const isExactSelected =
                                          mode === 'preview' &&
                                          selectedPreviewNote?.measureIndex === pm.measureIndex &&
                                          selectedPreviewNote?.beatIndex === beatIndex &&
                                          selectedPreviewNote?.string === note.string
                                        const isUnisonMatch =
                                          mode === 'preview' &&
                                          !isExactSelected &&
                                          selectedPreviewNote !== null &&
                                          resolved.midi === selectedPreviewNote.midi
                                        const isOctaveMatch =
                                          mode === 'preview' &&
                                          !isExactSelected &&
                                          showOctaves &&
                                          selectedPreviewNote !== null &&
                                          resolved.midi !== selectedPreviewNote.midi &&
                                          ((resolved.midi % 12) + 12) % 12 ===
                                            ((selectedPreviewNote.midi % 12) + 12) % 12

                                        const useSemanticColor =
                                          colorCoding &&
                                          (mode === 'preview' || scoreDisplayMode !== 'fret')
                                        const baseFill = useSemanticColor
                                          ? categoryToCssColor(resolved.category)
                                          : 'var(--score-note)'

                                        return (
                                          <g key={`${note.string}-${note.fret}`}>
                                            {isExactSelected ? (
                                              <rect
                                                x={x - boxWidth / 2 - 2}
                                                y={ny - 8.5}
                                                width={boxWidth + 4}
                                                height={17}
                                                rx={4}
                                                fill="var(--accent-primary)"
                                              />
                                            ) : isUnisonMatch ? (
                                              <rect
                                                x={x - boxWidth / 2 - 2}
                                                y={ny - 8.5}
                                                width={boxWidth + 4}
                                                height={17}
                                                rx={4}
                                                fill="var(--score-paper)"
                                                stroke="var(--accent-secondary)"
                                                strokeWidth={1.6}
                                              />
                                            ) : isOctaveMatch ? (
                                              <rect
                                                x={x - boxWidth / 2 - 2}
                                                y={ny - 8.5}
                                                width={boxWidth + 4}
                                                height={17}
                                                rx={4}
                                                fill="var(--score-paper)"
                                                stroke="var(--accent-secondary)"
                                                strokeWidth={1.2}
                                                strokeDasharray="2.5 2"
                                              />
                                            ) : !isCursorCell ? (
                                              <rect
                                                x={x - boxWidth / 2}
                                                y={ny - 8}
                                                width={boxWidth}
                                                height={16}
                                                rx={3}
                                                fill="var(--score-paper)"
                                              />
                                            ) : null}

                                            {beat.duration === '1' && !isExactSelected && (
                                              <ellipse
                                                cx={x}
                                                cy={ny}
                                                rx={boxWidth / 2 + 2}
                                                ry={9}
                                                fill="none"
                                                stroke={baseFill}
                                                strokeWidth={1.2}
                                              />
                                            )}
                                            <text
                                              x={x}
                                              y={ny + 4.5}
                                              textAnchor="middle"
                                              fill={
                                                isExactSelected
                                                  ? '#ffffff'
                                                  : isCursorCell
                                                    ? 'var(--accent-primary)'
                                                    : isUnisonMatch
                                                      ? 'var(--accent-secondary)'
                                                      : isHovered
                                                        ? 'var(--score-note-hover)'
                                                        : baseFill
                                              }
                                              fontSize={labelText.length > 2 ? 11 : 13}
                                              fontWeight={700}
                                              className="font-mono-fret"
                                            >
                                              {labelText}
                                            </text>

                                            {techText && (
                                              <text
                                                x={x + boxWidth / 2 + 3}
                                                y={ny - 3}
                                                fill="var(--score-tech)"
                                                fontSize={9.5}
                                                fontWeight={600}
                                              >
                                                {techText}
                                              </text>
                                            )}

                                            {note.tie &&
                                              beatIndex < pm.beats.length - 1 &&
                                              (() => {
                                                const nextBeatX = pm.beats[beatIndex + 1].x
                                                return (
                                                  <path
                                                    d={`M ${x + 7} ${ny + 5} Q ${(x + nextBeatX) / 2} ${ny + 12} ${nextBeatX - 7} ${ny + 5}`}
                                                    fill="none"
                                                    stroke="var(--score-stem)"
                                                    strokeWidth={1.1}
                                                  />
                                                )
                                              })()}
                                          </g>
                                        )
                                      })}

                                      {beat.duration === '1' && beat.dotted && (
                                        <circle
                                          cx={x + 15}
                                          cy={TAB_BOTTOM - 4}
                                          r={2}
                                          fill="var(--score-stem)"
                                        />
                                      )}

                                      {beat.duration !== '1' && (
                                        <g>
                                          <line
                                            x1={x}
                                            y1={
                                              beat.duration === '2'
                                                ? TAB_STEM_TOP_HALF
                                                : TAB_STEM_TOP_FULL
                                            }
                                            x2={x}
                                            y2={TAB_STEM_BOTTOM}
                                            stroke={
                                              isHovered
                                                ? 'var(--score-note-hover)'
                                                : 'var(--score-stem)'
                                            }
                                            strokeWidth={1.5}
                                          />
                                          {!isBeamed &&
                                            beams > 0 &&
                                            Array.from({ length: beams }, (_, fIdx) => {
                                              const fy = TAB_STEM_BOTTOM - fIdx * 5
                                              return (
                                                <path
                                                  key={fIdx}
                                                  d={`M ${x} ${fy} Q ${x + 7} ${fy - 4} ${x + 8} ${fy - 10}`}
                                                  fill="none"
                                                  stroke={
                                                    isHovered
                                                      ? 'var(--score-note-hover)'
                                                      : 'var(--score-stem)'
                                                  }
                                                  strokeWidth={1.5}
                                                  strokeLinecap="round"
                                                />
                                              )
                                            })}
                                          {beat.dotted && (
                                            <circle
                                              cx={x + 6}
                                              cy={TAB_STEM_BOTTOM - 3}
                                              r={2}
                                              fill="var(--score-stem)"
                                            />
                                          )}
                                        </g>
                                      )}
                                    </g>
                                  )}
                                </g>
                              )}
                            </g>
                          )
                        })}

                        {/* 五线谱符杠 Beams */}
                        {showStaff &&
                          beamGroups.map((group, gIdx) => {
                            const layout = staffGroupLayouts.get(group.startIndex)
                            if (!layout) return null
                            const staffStemXs = pm.beats.map((b) =>
                              layout.stemDown ? b.x - 4.5 : b.x + 4.5
                            )
                            return (
                              <g key={`sb-${gIdx}`}>
                                {renderBeamsForGroup(
                                  staffStemXs,
                                  beamCounts,
                                  group,
                                  layout.beamY,
                                  layout.stemDown ? -1 : 1,
                                  'var(--score-stem)'
                                )}
                              </g>
                            )
                          })}

                        {/* 六线谱符杠 Beams */}
                        {showTab &&
                          beamGroups.map((group, gIdx) => (
                            <g key={`tb-${gIdx}`}>
                              {renderBeamsForGroup(
                                beatXs,
                                beamCounts,
                                group,
                                TAB_STEM_BOTTOM,
                                -1,
                                'var(--score-stem)'
                              )}
                            </g>
                          ))}

                        {/* 三连音括号 */}
                        {showTab &&
                          tripletSpans.map((span, tIdx) => {
                            const sb = pm.beats[span.startIndex]
                            const eb = pm.beats[span.endIndex]
                            if (!sb || !eb) return null
                            const midX = (sb.x + eb.x) / 2
                            const leftX = sb.x - 4
                            const rightX = eb.x + 4
                            return (
                              <g key={`tt-${tIdx}`}>
                                <path
                                  d={`M ${leftX} ${TAB_TRIPLET_Y - 5} L ${leftX} ${TAB_TRIPLET_Y} L ${midX - 7} ${TAB_TRIPLET_Y} M ${midX + 7} ${TAB_TRIPLET_Y} L ${rightX} ${TAB_TRIPLET_Y} L ${rightX} ${TAB_TRIPLET_Y - 5}`}
                                  fill="none"
                                  stroke="var(--score-barline)"
                                  strokeWidth={1}
                                />
                                <text
                                  x={midX}
                                  y={TAB_TRIPLET_Y + 3}
                                  textAnchor="middle"
                                  fill="var(--score-stem)"
                                  fontSize={10}
                                  fontWeight={700}
                                  className="font-mono-fret"
                                >
                                  3
                                </text>
                              </g>
                            )
                          })}

                        {/* 五线谱独立视图下的三连音 "3" */}
                        {!showTab &&
                          showStaff &&
                          tripletSpans.map((span, tIdx) => {
                            const sb = pm.beats[span.startIndex]
                            const eb = pm.beats[span.endIndex]
                            if (!sb || !eb) return null
                            const layout = staffGroupLayouts.get(span.startIndex)
                            const midX = (sb.x + eb.x) / 2
                            const ty = layout
                              ? layout.stemDown
                                ? layout.beamY + 13
                                : layout.beamY - 7
                              : STAFF_E4_Y + 42
                            return (
                              <text
                                key={`st-${tIdx}`}
                                x={midX}
                                y={ty}
                                textAnchor="middle"
                                fill="var(--score-stem)"
                                fontSize={10}
                                fontWeight={700}
                                className="font-mono-fret"
                              >
                                3
                              </text>
                            )
                          })}

                        {/* 小节终止线 */}
                        {isLastMeasureOverall ? (
                          <g>
                            {showStaff && (
                              <>
                                <line
                                  x1={measureEndX - 5}
                                  y1={STAFF_TOP_LINE_Y}
                                  x2={measureEndX - 5}
                                  y2={STAFF_E4_Y}
                                  stroke="var(--score-barline)"
                                  strokeWidth={1.1}
                                />
                                <line
                                  x1={measureEndX}
                                  y1={STAFF_TOP_LINE_Y}
                                  x2={measureEndX}
                                  y2={STAFF_E4_Y}
                                  stroke="var(--score-stem)"
                                  strokeWidth={2.8}
                                />
                              </>
                            )}
                            {showTab && (
                              <>
                                <line
                                  x1={measureEndX - 5}
                                  y1={TAB_TOP}
                                  x2={measureEndX - 5}
                                  y2={TAB_BOTTOM}
                                  stroke="var(--score-barline)"
                                  strokeWidth={1.2}
                                />
                                <line
                                  x1={measureEndX}
                                  y1={TAB_TOP}
                                  x2={measureEndX}
                                  y2={TAB_BOTTOM}
                                  stroke="var(--score-stem)"
                                  strokeWidth={3}
                                />
                              </>
                            )}
                          </g>
                        ) : (
                          pm.measureIndex === lastMeasureInRow.measureIndex && (
                            <g>
                              {showStaff && (
                                <line
                                  x1={measureEndX}
                                  y1={STAFF_TOP_LINE_Y}
                                  x2={measureEndX}
                                  y2={STAFF_E4_Y}
                                  stroke="var(--score-barline)"
                                  strokeWidth={1.2}
                                />
                              )}
                              {showTab && (
                                <line
                                  x1={measureEndX}
                                  y1={TAB_TOP}
                                  x2={measureEndX}
                                  y2={TAB_BOTTOM}
                                  stroke="var(--score-barline)"
                                  strokeWidth={1.4}
                                />
                              )}
                            </g>
                          )
                        )}
                      </g>
                    )
                  })}

                  {/* 六线谱下方 Cell 彩色分段线与标签 */}
                  {rowSegments.length > 0 && (
                    <g>
                      {rowSegments.map(({ cell, lane, x1, x2, startsInRow, endsInRow }) => {
                        const palette = CELL_COLOR_PALETTE[cell.color]
                        const lineY = CELL_TRACK_TOP + lane * CELL_LANE_HEIGHT + 6
                        const isActiveCell = mode === 'preview' && activePreviewCellId === cell.id
                        const isPlayingCell = playbackCell?.id === cell.id
                        const isEditingCell =
                          mode === 'edit' &&
                          cellPrompt?.mode === 'edit' &&
                          cellPrompt.cellId === cell.id
                        const isHoveredCell = hoveredCellId === cell.id
                        const isHighlighted =
                          isPlayingCell || isActiveCell || isEditingCell || isHoveredCell
                        const segWidth = x2 - x1

                        return (
                          <g
                            key={cell.id}
                            onMouseDown={(e) => e.stopPropagation()}
                            onMouseEnter={() => setHoveredCellId(cell.id)}
                            onMouseLeave={() =>
                              setHoveredCellId((cur) => (cur === cell.id ? null : cur))
                            }
                            onClick={(e) => {
                              e.stopPropagation()
                              if (mode === 'edit') {
                                openEditCellPrompt(cell.id)
                              } else {
                                selectPreviewCell(cell.id)
                              }
                            }}
                            className="cursor-pointer"
                          >
                            <rect
                              x={x1 - 4}
                              y={lineY - 7}
                              width={segWidth + 8}
                              height={24}
                              rx={4}
                              fill={isHighlighted ? palette.softBg : 'transparent'}
                              stroke={isHighlighted ? palette.border : 'none'}
                              strokeWidth={isHighlighted ? 0.9 : 0}
                            />

                            {!startsInRow && (
                              <line
                                x1={Math.max(LEFT_PAD + 4, x1 - 10)}
                                y1={lineY}
                                x2={x1}
                                y2={lineY}
                                stroke={palette.stroke}
                                strokeWidth={2}
                                strokeDasharray="3 2"
                                strokeOpacity={0.65}
                              />
                            )}
                            {!endsInRow && (
                              <line
                                x1={x2}
                                y1={lineY}
                                x2={Math.min(rowSvgWidth - 4, x2 + 10)}
                                y2={lineY}
                                stroke={palette.stroke}
                                strokeWidth={2}
                                strokeDasharray="3 2"
                                strokeOpacity={0.65}
                              />
                            )}

                            <line
                              x1={x1}
                              y1={lineY}
                              x2={x2}
                              y2={lineY}
                              stroke={palette.stroke}
                              strokeWidth={isHighlighted ? 3.2 : 2.2}
                              strokeLinecap="round"
                            />

                            {startsInRow && (
                              <line
                                x1={x1}
                                y1={lineY}
                                x2={x1}
                                y2={lineY - 5}
                                stroke={palette.stroke}
                                strokeWidth={isHighlighted ? 2.4 : 1.8}
                                strokeLinecap="round"
                              />
                            )}
                            {endsInRow && (
                              <line
                                x1={x2}
                                y1={lineY}
                                x2={x2}
                                y2={lineY - 5}
                                stroke={palette.stroke}
                                strokeWidth={isHighlighted ? 2.4 : 1.8}
                                strokeLinecap="round"
                              />
                            )}

                            <text
                              x={(x1 + x2) / 2}
                              y={lineY + 14}
                              textAnchor="middle"
                              fill={palette.stroke}
                              fontSize={10.5}
                              fontWeight={isHighlighted ? 700 : 600}
                            >
                              {startsInRow ? cell.label : `${cell.label} (续)`}
                            </text>
                          </g>
                        )
                      })}
                    </g>
                  )}
                </svg>
              )
            })}
          </div>
        </div>

        {/* 底部紧凑状态与时值悬浮条 */}
        <div className="flex h-6 items-center justify-between px-1 text-[11px] text-[var(--text-secondary)]">
          {hovered ? (
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[var(--accent-secondary)]">
                第 {hovered.measureIndex + 1} 小节 · 第 {hovered.beatIndex + 1} 拍
              </span>
              <span className="text-[var(--text-muted)]">·</span>
              <span className="text-[var(--text-primary)]">
                {formatBeatDurationLabel(hovered.beat)}
              </span>
              <span className="text-[var(--text-muted)]">
                ({beatQuarterLength(hovered.beat).toFixed(2).replace(/\.00$/, '')} 拍)
              </span>
              {hovered.activeChord && (
                <>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span className="font-medium text-[var(--accent-primary)]">
                    和弦：{hovered.activeChord}
                  </span>
                </>
              )}
            </div>
          ) : (
            <span className="text-[var(--text-muted)]">
              {mode === 'edit'
                ? selectedRange && selectedRange.count > 0
                  ? `已选 ${selectedRange.count} 拍（第 ${selectedRange.start.measureIndex + 1} 小节第 ${selectedRange.start.beatIndex + 1} 拍 → 第 ${selectedRange.end.measureIndex + 1} 小节第 ${selectedRange.end.beatIndex + 1} 拍）· ⌘C 复制 · ⌘X 剪切 · ⌫ 清空/移除 · Esc 取消`
                  : `光标：第 ${safeCursor.measureIndex + 1} 小节 · 第 ${safeCursor.beatIndex + 1} 拍 · ${safeCursor.string} 弦（拖拽或 Shift+点选可多选拍位）`
                : '预览模式：可在顶部切换 品位 / 音名 / 级数 / 和弦音 视图'}
            </span>
          )}
          <span className="text-[var(--text-muted)]">
            {lick.measures.length} 小节 · {effective.timeSignature} · {effective.bpm} BPM
            {lick.cells && lick.cells.length > 0 ? ` · ${lick.cells.length} 个 Cell` : ''}
          </span>
        </div>
      </div>
    )
  }
)
