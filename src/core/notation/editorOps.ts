import { shiftNoteString } from '@core/music'
import {
  NOTE_DURATIONS,
  createEmptyBeat,
  createEmptyMeasure,
  type Accidental,
  type Beat,
  type Lick,
  type Measure,
  type NoteDuration,
  type NoteTech
} from '@core/schema'
import { beatQuarterLength, parseTimeSignature } from './rhythm'

export interface EditorCursor {
  measureIndex: number
  beatIndex: number
  string: number
}

export interface MeasureBeatStatus {
  actualQuarters: number
  expectedQuarters: number | null
  status: 'free' | 'ok' | 'under' | 'over'
}

export const MUTUAL_TECH_PAIRS: ReadonlyArray<readonly [NoteTech, NoteTech]> = [
  ['hammer-on', 'pull-off'],
  ['slide-up', 'slide-down'],
  ['bend-half', 'bend-full']
]

const ACCIDENTAL_CYCLE: ReadonlyArray<Accidental | undefined> = [undefined, '#', 'b', 'n']

export function clampCursor(lick: Lick, cursor: EditorCursor): EditorCursor {
  const maxMeasureIdx = Math.max(0, lick.measures.length - 1)
  const measureIndex = Math.max(0, Math.min(cursor.measureIndex, maxMeasureIdx))
  const beatsLen = lick.measures[measureIndex]?.beats.length ?? 0
  const maxBeatIdx = Math.max(0, beatsLen - 1)
  const beatIndex = Math.max(0, Math.min(cursor.beatIndex, maxBeatIdx))
  const string = Math.max(1, Math.min(6, Math.round(cursor.string)))
  return { measureIndex, beatIndex, string }
}

export function getMeasureBeatStatus(
  measure: Measure,
  effectiveTimeSignature: string
): MeasureBeatStatus {
  const actualQuarters = measure.beats.reduce((sum, b) => sum + beatQuarterLength(b), 0)
  const parsed = parseTimeSignature(measure.timeSignature ?? effectiveTimeSignature)
  if (!parsed) {
    return { actualQuarters, expectedQuarters: null, status: 'free' }
  }

  const diff = actualQuarters - parsed.quartersPerMeasure
  if (Math.abs(diff) <= 1e-3) {
    return { actualQuarters, expectedQuarters: parsed.quartersPerMeasure, status: 'ok' }
  }
  return {
    actualQuarters,
    expectedQuarters: parsed.quartersPerMeasure,
    status: diff < 0 ? 'under' : 'over'
  }
}

function ensureEditableLick(lick: Lick, cursor: EditorCursor): { next: Lick; safe: EditorCursor } {
  const next = structuredClone(lick)
  if (next.measures.length === 0) {
    next.measures.push(createEmptyMeasure())
  }
  const safe = clampCursor(next, cursor)
  const measure = next.measures[safe.measureIndex]
  if (measure.beats.length === 0) {
    measure.beats.push(createEmptyBeat('4'))
  }
  return { next, safe: clampCursor(next, safe) }
}

function getBeatAt(lick: Lick, cursor: EditorCursor): Beat | null {
  return lick.measures[cursor.measureIndex]?.beats[cursor.beatIndex] ?? null
}

/**
 * 在当前光标弦位输入或更新品位（0–24），自动清除休止标记并按弦号升序排列。
 */
export function setNoteFret(lick: Lick, cursor: EditorCursor, fret: number): Lick {
  const clampedFret = Math.max(0, Math.min(24, Math.round(fret)))
  const { next, safe } = ensureEditableLick(lick, cursor)
  const beat = getBeatAt(next, safe)
  if (!beat) return next

  delete beat.rest
  const notes = beat.notes ? [...beat.notes] : []
  const existingIdx = notes.findIndex((n) => n.string === safe.string)
  if (existingIdx >= 0) {
    notes[existingIdx] = { ...notes[existingIdx], fret: clampedFret }
  } else {
    notes.push({ string: safe.string, fret: clampedFret })
  }
  notes.sort((a, b) => a.string - b.string)
  beat.notes = notes
  return next
}

/**
 * 删除当前光标处的音符；若该弦位无音符或已是休止拍，则删除当前 Beat（或空小节）。
 */
export function deleteNoteOrBeat(
  lick: Lick,
  cursor: EditorCursor
): { lick: Lick; cursor: EditorCursor } {
  const { next, safe } = ensureEditableLick(lick, cursor)
  const measure = next.measures[safe.measureIndex]
  const beat = measure.beats[safe.beatIndex]
  if (!beat) return { lick: next, cursor: safe }

  const noteIdx = beat.notes?.findIndex((n) => n.string === safe.string) ?? -1
  if (noteIdx >= 0 && beat.notes) {
    beat.notes.splice(noteIdx, 1)
    if (beat.notes.length === 0) {
      delete beat.notes
      beat.rest = true
    }
    return { lick: next, cursor: safe }
  }

  if (measure.beats.length > 1) {
    measure.beats.splice(safe.beatIndex, 1)
    const nextCursor = clampCursor(next, {
      ...safe,
      beatIndex: Math.min(safe.beatIndex, measure.beats.length - 1)
    })
    return { lick: next, cursor: nextCursor }
  }

  if (next.measures.length > 1) {
    next.measures.splice(safe.measureIndex, 1)
    const targetMeasureIdx = Math.max(0, safe.measureIndex - 1)
    const targetBeatsLen = next.measures[targetMeasureIdx]?.beats.length ?? 1
    const nextCursor = clampCursor(next, {
      measureIndex: targetMeasureIdx,
      beatIndex: safe.measureIndex === 0 ? 0 : Math.max(0, targetBeatsLen - 1),
      string: safe.string
    })
    return { lick: next, cursor: nextCursor }
  }

  // 仅剩 1 小节 1 拍时保持为干净休止拍
  delete beat.notes
  delete beat.chord
  beat.rest = true
  return { lick: next, cursor: safe }
}

/**
 * 在当前拍后插入一个新休止拍（继承当前时值）并将光标移至新拍。
 */
export function insertBeatAfter(
  lick: Lick,
  cursor: EditorCursor,
  duration?: NoteDuration
): { lick: Lick; cursor: EditorCursor } {
  const { next, safe } = ensureEditableLick(lick, cursor)
  const measure = next.measures[safe.measureIndex]
  const curBeat = measure.beats[safe.beatIndex]
  const newDuration = duration ?? curBeat?.duration ?? '4'
  measure.beats.splice(safe.beatIndex + 1, 0, createEmptyBeat(newDuration))

  return {
    lick: next,
    cursor: {
      measureIndex: safe.measureIndex,
      beatIndex: safe.beatIndex + 1,
      string: safe.string
    }
  }
}

/**
 * 水平移动光标；当向右越过末尾拍位且开启 autoAppend 时，自动在当前小节补拍或开启新小节。
 */
export function moveCursorHorizontal(
  lick: Lick,
  cursor: EditorCursor,
  delta: -1 | 1,
  options?: {
    autoAppend?: boolean
    effectiveTimeSignature?: string
  }
): { lick: Lick; cursor: EditorCursor } {
  const { next, safe } = ensureEditableLick(lick, cursor)
  const curMeasure = next.measures[safe.measureIndex]

  if (delta === -1) {
    if (safe.beatIndex > 0) {
      return { lick: next, cursor: { ...safe, beatIndex: safe.beatIndex - 1 } }
    }
    if (safe.measureIndex > 0) {
      const prevMeasure = next.measures[safe.measureIndex - 1]
      return {
        lick: next,
        cursor: {
          measureIndex: safe.measureIndex - 1,
          beatIndex: Math.max(0, prevMeasure.beats.length - 1),
          string: safe.string
        }
      }
    }
    return { lick: next, cursor: safe }
  }

  // delta === 1
  if (safe.beatIndex < curMeasure.beats.length - 1) {
    return { lick: next, cursor: { ...safe, beatIndex: safe.beatIndex + 1 } }
  }

  if (safe.measureIndex < next.measures.length - 1) {
    return {
      lick: next,
      cursor: {
        measureIndex: safe.measureIndex + 1,
        beatIndex: 0,
        string: safe.string
      }
    }
  }

  if (!options?.autoAppend) {
    return { lick: next, cursor: safe }
  }

  const ts = options.effectiveTimeSignature ?? '4/4'
  const beatStatus = getMeasureBeatStatus(curMeasure, ts)
  const inheritedDuration = curMeasure.beats[safe.beatIndex]?.duration ?? '4'

  if (beatStatus.status === 'ok' || beatStatus.status === 'over') {
    next.measures.push({ beats: [createEmptyBeat(inheritedDuration)] })
    return {
      lick: next,
      cursor: {
        measureIndex: next.measures.length - 1,
        beatIndex: 0,
        string: safe.string
      }
    }
  }

  curMeasure.beats.push(createEmptyBeat(inheritedDuration))
  return {
    lick: next,
    cursor: {
      measureIndex: safe.measureIndex,
      beatIndex: curMeasure.beats.length - 1,
      string: safe.string
    }
  }
}

/**
 * 修改当前 Beat 时值（更长 / 更短 / 指定时值）。
 */
export function changeBeatDuration(
  lick: Lick,
  cursor: EditorCursor,
  change: 'shorter' | 'longer' | NoteDuration
): Lick {
  const { next, safe } = ensureEditableLick(lick, cursor)
  const beat = getBeatAt(next, safe)
  if (!beat) return next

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
  return next
}

/**
 * 切换 Beat 的附点、三连音或休止符状态。
 */
export function toggleBeatFlag(
  lick: Lick,
  cursor: EditorCursor,
  flag: 'dotted' | 'triplet' | 'rest'
): Lick {
  const { next, safe } = ensureEditableLick(lick, cursor)
  const beat = getBeatAt(next, safe)
  if (!beat) return next

  if (flag === 'dotted') {
    if (beat.dotted) {
      delete beat.dotted
    } else {
      beat.dotted = true
    }
  } else if (flag === 'triplet') {
    if (beat.triplet) {
      delete beat.triplet
    } else {
      beat.triplet = true
    }
  } else if (flag === 'rest') {
    if (beat.rest) {
      delete beat.rest
    } else {
      beat.rest = true
      delete beat.notes
    }
  }
  return next
}

/**
 * 切换当前音符的吉他技巧记号（自动处理互斥技巧对）。
 */
export function toggleNoteTech(lick: Lick, cursor: EditorCursor, tech: NoteTech): Lick {
  const { next, safe } = ensureEditableLick(lick, cursor)
  const beat = getBeatAt(next, safe)
  const note = beat?.notes?.find((n) => n.string === safe.string)
  if (!note) return next

  const current = note.tech ? [...note.tech] : []
  const exists = current.includes(tech)

  if (exists) {
    const remaining = current.filter((t) => t !== tech)
    if (remaining.length > 0) {
      note.tech = remaining
    } else {
      delete note.tech
    }
    return next
  }

  let filtered = current
  for (const [a, b] of MUTUAL_TECH_PAIRS) {
    if (tech === a) filtered = filtered.filter((t) => t !== b)
    if (tech === b) filtered = filtered.filter((t) => t !== a)
  }
  filtered.push(tech)
  note.tech = filtered
  return next
}

/**
 * 切换当前音符的延音线 (Tie)。
 */
export function toggleNoteTie(lick: Lick, cursor: EditorCursor): Lick {
  const { next, safe } = ensureEditableLick(lick, cursor)
  const beat = getBeatAt(next, safe)
  const note = beat?.notes?.find((n) => n.string === safe.string)
  if (!note) return next

  if (note.tie) {
    delete note.tie
  } else {
    note.tie = true
  }
  return next
}

/**
 * 循环切换当前音符的强制等音记号（自动 -> # -> b -> ♮ -> 自动）。
 */
export function cycleNoteAccidental(lick: Lick, cursor: EditorCursor): Lick {
  const { next, safe } = ensureEditableLick(lick, cursor)
  const beat = getBeatAt(next, safe)
  const note = beat?.notes?.find((n) => n.string === safe.string)
  if (!note) return next

  const idx = ACCIDENTAL_CYCLE.indexOf(note.accidental)
  const nextAcc = ACCIDENTAL_CYCLE[(idx + 1) % ACCIDENTAL_CYCLE.length]
  if (nextAcc) {
    note.accidental = nextAcc
  } else {
    delete note.accidental
  }
  return next
}

/**
 * 设置或清除当前 Beat 的和弦标记。
 */
export function setBeatChord(
  lick: Lick,
  cursor: EditorCursor,
  chord: string | undefined
): Lick {
  const { next, safe } = ensureEditableLick(lick, cursor)
  const beat = getBeatAt(next, safe)
  if (!beat) return next

  const trimmed = chord?.trim()
  if (trimmed) {
    beat.chord = trimmed
  } else {
    delete beat.chord
  }
  return next
}

/**
 * 将当前光标处的音符一键同音高移动到相邻弦（Option + ↑/↓）。
 * 若目标弦已有音符、不存在或品位超出 0–24 范围，则返回 shifted: false。
 */
export function shiftCursorNoteString(
  lick: Lick,
  cursor: EditorCursor,
  direction: 'up' | 'down',
  tuning: readonly string[],
  capo = 0
): { lick: Lick; cursor: EditorCursor; shifted: boolean } {
  const { next, safe } = ensureEditableLick(lick, cursor)
  const beat = getBeatAt(next, safe)
  if (!beat?.notes) {
    return { lick: next, cursor: safe, shifted: false }
  }

  const noteIdx = beat.notes.findIndex((n) => n.string === safe.string)
  if (noteIdx < 0) {
    return { lick: next, cursor: safe, shifted: false }
  }

  const currentNote = beat.notes[noteIdx]
  const target = shiftNoteString(currentNote.string, currentNote.fret, direction, tuning, capo)
  if (!target) {
    return { lick: next, cursor: safe, shifted: false }
  }

  const occupied = beat.notes.some((n, idx) => idx !== noteIdx && n.string === target.string)
  if (occupied) {
    return { lick: next, cursor: safe, shifted: false }
  }

  beat.notes[noteIdx] = {
    ...currentNote,
    string: target.string,
    fret: target.fret
  }
  beat.notes.sort((a, b) => a.string - b.string)

  return {
    lick: next,
    cursor: { ...safe, string: target.string },
    shifted: true
  }
}

/**
 * 在指定小节后（或末尾）插入一个小节，并将光标定位到新小节第 1 拍。
 */
export function addMeasure(
  lick: Lick,
  afterMeasureIndex?: number
): { lick: Lick; cursor: EditorCursor } {
  const next = structuredClone(lick)
  const insertIdx =
    afterMeasureIndex === undefined
      ? next.measures.length
      : Math.max(0, Math.min(next.measures.length, afterMeasureIndex + 1))

  next.measures.splice(insertIdx, 0, createEmptyMeasure())
  return {
    lick: next,
    cursor: { measureIndex: insertIdx, beatIndex: 0, string: 1 }
  }
}

/**
 * 删除指定小节（若仅剩 1 小节则重置为空小节）。
 */
export function deleteMeasure(
  lick: Lick,
  measureIndex: number
): { lick: Lick; cursor: EditorCursor } {
  const next = structuredClone(lick)
  if (next.measures.length <= 1) {
    next.measures = [createEmptyMeasure()]
    return {
      lick: next,
      cursor: { measureIndex: 0, beatIndex: 0, string: 1 }
    }
  }

  const safeIdx = Math.max(0, Math.min(measureIndex, next.measures.length - 1))
  next.measures.splice(safeIdx, 1)
  const targetIdx = Math.min(safeIdx, next.measures.length - 1)
  return {
    lick: next,
    cursor: clampCursor(next, { measureIndex: targetIdx, beatIndex: 0, string: 1 })
  }
}
