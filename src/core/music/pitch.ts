import { Note } from 'tonal'

export const MAX_FRET = 24

export interface FretPosition {
  string: number
  fret: number
  midi: number
}

function assertValidStringAndTuning(stringNum: number, tuning: readonly string[]): void {
  if (!Number.isInteger(stringNum) || stringNum < 1 || stringNum > 6) {
    throw new Error(`无效的弦号 ${stringNum}，必须为 1–6 的整数`)
  }
  if (tuning.length !== 6) {
    throw new Error(`无效的调弦配置长度 ${tuning.length}，必须包含 6 根弦`)
  }
}

/**
 * 将音名字符串（如 "E2"、"Bb3"、"F#4"）转为 MIDI 音高整数。
 */
export function parsePitchToMidi(pitch: string): number {
  const midi = Note.midi(pitch.trim())
  if (midi === null || !Number.isInteger(midi)) {
    throw new Error(`无法解析音高 "${pitch}"`)
  }
  return midi
}

/**
 * 计算指定弦在给定调弦（6 弦到 1 弦）和变调夹下的空弦 MIDI 音高。
 */
export function getStringOpenMidi(
  stringNum: number,
  tuning: readonly string[],
  capo = 0
): number {
  assertValidStringAndTuning(stringNum, tuning)
  const idx = 6 - stringNum
  return parsePitchToMidi(tuning[idx]) + capo
}

/**
 * 将 (string, fret, tuning, capo) 换算为实际发音 MIDI 音高。
 */
export function fretToMidi(
  stringNum: number,
  fret: number,
  tuning: readonly string[],
  capo = 0
): number {
  if (!Number.isInteger(fret) || fret < 0 || fret > MAX_FRET) {
    throw new Error(`无效品位 ${fret}，必须为 0–${MAX_FRET} 的整数`)
  }
  return getStringOpenMidi(stringNum, tuning, capo) + fret
}

/**
 * 查找指板上与指定 MIDI 完全同音高（Unison）的所有弦品位置。
 */
export function findUnisonPositions(
  midi: number,
  tuning: readonly string[],
  capo = 0,
  options?: {
    maxFret?: number
    exclude?: { string: number; fret: number }
  }
): FretPosition[] {
  if (tuning.length !== 6) {
    throw new Error(`无效的调弦配置长度 ${tuning.length}，必须包含 6 根弦`)
  }
  const maxFret = options?.maxFret ?? MAX_FRET
  const exclude = options?.exclude
  const positions: FretPosition[] = []

  for (let stringNum = 1; stringNum <= 6; stringNum++) {
    const openMidi = getStringOpenMidi(stringNum, tuning, capo)
    const fret = midi - openMidi
    if (fret >= 0 && fret <= maxFret) {
      if (exclude && exclude.string === stringNum && exclude.fret === fret) {
        continue
      }
      positions.push({ string: stringNum, fret, midi })
    }
  }

  return positions
}

/**
 * 查找指板上所有同名音（同一音级 chroma，含不同八度）的位置。
 */
export function findSamePitchClassPositions(
  pitchOrMidi: string | number,
  tuning: readonly string[],
  capo = 0,
  options?: {
    minFret?: number
    maxFret?: number
  }
): FretPosition[] {
  if (tuning.length !== 6) {
    throw new Error(`无效的调弦配置长度 ${tuning.length}，必须包含 6 根弦`)
  }

  let targetChroma: number
  if (typeof pitchOrMidi === 'number') {
    targetChroma = ((pitchOrMidi % 12) + 12) % 12
  } else {
    const chroma = Note.chroma(pitchOrMidi.trim())
    if (chroma === undefined) {
      throw new Error(`无法解析音名 "${pitchOrMidi}"`)
    }
    targetChroma = chroma
  }

  const minFret = options?.minFret ?? 0
  const maxFret = options?.maxFret ?? MAX_FRET
  const positions: FretPosition[] = []

  for (let stringNum = 1; stringNum <= 6; stringNum++) {
    const openMidi = getStringOpenMidi(stringNum, tuning, capo)
    for (let fret = minFret; fret <= maxFret; fret++) {
      const midi = openMidi + fret
      if (((midi % 12) + 12) % 12 === targetChroma) {
        positions.push({ string: stringNum, fret, midi })
      }
    }
  }

  return positions
}

/**
 * 一键同音移弦：将当前 (string, fret) 的音符移动到上一弦 ('up', 靠近 1 弦) 或下一弦 ('down', 靠近 6 弦)。
 * 若目标弦不存在或同音高超出 [0, maxFret] 范围，则返回 null。
 */
export function shiftNoteString(
  stringNum: number,
  fret: number,
  direction: 'up' | 'down',
  tuning: readonly string[],
  capo = 0,
  maxFret = MAX_FRET
): FretPosition | null {
  const midi = fretToMidi(stringNum, fret, tuning, capo)
  const targetString = direction === 'up' ? stringNum - 1 : stringNum + 1
  if (targetString < 1 || targetString > 6) {
    return null
  }

  const targetOpenMidi = getStringOpenMidi(targetString, tuning, capo)
  const targetFret = midi - targetOpenMidi
  if (targetFret < 0 || targetFret > maxFret) {
    return null
  }

  return {
    string: targetString,
    fret: targetFret,
    midi
  }
}
