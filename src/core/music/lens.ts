import { Note } from 'tonal'
import type {
  Accidental,
  EffectiveLickSettings,
  Lick,
  NoteTech
} from '@core/schema'
import {
  expandActiveChords,
  getChordToneRole,
  getScaleDegree,
  type IntervalCategory
} from './intervals'
import { spellMidiInKey } from './keyAndStaff'
import { fretToMidi } from './pitch'
import {
  computeAutoFretWindow,
  getChordNotesOnFretboard,
  getScaleNotesOnFretboard,
  getScalePitchClasses,
  matchScales,
  type FretChordPoint,
  type FretScalePoint,
  type ScaleMatchResult
} from './scales'

export type NoteDisplayMode = 'fret' | 'note' | 'degree' | 'chordTone'

export interface MeasureRange {
  startMeasure: number
  endMeasure: number
}

export interface BeatRange {
  start: { measure: number; beat: number }
  end: { measure: number; beat: number }
}

export interface ScopedLickNote {
  measureIndex: number
  beatIndex: number
  string: number
  fret: number
  midi: number
  activeChord?: string
  accidental?: Accidental
  isMuted: boolean
  orderIndex: number
}

export interface ResolvedNoteDisplay {
  text: string
  category: IntervalCategory
  isChordTone?: boolean
  midi: number
}

export interface FretboardAnalysis {
  scopedNotes: ScopedLickNote[]
  autoWindow: { min: number; max: number }
  visibleRange: { minFret: number; maxFret: number }
  isFullView: boolean
  activeChord: string | null
  scaleMatches: ScaleMatchResult[]
  activeScale: { root: string; name: string } | null
  scalePoints: FretScalePoint[]
  chordPoints: FretChordPoint[]
  outsideNoteKeys: Set<string>
}

/**
 * 收集整条乐句（或局部小节 / 拍位区间）内的所有音符及其上下文和弦、MIDI 音高与出现序号。
 */
export function collectScopeNotes(
  lick: Lick,
  effective: EffectiveLickSettings,
  range?: MeasureRange | BeatRange | null
): ScopedLickNote[] {
  if (lick.measures.length === 0) return []

  const maxIdx = lick.measures.length - 1
  const isBeatRange = Boolean(range && 'start' in range)
  const startMeasure = range
    ? isBeatRange
      ? Math.max(0, Math.min((range as BeatRange).start.measure, maxIdx))
      : Math.max(0, Math.min((range as MeasureRange).startMeasure, maxIdx))
    : 0
  const endMeasure = range
    ? isBeatRange
      ? Math.max(startMeasure, Math.min((range as BeatRange).end.measure, maxIdx))
      : Math.max(startMeasure, Math.min((range as MeasureRange).endMeasure, maxIdx))
    : maxIdx

  const expandedChords = expandActiveChords(lick.measures)
  const result: ScopedLickNote[] = []
  let orderIndex = 1

  for (let mIdx = startMeasure; mIdx <= endMeasure; mIdx++) {
    const measure = lick.measures[mIdx]
    const chords = expandedChords[mIdx] ?? []
    const lastBeatIdx = measure.beats.length - 1
    if (lastBeatIdx < 0) continue

    const beatStart =
      isBeatRange && mIdx === startMeasure
        ? Math.max(0, Math.min((range as BeatRange).start.beat, lastBeatIdx))
        : 0
    const beatEnd =
      isBeatRange && mIdx === endMeasure
        ? Math.max(beatStart, Math.min((range as BeatRange).end.beat, lastBeatIdx))
        : lastBeatIdx

    for (let bIdx = beatStart; bIdx <= beatEnd; bIdx++) {
      const beat = measure.beats[bIdx]
      if (beat.rest || !beat.notes || beat.notes.length === 0) continue

      const activeChord = chords[bIdx]
      for (const note of beat.notes) {
        const midi = fretToMidi(note.string, note.fret, effective.tuning, effective.capo)
        result.push({
          measureIndex: mIdx,
          beatIndex: bIdx,
          string: note.string,
          fret: note.fret,
          midi,
          activeChord,
          accidental: note.accidental,
          isMuted: note.tech?.includes('mute') ?? false,
          orderIndex: orderIndex++
        })
      }
    }
  }

  return result
}

/**
 * 按当前显示维度（品位 / 音名 / 级数 / 动态和弦音）解析单个音符的标签与音程语义分类。
 */
export function resolveNoteDisplay(
  note: {
    string: number
    fret: number
    accidental?: Accidental
    tech?: NoteTech[]
  },
  activeChord: string | undefined,
  effective: EffectiveLickSettings,
  displayMode: NoteDisplayMode
): ResolvedNoteDisplay {
  const midi = fretToMidi(note.string, note.fret, effective.tuning, effective.capo)
  if (note.tech?.includes('mute')) {
    return { text: 'x', category: 'chromatic', midi }
  }

  const degreeInfo = getScaleDegree(midi, effective.key)
  const chordInfo = activeChord ? getChordToneRole(midi, activeChord) : null

  let text: string
  switch (displayMode) {
    case 'fret':
      text = String(note.fret)
      break
    case 'note':
      text = spellMidiInKey(midi, effective.key, note.accidental).pitchClass
      break
    case 'degree':
      text = degreeInfo.label
      break
    case 'chordTone':
      text = chordInfo?.label ?? degreeInfo.label
      break
  }

  const category =
    displayMode === 'chordTone' && chordInfo ? chordInfo.category : degreeInfo.category

  return {
    text,
    category,
    isChordTone: chordInfo?.isChordTone,
    midi
  }
}

/**
 * 对当前乐句（或选中局部小节 / Cell 拍位范围）执行完整的指板把位、音阶匹配与三层叠加点位分析。
 */
export function analyzeFretboardScope(
  lick: Lick,
  effective: EffectiveLickSettings,
  options?: {
    range?: MeasureRange | null
    beatRange?: BeatRange | null
    scopeScale?: { root: string; name: string } | null
    useAutoScale?: boolean
    selectedChord?: string | null
    maxFullFret?: number
  }
): FretboardAnalysis {
  const scopeRange = options?.beatRange ?? options?.range ?? null
  const allScoped = collectScopeNotes(lick, effective, scopeRange)
  const playableNotes = allScoped.filter((n) => !n.isMuted)
  const autoWindow = computeAutoFretWindow(playableNotes)

  const maxFullFret = options?.maxFullFret ?? 22
  const fw = lick.fretWindow ?? { mode: 'auto' }
  let visibleRange: { minFret: number; maxFret: number }
  let isFullView = false

  if (fw.mode === 'full') {
    visibleRange = { minFret: 0, maxFret: maxFullFret }
    isFullView = true
  } else if (fw.mode === 'manual') {
    visibleRange = { minFret: fw.min, maxFret: fw.max }
  } else {
    visibleRange = { minFret: autoWindow.min, maxFret: autoWindow.max }
  }

  const activeChord =
    options?.selectedChord ??
    playableNotes.find((n) => n.activeChord)?.activeChord ??
    allScoped.find((n) => n.activeChord)?.activeChord ??
    null

  const chordHints: string[] = []
  for (const n of allScoped) {
    if (n.activeChord && !chordHints.includes(n.activeChord)) {
      chordHints.push(n.activeChord)
    }
  }

  const scaleMatches = matchScales({
    notes: playableNotes.map((n) => ({ midi: n.midi })),
    keyHint: effective.key,
    chordHints,
    limit: 8
  })

  const activeScale =
    options?.scopeScale?.root && options?.scopeScale?.name
      ? { root: options.scopeScale.root.trim(), name: options.scopeScale.name.trim() }
      : options?.useAutoScale
        ? scaleMatches[0]
          ? { root: scaleMatches[0].root, name: scaleMatches[0].name }
          : null
        : lick.scale?.root && lick.scale?.name
          ? { root: lick.scale.root.trim(), name: lick.scale.name.trim() }
          : scaleMatches[0]
            ? { root: scaleMatches[0].root, name: scaleMatches[0].name }
            : null

  const scalePoints = activeScale
    ? getScaleNotesOnFretboard(
        activeScale.root,
        activeScale.name,
        effective.tuning,
        effective.capo,
        visibleRange
      )
    : []

  const chordPoints = activeChord
    ? getChordNotesOnFretboard(
        activeChord,
        effective.tuning,
        effective.capo,
        visibleRange
      )
    : []

  const outsideNoteKeys = new Set<string>()
  if (activeScale) {
    const scalePcs = getScalePitchClasses(activeScale.root, activeScale.name)
    const scaleChromas = new Set<number>()
    for (const pc of scalePcs) {
      const c = Note.chroma(pc)
      if (c !== undefined) scaleChromas.add(c)
    }
    if (scaleChromas.size > 0) {
      for (const n of playableNotes) {
        const chroma = ((n.midi % 12) + 12) % 12
        if (!scaleChromas.has(chroma)) {
          outsideNoteKeys.add(`${n.string}:${n.fret}`)
        }
      }
    }
  }

  return {
    scopedNotes: playableNotes,
    autoWindow,
    visibleRange,
    isFullView,
    activeChord,
    scaleMatches,
    activeScale,
    scalePoints,
    chordPoints,
    outsideNoteKeys
  }
}
