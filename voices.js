const $ = (id) => document.getElementById(id)
const local = location.protocol === 'file:'
const pairing = local && location.hash.startsWith('#voices=') ? location.hash.slice(8) : ''
if (pairing) history.replaceState(null, '', '#voices')
const consent =
  '<label class="consent"><input id="authorized" type="checkbox" required>这些声音和录音属于我，或已获本次使用授权</label>'
export function pcm(samples, rate) {
  const bytes = new ArrayBuffer(44 + samples.length * 2),
    v = new DataView(bytes)
  const text = (k, s) => [...s].forEach((c, i) => v.setUint8(i + k, c.charCodeAt(0)))
  const int = (k, n) => v.setUint32(k, n, true),
    short = (k, n) => v.setInt16(k, n, true)
  text(0, 'RIFF')
  int(4, bytes.byteLength - 8)
  text(8, 'WAVEfmt ')
  int(16, 16)
  short(20, 1)
  short(22, 1)
  int(24, rate)
  int(28, rate * 2)
  short(32, 2)
  short(34, 16)
  text(36, 'data')
  int(40, samples.length * 2)
  samples.forEach((x, i) => short(44 + i * 2, Math.round(Math.max(-1, Math.min(1, x)) * 32767)))
  return bytes
}
async function voiceFile(file, max) {
  if (!file || file.size > 64 * 1024 ** 2) throw Error('选择不超过 64 MB 的 WAV 文件')
  const context = new OfflineAudioContext(1, 1, 24000)
  const audio = await context.decodeAudioData(await file.arrayBuffer())
  if (audio.duration < 3 || audio.duration > max) throw Error('录音长度应为 3 到 ' + max + ' 秒')
  const data = new Float32Array(audio.length)
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c)
    for (let i = 0; i < data.length; i++) data[i] += channel[i] / audio.numberOfChannels
  }
  return pcm(data, audio.sampleRate)
}
export function createVoices({ deck, show, notify, icon, copy }) {
  const body = $('voiceBody'),
    actions = $('voiceActions'),
    task = $('voiceTask'),
    output = $('voiceResult')
  const mic = icon('M8 6a4 4 0 0 1 8 0v5a4 4 0 1 1-8 0zM5 11a7 7 0 0 0 14 0M12 18v4M8 22h8')
  const lock = icon('M5 10H19V21H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3')
  const art =
    '<div class="voiceArt" aria-hidden="true">' +
    Array.from(
      { length: 61 },
      (_, i) =>
        '<i style="height:' +
        Math.round(
          6 + Math.abs(Math.sin(i * 0.44) * 53 + Math.cos(i * 0.87) * 20) + 15 * Math.sin(i * 0.2) ** 2,
        ) +
        '%"></i>',
    ).join('') +
    '<b>' +
    mic +
    '</b></div>'
  let endpoint = '',
    key = '',
    voices = [],
    device,
    job,
    clip,
    urls = [],
    timer,
    heartbeat,
    epoch = 0
  const running = () => job?.state === 'working'
  function cleanOutput() {
    for (const a of output.querySelectorAll('audio')) a.pause()
    urls.forEach((url) => URL.revokeObjectURL(url))
    urls = []
    output.replaceChildren()
    output.hidden = true
  }
  function clear() {
    epoch++
    clearTimeout(timer)
    clearInterval(heartbeat)
    key = ''
    endpoint = ''
    voices = []
    device = null
    job = null
    clip = null
    cleanOutput()
    $('tryVoice').textContent = 'AI 换声'
    task.hidden = true
    task.textContent = ''
    deck.endTrial(false)
    if ($('dialogBody').querySelector('.voiceForm')) {
      $('sheet').close()
      $('dialogBody').replaceChildren()
    }
    paint()
  }
  async function call(path, data, secret = key) {
    const stamp = epoch
    if (!local || !secret || !endpoint) throw Error('请先连接本机 MCP')
    let r
    try {
      r = await fetch(endpoint + path, {
        method: 'POST',
        body: data,
        credentials: 'omit',
        redirect: 'error',
        headers: { 'X-Atlas': secret },
        signal: AbortSignal.timeout(60000),
      })
    } catch {
      throw Error('本机连接不可用，请重新启动 Music-Atlas-Local.cmd')
    }
    const result = r.headers.get('content-type')?.startsWith('audio/') ? await r.blob() : await r.json()
    if (stamp !== epoch) throw Error('连接已关闭')
    if (r.status === 403 && key) clear()
    if (!r.ok) throw Error(result.error || '本机连接已失效')
    return result
  }
  function info(message) {
    task.hidden = false
    task.textContent = message
  }
  function form(title, fields, label, handler) {
    show(
      '<form class="voiceForm"><h2>' +
        title +
        '</h2>' +
        fields +
        '<p class="voiceErr" role="alert"></p><button class="dark" type="submit">' +
        label +
        '</button></form>',
    )
    const f = $('dialogBody').querySelector('form')
    f.onsubmit = async (e) => {
      e.preventDefault()
      const b = f.querySelector('button[type=submit]')
      b.disabled = true
      try {
        await handler()
        if (f.isConnected) {
          $('sheet').close()
          f.remove()
        }
      } catch (err) {
        f.querySelector('.voiceErr').textContent = err.message
      } finally {
        b.disabled = false
      }
    }
  }
  function paint() {
    if (!key) {
      actions.innerHTML = '<span class="privateLabel">' + lock + '仅自己可见</span>'
      body.innerHTML =
        '<div class="voiceGate">' +
        art +
        '<h2>连接你的声音库</h2><p>训练声线、给录音换声，或用自己的声音配音。<br>连接后才会读取本机档案，录音和模型留在电脑上。</p><button id="pairVoice" class="orange">' +
        (local ? '连接本地 MCP' : '查看本机接入方式') +
        ' ↗</button></div>'
      $('pairVoice').onclick = connectDialog
      return
    }
    actions.innerHTML =
      '<button class="thin" id="reloadVoices">刷新</button><button class="thin" id="disconnect">断开</button>'
    $('disconnect').onclick = () => {
      call('/disconnect').catch(() => {})
      clear()
    }
    $('reloadVoices').onclick = () => {
      device = null
      refresh().catch((err) => info(err.message))
    }
    body.innerHTML =
      '<div class="voicePanel"><div class="privateLabel">' +
      lock +
      '本机已连接</div><h2 id="machine"></h2><p id="infra"></p><button class="orange" id="importVoice">＋ 导入声音</button></div><div id="voiceList"></div>'
    $('machine').textContent = device
      ? (device.gpu || '未检测到可用的 CUDA 设备') +
        (device.total ? ' · ' + Math.round(device.total / 1024) + ' GB' : '')
      : '正在检查本机设备…'
    $('infra').textContent = !device
      ? '正在查询 Infra MCP'
      : device.backend !== 'cuda'
        ? device.backend === 'ascend'
          ? (device.atlas ? '已查询 Ascend Atlas 目录' : '未连接 Ascend Atlas') + ' · 还需适配训练执行器'
          : '当前执行器需要 CUDA'
        : [
            device.atlas ? 'CUDA Atlas 已连接' : 'CUDA Atlas 未连接',
            device.matches ? '检索到 RVC 条目' : '',
            device.installed ? '本机 RVC 权重已就绪' : '缺少本机 RVC 权重',
          ]
            .filter(Boolean)
            .join(' · ')
    $('importVoice').onclick = importVoice
    $('importVoice').disabled = running()
    const list = $('voiceList')
    if (!voices.length)
      list.innerHTML =
        '<div class="emptyVoice">' +
        mic +
        '<b>还没有声音档案</b><p>导入一段单人录音，或将已有档案放入 profiles 后刷新。</p></div>'
    for (const v of voices) {
      const row = document.createElement('div')
      row.className = 'voiceRow'
      row.innerHTML =
        '<span class="mic">' + mic + '</span><div><b></b><small></small></div><div class="voiceBtns"></div>'
      row.querySelector('b').textContent = v.id
      row.querySelector('small').textContent = [
        v.ready
          ? 'RVC · 可换声' + (v.steps ? ' · ' + v.steps + ' 步' : '')
          : v.model
            ? '缺少检索特征'
            : v.prepared
              ? '特征已提取'
              : v.recordings
                ? v.recordings + ' 条录音'
                : '',
        v.speech ? '可配音' : '',
        v.guide ? '已有导唱' : '',
      ]
        .filter(Boolean)
        .join(' · ')
      const add = (label, fn, disabled = false) => {
        const btn = document.createElement('button')
        btn.textContent = label
        btn.className = 'thin'
        btn.disabled = running() || disabled
        btn.onclick = fn
        row.lastChild.append(btn)
      }
      if (v.recordings && !v.prepared) add('检查录音', () => checkRecordings(v))
      if (v.ready) add('AI 换声', () => startForm('infer', v))
      if (v.speech) add('AI 配音', () => startForm('tts', v))
      if ((v.recordings || v.prepared) && (!v.model || v.resume))
        add(v.resume ? '继续训练' : '训练声线', () => startForm('train', v), !device?.runnable)
      if (!v.speech || (!v.prepared && !v.resume && !v.model)) add('补充素材', () => importVoice(v))
      list.append(row)
    }
  }
  function checkRecordings(v) {
    form(
      '训练前检查',
      '<p>用本机 Worker 检查这个档案的干声、音量和有效片段数量。检查不会启动训练。</p>' + consent,
      '检查录音',
      async () => {
        const report = await call('/check/' + v.id + '/authorized')
        const notes = [
          v.id +
            ' · ' +
            report.seconds +
            ' 秒 · 预估可用 ' +
            report.usable +
            ' 段，至少需要 ' +
            report.minimum +
            ' 段。',
          report.quiet ? '音量过低 ' + report.quiet + ' 段。' : '',
          report.low_voicing ? '有声音高不足 ' + report.low_voicing + ' 段。' : '',
          report.peak_warning ? report.peak_warning + ' 条录音峰值过高，请复听。' : '',
          report.enough_clips
            ? '已达到预计数量，实际以特征提取为准。'
            : '请用「补充素材」添加清晰的单人干声。',
        ]
        info(notes.join(' '))
      },
    )
  }
  async function refresh() {
    const stamp = epoch
    const data = await call('/voices')
    if (stamp !== epoch) return
    voices = data.voices
    paint()
    if (!device) {
      device = await call('/runtime')
      paint()
    }
  }
  async function connect(code) {
    if (!local || window.top !== window || !/^([1-9]\d{3,4})\.[a-zA-Z0-9_-]{32}$/.test(code))
      throw Error('连接码格式不正确')
    const [port, token] = code.split('.')
    endpoint = 'http://127.0.0.1:' + port
    const reply = await call('/pair', null, token)
    key = reply.key
    paint()
    const stamp = epoch
    heartbeat = setInterval(async () => {
      if (document.hidden) return
      try {
        await call('/progress')
      } catch {
        if (stamp === epoch) clear()
      }
    }, 15000)
    refresh().catch((err) => {
      if (stamp === epoch) info(err.message)
    })
  }
  function connectDialog() {
    if (!local) {
      show(
        '<h2>在本机使用声音库</h2><p>打开安装了 Music Worker 的电脑，运行 Music-Atlas-Local.cmd。公开网页不读取电脑上的声线。</p>',
      )
      return
    }
    form(
      '连接本地 MCP',
      '<p>在音乐工作目录运行 <b>Music-Atlas-Local.cmd</b>，它会自动打开已连接的网页。也可以在此输入窗口显示的一次性连接码。</p><input id="pairCode" autocomplete="off" type="password" required placeholder="一次性连接码">',
      '连接',
      () => connect($('pairCode').value.trim()),
    )
  }
  function importVoice(v) {
    if (!v?.id) v = null
    const choices =
      (v?.prepared || v?.resume ? '' : '<option value="recording">训练声线 · 单人干声</option>') +
      (v?.speech ? '' : '<option value="reference">配音 · 参考录音</option>') +
      (!v ? '<option value="project">导入已训练的本机 RVC 工程</option>' : '')
    form(
      '导入本机声音',
      '<label>档案名<input id="vName" required pattern="[a-z][a-z0-9_\\-]{0,31}" maxlength="32" placeholder="例：myvoice"></label><select id="vKind">' +
        choices +
        '</select><p id="fileHint"></p><input type="file" id="wavFiles" accept=".wav" required multiple><button type="button" class="folderLink" id="folder">改选文件夹</button>' +
        consent,
      '保存到本机',
      async () => {
        const files = Array.from($('wavFiles').files).filter((f) => /\.wav$/i.test(f.name))
        const name = $('vName').value,
          kind = $('vKind').value
        if (kind === 'project') {
          await call('/import/project/' + name + '/authorized')
          await refresh()
          info('已在本机导入声线 ' + name)
          return
        }
        if (!files.length || (kind === 'reference' && files.length !== 1))
          throw Error('请选择 WAV 录音，配音参考只需一条')
        if (!v && voices.some((item) => item.id === name))
          throw Error('已有同名档案，请用该档案的补充素材入口')
        let count = 0
        try {
          for (const f of files) {
            const data = await voiceFile(f, kind === 'reference' ? 30 : 1800)
            await call('/import/' + kind + '/' + name, data)
            count++
          }
        } finally {
          if (count) {
            await refresh()
            info('已导入 ' + count + ' 条录音到本机档案 ' + name)
            if (!$('readStudio').hidden) location.hash = 'voices'
          }
        }
      },
    )
    if (v) {
      $('vName').value = v.id
      $('vName').readOnly = true
    }
    $('folder').onclick = () => {
      const f = $('wavFiles')
      f.value = ''
      f.webkitdirectory = !f.webkitdirectory
      $('folder').textContent = f.webkitdirectory ? '改选音频文件' : '改选文件夹'
      f.click()
    }
    $('vKind').onchange = () => {
      const project = $('vKind').value === 'project'
      $('wavFiles').hidden = $('folder').hidden = project
      $('wavFiles').required = !project
      if (project) {
        $('fileHint').textContent =
          '从本机音乐工作目录复制 rap.pt、索引和含录音的特征切片。原工程保持不变，导入后可直接试音。'
        return
      }
      $('fileHint').textContent =
        $('vKind').value === 'recording'
          ? '选择 WAV 文件或整个文件夹。建议至少 2 分钟清晰干声，需提取到 12 个有效片段。'
          : '选择 3–30 秒的单人 WAV 录音。'
    }
    $('vKind').onchange()
  }
  function startForm(type, voice, region) {
    const title = { train: '训练声线', tts: 'AI 配音', infer: 'AI 换声' }[type]
    const fields =
      type === 'train'
        ? '<label>累计目标步数<input required id="vSteps" type="number" value="' +
          (voice.resume ? Math.min(12000, voice.steps + 600) : 600) +
          '" min="1" max="12000"></label><p>将检查设备和模型，新档案会先处理录音。继续训练时请填写更高的累计目标。</p><small id="trainingHint"></small>'
        : type === 'tts'
          ? '<textarea id="vText" required maxlength="140" minlength="2" placeholder="输入配音文本"></textarea>'
          : region
            ? '<p id="regionText"></p>'
            : '<label>导唱干声 · 3–90 秒 WAV<input type="file" id="guide" accept=".wav" required></label>'
    const menu = voice ? [voice] : voices.filter((v) => v.ready)
    form(
      title,
      '<label>本机声线<select id="selectedVoice"></select></label>' + fields + consent,
      '开始' + (type === 'train' ? '训练' : '生成'),
      async () => {
        const id = $('selectedVoice').value
        const steps = type === 'train' ? Number($('vSteps').value) : 600
        const data =
          type === 'infer'
            ? region
              ? pcm(region.data, region.rate)
              : await voiceFile($('guide').files[0], 90)
            : type === 'tts'
              ? $('vText').value.trim()
              : null
        if (region && region.song !== deck.song) throw Error('歌曲已切换，请重新选择')
        job = await call('/run/' + type + '/' + id + '/' + steps + '/authorized', data)
        cleanOutput()
        clip = region
        if (region) deck.pause()
        paint()
        poll()
      },
    )
    for (const v of menu) $('selectedVoice').add(new Option(v.id, v.id))
    if (type === 'train' && device?.hint) $('trainingHint').textContent = 'CUDA Atlas 建议 · ' + device.hint
    if (region) $('regionText').textContent = region.label + ' · 仅将这段主唱送到本机 Worker'
  }
  function progress(message) {
    info(message)
    $('tryVoice').textContent = running() ? '处理中…' : 'AI 换声'
    if (!$('player').hidden) $('status').textContent = message
  }
  async function poll() {
    const stamp = epoch
    try {
      const result = await call('/progress')
      if (result.id !== job?.id) throw Error('请重新连接，任务状态已改变')
      job = result
      if (running()) {
        progress(
          (job.job === 'train' ? '训练声线' : job.job === 'infer' ? '转换音色' : '生成配音') +
            ' · ' +
            (job.progress ? '第 ' + job.progress + ' 步' : '本机处理中…'),
        )
        timer = setTimeout(poll, 1800)
        return
      }
      if (job.state === 'error') throw Error(job.message)
      if (job.job === 'train') {
        progress('训练完成 · 累计 ' + job.steps + ' 步。请用导唱试听并检查音色。')
        await refresh()
      } else {
        const versions = job.job === 'tts' ? ['main'] : ['light', 'main']
        const files = await Promise.all(versions.map((id) => call('/result/' + job.take + '/' + id)))
        progress('已生成本机试听')
        output.hidden = false
        files.forEach((file, k) => {
          const url = URL.createObjectURL(file)
          urls.push(url)
          const row = document.createElement('div'),
            audio = document.createElement('audio'),
            download = document.createElement('a')
          row.textContent = job.job === 'tts' ? '配音' : k ? '升调版' : '原调版'
          audio.src = url
          audio.controls = true
          audio.onplay = () => {
            for (const a of output.querySelectorAll('audio')) if (a !== audio) a.pause()
          }
          download.href = url
          download.download = job.job + '-' + versions[k] + '.wav'
          download.textContent = '保存 WAV ↓'
          row.append(audio, download)
          output.append(row)
        })
        if (clip && deck.song === clip.song && !$('player').hidden)
          await deck.compare(clip, files[0], () => stamp === epoch && !$('player').hidden)
        paint()
      }
    } catch (err) {
      if (stamp !== epoch) return
      job = null
      progress(err.message)
      paint()
    }
  }
  $('tryVoice').onclick = () => {
    if (running()) return notify('请等待本机任务结束')
    if (!key || !voices.some((v) => v.ready)) {
      location.hash = 'voices'
      notify(key ? '请先训练一条声线' : '请先连接本地 MCP')
      return
    }
    try {
      startForm('infer', null, deck.capture())
    } catch (err) {
      notify(err.message)
    }
  }
  function leave(page) {
    if (page !== 'voices') for (const a of output.querySelectorAll('audio')) a.pause()
    if (page !== 'player' && $('takeBar').hidden === false) deck.endTrial(false)
  }
  paint()
  if (pairing) connect(pairing).catch((err) => info(err.message))
  window.addEventListener('pagehide', clear)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && key) {
      const stamp = epoch
      call('/progress').catch(() => {
        if (stamp === epoch) clear()
      })
    }
  })
  return {
    leave,
    importTake(file) {
      if (!key || !local) {
        show(
          '<h2>把录音带到本机</h2><p>点击「下载 WAV」保存合并后的录音。运行 Music-Atlas-Local.cmd，在「我的声音」里点「导入声音」，选择「训练声线 · 单人干声」。</p><button id="downloadRecording" class="orange">下载 WAV ↓</button>',
        )
        $('downloadRecording').onclick = () => {
          $('sheet').close()
          $('saveTakes').click()
        }
        return
      }
      if (running()) return notify('请等待本机任务结束')
      importVoice()
      const transfer = new DataTransfer()
      transfer.items.add(file)
      $('wavFiles').files = transfer.files
      $('vKind').disabled = true
      $('folder').hidden = true
    },
  }
}
