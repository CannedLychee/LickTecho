import { describe, expect, it } from 'vitest'
import {
  FILE_TYPE,
  TECHO_FILE_EXTENSION,
  TechoFileSchema,
  createNewTecho,
  createSampleTecho,
  isSupportedTechoFile,
  parseTechoFile,
  resolveLickSettings,
  serializeTechoFile,
  slugifyFilename,
  stripTechoExtension
} from '@core/schema'

describe('LickTecho Schema v1.0', () => {
  it('validates createSampleTecho and round-trips through serialize/parse', () => {
    const sample = createSampleTecho()
    expect(() => TechoFileSchema.parse(sample)).not.toThrow()

    const serialized = serializeTechoFile(sample)
    const reparsed = parseTechoFile(serialized)

    expect(reparsed).toEqual(sample)
    expect(serialized.endsWith('\n')).toBe(true)
  })

  it('omits false booleans, empty arrays, and empty strings during serialization', () => {
    const techo = createNewTecho('极简测试')
    techo.author = ''
    techo.notes = '   '
    techo.tags = ['  ']
    techo.licks[0].measures = [
      {
        beats: [
          {
            duration: '8',
            dotted: false,
            triplet: false,
            rest: false,
            chord: '',
            notes: [{ string: 1, fret: 5, tie: false, tech: [] }]
          },
          {
            duration: '4',
            rest: true,
            notes: []
          }
        ]
      }
    ]

    const serialized = serializeTechoFile(techo)
    const rawObj = JSON.parse(serialized)

    expect(rawObj.author).toBeUndefined()
    expect(rawObj.notes).toBeUndefined()
    expect(rawObj.tags).toBeUndefined()

    const beat0 = rawObj.licks[0].measures[0].beats[0]
    expect(beat0.dotted).toBeUndefined()
    expect(beat0.triplet).toBeUndefined()
    expect(beat0.rest).toBeUndefined()
    expect(beat0.chord).toBeUndefined()
    expect(beat0.notes[0]).toEqual({ string: 1, fret: 5 })

    const beat1 = rawObj.licks[0].measures[0].beats[1]
    expect(beat1).toEqual({ duration: '4', rest: true })
  })

  it('rejects wrong schemaVersion or file type', () => {
    const sample = createSampleTecho()
    const badVersion = { ...sample, schemaVersion: '2.0' }
    const badType = { ...sample, type: 'other-techo' }

    expect(() => TechoFileSchema.parse(badVersion)).toThrow()
    expect(() => TechoFileSchema.parse(badType)).toThrow()
  })

  it('rejects out-of-range string or fret values', () => {
    const techo = createNewTecho('范围测试')
    const base = structuredClone(techo)

    base.licks[0].measures = [
      { beats: [{ duration: '4', notes: [{ string: 0, fret: 5 }] }] }
    ]
    expect(() => TechoFileSchema.parse(base)).toThrow()

    base.licks[0].measures = [
      { beats: [{ duration: '4', notes: [{ string: 7, fret: 5 }] }] }
    ]
    expect(() => TechoFileSchema.parse(base)).toThrow()

    base.licks[0].measures = [
      { beats: [{ duration: '4', notes: [{ string: 1, fret: -1 }] }] }
    ]
    expect(() => TechoFileSchema.parse(base)).toThrow()

    base.licks[0].measures = [
      { beats: [{ duration: '4', notes: [{ string: 1, fret: 25 }] }] }
    ]
    expect(() => TechoFileSchema.parse(base)).toThrow()
  })

  it('rejects duplicate strings in the same beat and notes inside a rest beat', () => {
    const techo = createNewTecho('拍位校验')

    const dupString = structuredClone(techo)
    dupString.licks[0].measures = [
      {
        beats: [
          {
            duration: '4',
            notes: [
              { string: 3, fret: 5 },
              { string: 3, fret: 7 }
            ]
          }
        ]
      }
    ]
    expect(() => TechoFileSchema.parse(dupString)).toThrow()

    const restWithNotes = structuredClone(techo)
    restWithNotes.licks[0].measures = [
      {
        beats: [
          {
            duration: '4',
            rest: true,
            notes: [{ string: 2, fret: 5 }]
          }
        ]
      }
    ]
    expect(() => TechoFileSchema.parse(restWithNotes)).toThrow()
  })

  it('rejects invalid tuning and invalid manual fretWindow', () => {
    const techo = createNewTecho('调弦与把位校验')

    const shortLickTuning = structuredClone(techo)
    shortLickTuning.licks[0].tuning = ['E2', 'A2', 'D3']
    expect(() => TechoFileSchema.parse(shortLickTuning)).toThrow()

    const badLickPitch = structuredClone(techo)
    badLickPitch.licks[0].tuning = ['H2', 'A2', 'D3', 'G3', 'B3', 'E4']
    expect(() => TechoFileSchema.parse(badLickPitch)).toThrow()

    const shortDefaultsTuning = structuredClone(techo)
    shortDefaultsTuning.defaults = { tuning: ['E2', 'A2', 'D3'] }
    expect(() => TechoFileSchema.parse(shortDefaultsTuning)).toThrow()

    const badWindow = structuredClone(techo)
    badWindow.licks[0].fretWindow = { mode: 'manual', min: 10, max: 5 }
    expect(() => TechoFileSchema.parse(badWindow)).toThrow()
  })

  it('allows TechoFile without defaults and round-trips Cell key', () => {
    const techo = createNewTecho('无默认项 Techo')
    expect(techo.defaults).toBeUndefined()
    techo.licks[0].cells = [
      {
        id: 'cell_key_1',
        label: 'Modulation',
        color: 'cobalt',
        start: { measure: 0, beat: 0 },
        end: { measure: 0, beat: 1 },
        key: 'Eb minor'
      }
    ]

    const reparsed = parseTechoFile(serializeTechoFile(techo))
    expect(reparsed.defaults).toBeUndefined()
    expect(reparsed.licks[0].cells?.[0].key).toBe('Eb minor')

    const resolved = resolveLickSettings(reparsed, reparsed.licks[0])
    expect(resolved).toEqual({
      tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
      capo: 0,
      bpm: 100,
      timeSignature: '4/4',
      key: 'C major'
    })
  })

  it('maintains backwards compatibility with legacy fretlens-tab JSON and .fretlens.json files', () => {
    const sample = createSampleTecho()
    const legacyJson = JSON.stringify({
      ...sample,
      type: 'fretlens-tab',
      defaults: {
        tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
        capo: 0,
        bpm: 100,
        timeSignature: '4/4',
        key: 'A minor'
      }
    })

    const parsed = parseTechoFile(legacyJson)
    expect(parsed.type).toBe('fretlens-tab')

    const reserialized = JSON.parse(serializeTechoFile(parsed))
    expect(reserialized.type).toBe(FILE_TYPE)

    expect(isSupportedTechoFile('foo.licktecho.json')).toBe(true)
    expect(isSupportedTechoFile('foo.fretlens.json')).toBe(true)
    expect(isSupportedTechoFile('foo.json')).toBe(false)
    expect(stripTechoExtension('take-five.licktecho.json')).toBe('take-five')
    expect(stripTechoExtension('take-five.fretlens.json')).toBe('take-five')
  })

  it('resolves lick settings by inheriting defaults and applying overrides', () => {
    const techo = createSampleTecho()
    const lick1 = techo.licks[0]
    const effective1 = resolveLickSettings(techo, lick1)

    expect(effective1).toEqual({
      tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
      capo: 0,
      bpm: 92, // overridden on lick_01
      timeSignature: '4/4', // inherited from defaults
      key: 'A minor'
    })

    const lick2 = techo.licks[1]
    const effective2 = resolveLickSettings(techo, lick2)
    expect(effective2.bpm).toBe(108)
    expect(effective2.key).toBe('C major')
  })

  it('slugifies filenames safely with Chinese titles and fallback id', () => {
    expect(slugifyFilename('A 小调 布鲁斯: 经典乐句?', 'techo_1')).toBe(
      `a-小调-布鲁斯-经典乐句${TECHO_FILE_EXTENSION}`
    )
    expect(slugifyFilename('///:::***', 'techo_fallback')).toBe(
      `techo_fallback${TECHO_FILE_EXTENSION}`
    )
  })
})
