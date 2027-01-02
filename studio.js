import { createVoices } from './voices.js'
import { playerSongs as library, scenarios, lanes } from './music-advisor.mjs'
import { asset, createDeck, wave, clock } from './deck.js'

const $ = (id) => document.getElementById(id)
const params = new URLSearchParams(location.search)
if (params.has('task') || ['#library', '#evaluation'].includes(location.hash)) {
  location.replace('./research.html' + location.search + location.hash)
}
// Reference recordings stay on the listener’s device. Only the demo ships with the website.
const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
const available = await Promise.all(
  library.map(async (s) => {
    if (!s.local || window.musicFiles?.[s.id + '/cover.webp']) return true
    if (!localHost) return false
    try {
      return (await fetch(asset(s.id, 'cover.webp'), { method: 'HEAD' })).ok
    } catch {
      return false
    }
  }),
)
const songs = library
const missing = new Set(songs.filter((_, i) => !available[i]))
const needsMaster = missing.has(songs.find((s) => s.role === 'release'))
for (const song of missing) {
  // Original type covers for the public catalogue, independent of private artwork.
  const hello = song.role === 'release'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
 <defs><linearGradient id="base" x2="1" y2="1"><stop stop-color="${hello ? '#10123a' : '#122831'}"/><stop offset="1" stop-color="${hello ? '#5347ca' : '#398782'}"/></linearGradient></defs>
 <rect width="600" height="600" fill="url(#base)"/>
 <g transform="translate(512 84)" stroke="#fff" fill="none" opacity=".28">${Array.from({ length: 32 }, (_, i) => `<circle r="${46 + i * 13}"/>`).join('')}</g>
 <g font-family="Arial,sans-serif" fill="#fff"><text x="40" y="60" font-size="19" letter-spacing="6">MUSIC ATLAS</text>
 <g font-weight="900" letter-spacing="-7">${hello ? '<text x="34" y="308" font-size="110">JUST SAY</text><text x="31" y="463" font-size="155">HELLO</text>' : '<text x="20" y="448" font-size="440">21</text>'}</g>
 <path d="M40 512h520" stroke="#fff"/><text x="40" y="558" font-size="23" letter-spacing="4">${hello ? 'POP' : 'QUESTIONS'}</text><text x="562" text-anchor="end" y="558" font-size="23">90 BPM</text></g></svg>`
  window.musicFiles ??= {}
  window.musicFiles[song.id + '/cover.webp'] = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
}

const demos = songs.filter((s) => ['reference', 'collab'].includes(s.role))
demos.sort((a, b) => Number(missing.has(a)) - Number(missing.has(b)))
const collabs = songs.filter((s) => s.role === 'collab')
const release = songs.find((s) => s.role === 'release')
const icon = (path) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>'
const play = icon('M7 4 20 12 7 20Z'),
  pause = icon('M6 4h4v16H6zm8 0h4v16h-4z')
const bars = icon('M3 10v4m4-9v14m5-17v20m5-15v10m4-7v4')
const art = (s) => asset(s.id, 'cover.webp')
const routes = ['tasks', 'releases', 'player', 'voices']
const find = (id) => songs.find((s) => s.id === id)
let featured = demos.find((s) => !missing.has(s)) ?? demos[0],
  mini = false,
  timer
const deck = createDeck(refresh, refresh)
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
function setup() {
  show(`<span class="label">MUSIC ATLAS　/　MCP</span><h2>连接你的 Agent</h2>
 <p>让助手找工具、单独编鼓，或给播放器写一版混音。</p>
 <a class="dark" href="${window.musicMcp || './music-advisor.mjs'}" download="music-advisor.mjs">下载音乐 MCP ↓</a>
 <p>在 MCP 客户端中添加本地 stdio 服务，使用 Node.js 22+。把示例路径换成文件实际位置。</p>
 <pre>{ "command": "node",
  "args": ["D:/Music/music-advisor.mjs"] }</pre>
 <p>音乐 MCP 提供制作方案。训练、换声和配音可在「我的声音」连接本机 Worker 后执行。</p>`)
}
$('connect').onclick = setup
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    notify('已复制给 Agent 的内容')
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
function selectStems(song, after) {
  const names = lanes.map(([id]) => id + '.mp3')
  show(
    `<h2>${song.title}</h2><p>选择本机的六条同步分轨，仅在当前标签页使用。文件不会上传。</p><p>${names.join('、')}</p><input type="file" id="stemFiles" accept=".mp3" multiple><p id="err" role="alert"></p>`,
  )
  $('stemFiles').onchange = () => {
    const files = Array.from($('stemFiles').files)
    const selected = names.map((name) => files.find((f) => f.name.toLowerCase() === name))
    if (selected.some((f) => !f || !f.size)) return ($('err').textContent = '请同时选中上面列出的六个文件。')
    names.forEach((name, i) => {
      window.musicFiles[song.id + '/' + name] = URL.createObjectURL(selected[i])
    })
    missing.delete(song)
    choices[songs.indexOf(song)].querySelector('time').textContent = clock(song.frames / 44100)
    $('sheet').close()
    hero()
    after()
  }
}
function hero() {
  const s = featured
  $('feature').innerHTML =
    `<div class="heroText"><div class="eyeline"><i></i>${s.local ? '本地分轨　/　' + s.artist : '共创中　/　DEMO　' + s.id}</div>
 <h1>${s.title}</h1>
 <div class="heroBtns"><button class="orange" data-play="${s.id}"></button><button class="ghost" ${s.local ? 'data-open' : 'data-work'}="${s.id}">${s.local ? 'AI 播放器' : '交给 Agent'} ↗</button></div>
 </div><div class="sleeve"><div class="record"></div><img src="${art(s)}" alt=""></div>
 <div class="dots">${demos.map((q, i) => `<button data-feature="${q.id}" aria-label="展示${q.title}" aria-pressed="${s === q}">0${i + 1}</button>`).join('')}</div>`
  if (missing.has(s)) {
    const btn = $('feature').querySelector('[data-play]')
    delete btn.dataset.play
    btn.textContent = '载入本地分轨'
    btn.onclick = () => selectStems(s, () => toggle(s))
    $('feature').querySelector('[data-open]').remove()
  }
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
    `<h2>${group.name}</h2><p>选择任务，复制给 Agent</p><div class="actions">${group.actions.map(([intent], i) => `<button data-intent="${i}">${intent}${icon('M8 8h12v13H8zM4 16V3h12')}</button>`).join('')}</div>${group.name === '人声制作' ? '<button class="dark" id="voiceLibrary">我的声音 · 本机训练与换声 ↗</button>' : ''}`,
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
            ') 查询步骤。先确认已有素材、授权和本机能力，缺工具时给出可行替代方案。上传、付费或发布前单独确认。',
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
  master = needsMaster ? new Audio() : new Audio(asset(s.id, 'master.mp3'))
  const choose = document.createElement('input')
  choose.type = 'file'
  choose.accept = 'audio/*'
  choose.onchange = () => {
    const file = choose.files[0]
    if (!file) return
    master.src = URL.createObjectURL(file)
    master.play().catch(() => notify('请检查本地音频格式'))
  }
  const sync = () => {
    const fraction = master.currentTime / (master.duration || s.frames / 44100)
    $('elapsed').textContent = clock(master.currentTime)
    $('scrub').value = 10000 * fraction
    $('played').style.clipPath = 'inset(0 ' + (100 - fraction * 100) + '% 0 0)'
    $('scrub').disabled = !master.src
    $('listen').innerHTML = !master.src ? '载入本地原曲' : master.paused ? play + '播放原曲' : pause + '暂停'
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
    if (!master.src || master.error) return choose.click()
    if (!master.paused) return master.pause()
    master.play().catch((err) => {
      if (err.name !== 'AbortError') notify('原曲未载入，请检查本地音频')
    })
  }
  $('openMix').onclick = async () => {
    if (missing.has(s)) return selectStems(s, () => $('openMix').click())
    const resume = !master.paused
    master.pause()
    const fraction = master.currentTime / (master.duration || s.frames / 44100)
    location.hash = 'player'
    if (deck.song !== s || !deck.ready) await deck.load(s)
    if (deck.song === s && deck.ready && location.hash === '#player') {
      deck.seek(fraction)
      if (resume) deck.play()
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
    <time>${missing.has(song) ? '载入本地分轨' : clock(song.frames ? song.frames / 44100 : 3840 / song.bpm)}</time>`
  option.onclick = () => {
    closeSongs(true)
    if (deck.song === song) return
    if (missing.has(song)) return selectStems(song, () => deck.load(song, deck.playing))
    deck.load(song, deck.playing)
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
    const loaded = songs.filter((s) => !missing.has(s))
    if (loaded.length === 1) return openSongs()
    deck.load(
      loaded[(loaded.indexOf(deck.song) + Number(b.dataset.step) + loaded.length) % loaded.length],
      deck.playing,
    )
  }
}
function refresh(error = false) {
  const s = deck.song
  const loading = s && !deck.ready && !error
  for (const b of document.querySelectorAll('[data-play]')) {
    const selected = s?.id === b.dataset.play,
      active = selected && deck.playing
    const text = selected && loading ? '载入中' : active ? '暂停' : '试听'
    b.innerHTML =
      (active ? pause : play) + (b.closest('#feature') ? text + (featured.local ? '全曲' : ' Demo') : '')
    b.disabled = !!(selected && loading)
    b.setAttribute('aria-label', text + find(b.dataset.play).title)
  }
  $('feature').classList.toggle('live', s === featured && deck.playing)
  if (!s) return
  $('songTitle').textContent = s.title
  switcher.setAttribute('aria-label', '切换歌曲，当前为' + s.title)
  for (const option of choices) option.setAttribute('aria-selected', option.dataset.song === s.id)
  $('mini').hidden = !mini || !$('player').hidden
  $('miniName').textContent = s.title
  $('miniPlay').innerHTML = $('deckPlay').innerHTML = deck.playing ? pause : play
  for (const id of ['deckPlay', 'miniPlay']) {
    $(id).setAttribute('aria-label', deck.playing ? '暂停' : '播放')
    $(id).disabled = !!loading
  }
  for (const id of ['export', 'replace', 'recipe', 'detail', 'tryVoice']) $(id).disabled = !deck.ready
  $('player').classList.toggle('live', deck.playing)
  if (error) notify('音轨载入失败，点击播放重试')
}
function toggle(s) {
  if (s !== deck.song || !deck.ready) deck.load(s, true)
  else if (deck.playing) deck.pause()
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
    if (s !== deck.song) {
      deck.load(s, deck.playing)
    }
    location.hash = 'player'
  }
  if (d.listen) {
    const s = find(d.listen),
      r = b.getBoundingClientRect()
    const frac = Math.max(0, Math.min(0.999, (e.clientX - r.left) / r.width))
    mini = true
    if (s !== deck.song || !deck.ready) await deck.load(s, true)
    if (s === deck.song && deck.ready && $('releases').hidden) {
      deck.seek(e.detail ? frac : 0)
      deck.play()
    }
  }
})
$('recipe').onclick = () => {
  show(`<span class="label">MIX　/　${deck.song.id}</span><h2>混音方案</h2>
 <p>复制当前音量给 Agent，或粘贴它返回的新方案。数值为分贝，null 表示静音。</p>
 <textarea id="json" rows="7" aria-label="混音 JSON"></textarea><p id="err" role="alert"></p>
 <div class="heroBtns"><button class="dark" id="apply">应用方案</button><button class="thin" id="copy">复制方案</button></div>`)
  $('json').value = JSON.stringify(deck.recipe(), null, 2)
  $('apply').onclick = () => {
    try {
      deck.apply(JSON.parse($('json').value))
      $('sheet').close()
    } catch {
      $('err').textContent = '请核对项目和六条音轨，音量范围为 −36 到 +6 dB。'
    }
  }
  $('copy').onclick = () => copy($('json').value)
}
$('replace').onclick = () => {
  const s = deck.song
  show(`<span class="label">STEMS　/　${s.id}</span><h2>替换单条音轨</h2>
 <p>选择从第 1 小节开始的音频，或从第 5 小节开始。只在当前页面试听，导出 WAV 可保存结果。</p>
 <div class="importer"><select id="lane" aria-label="替换轨道">${lanes.map(([id, name], i) => '<option value="' + id + '">' + (s.labels?.[i] || name) + '</option>').join('')}</select>
 <select id="offset" aria-label="音频起点"><option value="0">从第 1 小节开始</option><option value="4">从第 5 小节开始</option></select>
 <input type="file" id="file" accept="audio/*" aria-label="本地音频">
 <span>超出 ${s.bars || 16} 小节的部分只在试听与导出时截断。替换干声会自动静音原${s.local ? '去混响残差' : '人声效果'}。</span>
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
  let page = location.hash.slice(1)
  if (!routes.includes(page)) page = 'tasks'
  voiceUI.leave(page)
  if (page === 'releases' || page === 'voices') {
    mini = false
    deck.pause()
  } else master?.pause()
  if (page === 'tasks' && deck.playing) mini = true
  for (const id of routes) $(id).hidden = id !== page
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === '#' + page) {
      a.setAttribute('aria-current', 'page')
      document.title = a.textContent + ' · Music Atlas'
    } else a.removeAttribute('aria-current')
  }
  document.body.classList.toggle('club', page === 'player')
  if (page === 'player' && !deck.song) deck.load(songs.find((s) => !missing.has(s)))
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
