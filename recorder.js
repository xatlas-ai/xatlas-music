// All takes stay in this tab until the user downloads a WAV or confirms a local import.
export function createRecorder({ pcm, importTake, notify, onCopy }) {
  const $ = (id) => document.getElementById(id)
  const rate = 24000,
    takes = new Map()
  let scripts = [],
    index = 0,
    url = '',
    active = null,
    sequence = 0
  const duration = () => Array.from(takes.values()).reduce((s, x) => s + x.data.length, 0) / rate
  const time = (seconds) => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
  function release() {
    $('review').pause()
    $('review').removeAttribute('src')
    if (url) {
      $('review').load()
      URL.revokeObjectURL(url)
    }
    url = ''
  }
  function render() {
    release()
    if (!scripts.length) return
    const part = scripts[index],
      take = takes.get(index)
    $('readTitle').textContent = part.title
    $('readText').textContent = part.text
    $('readHint').textContent = part.hint
    $('readCount').textContent = String(index + 1).padStart(2, '0') + ' / ' + scripts.length
    $('readTotal').textContent = takes.size + ' 段 · ' + time(duration()) + ' 已录'
    $('readProgress').value = Math.min(duration(), 120)
    $('readStatus').textContent = take?.note || ''
    $('review').hidden = !take
    if (take) {
      url = URL.createObjectURL(new Blob([pcm(take.data, rate)], { type: 'audio/wav' }))
      $('review').src = url
    }
    $('recordToggle').textContent = take ? '重新录这段' : '开始录音'
    $('copyRecord').disabled = false
    $('recordToggle').disabled = false
    $('removeTake').disabled = false
    $('removeTake').hidden = !take
    $('readPrev').disabled = index === 0
    $('readNext').disabled = index === scripts.length - 1
    $('saveTakes').disabled = $('clearTakes').disabled = $('importTakes').disabled = !takes.size
    for (const [i, b] of Array.from($('readList').children).entries()) {
      b.setAttribute('aria-pressed', i === index)
      b.textContent = (takes.has(i) ? '✓ ' : String(i + 1).padStart(2, '0') + ' ') + scripts[i].title
      b.disabled = false
    }
  }
  function stopTracks(session) {
    clearInterval(session.timer)
    session.stream?.getTracks().forEach((t) => t.stop())
  }
  function leave() {
    sequence++
    const session = active
    active = null
    if (session) {
      if (session.recorder?.state === 'recording') session.recorder.stop()
      stopTracks(session)
    }
    release()
  }
  function fail(session, msg) {
    if (active !== session) return
    leave()
    render()
    $('readStatus').textContent = msg
  }
  async function decode(session) {
    stopTracks(session)
    if (session !== active) return
    try {
      const ctx = new OfflineAudioContext(1, 1, rate)
      const raw = await ctx.decodeAudioData(await new Blob(session.chunks).arrayBuffer())
      if (session !== active) return
      if (raw.duration < 3 || raw.duration > 125) throw Error('每段请录 3 秒以上，最长 2 分钟。')
      const data = raw.getChannelData(0).slice()
      let peak = 0,
        sum = 0,
        clipped = 0
      for (const x of data) {
        peak = Math.max(peak, Math.abs(x))
        sum += x * x
        if (Math.abs(x) > 0.99) clipped++
      }
      const rms = Math.sqrt(sum / data.length)
      if (!Number.isFinite(rms) || rms < 0.001) throw Error('几乎没有声音，检查输入设备后重录。')
      // Linear gain only, without compression, noise removal or pitch processing.
      const gain = Math.min(0.85 / peak, 8)
      for (let i = 0; i < data.length; i++) data[i] *= gain
      const note =
        clipped > rate * 0.002
          ? '可能有爆音，请降低输入音量后重录。'
          : rms * gain < 0.029
            ? '声音偏轻或停顿较多，建议靠近麦克风重录。'
            : '请回听，检查是否有底噪、喷麦或伴奏漏音。'
      takes.set(index, { data, note })
      active = null
      render()
    } catch (err) {
      fail(session, err.name === 'Error' ? err.message : '无法解码录音，请换用新版 Chrome 或 Edge。')
    }
  }
  async function toggle() {
    if (active) {
      if (active.recorder?.state === 'recording') {
        $('recordToggle').disabled = true
        $('readStatus').textContent = '正在处理录音…'
        active.recorder.stop()
        stopTracks(active)
      }
      return
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
      return notify('请用支持麦克风的浏览器，或用系统录音机照稿录制。')
    const session = { chunks: [], seq: ++sequence }
    active = session
    release()
    for (const b of $('readStudio').querySelectorAll('button')) if (b.id !== 'saveScript') b.disabled = true
    $('readStatus').textContent = '请允许使用麦克风…'
    try {
      session.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, autoGainControl: false, noiseSuppression: false, echoCancellation: false },
      })
      if (session.seq !== sequence) return stopTracks(session)
      const rec = (session.recorder = new MediaRecorder(session.stream))
      rec.ondataavailable = (e) => {
        if (e.data.size) session.chunks.push(e.data)
      }
      rec.onstop = () => decode(session)
      rec.onerror = () => fail(session, '录音中断，请检查麦克风。')
      rec.start()
      const start = performance.now()
      $('recordToggle').disabled = false
      $('recordToggle').textContent = '停止录音'
      const tick = () => {
        const seconds = (performance.now() - start) / 1000
        $('readStatus').textContent = '● 正在录音　' + time(seconds)
        if (seconds >= 120 && active === session) toggle()
      }
      session.timer = setInterval(tick, 250)
      tick()
    } catch (err) {
      fail(
        session,
        err.name === 'NotAllowedError'
          ? '麦克风未获允许。请在浏览器设置中允许后重试，或下载录音稿。'
          : '麦克风不可用，请检查设备或使用系统录音机。',
      )
    }
  }
  function download(file) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = file.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  function merged() {
    const data = new Float32Array(Math.round(duration() * rate))
    let offset = 0
    for (let i = 0; i < scripts.length; i++) {
      const take = takes.get(i)
      if (take) {
        data.set(take.data, offset)
        offset += take.data.length
      }
    }
    return new File([pcm(data, rate)], 'my-voice-' + Date.now() + '.wav', { type: 'audio/wav' })
  }
  $('recordToggle').onclick = toggle
  // When the tab is restored from the browser's back-forward cache, stale audio is gone.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && !$('readStudio').hidden) render()
  })
  $('removeTake').onclick = () => {
    takes.delete(index)
    render()
  }
  $('clearTakes').onclick = () => {
    if (confirm('清空本页的录音？已下载的文件会保留。')) {
      takes.clear()
      render()
    }
  }
  $('readPrev').onclick = () => {
    index--
    render()
  }
  $('readNext').onclick = () => {
    index++
    render()
  }
  $('saveTakes').onclick = () => download(merged())
  $('importTakes').onclick = () => importTake(merged())
  window.addEventListener('pagehide', () => {
    leave()
    takes.clear()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && active) {
      if (active.recorder?.state === 'recording') toggle()
      else if (!active.recorder) fail(active, '麦克风请求已取消。')
    }
  })
  return {
    leave,
    open(row) {
      scripts = row.scripts
      $('readList').replaceChildren(
        ...scripts.map((s, i) => {
          const b = document.createElement('button')
          b.onclick = () => {
            index = i
            render()
          }
          return b
        }),
      )
      $('saveScript').onclick = () =>
        download(
          new File(
            [
              '\uFEFF' +
                scripts.map((s, i) => i + 1 + '　' + s.title + '\n' + s.hint + '\n\n' + s.text).join('\n\n'),
            ],
            '中文录音稿.txt',
            { type: 'text/plain;charset=utf-8' },
          ),
        )
      $('copyRecord').onclick = () => onCopy(row)
      render()
    },
  }
}
