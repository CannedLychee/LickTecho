import { Key, Note } from 'tonal'
import type { Accidental, Measure } from '@core/schema'
import { fretToMidi } from './pitch'

export type NoteLetter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'
export type PitchAccidental = '' | '#' | 'b'

export interface KeySignatureInfo {
  tonic: string
  mode: 'major' | 'minor'
  alteration: number
  preferFlats: boolean
  keyAccidentals: Partial<Record<NoteLetter, '#' | 'b'>>
  scalePitchClasses: string[]
  tonicChroma: number
}

export interface SpelledPitch {
  midi: number
  letter: NoteLetter
  accidental: PitchAccidental
  octave: number
  pitchClass: string
  fullName: string
}

export interface ResolvedStaffNote {
  string: number
  fret: number
  actualMidi: number
  writtenMidi: number
  soundingPitch: SpelledPitch
  writtenPitch: SpelledPitch
  staffStep: number
  ledgerLines: number[]
  displayedAccidental: Accidental | null
  tie?: boolean
}

const SHARP_ORDER: readonly NoteLetter[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
const FLAT_ORDER: readonly NoteLetter[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F']

const LETTER_CHROMA: Record<NoteLetter, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11
}

const LETTER_DIATONIC_INDEX: Record<NoteLetter, number> = {
  C: 0,
  D: 1,
  E: 2,
  F: 3,
  G: 4,
  A: 5,
  B: 6
}

const SHARP_CHROMATIC: readonly string[] = [
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'
]
const FLAT_CHROMATIC: readonly string[] = [
  'C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'
]

const PREFERRED_SHARP_LETTERS: readonly NoteLetter[] = ['C', 'D', 'F', 'G', 'A', 'E', 'B']
const PREFERRED_FLAT_LETTERS: readonly NoteLetter[] = ['D', 'E', 'G', 'A', 'B', 'C', 'F']
const NATURAL_LETTERS: readonly NoteLetter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B']

function splitPitchClass(pc: string): { letter: NoteLetter; accidental: PitchAccidental } {
  const letter = pc[0].toUpperCase() as NoteLetter
  const accRaw = pc.slice(1)
  const accidental: PitchAccidental = accRaw === '#' ? '#' : accRaw === 'b' ? 'b' : ''
  return { letter, accidental }
}

function buildSpelledPitch(midi: number, letter: NoteLetter, accidental: PitchAccidental): SpelledPitch {
  const accOffset = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0
  const octave = Math.floor((midi - accOffset) / 12) - 1
  const pitchClass = `${letter}${accidental}`
  return {
    midi,
    letter,
    accidental,
    octave,
    pitchClass,
    fullName: `${pitchClass}${octave}`
  }
}

/**
 * 解析调性字符串（如 "C major"、"A minor"、"Eb major"、"F#m"、"G"），返回调号升降表与顺阶音级。
 */
export function parseKeySignature(keyStr: string): KeySignatureInfo {
  const trimmed = keyStr.trim()
  let tonic = 'C'
  let mode: 'major' | 'minor' = 'major'

  const wordMatch = /^([A-Ga-g][#b]?)\s*(major|maj|minor|min|m)?$/i.exec(trimmed)
  if (wordMatch) {
    const rawTonic = wordMatch[1]
    tonic = rawTonic[0].toUpperCase() + rawTonic.slice(1)
    const suffix = wordMatch[2]?.toLowerCase()
    if (suffix === 'minor' || suffix === 'min' || suffix === 'm') {
      mode = 'minor'
    }
  }

  const keyAccidentals: Partial<Record<NoteLetter, '#' | 'b'>> = {}

  if (mode === 'minor') {
    const minor = Key.minorKey(tonic)
    if (!minor.tonic) {
      return parseKeySignature('C major')
    }
    const alt = minor.alteration
    if (alt > 0) {
      for (let i = 0; i < Math.min(alt, 7); i++) {
        keyAccidentals[SHARP_ORDER[i]] = '#'
      }
    } else if (alt < 0) {
      for (let i = 0; i < Math.min(Math.abs(alt), 7); i++) {
        keyAccidentals[FLAT_ORDER[i]] = 'b'
      }
    }
    return {
      tonic: minor.tonic,
      mode: 'minor',
      alteration: alt,
      preferFlats: alt < 0 || tonic.includes('b'),
      keyAccidentals,
      scalePitchClasses: [...minor.natural.scale],
      tonicChroma: Note.chroma(minor.tonic) ?? 0
    }
  }

  const major = Key.majorKey(tonic)
  if (!major.tonic) {
    return parseKeySignature('C major')
  }
  const alt = major.alteration
  if (alt > 0) {
    for (let i = 0; i < Math.min(alt, 7); i++) {
      keyAccidentals[SHARP_ORDER[i]] = '#'
    }
  } else if (alt < 0) {
    for (let i = 0; i < Math.min(Math.abs(alt), 7); i++) {
      keyAccidentals[FLAT_ORDER[i]] = 'b'
    }
  }
  return {
    tonic: major.tonic,
    mode: 'major',
    alteration: alt,
    preferFlats: alt < 0 || tonic.includes('b'),
    keyAccidentals,
    scalePitchClasses: [...major.scale],
    tonicChroma: Note.chroma(major.tonic) ?? 0
  }
}

/**
 * 结合调号（及可选手动变音覆盖）拼写指定 MIDI 的标准音名。
 */
export function spellMidiInKey(
  midi: number,
  keyStr: string,
  accidentalOverride?: Accidental
): SpelledPitch {
  const chroma = ((midi % 12) + 12) % 12
  const keyInfo = parseKeySignature(keyStr)

  if (accidentalOverride === '#') {
    for (const letter of PREFERRED_SHARP_LETTERS) {
      if ((LETTER_CHROMA[letter] + 1) % 12 === chroma) {
        return buildSpelledPitch(midi, letter, '#')
      }
    }
  } else if (accidentalOverride === 'b') {
    for (const letter of PREFERRED_FLAT_LETTERS) {
      if ((LETTER_CHROMA[letter] + 11) % 12 === chroma) {
        return buildSpelledPitch(midi, letter, 'b')
      }
    }
  } else if (accidentalOverride === 'n') {
    for (const letter of NATURAL_LETTERS) {
      if (LETTER_CHROMA[letter] === chroma) {
        return buildSpelledPitch(midi, letter, '')
      }
    }
  }

  for (const pc of keyInfo.scalePitchClasses) {
    if (Note.chroma(pc) === chroma) {
      // 处理极少见重升降调号音（如 F##）回退为常见等音
      if (pc.includes('##') || pc.includes('bb')) break
      const { letter, accidental } = splitPitchClass(pc)
      return buildSpelledPitch(midi, letter, accidental)
    }
  }

  const fallbackPc = keyInfo.preferFlats ? FLAT_CHROMATIC[chroma] : SHARP_CHROMATIC[chroma]
  const { letter, accidental } = splitPitchClass(fallbackPc)
  return buildSpelledPitch(midi, letter, accidental)
}

/**
 * 计算五线谱高音谱号下的音阶步级坐标（以最底线 E4 为 0，每向上一间/一线 +1）。
 */
export function diatonicStepFromE4(letter: NoteLetter, octave: number): number {
  const e4Absolute = 4 * 7 + LETTER_DIATONIC_INDEX.E
  const targetAbsolute = octave * 7 + LETTER_DIATONIC_INDEX[letter]
  return targetAbsolute - e4Absolute
}

/**
 * 返回五线谱音符所需加线（Ledger Lines）的步级坐标列表。
 */
export function computeLedgerLines(step: number): number[] {
  const lines: number[] = []
  if (step <= -2) {
    for (let s = -2; s >= step; s -= 2) {
      lines.push(s)
    }
  } else if (step >= 10) {
    for (let s = 10; s <= step; s += 2) {
      lines.push(s)
    }
  }
  return lines
}

/**
 * 按吉他高音谱号 8vb 规则解析一小节内各拍的五线谱音符及临时升降号状态机。
 */
export function resolveMeasureStaffNotes(
  measure: Measure,
  tuning: readonly string[],
  capo: number,
  keyStr: string
): ResolvedStaffNote[][] {
  const activeKey = measure.key ?? keyStr
  const keyInfo = parseKeySignature(activeKey)
  const activeState = new Map<string, PitchAccidental>()

  return measure.beats.map((beat) => {
    if (beat.rest || !beat.notes || beat.notes.length === 0) {
      return []
    }

    return beat.notes.map((note) => {
      const actualMidi = fretToMidi(note.string, note.fret, tuning, capo)
      const writtenMidi = actualMidi + 12
      const soundingPitch = spellMidiInKey(actualMidi, activeKey, note.accidental)
      const writtenPitch = spellMidiInKey(writtenMidi, activeKey, note.accidental)
      const staffStep = diatonicStepFromE4(writtenPitch.letter, writtenPitch.octave)
      const ledgerLines = computeLedgerLines(staffStep)

      const slotKey = `${writtenPitch.letter}${writtenPitch.octave}`
      const currentState =
        activeState.get(slotKey) ?? keyInfo.keyAccidentals[writtenPitch.letter] ?? ''

      let displayedAccidental: Accidental | null = null
      if (writtenPitch.accidental !== currentState) {
        displayedAccidental = writtenPitch.accidental === '' ? 'n' : writtenPitch.accidental
        activeState.set(slotKey, writtenPitch.accidental)
      }

      return {
        string: note.string,
        fret: note.fret,
        actualMidi,
        writtenMidi,
        soundingPitch,
        writtenPitch,
        staffStep,
        ledgerLines,
        displayedAccidental,
        tie: note.tie
      }
    })
  })
}
