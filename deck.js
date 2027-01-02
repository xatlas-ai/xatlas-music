import { lanes, mixRecipe } from './music-advisor.mjs?v=3'

const $ = (id) => document.getElementById(id)
export const asset = (id, name) => window.musicFiles?.[id + '/' + name] ?? './audio/' + id + '/' + name
export const clock = (x) =>
  String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(Math.floor(x % 60)).padStart(2, '0')
export function wave(canvas, bins, color) {
  const c = canvas.getContext('2d')
  const w = (canvas.width = bins.length * 3),
    h = (canvas.height = 108)
  c.fillStyle = color
  for (let i = 0; i < bins.length; i++) {
    const height = Math.max(1, Math.min(1, bins[i]) * h)
    c.fillRect(i * 3, (h - height) / 2, 2.4, height)
  }
}
function waveform(tracks, canvas, color) {
  const n = 790,
    a = tracks[0].getChannelData(0),
    b = tracks[0].getChannelData(tracks[0].numberOfChannels - 1)
  const left = tracks[1]?.getChannelData(0),
    right = tracks[1]?.getChannelData(tracks[1].numberOfChannels - 1)
  const peaks = new Float32Array(n)
  for (let i = 0; i < a.length; i++) {
    const k = Math.floor((i * n) / a.length)
    peaks[k] = Math.max(peaks[k], Math.abs(a[i] + (left?.[i] ?? 0)), Math.abs(b[i] + (right?.[i] ?? 0)))
  }
  const top = Math.max(0.0001, ...peaks)
  wave(
    canvas,
    peaks.map((v) => (v / top) ** 0.72),
    color,
  )
}
export function createDeck(onChange, onEnd) {
  let ctx,
    main,
    mixBus,
    meters,
    meterData,
    peak = 0,
    analyser,
    bins,
    current,
    buffers = [],
    sources = [],
    nodes = [],
    ready = false,
    loading = false,
    playing = false,
    request = 0
  let position = 0,
    started = 0,
    duration = 0,
    loop = false,
    size = 0,
    start = 0,
    end = 0,
    detailed = false,
    groups = [],
    mode = 'mix',
    autoStart = false,
    solo = new Set(),
    muted = new Set(),
    levels = [],
    abort,
    raf
  const edits = new Map(),
    mixes = new Map()
  let originals = []
  const ids = lanes.map((l) => l[0])
  const auditions = { dry: [0], voice: [0, 1], beat: [2, 3, 4, 5], drums: [2], bass: [3], music: [4, 5] }
  function db(i, monitor = true) {
    if (monitor && mode !== 'mix') {
      if (!auditions[mode].includes(i)) return null
      if (i === 1 && edits.has(current.id + 'dry') && muted.has(i)) return null
    } else if (muted.has(i) || (solo.size && !solo.has(i))) return null
    return levels[i]
  }
  const amp = (i) => (db(i) === null ? 0 : 10 ** (db(i) / 20))
  function now() {
    if (!playing) return position
    const time = Math.max(position, ctx.currentTime - started)
    return loop && time >= end ? start + ((time - start) % (end - start)) : Math.min(duration, time)
  }
  function clearPeak() {
    peak = 0
    $('peak').textContent = '峰值 — dBFS'
    $('peak').classList.remove('hot')
  }
  function meter() {
    let max = peak
    for (const channel of meters) {
      channel.getFloatTimeDomainData(meterData)
      for (const v of meterData) max = Math.max(max, Math.abs(v))
    }
    if (max <= peak) return
    peak = max
    $('peak').textContent = '峰值 ' + (20 * Math.log10(peak)).toFixed(1) + ' dBFS'
    $('peak').classList.toggle('hot', peak >= 1)
  }
  $('peak').onclick = clearPeak
  const status = (text) => ($('status').textContent = text)
  function init() {
    if (!ctx) {
      ctx = new AudioContext({ sampleRate: 44100 })
      main = ctx.createGain()
      mixBus = ctx.createGain()
      mixBus.connect(main)
      const splitter = ctx.createChannelSplitter(2)
      mixBus.connect(splitter)
      meters = [0, 1].map((i) => {
        const tap = ctx.createAnalyser()
        tap.fftSize = 4096
        splitter.connect(tap, i)
        return tap
      })
      meterData = new Float32Array(meters[0].fftSize)
      main.gain.value = $('master').value / 100
      analyser = ctx.createAnalyser()
      analyser.fftSize = 2048
      bins = new Uint8Array(analyser.frequencyBinCount)
      main.connect(analyser).connect(ctx.destination)
    }
  }
  const grouped = [[0, 1], [2], [3], [4, 5]]
  const names = ['人声', '鼓组', '贝斯', '乐器']
  function controls() {
    $('channels').replaceChildren()
    $('waves').replaceChildren()
    $('detail').textContent = detailed ? '收起为四组' : '展开六轨'
    $('detail').setAttribute('aria-pressed', detailed)
    $('player').classList.toggle('grouped', !detailed)
    groups = (detailed ? lanes.map((_, i) => [i]) : grouped).map((indices, k) => {
      const first = indices[0],
        col = lanes[first][2]
      const label = detailed ? current.labels?.[first] || lanes[first][1] : names[k]
      const row = document.createElement('div')
      row.className = 'channel'
      row.style.setProperty('--col', col)
      row.innerHTML = `<div><b>${label}</b><button aria-label="静音 ${label}">M</button><button aria-label="独听 ${label}">S</button></div><label><input type="range" aria-label="${label} 音量" min="-36" max="6" step=".5"><output></output></label>`
      const buttons = row.querySelectorAll('button'),
        slider = row.querySelector('input'),
        output = row.querySelector('output')
      if (current.separated && detailed && first === 1)
        row.querySelector('b').title = '分离人声减去近干声，含混响和分离残留'
      buttons.forEach(
        (b, j) =>
          (b.onclick = () => {
            mode = 'mix'
            const set = j ? solo : muted,
              clear = indices.every((i) => set.has(i))
            for (const i of indices) {
              if (clear) set.delete(i)
              else {
                set.add(i)
                ;(j ? muted : solo).delete(i)
              }
            }
            update()
          }),
      )
      // Use the loudest member as the group fader reference. Preserve internal balance.
      const high = () => Math.max(...indices.map((i) => levels[i]))
      slider.oninput = () => {
        const change = +slider.value - high()
        for (const i of indices) levels[i] = +(levels[i] + change).toFixed(4)
        update()
      }
      $('channels').append(row)
      const canvas = document.createElement('canvas')
      canvas.id = 'wave-' + ids[first]
      $('waves').append(canvas)
      return { indices, buttons, row, slider, output, canvas, col, high }
    })
    if (ready) {
      draw()
      update()
    }
  }
  function draw(changed) {
    for (const group of groups) {
      const { indices, row, canvas, col } = group
      if (changed !== undefined && !indices.includes(changed)) continue
      waveform(
        indices.map((i) => buffers[i]),
        canvas,
        col,
      )
      row.classList.toggle(
        'edited',
        indices.some((i) => edits.has(current.id + ids[i])),
      )
    }
  }
  function update() {
    nodes.forEach((node, i) => node.gain.setTargetAtTime(amp(i), ctx.currentTime, 0.008))
    for (const { indices, canvas, buttons, slider, output, high } of groups) {
      const value = high()
      const low = Math.min(...indices.map((i) => levels[i]))
      slider.min = -36 + (value - low)
      slider.value = value
      output.textContent = (value > 0 ? '+' : '') + Number(value.toFixed(2)) + ' dB'
      canvas.classList.toggle(
        'off',
        indices.every((i) => db(i) === null),
      )
      buttons.forEach((b, j) => {
        const count = indices.filter((i) => (j ? solo : muted).has(i)).length
        b.setAttribute('aria-pressed', count === indices.length ? 'true' : count ? 'mixed' : 'false')
      })
    }
    for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.mode === mode)
  }
  function preset(next) {
    mode = next
    update()
  }
  $('detail').onclick = () => {
    detailed = !detailed
    controls()
  }
  function apply(recipe) {
    if (
      !recipe ||
      recipe.project !== current.id ||
      recipe.version !== 1 ||
      !recipe.db ||
      Object.keys(recipe.db).length !== ids.length
    )
      throw Error('请选择当前项目的完整混音方案')
    const v = mixRecipe({ project: current.id, levels: JSON.stringify(recipe.db) }).db
    mode = 'mix'
    solo.clear()
    muted.clear()
    levels = ids.map((id, i) => {
      if (v[id] === null) muted.add(i)
      return v[id] ?? 0
    })
    update()
  }
  function recipe(monitor = true) {
    return { version: 1, project: current.id, db: Object.fromEntries(ids.map((id, i) => [id, db(i, monitor)])) }
  }
  function paint() {
    const t = now(),
      frac = duration ? t / duration : 0
    $('needle').style.left = 100 * frac + '%'
    $('at').textContent = clock(t) + '.' + (Math.floor(t * 10) % 10)
    $('miniClock').textContent = clock(t)
    $('seek').value = $('miniTime').value = frac * 10000
    if (playing) meter()
    if (!$('player').hidden && analyser) {
      const canvas = $('spectrum'),
        g = canvas.getContext('2d')
      analyser.getByteFrequencyData(bins)
      g.clearRect(0, 0, canvas.width, canvas.height)
      for (let i = 0; i < 72; i++) {
        const j = Math.floor(Math.pow(810, i / 72)),
          v = playing ? bins[j] / 255 : 0
        g.fillStyle = i > 58 ? '#ff8154' : '#b3f5c5'
        g.fillRect(i * 8, 100, 5, -(2 + v * 98))
      }
    }
  }
  function tick() {
    paint()
    if (!playing) return
    if (now() >= duration) {
      pause()
      position = 0
      paint()
      onEnd()
      return
    }
    raf = requestAnimationFrame(tick)
  }
  function halt() {
    cancelAnimationFrame(raf)
    sources.forEach((s) => {
      s.stop()
      s.disconnect()
    })
    nodes.forEach((n) => n.disconnect())
    sources = []
    nodes = []
    playing = false
  }
  function pause() {
    autoStart = false
    position = now()
    halt()
    paint()
    onChange()
  }
  function play() {
    init()
    ctx.resume()
    if (loading) {
      autoStart = true
      onChange()
      return
    }
    if (!ready || playing) return
    if (position >= duration - 0.001 || (loop && position >= end)) position = loop ? start : 0
    const when = ctx.currentTime + 0.025
    started = when - position
    buffers.forEach((audio, i) => {
      const node = ctx.createGain(),
        source = ctx.createBufferSource()
      node.gain.value = amp(i)
      source.buffer = audio
      source.connect(node).connect(mixBus)
      source.loop = loop
      source.loopStart = start
      source.loopEnd = end
      source.start(when, position)
      nodes.push(node)
      sources.push(source)
    })
    playing = true
    onChange()
    tick()
  }
  function seek(fraction) {
    const resume = playing
    halt()
    position = duration * Math.min(1, Math.max(0, fraction))
    if (loop && size && (position < start || position >= end)) range()
    if (resume) play()
    else paint()
  }
  async function load(song, autoplay = false, fraction = 0) {
    init()
    endTrial(false)
    autoStart = autoplay
    if (autoplay) ctx.resume()
    if (current && ready) mixes.set(current.id, recipe(false))
    const token = ++request
    abort?.abort()
    abort = new AbortController()
    halt()
    buffers = []
    originals = []
    position = 0
    current = song
    ready = false
    loading = true
    duration = song.frames ? song.frames / 44100 : (16 * 240) / song.bpm
    position = duration * Math.min(1, Math.max(0, fraction))
    const bars = song.bars || 16
    $('modes').querySelector('[data-mode=dry]').textContent = song.separated ? '近干声' : '干声'
    const ruler = $('ruler')
    ruler.innerHTML = song.separated
      ? [0, 1, 2, 3].map((i) => '<span>' + clock((duration * i) / 4) + '</span>').join('')
      : '<span>01　前奏</span><span>05　主歌</span><span>13　尾奏</span>'
    ruler.style.gridTemplateColumns = song.separated ? 'repeat(4,1fr)' : ''
    $('surface').style.backgroundSize = song.separated ? 800 / bars + '% 100%, ' + 1600 / bars + '% 100%' : ''
    loop = false
    size = 0
    range()
    clearPeak()
    controls()
    $('label').src = asset(song.id, 'cover.webp')
    $('meta').textContent = song.bpm + ' BPM　 /　' + (song.artist || song.key + '　 /　' + song.genre)
    $('duration').textContent = '/ ' + clock(duration)
    for (const c of $('waves').children) c.width = 1
    apply(mixes.get(song.id) ?? mixRecipe({ project: song.id }))
    paint()
    onChange()
    let decoded = 0
    status('正在准备分轨 · 0/6')
    try {
      const items = await Promise.all(
        ids.map(async (id) => {
          const res = await fetch(asset(song.id, id + '.mp3'), { signal: abort.signal })
          if (!res.ok) throw Error(id)
          const data = await res.arrayBuffer()
          if (token !== request) return
          const track = await ctx.decodeAudioData(data)
          if (token === request && loading) status('正在准备分轨 · ' + ++decoded + '/6')
          return track
        }),
      )
      if (token !== request) return
      if (items.some((b) => Math.abs(b.duration - duration) > 0.1)) throw Error('length')
      originals = items
      buffers = items.map((b, i) => edits.get(song.id + ids[i]) ?? b)
      duration = Math.min(duration, ...items.map((b) => b.duration))
      range()
      draw()
      loading = false
      ready = true
      status(song.separated ? 'AI 分轨 · 近干声为去混响估计' : '六轨同步 · 点击波形定位')
      if (autoStart) play()
      else onChange()
    } catch (err) {
      if (token === request) {
        abort.abort()
        loading = false
        autoStart = false
        status('分轨下载失败，点播放重试')
        onChange(true)
      }
    }
  }
  async function replace(song, id, file, offset) {
    endTrial()
    if (current !== song || !ready) throw Error('请等待当前工程载入完成。')
    const token = request,
      i = ids.indexOf(id),
      key = song.id + id
    let result = originals[i]
    if (file) {
      const data = await ctx.decodeAudioData(await file.arrayBuffer())
      const start = Math.round(((offset * 240) / song.bpm) * ctx.sampleRate)
      const frames = Math.round(duration * ctx.sampleRate)
      result = ctx.createBuffer(2, frames, ctx.sampleRate)
      for (let c = 0; c < 2; c++)
        result.copyToChannel(
          data.getChannelData(Math.min(c, data.numberOfChannels - 1)).subarray(0, frames - start),
          c,
          start,
        )
    }
    if (token !== request) throw Error('工程已改变，请重新选择。')
    if (file) edits.set(key, result)
    else edits.delete(key)
    const resume = playing
    pause()
    buffers[i] = result
    draw(i)
    mode = 'mix'
    if (id === 'dry') {
      if (file) muted.add(1)
      else muted.delete(1)
    }
    muted.delete(i)
    solo.clear()
    update()
    status((song.labels?.[i] || lanes[i][1]) + (file ? '已替换 · 本页试听' : '已恢复'))
    if (resume) play()
  }
  // Send only the chosen vocal region. A/B changes the live buffers, never the source files.
  let trial
  function capture() {
    if (!ready) throw Error('请等分轨载入完成')
    endTrial()
    const bar = 240 / current.bpm
    const count = loop && size ? size : 4
    const from = loop && size ? start : Math.min((current.bars || 16) - count, Math.floor(now() / bar)) * bar
    const offset = Math.round(from * ctx.sampleRate)
    const n = Math.min(Math.round(count * bar * ctx.sampleRate), buffers[0].length - offset)
    const x = buffers[0].getChannelData(0),
      y = buffers[0].getChannelData(buffers[0].numberOfChannels - 1)
    const data = new Float32Array(n)
    let peak = 0
    for (let i = 0; i < n; i++) {
      data[i] = (x[offset + i] + y[offset + i]) * 0.5
      peak = Math.max(peak, Math.abs(data[i]))
    }
    if (peak < 0.005) throw Error('这段几乎没有人声，请定位到主歌再试。')
    return {
      data,
      rate: ctx.sampleRate,
      offset,
      from,
      count,
      song: current,
      source: buffers[0],
      label: current.title + ' · 第 ' + (Math.round(from / bar) + 1) + ' 小节起 · ' + count + ' 小节',
    }
  }
  function switchTrial(use) {
    if (!trial) return
    const resume = playing
    pause()
    const { source, variant } = trial
    ;[buffers[0], buffers[1]] = use ? variant : source
    draw(0)
    draw(1)
    $('takeA').setAttribute('aria-pressed', !use)
    $('takeB').setAttribute('aria-pressed', use)
    if (resume) play()
  }
  function endTrial(resume = true) {
    if (!trial) return
    if (!resume) pause()
    const old = trial
    switchTrial(false)
    trial = undefined
    $('takeBar').hidden = true
    solo = old.solo
    muted = old.muted
    mode = old.mode
    update()
    setLoop(old.loop, old.size)
  }
  async function compare(clip, file, valid) {
    const converted = await ctx.decodeAudioData(await file.arrayBuffer())
    if (!valid() || clip.song !== current || !ready || clip.source !== buffers[0])
      throw Error('工程已改变，请回到原曲重新试音')
    const signal = converted.getChannelData(0)
    const variant = buffers.slice(0, 2).map((buf, j) => {
      const dest = ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate)
      for (let c = 0; c < buf.numberOfChannels; c++) {
        const out = dest.getChannelData(c)
        out.set(buf.getChannelData(c))
        const n = Math.min(clip.data.length, signal.length, out.length - clip.offset)
        for (let i = 0; i < n; i++) {
          const f = Math.min(1, i / 330, (n - i - 1) / 330)
          out[clip.offset + i] = out[clip.offset + i] * (1 - f) + (j ? 0 : signal[i] * f)
        }
      }
      return dest
    })
    pause()
    trial = { source: buffers.slice(0, 2), variant, loop, size, solo, muted, mode }
    mode = 'mix'
    solo = new Set()
    muted = new Set(muted)
    muted.delete(0)
    position = clip.from
    setLoop(true, clip.count)
    $('takeTitle').textContent = clip.label
    $('takeBar').hidden = false
    switchTrial(true)
    update()
    play()
  }
  $('takeA').onclick = () => switchTrial(false)
  $('takeB').onclick = () => switchTrial(true)
  $('takeEnd').onclick = () => endTrial()
  function exportWav() {
    if (!ready) return
    const n = Math.floor(duration * ctx.sampleRate),
      data = new ArrayBuffer(44 + n * 4),
      v = new DataView(data)
    const str = (i, s) => [...s].forEach((c, j) => v.setUint8(i + j, c.charCodeAt(0)))
    const int = (i, x) => v.setUint32(i, x, true),
      short = (i, x) => v.setInt16(i, x, true)
    str(0, 'RIFF')
    int(4, 36 + n * 4)
    str(8, 'WAVEfmt ')
    int(16, 16)
    short(20, 1)
    short(22, 2)
    int(24, ctx.sampleRate)
    int(28, ctx.sampleRate * 4)
    short(32, 4)
    short(34, 16)
    str(36, 'data')
    int(40, n * 4)
    const pcm = new Float32Array(n * 2)
    buffers.forEach((b, i) => {
      const a = amp(i)
      if (!a) return
      for (let c = 0; c < 2; c++) {
        const samples = b.getChannelData(Math.min(c, b.numberOfChannels - 1))
        for (let k = 0; k < n; k++) pcm[2 * k + c] += a * samples[k]
      }
    })
    let peak = 0
    for (const x of pcm) peak = Math.max(peak, Math.abs(x))
    if (!peak) {
      status('当前所有轨道都已静音')
      return
    }
    const scale = 32767 * Math.min(1, 0.98 / peak)
    for (let i = 0; i < pcm.length; i++) short(44 + 2 * i, Math.round(pcm[i] * scale))
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([data], { type: 'audio/wav' }))
    link.download = current.id + '-mix.wav'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 5000)
    status('已导出当前分轨混音 · 监听音量不影响文件')
  }
  $('master').oninput = (e) => {
    main.gain.setTargetAtTime(+e.target.value / 100, ctx.currentTime, 0.01)
    $('volume').textContent = e.target.value + '%'
  }
  function range() {
    const bar = 240 / current.bpm,
      total = current.bars || 16
    const first = Math.max(0, Math.min(total - size, Math.floor(position / bar + 1e-8)))
    start = size ? first * bar : 0
    end = size ? Math.min(duration, (first + size) * bar) : duration
    const region = $('region')
    region.hidden = !loop || !size
    region.style.left = (start / duration) * 100 + '%'
    region.style.width = ((end - start) / duration) * 100 + '%'
    $('loop').setAttribute('aria-pressed', loop)
    for (const b of $('loopSizes').children) {
      b.setAttribute('aria-pressed', loop && +b.dataset.size === size)
    }
    $('barInfo').textContent =
      (loop && size ? '第 ' + (first + 1) + '–' + (first + size) + ' 小节' : total + ' 小节') + '　/　4/4'
  }
  function setLoop(enabled, length) {
    const resume = playing
    position = now()
    halt()
    loop = enabled
    size = length
    range()
    if (loop && position >= end) position = start
    if (resume) play()
    else paint()
  }
  $('loop').onclick = () => setLoop(!loop, size)
  for (const b of $('loopSizes').children) {
    b.title = b.dataset.size === '0' ? '循环全曲' : '循环 ' + b.dataset.size + ' 小节'
    b.setAttribute('aria-label', b.title)
    b.onclick = () => setLoop(true, +b.dataset.size)
  }
  $('reset').onclick = () => {
    apply(mixRecipe({ project: current.id }))
    if (edits.has(current.id + 'dry') && !edits.has(current.id + 'fx')) {
      muted.add(1)
      update()
    }
  }
  $('export').onclick = exportWav
  for (const b of $('modes').children) b.onclick = () => preset(b.dataset.mode)
  for (const id of ['seek', 'miniTime']) $(id).oninput = (e) => seek(+e.target.value / 10000)
  return {
    load,
    pause,
    play,
    seek,
    paint,
    apply,
    recipe,
    replace,
    capture,
    compare,
    endTrial,
    get song() {
      return current
    },
    get playing() {
      return playing
    },
    get loading() {
      return loading
    },
    get queued() {
      return loading && autoStart
    },
    get ready() {
      return ready
    },
  }
}
