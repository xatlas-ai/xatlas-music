import { createVoices } from './voices.js'
import { playerSongs as library, scenarios, lanes } from './music-advisor.mjs?v=4'
import { asset, createDeck, wave, clock } from './deck.js?v=5'

const $ = (id) => document.getElementById(id)
const params = new URLSearchParams(location.search)
if (params.has('task') || ['#library', '#evaluation'].includes(location.hash)) {
  location.replace('./research.html' + location.search + location.hash)
}
const songs = library
const demos = songs.filter((s) => ['reference', 'collab'].includes(s.role))
const collabs = songs.filter((s) => s.role === 'collab')
const release = songs.find((s) => s.role === 'release')
const icon = (path) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>'
const play = icon('M7 4 20 12 7 20Z'),
  pause = icon('M6 4h4v16H6zm8 0h4v16h-4z')
const bars = icon('M3 10v4m4-9v14m5-17v20m5-15v10m4-7v4')
const art = (s) => asset(s.id, 'cover.webp')
const routes = ['tasks', 'releases', 'player', 'voices']
const find = (id) => songs.find((s) => s.id === id)
let featured = demos[0],
  mini = false,
  timer
const mcpSetup = [
  '请先安装并验证 Music Atlas MCP，验证成功后才能处理音乐任务。',
  '1. 检查当前 Agent 客户端是否已接入 Music Atlas MCP（music-advisor）。已接入则复用，不重复安装。',
  '2. 若未接入，检查 Node.js 22 或更高版本，下载官方文件到本机固定目录，保留文件名 music-advisor.mjs。',
  'https://xatlas-ai.github.io/xatlas-music/music-advisor.mjs',
  '在当前客户端注册本地 stdio MCP 服务 music-advisor，命令为 node，唯一参数为该文件的绝对路径。保留其他服务配置，按需重新加载客户端。',
  '3. 必须通过该 MCP 实际调用 music_projects({})，确认返回工程 B3、Q21、JSH 和创作场景。简要报告验证结果。',
  '若无法安装、缺少权限、需要重启或验证失败，请停在接入步骤，说明原因和下一步。不得跳过 MCP、模拟调用或改用其他方式完成任务。',
].join('\n')
const agentText = (task) => mcpSetup + '\n\n验证成功后执行以下任务。\n' + task
const deck = createDeck(refresh, refresh, { show, notify, copy, agentText })
function notify(msg) {
  clearTimeout(timer)
  $('toast').textContent = msg
  $('toast').hidden = false
  timer = setTimeout(() => ($('toast').hidden = true), 2700)
}
function show(html) {
  $('dialogBody').innerHTML = html
  if (!$('sheet').open) $('sheet').showModal()
}
$('close').onclick = () => $('sheet').close()
$('sheet').onclick = (e) => {
  if (e.target === $('sheet') && e.clientX < $('sheet').getBoundingClientRect().left) $('sheet').close()
}
function copyAndClose(task) {
  $('sheet').close()
  return copy(task)
}
$('quickStart').onclick = () => {
  show(`<h2>便捷开始</h2>
    <p>复制指令给你的 Agent，它会先安装并验证 Music Atlas MCP。已接入的设备会直接验证。</p>
    <label class="quickGoal">想做什么？<textarea id="goal" rows="3" maxlength="600" placeholder="例如，给《底牌》编一条鼓轨，导出 MIDI"></textarea></label>
    <div class="startActions"><button class="orange" id="copyStart">复制给 Agent</button>
    <button id="manualSetup">手动接入 ↗</button></div>`)
  $('manualSetup').onclick = setup
  $('copyStart').onclick = () => {
    const goal = $('goal').value.trim()
    copyAndClose(
      [
        goal ? '创作目标为「' + goal + '」。' : '请先询问我想做什么音乐、手上有什么素材，再继续。',
        '从 music_projects 返回的场景中匹配需求，通过 Music Atlas MCP 调用 music_scenario 查询工序，再用 search_music_methods 查找合适的方法。先核对设备、素材和授权，上传、付费或发布前单独确认。',
      ].join('\n'),
    )
  }
}
function setup() {
  show(`<span class="label">MUSIC ATLAS　/　MCP</span><h2>连接你的 Agent</h2>
 <p>让助手找工具、单独编鼓，或用 make_player_edit 为选区生成编辑方案。</p>
 <div class="startActions"><button class="orange" id="copySetup">复制安装指令</button>
 <a class="thin" href="${window.musicMcp || './music-advisor.mjs'}" download="music-advisor.mjs">下载 MCP ↓</a></div>
 <p>在 MCP 客户端中添加本地 stdio 服务，使用 Node.js 22+。把示例路径换成文件实际位置。</p>
 <pre>{ "command": "node",
  "args": ["D:/Music/music-advisor.mjs"] }</pre>
 <p>接入后调用 music_projects({})，确认返回 B3、Q21、JSH 三个工程和创作场景。</p>
 <p>音乐 MCP 提供制作方案。训练、换声和配音可在「我的声音」连接本机 Worker 后执行。</p>`)
  $('copySetup').onclick = () => copyAndClose('列出 Music Atlas MCP 可用的创作方向，等待我选择。')
}
$('connect').onclick = setup
async function copy(task) {
  const text = agentText(task)
  try {
    await navigator.clipboard.writeText(text)
    notify('已复制，包含 Music Atlas MCP 安装与验证指令')
  } catch {
    show('<h2>复制给 Agent</h2><textarea id="fallback" rows="7" readonly></textarea>')
    $('fallback').value = text
    $('fallback').select()
  }
}
function request(song) {
  const { stage, id: project } = song
  return copy(
    [
      '《' + song.title + '》 ' + song.bpm + ' BPM，' + song.key + '，4/4，' + (song.bars || 16) + ' 小节。',
      song.request,
      '请调用 music_stage(' +
        JSON.stringify({ stage, project }) +
        ')，用 search_music_methods 查适用方法。先核对本地能力、素材和授权，只做这个环节，保留原版。',
      '上传、付费或发布前单独确认。',
    ].join('\n'),
  )
}
function hero() {
  const s = featured
  $('feature').innerHTML =
    `<div class="heroText"><div class="eyeline"><i></i>${s.separated ? '分轨试听　/　' + s.artist : '共创中　/　DEMO　' + s.id}</div>
 <h1>${s.title}</h1>
 <div class="heroBtns"><button class="orange" data-play="${s.id}"></button><button class="ghost" ${s.separated ? 'data-open' : 'data-work'}="${s.id}">${s.separated ? 'AI 播放器' : '交给 Agent'} ↗</button></div>
 </div><div class="sleeve"><div class="record"></div><img src="${art(s)}" alt=""></div>
 <div class="dots">${demos.map((q, i) => `<button data-feature="${q.id}" aria-label="展示${q.title}" aria-pressed="${s === q}">0${i + 1}</button>`).join('')}</div>`
  $('feature').style.setProperty('--cover', 'url("' + art(s) + '")')
  refresh()
}
$('directions').innerHTML = scenarios
  .map(
    (group, i) =>
      `<button data-scenario="${i}" aria-haspopup="dialog">${icon(group.icon)}${group.name}</button>`,
  )
  .join('')
function chooseScenario(group) {
  show(
    `<h2>${group.name}</h2><p>选择任务复制给 Agent，指令已包含 Music Atlas MCP 安装与验证。</p><div class="actions">${group.actions.map(([intent], i) => `<button data-intent="${i}">${intent}${icon('M8 8h12v13H8zM4 16V3h12')}</button>`).join('')}</div>${group.name === '人声制作' ? '<button class="dark" id="voiceLibrary">我的声音 · 本机训练与换声 ↗</button>' : ''}`,
  )
  if ($('voiceLibrary'))
    $('voiceLibrary').onclick = () => {
      $('sheet').close()
      location.hash = 'voices'
    }
  for (const b of $('dialogBody').querySelectorAll('[data-intent]')) {
    b.onclick = () => {
      const [intent, , brief] = group.actions[b.dataset.intent]
      $('sheet').close()
      copy(
        [
          intent,
          brief,
          ...(group.name === '人声制作'
            ? [
                '若已连接本机 atlas-music-worker，先用 inspect_music_runtime 确认设备与 Infra 支持。训练或换声需先确认所选档案和使用权限。',
              ]
            : []),
          '调用 music_scenario(' +
            JSON.stringify({ intent }) +
            ') 查询步骤。先确认已有素材、授权和本机能力，若缺少制作工具，通过 Music Atlas MCP 查找替代方案。上传、付费或发布前单独确认。',
        ].join('\n'),
      )
    }
  }
}
$('workCount').textContent = String(collabs.length).padStart(2, '0')
$('demos').innerHTML = collabs
  .map(
    (s) => `<div class="demo">
 <button class="songTitle" data-feature="${s.id}"><img src="${art(s)}" alt=""><span><b>${s.title}</b><small>${s.format} · <span class="genre">${s.genre} · </span>${s.bpm}&nbsp;BPM</small></span></button>
 <button data-play="${s.id}"></button>
 <button class="sample" data-listen="${s.id}" aria-label="定位试听${s.title}"><canvas id="sample${s.id}"></canvas></button>
 <time>${clock(s.frames ? s.frames / 44100 : 3840 / s.bpm)}</time>
 <button class="openDeck" data-open="${s.id}">${bars} 分轨</button>
 <button class="thin join" data-work="${s.id}">${s.action} ↗</button>
 </div>`,
  )
  .join('')
let master
function renderRelease(s) {
  if (!s) {
    $('albums').innerHTML = '<p>暂无可播放的成品。</p>'
    return
  }
  $('albums').innerHTML = `<article>
  <img class="artwork" src="${art(s)}" alt="${s.title}封面">
  <div class="single">
  <h2>${s.title}</h2>
  <p>${s.artist}</p>
  <div class="progress">
  <canvas id="overview"></canvas><canvas id="played"></canvas>
  <input id="scrub" type="range" min="0" max="10000" value="0" aria-label="原曲播放进度">
  </div>
  <div class="timing"><time id="elapsed">00:00</time><time id="length">${clock(s.frames / 44100)}</time></div>
  <div class="heroBtns"><button id="listen" class="orange"></button><button class="thin" id="openMix">${bars} AI 播放器</button><button data-like="${s.id}" aria-label="喜欢${s.title}">♡</button></div>
  </div>
  </article>`
  master = new Audio()
  master.preload = 'metadata'
  master.src = asset(s.id, 'master.mp3')
  const sync = () => {
    const fraction = master.currentTime / (master.duration || s.frames / 44100)
    $('elapsed').textContent = clock(master.currentTime)
    $('scrub').value = 10000 * fraction
    $('played').style.clipPath = 'inset(0 ' + (100 - fraction * 100) + '% 0 0)'
    $('listen').innerHTML = master.paused ? play + '播放原曲' : pause + '暂停'
  }
  master.ontimeupdate = master.onplay = master.onpause = master.onended = sync
  master.onloadedmetadata = () => {
    $('length').textContent = clock(master.duration)
    sync()
  }
  $('scrub').oninput = (e) => {
    master.currentTime = (e.target.value / 10000) * (master.duration || s.frames / 44100)
    sync()
  }
  $('listen').onclick = () => {
    if (master.error) master.load()
    if (!master.paused) return master.pause()
    master.play().catch((err) => {
      if (err.name !== 'AbortError') notify('原曲未能播放，请检查网络后重试')
    })
  }
  $('openMix').onclick = async () => {
    master.pause()
    const fraction = master.currentTime / (master.duration || s.frames / 44100)
    location.hash = 'player'
    if (deck.song !== s || !deck.ready) await deck.load(s, true, fraction)
    else {
      deck.seek(fraction)
      deck.play()
    }
  }
  sync()
}
renderRelease(release)
function like(b, toggle = false) {
  const key = 'music-like-' + b.dataset.like
  let liked = b.getAttribute('aria-pressed') === 'true'
  try {
    liked = localStorage.getItem(key) === '1'
  } catch {}
  if (toggle) {
    liked = !liked
    try {
      localStorage.setItem(key, liked ? '1' : '0')
    } catch {}
  }
  b.setAttribute('aria-pressed', liked)
  b.textContent = liked ? '♥' : '♡'
}
document.querySelectorAll('[data-like]').forEach((b) => like(b))
const switcher = $('song')
const menu = $('songMenu')
const choices = songs.map((song) => {
  const option = document.createElement('button')
  option.type = 'button'
  option.tabIndex = -1
  option.dataset.song = song.id
  option.setAttribute('role', 'option')
  option.innerHTML = `
    <img src="${art(song)}" alt="">
    <span class="trackName"><strong>${song.title}</strong><small>${song.artist || song.genre} · ${song.bpm} BPM</small></span>
    <span class="nowMark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
    <time>${clock(song.frames ? song.frames / 44100 : 3840 / song.bpm)}</time>`
  option.onclick = () => {
    closeSongs(true)
    if (deck.song !== song) deck.load(song, true)
    else if (!deck.playing) toggle(song)
  }
  menu.append(option)
  return option
})
function positionSongs() {
  if (menu.hidden) return
  const box = switcher.getBoundingClientRect()
  if (box.bottom < 0 || box.top > innerHeight) return closeSongs()
  const bottom = $('meta').getBoundingClientRect().bottom
  const below = innerHeight - bottom - 20
  const above = box.top - 20
  const up = below < Math.min(menu.scrollHeight, 300) && above > below
  menu.style.maxHeight = Math.max(0, up ? above : below) + 'px'
  menu.style.top = (up ? box.top - menu.offsetHeight - 8 : bottom + 8) + 'px'
  const left = innerWidth <= 660 ? (innerWidth - menu.offsetWidth) / 2 : box.left - 9
  menu.style.left =
    Math.max(12, Math.min(left, document.documentElement.clientWidth - menu.offsetWidth - 12)) + 'px'
}
function focusSong(option) {
  option.focus({ preventScroll: true })
  const top = option.offsetTop
  if (top < menu.scrollTop + 6) menu.scrollTop = top - 6
  else if (top + option.offsetHeight > menu.scrollTop + menu.clientHeight - 6)
    menu.scrollTop = top + option.offsetHeight - menu.clientHeight + 6
}
function openSongs() {
  switcher.setAttribute('aria-expanded', 'true')
  menu.hidden = false
  positionSongs()
  focusSong(choices[songs.indexOf(deck.song)] || choices[0])
}
function closeSongs(restore = false) {
  menu.hidden = true
  switcher.setAttribute('aria-expanded', 'false')
  if (restore) switcher.focus({ preventScroll: true })
}
switcher.onclick = () => (menu.hidden ? openSongs() : closeSongs())
switcher.onkeydown = (e) => {
  if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
    e.preventDefault()
    openSongs()
  }
}
menu.onkeydown = (e) => {
  const i = choices.indexOf(document.activeElement)
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    choices[i]?.click()
    return
  }
  if (e.key === 'Escape') return closeSongs(true)
  if (e.key === 'Tab') return closeSongs(true)
  const next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: choices.length - 1 }
  if (!Object.hasOwn(next, e.key)) return
  e.preventDefault()
  focusSong(choices[(next[e.key] + choices.length) % choices.length])
}
function dismissSongs(e) {
  if (!menu.hidden && !menu.contains(e.target) && !switcher.contains(e.target)) closeSongs()
}
document.addEventListener('pointerdown', dismissSongs)
document.addEventListener('focusin', dismissSongs)
window.addEventListener('resize', positionSongs)
window.addEventListener('scroll', positionSongs, { passive: true })
for (const b of document.querySelectorAll('[data-step]')) {
  b.innerHTML = icon('M5 4h2v16H5zM8 12l11-8v16z')
  b.onclick = () => {
    const next = (songs.indexOf(deck.song) + Number(b.dataset.step) + songs.length) % songs.length
    deck.load(songs[next], true)
  }
}
function refresh(error = false) {
  const s = deck.song
  const loading = deck.loading
  for (const b of document.querySelectorAll('[data-play]')) {
    const selected = s?.id === b.dataset.play,
      active = selected && (deck.playing || deck.queued)
    const text = selected && deck.queued ? '取消播放' : active ? '暂停' : '试听'
    b.innerHTML =
      (active ? pause : play) + (b.closest('#feature') ? text + (featured.separated ? '全曲' : ' Demo') : '')
    b.setAttribute('aria-label', text + find(b.dataset.play).title)
  }
  $('feature').classList.toggle('live', s === featured && deck.playing)
  if (!s) return
  $('songTitle').textContent = s.title
  switcher.setAttribute('aria-label', '切换歌曲，当前为' + s.title)
  for (const option of choices) option.setAttribute('aria-selected', option.dataset.song === s.id)
  $('mini').hidden = !mini || !$('player').hidden
  $('miniName').textContent = s.title
  const requested = deck.playing || deck.queued
  $('miniPlay').innerHTML = $('deckPlay').innerHTML = requested ? pause : play
  for (const id of ['deckPlay', 'miniPlay']) {
    $(id).setAttribute('aria-label', deck.queued ? '取消播放' : deck.playing ? '暂停' : '播放')
    $(id).setAttribute('aria-busy', loading)
  }
  for (const id of ['export', 'replace', 'recipe', 'detail', 'tryVoice']) $(id).disabled = !deck.ready
  $('player').classList.toggle('live', deck.playing)
  if (error) notify('音轨载入失败，点击播放重试')
}
function toggle(s) {
  if (s !== deck.song || (!deck.ready && !deck.loading)) deck.load(s, true)
  else if (deck.playing || deck.queued) deck.pause()
  else deck.play()
}
$('deckPlay').onclick = $('miniPlay').onclick = () => toggle(deck.song)
$('stop').onclick = () => {
  mini = false
  deck.pause()
  deck.seek(0)
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button')
  if (!b) return
  const d = b.dataset
  if (d.play) {
    mini = true
    toggle(find(d.play))
  }
  if (d.work) {
    const s = find(d.work)
    request(s)
  }
  if (d.scenario) chooseScenario(scenarios[d.scenario])
  if (d.feature) {
    featured = find(d.feature)
    hero()
  }
  if (d.like) like(b, true)
  if (d.open) {
    const s = find(d.open)
    if (s !== deck.song) deck.load(s, true)
    else if (!deck.playing && !deck.queued) toggle(s)
    location.hash = 'player'
  }
  if (d.listen) {
    const s = find(d.listen),
      r = b.getBoundingClientRect()
    const frac = Math.max(0, Math.min(0.999, (e.clientX - r.left) / r.width))
    mini = true
    if (s !== deck.song || !deck.ready) await deck.load(s, true, e.detail ? frac : 0)
    else {
      deck.seek(e.detail ? frac : 0)
      deck.play()
    }
  }
})
$('recipe').onclick = () => {
  show(`<span class="label">MIX　/　${deck.song.id}</span><h2>导入混音方案</h2>
 <p>可粘贴 Agent 返回的选区编辑或六轨混音方案。下方是当前六轨音量。</p>
 <textarea id="json" rows="7" aria-label="混音 JSON"></textarea><p id="err" role="alert"></p>
 <div class="heroBtns"><button class="dark" id="apply">应用方案</button><button class="thin" id="copy">复制给 Agent</button></div>`)
  $('json').value = JSON.stringify(deck.recipe(), null, 2)
  $('apply').onclick = () => {
    try {
      deck.apply(JSON.parse($('json').value))
      $('sheet').close()
    } catch (e) {
      $('err').textContent = e.message
    }
  }
  $('copy').onclick = () =>
    copyAndClose(
      '通过 Music Atlas MCP 检查以下混音参数，保留未修改的音轨，返回可导入播放器的 JSON。\n' +
        $('json').value,
    )
}
$('replace').onclick = () => {
  const s = deck.song
  show(`<span class="label">STEMS　/　${s.id}</span><h2>替换单条音轨</h2>
 <p>音频在本机处理。局部替换会保留选区外的内容，短音频尾部补静音。</p>
 <div class="importer"><select id="lane" aria-label="替换轨道">${lanes.map(([id, name], i) => '<option value="' + id + '">' + (s.labels?.[i] || name) + '</option>').join('')}</select>
 <select id="offset" aria-label="音频起点">${deck.selection ? '<option value="-1">仅替换选区</option>' : ''}${Array.from({ length: s.bars || 16 }, (_, i) => '<option value="' + i + '">整轨替换 · 从第 ' + (i + 1) + ' 小节开始</option>').join('')}</select>
 <input type="file" id="file" accept="audio/*" aria-label="本地音频">
 <span>超出 ${s.bars || 16} 小节的部分只在试听与导出时截断。整轨替换干声会静音原${s.separated ? '去混响残差' : '人声效果'}。</span>
 </div><p id="err" role="alert"></p>
 <div class="heroBtns"><button id="swapFile" class="dark">替换试听</button><button class="thin" id="original">恢复原轨</button></div>`)
  async function replace(file) {
    try {
      if (!file && file !== null) throw Error('请先选择音频文件。')
      if (file?.size > 64 * 1024 * 1024) throw Error('请选用小于 64 MB 的片段。')
      $('swapFile').disabled = $('original').disabled = true
      await deck.replace(s, $('lane').value, file, Number($('offset').value))
      $('sheet').close()
    } catch (e) {
      $('err').textContent = e.message
    } finally {
      if ($('swapFile')) $('swapFile').disabled = $('original').disabled = false
    }
  }
  $('swapFile').onclick = () => replace($('file').files[0])
  $('original').onclick = () => replace(null)
}
const voiceUI = createVoices({ deck, show, notify, icon, copy })
function route() {
  closeSongs()
  if ($('sheet').open) $('sheet').close()
  let page = location.hash.slice(1)
  if (!routes.includes(page)) page = 'tasks'
  voiceUI.leave(page)
  if (page === 'releases' || page === 'voices') {
    mini = false
    deck.pause()
  } else master?.pause()
  if (page === 'tasks' && (deck.playing || deck.queued)) mini = true
  for (const id of routes) $(id).hidden = id !== page
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === '#' + page) {
      a.setAttribute('aria-current', 'page')
      document.title = a.textContent + ' · Music Atlas'
    } else a.removeAttribute('aria-current')
  }
  document.body.classList.toggle('club', page === 'player')
  if (page === 'player' && !deck.song) deck.load(songs[0])
  if (deck.song) deck.paint()
  refresh()
  if (location.hash === '#mcp') {
    setup()
    history.replaceState(null, '', '#tasks')
  }
  window.scrollTo(0, 0)
  requestAnimationFrame(() => window.scrollTo(0, 0))
}
hero()
route()
window.addEventListener('hashchange', route)
document.addEventListener('keydown', (e) => {
  if (
    e.code === 'Space' &&
    $('voices').hidden &&
    !$('sheet').open &&
    e.target === document.body &&
    (!$('releases').hidden ? master : deck.song)
  ) {
    e.preventDefault()
    if (!$('releases').hidden) $('listen')?.click()
    else if (deck.song) toggle(deck.song)
  }
})
const peaks = window.musicPeaks || (await fetch('./audio/peaks.json').then((r) => r.json()))
for (const s of collabs)
  wave(
    $('sample' + s.id),
    peaks[s.id].map((v) => v / 84),
    '#827f91',
  )

if (release) {
  const bins = peaks[release.id].map((v) => v / 84)
  wave($('overview'), bins, '#b0adbb')
  wave($('played'), bins, '#f85323')
}
