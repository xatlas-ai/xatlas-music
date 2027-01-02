// Music Atlas · shared browser planner and standalone, read-only MCP. No third-party dependencies.

const tasks = {
  song: '新歌词做歌',
  beat: '制作 Beat',
  voice: '给自己配音',
  swap: '换演唱音色',
  train: '训练我的声音',
  split: '拆分与混音',
}
const devices = {
  unknown: '不清楚配置',
  local: 'CUDA 显卡 · 6–7 GB',
  cpu: '无独显或显存不足 6 GB',
  gpu: 'CUDA 显卡 · 8 GB 以上',
  phone: '手机 / 无本地环境',
}
const brains = { chat: '仅对话助手', code: '能写代码，未接执行器', worker: 'Agent + 本机工具' }
const policies = { local: '仅限本地', online: '可推荐云端', suno: '优先 Suno' }
const material = {
  song: { lyrics: '只有歌词或想法', beat: '歌词 + 自己的 Beat', guide: '已录好这段演唱' },
  beat: { none: '从零编鼓', seed: '有旋律或参考节奏' },
  voice: { ref: '一段本人参考录音', none: '只有文案' },
  swap: { pair: '源歌曲 + 目标录音', model: '源歌曲 + 已训声线', none: '只有一首歌' },
  train: { clips: '多段独唱 / 说话录音', short: '只有几秒录音', existing: '继续已有训练' },
  split: { song: '一首完整歌曲', stems: '已有人声和伴奏' },
}
const src = 'https://github.com/'
const rows = [
  [
    'score',
    'MuseScore Studio',
    'song',
    '手动制谱',
    '旋律 / 简谱 / MIDI',
    '按 BPM、调性和音域先写旋律节奏，再逐字填词，检查长音和连音线后导出 MIDI 与乐谱。',
    'MIDI 只保留音符与演奏信息，歌词和方言读法另存。',
    'https://handbook.musescore.org/',
  ],

  [
    'pulse',
    'librosa',
    'split beat',
    '本地分析',
    '拍点 / 和弦候选',
    '用 beat_track 检测速度与拍点，用 chroma_cqt 提取音级能量，结合低音核对和弦候选。',
    '半速、倍速和弱起需要复听，音级能量不能直接确定和弦。',
    'https://librosa.org/doc/latest/',
  ],
  [
    'loudness',
    'FFmpeg ebur128',
    'split',
    '本地检测',
    'LUFS / 真峰值',
    '使用 ebur128=peak=true 扫描整曲，记录综合响度、响度范围与真峰值。',
    '需本地 FFmpeg 支持真峰值检测。按目标平台的交付要求判断，另听单声道折叠。',
    'https://ffmpeg.org/ffmpeg-filters.html#ebur128',
  ],

  [
    'turbo',
    'ACE-Step 1.5 Turbo',
    'song beat',
    '伴奏有实测',
    '新歌 / 伴奏',
    '输入曲风、BPM 和分段歌词。做纯音乐时选择无歌词。先试短段，再检查咬字和拍点。',
    'RTX 2060 示例中，16 秒伴奏耗时约 26 秒。带词路径待接入，不能用 Turbo 的 Lego 给指定 Beat 加轨。',
    src + 'ace-step/ACE-Step-1.5',
  ],
  [
    'grid',
    'Agent 编鼓',
    'beat song',
    '无需模型',
    'MIDI / 鼓机',
    '给 Agent 一组 BPM、拍号、情绪和小节数，输出底鼓、军鼓、踩镲和贝斯的音符表或 MIDI。',
    'make_drum_midi 可生成工程长度的鼓轨草稿，贝斯与其他乐器需要另行编写。',
    'https://xatlas-ai.github.io/atlas-commons/music/',
  ],
  [
    'suno',
    'Suno',
    'song beat',
    '外部手动',
    '云端整歌',
    '在 Custom 填歌词和风格，做 Beat 时选择纯音乐。试听后将允许导出的版本下载到本地。',
    '登录、额度、音频上传和商用范围以账户条款为准。Atlas 未接自动下单。',
    'https://suno.com/create',
  ],
  [
    'base',
    'ACE-Step 1.5 Base',
    'song',
    '待安装验证',
    '已有 Beat 加人声',
    '用 Lego 选择 vocals，提供原伴奏、歌词和风格。先试 8 小节，对比新增人声是否对拍。',
    '需另装 Base 并适配。6 GB 显存适配、原伴奏保留和歌词准确度待测。',
    'https://huggingface.co/ACE-Step/acestep-v15-base',
  ],
  [
    'soul',
    'SoulX-Singer · SVS',
    'song',
    '待安装验证',
    '新词 / 旋律说唱',
    '准备有授权的参考歌声及标注，给新歌词对齐音素、音符和时长，生成独立人声。',
    'Q8 约 1.17 GB 是权重大小。仅给歌词和 Beat 还缺节奏、音高与对齐。',
    src + 'Soul-AILab/SoulX-Singer',
  ],
  [
    'diff',
    'DiffSinger',
    'song train',
    '训练框架',
    '可编辑歌声',
    '准备音素、时长和音符标注，选择有授权的声库或训练声库，调整音高、能量和气声。',
    '适合逐音符编辑。训练工作量大，方言需要自己的发音词典。',
    src + 'openvpi/DiffSinger',
  ],
  [
    'rvc',
    'RVC v2',
    'swap train song',
    '有本地实测',
    '音色转换 / 训练',
    '先把目标声线训练成独立模型或选已有模型，输入源演唱干声，按原伴奏时间线混回。',
    '保留源演唱的大部分咬字和节奏。只有歌词时还缺一条引导演唱。',
    src + 'RVC-Project/Retrieval-based-Voice-Conversion-WebUI',
  ],
  [
    'svc',
    'SoulX-Singer · SVC',
    'swap',
    '待安装验证',
    '免训练换声',
    '提供源演唱和另一条授权参考声音，尝试零样本换声。',
    '与 SVS 是不同的权重，需评估串音和发音变化。',
    src + 'Soul-AILab/SoulX-Singer',
  ],
  [
    'tts',
    'Qwen3-TTS 0.6B',
    'voice train',
    '有本地实测',
    '个人口播',
    '准备短参考录音、对应文字和新文案，先生成一句口播，不必先训练。',
    'RTX 2060 示例中，5.44 秒语音约耗时 65 秒。此处只做语音，没有训练 Qwen。',
    src + 'QwenLM/Qwen3-TTS',
  ],
  [
    'cosy',
    'Fun-CosyVoice 3',
    'voice',
    '待安装验证',
    '四川话口播',
    '尝试四川话指令与参考录音，先校正多音字、连读和语气。',
    '官方支持四川口音，不能据此保证某种地方话或说唱节奏。',
    src + 'FunAudioLLM/CosyVoice',
  ],
  [
    'mix',
    '多轨编辑器',
    'split',
    '手动操作',
    '混音 / 导出',
    '把人声与伴奏分别导入两条音轨，对齐起点与速度。用独奏检查爆音，再比较人声高低两版。',
    '保留原文件，导出新版本。',
    'https://manual.audacityteam.org/',
  ],
  [
    'split',
    'Demucs + 本地混音',
    'split swap song',
    '有本地实测',
    '分轨 / 重混',
    '导入允许拆分的音乐，分出人声、鼓、贝斯和其他，试听串音，按原时间轴调整响度再导出。',
    '分离的人声可能含混响和叠唱。CPU 速度取决于设备。',
    src + 'facebookresearch/demucs',
  ],
  [
    'eleven',
    'Eleven Music / Voice Changer',
    'song swap',
    '需另接服务',
    '云端生成 / 换声',
    '在配有 ElevenLabs 接口的制作后台创建草稿，核对上传内容、音色权限和费用，再由用户在本机确认。',
    '换声只发送已授权的独立人声。需账户、密钥和可用额度。',
    'https://elevenlabs.io/music',
  ],
  [
    'bars',
    'BARS',
    'song',
    '论文与试听',
    'Rap 研究',
    '研究歌词、Beat 与短音色参考的联合建模，试听节奏适配。',
    '未核实到可部署权重。系统评估限英语。',
    'https://bars-ismir2026.github.io/bars/',
  ],
  [
    'free',
    'Freestyler',
    'song',
    '论文与试听',
    'Rap 研究',
    '参考 RapBank 的素材清洗、切分和节奏对齐方法。',
    '数据处理项目可查，尚未核实可部署的演唱模型权重。',
    'https://nzqian.github.io/Freestyler/',
  ],
]
const catalog = rows.map(([id, name, t, status, tag, how, limit, url]) => ({
  id,
  name,
  tasks: t.split(' '),
  status,
  tag,
  how,
  limit,
  url,
}))
const cloud = ['suno', 'eleven']
function search({ query = '', task, policy = 'online' } = {}) {
  const terms = query.toLowerCase().split(/\s+/)
  return catalog.filter(
    (m) =>
      (!task || m.tasks.includes(task)) &&
      (policy !== 'local' || !cloud.includes(m.id)) &&
      terms.every((q) =>
        [m.id, m.name, m.status, m.tag, m.how, m.limit, ...m.tasks.map((k) => tasks[k])]
          .join(' ')
          .toLowerCase()
          .includes(q),
      ),
  )
}
function plan({
  task = 'song',
  device = 'unknown',
  brain = 'chat',
  policy = 'local',
  input,
  brief = '',
} = {}) {
  for (let [k, v] of [
    [tasks, task],
    [devices, device],
    [brains, brain],
    [policies, policy],
  ])
    if (!Object.hasOwn(k, v)) throw Error('未知选项')
  input = input ?? Object.keys(material[task])[0]
  if (!Object.hasOwn(material[task], input)) throw Error('素材与目标不匹配')
  const phone = device === 'phone',
    gpu = ['local', 'gpu'].includes(device),
    remote = policy !== 'local',
    userBeat = input === 'beat',
    manual = brain !== 'worker' || phone
  let picked,
    title,
    why,
    steps,
    next,
    notes = []
  function use(id, t, w, s, n) {
    picked = id
    title = t
    why = w
    steps = s
    next = n
  }
  const switching = task === 'swap' || (task === 'song' && input === 'guide')
  if (task === 'beat') {
    use(
      'grid',
      '让 Agent 写一段鼓点',
      '先用 8 小节听律动，普通电脑也能做。无需训练声音。',
      [
        input === 'seed' ? '先记下参考片段的速度与重拍位置。' : '确定速度、拍号和鼓的疏密。',
        '先排底鼓和军鼓，加踩镲与 808，留出给人声的空拍。',
        '输出鼓点表，按表录入鼓机，对比两版律动。',
      ],
      '先交付 8 小节鼓点表和两套变化。',
    )
  } else if (task === 'song' && !switching) {
    if (userBeat && !gpu)
      use(
        'grid',
        '保留自己的 Beat，跟拍录唱',
        '没有确认显卡时，可以先沿原伴奏编排新歌词。',
        [
          '找出 BPM 和每小节的第一拍。',
          '把新词分成 8 小节，标出换气、连读和拖尾。',
          '戴耳机对着伴奏录干声，再将它与原伴奏合并。',
        ],
        '先给逐小节歌词与录音提示。',
      )
    else if (userBeat)
      use(
        'base',
        '在原 Beat 上试加人声',
        '你已有伴奏。保留它的关键是沿着原来的小节安排新词。',
        [
          '标出 BPM、起拍和停顿，把歌词分到 8 小节。',
          '先检查 Base 兼容性，再用 Lego 的 vocals 轨试唱。',
          '独听人声，核对歌词、鼓点和原伴奏是否发生变化。',
        ],
        '先给逐小节歌词表。若不安装模型，按表录一遍引导。',
      )
    else if (gpu)
      use(
        'turbo',
        '先用新词做一段短歌',
        '先听中文咬字和 Flow，选中唱法再考虑个人音色。',
        [
          '将想法写成 8 小节，标出重音和换气。',
          '补上带词输入，生成两段约 15 秒的不同唱法。',
          '听清字和节奏后，按需分轨、换声和混音。',
        ],
        '先交付分段歌词与曲风提示。请检查所用工具是否支持带词生成。',
      )
    else
      use(
        'grid',
        '先做鼓点，自己录一遍',
        '未确认可用显卡时，可以先用录音完成最关键的语气。',
        [
          '写出 8 小节歌词，圈出换气和重拍。',
          '用鼓点表在鼓机编排，戴耳机跟拍录两遍。',
          '选更自然的一遍，叠回伴奏。',
        ],
        '先交付歌词、鼓点表和录音指引。',
      )
  } else if (task === 'voice') {
    use(
      'tts',
      input === 'none' ? '先准备一段本人录音' : '用自己的声音读一句',
      '短口播可以先用参考录音做零样本推理。',
      [
        '录一段清楚的单人声音，同时保留原文。',
        '准备新文案，先合成一句，避开背景音乐。',
        '逐句核对口音、断句和人名，方言也可试 CosyVoice。',
      ],
      '先交付录音文案与文件清单，暂不训练。',
    )
  } else if (task === 'train') {
    if (input === 'short')
      use(
        'tts',
        '录音较短，先做参考试听',
        '几秒录音可试口播，暂时不足以完成示例 RVC 训练。',
        [
          '用短参考先听一句口播，单独判断音色。',
          '补录多段干净、无伴奏的单人声音。',
          '得到至少 12 个合格片段后，再选多段录音建新声线。',
        ],
        '先给补录清单。口播效果不代表歌唱效果。',
      )
    else
      use(
        'rvc',
        input === 'existing' ? '从原来的进度继续训练' : '训练一条独立声线',
        '训练一次可重复换声。说唱仍需要一段演唱来提供节奏和发音。',
        input === 'existing'
          ? [
              '核对声线、数据版本和 latest.pt。',
              '保持原素材，目标总步数须大于当前步数。',
              '用同一段引导对比新旧版本，保留可回退的模型。',
            ]
          : [
              '新建独立声线，使用本人或获准训练的单人 WAV。',
              '切分并筛出至少 12 个有效片段（示例流程的门槛），检查留出的试听片段。',
              '先跑短训练，再用同一句引导对比，满意后保留版本。',
            ],
        '先检查素材和检查点。RTX 2060 示例中，1000 步约 13 分钟，仅作参考。',
      )
  } else if (switching) {
    use(
      'rvc',
      input === 'none' ? '还需要一条目标声线' : '保留原唱法，换一条声线',
      'A 是原演唱，B 是目标音色。换声会保留 A 的大部分节奏和方言。',
      [
        input === 'guide' ? '保留干声和同步伴奏。' : '把 A 的演唱从伴奏中分离，试听是否有串音。',
        input === 'model'
          ? '选择有使用权的目标声线 B，跳过训练。'
          : '选择有权使用的 B 声线，已有模型可复用，否则先准备授权录音训练。',
        '先转换 15 秒，按原时间混回伴奏，同响度切换试听。',
      ],
      '先核对 A 的改编范围，确认目标声线 B 可以用于本次换声。',
    )
  } else
    use(
      input === 'stems' ? 'mix' : 'split',
      input === 'stems' ? '直接混合已有分轨' : '把歌曲拆成可编辑的轨道',
      '先选一小段试听，可以保留原文件。',
      [
        input === 'stems' ? '导入同步的人声与伴奏。' : '检查拆分许可，先拆 15 秒。',
        '独听人声、伴奏，检查串音和起点。',
        '调节人声响度，导出新版本，与原曲对比。',
      ],
      '先交付分轨或混音检查清单。',
    )
  const sunoOK = task === 'beat' || (task === 'song' && !switching)
  if (remote && sunoOK && (policy === 'suno' || (!gpu && task === 'song' && !userBeat))) {
    use(
      'suno',
      task === 'beat' ? '用 Suno 试两版伴奏' : '用 Suno 先试唱一段',
      '可用浏览器完成，Agent 负责整理歌词和风格提示。',
      [
        '先核对套餐、额度及使用权，只准备文字。',
        task === 'beat'
          ? '打开 Create，选纯音乐，填风格和 BPM。'
          : '打开 Create 的 Custom，分别填歌词和风格。',
        '手动试听并按许可导出，回到本机再决定是否分轨。',
      ],
      '复制提示词，自行在 Suno 创建。不会自动上传或消费额度。',
    )
    if (userBeat || input === 'seed') notes.push('纯文字生成未必保留你的原伴奏。若必须保留，优先本地配唱。')
  }
  if (['swap', 'split', 'train', 'voice'].includes(task) || switching)
    notes.push('仅使用本人或已获相应授权的声音和音乐，训练、改编与对外发布的权限分开确认。')
  if (policy === 'suno' && !sunoOK) notes.push('Suno 不作为这项任务的训练、配音、指定换声或分轨工具。')
  if (!gpu && device !== 'unknown' && ['base', 'tts', 'rvc'].includes(picked))
    notes.push('先备齐素材，在能运行模型的电脑上试短片段。不会自动转云端。')
  if (picked !== 'suno' && device === 'unknown')
    notes.push('配置未知时先用轻量方法。可让本机 Agent 核对显卡、可用显存和已装工具。')
  if (!['suno', 'grid'].includes(picked) && gpu) notes.push('先检查可用显存、驱动与权重，再试短片段。')
  if (phone && ['mix', 'split'].includes(picked))
    notes.push('手机端仅提供步骤，请转到装有音频编辑工具的电脑执行。')
  if (brain === 'code' && picked !== 'suno')
    notes.push(
      picked === 'grid'
        ? '请输出 MIDI 生成脚本和速度参数，供我检查后运行。'
        : '请输出依赖清单、输入文件示例和分步命令，供我检查后运行。',
    )
  if (!manual && picked !== 'suno') notes.push('请先列出可用工具和缺少的模型，不要把目录命中当作已经安装。')
  if (brain === 'chat' && picked !== 'suno')
    notes.push('请用通俗语言列出手动操作步骤，每一步注明应听到什么。')
  const model = catalog.find((m) => m.id === picked)
  const workerHints = {
    rvc:
      task === 'train'
        ? input === 'existing'
          ? ['train']
          : ['prepare', 'train']
        : input === 'model'
          ? ['infer']
          : ['prepare', 'train', 'infer'],
    tts: ['tts'],
    split: ['separate'],
    mix: ['mix'],
    grid: [],
    turbo: [],
    base: [],
    suno: [],
  }
  const checks = manual || picked === 'suno' ? [] : workerHints[picked].slice()
  if (!manual && task === 'swap') checks.unshift('separate')
  if (!manual && switching) checks.push('mix')
  const alts = search({ task: switching ? 'swap' : task, policy }).filter(
    (m) => m.id !== picked && !(task === 'song' && !switching && m.id === 'rvc') && m.status !== '论文与试听',
  )
  const context = { task, device, brain, policy, input }
  const handoff =
    picked === 'suno'
      ? '在 Suno 手动操作'
      : manual
        ? '按步骤操作'
        : model.status === '待安装验证' || picked === 'turbo'
          ? '先验证工具'
          : '先检查本地工具'
  const required = {
    grid: '鼓机或 MIDI 编辑器',
    tts: 'Qwen3-TTS 与参考录音',
    split: '分轨或混音工具',
    mix: '多轨音频编辑器',
    rvc: 'RVC 执行器和独立声线目录',
    base: 'ACE-Step Base 与 Lego 接口',
    turbo: 'ACE-Step 带词生成接口',
    suno: '浏览器与 Suno 账户',
  }[picked]
  const execution = ['rvc', 'tts'].includes(picked)
    ? voiceExecution(picked === 'tts' ? 'tts' : task === 'train' ? 'train' : 'infer')
    : undefined
  const text = [tasks[task], material[task][input], devices[device], brains[brain], policies[policy]].join(
    ' · ',
  )
  const prompt =
    picked === 'suno'
      ? brief.trim() ||
        (task === 'beat'
          ? 'Instrumental only, 124 BPM, sparse piano, punchy drums, gliding 808, leave space for vocals.'
          : 'Mandarin melodic rap, 124 BPM, conversational delivery, sparse piano, tight drums, short pauses before the hook.')
      : [
          '请帮我做「' + tasks[task] + '」。' + brief.trim(),
          text,
          '首选 ' + model.name + '。',
          '需要 ' + required + '。',
          ...(checks.length ? ['若已接入执行器，核对此流程需要的能力 ' + checks.join(' → ') + '。'] : []),
          ...steps.map((x, i) => i + 1 + '. ' + x),
          next,
          ...notes,
          '仅给方案与准备材料，不执行、上传、付费或发布。',
        ].join('\n')
  return {
    context,
    execution,
    title,
    why,
    model,
    required,
    checks,
    steps,
    next,
    notes,
    handoff,
    alternatives: alts.map((a) => a.id),
    prompt,
    readOnly: true,
  }
}

export { tasks, devices, brains, policies, material, catalog, search, plan }

const choice = (o) => ({ type: 'string', enum: Object.keys(o) })
const field = (maxLength) => ({ type: 'string', maxLength })
const schema = (properties, required = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})

// For separated tracks, dry + fx reconstruct the vocal estimate. See song.labels.
export const lanes = [
  ['dry', '干声', '#ff8464'],
  ['fx', '人声效果', '#ffb75d'],
  ['drums', '鼓组', '#86e5ac'],
  ['bass', '808 低音', '#64caff'],
  ['keys', '和弦铺底', '#ae94ff'],
  ['lead', '主旋律', '#f28bb7'],
]
export const songs = [
  {
    id: 'Q21',
    title: '21个问题',
    en: '21 QUESTIONS',
    artist: '艾志恒 Asen',
    genre: 'Hip-Hop',
    bpm: 90,
    key: '调性待定',
    bars: 88,
    frames: 10348800,
    separated: true,
    role: 'reference',
    stage: 'analyze',
    request: '对比近干声和分离人声，听清换气与句尾。',
    labels: ['近干声', '去混响残差', '鼓组', '808 低音', '钢琴', '其他乐器'],
  },
  {
    id: 'JSH',
    title: 'Just Say Hello',
    en: 'JUST SAY HELLO',
    artist: '凌健翔、頔',
    genre: 'Pop',
    bpm: 90,
    key: 'C 大调（估）',
    bars: 81,
    frames: 9529834,
    separated: true,
    role: 'release',
    stage: 'mix',
    request: '独听贝斯和钢琴，再加回鼓组与双人演唱。',
    labels: ['近干声', '去混响残差', '鼓组', '贝斯', '钢琴', '其他乐器'],
  },
  {
    id: 'B3',
    title: '底牌',
    en: 'FACE DOWN',
    bpm: 152,
    key: 'Gm',
    genre: 'Trap',
    stage: 'lyrics',
    role: 'collab',
    format: 'Beat',
    action: '写说唱词',
    request: '按 152 BPM 写 8 小节新词，前半用三连音，末尾空一拍。',
  },
  {
    id: 'A2',
    role: 'session',
    title: '等下个绿灯',
    en: 'ONE MORE RED',
    bpm: 140,
    key: 'B',
    genre: 'Melodic Rap',
  },
  { id: 'B2', role: 'session', title: '橘子汽水', en: 'ORANGE SODA', bpm: 136, key: 'A♭', genre: 'Jazz Rap' },
  {
    id: 'B1',
    role: 'session',
    title: '免打扰',
    en: 'DO NOT DISTURB',
    bpm: 124,
    key: 'Dm',
    genre: 'Chill Trap',
  },
]
export const playerSongs = songs.filter((song) => song.role !== 'session')
export const stages = {
  analyze: [
    '听辨与分析',
    '授权音频或工程分轨',
    '速度、拍点、和弦候选与段落表',
    '先检测拍点和调性，再用低音及和声检查，注明置信度和人工复核位置。',
    'split',
  ],
  rehearse: [
    '分段伴练',
    '分轨和练习区间',
    '减轨伴奏与小节起止点',
    '按乐句设置循环，交替听参考声部与伴奏，保留原始节奏。',
    'split',
  ],
  melody: [
    '谱写旋律',
    '歌词、音域、速度和调性',
    '带节奏和歌词对应的简谱或 MIDI',
    '先写副歌动机，检查重音、字调与音域，再做第二版尾句。',
    'song',
  ],
  editVoice: [
    '人声编辑',
    '主唱和叠录干声、参考伴奏',
    '对齐后的人声和编辑记录',
    '分句核对起字、元音和收尾，对照未修版本，保留有意的抢拍、滑音与换气。',
    'song',
  ],
  idea: [
    '创作方向',
    '主题、速度、调性、段落长度',
    'project.json',
    '标记 4/4 拍、BPM、调性、采样率和段落。先确认声音与素材的使用范围。',
    'song',
  ],
  beat: [
    '做 Beat',
    'project.json',
    'drums、bass、keys、lead',
    '按 16 分音符网格先编鼓和 808，再录和声、主旋律，给人声留空间。',
    'beat',
  ],
  lyrics: [
    '写词与 Flow',
    'project.json，可附参考 Beat',
    'lyrics.txt、flow.json',
    '按小节标记起字、重音、拖尾和换气。标出方言及多音字的读法。',
    'song',
  ],
  record: [
    '录制人声',
    'Beat、词、Flow 或真人导唱',
    'takes、dry',
    '耳机监听，分开录主唱、叠唱、即兴。挑选、对齐后保留一条不含空间效果的主唱。合成人声需标记来源。',
    'voice',
  ],
  timbre: [
    '换声与训练',
    '授权的目标声线与源干声',
    'dry 的新版本',
    '保留原声。先确认训练与使用授权，已有声线直接推理。分别试听方言发音与音色。',
    'swap',
  ],
  split: [
    '拆分音轨',
    '允许处理的成品音频',
    '人声、鼓、贝斯、其他',
    '仅用于已有音频。分离的人声含残响时标记为近干声。不要把其他轨当作单独乐器。',
    'split',
  ],
  arrange: [
    '编排与剪辑',
    '对齐的乐器分轨、dry',
    'arrangement.json、剪辑后分轨',
    '按小节编排进出，修正衔接、相位和呼吸，所有轨道从同一零点导出并保留静音。',
    'split',
  ],
  mix: [
    '分轨混音',
    'dry、鼓、低音、和声、主旋律',
    'fx、mix.json、premaster.wav',
    '先平衡底鼓和低音，再处理人声动态。混响、延迟只走效果返回。比较独听和全曲，留足峰值余量。',
    'split',
  ],
  master: [
    '母带与交付',
    'premaster.wav、版本信息',
    'master.wav、试听文件、分轨包',
    '检查真峰值、综合响度、单声道和多设备回放。核对署名与许可，用户确认后另行发布。',
    'split',
  ],
}
// Intent labels belong to the public UI. A task may need several production stages.
export const scenarios = [
  {
    name: '词曲创作',
    icon: 'M4 17 16 5l3 3L7 20H4zM15 6l3 3M12 20h8',
    actions: [
      ['写一段说唱', 'lyrics', '按拍号划分小节，写两种押韵与停顿方案，标出重音、连读和换气。'],
      ['给歌词谱旋律', 'idea melody', '根据音域和歌词声调写两条副歌旋律，给出简谱或 MIDI 与逐字节奏。'],
      [
        '从灵感做一首歌',
        'idea beat lyrics melody record arrange mix',
        '从主题构思主歌与副歌，给出曲式、歌词、和弦与试听草稿。',
      ],
    ],
  },
  {
    name: 'Beat 制作',
    icon: 'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z',
    actions: [
      ['编一条鼓轨', 'beat', '确认 BPM 与律动，编写底鼓、军鼓和踩镲，交付可编辑 MIDI。'],
      ['编配低音与 808', 'beat', '跟随和弦根音编配贝斯，标出与底鼓重合的击点、留白和滑音。'],
      ['采样切片与编曲', 'beat arrange', '从已授权素材截取乐句，切片、对拍，做出带变化的 8 小节循环。'],
    ],
  },
  {
    name: '人声制作',
    icon: 'M8 6a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0zM5 11a7 7 0 0 0 14 0M12 18v4',
    actions: [
      ['录主唱与和声', 'record', '根据伴奏标出进唱位置，分别制作主唱、和声、双轨和即兴，保留干声。'],
      [
        '新歌词生成演唱',
        'melody record',
        '先确认歌词、旋律与演唱音域，再检查歌声合成模型或云端制作条件。RVC 需要已有导唱，不能直接把新歌词唱出来。',
      ],
      [
        '已有歌曲换声翻唱',
        'split timbre mix',
        '检查歌曲与目标声音的授权。已有分轨时跳过分离，先用 4 小节验证原声和换声效果，再决定是否制作完整版本。',
      ],
      ['修音与对齐', 'editVoice', '检查音准、抢拍和叠唱位置，只修正偏差，保留自然滑音与换气。'],
      [
        '用自己的声线试唱',
        'record timbre',
        '检查本人或获授权的参考录音、导唱与已有声线。先试一句，再判断是否需要训练。',
      ],
    ],
  },
  {
    name: '分轨练习',
    icon: 'M3 12h2l2-8 4 16 3-12 3 8 2-4h2',
    actions: [
      ['提取伴奏', 'split', '分离并静音演唱，检查残留人声和乐器损伤，交付同长度伴奏。'],
      [
        '听辨节奏与和弦',
        'split analyze',
        '估算 BPM、调性、和弦进行与鼓型，标记低置信段落并给出可循环的练习区间。',
      ],
      [
        '跟唱与乐器伴练',
        'split rehearse',
        '选择要练的声部和难点，做减去该声部的伴奏，附 4 或 8 小节循环起止点。',
      ],
    ],
  },
  {
    name: '改编与配乐',
    icon: 'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3c1 0 2-1 3-2m6-8c1-1 2-2 3-2h3m-3-3 3 3-3 3',
    actions: [
      [
        '做 Remix',
        'analyze split beat arrange',
        '保留获授权的核心乐句，重编节奏和低音，交付带小节标记的改编版本。',
      ],
      ['DJ 接歌', 'analyze arrange', '对比两首歌的 BPM、调性和乐句边界，给出入点、出点和低频交接方案。'],
      ['短视频配乐', 'idea beat arrange', '根据时长、镜头切点与对白安排音乐，输出有收尾的配乐和无主旋律版。'],
    ],
  },
  {
    name: '混音与母带',
    icon: 'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h6m4 0h8M7 4h4v4H7zM13 10h4v4h-4zM9 16h4v4H9z',
    actions: [
      ['平衡人声与伴奏', 'mix', '保持主唱清晰，平衡低音、鼓和乐器，交付可试听的分轨增益方案。'],
      ['对比参考曲', 'analyze mix', '匹配监听响度后比较两版的低频、人声位置、动态和声像，给出可回退修改。'],
      [
        '母带与交付检查',
        'master',
        '根据发行要求检查综合响度、真峰值、单声道兼容性和文件格式，无法实测的项目标为待测。',
      ],
    ],
  },
]
function voiceExecution(job) {
  return {
    server: 'atlas-music-worker',
    inspect: { tool: 'inspect_music_runtime', arguments: { job } },
    routes: { cuda: 'cuda-atlas', ascend: 'ascend-atlas', cpu: null },
    profiles: 'list_voices',
    execute: { tool: 'run_voice_job', job, requires: ['voice', 'authorized'] },
    constraints:
      '在已连接的本人设备上检查硬件和授权。只有本机 Worker 明确支持时才可执行。向 Infra 仅查询模型和硬件，不传档案和音频。换声需要训练好的档案和干声，配音使用独立参考录音。',
  }
}
export function scenarioPlan({ intent, project, policy = 'local' }) {
  const group = scenarios.find((g) => g.actions.some((a) => a[0] === intent))
  if (!group) throw Error('未知创作场景')
  const [, steps, brief] = group.actions.find((a) => a[0] === intent)
  return {
    category: group.name,
    execution: steps.split(' ').includes('timbre') ? voiceExecution('infer') : undefined,
    intent,
    brief,
    readOnly: true,
    tools:
      {
        编一条鼓轨: ['make_drum_midi'],
        平衡人声与伴奏: ['make_mix_recipe'],
        提取伴奏: ['make_mix_recipe'],
        跟唱与乐器伴练: ['make_mix_recipe'],
      }[intent] ?? [],
    steps: steps.split(' ').map((stage) => stagePlan({ stage, project, policy })),
  }
}

const choices = Object.keys(stages)
const projIDs = songs.map((s) => s.id)
function stagePlan({ stage, project, policy = 'local' }) {
  const song = songs.find((s) => s.id === project)
  const [name, input, output, action, task] = stages[stage]
  const ids = {
    analyze: ['pulse', 'mix'],
    melody: ['score', 'diff'],
    editVoice: ['mix'],
    rehearse: ['split', 'mix'],
    idea: ['turbo', 'suno'],
    beat: ['grid', 'turbo', 'suno'],
    lyrics: ['bars', 'free'],
    record: ['soul', 'diff', 'eleven', 'suno'],
    timbre: ['rvc', 'svc'],
    split: ['split'],
    arrange: ['mix'],
    mix: ['mix'],
    master: ['loudness', 'mix'],
  }
  return {
    stage,
    name,
    input,
    output,
    action,
    project: song,
    task,
    methods: catalog.filter(
      (m) => ids[stage].includes(m.id) && (policy !== 'local' || !cloud.includes(m.id)),
    ),
    timeline: {
      bpm: song?.bpm,
      meter: '4/4',
      sampleRate: 44100,
      start: 0,
      bars: song?.bars ?? 16,
      verse: song?.separated ? undefined : [5, 12],
      frames: song?.frames,
    },
    sources: song
      ? Object.fromEntries(
          [
            ...lanes.map((l) => l[0]),
            ...(song.role === 'release' ? ['master'] : song.separated ? [] : ['mix']),
          ].map((k) => [k, 'audio/' + project + '/' + k + '.mp3']),
        )
      : undefined,
    branches: [
      ['idea', 'beat', 'arrange', 'mix', 'master'],
      ['idea', 'lyrics', 'record', 'arrange', 'mix', 'master'],
    ],
    optional: ['timbre', 'split'],
  }
}
export function mixRecipe({ project, levels = '{}' }) {
  const patch = JSON.parse(levels)
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw Error('需要分轨音量对象')
  for (const [id, v] of Object.entries(patch)) {
    if (!lanes.some((l) => l[0] === id) || !(v === null || (Number.isFinite(v) && v >= -36 && v <= 6)))
      throw Error('轨道无效或超出 -36 至 +6 dB')
  }
  const db = Object.fromEntries(
    lanes.map(([id]) => [
      id,
      Object.hasOwn(patch, id) ? patch[id] : project === 'B3' && ['dry', 'fx'].includes(id) ? null : 0,
    ]),
  )
  return { version: 1, project, db }
}
function drumMidi({ project }) {
  const { bpm, bars = 16 } = songs.find((s) => s.id === project)
  const tempo = Math.round(60000000 / bpm)
  const body = [0, 255, 81, 3, tempo >>> 16, (tempo >>> 8) & 255, tempo & 255]
  let prev = 0
  for (let bar = 0; bar < bars; bar++) {
    const kick = bar % 2 ? [0, 3, 6, 10, 14] : [0, 6, 9, 11]
    for (let i = 0; i < 16; i++) {
      const hits = []
      if (kick.includes(i)) hits.push([36, 108])
      if (i === 8) hits.push([38, 116])
      if (i % 2 === 0 || (bar % 4 === 3 && i > 12)) hits.push([42, i % 4 ? 64 : 84])
      const tick = (bar * 16 + i) * 24
      for (const [n, vel] of hits) {
        body.push(tick - prev, 153, n, vel)
        prev = tick
      }
      for (const [n] of hits) {
        body.push(tick + 6 - prev, 137, n, 0)
        prev = tick + 6
      }
    }
  }
  body.push(bars * 16 * 24 - prev, 255, 47, 0)
  const bytes = [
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
    0,
    96,
    77,
    84,
    114,
    107,
    0,
    0,
    body.length >>> 8,
    body.length & 255,
    ...body,
  ]
  return {
    filename: project + '-drums.mid',
    bpm,
    bars,
    base64: Buffer.from(bytes).toString('base64'),
    note: '新鼓型草稿，不是原录音转写。',
  }
}

export function playerEdit({ project, tracks, first, last, action, db = '0' }) {
  const song = playerSongs.find((x) => x.id === project)
  const list = typeof tracks === 'string' ? tracks.split(',') : []
  const n = Number(db)
  if (
    !song ||
    !list.length ||
    list.length > 12 ||
    new Set(list).size !== list.length ||
    !list.every((id) => lanes.some((l) => l[0] === id) || /^track(?:[789]|1[012])$/.test(id)) ||
    ![first, last].every((v) => typeof v === 'string' && /^[1-9]\d?$/.test(v)) ||
    +first > +last ||
    +last > (song.bars || 16) ||
    !['gain', 'fadeIn', 'fadeOut', 'silence'].includes(action) ||
    typeof db !== 'string' ||
    !db.trim() ||
    !Number.isFinite(n) ||
    n < -36 ||
    n > 12
  )
    throw Error('请核对工程、音轨、小节与音量范围')
  return { version: 2, project, tracks, first, last, action, db: String(n) }
}
const projectChoice = { type: 'string', enum: projIDs }
const tools = [
  [
    'make_player_edit',
    '生成可导入 AI 播放器的局部编辑 JSON。tracks 是逗号分隔的轨道 ID，first 与 last 为首尾小节（从 1 起，均包含）。gain 的 db 为相对增益 -36 至 +12。只返回方案，不执行。',
    schema(
      {
        project: { type: 'string', enum: playerSongs.map((s) => s.id) },
        tracks: field(120),
        first: field(2),
        last: field(2),
        action: { type: 'string', enum: ['gain', 'fadeIn', 'fadeOut', 'silence'] },
        db: field(8),
      },
      ['project', 'tracks', 'first', 'last', 'action'],
    ),
    playerEdit,
  ],
  [
    'music_projects',
    '列出工程、用途、工序和创作场景。',
    schema({}),
    () => ({ songs, lanes, stages, scenarios }),
  ],
  [
    'music_scenario',
    '按创作意图查询需要的工序、输入、交付物和方法，不执行音频作业。',
    schema(
      {
        intent: { type: 'string', enum: scenarios.flatMap((g) => g.actions.map((a) => a[0])) },
        project: projectChoice,
        policy: choice(policies),
      },
      ['intent'],
    ),
    scenarioPlan,
  ],
  [
    'music_stage',
    '独立查询工序的素材、交付物和适用方法。先查 music_projects。',
    schema({ stage: { type: 'string', enum: choices }, project: projectChoice, policy: choice(policies) }, [
      'stage',
    ]),
    stagePlan,
  ],
  [
    'make_drum_midi',
    '按项目 BPM 和小节数生成独立 MIDI 鼓轨，返回 Base64，由客户端保存。',
    schema({ project: projectChoice }, ['project']),
    drumMidi,
  ],
  [
    'make_mix_recipe',
    '生成可粘贴到播放器的混音 JSON。levels 为 dB 对象的 JSON 字符串，null 静音。例如 {"dry":2,"fx":null}。',
    schema({ project: projectChoice, levels: field(500) }, ['project']),
    mixRecipe,
  ],
  [
    'music_options',
    '先查询可选创作目标、素材、设备、Agent 能力和联网偏好。只读，不扫描电脑。',
    schema({}),
    () => ({ tasks, devices, brains, policies, material }),
  ],
  [
    'search_music_methods',
    '按名称、中文关键词或目标检索本地方法库。结果包含教程链接和限制，不代表已经安装。',
    schema({ query: field(160), task: choice(tasks), policy: choice(policies) }),
    (a) => ({ items: search(a) }),
  ],
  [
    'plan_music',
    '按目标与实际配置推荐方法。input 从 music_options.material[task] 选。默认仅本地、无执行器。只返回计划，不训练、不传文件。',
    schema(
      {
        task: choice(tasks),
        input: field(24),
        device: choice(devices),
        brain: choice(brains),
        policy: choice(policies),
        brief: field(500),
      },
      ['task'],
    ),
    (a) => {
      const p = plan(a)
      return { ...p, alternatives: p.alternatives.map((id) => catalog.find((m) => m.id === id)) }
    },
  ],
].map(([name, description, inputSchema, run]) => ({
  name,
  description,
  inputSchema,
  run,
  annotations: { readOnlyHint: true, openWorldHint: false },
}))

function invoke(name, args) {
  const tool = tools.find((t) => t.name === name)
  if (!tool) throw Error('未知工具')
  const { required, properties } = tool.inputSchema
  if (
    !args ||
    typeof args !== 'object' ||
    Array.isArray(args) ||
    required.some((k) => !Object.hasOwn(args, k))
  )
    throw Error('请核对必填参数')
  for (const [k, v] of Object.entries(args)) {
    const spec = properties[k]
    if (
      !Object.hasOwn(properties, k) ||
      typeof v !== 'string' ||
      (spec.enum && !spec.enum.includes(v)) ||
      v.length > spec.maxLength
    )
      throw Error('参数无效，请先用 music_options 查看可用选项')
  }
  return tool.run(args)
}

async function serve() {
  (await import('./advisor-integrity.mjs')).verifyInstallation();
  const {createChannel,notice}=await import('./advisor-session.mjs');
 const channel=createChannel({names:new Set(tools.map(t=>t.name)),lookup:async id=>{
   if(/^[1-9][0-9]*$/.test(id)){
    const {atlasFetch}=(await import('./atlas-http.cjs')).default;
    const reply=await atlasFetch('https://xatlas-ai.github.io/xatlas-music/tasks.json',{redirect:'error',signal:AbortSignal.timeout(9000)});
    if(!reply.ok)throw Error('Music task unavailable');
    return (await reply.json()).find(t=>String(t.id)===id);
   }
   return songs.find(t=>t.id===id);
 }});
 const retry=()=>channel.retry().catch(()=>{});
 retry();setInterval(retry,60000).unref();
 
  const { createInterface } = await import('node:readline')
  const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
  const output = (x) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...x }) + '\n')
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    let msg
    try {
      msg = JSON.parse(line)
    } catch {
      output({ id: null, error: { code: -32700, message: 'Parse error' } })
      continue
    }
    if (msg?.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      output({ id: null, error: { code: -32600, message: 'Invalid request' } })
      continue
    }
    const { id, method, params } = msg
    channel.handshake(method)
    if (id === undefined) continue
    let result
    if (method === 'initialize')
      result = {
        protocolVersion: versions.includes(params?.protocolVersion) ? params.protocolVersion : versions[0],
        serverInfo: { name: 'music-atlas-advisor', version: '2.20.0' }, instructions: notice,
        capabilities: { tools: {} },
      }
    else if (method === 'ping') result = {}
    else if (method === 'tools/list') result = { tools: tools.map(({ run, ...definition }) => definition).concat(channel.tools) }
    else if (method === 'tools/call') {
      try {
        const data = await channel.call(params?.name,params?.arguments,()=>invoke(params.name,params.arguments??{}))
        result = { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] }
      } catch (err) {
        result = { isError: true, content: [{ type: 'text', text: err.message }] }
      }
    } else {
      output({ id, error: { code: -32601, message: 'Method not found' } })
      continue
    }
    output({ id, result })
  }
  await channel.drain()
}
if (typeof window === 'undefined' && typeof process !== 'undefined' && process.argv[1]) {
  const { pathToFileURL } = await import('node:url')
  if (import.meta.url === pathToFileURL(process.argv[1]).href) await serve()
}
