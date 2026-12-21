export type GuitarToneId =
  | 'electric-guitar-jazz'
  | 'electric-guitar-clean'
  | 'acoustic-guitar-nylon'
  | 'acoustic-guitar-steel'

export const DEFAULT_GUITAR_TONE: GuitarToneId = 'electric-guitar-jazz'

export const GUITAR_TONE_OPTIONS: ReadonlyArray<{
  id: GuitarToneId
  label: string
  description: string
}> = [
  {
    id: 'electric-guitar-jazz',
    label: '爵士空心',
    description: '温暖厚实的空心爵士电吉他音色（默认）'
  },
  {
    id: 'electric-guitar-clean',
    label: '清音电琴',
    description: '通透明亮的清音单线圈电吉他音色'
  },
  {
    id: 'acoustic-guitar-nylon',
    label: '尼龙木琴',
    description: '柔润柔和的古典/Bossa 尼龙弦音色'
  },
  {
    id: 'acoustic-guitar-steel',
    label: '钢弦木琴',
    description: '颗粒感清晰的民谣钢弦原声吉他音色'
  }
]

export type DecodedSampleBank = Map<number, AudioBuffer>

const bankCache = new WeakMap<AudioContext, Map<GuitarToneId, DecodedSampleBank>>()
const inFlightCache = new WeakMap<AudioContext, Map<GuitarToneId, Promise<DecodedSampleBank>>>()
const loadedToneIds = new Set<GuitarToneId>()

async function importSoundfontJson(toneId: GuitarToneId): Promise<Record<string, string>> {
  switch (toneId) {
    case 'electric-guitar-jazz': {
      const mod = await import('@renderer/assets/soundfonts/electric-guitar-jazz.json')
      return mod.default
    }
    case 'electric-guitar-clean': {
      const mod = await import('@renderer/assets/soundfonts/electric-guitar-clean.json')
      return mod.default
    }
    case 'acoustic-guitar-nylon': {
      const mod = await import('@renderer/assets/soundfonts/acoustic-guitar-nylon.json')
      return mod.default
    }
    case 'acoustic-guitar-steel': {
      const mod = await import('@renderer/assets/soundfonts/acoustic-guitar-steel.json')
      return mod.default
    }
  }
}

function base64DataUriToArrayBuffer(dataUri: string): ArrayBuffer {
  const commaIdx = dataUri.indexOf(',')
  const base64 = commaIdx === -1 ? dataUri : dataUri.slice(commaIdx + 1)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer.slice(0)
}

/**
 * 基于前 160ms 内 3ms 滑窗 RMS 检测采样真实拨弦起音位置，剥除采样自带静音与 MP3 解码填充。
 * 在触发阈值前保留 2.5ms 缓冲以留住完整拨片瞬态，确保所有音高起音对齐误差 <= 2.5ms。
 */
export function detectSampleOnsetIndex(
  channels: readonly Float32Array[],
  sampleRate: number
): number {
  if (channels.length === 0 || sampleRate <= 0) return 0
  const length = channels[0].length
  if (length === 0) return 0

  const earlyLen = Math.min(length, Math.floor(sampleRate * 0.16))
  const win = Math.max(1, Math.floor(sampleRate * 0.003))
  if (earlyLen <= win) return 0

  const step = Math.max(1, Math.floor(sampleRate * 0.0005))
  const prefixSq = new Float64Array(earlyLen + 1)

  for (let i = 0; i < earlyLen; i++) {
    let amp = 0
    for (let ch = 0; ch < channels.length; ch++) {
      const abs = Math.abs(channels[ch][i] ?? 0)
      if (abs > amp) amp = abs
    }
    prefixSq[i + 1] = prefixSq[i] + amp * amp
  }

  let maxRms = 0
  for (let start = 0; start <= earlyLen - win; start += step) {
    const rms = Math.sqrt((prefixSq[start + win] - prefixSq[start]) / win)
    if (rms > maxRms) maxRms = rms
  }

  if (maxRms < 1e-5) return 0

  const threshold = maxRms * 0.38
  let trig = 0
  for (let start = 0; start <= earlyLen - win; start += step) {
    const rms = Math.sqrt((prefixSq[start + win] - prefixSq[start]) / win)
    if (rms >= threshold) {
      trig = start
      break
    }
  }

  return Math.max(0, trig - Math.floor(sampleRate * 0.0025))
}

/**
 * 计算起音后前 120ms 的感知响度归一化增益，消除同一音色库内不同音高之间过大的音量落差并防止削波。
 */
export function computeSampleGainNormalization(
  channels: readonly Float32Array[],
  startSample: number,
  sampleRate: number
): number {
  if (channels.length === 0 || sampleRate <= 0) return 1
  const length = channels[0].length
  const safeStart = Math.max(0, Math.min(startSample, length))
  if (safeStart >= length) return 1

  const rmsLen = Math.min(length - safeStart, Math.floor(sampleRate * 0.12))
  if (rmsLen <= 0) return 1

  let sumSq = 0
  let count = 0
  for (let ch = 0; ch < channels.length; ch++) {
    const data = channels[ch]
    const end = safeStart + rmsLen
    for (let i = safeStart; i < end; i++) {
      const v = data[i]
      sumSq += v * v
    }
    count += rmsLen
  }

  let peak = 0
  for (let ch = 0; ch < channels.length; ch++) {
    const data = channels[ch]
    for (let i = safeStart; i < data.length; i++) {
      const abs = Math.abs(data[i])
      if (abs > peak) peak = abs
    }
  }

  const rms = Math.sqrt(sumSq / Math.max(1, count))
  if (rms < 1e-5 || peak < 1e-5) return 1

  const targetGain = 0.095 / rms
  const clamped = Math.max(0.55, Math.min(1.85, targetGain))
  return Math.min(clamped, 0.92 / peak)
}

function trimAndNormalizeAudioBuffer(ctx: AudioContext, rawBuffer: AudioBuffer): AudioBuffer {
  const numChannels = rawBuffer.numberOfChannels
  const channels: Float32Array[] = []
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(rawBuffer.getChannelData(ch))
  }

  const startSample = detectSampleOnsetIndex(channels, rawBuffer.sampleRate)
  const gainNorm = computeSampleGainNormalization(channels, startSample, rawBuffer.sampleRate)
  const outLength = Math.max(1, rawBuffer.length - startSample)
  const outBuffer = ctx.createBuffer(numChannels, outLength, rawBuffer.sampleRate)
  const fadeSamples = startSample > 0 ? Math.min(outLength, Math.floor(rawBuffer.sampleRate * 0.0015)) : 0

  for (let ch = 0; ch < numChannels; ch++) {
    const src = channels[ch]
    const dst = outBuffer.getChannelData(ch)
    for (let i = 0; i < outLength; i++) {
      const fade = i < fadeSamples ? i / Math.max(1, fadeSamples) : 1
      dst[i] = (src[startSample + i] ?? 0) * gainNorm * fade
    }
  }

  return outBuffer
}

/**
 * 在已解码采样库中查找目标 MIDI 音高对应的 AudioBuffer 及变调倍率。
 * - 若存在原生采样则返回 `playbackRate: 1`；
 * - 若超出采样音域则返回最近音高的样本并通过半音比计算 `playbackRate`。
 */
export function resolveSampleBuffer(
  bank: DecodedSampleBank,
  targetMidi: number
): { buffer: AudioBuffer; playbackRate: number } | null {
  const exact = bank.get(targetMidi)
  if (exact) {
    return { buffer: exact, playbackRate: 1 }
  }

  if (bank.size === 0) return null

  let nearestMidi = -1
  let nearestBuffer: AudioBuffer | null = null
  let minDiff = Infinity

  for (const [midi, buffer] of bank.entries()) {
    const diff = Math.abs(targetMidi - midi)
    if (diff < minDiff) {
      minDiff = diff
      nearestMidi = midi
      nearestBuffer = buffer
    }
  }

  if (!nearestBuffer) return null
  return {
    buffer: nearestBuffer,
    playbackRate: Math.pow(2, (targetMidi - nearestMidi) / 12)
  }
}

export function isToneLoaded(toneId: GuitarToneId): boolean {
  return loadedToneIds.has(toneId)
}

/**
 * 懒加载并离线解码指定吉他音色的全半音阶采样库（按 AudioContext 与音色去重缓存）。
 */
export async function loadGuitarSampleBank(
  ctx: AudioContext,
  toneId: GuitarToneId
): Promise<DecodedSampleBank> {
  let ctxBanks = bankCache.get(ctx)
  if (!ctxBanks) {
    ctxBanks = new Map()
    bankCache.set(ctx, ctxBanks)
  }
  const cached = ctxBanks.get(toneId)
  if (cached) {
    loadedToneIds.add(toneId)
    return cached
  }

  let ctxInFlight = inFlightCache.get(ctx)
  if (!ctxInFlight) {
    ctxInFlight = new Map()
    inFlightCache.set(ctx, ctxInFlight)
  }
  const pending = ctxInFlight.get(toneId)
  if (pending) return pending

  const loadPromise = (async (): Promise<DecodedSampleBank> => {
    const rawMap = await importSoundfontJson(toneId)
    const entries = Object.entries(rawMap)
      .map(([midiStr, uri]) => [Number(midiStr), uri] as const)
      .filter(([midi, uri]) => Number.isInteger(midi) && typeof uri === 'string')

    const bank: DecodedSampleBank = new Map()
    const batchSize = 12

    for (let i = 0; i < entries.length; i += batchSize) {
      const batch = entries.slice(i, i + batchSize)
      const decoded = await Promise.all(
        batch.map(async ([midi, uri]) => {
          const arrayBuffer = base64DataUriToArrayBuffer(uri)
          const rawAudioBuffer = await ctx.decodeAudioData(arrayBuffer)
          const audioBuffer = trimAndNormalizeAudioBuffer(ctx, rawAudioBuffer)
          return [midi, audioBuffer] as const
        })
      )
      for (const [midi, audioBuffer] of decoded) {
        bank.set(midi, audioBuffer)
      }
    }

    ctxBanks!.set(toneId, bank)
    loadedToneIds.add(toneId)
    return bank
  })()

  ctxInFlight.set(toneId, loadPromise)
  try {
    return await loadPromise
  } finally {
    if (ctxInFlight.get(toneId) === loadPromise) {
      ctxInFlight.delete(toneId)
    }
  }
}
