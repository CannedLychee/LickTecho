import { shiftNoteString } from '@core/music'
import {
  NOTE_DURATIONS,
  createEmptyBeat,
  createEmptyMeasure,
  type Beat,
  type Lick,
  type Note,
  type NoteDuration,
  type NoteTech
} from '@core/schema'
import { MUTUAL_TECH_PAIRS, clampCursor, type EditorCursor } from './editorOps'

export interface BeatAddress {
  measureIndex: number
  beatIndex: number
}

export interface BeatSelection {
  anchor: BeatAddress
  focus: BeatAddress
}

export interface NormalizedBeatRange {
  start: BeatAddress
  end: BeatAddress
  count: number
}

export function compareBeatAddress(a: BeatAddress, b: BeatAddress): number {
  if (a.measureIndex !== b.measureIndex) {
    return a.measureIndex - b.measureIndex
  }
  return a.beatIndex - b.beatIndex
}

export function clampBeatAddress(lick: Lick, addr: BeatAddress): BeatAddress {
  const maxMeasure = Math.max(0, lick.measures.length - 1)
  const measureIndex = Math.max(0, Math.min(addr.measureIndex, maxMeasure))
  const beatsLen = lick.measures[measureIndex]?.beats.length ?? 0
  const maxBeat = Math.max(0, beatsLen - 1)
  const beatIndex = Math.max(0, Math.min(addr.beatIndex, maxBeat))
  return { measureIndex, beatIndex }
}

export function getSelectedBeatAddresses(lick: Lick, selection: BeatSelection): BeatAddress[] {
  if (lick.measures.length === 0) return []
  const a = clampBeatAddress(lick, selection.anchor)
  const b = clampBeatAddress(lick, selection.focus)
  const [start, end] = compareBeatAddress(a, b) <= 0 ? [a, b] : [b, a]

  const result: BeatAddress[] = []
  for (let m = start.measureIndex; m <= end.measureIndex; m++) {
    const measure = lick.measures[m]
    if (!measure || measure.beats.length === 0) continue
    const from = m === start.measureIndex ? start.beatIndex : 0
    const to = m === end.measureIndex ? Math.min(end.beatIndex, measure.beats.length - 1) : measure.beats.length - 1
    for (let bi = from; bi <= to; bi++) {
      result.push({ measureIndex: m, beatIndex: bi })
    }
  }
  return result
}

export function normalizeBeatSelection(lick: Lick, selection: BeatSelection): NormalizedBeatRange {
  const a = clampBeatAddress(lick, selection.anchor)
  const b = clampBeatAddress(lick, selection.focus)
  const [start, end] = compareBeatAddress(a, b) <= 0 ? [a, b] : [b, a]
  const addrs = getSelectedBeatAddresses(lick, selection)
  return {
    start,
    end,
    count: addrs.length
  }
}

export function isBeatInSelection(
  lick: Lick,
  selection: BeatSelection | null,
  measureIndex: number,
  beatIndex: number
): boolean {
  if (!selection || lick.measures.length === 0) return false
  const a = clampBeatAddress(lick, selection.anchor)
  const b = clampBeatAddress(lick, selection.focus)
  const [start, end] = compareBeatAddress(a, b) <= 0 ? [a, b] : [b, a]
  const target: BeatAddress = { measureIndex, beatIndex }
  return compareBeatAddress(target, start) >= 0 && compareBeatAddress(target, end) <= 0
}

/**
 * 跨小节按步长移动拍位地址（用于 Shift+方向键扩展选区，不自动新增拍或小节）。
 */
export function stepBeatAddress(lick: Lick, addr: BeatAddress, delta: -1 | 1): BeatAddress {
  if (lick.measures.length === 0) return { measureIndex: 0, beatIndex: 0 }
  const safe = clampBeatAddress(lick, addr)
  const curMeasure = lick.measures[safe.measureIndex]

  if (delta === -1) {
    if (safe.beatIndex > 0) {
      return { measureIndex: safe.measureIndex, beatIndex: safe.beatIndex - 1 }
    }
    for (let m = safe.measureIndex - 1; m >= 0; m--) {
      const len = lick.measures[m].beats.length
      if (len > 0) {
        return { measureIndex: m, beatIndex: len - 1 }
      }
    }
    return safe
  }

  if (curMeasure && safe.beatIndex < curMeasure.beats.length - 1) {
    return { measureIndex: safe.measureIndex, beatIndex: safe.beatIndex + 1 }
  }
  for (let m = safe.measureIndex + 1; m < lick.measures.length; m++) {
    if (lick.measures[m].beats.length > 0) {
      return { measureIndex: m, beatIndex: 0 }
    }
  }
  return safe
}

export function selectAllLickBeats(lick: Lick): BeatSelection | null {
  let first: BeatAddress | null = null
  let last: BeatAddress | null = null

  for (let m = 0; m < lick.measures.length; m++) {
    const len = lick.measures[m].beats.length
    if (len > 0) {
      if (!first) first = { measureIndex: m, beatIndex: 0 }
      last = { measureIndex: m, beatIndex: len - 1 }
    }
  }

  if (!first || !last) return null
  return { anchor: first, focus: last }
}

export function copySelectedBeats(lick: Lick, selection: BeatSelection): Beat[] {
  const addrs = getSelectedBeatAddresses(lick, selection)
  return addrs
    .map(({ measureIndex, beatIndex }) => lick.measures[measureIndex]?.beats[beatIndex])
    .filter((b): b is Beat => Boolean(b))
    .map((b) => structuredClone(b))
}

function ensureAtLeastOneBeat(next: Lick): void {
  if (next.measures.length === 0) {
    next.measures.push(createEmptyMeasure())
  }
  for (const measure of next.measures) {
    if (measure.beats.length === 0) {
      measure.beats.push(createEmptyBeat('4'))
    }
  }
}

function isEmptyRestBeat(beat: Beat): boolean {
  return Boolean(beat.rest) || !beat.notes || beat.notes.length === 0
}

/**
 * 在当前选区（替换选区）或光标处（空休止拍覆盖，有音符则在之后插入）粘贴拍序列。
 */
export function pasteBeatsAtCursor(
  lick: Lick,
  cursor: EditorCursor,
  clipboard: readonly Beat[],
  selection?: BeatSelection | null
): { lick: Lick; cursor: EditorCursor; selection: BeatSelection | null } {
  const next = structuredClone(lick)
  ensureAtLeastOneBeat(next)
  const safeCursor = clampCursor(next, cursor)

  if (clipboard.length === 0) {
    return { lick: next, cursor: safeCursor, selection: selection ?? null }
  }

  const pasted = clipboard.map((b) => structuredClone(b))

  if (selection) {
    const range = normalizeBeatSelection(next, selection)
    if (range.count > 0) {
      const startM = range.start.measureIndex
      const endM = range.end.measureIndex

      if (startM === endM) {
        next.measures[startM].beats.splice(
          range.start.beatIndex,
          range.end.beatIndex - range.start.beatIndex + 1,
          ...pasted
        )
      } else {
        const startMeasure = next.measures[startM]
        startMeasure.beats.splice(
          range.start.beatIndex,
          startMeasure.beats.length - range.start.beatIndex,
          ...pasted
        )
        for (let m = startM + 1; m < endM; m++) {
          next.measures[m].beats = []
        }
        next.measures[endM].beats.splice(0, range.end.beatIndex + 1)
        next.measures = next.measures.filter((m) => m.beats.length > 0)
        if (next.measures.length === 0) {
          next.measures.push({ beats: pasted })
        }
      }

      const landedCursor = clampCursor(next, {
        measureIndex: startM,
        beatIndex: range.start.beatIndex + pasted.length - 1,
        string: safeCursor.string
      })
      return {
        lick: next,
        cursor: landedCursor,
        selection: null
      }
    }
  }

  const curMeasure = next.measures[safeCursor.measureIndex]
  const curBeat = curMeasure.beats[safeCursor.beatIndex]

  if (curBeat && isEmptyRestBeat(curBeat)) {
    let replaceable = 0
    while (
      replaceable < pasted.length &&
      safeCursor.beatIndex + replaceable < curMeasure.beats.length &&
      isEmptyRestBeat(curMeasure.beats[safeCursor.beatIndex + replaceable])
    ) {
      replaceable++
    }
    curMeasure.beats.splice(safeCursor.beatIndex, replaceable, ...pasted)
    const landedCursor = clampCursor(next, {
      measureIndex: safeCursor.measureIndex,
      beatIndex: safeCursor.beatIndex + pasted.length - 1,
      string: safeCursor.string
    })
    return { lick: next, cursor: landedCursor, selection: null }
  }

  curMeasure.beats.splice(safeCursor.beatIndex + 1, 0, ...pasted)
  const landedCursor = clampCursor(next, {
    measureIndex: safeCursor.measureIndex,
    beatIndex: safeCursor.beatIndex + pasted.length,
    string: safeCursor.string
  })
  return { lick: next, cursor: landedCursor, selection: null }
}

/**
 * 批量删除选区：
 * - smart: 若选区内存在音符，先清空为休止符（保留拍位和选区）；若全为休止拍，则删除拍位并清理空小节。
 * - clear-notes: 强制仅清空音符为休止拍
 * - remove-beats: 强制移除拍位并清理空小节（始终保留至少 1 小节 1 拍）
 */
export function deleteSelectedBeats(
  lick: Lick,
  selection: BeatSelection,
  mode: 'smart' | 'clear-notes' | 'remove-beats' = 'smart',
  fallbackString = 1
): { lick: Lick; cursor: EditorCursor; selection: BeatSelection | null } {
  const next = structuredClone(lick)
  ensureAtLeastOneBeat(next)
  const range = normalizeBeatSelection(next, selection)
  const addrs = getSelectedBeatAddresses(next, selection)

  if (addrs.length === 0) {
    return {
      lick: next,
      cursor: clampCursor(next, { measureIndex: 0, beatIndex: 0, string: fallbackString }),
      selection: null
    }
  }

  const hasAnyNotes = addrs.some(({ measureIndex, beatIndex }) => {
    const notes = next.measures[measureIndex]?.beats[beatIndex]?.notes
    return Boolean(notes && notes.length > 0)
  })

  if (mode === 'clear-notes' || (mode === 'smart' && hasAnyNotes)) {
    for (const { measureIndex, beatIndex } of addrs) {
      const beat = next.measures[measureIndex]?.beats[beatIndex]
      if (!beat) continue
      beat.rest = true
      delete beat.notes
    }
    return {
      lick: next,
      cursor: clampCursor(next, { ...range.start, string: fallbackString }),
      selection: { anchor: range.start, focus: range.end }
    }
  }

  for (let i = addrs.length - 1; i >= 0; i--) {
    const { measureIndex, beatIndex } = addrs[i]
    next.measures[measureIndex]?.beats.splice(beatIndex, 1)
  }

  next.measures = next.measures.filter((m) => m.beats.length > 0)
  if (next.measures.length === 0) {
    next.measures.push(createEmptyMeasure())
  }

  return {
    lick: next,
    cursor: clampCursor(next, {
      measureIndex: range.start.measureIndex,
      beatIndex: range.start.beatIndex,
      string: fallbackString
    }),
    selection: null
  }
}

export function batchChangeDuration(
  lick: Lick,
  selection: BeatSelection,
  change: 'shorter' | 'longer' | NoteDuration
): Lick {
  const next = structuredClone(lick)
  const addrs = getSelectedBeatAddresses(next, selection)
  for (const { measureIndex, beatIndex } of addrs) {
    const beat = next.measures[measureIndex]?.beats[beatIndex]
    if (!beat) continue
    if (change === 'shorter' || change === 'longer') {
      const idx = NOTE_DURATIONS.indexOf(beat.duration)
      const nextIdx =
        change === 'shorter'
          ? Math.min(NOTE_DURATIONS.length - 1, idx + 1)
          : Math.max(0, idx - 1)
      beat.duration = NOTE_DURATIONS[nextIdx]
    } else {
      beat.duration = change
    }
  }
  return next
}

export function batchToggleBeatFlag(
  lick: Lick,
  selection: BeatSelection,
  flag: 'dotted' | 'triplet' | 'rest'
): Lick {
  const next = structuredClone(lick)
  const addrs = getSelectedBeatAddresses(next, selection)
  const beats = addrs
    .map(({ measureIndex, beatIndex }) => next.measures[measureIndex]?.beats[beatIndex])
    .filter((b): b is Beat => Boolean(b))

  if (beats.length === 0) return next

  const allSet = beats.every((b) => Boolean(b[flag]))
  for (const beat of beats) {
    if (allSet) {
      delete beat[flag]
    } else {
      beat[flag] = true
      if (flag === 'rest') {
        delete beat.notes
      }
    }
  }
  return next
}

export function batchToggleTech(lick: Lick, selection: BeatSelection, tech: NoteTech): Lick {
  const next = structuredClone(lick)
  const addrs = getSelectedBeatAddresses(next, selection)
  const notes: Note[] = []
  for (const { measureIndex, beatIndex } of addrs) {
    const beat = next.measures[measureIndex]?.beats[beatIndex]
    if (beat?.notes && beat.notes.length > 0) {
      notes.push(...beat.notes)
    }
  }

  if (notes.length === 0) return next

  const allHaveTech = notes.every((n) => Boolean(n.tech?.includes(tech)))
  for (const note of notes) {
    const current = note.tech ? [...note.tech] : []
    if (allHaveTech) {
      const remaining = current.filter((t) => t !== tech)
      if (remaining.length > 0) {
        note.tech = remaining
      } else {
        delete note.tech
      }
    } else {
      let filtered = current.filter((t) => t !== tech)
      for (const [a, b] of MUTUAL_TECH_PAIRS) {
        if (tech === a) filtered = filtered.filter((t) => t !== b)
        if (tech === b) filtered = filtered.filter((t) => t !== a)
      }
      filtered.push(tech)
      note.tech = filtered
    }
  }

  return next
}

export function batchShiftString(
  lick: Lick,
  selection: BeatSelection,
  direction: 'up' | 'down',
  tuning: readonly string[],
  capo = 0
): { lick: Lick; shiftedCount: number } {
  const next = structuredClone(lick)
  const addrs = getSelectedBeatAddresses(next, selection)
  let shiftedCount = 0

  for (const { measureIndex, beatIndex } of addrs) {
    const beat = next.measures[measureIndex]?.beats[beatIndex]
    if (!beat?.notes || beat.notes.length === 0) continue

    const mapped = beat.notes.map((n) => shiftNoteString(n.string, n.fret, direction, tuning, capo))
    if (mapped.some((t) => t === null)) continue

    const targetStrings = new Set<number>()
    let hasCollision = false
    for (const target of mapped) {
      if (!target || targetStrings.has(target.string)) {
        hasCollision = true
        break
      }
      targetStrings.add(target.string)
    }
    if (hasCollision) continue

    beat.notes = beat.notes.map((note, idx) => ({
      ...note,
      string: mapped[idx]!.string,
      fret: mapped[idx]!.fret
    }))
    beat.notes.sort((a, b) => a.string - b.string)
    shiftedCount += beat.notes.length
  }

  return { lick: next, shiftedCount }
}
