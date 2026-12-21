#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'fs'
import { resolve } from 'path'
import vm from 'vm'

const BASE_URL = 'https://gleitz.github.io/midi-js-soundfonts/MusyngKite'

const INSTRUMENTS = [
  { remote: 'electric_guitar_jazz', id: 'electric-guitar-jazz' },
  { remote: 'electric_guitar_clean', id: 'electric-guitar-clean' },
  { remote: 'acoustic_guitar_nylon', id: 'acoustic-guitar-nylon' },
  { remote: 'acoustic_guitar_steel', id: 'acoustic-guitar-steel' }
]

const PITCH_CHROMA = {
  C: 0,
  Db: 1,
  'C#': 1,
  D: 2,
  Eb: 3,
  'D#': 3,
  E: 4,
  F: 5,
  Gb: 6,
  'F#': 6,
  G: 7,
  Ab: 8,
  'G#': 8,
  A: 9,
  Bb: 10,
  'A#': 10,
  B: 11
}

const MIN_MIDI = 36 // C2
const MAX_MIDI = 96 // C7

function noteNameToMidi(noteName) {
  const match = /^([A-G][#b]?)(-?\d+)$/.exec(noteName.trim())
  if (!match) {
    throw new Error(`Unsupported note name: ${noteName}`)
  }
  const pc = match[1]
  const octave = Number(match[2])
  const chroma = PITCH_CHROMA[pc]
  if (chroma === undefined || !Number.isInteger(octave)) {
    throw new Error(`Invalid pitch class or octave: ${noteName}`)
  }
  return (octave + 1) * 12 + chroma
}

function parseSoundfontJs(code, instrumentName) {
  const sandbox = { MIDI: { Soundfont: {} } }
  vm.runInNewContext(code, sandbox, { timeout: 5000 })
  const rawMap = sandbox.MIDI?.Soundfont?.[instrumentName]
  if (!rawMap || typeof rawMap !== 'object') {
    throw new Error(`Could not find MIDI.Soundfont.${instrumentName} in downloaded script`)
  }
  return rawMap
}

function extractMidiRange(rawMap, id) {
  const midiMap = {}
  for (const [noteName, dataUri] of Object.entries(rawMap)) {
    const midi = noteNameToMidi(noteName)
    if (midi < MIN_MIDI || midi > MAX_MIDI) continue
    if (
      typeof dataUri !== 'string' ||
      (!dataUri.startsWith('data:audio/mp3;base64,') && !dataUri.startsWith('data:audio/mpeg;base64,')) ||
      dataUri.length <= 1000
    ) {
      throw new Error(`Invalid audio data URI for ${id} ${noteName} (MIDI ${midi})`)
    }
    midiMap[String(midi)] = dataUri
  }

  const missing = []
  for (let m = MIN_MIDI; m <= MAX_MIDI; m++) {
    if (!(String(m) in midiMap)) {
      missing.push(m)
    }
  }
  if (missing.length > 0) {
    throw new Error(`Missing MIDI keys in ${id}: ${missing.join(', ')}`)
  }
  return midiMap
}

async function main() {
  const args = process.argv.slice(2)
  const fromDirIdx = args.indexOf('--from-dir')
  const fromDir = fromDirIdx !== -1 ? args[fromDirIdx + 1] : null

  const outDir = resolve(process.cwd(), 'src/renderer/assets/soundfonts')
  mkdirSync(outDir, { recursive: true })

  for (const { remote, id } of INSTRUMENTS) {
    let code
    if (fromDir) {
      const srcPath = resolve(fromDir, `${remote}-mp3.js`)
      if (!existsSync(srcPath)) {
        throw new Error(`Source file not found: ${srcPath}`)
      }
      code = readFileSync(srcPath, 'utf-8')
    } else {
      const url = `${BASE_URL}/${remote}-mp3.js`
      const res = await fetch(url)
      if (!res.ok) {
        throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`)
      }
      code = await res.text()
    }

    const rawMap = parseSoundfontJs(code, remote)
    const midiMap = extractMidiRange(rawMap, id)
    const outPath = resolve(outDir, `${id}.json`)
    const json = JSON.stringify(midiMap)
    writeFileSync(outPath, json, 'utf-8')
    console.log(
      `Wrote ${id}.json (${Object.keys(midiMap).length} notes, ${(json.length / 1024).toFixed(1)} KB)`
    )
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
