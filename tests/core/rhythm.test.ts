import { describe, expect, it } from 'vitest'
import {
  beatQuarterLength,
  computeBeamGroups,
  computeTripletSpans,
  formatBeatDurationLabel,
  parseTimeSignature
} from '@core/notation'
import { createSampleTecho, type Beat } from '@core/schema'

describe('LickTecho Rhythm & Beam Engine', () => {
  it('computes quarter-note lengths for basic, dotted, and triplet beats', () => {
    expect(beatQuarterLength({ duration: '1' })).toBe(4)
    expect(beatQuarterLength({ duration: '2' })).toBe(2)
    expect(beatQuarterLength({ duration: '4' })).toBe(1)
    expect(beatQuarterLength({ duration: '8' })).toBe(0.5)
    expect(beatQuarterLength({ duration: '16' })).toBe(0.25)
    expect(beatQuarterLength({ duration: '32' })).toBe(0.125)

    expect(beatQuarterLength({ duration: '4', dotted: true })).toBe(1.5)
    expect(beatQuarterLength({ duration: '8', dotted: true })).toBe(0.75)
    expect(beatQuarterLength({ duration: '8', triplet: true })).toBeCloseTo(1 / 3, 6)
  })

  it('parses standard time signatures and handles free time', () => {
    expect(parseTimeSignature('4/4')).toEqual({ num: 4, den: 4, quartersPerMeasure: 4 })
    expect(parseTimeSignature('3/4')).toEqual({ num: 3, den: 4, quartersPerMeasure: 3 })
    expect(parseTimeSignature('6/8')).toEqual({ num: 6, den: 8, quartersPerMeasure: 3 })
    expect(parseTimeSignature('12/8')).toEqual({ num: 12, den: 8, quartersPerMeasure: 6 })
    expect(parseTimeSignature('free')).toBeNull()
  })

  it('computes beam groups and triplet spans accurately on sample lick measure 1', () => {
    const sample = createSampleTecho()
    const beats = sample.licks[0].measures[0].beats

    const groups = computeBeamGroups(beats)
    expect(groups).toEqual([
      { startIndex: 0, endIndex: 1, triplet: false, maxBeams: 1 },
      { startIndex: 2, endIndex: 4, triplet: true, maxBeams: 1 }
    ])

    const triplets = computeTripletSpans(beats)
    expect(triplets).toEqual([{ startIndex: 2, endIndex: 4 }])
  })

  it('groups mixed 8th and 16th beats within quarter-note boundaries and breaks on rests', () => {
    const beats: Beat[] = [
      { duration: '8', notes: [{ string: 1, fret: 5 }] },
      { duration: '16', notes: [{ string: 1, fret: 7 }] },
      { duration: '16', notes: [{ string: 1, fret: 8 }] },
      { duration: '16', notes: [{ string: 1, fret: 7 }] },
      { duration: '16', rest: true },
      { duration: '16', notes: [{ string: 1, fret: 5 }] },
      { duration: '16', notes: [{ string: 2, fret: 8 }] }
    ]

    const groups = computeBeamGroups(beats)
    expect(groups).toEqual([
      { startIndex: 0, endIndex: 2, triplet: false, maxBeams: 2 },
      { startIndex: 5, endIndex: 6, triplet: false, maxBeams: 2 }
    ])
  })

  it('formats Chinese rhythm labels clearly', () => {
    expect(formatBeatDurationLabel({ duration: '8', triplet: true })).toBe('八分三连音')
    expect(formatBeatDurationLabel({ duration: '4', dotted: true })).toBe('附点四分音符')
    expect(formatBeatDurationLabel({ duration: '2', rest: true })).toBe('二分休止符')
  })
})
