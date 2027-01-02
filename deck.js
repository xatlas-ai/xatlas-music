import { channel, neutral, splice } from './engine.mjs?v=4'
import { installBench } from './workbench.js?v=5'
import { lanes, mixRecipe } from './music-advisor.mjs?v=4'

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
function waveform(tracks, canvas, color, zoom) {
  const n = Math.min(5000, 790 * zoom),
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
export function createDeck(onChange, onEnd, ui) {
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
  const sessions = new Map()
  let originals = [],
    extras = [],
    effects = [],
    markers = {},
    lyrics = [],
    zoom = 1,
    selected = 0,
    dir = [],
    cursor = 0
  const ids = lanes.map((l) => l[0])
  const name = (i) => current.labels?.[i] || lanes[i]?.[1] || extras[i - ids.length]
  const bar = () => 240 / current.bpm
  const count = () => current.bars || 16
  const chosen = () => (loop && size ? [start, end] : [0, duration])
  const indices = () => buffers.map((_, i) => i)
  const colors = ['#f1b666', '#c3b2ff', '#8bdadb']
  const state = () => ({
    levels: [...levels],
    muted: [...muted],
    effects: structuredClone(effects),
    extras: [...extras],
    markers: { ...markers },
    lyrics,
    changes: buffers.map((buf, i) => (buf === originals[i] ? null : buf)),
  })
  function remember(title) {
    if (!ready || trial) return
    dir.splice(cursor + 1)
    dir.push({ ...state(), title })
    // Bound memory for long, edited stereo stems while sharing unchanged buffers across revisions.
    const bytes = () =>
      [...new Set(dir.flatMap((v) => v.changes))].reduce(
        (n, b) => n + (b ? b.numberOfChannels * b.length * 4 : 0),
        0,
      )
    while (dir.length > 2 && (dir.length > 32 || bytes() > 270e6)) dir.shift()
    cursor = dir.length - 1
    bench.sync()
  }
  function restore(v) {
    levels = [...v.levels]
    muted = new Set(v.muted)
    solo.clear()
    mode = 'mix'
    effects = structuredClone(v.effects)
    extras = [...v.extras]
    markers = { ...v.markers }
    lyrics = v.lyrics
    buffers = v.changes.map((buf, i) => buf ?? originals[i])
    selected = Math.min(selected, buffers.length - 1)
  }
  function revise(fn, title) {
    if (!ready || trial) throw Error('请等待加载完成或先结束换声对比')
    const resume = playing
    pause()
    try {
      fn()
      mode = 'mix'
      solo.clear()
      if (title) remember(title)
      status(dir[cursor]?.title || title)
      controls()
      grid()
      paint()
      bench.sync()
      clearPeak()
    } finally {
      if (resume) play()
    }
  }
  function jump(index) {
    if (!dir[index]) return
    revise(() => {
      restore(dir[index])
      cursor = index
    })
    status(dir[index].title)
  }
  function insert(audio, label, i = buffers.length) {
    if (i === buffers.length) {
      if (extras.length >= 6) throw Error('最多添加 6 条新轨')
      extras.push(label)
      levels.push(0)
      effects.push(neutral())
    }
    buffers[i] = audio
    muted.delete(i)
    selected = i
  }
  const bench = installBench({
    remove(i) {
      if (i < 6 || i >= buffers.length) throw Error('只可移除新增音轨')
      revise(
        () => {
          extras.splice(i - 6, 1)
          levels.splice(i, 1)
          effects.splice(i, 1)
          buffers.splice(i, 1)
          muted = new Set([...muted].filter((n) => n !== i).map((n) => (n > i ? n - 1 : n)))
          selected = Math.min(selected, buffers.length - 1)
        },
        '移除 ' + name(i),
      )
    },
    resolve(v) {
      return v.changes.map((b, i) => b ?? originals[i])
    },
    setMonitor(db) {
      main.gain.setTargetAtTime(($('master').value / 100) * 10 ** (db / 20), ctx.currentTime, 0.015)
    },
    ...ui,
    get song() {
      return current
    },
    get ctx() {
      return ctx
    },
    get ready() {
      return ready && !trial
    },
    get selected() {
      return selected
    },
    select(i) {
      selected = i
      highlight()
    },
    get history() {
      return dir
    },
    get cursor() {
      return cursor
    },
    get duration() {
      return duration
    },
    get buffers() {
      return buffers
    },
    get effects() {
      return effects
    },
    get markers() {
      return markers
    },
    get levels() {
      return levels
    },
    get muted() {
      return muted
    },
    get mode() {
      return solo.size ? 'solo' : mode
    },
    get lyrics() {
      return lyrics
    },
    set lyrics(v) {
      lyrics = v
    },
    get playing() {
      return playing
    },
    get trackIds() {
      return indices().map((i) => ids[i] ?? 'track' + (i + 1))
    },
    recipe,
    name,
    bar,
    count,
    chosen,
    now,
    state,
    restore,
    insert,
    jump,
    revise,
    remember,
    update,
    amp: (...args) => amp(...args),
    play,
    pause,
    seek,
    setRegion,
    range,
    status: (t) => status(t),
    grid,
    init,
    playOnce(from) {
      loop = false
      range()
      seek(from / duration)
      play()
    },
    setZoom(v) {
      zoom = v
      grid()
      if (ready) draw()
      $('viewport').scrollLeft = ($('surface').clientWidth * now()) / duration - $('viewport').clientWidth / 3
    },
    get zoom() {
      return zoom
    },
    get selection() {
      return loop && size
        ? { first: Math.round(start / bar()) + 1, last: Math.round(start / bar()) + size }
        : null
    },
  })
  const auditions = { dry: [0], voice: [0, 1], beat: [2, 3, 4, 5], drums: [2], bass: [3], music: [4, 5] }
  function db(i, monitor = true) {
    if (monitor && mode !== 'mix') {
      if (i >= 6) {
        const role = ['主唱', '双轨', '和声', 'Ad-libs', '录音'].includes(name(i))
          ? 'voice'
          : ['打击乐', 'Beat'].includes(name(i))
            ? 'drums'
            : name(i) === '808'
              ? 'bass'
              : 'music'
        if ((mode !== role && !(mode === 'beat' && role !== 'voice')) || muted.has(i)) return null
      } else if (!auditions[mode].includes(i)) return null
      if (i === 1 && buffers[0] !== originals[0] && muted.has(i)) return null
    } else if (monitor && solo.size ? !solo.has(i) : muted.has(i)) return null
    return levels[i]
  }
  const amp = (i, monitor = true) => (db(i, monitor) === null ? 0 : 10 ** (db(i, monitor) / 20))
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
    for (const [i, channel] of meters.entries()) {
      channel.getFloatTimeDomainData(meterData)
      let p = 0
      for (const v of meterData) p = Math.max(p, Math.abs(v))
      max = Math.max(max, p)
      $(i ? 'rightLevel' : 'leftLevel').style.transform =
        'scaleX(' + Math.max(0, Math.min(1, 1 + Math.log10(p) / 3)) + ')'
    }
    for (const g of groups) {
      let p = 0
      for (const i of g.indices) {
        const tap = nodes[i]?.meter
        if (!tap) continue
        tap.getFloatTimeDomainData(meterData)
        for (let j = 0; j < tap.fftSize; j++) p = Math.max(p, Math.abs(meterData[j]))
      }
      g.row.style.setProperty('--meter', Math.max(0, Math.min(1, 1 + Math.log10(p) / 3)) * 100 + '%')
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
    $('detail').textContent = detailed ? '合并分组' : '展开分轨'
    $('detail').setAttribute('aria-pressed', detailed)
    $('player').classList.toggle('grouped', !detailed)
    groups = [...(detailed ? lanes.map((_, i) => [i]) : grouped), ...extras.map((_, i) => [i + 6])].map(
      (indices, k) => {
        const first = indices[0],
          col = lanes[first]?.[2] || colors[first % 3]
        const label = detailed || first >= 6 ? name(first) : names[k]
        const row = document.createElement('div')
        row.className = 'channel'
        row.style.setProperty('--col', col)
        row.innerHTML =
          '<div><b></b><button>M</button><button>S</button></div><label><input type="range" min="-36" max="6" step=".5"><output></output></label>'
        row.querySelector('b').textContent = label
        row
          .querySelectorAll('button')
          .forEach((el, i) => el.setAttribute('aria-label', (i ? '独听 ' : '静音 ') + label))
        row.querySelector('input').setAttribute('aria-label', label + ' 音量')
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
                  if (!j) solo.delete(i)
                }
              }
              update()
              if (!j) remember(label + (clear ? ' 恢复' : ' 静音'))
            }),
        )
        // Use the loudest member as the group fader reference. Preserve internal balance.
        const high = () => Math.max(...indices.map((i) => levels[i]))
        slider.oninput = () => {
          const change = +slider.value - high()
          for (const i of indices) levels[i] = +(levels[i] + change).toFixed(4)
          update()
        }
        slider.onchange = () => remember(label + ' 音量')
        row.querySelector('b').onclick = () => {
          bench.select(first)
          bench.mixer()
        }
        $('channels').append(row)
        const canvas = document.createElement('canvas')
        canvas.id = 'wave-' + (ids[first] ?? first)
        $('waves').append(canvas)
        return { indices, buttons, row, slider, output, canvas, col, high }
      },
    )
    if (ready) {
      draw()
      update()
      highlight()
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
        zoom,
      )
      row.classList.toggle(
        'edited',
        indices.some((i) => buffers[i] !== originals[i]),
      )
    }
  }
  function update() {
    nodes.forEach((node, i) => node.set(amp(i), effects[i]))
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
        const count =
          mode !== 'mix' ? 0 : indices.filter((i) => (j ? solo.has(i) : muted.has(i) && !solo.has(i))).length
        b.setAttribute('aria-pressed', count === indices.length ? 'true' : count ? 'mixed' : 'false')
      })
    }
    for (const b of $('modes').children) b.setAttribute('aria-pressed', !solo.size && b.dataset.mode === mode)
  }
  function preset(next) {
    solo.clear()
    mode = next
    update()
  }
  $('detail').onclick = () => {
    detailed = !detailed
    controls()
  }
  function apply(recipe, initial = false) {
    if (trial) throw Error('请先结束换声对比')
    if (recipe?.version === 2) return bench.importEdit(recipe)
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
    ids.forEach((id, i) => {
      if (v[id] === null) muted.add(i)
      else muted.delete(i)
      levels[i] = v[id] ?? (initial ? 0 : levels[i])
    })
    if (!initial) remember('混音方案')
    update()
  }
  function recipe(monitor = false) {
    return {
      version: 1,
      project: current.id,
      db: Object.fromEntries(ids.map((id, i) => [id, db(i, monitor)])),
    }
  }
  function paint() {
    const t = now(),
      frac = duration ? t / duration : 0
    $('needle').style.left = 100 * frac + '%'
    $('at').textContent = clock(t) + '.' + (Math.floor(t * 10) % 10)
    $('miniClock').textContent = clock(t)
    $('seek').value = $('miniTime').value = frac * 10000
    if (playing) meter()
    if (current) {
      const n = t / bar()
      $('beatTime').textContent =
        String(Math.min(count(), Math.floor(n) + 1)).padStart(2, '0') + ' · ' + (1 + Math.floor((n % 1) * 4))
      const cue = lyrics.findLast((l) => l.time <= t)
      $('cue').textContent = cue?.text || ''
      const view = $('viewport')
      if (playing && zoom > 1 && view.clientWidth) {
        const px = frac * $('surface').clientWidth
        if (px < view.scrollLeft || px > view.scrollLeft + view.clientWidth) view.scrollLeft = px - 16
      }
    }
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
    for (const g of groups) g.row.style.setProperty('--meter', '0%')
    for (const id of ['leftLevel', 'rightLevel']) $(id).style.transform = 'scaleX(0)'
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
      const source = ctx.createBufferSource()
      source.buffer = audio
      const node = channel(ctx, source, mixBus, amp(i), effects[i], current.bpm, true)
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
    drag = null
    if (current && ready) sessions.set(current.id, { dir, cursor })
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
    dir = []
    cursor = 0
    extras = []
    selected = 0
    effects = ids.map(neutral)
    levels = []
    markers = song.separated ? {} : { 1: '前奏', 5: '主歌', 13: '尾奏' }
    lyrics = []
    zoom = 1
    $('modes').querySelector('[data-mode=dry]').textContent = song.separated ? '近干声' : '干声'
    grid()
    loop = false
    size = 0
    range()
    clearPeak()
    controls()
    $('label').src = asset(song.id, 'cover.webp')
    $('meta').textContent = [song.bpm + ' BPM', song.key, '4/4', song.artist || song.genre].join('  ·  ')
    $('duration').textContent = '/ ' + clock(duration)
    for (const c of $('waves').children) c.width = 1
    apply(mixRecipe({ project: song.id }), true)
    bench.sync()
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
      buffers = [...items]
      duration = Math.min(duration, ...items.map((b) => b.duration))
      range()
      loading = false
      ready = true
      if (sessions.has(song.id)) {
        ;({ dir, cursor } = sessions.get(song.id))
        restore(dir[cursor])
      } else remember('原始工程')
      controls()
      grid()
      bench.sync()
      paint()
      status((song.separated ? 'AI 分轨' : '工程分轨') + ' · 拖选小节')
      if (autoStart) play()
      else onChange()
    } catch (err) {
      if (token === request) {
        console.error(err)
        abort.abort()
        loading = false
        autoStart = false
        status('分轨下载失败，点播放重试')
        onChange(true)
      }
    }
  }
  async function replace(song, id, file, offset) {
    if (current !== song || !ready) throw Error('请等待当前工程载入完成。')
    const token = request,
      i = ids.indexOf(id)
    const audio = file ? await ctx.decodeAudioData(await file.arrayBuffer()) : null
    if (token !== request) throw Error('歌曲已切换')
    revise(
      () => {
        if (audio) {
          const from = offset < 0 ? chosen()[0] : offset * bar()
          const original =
            offset < 0
              ? buffers[i]
              : ctx.createBuffer(2, Math.round(duration * ctx.sampleRate), ctx.sampleRate)
          insert(
            splice(ctx, original, from, offset < 0 ? chosen()[1] : duration, 'replace', audio),
            name(i),
            i,
          )
        } else buffers[i] = originals[i]
        if (id === 'dry' && offset >= 0) {
          if (file) muted.add(1)
          else muted.delete(1)
        }
      },
      name(i) + (file ? ' 替换' : ' 恢复'),
    )
  }
  // Send only the chosen vocal region. A/B changes the live buffers, never the source files.
  let trial
  function capture() {
    if (!ready) throw Error('请等分轨载入完成')
    endTrial()
    const bar = 240 / current.bpm
    if (loop && size && (size * bar > 90 || size * bar < 3))
      throw Error('换声需要 3 至 90 秒的选区，请调整小节数')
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
    bench.sync()
    $('takeBar').hidden = true
    $('channels').inert = false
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
    bench.sync()
    mode = 'mix'
    solo = new Set()
    muted = new Set(muted)
    muted.delete(0)
    position = clip.from
    setLoop(true, clip.count)
    $('takeTitle').textContent = clip.label
    $('takeBar').hidden = false
    $('channels').inert = true
    switchTrial(true)
    update()
    play()
  }
  $('takeA').onclick = () => switchTrial(false)
  $('takeB').onclick = () => switchTrial(true)
  $('takeEnd').onclick = () => endTrial()
  $('master').oninput = (e) => {
    main.gain.setTargetAtTime(+e.target.value / 100, ctx.currentTime, 0.01)
    $('volume').textContent = e.target.value + '%'
  }
  function highlight() {
    for (const g of groups) g.row.classList.toggle('focusTrack', g.indices.includes(selected))
  }
  function grid() {
    $('surface').style.width = zoom * 100 + '%'
    const total = count(),
      unit = (bar() / duration) * 100
    $('surface').style.backgroundSize = unit + '% 100%, ' + unit * 4 + '% 100%'
    const ruler = $('ruler')
    ruler.replaceChildren()
    const space = Math.max(150, ($('viewport').clientWidth || 800) * zoom)
    let step = 1
    while ((step * space) / total < 55) step *= 2
    const visible = Object.keys(markers).map(Number)
    for (let i = 1; i <= total; i++) {
      const marker = markers[i]
      if (!marker && ((i - 1) % step !== 0 || visible.some((n) => (Math.abs(n - i) * space) / total < 60)))
        continue
      const el = document.createElement('span')
      el.style.left = (i - 1) * unit + '%'
      el.textContent = String(i).padStart(2, '0') + (marker ? '  ' + marker : '')
      if (marker) el.className = 'marker'
      ruler.append(el)
    }
    $('zoomIn').disabled = zoom >= 16
    $('zoomOut').disabled = zoom <= 1
  }
  new ResizeObserver(() => {
    if (current) grid()
  }).observe($('viewport'))
  function setRegion(first, last) {
    if (!ready) return
    const resume = playing
    halt()
    position = (first - 1) * bar()
    loop = true
    size = last - first + 1
    range()
    if (resume) play()
    else paint()
  }
  let drag
  const atPointer = (e) => {
    const r = $('surface').getBoundingClientRect()
    return Math.max(0, Math.min(0.999999, (e.clientX - r.left) / r.width))
  }
  function span(a, b) {
    return [
      Math.min(count(), Math.floor((Math.min(a, b) * duration) / bar()) + 1),
      Math.max(1, Math.min(count(), Math.ceil((Math.max(a, b) * duration) / bar()))),
    ]
  }
  const surface = $('surface')
  surface.onpointerdown = (e) => {
    if (!ready || e.button !== 0) return
    e.preventDefault()
    const r = $('waves').getBoundingClientRect()
    const group = groups[Math.floor(((e.clientY - r.top) * groups.length) / r.height)]
    if (group) {
      selected = group.indices[0]
      highlight()
    }
    surface.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, a: atPointer(e) }
  }
  surface.onpointermove = (e) => {
    if (!drag || Math.abs(e.clientX - drag.x) < 5) return
    const [first, last] = span(drag.a, atPointer(e))
    drag.moved = true
    $('region').hidden = false
    $('region').style.left = (((first - 1) * bar()) / duration) * 100 + '%'
    $('region').style.width = (((last - first + 1) * bar()) / duration) * 100 + '%'
    $('barInfo').textContent = '第 ' + first + '–' + last + ' 小节'
  }
  surface.onpointerup = (e) => {
    if (!drag) return
    const x = atPointer(e)
    if (drag.moved) setRegion(...span(drag.a, x))
    else seek(x)
    drag = null
  }
  surface.onpointercancel = () => {
    drag = null
    if (current) range()
  }
  function range() {
    const bar = 240 / current.bpm,
      total = current.bars || 16
    const first = Math.max(0, Math.min(total - size, Math.floor(position / bar + 1e-8)))
    start = size ? first * bar : 0
    end = size && first + size < total ? Math.min(duration, (first + size) * bar) : duration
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
    size = Math.min(count(), length)
    range()
    if (loop && (position < start || position >= end)) position = start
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
    if (!ready || trial) return
    effects = buffers.map(neutral)
    levels = buffers.map(() => 0)
    muted.clear()
    apply(mixRecipe({ project: current.id }), true)
    if (buffers[0] !== originals[0] && buffers[1] === originals[1]) {
      muted.delete(0)
      muted.add(1)
    }
    update()
    remember('复位混音')
  }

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
    get selection() {
      return loop && size
    },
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
