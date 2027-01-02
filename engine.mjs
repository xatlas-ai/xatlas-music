// Shared Web Audio chain for real-time playback and offline rendering.
export const neutral = () => ({
  pan: 0,
  low: 0,
  mid: 0,
  high: 0,
  dynamics: 0,
  saturation: 0,
  echo: 0,
  room: 0,
})
const impulses = new WeakMap()
function impulse(ctx) {
  if (!impulses.has(ctx)) {
    const b = ctx.createBuffer(2, Math.round(ctx.sampleRate * 1.15), ctx.sampleRate)
    let seed = 17
    for (let c = 0; c < 2; c++) {
      const a = b.getChannelData(c)
      for (let i = 0; i < a.length; i++) {
        seed = (seed * 16807) % 2147483647
        a[i] = (seed / 1073741824 - 1) * (1 - i / a.length) ** 3
      }
    }
    impulses.set(ctx, b)
  }
  return impulses.get(ctx)
}
export function channel(ctx, source, dest, gain, fx, bpm, live = false) {
  const volume = ctx.createGain()
  let tail = source
  const chain = (node) => {
    tail.connect(node)
    tail = node
    return node
  }
  const filters = [
    ['lowshelf', 110],
    ['peaking', 1800],
    ['highshelf', 7500],
  ].map(([type, freq]) => {
    const f = chain(ctx.createBiquadFilter())
    f.type = type
    f.frequency.value = freq
    return f
  })
  // Web Audio compressors use 6 ms of lookahead, even at 1:1. Keep dry stems aligned.
  let compressor, dry, wet
  if (live || fx.dynamics) {
    const input = tail,
      join = ctx.createGain(),
      delay = ctx.createDelay(0.02)
    delay.delayTime.value = Math.floor(0.006 * ctx.sampleRate) / ctx.sampleRate
    compressor = ctx.createDynamicsCompressor()
    compressor.attack.value = 0.012
    compressor.release.value = 0.18
    compressor.knee.value = 8
    dry = ctx.createGain()
    wet = ctx.createGain()
    input.connect(delay).connect(dry).connect(join)
    input.connect(compressor).connect(wet).connect(join)
    tail = join
  } else if (ctx.atlasDelay) {
    const delay = chain(ctx.createDelay(0.02))
    delay.delayTime.value = ctx.atlasDelay / ctx.sampleRate
  }
  const shape = chain(ctx.createWaveShaper())
  const pan = chain(ctx.createStereoPanner())
  chain(volume)
  const out = ctx.createGain()
  volume.connect(out)
  const sends = {}
  const meter = live ? ctx.createAnalyser() : null
  if (meter) {
    meter.fftSize = 1024
    out.connect(meter)
  }
  out.connect(dest)
  let strength
  function set(level, settings, init = false) {
    const param = (p, v) => {
      if (init) p.value = v
      else p.setTargetAtTime(v, ctx.currentTime, 0.008)
    }
    param(volume.gain, level)
    param(pan.pan, settings.pan / 100)
    filters.forEach((f, i) => param(f.gain, settings[['low', 'mid', 'high'][i]]))
    if (compressor) {
      param(compressor.threshold, -10 - settings.dynamics * 0.26)
      param(compressor.ratio, 1 + settings.dynamics * 0.07)
      param(dry.gain, settings.dynamics ? 0 : 1)
      param(wet.gain, settings.dynamics ? 1 : 0)
    }
    if (strength !== settings.saturation) {
      strength = settings.saturation
      const k = strength / 25
      shape.curve = k
        ? Float32Array.from({ length: 4097 }, (_, i) => Math.tanh((i / 2048 - 1) * (1 + k)) / (1 + k * 0.55))
        : null
    }
    for (const key of ['room', 'echo']) {
      if (settings[key] && !sends[key]) {
        const effect = key === 'room' ? ctx.createConvolver() : ctx.createDelay(2)
        if (key === 'room') effect.buffer = impulse(ctx)
        else effect.delayTime.value = 30 / bpm
        sends[key] = ctx.createGain()
        sends[key].gain.value = 0
        volume.connect(effect).connect(sends[key]).connect(out)
      }
      if (sends[key]) param(sends[key].gain, settings[key] / 100)
    }
  }
  set(gain, fx, true)
  return {
    set,
    meter,
    disconnect() {
      out.disconnect()
    },
  }
}
export async function render({ buffers, gains, effects, bpm, from, to, rate = 44100 }) {
  const frames = Math.round((to - from) * rate)
  const delay = effects.some((fx, i) => gains[i] && fx.dynamics) ? Math.floor(0.006 * rate) : 0
  const ctx = new OfflineAudioContext(2, frames + delay, rate)
  ctx.atlasDelay = delay
  buffers.forEach((audio, i) => {
    if (!gains[i]) return
    const source = ctx.createBufferSource()
    source.buffer = audio
    channel(ctx, source, ctx.destination, gains[i], effects[i], bpm)
    source.start(0, from)
  })
  const raw = await ctx.startRendering()
  if (!delay) return raw
  const result = ctx.createBuffer(2, frames, rate)
  for (let c = 0; c < 2; c++) result.copyToChannel(raw.getChannelData(c).subarray(delay), c)
  return result
}
export function wav(buffer, bits = 24, trim = 1) {
  const step = bits / 8,
    len = buffer.length * step * 2
  const bytes = new ArrayBuffer(44 + len),
    v = new DataView(bytes)
  const str = (i, s) => [...s].forEach((c, j) => v.setUint8(i + j, c.charCodeAt(0)))
  const u32 = (i, x) => v.setUint32(i, x, true),
    u16 = (i, x) => v.setUint16(i, x, true)
  str(0, 'RIFF')
  u32(4, 36 + len)
  str(8, 'WAVEfmt ')
  u32(16, 16)
  u16(20, bits === 32 ? 3 : 1)
  u16(22, 2)
  u32(24, buffer.sampleRate)
  u32(28, buffer.sampleRate * step * 2)
  u16(32, step * 2)
  u16(34, bits)
  str(36, 'data')
  u32(40, len)
  for (let c = 0; c < 2; c++) {
    const samples = buffer.getChannelData(c)
    for (let k = 0, p = 44 + c * step; k < samples.length; k++, p += 2 * step) {
      const x = samples[k] * trim
      if (bits === 32) v.setFloat32(p, x, true)
      else {
        const scale = bits === 24 ? 8388608 : 32768
        const n = Math.max(-scale, Math.min(scale - 1, Math.round(x * scale)))
        if (bits === 24) {
          v.setUint8(p, n)
          v.setInt16(p + 1, n >> 8, true)
        } else v.setInt16(p, n, true)
      }
    }
  }
  return bytes
}
export function download(data, filename, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
// BS.1770 stereo K weighting, 400 ms blocks with 75% overlap and two-stage gating.
// Intersample peak estimate uses four phases of a windowed sinc kernel.
export function measure(audio) {
  const rate = audio.sampleRate
  const hop = Math.round(rate / 10),
    sums = new Float64Array(Math.ceil(audio.length / hop))
  const k1 = Math.tan((Math.PI * 1681.974450955533) / rate),
    k2 = Math.tan((Math.PI * 38.13547087602444) / rate)
  const q1 = 0.7071752369554196,
    q2 = 0.5003270373238773
  const vh = 10 ** (3.999843853973347 / 20),
    vb = vh ** 0.4996667741545416
  const d1 = 1 + k1 / q1 + k1 * k1,
    d2 = 1 + k2 / q2 + k2 * k2
  const a0 = (vh + (vb * k1) / q1 + k1 * k1) / d1,
    a1 = (2 * (k1 * k1 - vh)) / d1,
    a2 = (vh - (vb * k1) / q1 + k1 * k1) / d1
  const b1 = (2 * (k1 * k1 - 1)) / d1,
    b2 = (1 - k1 / q1 + k1 * k1) / d1
  const c1 = (2 * (k2 * k2 - 1)) / d2,
    c2 = (1 - k2 / q2 + k2 * k2) / d2
  const filters = [0.25, 0.5, 0.75].map((t) =>
    Float64Array.from({ length: 16 }, (_, i) => {
      const x = Math.PI * (i - 7 - t)
      return (Math.sin(x) / x) * (0.5 + 0.5 * Math.cos(x / 8))
    }),
  )
  let peak = 0,
    sample = 0
  for (let ch = 0; ch < 2; ch++) {
    const x = audio.getChannelData(ch)
    let x1 = 0,
      x2 = 0,
      y1 = 0,
      y2 = 0,
      z1 = 0,
      z2 = 0
    for (let i = 0; i < x.length; i++) {
      const y = a0 * x[i] + a1 * x1 + a2 * x2 - b1 * y1 - b2 * y2
      const z = y - 2 * y1 + y2 - c1 * z1 - c2 * z2
      sums[Math.floor(i / hop)] += z * z
      x2 = x1
      x1 = x[i]
      y2 = y1
      y1 = y
      z2 = z1
      z1 = z
      sample = Math.max(sample, Math.abs(x[i]))
    }
    peak = Math.max(peak, sample)
    for (const f of filters) {
      for (let i = 0; i < x.length - 15; i++) {
        let v = 0
        for (let j = 0; j < 16; j++) v += x[i + j] * f[j]
        peak = Math.max(peak, Math.abs(v))
      }
    }
  }
  const blocks = []
  for (let j = 0; j + 4 <= Math.floor(audio.length / hop); j++) {
    const e = (sums[j] + sums[j + 1] + sums[j + 2] + sums[j + 3]) / (4 * hop)
    if (e > 10 ** ((-70 + 0.691) / 10)) blocks.push(e)
  }
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)
  const gate = mean(blocks) / 10
  return {
    lufs: -0.691 + 10 * Math.log10(mean(blocks.filter((e) => e >= gate))),
    truePeak: 20 * Math.log10(peak),
    sample,
  }
}
export const kit = ['Kick', 'Snare', 'Hat', 'Open hat']
export const pattern = () => ['1000001000100000', '0000000010000000', '1010101010101010', '0000000000000010']
function hits(grid, swing, bars, fn) {
  for (let b = 0; b < bars; b++)
    for (let i = 0; i < 16; i++)
      for (let k = 0; k < kit.length; k++) {
        if (grid[k][i] === '1') fn(k, b * 16 + i + (i % 2 ? swing / 100 : 0))
      }
}
export function drumBuffer(ctx, grid, swing, bpm, seconds) {
  const rate = ctx.sampleRate,
    beat = ctx.createBuffer(1, Math.round(rate * seconds), rate),
    x = beat.getChannelData(0)
  let seed = 47
  hits(grid, swing, Math.ceil((seconds * bpm) / 240), (k, step) => {
    const pos = Math.round(((step * 15) / bpm) * rate)
    let last = 0
    for (let i = 0; i < rate * 0.45 && pos + i < x.length; i++) {
      const t = i / rate
      seed = (seed * 16807) % 2147483647
      const noise = seed / 1073741824 - 1
      const val =
        k === 0
          ? 0.8 * Math.sin(2 * Math.PI * (48 * t + 2.5 * (1 - Math.exp(-40 * t)))) * Math.exp(-10 * t)
          : k === 1
            ? (0.42 * noise + 0.26 * Math.sin(2 * Math.PI * 194 * t)) * Math.exp(-21 * t)
            : 0.14 * (noise - last) * Math.exp(-(k === 2 ? 82 : 14) * t)
      x[pos + i] += val
      last = noise
    }
  })
  return beat
}
export function midi(grid, swing, bpm, bars) {
  const tempo = Math.round(6e7 / bpm),
    body = [0, 255, 81, 3, tempo >> 16, tempo >> 8, tempo]
  let previous = 0
  function delta(time) {
    let n = time - previous
    const arr = [n & 127]
    while ((n >>= 7)) arr.unshift((n & 127) | 128)
    body.push(...arr)
    previous = time
  }
  const events = []
  hits(grid, swing, bars, (k, t) => {
    const tick = Math.round(t * 96),
      note = [36, 38, 42, 46][k]
    events.push([tick, 153, note, k < 2 ? 108 : 78], [tick + 18, 137, note, 0])
  })
  for (const [t, ...data] of events.sort((a, b) => a[0] - b[0])) {
    delta(t)
    body.push(...data)
  }
  delta(bars * 16 * 96)
  body.push(255, 47, 0)
  return Uint8Array.from([
    77,
    84,
    104,
    100,
    0,
    0,
    0,
    6,
    0,
    0,
    0,
    1,
    1,
    128,
    77,
    84,
    114,
    107,
    0,
    0,
    body.length >> 8,
    body.length,
    ...body,
  ])
}
export function splice(ctx, original, from, to, op, value) {
  const rate = original.sampleRate,
    a = Math.round(from * rate),
    b = Math.min(original.length, Math.round(to * rate))
  const out = ctx.createBuffer(original.numberOfChannels, original.length, rate)
  for (let c = 0; c < original.numberOfChannels; c++) {
    const x = original.getChannelData(c),
      y = out.getChannelData(c)
    y.set(x)
    if (op === 'copy' || op === 'move') {
      const dst = Math.round(value * rate)
      if (dst < 0 || dst + b - a > y.length + 1) throw Error('目标位置超出工程长度')
      if (op === 'move') y.fill(0, a, b)
      y.set(x.subarray(a, Math.min(b, a + y.length - dst)), dst)
    } else if (op === 'replace') {
      const z = value.getChannelData(Math.min(c, value.numberOfChannels - 1))
      y.fill(0, a, b)
      y.set(z.subarray(0, b - a), a)
    } else
      for (let i = a; i < b; i++) {
        const f = (i - a) / Math.max(1, b - a - 1)
        y[i] *= op === 'fadeIn' ? f : op === 'fadeOut' ? 1 - f : op === 'gain' ? 10 ** (value / 20) : 0
      }
  }
  return out
}
