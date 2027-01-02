import {
  measure,
  render,
  wav,
  download,
  kit,
  pattern,
  midi,
  drumBuffer,
  splice,
  neutral,
} from './engine.mjs?v=4'
import { playerEdit } from './music-advisor.mjs?v=4'
const $ = (id) => document.getElementById(id)
const escape = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const fmt = (x) => (Number.isFinite(x) ? x.toFixed(1) : '−∞')
const error = (msg) => {
  if ($('wbError') && $('sheet').open) $('wbError').textContent = msg
  else $('status').textContent = msg
}
const safely = (fn) => async (e) => {
  try {
    await fn(e)
  } catch (err) {
    error(err.message)
  }
}
const close = () => $('sheet').close()
function panel(title, body, actions = {}) {
  $('dialogBody').innerHTML =
    '<div class="panel"><h2>' +
    title +
    '</h2>' +
    body +
    '<p id="wbError" role="alert"></p><div class="buttons"></div></div>'
  const buttons = $('dialogBody').querySelector('.buttons')
  for (const [text, run] of Object.entries(actions)) {
    const b = document.createElement('button')
    b.textContent = text
    b.onclick = safely(async () => {
      b.disabled = true
      try {
        await run()
      } finally {
        b.disabled = false
      }
    })
    buttons.append(b)
  }
  if (!$('sheet').open) $('sheet').showModal()
}
function select(id, title, choices, selected = 0) {
  return (
    '<label>' +
    title +
    '<select id="' +
    id +
    '">' +
    choices
      .map(
        (c, i) =>
          '<option value="' + i + '" ' + (selected === i ? 'selected' : '') + '>' + escape(c) + '</option>',
      )
      .join('') +
    '</select></label>'
  )
}
const num = (id) => Number($(id).value)
const number = (id, label, min, max, value) =>
  '<label>' +
  label +
  '<input id="' +
  id +
  '" type="number" min="' +
  min +
  '" max="' +
  max +
  '" value="' +
  value +
  '"/></label>'
function integer(id) {
  if (!$(id).value || !$(id).checkValidity()) throw Error('请检查小节范围')
  return num(id)
}
// Each explicit save is a local snapshot. AudioBuffer itself cannot be cloned into IndexedDB.
async function database() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('music-atlas-sessions', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('versions')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
async function local(op, key, value) {
  const db = await database()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('versions', op === 'put' || op === 'delete' ? 'readwrite' : 'readonly')
      const store = tx.objectStore('versions')
      const request =
        op === 'put' ? store.put(value, key) : op === 'getAllKeys' ? store.getAllKeys() : store[op](key)
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error || Error('本机存储空间不足'))
    })
  } finally {
    db.close()
  }
}
export function installBench(d) {
  function sync() {
    for (const id of [
      'saveProject',
      'versions',
      'mixer',
      'beat',
      'mastering',
      'record',
      'editClip',
      'addTrack',
      'intent',
      'compareMix',
      'undo',
      'redo',
    ]) {
      $(id).disabled = !d.ready
    }
    $('undo').disabled = $('compareMix').disabled = !d.ready || d.cursor === 0
    $('redo').disabled = !d.ready || d.cursor === d.history.length - 1
  }
  const tracks = () => d.buffers.map((_, i) => d.name(i))
  const rangeLabel = () =>
    d.selection ? '第 ' + d.selection.first + '–' + d.selection.last + ' 小节' : '全曲'
  const lane = (id = 'laneId') => select(id, '音轨', tracks(), d.selected)
  $('zoomOut').onclick = () => d.setZoom(d.zoom / 2)
  $('zoomIn').onclick = () => d.setZoom(d.zoom * 2)
  $('undo').onclick = () => d.jump(d.cursor - 1)
  $('redo').onclick = () => d.jump(d.cursor + 1)
  $('compareMix').onclick = () => {
    const b = d.cursor,
      a = b - 1
    if (a < 0) return
    const trim = [0, 0]
    panel(
      '版本对比',
      '<p>A　' +
        escape(d.history[a].title) +
        '<br>B　' +
        escape(d.history[b].title) +
        '</p><p>切换保留播放位置。响度匹配只影响试听，关闭时保留当前版本。</p>',
      {
        'A 上一版': () => listen(a),
        'B 当前版': () => listen(b),
        匹配响度: async () => {
          const feedback = $('wbError')
          feedback.textContent = '分析' + rangeLabel() + '…'
          const [from, to] = d.chosen()
          const readings = []
          for (const index of [a, b]) {
            if (!feedback.isConnected || !$('sheet').open) return
            const v = d.history[index]
            const cfg = {
              buffers: d.resolve(v),
              gains: v.levels.map((l, i) => (v.muted.includes(i) ? 0 : 10 ** (l / 20))),
              effects: v.effects,
              bpm: d.song.bpm,
              from,
              to,
            }
            readings.push(measure(await render(cfg)).lufs)
          }
          if (!feedback.isConnected || !$('sheet').open) return
          if (!readings.every(Number.isFinite)) throw Error('选区包含无声版本，无法匹配')
          readings.forEach((l, i) => (trim[i] = Math.min(...readings) - l))
          d.setMonitor(trim[d.cursor - a])
          feedback.textContent = '已匹配至 ' + fmt(Math.min(...readings)) + ' LUFS-I'
        },
        完成: close,
      },
    )
    $('sheet').addEventListener('close', () => d.setMonitor(0), { once: true })
    function listen(n) {
      d.jump(n)
      d.setMonitor(trim[n - a])
      if (!d.playing) d.play()
      $('wbError').textContent = '正在试听 ' + (n === a ? 'A' : 'B') + ' · ' + fmt(trim[n - a]) + ' dB'
    }
  }
  $('saveProject').onclick = () => {
    panel(
      '保存到本机',
      '<p>仅存入此浏览器。包含编辑过的音频、录音、效果、段落和歌词。换设备或清理浏览器数据后无法读取。</p><label>版本名称<input id="versionName" maxlength="36"/></label>',
      {
        保存版本: async () => {
          const name = $('versionName').value.trim()
          if (!name) throw Error('请填写名称')
          const snapshot = d.state()
          snapshot.changes = snapshot.changes.map(
            (b) => b && Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)),
          )
          await local('put', d.song.id + '|' + Date.now() + '|' + name, snapshot)
          close()
          d.notify('已保存 · 在历史中恢复')
        },
      },
    )
    $('versionName').value = d.history[d.cursor].title
  }
  $('versions').onclick = safely(async () => {
    const song = d.song
    const keys = (await local('getAllKeys')).filter((k) => k.startsWith(song.id + '|')).reverse()
    if (song !== d.song) return
    panel('工程历史', '<h3>本机保存</h3><div id="saved"></div><h3>本次编辑</h3><div id="recent"></div>')
    if (!keys.length) $('saved').textContent = '还没有保存的版本'
    keys.forEach((k) => {
      const row = document.createElement('div'),
        load = document.createElement('button'),
        del = document.createElement('button')
      row.className = 'version'
      load.textContent = k.split('|').slice(2).join('|') + ' · ' + new Date(+k.split('|')[1]).toLocaleString()
      load.onclick = safely(async () => {
        const v = await local('get', k)
        if (song !== d.song || !v) throw Error('版本不可用')
        v.changes = v.changes.map((arr) => {
          if (!arr) return null
          const b = d.ctx.createBuffer(arr.length, arr[0].length, d.ctx.sampleRate)
          arr.forEach((x, i) => b.copyToChannel(x, i))
          return b
        })
        d.revise(() => d.restore(v), '恢复 ' + k.split('|').slice(2).join('|'))
        close()
      })
      del.textContent = '删除'
      del.onclick = safely(async () => {
        if (del.textContent === '删除') {
          del.textContent = '确认删除'
          return
        }
        await local('delete', k)
        row.remove()
      })
      row.append(load, del)
      $('saved').append(row)
    })
    d.history.forEach((v, i) => {
      const b = document.createElement('button')
      b.textContent = (i === d.cursor ? '● ' : '') + v.title
      b.onclick = () => {
        d.jump(i)
        close()
      }
      $('recent').prepend(b)
    })
  })
  function mixer() {
    if (!d.ready) return
    const fields = [
      ['pan', '声像', -100, 100],
      ['low', '低频 · 110 Hz', -12, 12],
      ['mid', '中频 · 1.8 kHz', -12, 12],
      ['high', '高频 · 7.5 kHz', -12, 12],
      ['dynamics', '压缩', 0, 100],
      ['saturation', '饱和度', 0, 100],
      ['room', '混响', 0, 65],
      ['echo', '延迟 · 1/8', 0, 60],
    ]
    const i = d.selected
    panel(
      '混音器',
      lane() +
        fields
          .map(
            ([key, label, lo, hi]) =>
              '<label>' +
              label +
              '<input type="range" min="' +
              lo +
              '" max="' +
              hi +
              '" id="fx-' +
              key +
              '"><output id="o-' +
              key +
              '"></output></label>',
          )
          .join(''),
      {
        '播放 / 暂停': () => (d.playing ? d.pause() : d.play()),
        复位此轨: () => {
          d.effects[i] = neutral()
          d.update()
          d.remember(d.name(i) + ' 效果复位')
          mixer()
        },
        ...(i >= 6
          ? {
              移除轨道: () => {
                d.remove(i)
                close()
              },
            }
          : {}),
        完成: close,
      },
    )
    $('laneId').onchange = () => {
      d.select(num('laneId'))
      mixer()
    }
    for (const [key, label] of fields) {
      const f = $('fx-' + key),
        out = $('o-' + key)
      f.value = d.effects[i][key]
      const read = () =>
        (out.value = f.value + (['low', 'mid', 'high'].includes(key) ? ' dB' : key === 'pan' ? '' : '%'))
      read()
      f.oninput = () => {
        read()
        d.effects[i][key] = +f.value
        d.update()
      }
      f.onchange = () => d.remember(d.name(i) + ' · ' + label)
    }
  }
  $('mixer').onclick = mixer
  function renderSettings(type, selected, rate) {
    const [from, to] = selected ? d.chosen() : [0, d.duration]
    const gains = d.buffers.map((_, i) =>
      type === 0
        ? d.amp(i, false)
        : type === 1
          ? d.amp(i, true)
          : type === i + 2
            ? 10 ** (d.levels[i] / 20)
            : 0,
    )
    return { buffers: d.buffers, gains, effects: d.effects, bpm: d.song.bpm, from, to, rate }
  }
  function output(analysis) {
    const hasRange = !!d.selection
    const modes = ['完整混音 · 忽略独听', '当前试听 · 含独听', ...tracks().map((t) => '分轨 · ' + t)]
    panel(
      analysis ? '母带检测' : '导出 WAV',
      select('bounce', '内容', modes) +
        select('scope', '范围', hasRange ? ['全曲', rangeLabel()] : ['全曲'], hasRange ? 1 : 0) +
        (analysis
          ? ''
          : select('depth', '精度', ['16-bit PCM', '24-bit PCM', '32-bit Float'], 1) +
            select('rate', '采样率', ['44.1 kHz', '48 kHz']) +
            select('safe', '峰值处理', ['仅超限时衰减至 −1 dBTP', '保留原增益'])) +
        '<p id="summary"></p><div id="measurement"></div><p>不受监听音量影响。分轨单独输出，保留推子与效果。真峰值采用 4 倍插值估算。</p>',
      {
        [analysis ? '分析响度' : '导出 WAV']: async () => {
          const rate = !analysis && num('rate') ? 48000 : 44100
          const type = num('bounce'),
            bits = analysis ? 32 : [16, 24, 32][num('depth')],
            safe = !analysis && !num('safe')
          const cfg = renderSettings(type, num('scope'), rate)
          const result = $('measurement')
          const name =
            d.song.id +
            '-' +
            (type === 0 ? 'mix' : type === 1 ? 'audition' : d.trackIds[type - 2]) +
            (num('scope') ? '-bars' + d.selection.first + '-' + d.selection.last : '')
          result.textContent = '正在渲染…'
          const buffer = await render(cfg)
          if (!result.isConnected || !$('sheet').open) return
          const m = measure(buffer)
          if (!m.sample) {
            result.textContent = '当前输出无声，请检查静音或选区'
            return
          }
          const db = safe ? Math.min(0, -1 - m.truePeak) : 0
          result.textContent = '源混音  ' + fmt(m.lufs) + ' LUFS-I   /   ' + fmt(m.truePeak) + ' dBTP'
          if (analysis) return
          if (!safe && bits !== 32 && m.sample > 1) {
            result.textContent += ' · 将会削波，请选择峰值保护或浮点格式'
            return
          }
          download(wav(buffer, bits, 10 ** (db / 20)), name + '.wav', 'audio/wav')
          result.textContent += ' · 已导出，增益 ' + fmt(db) + ' dB'
        },
      },
    )
    const summary = () => {
      const s = renderSettings(num('bounce'), num('scope'), 44100)
      $('summary').textContent =
        (s.to - s.from).toFixed(2) +
        ' 秒 · ' +
        tracks()
          .filter((_, i) => s.gains[i])
          .join('、')
      $('measurement').textContent = ''
    }
    $('dialogBody')
      .querySelectorAll('select')
      .forEach((el) => (el.onchange = summary))
    summary()
  }
  $('mastering').onclick = () => output(true)
  $('export').onclick = () => output(false)
  function regionFields() {
    return (
      '<div class="pair">' +
      number('first', '起始小节', 1, d.count(), d.selection?.first || 1) +
      number('last', '结束小节', 1, d.count(), d.selection?.last || d.count()) +
      '</div>'
    )
  }
  function bounds() {
    const a = integer('first'),
      b = integer('last')
    if (a > b) throw Error('结束小节应不早于起始小节')
    return [a, b]
  }
  function times(a, b) {
    return [(a - 1) * d.bar(), b === d.count() ? d.duration : b * d.bar()]
  }
  const ops = {
    gain: '音量调整',
    fadeIn: '淡入',
    fadeOut: '淡出',
    silence: '静音',
    copy: '复制覆盖',
    move: '移动覆盖',
  }
  function editAudio(list, a, b, op, value) {
    const [from, to] = times(a, b)
    const replacements = list.map((i) => splice(d.ctx, d.buffers[i], from, to, op, value))
    d.revise(
      () =>
        list.forEach((i, j) => {
          d.buffers[i] = replacements[j]
        }),
      list.map(d.name).join(' / ') +
        ' · ' +
        ops[op] +
        (op === 'gain' ? ' ' + value + ' dB' : '') +
        ' · ' +
        a +
        '–' +
        b,
    )
  }
  $('editClip').onclick = () => {
    panel(
      '编辑片段',
      lane() +
        regionFields() +
        select('op', '操作', Object.values(ops)) +
        number('adjust', '变化 dB', -36, 12, -2) +
        number('dst', '目标起始小节', 1, d.count(), 1) +
        '<p>拖选波形可按小节循环。移动与复制会覆盖目标位置，工程长度不变。</p>',
      {
        应用编辑: () => {
          const [a, b] = bounds(),
            op = Object.keys(ops)[num('op')]
          editAudio(
            [num('laneId')],
            a,
            b,
            op,
            num('op') >= 4 ? (integer('dst') - 1) * d.bar() : op === 'gain' ? integer('adjust') : 0,
          )
          close()
        },
        只设选区: () => {
          d.setRegion(...bounds())
          close()
        },
        标记段落: () => {
          const [a] = bounds()
          panel(
            '第 ' + a + ' 小节',
            '<label>段落名称<input id="markerName" maxlength="12" placeholder="主歌 / 副歌"/></label>',
            {
              保存段落: () => {
                const t = $('markerName').value.trim()
                if (t) d.markers[a] = t
                else delete d.markers[a]
                d.grid()
                d.remember('段落标记')
                close()
              },
            },
          )
          $('markerName').value = d.markers[a] || ''
        },
        时间歌词: lyrics,
        替换原轨: () => $('replace').click(),
      },
    )
    const toggle = () => {
      $('dst').parentElement.hidden = num('op') < 4
      $('adjust').parentElement.hidden = num('op') !== 0
    }
    $('op').onchange = toggle
    toggle()
  }
  function lyrics() {
    panel(
      '时间歌词',
      '<p>载入带时间戳的 LRC 歌词。每个时间点可对应一个字或一句，点击文字跳转。</p><input type="file" id="lrc" accept=".lrc,.txt"><div id="lines"></div>',
      {
        清除歌词: () => {
          d.lyrics = []
          d.remember('清除歌词')
          $('cue').textContent = ''
          close()
        },
      },
    )
    const lines = () => {
      $('lines').replaceChildren()
      d.lyrics.forEach((l) => {
        const b = document.createElement('button')
        b.textContent = l.time.toFixed(2) + '　' + l.text
        b.onclick = () => {
          d.seek(l.time / d.duration)
          close()
        }
        $('lines').append(b)
      })
    }
    lines()
    $('lrc').onchange = safely(async () => {
      const file = $('lrc').files[0]
      if (!file || file.size > 1e6) throw Error('请选择小于 1 MB 的歌词')
      const cues = []
      for (const line of (await file.text()).split(/\r?\n/)) {
        for (const m of line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)) {
          const time = 60 * Number(m[1]) + Number(m[2])
          if (time < d.duration) cues.push({ time, text: line.slice(line.lastIndexOf(']') + 1).trim() })
        }
      }
      if (!cues.length) throw Error('未找到 [00:01.23] 格式的歌词')
      d.lyrics = cues.sort((a, b) => a.time - b.time)
      d.remember('导入歌词')
      lines()
    })
  }
  $('cue').onclick = lyrics
  function add(audio, title, from, to) {
    const b = d.ctx.createBuffer(
      audio.numberOfChannels,
      Math.round(d.ctx.sampleRate * d.duration),
      d.ctx.sampleRate,
    )
    for (let c = 0; c < b.numberOfChannels; c++)
      b.copyToChannel(
        audio.getChannelData(c).subarray(0, Math.round((to - from) * b.sampleRate)),
        c,
        Math.round(from * b.sampleRate),
      )
    d.revise(() => d.insert(b, title), '新增 ' + title)
  }
  $('addTrack').onclick = () => {
    const labels = ['主唱', '双轨', '和声', 'Ad-libs', '采样', '吉他', '合成器', '808', '打击乐']
    panel(
      '添加音轨',
      select('kind', '类型', labels) +
        regionFields() +
        '<input type="file" accept="audio/*" id="newAudio"><p>从起始小节插入，保留原轨，超出范围的部分会截断。</p>',
      {
        添加: async () => {
          const f = $('newAudio').files[0]
          if (!f || f.size > 67108864) throw Error('请选择 64 MB 以内的音频')
          const label = labels[num('kind')],
            span = times(...bounds()),
            el = $('newAudio')
          const data = await d.ctx.decodeAudioData(await f.arrayBuffer())
          if (!el.isConnected || !$('sheet').open) return
          add(data, label, ...span)
          close()
        },
        替换原轨: () => $('replace').click(),
      },
    )
  }
  let preview
  const grids = new Map()
  $('beat').onclick = () => {
    const grid = grids.get(d.song.id) || pattern()
    grids.set(d.song.id, grid)
    const [from, to] = d.chosen(),
      bars = d.selection ? d.selection.last - d.selection.first + 1 : d.count()
    panel(
      'Beat · ' + d.song.bpm + ' BPM',
      '<p>' +
        rangeLabel() +
        ' · 16 步循环</p><div id="steps"></div><label>Swing<input id="swing" type="range" min="0" max="45" value="0"><output id="swingPct">0%</output></label>',
      {
        试听一小节: () => {
          stopPreview()
          d.pause()
          d.ctx.resume()
          preview = d.ctx.createBufferSource()
          preview.buffer = drumBuffer(d.ctx, grid, num('swing'), d.song.bpm, d.bar())
          const gain = d.ctx.createGain()
          gain.gain.value = num('master') / 100
          preview.connect(gain).connect(d.ctx.destination)
          preview.start()
        },
        添加鼓轨: () => {
          stopPreview()
          add(drumBuffer(d.ctx, grid, num('swing'), d.song.bpm, to - from), 'Beat', from, to)
          close()
        },
        '导出 MIDI': () =>
          download(midi(grid, num('swing'), d.song.bpm, bars), d.song.id + '-Beat.mid', 'audio/midi'),
        清空: () => {
          grid.fill('0'.repeat(16))
          draw()
        },
      },
    )
    function draw() {
      $('steps').replaceChildren()
      grid.forEach((row, j) => {
        const title = document.createElement('span')
        title.textContent = kit[j]
        $('steps').append(title)
        ;[...row].forEach((v, k) => {
          const b = document.createElement('button')
          b.setAttribute('aria-label', kit[j] + ' ' + (k + 1))
          b.setAttribute('aria-pressed', v === '1')
          b.onclick = () => {
            grid[j] = grid[j].slice(0, k) + (grid[j][k] === '1' ? '0' : '1') + grid[j].slice(k + 1)
            b.setAttribute('aria-pressed', grid[j][k] === '1')
          }
          $('steps').append(b)
        })
      })
    }
    draw()
    $('swing').oninput = () => ($('swingPct').value = num('swing') + '%')
  }
  function stopPreview() {
    if (preview) {
      preview.stop()
      preview = null
    }
  }
  $('sheet').addEventListener('close', stopPreview)
  $('record').onclick = () => {
    if (d.buffers.length >= 12) {
      d.notify('请先在混音器移除一条新增轨道')
      return
    }
    const [from, to] = d.chosen(),
      before = d.selection
    panel(
      '录制人声',
      '<p>' +
        rangeLabel() +
        ' · 戴耳机，四拍预备后随工程录音。结束后添加独立人声轨，录音仅在本机处理。</p><button id="mic" class="dark">开启麦克风</button><p id="recState"></p>',
    )
    const el = $('mic'),
      label = $('recState')
    let stream,
      rec,
      timer,
      cancelled = false
    function cleanup() {
      clearTimeout(timer)
      if (rec?.state === 'recording') rec.stop()
      stream?.getTracks().forEach((t) => t.stop())
    }
    const cancel = () => {
      cancelled = true
      cleanup()
      if (stream) d.pause()
    }
    $('sheet').addEventListener('close', cancel, { once: true })
    el.onclick = safely(async () => {
      if (rec?.state === 'recording') {
        cleanup()
        return
      }
      if (!navigator.mediaDevices?.getUserMedia) throw Error('请使用 HTTPS 或本机页面并允许麦克风')
      d.pause()
      d.ctx.resume()
      el.disabled = true
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        })
        if (cancelled) {
          cleanup()
          return
        }
        rec = new MediaRecorder(stream)
      } catch (e) {
        cleanup()
        el.disabled = false
        throw Error('麦克风不可用，请检查设备和浏览器权限')
      }
      const parts = []
      rec.ondataavailable = (e) => parts.push(e.data)
      rec.onstop = safely(async () => {
        cleanup()
        if (cancelled) return
        d.pause()
        el.disabled = true
        const audio = await d.ctx.decodeAudioData(await new Blob(parts).arrayBuffer())
        if (cancelled) return
        add(audio, '录音', from, to)
        if (before) d.setRegion(before.first, before.last)
        close()
      })
      let left = 4
      const tick = () => {
        if (cancelled) return
        if (!left) {
          rec.start()
          d.playOnce(from)
          label.textContent = '● 录音中'
          el.disabled = false
          el.textContent = '结束并加轨'
          timer = setTimeout(cleanup, (to - from) * 1000)
          return
        }
        label.textContent = '预备 ' + left--
        const click = d.ctx.createOscillator(),
          vol = d.ctx.createGain()
        click.frequency.value = 880
        vol.gain.value = 0.08
        click.connect(vol).connect(d.ctx.destination)
        click.start()
        click.stop(d.ctx.currentTime + 0.045)
        timer = setTimeout(tick, 60000 / d.song.bpm)
      }
      tick()
    })
  }
  function importEdit(raw) {
    const edit = playerEdit(raw)
    const list = edit.tracks.split(',').map((id) => d.trackIds.indexOf(id))
    if (edit.project !== d.song.id || list.includes(-1)) throw Error('当前工程或音轨不匹配')
    editAudio(list, +edit.first, +edit.last, edit.action, +edit.db)
    d.setRegion(+edit.first, +edit.last)
  }
  $('command').onsubmit = safely(async (e) => {
    e.preventDefault()
    if (!d.ready) return
    const text = $('intent').value.trim()
    if (!text) {
      $('intent').focus()
      return
    }
    const aliases = {
      人声: [0, 1],
      近干声: [0],
      干声: [0],
      鼓组: [2],
      鼓: [2],
      贝斯: [3],
      低音: [3],
      乐器: [4, 5],
      伴奏: [2, 3, 4, 5],
    }
    const m = text
      .replace(/\s/g, '')
      .match(
        /^(?:把)?(人声|近干声|干声|鼓组?|低音|贝斯|乐器|伴奏|当前轨)(?:(提高|提升|降低|调低|增加|减少|[+-])(\d+(?:\.\d+)?)\s*(?:db|分贝)|(淡入|淡出|静音))[。！]?$/i,
      )
    const span = { first: String(d.selection?.first || 1), last: String(d.selection?.last || d.count()) }
    if (m) {
      const list = aliases[m[1]] || [d.selected]
      const op = { 淡入: 'fadeIn', 淡出: 'fadeOut', 静音: 'silence' }[m[4]] || 'gain'
      const db = (['降低', '调低', '减少', '-'].includes(m[2]) ? -1 : 1) * Number(m[3] || 0)
      const edit = playerEdit({
        project: d.song.id,
        tracks: list.map((i) => d.trackIds[i]).join(','),
        ...span,
        action: op,
        db: String(db),
      })
      editAudio(list, +edit.first, +edit.last, edit.action, db)
      $('intent').value = ''
      d.notify('已应用至' + rangeLabel() + ' · 可撤销或 A/B 对比')
      return
    }
    const context = {
      project: d.song.id,
      title: d.song.title,
      bpm: d.song.bpm,
      key: d.song.key,
      meter: '4/4',
      ...span,
      selected: d.trackIds[d.selected],
      source: d.song.separated ? 'AI 分轨' : '工程分轨',
      tracks: d.trackIds.map((id, i) => ({
        id,
        name: d.name(i),
        db: d.levels[i],
        mute: d.muted.has(i),
        effects: d.effects[i],
      })),
    }
    const task = [
      text,
      JSON.stringify(context),
      '使用 Music Atlas MCP。局部增益、静音、淡入淡出用 make_player_edit 返回可导入的 JSON。整曲六轨音量可用 make_mix_recipe，保留未改的音量。其他操作先用 search_music_methods 查询并检查本地工具、素材与授权。不要自动上传或发布。',
    ].join('\n')
    panel(
      '交给 Agent',
      '<p>' +
        escape(d.song.title + ' · ' + rangeLabel()) +
        '</p><p>复制任务到已连接音乐 MCP 的助手，返回后可导入方案。只包含文字与参数，不含音频。</p><textarea readonly rows="6" id="brief"></textarea>',
      {
        复制任务: () => {
          close()
          return d.copy(task)
        },
        导入方案: () => $('recipe').click(),
        '接入 Agent': () => $('connect').click(),
      },
    )
    $('brief').value = d.agentText(task)
  })
  return { sync, mixer, select: d.select, importEdit }
}
