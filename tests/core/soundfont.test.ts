import { readFileSync } from 'fs'
import { resolve } from 'path'
import { describe, expect, it } from 'vitest'
import {
  GUITAR_TONE_OPTIONS,
  computeSampleGainNormalization,
  detectSampleOnsetIndex,
  resolveSampleBuffer,
  type DecodedSampleBank
} from '@renderer/services/soundfontLoader'

describe('Offline Guitar Soundfonts', () => {
  it('bundles all 4 offline guitar JSON banks with complete MIDI 36..96 MP3 samples', () => {
    const soundfontDir = resolve(__dirname, '../../src/renderer/assets/soundfonts')

    for (const option of GUITAR_TONE_OPTIONS) {
      const filePath = resolve(soundfontDir, `${option.id}.json`)
      const raw = readFileSync(filePath, 'utf-8')
      const parsed = JSON.parse(raw) as Record<string, string>

      expect(Object.keys(parsed)).toHaveLength(61)
      for (let midi = 36; midi <= 96; midi++) {
        const uri = parsed[String(midi)]
        expect(typeof uri).toBe('string')
        expect(uri.startsWith('data:audio/mp3;base64,') || uri.startsWith('data:audio/mpeg;base64,')).toBe(
          true
        )
        expect(uri.length).toBeGreaterThan(1000)
      }
    }
  })

  it('resolves exact MIDI samples at playbackRate 1 and shifts nearest sample when out of range', () => {
    const buf36 = { duration: 1 } as unknown as AudioBuffer
    const buf60 = { duration: 1 } as unknown as AudioBuffer
    const buf96 = { duration: 1 } as unknown as AudioBuffer

    const bank: DecodedSampleBank = new Map([
      [36, buf36],
      [60, buf60],
      [96, buf96]
    ])

    const exact = resolveSampleBuffer(bank, 60)
    expect(exact).not.toBeNull()
    expect(exact?.buffer).toBe(buf60)
    expect(exact?.playbackRate).toBe(1)

    const lowOut = resolveSampleBuffer(bank, 34)
    expect(lowOut).not.toBeNull()
    expect(lowOut?.buffer).toBe(buf36)
    expect(lowOut?.playbackRate).toBeCloseTo(Math.pow(2, -2 / 12), 8)

    const highOut = resolveSampleBuffer(bank, 100)
    expect(highOut).not.toBeNull()
    expect(highOut?.buffer).toBe(buf96)
    expect(highOut?.playbackRate).toBeCloseTo(Math.pow(2, 4 / 12), 8)

    expect(resolveSampleBuffer(new Map(), 60)).toBeNull()
  })

  it('aligns variable leading silence so attack transient sits within 3ms of start', () => {
    const sr = 44100
    const totalLen = Math.floor(sr * 0.3)

    const makeSignal = (delayMs: number): Float32Array => {
      const buf = new Float32Array(totalLen)
      const delaySamples = Math.floor((delayMs / 1000) * sr)
      for (let i = 0; i < totalLen; i++) {
        if (i < delaySamples) {
          // 5% faint pre-pluck room noise / MP3 priming ripple
          buf[i] = Math.sin(i * 0.25) * 0.025
        } else {
          const dt = (i - delaySamples) / sr
          buf[i] = Math.sin(2 * Math.PI * 330 * dt) * Math.exp(-dt * 4) * 0.5
        }
      }
      return buf
    }

    const findWindowOnsetMs = (buf: Float32Array): number => {
      const earlyLen = Math.min(buf.length, Math.floor(sr * 0.16))
      const win = Math.max(1, Math.floor(sr * 0.003))
      const step = Math.max(1, Math.floor(sr * 0.0005))
      const prefixSq = new Float64Array(earlyLen + 1)
      for (let i = 0; i < earlyLen; i++) {
        prefixSq[i + 1] = prefixSq[i] + buf[i] * buf[i]
      }
      let maxRms = 0
      for (let s = 0; s <= earlyLen - win; s += step) {
        const rms = Math.sqrt((prefixSq[s + win] - prefixSq[s]) / win)
        if (rms > maxRms) maxRms = rms
      }
      const threshold = maxRms * 0.38
      for (let s = 0; s <= earlyLen - win; s += step) {
        const rms = Math.sqrt((prefixSq[s + win] - prefixSq[s]) / win)
        if (rms >= threshold) return (s / sr) * 1000
      }
      return -1
    }

    for (const delayMs of [0, 25, 55]) {
      const signal = makeSignal(delayMs)
      const startSample = detectSampleOnsetIndex([signal], sr)
      const trimmed = signal.subarray(startSample)
      const onsetAfterTrimMs = findWindowOnsetMs(trimmed)
      expect(onsetAfterTrimMs).toBeGreaterThanOrEqual(0)
      expect(onsetAfterTrimMs).toBeLessThanOrEqual(3)
    }

    // Pure silence returns 0 without crashing
    expect(detectSampleOnsetIndex([new Float32Array(totalLen)], sr)).toBe(0)
  })

  it('normalizes sample loudness within safe headroom and clamps extreme ratios', () => {
    const sr = 44100
    const len = Math.floor(sr * 0.2)

    const makeSine = (amp: number): Float32Array => {
      const buf = new Float32Array(len)
      for (let i = 0; i < len; i++) {
        buf[i] = Math.sin((2 * Math.PI * 220 * i) / sr) * amp
      }
      return buf
    }

    // Very quiet sample (RMS ~0.014): boosted, capped at 1.85
    const quietGain = computeSampleGainNormalization([makeSine(0.02)], 0, sr)
    expect(quietGain).toBeCloseTo(1.85, 4)

    // Moderately quiet sample with high transient spike: respects 0.92 / peak headroom cap
    const spiky = makeSine(0.08) // RMS ~0.056 -> target ~1.68, unless spike caps it
    spiky[50] = 0.75 // peak 0.75 -> max gain 0.92 / 0.75 = 1.2267
    const spikyGain = computeSampleGainNormalization([spiky], 0, sr)
    expect(spikyGain).toBeLessThanOrEqual(0.92 / 0.75 + 1e-6)
    expect(spikyGain * 0.75).toBeLessThanOrEqual(0.92 + 1e-6)

    // Very loud sample (RMS ~0.56): attenuated, floored at 0.55
    const loudGain = computeSampleGainNormalization([makeSine(0.8)], 0, sr)
    expect(loudGain).toBeCloseTo(0.55, 4)
  })
})
