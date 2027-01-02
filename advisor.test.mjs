import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { plan, search, material, devices, brains, policies, catalog } from './music-advisor.mjs'

test('all task, material and device combinations return a read-only plan', () => {
  for (const [task, inputs] of Object.entries(material))
    for (const input of Object.keys(inputs))
      for (const device of Object.keys(devices))
        for (const brain of Object.keys(brains))
          for (const policy of Object.keys(policies)) {
            const p = plan({ task, input, device, brain, policy })
            assert.ok(p.readOnly && p.steps.length && p.required && p.prompt)
            assert.ok(p.model.tasks.includes(task))
            if (brain !== 'worker' || device === 'phone') assert.deepEqual(p.checks, [])
            const ids = [p.model.id, ...p.alternatives]
            assert.equal(new Set(ids).size, ids.length)
            for (const id of ids) {
              assert.ok(catalog.some((m) => m.id === id))
              if (policy === 'local') assert.ok(!['suno', 'eleven'].includes(id))
            }
          }
})
test('new lyrics, backing, short references, retraining and voice conversion', () => {
  assert.equal(plan({ task: 'song', input: 'beat', device: 'local' }).model.id, 'base')
  assert.equal(plan({ task: 'song', device: 'phone', policy: 'online' }).model.id, 'suno')
  assert.equal(plan({ task: 'song', input: 'guide', policy: 'suno' }).model.id, 'rvc')
  assert.equal(plan({ task: 'train', input: 'short' }).model.id, 'tts')
  assert.deepEqual(plan({ task: 'train', input: 'existing', brain: 'worker' }).checks, ['train'])
  assert.deepEqual(plan({ task: 'swap', input: 'model', brain: 'worker' }).checks, [
    'separate',
    'infer',
    'mix',
  ])
  assert.equal(plan({ task: 'split', input: 'stems' }).model.id, 'mix')
  assert.equal(search({ query: '四川话' })[0].id, 'cosy')
  assert.throws(() => plan({ task: 'beat', input: 'model' }))
})
test('standalone MCP responds over stdio and rejects invalid inputs', () => {
  const req = [
    ['initialize', { protocolVersion: '2025-06-18' }],
    ['tools/list'],
    ...[
      ['music_options', {}],
      ['search_music_methods', { query: 'RVC' }],
      ['plan_music', { task: 'beat', policy: 'suno' }],
      ['plan_music', { task: 'swap', input: 'short' }],
      ['plan_music', { task: 'song', extra: 'bad' }],
      ['music_projects', {}],
      ['music_stage', { stage: 'mix', project: 'A2' }],
      ['make_drum_midi', { project: 'A2' }],
      ['make_mix_recipe', { project: 'A2', levels: '{"fx":null,"dry":-3}' }],
      ['make_mix_recipe', { project: 'A2', levels: '{"wrong":6}' }],
      ['music_scenario', { intent: '编一条鼓轨', project: 'B3' }],
      ['music_scenario', { intent: '无效任务' }],
    ].map(([name, args]) => ['tools/call', { name, arguments: args }]),
  ]
  const input =
    req.map(([method, params], id) => JSON.stringify({ jsonrpc: '2.0', id, method, params })).join('\n') +
    '\n'
  const p = spawnSync(process.execPath, [fileURLToPath(new URL('./music-advisor.mjs', import.meta.url))], {
    input,
    env: { ...process.env, ATLAS_LOCAL_ONLY: '1' },
    encoding: 'utf8',
    timeout: 5000,
  })
  assert.equal(p.status, 0, p.stderr)
  const results = p.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line).result)
  const names = results[1].tools.map((t) => t.name)
  assert.equal(new Set(names).size, names.length)
  for (const name of [
    'music_options',
    'music_projects',
    'music_scenario',
    'music_stage',
    'plan_music',
    'search_music_methods',
    'make_drum_midi',
    'make_mix_recipe',
    'make_player_edit',
  ])
    assert.ok(names.includes(name), name)
  assert.ok(results[2].structuredContent.tasks.train)
  assert.ok(results[3].structuredContent.items.some((m) => m.id === 'rvc'))
  assert.equal(results[4].structuredContent.model.id, 'suno')
  assert.ok(results[5].isError && results[6].isError)
  const roster = results[7].structuredContent.songs
  assert.equal(roster.length, 6)
  assert.deepEqual(
    roster.filter((s) => s.separated).map((s) => [s.id, s.bars, s.labels.length]),
    [
      ['Q21', 88, 6],
      ['JSH', 81, 6],
    ],
  )
  assert.ok(!roster.some((s) => ['A1', 'A3'].includes(s.id)))
  assert.equal(results[8].structuredContent.timeline.bpm, 140)
  const midi = Buffer.from(results[9].structuredContent.base64, 'base64')
  assert.equal(midi.toString('ascii', 0, 4), 'MThd')
  assert.equal(midi.readUInt32BE(18), midi.length - 22)
  assert.equal(results[10].structuredContent.db.fx, null)
  assert.equal(results[10].structuredContent.db.dry, -3)
  assert.ok(results[11].isError)
  assert.deepEqual(results[12].structuredContent.tools, ['make_drum_midi'])
  assert.equal(results[12].structuredContent.steps[0].timeline.bpm, 152)
  assert.ok(results[13].isError)
})

test('release and scene routing', async () => {
  const { songs, playerSongs, scenarios, scenarioPlan } = await import('./music-advisor.mjs')
  assert.deepEqual(
    songs.filter((s) => s.role === 'release').map((s) => s.id),
    ['JSH'],
  )
  assert.deepEqual(playerSongs.map((s) => s.id).sort(), ['B3', 'JSH', 'Q21'])
  assert.equal(scenarios.length, 6)
  assert.equal(new Set(scenarios.flatMap((g) => g.actions.map((a) => a[0]))).size, 20)
  for (const group of scenarios)
    for (const [intent] of group.actions) {
      const plan = scenarioPlan({ intent, project: 'JSH' })
      assert.ok(plan.steps.length)
      assert.ok(
        plan.steps.every(
          (s) => s.output && s.methods.length && s.sources.master && !s.methods.some((m) => m.id === 'suno'),
        ),
      )
    }
})

test('voice plans refer to a private worker and do not execute', () => {
  for (const [task, input, job] of [
    ['train', 'clips', 'train'],
    ['swap', 'model', 'infer'],
    ['voice', 'ref', 'tts'],
  ]) {
    const route = plan({ task, input, brain: 'worker', device: 'local' })
    assert.equal(route.readOnly, true)
    assert.equal(route.execution.inspect.arguments.job, job)
    assert.equal(route.execution.routes.cuda, 'cuda-atlas')
    assert.equal(route.execution.execute.tool, 'run_voice_job')
    assert.equal(route.execution.execute.requires.includes('authorized'), true)
  }
})

test('public player ships all three songs with six stems and a release master', async () => {
  const { playerSongs, lanes } = await import('./music-advisor.mjs')
  const { stat } = await import('node:fs/promises')
  for (const song of playerSongs) {
    const assets = ['cover.webp', ...lanes.map(([id]) => id + '.mp3')]
    if (song.role === 'release') assets.push('master.mp3')
    for (const file of assets) {
      const path = new URL('./audio/' + song.id + '/' + file, import.meta.url)
      assert.ok((await stat(path)).size > 1000, path.pathname)
    }
  }
})

test('each workflow routes to an existing music scenario', async () => {
  const { scenarios, scenarioPlan } = await import('./music-advisor.mjs')
  const rows = JSON.parse(readFileSync(new URL('./worker/workflows.json', import.meta.url), 'utf8'))
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length)
  assert.deepEqual(new Set(rows.map((row) => row.category)), new Set(scenarios.map((g) => g.name)))
  for (const row of rows) {
    const group = scenarios.find((g) => g.name === row.category)
    assert.ok(
      group.actions.some(([intent]) => intent === row.intent),
      row.id,
    )
    assert.equal(scenarioPlan({ intent: row.intent }).intent, row.intent)
    assert.ok(row.prompt && row.input && row.output && row.check && row.steps.length && row.tools.length)
  }
})

test('recording method contains reusable read-aloud prompts and distinct UI controls', () => {
  const rows = JSON.parse(readFileSync(new URL('./worker/workflows.json', import.meta.url), 'utf8'))
  const row = rows.find((r) => r.id === 'voice-record')
  assert.ok(row.tools.includes('check_voice_recordings'))
  assert.ok(row.scripts.length >= 10 && row.scripts.every((s) => s.title && s.hint && s.text.length > 60))
  assert.equal(new Set(row.scripts.map((s) => s.text)).size, row.scripts.length)
  for (const method of rows)
    for (const id of method.models) assert.ok(id === 'seedvc' || catalog.some((model) => model.id === id), id)
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8')
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1])
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ['readStudio', 'record', 'recordToggle', 'importTakes']) assert.ok(ids.includes(id))
})
