import { Chord, Note } from 'tonal'
import type { Measure } from '@core/schema'
import { parseKeySignature } from './keyAndStaff'

export type IntervalCategory = 'root' | 'guide' | 'fifth' | 'tension' | 'chromatic'

export interface ScaleDegreeInfo {
  label: string
  semitones: number
  inKey: boolean
  category: IntervalCategory
}

export interface ChordToneInfo {
  label: string
  chordRoot: string
  chordSymbol: string
  isChordTone: boolean
  category: IntervalCategory
}

/**
 * 计算 MIDI 音高在指定调性中的调内级数（1, b3, 4, 5, b7 等）。
 */
export function getScaleDegree(midi: number, keyStr: string): ScaleDegreeInfo {
  const keyInfo = parseKeySignature(keyStr)
  const chroma = ((midi % 12) + 12) % 12
  const semitones = (chroma - keyInfo.tonicChroma + 12) % 12
  const inKey = keyInfo.scalePitchClasses.some((pc) => Note.chroma(pc) === chroma)

  let label: string
  let category: IntervalCategory

  switch (semitones) {
    case 0:
      label = '1'
      category = 'root'
      break
    case 1:
      label = 'b2'
      category = inKey ? 'tension' : 'chromatic'
      break
    case 2:
      label = '2'
      category = inKey ? 'tension' : 'chromatic'
      break
    case 3:
      label = 'b3'
      category = inKey ? 'guide' : 'chromatic'
      break
    case 4:
      label = '3'
      category = inKey ? 'guide' : 'chromatic'
      break
    case 5:
      label = '4'
      category = inKey ? 'tension' : 'chromatic'
      break
    case 6:
      label = keyInfo.mode === 'minor' ? 'b5' : '#4'
      category = 'chromatic'
      break
    case 7:
      label = '5'
      category = 'fifth'
      break
    case 8:
      label = keyInfo.mode === 'minor' ? 'b6' : '#5'
      category = inKey ? 'tension' : 'chromatic'
      break
    case 9:
      label = '6'
      category = inKey ? 'tension' : 'chromatic'
      break
    case 10:
      label = 'b7'
      category = inKey ? 'guide' : 'chromatic'
      break
    case 11:
      label = '7'
      category = inKey ? 'guide' : 'chromatic'
      break
    default:
      label = '1'
      category = 'root'
  }

  return { label, semitones, inKey, category }
}

/**
 * 展开整条乐句各小节/各拍当前生效的和弦上下文（beat.chord 向后延续直到出现下一个和弦）。
 */
export function expandActiveChords(
  measures: readonly Measure[]
): Array<Array<string | undefined>> {
  let activeChord: string | undefined
  return measures.map((measure) =>
    measure.beats.map((beat) => {
      if (beat.chord && beat.chord.trim().length > 0) {
        activeChord = beat.chord.trim()
      }
      return activeChord
    })
  )
}

/**
 * 计算 MIDI 音高在给定和弦上下文下的和弦内音/延伸音角色（R, b3, 3, 5, b7, 9, #11, 13 等）。
 */
export function getChordToneRole(midi: number, chordSymbol: string): ChordToneInfo | null {
  const symbol = chordSymbol.trim()
  if (!symbol) return null

  const chord = Chord.get(symbol)
  if (!chord.tonic) {
    return null
  }

  const rootChroma = Note.chroma(chord.tonic)
  if (rootChroma === undefined) {
    return null
  }

  const midiChroma = ((midi % 12) + 12) % 12
  const semitones = (midiChroma - rootChroma + 12) % 12
  const isChordTone = chord.notes.some((n) => Note.chroma(n) === midiChroma)

  const intervals = chord.intervals
  const hasThird = intervals.some((i) => i.startsWith('3'))
  const hasMajorThird = intervals.includes('3M')
  const hasMinorThird = intervals.includes('3m')
  const hasSus2 = intervals.includes('2M') && !hasThird
  const hasSus4 = intervals.includes('4P') && !hasThird
  const hasDim5 = intervals.includes('5d') && !intervals.includes('5P')
  const hasAug5 = intervals.includes('5A') && !intervals.includes('5P')
  const hasSeventhOrExt = intervals.some(
    (i) =>
      i === '7m' ||
      i === '7M' ||
      i === '7d' ||
      i.startsWith('9') ||
      i.startsWith('11') ||
      i.startsWith('13')
  )
  const has6OrDim7 =
    (intervals.includes('6M') || intervals.includes('7d')) &&
    !intervals.includes('7m') &&
    !intervals.includes('7M')

  let label: string
  let category: IntervalCategory

  switch (semitones) {
    case 0:
      label = 'R'
      category = 'root'
      break
    case 1:
      label = 'b9'
      category = 'tension'
      break
    case 2:
      if (hasSus2) {
        label = '2'
        category = 'guide'
      } else if (hasSeventhOrExt) {
        label = '9'
        category = 'tension'
      } else {
        label = '2'
        category = 'tension'
      }
      break
    case 3:
      if (hasMajorThird && !hasMinorThird) {
        label = '#9'
        category = 'tension'
      } else {
        label = 'b3'
        category = 'guide'
      }
      break
    case 4:
      label = '3'
      category = 'guide'
      break
    case 5:
      if (hasSus4) {
        label = '4'
        category = 'guide'
      } else if (hasSeventhOrExt) {
        label = '11'
        category = 'tension'
      } else {
        label = '4'
        category = 'tension'
      }
      break
    case 6:
      if (hasDim5) {
        label = 'b5'
        category = 'fifth'
      } else {
        label = '#11'
        category = 'tension'
      }
      break
    case 7:
      label = '5'
      category = 'fifth'
      break
    case 8:
      if (hasAug5) {
        label = '#5'
        category = 'fifth'
      } else {
        label = 'b13'
        category = 'tension'
      }
      break
    case 9:
      if (has6OrDim7) {
        label = '6'
        category = 'guide'
      } else if (hasSeventhOrExt) {
        label = '13'
        category = 'tension'
      } else {
        label = '6'
        category = 'tension'
      }
      break
    case 10:
      label = 'b7'
      category = 'guide'
      break
    case 11:
      label = '7'
      category = 'guide'
      break
    default:
      label = 'R'
      category = 'root'
  }

  return {
    label,
    chordRoot: chord.tonic,
    chordSymbol: symbol,
    isChordTone,
    category
  }
}
