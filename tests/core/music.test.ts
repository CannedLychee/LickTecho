import { describe, expect, it } from 'vitest'
import {
  GUITAR_SCALES,
  computeAutoFretWindow,
  computeLedgerLines,
  diatonicStepFromE4,
  expandActiveChords,
  findSamePitchClassPositions,
  findUnisonPositions,
  fretToMidi,
  getChordNotesOnFretboard,
  getChordToneRole,
  getScaleDegree,
  getScaleNotesOnFretboard,
  getScalePitchClasses,
  getStringOpenMidi,
  matchScales,
  parseKeySignature,
  parsePitchToMidi,
  resolveMeasureStaffNotes,
  shiftNoteString,
  spellMidiInKey
} from '@core/music'
import { STANDARD_TUNING, createSampleTecho, type Measure } from '@core/schema'

const DROP_D_TUNING = ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'] as const
const EB_STANDARD_TUNING = ['Eb2', 'Ab2', 'Db3', 'Gb3', 'Bb3', 'Eb4'] as const

describe('M1 Pitch, Tuning, Unison & Shift-String', () => {
  it('converts (string, fret, tuning, capo) to MIDI accurately', () => {
    expect(parsePitchToMidi('E2')).toBe(40)
    expect(parsePitchToMidi('A4')).toBe(69)

    // Standard tuning: 6=E2(40), 1=E4(64)
    expect(getStringOpenMidi(6, STANDARD_TUNING)).toBe(40)
    expect(getStringOpenMidi(1, STANDARD_TUNING)).toBe(64)
    expect(fretToMidi(3, 5, STANDARD_TUNING)).toBe(60) // G3(55) + 5 = C4(60)

    // Drop D & Eb Standard
    expect(fretToMidi(6, 0, DROP_D_TUNING)).toBe(38) // D2
    expect(fretToMidi(1, 0, EB_STANDARD_TUNING)).toBe(63) // Eb4

    // Capo = 2
    expect(fretToMidi(6, 0, STANDARD_TUNING, 2)).toBe(42) // F#2
    expect(fretToMidi(3, 5, STANDARD_TUNING, 2)).toBe(62) // D4
  })

  it('finds all unison positions and same pitch-class positions across fretboard', () => {
    // A3 = MIDI 57 on Standard tuning -> 1@none(E4=64), 2@none(B3=59), 3@2(G3=55+2), 4@7(D3=50+7), 5@12(A2=45+12), 6@17(E2=40+17)
    const unisons = findUnisonPositions(57, STANDARD_TUNING)
    expect(unisons).toEqual([
      { string: 3, fret: 2, midi: 57 },
      { string: 4, fret: 7, midi: 57 },
      { string: 5, fret: 12, midi: 57 },
      { string: 6, fret: 17, midi: 57 }
    ])

    const excluded = findUnisonPositions(57, STANDARD_TUNING, 0, {
      exclude: { string: 4, fret: 7 }
    })
    expect(excluded.some((p) => p.string === 4 && p.fret === 7)).toBe(false)
    expect(excluded).toHaveLength(3)

    // Same pitch class A across frets 5..8
    const aNotes = findSamePitchClassPositions('A', STANDARD_TUNING, 0, {
      minFret: 5,
      maxFret: 8
    })
    expect(aNotes).toEqual([
      { string: 1, fret: 5, midi: 69 },
      { string: 4, fret: 7, midi: 57 },
      { string: 6, fret: 5, midi: 45 }
    ])
  })

  it('shifts notes across adjacent strings while preserving exact MIDI', () => {
    // 3 string 7 fret (D4 = 62) -> up to 2 string 3 fret (B3+3 = 62)
    expect(shiftNoteString(3, 7, 'up', STANDARD_TUNING)).toEqual({
      string: 2,
      fret: 3,
      midi: 62
    })
    // 3 string 7 fret -> down to 4 string 12 fret (D3+12 = 62)
    expect(shiftNoteString(3, 7, 'down', STANDARD_TUNING)).toEqual({
      string: 4,
      fret: 12,
      midi: 62
    })
    // 1 string cannot shift up, and 6 string open cannot shift down
    expect(shiftNoteString(1, 5, 'up', STANDARD_TUNING)).toBeNull()
    expect(shiftNoteString(6, 0, 'down', STANDARD_TUNING)).toBeNull()
    // 2 string 2 fret (C#4 = 61) cannot shift up to 1 string (E4 = 64)
    expect(shiftNoteString(2, 2, 'up', STANDARD_TUNING)).toBeNull()
  })
})

describe('M1 Key Signatures, Enharmonic Spelling & Guitar 8vb Staff Engine', () => {
  it('parses sharp and flat key signatures accurately', () => {
    const fMaj = parseKeySignature('F major')
    expect(fMaj.preferFlats).toBe(true)
    expect(fMaj.keyAccidentals).toEqual({ B: 'b' })
    expect(fMaj.scalePitchClasses).toContain('Bb')

    const gMaj = parseKeySignature('G major')
    expect(gMaj.preferFlats).toBe(false)
    expect(gMaj.keyAccidentals).toEqual({ F: '#' })

    const fSharpMin = parseKeySignature('F# minor')
    expect(fSharpMin.mode).toBe('minor')
    expect(fSharpMin.keyAccidentals).toEqual({ F: '#', C: '#', G: '#' })

    const ebMaj = parseKeySignature('Eb major')
    expect(ebMaj.preferFlats).toBe(true)
    expect(ebMaj.keyAccidentals).toEqual({ B: 'b', E: 'b', A: 'b' })
  })

  it('spells MIDI notes according to key signature and manual overrides (including B#3 / Cb4)', () => {
    // MIDI 70 (Bb4 / A#4) in F major vs A minor
    expect(spellMidiInKey(70, 'F major').fullName).toBe('Bb4')
    expect(spellMidiInKey(70, 'A minor').fullName).toBe('A#4')

    // Manual override on MIDI 60 (C4) -> B#3; MIDI 59 (B3) -> Cb4
    expect(spellMidiInKey(60, 'C major', '#').fullName).toBe('B#3')
    expect(spellMidiInKey(59, 'C major', 'b').fullName).toBe('Cb4')
    expect(spellMidiInKey(61, 'F major', '#').fullName).toBe('C#4')
  })

  it('computes treble-clef 8vb staff steps and ledger lines accurately', () => {
    // 6th string open E2 -> written E3
    expect(diatonicStepFromE4('E', 3)).toBe(-7)
    expect(computeLedgerLines(-7)).toEqual([-2, -4, -6])

    // 1st string open E4 -> written E5
    expect(diatonicStepFromE4('E', 5)).toBe(7)
    expect(computeLedgerLines(7)).toEqual([])

    // 1st string 12th fret E5 -> written E6
    expect(diatonicStepFromE4('E', 6)).toBe(14)
    expect(computeLedgerLines(14)).toEqual([10, 12, 14])
  })

  it('runs measure-level accidental state machine for naturals and repeated accidentals', () => {
    // 4th string frets: 4 (F#3), 4 (F#3), 3 (F3) -> written F#4, F#4, F4
    const measure: Measure = {
      beats: [
        { duration: '4', notes: [{ string: 4, fret: 4 }] },
        { duration: '4', notes: [{ string: 4, fret: 4 }] },
        { duration: '4', notes: [{ string: 4, fret: 3 }] }
      ]
    }

    const inCMajor = resolveMeasureStaffNotes(measure, STANDARD_TUNING, 0, 'C major')
    expect(inCMajor.map((b) => b[0].displayedAccidental)).toEqual(['#', null, 'n'])
    expect(inCMajor[0][0].actualMidi).toBe(54)
    expect(inCMajor[0][0].writtenMidi).toBe(66)

    // In G major, F# is in the key signature, so F# -> F -> F# produces [null, 'n', '#']
    const measureGMaj: Measure = {
      beats: [
        { duration: '4', notes: [{ string: 4, fret: 4 }] },
        { duration: '4', notes: [{ string: 4, fret: 3 }] },
        { duration: '4', notes: [{ string: 4, fret: 4 }] }
      ]
    }
    const inGMajor = resolveMeasureStaffNotes(measureGMaj, STANDARD_TUNING, 0, 'G major')
    expect(inGMajor.map((b) => b[0].displayedAccidental)).toEqual([null, 'n', '#'])
  })
})

describe('M1 Scale Degrees & Dynamic Chord Tone Engine', () => {
  it('computes scale degrees accurately in major and minor keys', () => {
    // A minor: A=69 (1), C=60 (b3), D=62 (4), Eb=63 (b5 chromatic), E=64 (5), G=67 (b7)
    expect(getScaleDegree(69, 'A minor')).toMatchObject({ label: '1', inKey: true, category: 'root' })
    expect(getScaleDegree(60, 'A minor')).toMatchObject({ label: 'b3', inKey: true, category: 'guide' })
    expect(getScaleDegree(63, 'A minor')).toMatchObject({ label: 'b5', inKey: false, category: 'chromatic' })
    expect(getScaleDegree(67, 'A minor')).toMatchObject({ label: 'b7', inKey: true, category: 'guide' })
  })

  it('expands active chords forward across beats and measures and computes dynamic chord tones', () => {
    const sample = createSampleTecho()
    const lick2 = sample.licks[1] // II-V-I: Dm7 -> G7 -> Cmaj7
    const expanded = expandActiveChords(lick2.measures)

    expect(expanded[0]).toEqual(['Dm7', 'Dm7', 'Dm7', 'Dm7', 'G7', 'G7', 'G7', 'G7'])
    expect(expanded[1]).toEqual(['Cmaj7', 'Cmaj7'])

    // Same pitch F (MIDI 53 / 65) across Dm7 -> G7 -> Cmaj7
    const fMidi = 65
    expect(getChordToneRole(fMidi, 'Dm7')).toMatchObject({ label: 'b3', isChordTone: true, category: 'guide' })
    expect(getChordToneRole(fMidi, 'G7')).toMatchObject({ label: 'b7', isChordTone: true, category: 'guide' })
    expect(getChordToneRole(fMidi, 'Cmaj7')).toMatchObject({ label: '11', isChordTone: false, category: 'tension' })
  })

  it('normalizes extensions and altered tensions on jazz and suspended chords', () => {
    // G7 + C# (61) -> #11; Bm7b5 + F (65) -> b5
    expect(getChordToneRole(61, 'G7')).toMatchObject({ label: '#11', isChordTone: false })
    expect(getChordToneRole(65, 'Bm7b5')).toMatchObject({ label: 'b5', isChordTone: true, category: 'fifth' })

    // E7#9 + G (67) -> #9
    expect(getChordToneRole(67, 'E7#9')).toMatchObject({ label: '#9', isChordTone: true })

    // Dsus4 + G (67) -> 4; C6 + A (69) -> 6; G7#5 + D# (63) -> #5
    expect(getChordToneRole(67, 'Dsus4')).toMatchObject({ label: '4', isChordTone: true, category: 'guide' })
    expect(getChordToneRole(69, 'C6')).toMatchObject({ label: '6', isChordTone: true, category: 'guide' })
    expect(getChordToneRole(63, 'G7#5')).toMatchObject({ label: '#5', isChordTone: true, category: 'fifth' })

    expect(getChordToneRole(60, 'NotAChord')).toBeNull()
  })
})

describe('M1 Scale Catalog, Auto Fret Window & Scale Matcher', () => {
  it('resolves all 14 guitar scales cleanly via tonal', () => {
    for (const def of GUITAR_SCALES) {
      const notes = getScalePitchClasses('A', def.tonalName)
      expect(notes.length).toBeGreaterThanOrEqual(5)
    }
  })

  it('computes auto fret windows cleanly for sample lick and edge cases', () => {
    const sample = createSampleTecho()
    const lick1Notes = sample.licks[0].measures.flatMap((m) =>
      m.beats.flatMap((b) => b.notes ?? [])
    )
    expect(computeAutoFretWindow(lick1Notes)).toEqual({ min: 4, max: 9 })

    expect(computeAutoFretWindow([])).toEqual({ min: 0, max: 5 })

    // An isolated open string note should not drag a 12-15 fret box down to fret 0
    expect(
      computeAutoFretWindow([{ fret: 0 }, { fret: 12 }, { fret: 14 }, { fret: 15 }])
    ).toEqual({ min: 11, max: 16 })
  })

  it('matches scales accurately for blues and II-V-I sample licks', () => {
    const sample = createSampleTecho()

    // Lick 1: A minor blues pentatonic
    const lick1Midis = sample.licks[0].measures.flatMap((m) =>
      m.beats.flatMap((b) =>
        (b.notes ?? []).map((n) => ({ midi: fretToMidi(n.string, n.fret, STANDARD_TUNING) }))
      )
    )
    const lick1Matches = matchScales({
      notes: lick1Midis,
      keyHint: 'A minor',
      chordHints: ['Am7', 'D9']
    })
    expect(lick1Matches[0].root).toBe('A')
    expect(['minor pentatonic', 'blues']).toContain(lick1Matches[0].name)
    expect(lick1Matches[0].coverage).toBe(1)

    // Lick 2: C major II-V-I
    const lick2Midis = sample.licks[1].measures.flatMap((m) =>
      m.beats.flatMap((b) =>
        (b.notes ?? []).map((n) => ({ midi: fretToMidi(n.string, n.fret, STANDARD_TUNING) }))
      )
    )
    const lick2Matches = matchScales({
      notes: lick2Midis,
      keyHint: 'C major',
      chordHints: ['Dm7', 'G7', 'Cmaj7']
    })
    expect(lick2Matches[0]).toMatchObject({ root: 'C', name: 'major', coverage: 1 })
  })

  it('computes scale and chord fretboard overlay points within constrained range', () => {
    const scalePts = getScaleNotesOnFretboard('A', 'minor pentatonic', STANDARD_TUNING, 0, {
      minFret: 5,
      maxFret: 8
    })
    expect(scalePts.length).toBe(12)
    expect(scalePts.some((p) => p.string === 6 && p.fret === 5 && p.isRoot)).toBe(true)

    const chordPts = getChordNotesOnFretboard('Am7', STANDARD_TUNING, 0, {
      minFret: 5,
      maxFret: 8
    })
    expect(chordPts.some((p) => p.string === 4 && p.fret === 7 && p.label === 'R')).toBe(true)
    expect(chordPts.some((p) => p.string === 3 && p.fret === 5 && p.label === 'b3')).toBe(true)
    expect(chordPts.some((p) => p.string === 2 && p.fret === 5 && p.label === '5')).toBe(true)
    expect(chordPts.some((p) => p.string === 2 && p.fret === 8 && p.label === 'b7')).toBe(true)
  })
})
