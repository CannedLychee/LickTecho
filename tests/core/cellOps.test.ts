import { describe, expect, it } from 'vitest'
import { analyzeFretboardScope } from '@core/music'
import {
  addLickCell,
  assignCellLanes,
  deleteLickCell,
  findCellsContainingBeat,
  pickDefaultCellForBeat,
  pickPlaybackCellForBeat,
  resolveBeatKey,
  sanitizeLickCells,
  updateLickCell
} from '@core/notation'
import {
  CellSchema,
  STANDARD_TUNING,
  createNewLick,
  createNewTecho,
  parseTechoFile,
  resolveLickSettings,
  serializeTechoFile,
  type Lick,
  type LickCell
} from '@core/schema'

function makeCellTestLick(): Lick {
  // 2 measures in C major overall, but Measure 0 Beats 4-7 play G7 altered tones (G#, Bb, C#, Eb/D#)
  // and Measure 1 plays clean C major triad/major tones on frets 12-13.
  return createNewLick({
    id: 'lick_cell_test',
    title: 'II-V-I Altered Cell Test',
    key: 'C major',
    scale: { root: 'C', name: 'major' },
    measures: [
      {
        beats: [
          // M0 B0..B3: Dm7 diatonic (frets 5-7)
          { duration: '8', chord: 'Dm7', notes: [{ string: 4, fret: 7 }] }, // A3
          { duration: '8', notes: [{ string: 3, fret: 5 }] }, // C4
          { duration: '8', notes: [{ string: 2, fret: 6 }] }, // F4
          { duration: '8', notes: [{ string: 2, fret: 5 }] }, // E4
          // M0 B4..B7: G7alt (B, F, Ab, Db -> G altered / Ab melodic minor tones on frets 8-10)
          { duration: '8', chord: 'G7alt', notes: [{ string: 3, fret: 4 }] }, // B3 (shared/transition)
          { duration: '8', notes: [{ string: 3, fret: 6 }] }, // Db4
          { duration: '8', notes: [{ string: 2, fret: 9 }] }, // Ab4
          { duration: '8', notes: [{ string: 1, fret: 11 }] } // Eb5
        ]
      },
      {
        beats: [
          // M1 B0: Cmaj7 resolution pivot note E5 on fret 12, then Cmaj7 tones
          { duration: '4', chord: 'Cmaj7', notes: [{ string: 1, fret: 12 }] }, // E5
          { duration: '4', notes: [{ string: 2, fret: 13 }] }, // C5
          { duration: '4', notes: [{ string: 2, fret: 12 }] }, // B4
          { duration: '4', notes: [{ string: 3, fret: 12 }] } // G4
        ]
      }
    ]
  })
}

describe('Lick Cell Schema, Lane Packing & Cell-Scoped Lens Analysis', () => {
  it('validates CellSchema ordering and round-trips cells through serialize/parse', () => {
    expect(() =>
      CellSchema.parse({
        id: 'bad_cell',
        label: 'Invalid',
        color: 'cobalt',
        start: { measure: 1, beat: 0 },
        end: { measure: 0, beat: 3 }
      })
    ).toThrow()

    expect(() =>
      CellSchema.parse({
        id: 'bad_cell_same_measure',
        label: 'Invalid',
        color: 'cobalt',
        start: { measure: 0, beat: 4 },
        end: { measure: 0, beat: 2 }
      })
    ).toThrow()

    const techo = createNewTecho('Cell Roundtrip')
    const res = addLickCell(techo.licks[0], {
      id: 'cell_a',
      label: 'Phrase A',
      color: 'terracotta',
      start: { measure: 0, beat: 0 },
      end: { measure: 0, beat: 2 },
      scale: { root: 'A', name: 'minor pentatonic' },
      notes: 'Focus on bend'
    })
    techo.licks[0] = res.lick

    const reparsed = parseTechoFile(serializeTechoFile(techo))
    expect(reparsed.licks[0].cells).toEqual([
      {
        id: 'cell_a',
        label: 'Phrase A',
        color: 'terracotta',
        start: { measure: 0, beat: 0 },
        end: { measure: 0, beat: 2 },
        scale: { root: 'A', name: 'minor pentatonic' },
        notes: 'Focus on bend'
      }
    ])
  })

  it('finds overlapping pivot-note and nested cells and picks the narrowest default cell', () => {
    const lick = makeCellTestLick()
    const cells: LickCell[] = [
      {
        id: 'outer_251',
        label: 'Full M0',
        color: 'amber',
        start: { measure: 0, beat: 0 },
        end: { measure: 1, beat: 0 }
      },
      {
        id: 'v_cell',
        label: 'V7 Alt',
        color: 'cobalt',
        start: { measure: 0, beat: 4 },
        end: { measure: 1, beat: 0 }
      },
      {
        id: 'i_cell',
        label: 'Imaj7 Resolve',
        color: 'emerald',
        start: { measure: 1, beat: 0 },
        end: { measure: 1, beat: 3 }
      }
    ]
    const withCells: Lick = { ...lick, cells }

    // M0 B5 sits inside outer_251 (9 beats) and v_cell (5 beats) -> picks v_cell
    const m0b5Matches = findCellsContainingBeat(withCells, 0, 5)
    expect(m0b5Matches.map((c) => c.id)).toEqual(['outer_251', 'v_cell'])
    expect(pickDefaultCellForBeat(withCells, 0, 5)?.id).toBe('v_cell')

    // M1 B0 is shared by all 3 cells (pivot note): narrowest is i_cell (4 beats < 5 beats < 9 beats)
    const pivotMatches = findCellsContainingBeat(withCells, 1, 0)
    expect(pivotMatches.map((c) => c.id)).toEqual(['outer_251', 'v_cell', 'i_cell'])
    expect(pickDefaultCellForBeat(withCells, 1, 0)?.id).toBe('i_cell')

    // When user is already viewing v_cell and clicks its pivot note M1 B0, stay inside v_cell!
    expect(pickDefaultCellForBeat(withCells, 1, 0, 'v_cell')?.id).toBe('v_cell')
  })

  it('packs disjoint cells into lane 0 and stacks overlapping pivot or nested cells onto separate lanes', () => {
    const disjointCells: LickCell[] = [
      {
        id: 'c1',
        label: 'C1',
        color: 'terracotta',
        start: { measure: 0, beat: 0 },
        end: { measure: 0, beat: 3 }
      },
      {
        id: 'c2',
        label: 'C2',
        color: 'cobalt',
        start: { measure: 0, beat: 4 },
        end: { measure: 0, beat: 7 }
      }
    ]
    const disjointLanes = assignCellLanes(disjointCells)
    expect(disjointLanes.get('c1')).toBe(0)
    expect(disjointLanes.get('c2')).toBe(0)

    const overlappingCells: LickCell[] = [
      {
        id: 'c_ii',
        label: 'ii',
        color: 'terracotta',
        start: { measure: 0, beat: 0 },
        end: { measure: 0, beat: 4 }
      },
      {
        id: 'c_v',
        label: 'V',
        color: 'cobalt',
        start: { measure: 0, beat: 4 },
        end: { measure: 1, beat: 0 }
      },
      {
        id: 'c_i',
        label: 'I',
        color: 'emerald',
        start: { measure: 1, beat: 0 },
        end: { measure: 1, beat: 3 }
      }
    ]
    const lanes = assignCellLanes(overlappingCells)
    // c_ii (0..4) occupies lane 0; c_v shares beat 4 so goes to lane 1; c_i starts at 1:0 (disjoint from c_ii) so reuses lane 0
    expect(lanes.get('c_ii')).toBe(0)
    expect(lanes.get('c_v')).toBe(1)
    expect(lanes.get('c_i')).toBe(0)
  })

  it('supports addLickCell, updateLickCell (including clearing scale), deleteLickCell, and sanitizeLickCells', () => {
    const base = makeCellTestLick()
    const added = addLickCell(base, {
      id: 'cell_x',
      label: '  G7 Tension  ',
      color: 'plum',
      // Reversed start/end should normalize automatically
      start: { measure: 0, beat: 7 },
      end: { measure: 0, beat: 4 },
      scale: { root: 'G', name: 'altered' }
    })

    expect(added.cell.start).toEqual({ measure: 0, beat: 4 })
    expect(added.cell.end).toEqual({ measure: 0, beat: 7 })
    expect(added.cell.label).toBe('G7 Tension')
    expect(added.cell.scale).toEqual({ root: 'G', name: 'altered' })

    const updatedScale = updateLickCell(added.lick, 'cell_x', { scale: undefined, color: 'rose' })
    expect(updatedScale.cells?.[0].scale).toBeUndefined()
    expect(updatedScale.cells?.[0].color).toBe('rose')

    // Shrinking measure 0 beats should clamp cell endpoints via sanitizeLickCells
    const shrunk = structuredClone(updatedScale)
    shrunk.measures = [shrunk.measures[0]]
    shrunk.measures[0].beats = shrunk.measures[0].beats.slice(0, 6)
    const sanitized = sanitizeLickCells(shrunk)
    expect(sanitized.cells?.[0].end).toEqual({ measure: 0, beat: 5 })

    const deleted = deleteLickCell(sanitized, 'cell_x')
    expect(deleted.cells).toBeUndefined()
  })

  it('scopes analyzeFretboardScope to a single Cell beatRange and ignores whole-lick lick.scale when useAutoScale is set', () => {
    const lick = makeCellTestLick()
    const effective = resolveLickSettings(
      {
        ...createNewTecho(),
        defaults: {
          tuning: [...STANDARD_TUNING],
          capo: 0,
          bpm: 120,
          timeSignature: '4/4',
          key: 'C major'
        },
        licks: [lick]
      },
      lick
    )

    // Without Cell scope: uses whole-lick explicit scale C major
    const wholeAnalysis = analyzeFretboardScope(lick, effective)
    expect(wholeAnalysis.activeScale).toEqual({ root: 'C', name: 'major' })
    expect(wholeAnalysis.scopedNotes).toHaveLength(12)

    // V7alt Cell (M0 B4..B7) contains B, Db, Ab, Eb under G7alt chord -> must NOT lock to C major!
    const vCellAnalysis = analyzeFretboardScope(lick, effective, {
      beatRange: { start: { measure: 0, beat: 4 }, end: { measure: 0, beat: 7 } },
      useAutoScale: true
    })
    expect(vCellAnalysis.scopedNotes).toHaveLength(4)
    expect(vCellAnalysis.autoWindow).toEqual({ min: 3, max: 12 })
    expect(vCellAnalysis.activeChord).toBe('G7alt')
    expect(vCellAnalysis.activeScale).not.toEqual({ root: 'C', name: 'major' })
    expect(vCellAnalysis.outsideNoteKeys.size).toBe(0)

    // Imaj7 Cell (M1 B0..B3) contains E, C, B, G on frets 12-13 under Cmaj7
    const iCellAnalysis = analyzeFretboardScope(lick, effective, {
      beatRange: { start: { measure: 1, beat: 0 }, end: { measure: 1, beat: 3 } },
      useAutoScale: true
    })
    expect(iCellAnalysis.scopedNotes).toHaveLength(4)
    expect(iCellAnalysis.autoWindow).toEqual({ min: 10, max: 15 })
    expect(iCellAnalysis.activeChord).toBe('Cmaj7')
    expect(iCellAnalysis.outsideNoteKeys.size).toBe(0)

    // Explicit cell scopeScale overrides auto matching
    const manualCellAnalysis = analyzeFretboardScope(lick, effective, {
      beatRange: { start: { measure: 0, beat: 4 }, end: { measure: 0, beat: 7 } },
      scopeScale: { root: 'G', name: 'altered' },
      useAutoScale: false
    })
    expect(manualCellAnalysis.activeScale).toEqual({ root: 'G', name: 'altered' })
  })

  it('tracks active Cell smoothly during playback including pivot transitions, nesting, and trailing rests', () => {
    const lick = createNewLick({
      id: 'lick_playback_cell',
      title: 'Playback Cell Tracking',
      measures: [
        {
          beats: [
            { duration: '4', notes: [{ string: 3, fret: 5 }] }, // M0 B0: outer only
            { duration: '4', notes: [{ string: 3, fret: 7 }] }, // M0 B1: outer + inner
            { duration: '4', notes: [{ string: 2, fret: 5 }] }, // M0 B2: unannotated played note -> null
            { duration: '4', notes: [{ string: 2, fret: 6 }] } // M0 B3: c_v start
          ]
        },
        {
          beats: [
            { duration: '2', notes: [{ string: 2, fret: 5 }] }, // M1 B0: pivot (c_v ends, c_i starts)
            { duration: '2', rest: true } // M1 B1: trailing rest -> keeps c_i
          ]
        }
      ],
      cells: [
        {
          id: 'outer',
          label: 'Outer',
          color: 'amber',
          start: { measure: 0, beat: 0 },
          end: { measure: 0, beat: 1 }
        },
        {
          id: 'inner',
          label: 'Inner',
          color: 'plum',
          start: { measure: 0, beat: 1 },
          end: { measure: 0, beat: 1 }
        },
        {
          id: 'c_v',
          label: 'V7',
          color: 'cobalt',
          start: { measure: 0, beat: 3 },
          end: { measure: 1, beat: 0 }
        },
        {
          id: 'c_i',
          label: 'Imaj7',
          color: 'emerald',
          start: { measure: 1, beat: 0 },
          end: { measure: 1, beat: 0 }
        }
      ]
    })

    // M0 B0 inside outer
    expect(pickPlaybackCellForBeat(lick, 0, 0)?.id).toBe('outer')
    // M0 B1 enters nested inner cell
    expect(pickPlaybackCellForBeat(lick, 0, 1)?.id).toBe('inner')
    // M0 B2 has real played note outside any cell -> returns null
    expect(pickPlaybackCellForBeat(lick, 0, 2)).toBeNull()
    // M0 B3 enters c_v
    expect(pickPlaybackCellForBeat(lick, 0, 3)?.id).toBe('c_v')
    // M1 B0 is pivot note where c_v ends & c_i starts -> immediately switches to c_i
    expect(pickPlaybackCellForBeat(lick, 1, 0)?.id).toBe('c_i')
    // M1 B1 is trailing rest after c_i -> sustains c_i
    expect(pickPlaybackCellForBeat(lick, 1, 1)?.id).toBe('c_i')
  })

  it('supports Cell key in addLickCell/updateLickCell and resolves beat key with pivot preference', () => {
    const base = makeCellTestLick()
    const c1 = addLickCell(base, {
      id: 'c_dm',
      label: 'Dm7',
      color: 'terracotta',
      start: { measure: 0, beat: 0 },
      end: { measure: 0, beat: 4 },
      key: '  D minor '
    })
    const c2 = addLickCell(c1.lick, {
      id: 'c_g_alt',
      label: 'G7alt',
      color: 'cobalt',
      start: { measure: 0, beat: 4 },
      end: { measure: 1, beat: 0 },
      key: 'Ab minor'
    })

    expect(c1.cell.key).toBe('D minor')
    expect(resolveBeatKey(c2.lick, 0, 2, 'C major')).toBe('D minor')
    // Overlap beat (0, 4) falls back to first matching cell unless preferredCellId selects c_g_alt
    expect(resolveBeatKey(c2.lick, 0, 4, 'C major')).toBe('D minor')
    expect(resolveBeatKey(c2.lick, 0, 4, 'C major', 'c_g_alt')).toBe('Ab minor')
    // Beat outside any cell uses fallbackKey
    expect(resolveBeatKey(c2.lick, 1, 2, 'C major')).toBe('C major')

    // Clearing key via updateLickCell
    const cleared = updateLickCell(c2.lick, 'c_g_alt', { key: undefined })
    expect(resolveBeatKey(cleared, 1, 0, 'C major', 'c_g_alt')).toBe('C major')
  })
})
