import { readFileSync } from 'fs'
import { resolve } from 'path'
import { describe, expect, it } from 'vitest'
import { buildChordVoicingMidi } from '@core/audio'
import { fretToMidi, getChordToneRole } from '@core/music'
import { getMeasureBeatStatus } from '@core/notation'
import {
  TechoFileSchema,
  createJazzStandardTechos,
  parseTechoFile,
  resolveLickSettings,
  serializeTechoFile
} from '@core/schema'

describe('Jazz Standard Techos Collection', () => {
  it('defines 6 valid Jazz Standard Techos with unique ids/filenames and exact meter measures', () => {
    const entries = createJazzStandardTechos()
    expect(entries).toHaveLength(6)

    const ids = new Set(entries.map((e) => e.techo.id))
    const fileNames = new Set(entries.map((e) => e.fileName))
    expect(ids.size).toBe(6)
    expect(fileNames.size).toBe(6)

    for (const { techo } of entries) {
      expect(() => TechoFileSchema.parse(techo)).not.toThrow()
      expect(techo.licks.length).toBeGreaterThanOrEqual(1)

      const serialized = serializeTechoFile(techo)
      expect(parseTechoFile(serialized)).toEqual(techo)

      for (const lick of techo.licks) {
        const effective = resolveLickSettings(techo, lick)
        for (const measure of lick.measures) {
          expect(getMeasureBeatStatus(measure, effective.timeSignature).status).toBe('ok')
          for (const beat of measure.beats) {
            if (beat.chord) {
              expect(getChordToneRole(60, beat.chord)).not.toBeNull()
            }
          }
        }
      }
    }
  })

  it('stores all 6 valid .licktecho.json files under examples/jazz-standards', () => {
    const entries = createJazzStandardTechos()
    const baseDir = resolve(__dirname, '../../examples/jazz-standards')

    for (const { fileName, techo } of entries) {
      const raw = readFileSync(resolve(baseDir, fileName), 'utf-8')
      const parsed = parseTechoFile(raw)
      expect(parsed.id).toBe(techo.id)
      expect(parsed.licks.length).toBeGreaterThanOrEqual(1)
    }
  })

  it('includes complete Take Five 5/4 ABA melody inside one lick with valid chords and cells', () => {
    const entries = createJazzStandardTechos()
    const takeFiveEntry = entries.find((e) => e.techo.id === 'techo_jazz_take_five')
    expect(takeFiveEntry).toBeDefined()

    const { fileName, techo } = takeFiveEntry!
    const raw = readFileSync(resolve(__dirname, '../../examples/jazz-standards', fileName), 'utf-8')
    const parsedExample = parseTechoFile(raw)
    expect(parsedExample.id).toBe(techo.id)
    expect(parsedExample.licks).toHaveLength(1)
    expect(parsedExample.licks[0].measures).toEqual(techo.licks[0].measures)
    expect(
      (parsedExample.licks[0].cells ?? []).map(({ id, start, end }) => ({ id, start, end }))
    ).toEqual((techo.licks[0].cells ?? []).map(({ id, start, end }) => ({ id, start, end })))

    expect(techo.licks).toHaveLength(1)
    const lick = techo.licks[0]
    expect(lick.measures).toHaveLength(25)
    expect(lick.cells).toHaveLength(5)

    for (const cell of lick.cells ?? []) {
      expect(cell.start.measure).toBeGreaterThanOrEqual(0)
      expect(cell.start.measure).toBeLessThan(lick.measures.length)
      expect(cell.end.measure).toBeGreaterThanOrEqual(cell.start.measure)
      expect(cell.end.measure).toBeLessThan(lick.measures.length)
      expect(cell.start.beat).toBeGreaterThanOrEqual(0)
      expect(cell.start.beat).toBeLessThan(lick.measures[cell.start.measure].beats.length)
      expect(cell.end.beat).toBeGreaterThanOrEqual(0)
      expect(cell.end.beat).toBeLessThan(lick.measures[cell.end.measure].beats.length)
    }

    const effective = resolveLickSettings(techo, lick)
    expect(effective.timeSignature).toBe('5/4')

    for (const measure of lick.measures) {
      expect(getMeasureBeatStatus(measure, effective.timeSignature).status).toBe('ok')
      for (const beat of measure.beats) {
        if (beat.chord) {
          expect(buildChordVoicingMidi(beat.chord).length).toBeGreaterThanOrEqual(3)
        }
      }
    }

    const measureMidis = (measureIndex: number): number[] =>
      lick.measures[measureIndex].beats
        .filter((beat) => !beat.rest && beat.notes && beat.notes.length > 0)
        .map((beat) => {
          const note = beat.notes![0]
          return fretToMidi(note.string, note.fret, effective.tuning, effective.capo)
        })

    expect(measureMidis(0)).toEqual([58, 63, 66, 68])
    expect(measureMidis(1)).toEqual([69, 70, 69, 68, 66, 58, 61])
    expect(measureMidis(2)).toEqual([63, 65, 66, 65, 63, 61])
    expect(measureMidis(3)).toEqual([63, 61, 63, 61, 58, 56])
    expect(measureMidis(9)).toEqual([75, 78, 75, 71, 68, 70, 71, 72])
    expect(measureMidis(12)).toEqual([70, 69, 70, 71, 73, 73, 72, 73, 74])
    expect(measureMidis(15)).toEqual([71, 75, 71, 68, 65, 68, 71, 70])
    expect(measureMidis(16)).toEqual([71, 58, 63, 66, 68])
    expect(measureMidis(24)).toEqual([63])
    expect(lick.measures[24].beats[1]).toEqual({ duration: '2', rest: true })
  })
})
