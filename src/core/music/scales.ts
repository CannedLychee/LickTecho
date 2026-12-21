import { Chord, Note, Scale } from 'tonal'
import { getChordToneRole, type IntervalCategory } from './intervals'
import { parseKeySignature } from './keyAndStaff'
import { MAX_FRET, getStringOpenMidi } from './pitch'

export interface GuitarScaleDef {
  name: string
  label: string
  tonalName: string
  preferenceBonus: number
}

export const GUITAR_SCALES: readonly GuitarScaleDef[] = [
  { name: 'minor pentatonic', label: '小调五声音阶 (Minor Pentatonic)', tonalName: 'minor pentatonic', preferenceBonus: 6 },
  { name: 'major pentatonic', label: '大调五声音阶 (Major Pentatonic)', tonalName: 'major pentatonic', preferenceBonus: 5 },
  { name: 'blues', label: '布鲁斯音阶 (Blues)', tonalName: 'blues', preferenceBonus: 5 },
  { name: 'major', label: '自然大调 (Major)', tonalName: 'major', preferenceBonus: 6 },
  { name: 'minor', label: '自然小调 (Natural Minor)', tonalName: 'minor', preferenceBonus: 5 },
  { name: 'dorian', label: '多利亚调式 (Dorian)', tonalName: 'dorian', preferenceBonus: 4 },
  { name: 'mixolydian', label: '混合利底亚调式 (Mixolydian)', tonalName: 'mixolydian', preferenceBonus: 4 },
  { name: 'lydian', label: '利底亚调式 (Lydian)', tonalName: 'lydian', preferenceBonus: 2 },
  { name: 'phrygian', label: '弗里吉亚调式 (Phrygian)', tonalName: 'phrygian', preferenceBonus: 1 },
  { name: 'harmonic minor', label: '和声小调 (Harmonic Minor)', tonalName: 'harmonic minor', preferenceBonus: 2 },
  { name: 'melodic minor', label: '旋律小调 (Melodic Minor)', tonalName: 'melodic minor', preferenceBonus: 1 },
  { name: 'locrian', label: '洛克里亚调式 (Locrian)', tonalName: 'locrian', preferenceBonus: 0 },
  { name: 'lydian dominant', label: '利底亚属音阶 (Lydian Dominant)', tonalName: 'lydian dominant', preferenceBonus: 1 },
  { name: 'altered', label: '变化属音阶 (Altered)', tonalName: 'altered', preferenceBonus: 0 }
]

export interface FretScalePoint {
  string: number
  fret: number
  midi: number
  pitchClass: string
  interval: string
  isRoot: boolean
}

export interface FretChordPoint {
  string: number
  fret: number
  midi: number
  label: string
  isRoot: boolean
  category: IntervalCategory
}

export interface ScaleMatchResult {
  root: string
  name: string
  label: string
  coverage: number
  matchedNotes: number
  totalNotes: number
  outsidePitchClasses: number
  score: number
}

const SHARP_ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const
const FLAT_ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const

/**
 * 获取指定根音与音阶名称的音级数组（如 ['A', 'C', 'D', 'E', 'G']）。
 */
export function getScalePitchClasses(root: string, scaleName: string): string[] {
  const scale = Scale.get(`${root.trim()} ${scaleName.trim()}`)
  return [...scale.notes]
}

/**
 * 计算指定音阶在指板给定品位区间内的所有落点。
 */
export function getScaleNotesOnFretboard(
  root: string,
  scaleName: string,
  tuning: readonly string[],
  capo = 0,
  range: { minFret: number; maxFret: number } = { minFret: 0, maxFret: MAX_FRET }
): FretScalePoint[] {
  const scale = Scale.get(`${root.trim()} ${scaleName.trim()}`)
  if (scale.empty || scale.notes.length === 0) return []

  const rootChroma = Note.chroma(root.trim())
  const chromaMap = new Map<number, { pitchClass: string; interval: string }>()
  for (let i = 0; i < scale.notes.length; i++) {
    const pc = scale.notes[i]
    const chroma = Note.chroma(pc)
    if (chroma !== undefined) {
      chromaMap.set(chroma, {
        pitchClass: pc,
        interval: scale.intervals[i] ?? ''
      })
    }
  }

  const points: FretScalePoint[] = []
  for (let stringNum = 1; stringNum <= 6; stringNum++) {
    const openMidi = getStringOpenMidi(stringNum, tuning, capo)
    for (let fret = range.minFret; fret <= range.maxFret; fret++) {
      const midi = openMidi + fret
      const chroma = ((midi % 12) + 12) % 12
      const match = chromaMap.get(chroma)
      if (match) {
        points.push({
          string: stringNum,
          fret,
          midi,
          pitchClass: match.pitchClass,
          interval: match.interval,
          isRoot: chroma === rootChroma
        })
      }
    }
  }

  return points
}

/**
 * 计算指定和弦在指板给定品位区间内的所有和弦内音落点。
 */
export function getChordNotesOnFretboard(
  chordSymbol: string,
  tuning: readonly string[],
  capo = 0,
  range: { minFret: number; maxFret: number } = { minFret: 0, maxFret: MAX_FRET }
): FretChordPoint[] {
  const chord = Chord.get(chordSymbol.trim())
  if (!chord.tonic || chord.notes.length === 0) return []

  const chordChromas = new Set<number>()
  for (const n of chord.notes) {
    const c = Note.chroma(n)
    if (c !== undefined) chordChromas.add(c)
  }

  const points: FretChordPoint[] = []
  for (let stringNum = 1; stringNum <= 6; stringNum++) {
    const openMidi = getStringOpenMidi(stringNum, tuning, capo)
    for (let fret = range.minFret; fret <= range.maxFret; fret++) {
      const midi = openMidi + fret
      const chroma = ((midi % 12) + 12) % 12
      if (!chordChromas.has(chroma)) continue

      const role = getChordToneRole(midi, chordSymbol)
      if (!role) continue

      points.push({
        string: stringNum,
        fret,
        midi,
        label: role.label,
        isRoot: role.category === 'root',
        category: role.category
      })
    }
  }

  return points
}

/**
 * 根据乐句/选区实际弹到的品位，自动计算合手的把位聚焦窗口。
 */
export function computeAutoFretWindow(
  notes: ReadonlyArray<{ fret: number }>,
  options?: { pad?: number; minSpan?: number; maxFret?: number }
): { min: number; max: number } {
  const pad = options?.pad ?? 1
  const minSpan = options?.minSpan ?? 5
  const maxFretLimit = options?.maxFret ?? MAX_FRET

  if (notes.length === 0) {
    return { min: 0, max: Math.min(maxFretLimit, minSpan) }
  }

  const fretted = notes.filter((n) => n.fret > 0).map((n) => n.fret)
  let baseMin: number
  let baseMax: number

  if (fretted.length > 0 && Math.min(...fretted) >= 4) {
    // 把位较高时，偶发空弦不把整个把位窗口拉回 0 品
    baseMin = Math.min(...fretted)
    baseMax = Math.max(...fretted)
  } else {
    const allFrets = notes.map((n) => n.fret)
    baseMin = Math.min(...allFrets)
    baseMax = Math.max(...allFrets)
  }

  let min = Math.max(0, baseMin - pad)
  let max = Math.min(maxFretLimit, baseMax + pad)

  if (max - min < minSpan) {
    const needed = minSpan - (max - min)
    const addRight = Math.min(maxFretLimit - max, Math.ceil(needed / 2))
    max += addRight
    const remaining = minSpan - (max - min)
    min = Math.max(0, min - remaining)
    if (max - min < minSpan) {
      max = Math.min(maxFretLimit, min + minSpan)
    }
  }

  return { min, max }
}

/**
 * 智能音阶匹配推荐（Scale Matcher）：根据输入音符集合按覆盖率、外音惩罚与调性/和弦根音匹配评分排序。
 */
export function matchScales(input: {
  notes: ReadonlyArray<{ midi: number; weight?: number }>
  keyHint?: string
  chordHints?: string[]
  limit?: number
}): ScaleMatchResult[] {
  const limit = input.limit ?? 8
  if (input.notes.length === 0) return []

  const keyInfo = input.keyHint ? parseKeySignature(input.keyHint) : null
  const roots = keyInfo?.preferFlats ? FLAT_ROOTS : SHARP_ROOTS

  const chordRootChromas: number[] = []
  for (const symbol of input.chordHints ?? []) {
    const chord = Chord.get(symbol.trim())
    if (chord.tonic) {
      const c = Note.chroma(chord.tonic)
      if (c !== undefined && !chordRootChromas.includes(c)) {
        chordRootChromas.push(c)
      }
    }
  }

  const chromaWeights = new Map<number, number>()
  let totalWeight = 0
  for (const item of input.notes) {
    const w = item.weight ?? 1
    const chroma = ((item.midi % 12) + 12) % 12
    chromaWeights.set(chroma, (chromaWeights.get(chroma) ?? 0) + w)
    totalWeight += w
  }

  const results: ScaleMatchResult[] = []

  for (const root of roots) {
    const rootChroma = Note.chroma(root) ?? 0

    for (const def of GUITAR_SCALES) {
      const scale = Scale.get(`${root} ${def.tonalName}`)
      if (scale.empty || scale.notes.length === 0) continue

      const scaleChromas = new Set<number>()
      for (const pc of scale.notes) {
        const c = Note.chroma(pc)
        if (c !== undefined) scaleChromas.add(c)
      }

      let matchedWeight = 0
      let outsidePitchClasses = 0
      for (const [chroma, w] of chromaWeights.entries()) {
        if (scaleChromas.has(chroma)) {
          matchedWeight += w
        } else {
          outsidePitchClasses++
        }
      }

      let matchedNotes = 0
      for (const item of input.notes) {
        const c = ((item.midi % 12) + 12) % 12
        if (scaleChromas.has(c)) matchedNotes++
      }

      const coverage = totalWeight > 0 ? matchedWeight / totalWeight : 0
      const rootKeyBonus = keyInfo && rootChroma === keyInfo.tonicChroma ? 18 : 0

      let rootChordBonus = 0
      if (chordRootChromas.length > 0) {
        if (rootChroma === chordRootChromas[0]) {
          rootChordBonus = 12
        } else if (chordRootChromas.includes(rootChroma)) {
          rootChordBonus = 6
        }
      }

      // 同样 100% 覆盖时，音数更凝练的音阶（如五声音阶/布鲁斯）略高于更宽泛音阶
      const compactnessBonus = (8 - scaleChromas.size) * 1.5
      const score =
        coverage * 100 -
        outsidePitchClasses * 15 +
        rootKeyBonus +
        rootChordBonus +
        def.preferenceBonus +
        compactnessBonus

      results.push({
        root,
        name: def.name,
        label: def.label,
        coverage: Number(coverage.toFixed(4)),
        matchedNotes,
        totalNotes: input.notes.length,
        outsidePitchClasses,
        score: Number(score.toFixed(2))
      })
    }
  }

  results.sort((a, b) => b.score - a.score)
  return results.slice(0, limit)
}
